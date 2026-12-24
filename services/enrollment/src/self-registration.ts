import { createHash, randomUUID } from "node:crypto";
import type { Express } from "express";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { conflictingClasses, CourseNoticesConsent, OnlineCheckoutLimit, RegistrationConsent, SelfRegistrationPerson, type PublicClass, type PublicOffer } from "@spacex/contracts";
import { HttpError, requireServiceSecret } from "@spacex/http";
import type { EnrollmentConfig } from "./app.js";

const id = z.uuid();
const selection = z.object({ packageId: id.toLowerCase(), classId: id.toLowerCase() }).strict();
const previewInput = z.union([
  selection.extend({ journeyId: id.optional() }).strict(),
  z.object({ items: z.array(selection).min(1).max(OnlineCheckoutLimit) }).strict(),
]);
const key = z.uuidv4();
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const missing = () => new HttpError(404, "CHECKOUT_NOT_FOUND", "Không tìm thấy đơn trên trình duyệt này.");
const stale = () => new HttpError(409, "OFFER_CHANGED", "Giá, điều khoản hoặc lịch lớp đã thay đổi. Vui lòng kiểm tra lại.");
const unavailable = () => new HttpError(409, "CLASS_UNAVAILABLE", "Lớp đã hết chỗ hoặc ngừng nhận đăng ký.");

interface DraftOffer {
  packageId: string;
  packageName: string;
  courseName: string;
  cls: PublicClass;
  quote: Record<string, unknown> & {
    courseId: string; sessionCount: number; priceVnd: number; courseVersion: number; packageVersion: number;
    coursePolicy: string; packagePolicy: string;
  };
  quoteVersion: string;
  terms: string;
  termsVersion: string;
}
interface CheckoutItem {
  id: string; enrollment_id: string; event_id: string; offer: DraftOffer;
}
interface Draft extends CheckoutItem {
  browser_key_hash: string; cart_items: CheckoutItem[] | null;
  expires_at: Date; expired: boolean; email_hash: string | null;
}
interface Payment {
  id: string; amountDue: number; reference: string; status: string; expiresAt: string; adapter: string;
  qrImageDataUrl?: string; qrImageUrl?: string; moneyStatus: string;
}

export function registerSelfRegistration(app: Express, pool: Pool, config: EnrollmentConfig, {
  terms, termsVersion, quoteVersion, tx, emit, audit, identityUrl,
}: {
  terms: string; termsVersion: string; identityUrl: string; quoteVersion: (quote: DraftOffer["quote"]) => string;
  tx: <T>(work: (client: PoolClient) => Promise<T>) => Promise<T>;
  emit: (client: PoolClient, draft: CheckoutItem) => Promise<string>;
  audit: (client: PoolClient, id: string, actor: string, action: string, correlation: string) => Promise<void>;
}) {
  const root = "/api/v1/public-checkouts";
  function enabled() {
    if ([config.selfRegistrationCrmSecret, config.selfRegistrationIamSecret, config.selfRegistrationPaymentSecret].some(value => Buffer.byteLength(value ?? "") < 32))
      throw new HttpError(503, "CHECKOUT_UNAVAILABLE", "Đăng ký trực tuyến đang tạm dừng. Bạn có thể mở tư vấn để được hỗ trợ.");
  }
  async function read<T>(base: string, path: string, init: RequestInit = {}): Promise<T> {
    let response: Response;
    try { response = await fetch(base + path, { ...init, redirect: "error", signal: AbortSignal.timeout(4000) }); }
    catch { throw new HttpError(503, "SOURCE_UNAVAILABLE", "Dịch vụ đăng ký tạm thời gián đoạn. Vui lòng thử lại."); }
    if (!response.ok) {
      const error = (await response.json().catch(() => null))?.error;
      if ([404, 409].includes(response.status)) throw new HttpError(response.status, error?.code ?? "SOURCE_CHANGED", error?.message ?? "Dữ liệu đăng ký đã thay đổi.");
      throw new HttpError(503, "SOURCE_UNAVAILABLE", "Dịch vụ đăng ký tạm thời gián đoạn. Vui lòng thử lại.");
    }
    return (await response.json() as { data: T }).data;
  }
  async function classes(offer: PublicOffer, classId?: string) {
    if (!offer.sellable) return [];
    const rows = await read<PublicClass[]>(config.classUrl, `/public/classes/${offer.packageId}${classId ? `?classId=${classId}` : ""}`);
    return rows.filter(cls => cls.courseId === offer.courseId && cls.sessionCount === offer.sessionCount &&
      offer.deliveryModes.includes(cls.mode) && (!offer.branchIds.length || offer.branchIds.includes(cls.branchId)));
  }
  async function currentOffer(packageId: string, classId: string) {
    const offer = await read<PublicOffer>(config.catalogUrl, `/api/v1/public-offers/${packageId}`);
    const [cls] = await classes(offer, classId);
    if (!cls?.availableSeats) throw unavailable();
    const quote = await read<DraftOffer["quote"]>(config.catalogUrl, `/public/catalog/quotes/${packageId}?branchId=${cls.branchId}`);
    if (quote.courseId !== cls.courseId || quote.sessionCount !== cls.sessionCount || !Number.isSafeInteger(quote.priceVnd) || quote.priceVnd <= 0 || quote.priceVnd > 1_000_000_000)
      throw unavailable();
    return { packageId, packageName: offer.packageName, courseName: offer.courseName, cls, quote, quoteVersion: quoteVersion(quote), terms, termsVersion };
  }
  function checkCart(offers: DraftOffer[]) {
    if (offers.some(({ cls }) => cls.mode !== "online" || !cls.selfPaced && cls.sessions?.length !== cls.sessionCount))
      throw new HttpError(409, "ONLINE_CLASS_REQUIRED", "Chọn lớp online có lịch học hợp lệ cho từng gói.");
    const conflict = conflictingClasses(offers.map(offer => offer.cls));
    if (conflict) {
      const [first, second] = conflict;
      const date = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
      throw new HttpError(409, "CLASS_SCHEDULE_CONFLICT", `${first.cls.name} và ${second.cls.name} trùng lịch lúc ${date.format(new Date(second.startsAt))}. Hãy đổi lớp hoặc bỏ một gói.`);
    }
    if (offers.reduce((sum, offer) => sum + offer.quote.priceVnd, 0) > 1_000_000_000)
      throw new HttpError(409, "CART_AMOUNT_LIMIT", "Tổng học phí vượt giới hạn của một đơn.");
  }
  const items = (d: Draft) => d.cart_items ?? [d];
  const itemSummary = ({ offer }: CheckoutItem) => ({
    className: offer.cls.name, classCode: offer.cls.code, packageName: offer.packageName, courseName: offer.courseName,
    amountDue: offer.quote.priceVnd, coursePolicy: offer.quote.coursePolicy, packagePolicy: offer.quote.packagePolicy,
  });

  async function draftByKey(db: Pool | PoolClient, browserKey: string, lock = false) {
    return (await db.query<Draft>(`SELECT *,expires_at<=clock_timestamp() AS expired FROM self_registrations
      WHERE browser_key_hash=$1${lock ? " FOR UPDATE" : ""}`, [hash(browserKey)])).rows[0];
  }
  const summary = (d: Draft) => ({
    id: d.id, ...itemSummary(d),
    ...(d.cart_items && { items: d.cart_items.map(itemSummary), amountDue: items(d).reduce((sum, item) => sum + item.offer.quote.priceVnd, 0) }),
    terms: d.offer.terms,
    registrationConsent: RegistrationConsent, courseNoticesConsent: CourseNoticesConsent, expiresAt: d.expires_at,
  });
  const crmHeaders = () => ({ "x-enrollment-crm-secret": config.selfRegistrationCrmSecret!, "content-type": "application/json" });

  app.get(`${root}/classes/:packageId`, async (req, res) => {
    const offer = await read<PublicOffer>(config.catalogUrl, `/api/v1/public-offers/${id.parse(req.params.packageId)}`);
    if (offer.sellable) enabled();
    res.set("cache-control", "no-store").json({ data: await classes(offer) });
  });
  app.post(`${root}/preview`, async (req, res) => {
    enabled();
    const input = previewInput.parse(req.body), browserKey = key.parse(req.get("x-checkout-key"));
    const cart = "items" in input;
    const selected = cart ? input.items : [input];
    if (new Set(selected.map(item => item.packageId)).size !== selected.length)
      throw new HttpError(409, "DUPLICATE_CART_PACKAGE", "Mỗi gói chỉ được chọn một lần trong giỏ.");
    const draft = await tx(async c => {
      await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,4008))", [hash(browserKey)]);
      const old = await draftByKey(c, browserKey);
      if (old) {
        const saved = items(old);
        if (Boolean(old.cart_items) !== cart || saved.length !== selected.length || saved.some(({ offer }, index) =>
          offer.packageId !== selected[index].packageId || offer.cls.id !== selected[index].classId)) throw stale();
        if (old.expired && !old.email_hash) throw new HttpError(409, "PREVIEW_EXPIRED", "Phiếu kiểm tra đã hết hạn. Vui lòng kiểm tra lại.");
        return old;
      }
      const offers = await Promise.all(selected.map(({ packageId, classId }) => currentOffer(packageId, classId)));
      if (cart) checkCart(offers);
      const journeyId = "items" in input ? null : input.journeyId ?? null;
      const lines = offers.map(offer => ({ id: randomUUID(), enrollment_id: randomUUID(), event_id: randomUUID(), offer: cart ? offer : { ...offer, journeyId } }));
      const first = lines[0];
      return (await c.query<Draft>(`INSERT INTO self_registrations(id,enrollment_id,browser_key_hash,event_id,offer,cart_items)
        VALUES($1,$2,$3,$4,$5,$6) RETURNING *`, [first.id, first.enrollment_id, hash(browserKey), first.event_id, first.offer, cart ? JSON.stringify(lines) : null])).rows[0];
    });
    res.set("cache-control", "no-store").status(201).json({ data: summary(draft) });
  });
  app.post(`${root}/:id/confirm`, async (req, res) => {
    enabled();
    const checkoutId = id.parse(req.params.id), browserKey = key.parse(req.get("x-checkout-key"));
    const { person } = z.object({ accepted: z.literal(true), person: SelfRegistrationPerson }).strict().parse(req.body);
    await tx(async c => {
      const d = await draftByKey(c, browserKey, true);
      if (!d || d.id !== checkoutId) throw missing();
      if (d.email_hash) return;
      if (d.expired) throw new HttpError(409, "PREVIEW_EXPIRED", "Phiếu kiểm tra đã hết hạn. Vui lòng kiểm tra lại.");
      const lines = items(d);
      const fresh = await Promise.all(lines.map(({ offer }) => currentOffer(offer.packageId, offer.cls.id)));
      if (d.cart_items) checkCart(fresh);
      if (lines.some(({ offer }, index) => fresh[index].quoteVersion !== offer.quoteVersion ||
        fresh[index].cls.version !== offer.cls.version || termsVersion !== offer.termsVersion)) throw stale();
      await read(identityUrl, "/internal/iam/checkout-email", { method: "POST",
        headers: { "content-type": "application/json", "x-enrollment-iam-secret": config.selfRegistrationIamSecret! },
        body: JSON.stringify({ email: person.email }),
      });
      const actor = id.parse(config.sourceClientId);
      const records = await Promise.allSettled(lines.map(item =>
        read<{ contactId: string; learnerId: string; payerId: string; branchId: string }>(config.crmUrl, `/internal/crm/self-registration/${item.id}`, {
          method: "POST", headers: crmHeaders(), body: JSON.stringify({ person, branchId: item.offer.cls.branchId, actorId: actor, termsVersion }),
        })));
      for (const [index, item] of lines.entries()) {
        const record = records[index];
        if (record.status === "rejected") throw record.reason;
        const crm = record.value;
        const contextId = await emit(c, item);
        const { offer } = item;
        if (crm.branchId !== offer.cls.branchId) throw stale();
        const snapshot = {
          contactId: crm.contactId, learnerId: crm.learnerId, payerId: crm.payerId, classId: offer.cls.id, packageId: offer.packageId,
          classVersion: offer.cls.version, branchId: crm.branchId, actorId: actor, amountDue: offer.quote.priceVnd, currency: "VND",
          className: offer.cls.name, packageName: offer.packageName,
          quoteId: offer.quoteVersion, quoteVersion: offer.quoteVersion, policyVersion: `${offer.quote.courseVersion}:${offer.quote.packageVersion}`,
          termsVersion, terms, quote: offer.quote, crm, selfRegistration: true,
          ...(d.cart_items && lines.length > 1 && {
            onlineCheckout: { id: d.id, leadEnrollmentId: d.enrollment_id, size: lines.length },
          }),
        };
        await c.query(`INSERT INTO confirmations(id,enrollment_id,actor_id,session_id,branch_id,snapshot,payload,operation_key,event_id,status,context_id)
          VALUES($1,$2,$3,$4,$5,$6,'{}',$1,$7,'CONFIRMED',$4)`, [item.id, item.enrollment_id, actor, contextId, crm.branchId, snapshot, item.event_id]);
      }
      await c.query("UPDATE self_registrations SET email_hash=$2 WHERE id=$1", [d.id, hash(d.browser_key_hash + person.email)]);
      await audit(c, d.id, actor, "confirmation.self_registered", d.enrollment_id);
    });
    res.set("cache-control", "no-store").status(202).json({ data: { id: checkoutId } });
  });
  app.get(`${root}/:id`, async (req, res) => {
    const checkoutId = id.parse(req.params.id), browserKey = key.parse(req.get("x-checkout-key"));
    const d = await draftByKey(pool, browserKey);
    if (!d || d.id !== checkoutId) throw missing();
    const { rows } = await pool.query(`SELECT c.expires_at<=clock_timestamp() AS confirmation_expired,e.status,e.expires_at,
      e.expires_at<=clock_timestamp() AS hold_expired FROM confirmations c LEFT JOIN enrollments e ON e.id=c.enrollment_id
      WHERE c.id=ANY($1::uuid[])`, [items(d).map(item => item.id)]);
    const confirmed = rows.length === items(d).length && rows.every(row => row.status === "CONFIRMED");
    const payment = rows.some(row => row.status) ? await read<Payment | null>(config.paymentUrl, `/internal/payment/self-registration/${d.enrollment_id}`, {
      headers: { "x-enrollment-payment-secret": config.selfRegistrationPaymentSecret ?? "" },
    }).catch(error => { if (confirmed) return null; throw error; }) : null;
    const unavailableLine = rows.some(row => ["CANCELLED", "NEEDS_CONFIRMATION"].includes(row.status));
    const expiredLine = rows.some(row => row.status === "EXPIRED" || row.hold_expired && row.status !== "CONFIRMED" || !row.status && row.confirmation_expired);
    const status = !rows.length ? (d.expired ? "EXPIRED" : "DRAFT")
      : confirmed ? "CONFIRMED"
      : rows.some(row => ["PAYMENT_REVIEW", "REFUND_PENDING"].includes(row.status)) || payment?.moneyStatus === "REVIEW" ||
        d.cart_items && payment?.moneyStatus.startsWith("MATCHED") && (unavailableLine || rows.some(row => row.status === "EXPIRED")) ? "REVIEW"
      : rows.some(row => row.status === "CONFIRMING") || payment?.moneyStatus.startsWith("MATCHED") ? "CONFIRMING"
      : expiredLine || payment?.status === "EXPIRED" ? "EXPIRED"
      : unavailableLine || payment?.status === "CANCELLED" ? "UNAVAILABLE"
      : payment?.status === "OPEN" && rows.length === items(d).length && rows.every(row => row.status === "HELD") ? "AWAITING_PAYMENT" : "PREPARING";
    res.set("cache-control", "no-store").json({ data: {
      ...summary(d), status, holdExpiresAt: payment?.expiresAt ?? rows[0]?.expires_at ?? null,
      payment: payment && (!d.cart_items || status !== "PREPARING") ? { ...payment, qrImageUrl: status === "AWAITING_PAYMENT" ? payment.qrImageUrl : undefined,
        qrImageDataUrl: status === "AWAITING_PAYMENT" ? payment.qrImageDataUrl : undefined } : null,
    } });
  });
  app.post("/internal/enrollment/self-registration/:id/learner", async (req, res) => {
    requireServiceSecret(config.selfRegistrationIamSecret, req.get("x-enrollment-iam-secret"));
    const checkoutId = id.parse(req.params.id), { browserKey } = z.object({ browserKey: key }).strict().parse(req.body);
    const d = await draftByKey(pool, browserKey);
    if (!d || d.id !== checkoutId || !d.email_hash) throw missing();
    const { rows } = await pool.query("SELECT id,learner_id,branch_id FROM enrollments WHERE id=ANY($1::uuid[]) AND status='CONFIRMED'",
      [items(d).map(item => item.enrollment_id)]);
    if (rows.length !== items(d).length) throw new HttpError(409, "ENROLLMENT_NOT_CONFIRMED", "Đăng ký đang chờ xác nhận chỗ.");
    const learners = await Promise.all(items(d).map(async item => {
      const row = rows.find(row => row.id === item.enrollment_id);
      const learner = await read<{ learnerId: string; branchId: string; name: string; email: string }>(config.crmUrl,
        `/internal/crm/self-registration/${item.id}/learner`, { headers: crmHeaders() });
      if (learner.learnerId !== row?.learner_id || learner.branchId !== row.branch_id || hash(d.browser_key_hash + learner.email) !== d.email_hash) throw missing();
      return { ...learner, enrollmentId: item.enrollment_id };
    }));
    res.set("cache-control", "no-store").json({ data: { ...learners[0],
      ...(d.cart_items && { enrollments: learners.map(({ learnerId, branchId, enrollmentId }) => ({ learnerId, branchId, enrollmentId })) }),
    } });
  });
  app.post("/internal/enrollment/self-registration/by-email", async (req, res) => {
    requireServiceSecret(config.selfRegistrationIamSecret, req.get("x-enrollment-iam-secret"));
    const { email } = z.object({ email: z.email().max(254).toLowerCase() }).strict().parse(req.body);
    const learners = await read<Array<{ learnerId: string; branchId: string; name: string; email: string }>>(config.crmUrl,
      "/internal/crm/self-registration/by-email", { method: "POST", headers: crmHeaders(), body: JSON.stringify({ email }) });
    if (!learners.length) throw missing();
    const { rows } = await pool.query<{ enrollmentId: string; learnerId: string; branchId: string }>(
      `SELECT id AS "enrollmentId",learner_id AS "learnerId",branch_id AS "branchId"
       FROM enrollments
       WHERE learner_id=ANY($1::uuid[]) AND status='CONFIRMED'
         AND COALESCE((snapshot->>'selfRegistration')::boolean,false)=true
       ORDER BY confirmed_at ASC NULLS LAST,created_at ASC,id ASC`,
      [learners.map(learner => learner.learnerId)],
    );
    const matched = rows.filter(row => learners.some(learner => learner.learnerId === row.learnerId && learner.branchId === row.branchId));
    if (!matched.length) throw missing();
    const primary = learners.find(learner => learner.learnerId === matched[0].learnerId)!;
    res.set("cache-control", "no-store").json({ data: { ...matched[0], email: primary.email, name: primary.name, enrollments: matched } });
  });
}
