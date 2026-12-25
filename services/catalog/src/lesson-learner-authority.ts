import { isDeepStrictEqual } from "node:util";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { LearnerMemberships, isOpenCourse } from "@spacex/contracts";
import { HttpError } from "@spacex/http";
import {
  enrollmentListCap, lessonSeatPath, proofLifetimeMs, seatQueries, seatSnapshots,
  type LessonOwnerInput, type LessonSelection, type SeatSnapshot,
} from "@spacex/contracts/dist/lesson-read.server.js";
import { effectiveOffer, listedOffer, sellableOffer } from "./public-offers.js";

export interface OwnerConfig {
  identityUrl: string;
  enrollmentUrl?: string;
  classUrl?: string;
  seatSecret?: string;
  manualGrants?: string;
}
export const unavailable = () => new HttpError(503, "LESSON_UNAVAILABLE", "Lesson unavailable");
export const denied = () => new HttpError(403, "LESSON_DENIED", "Lesson access denied");
const id = z.uuid();
const account = z.object({ id, role: z.string(), active: z.boolean() });
const summary = z.object({ id, status: z.string(), currentEntitlement: z.object({ state: z.string() }) });
const enrollment = z.object({
  id, version: z.int().positive(), status: z.literal("CONFIRMED"), learnerId: id, branchId: id,
  // Keep the original payment/hold references for drift detection. The
  // pre-commit hold deadline does not limit an ACTIVE entitlement.
  paymentRequestId: id.nullish(), holdExpiresAt: z.iso.datetime().nullish(),
  snapshot: z.object({ courseId: id, classId: id, packageId: id }),
  currentEntitlement: z.object({
    classId: id, seatId: id, holdId: id, packageId: id,
    state: z.literal("ACTIVE"), version: z.int().positive(), expiresAt: z.iso.datetime().nullable(),
  }),
});
type Purchase = z.infer<typeof enrollment>;
const offer = z.strictObject({
  courseId: id, packageId: id, courseCode: z.string(), selfStudy: z.boolean(),
  sellable: z.boolean(), visible: z.boolean(),
});
type Offer = z.infer<typeof offer>;
type Candidate = { offer: Offer; purchase?: Purchase; seat?: SeatSnapshot };
export type LessonProof = Candidate & { selection: LessonSelection; until: number };

async function fetchOwner(url: string | undefined, path: string, headers: Record<string, string>, body?: string) {
  if (!url || new URL(url).origin !== url.replace(/\/$/, "")) throw unavailable();
  return fetch(new URL(path, url), {
    method: body ? "POST" : "GET", headers, body, redirect: "error", cache: "no-store",
    signal: AbortSignal.timeout(4000),
  });
}
async function data(response: Response) {
  if (response.status === 401) throw new HttpError(401, "UNAUTHORIZED", "Login required");
  if (response.status === 403 || response.status === 404) throw denied();
  if (response.status !== 200) throw unavailable();
  return z.object({ data: z.unknown() }).parse(await response.json()).data;
}

// Same visibility as /public-offers for manual, and /public-offers/:id
// for purchases. Resolve delisted packages in one bounded query, not per row.
async function offers(db: Pool | PoolClient, courseCode: string, packages: string[], manual: boolean, lock: boolean) {
  const result = await db.query(`
    SELECT c.id AS "courseId", c.code AS "courseCode", p.id AS "packageId",
           p.self_study AS "selfStudy", ${sellableOffer} AS sellable, (${listedOffer}) AS visible
    FROM courses c JOIN course_packages p ON c.id=p.course_id
    WHERE c.code=$1 AND c.status<>'draft' AND p.status<>'draft' AND ${effectiveOffer}
      AND (p.id=ANY($2::uuid[]) OR ($3::boolean AND ${listedOffer}))
    ORDER BY p.id ${lock ? "FOR SHARE OF p, c" : ""}`, [courseCode, packages, manual]);
  const rows = z.array(offer).parse(result.rows);
  if (rows.some(row => row.courseCode !== courseCode) ||
      new Set(rows.map(row => row.packageId)).size !== rows.length ||
      new Set(rows.map(row => row.courseId)).size > 1) throw unavailable();
  return rows;
}

export async function lockVerifiedOffer(client: PoolClient, proof: LessonProof) {
  const original = proof.offer;
  const [current, ...extra] = await offers(client, original.courseCode, [original.packageId], false, true);
  if (extra.length || !isDeepStrictEqual(original, current)) throw denied();
}

function selectionFor(row: Candidate): LessonSelection {
  return row.purchase ? { scope: "enrollment", enrollmentId: row.purchase.id } : { scope: "manual" };
}
function expires(row: Candidate, started: number) {
  const expiry = row.purchase?.currentEntitlement.expiresAt;
  return Math.min(started + proofLifetimeMs,
    row.seat ? Date.parse(row.seat.readAt) + proofLifetimeMs : Infinity,
    expiry ? Date.parse(expiry) : Infinity);
}

async function committedSeats(config: OwnerConfig, candidates: { offer: Offer; purchase: Purchase }[]) {
  if (!candidates.length) return [];
  const secret = config.seatSecret;
  if (!secret || secret.trim() !== secret || Buffer.byteLength(secret) < 32) throw unavailable();
  const seats = candidates.map(({ purchase: p, offer: o }) => ({
    branchId: p.branchId, learnerId: p.learnerId, courseId: o.courseId, packageId: o.packageId,
    classId: p.currentEntitlement.classId, seatId: p.currentEntitlement.seatId, holdId: p.currentEntitlement.holdId,
  }));
  const response = await fetchOwner(config.classUrl, lessonSeatPath, {
    "x-lesson-seat-secret": secret, "content-type": "application/json",
  }, JSON.stringify(seatQueries.parse({ seats })));
  if (response.status !== 200) throw unavailable();
  const { data: witnesses } = seatSnapshots.parse(await response.json());
  return witnesses.map(seat => {
    const candidate = candidates[seat.position];
    const key = seats[seat.position];
    if (!candidate || !key || seat.classId !== key.classId || seat.branchId !== key.branchId ||
        seat.packageId !== key.packageId || seat.courseId !== key.courseId ||
        seat.selfPaced !== candidate.offer.selfStudy || Date.parse(seat.readAt) > Date.now()) throw unavailable();
    return { ...candidate, seat };
  });
}

// Never accept an asserted learner, entitlement or run from the caller. Re-read
// the selected enrollment after Class Schedule. These owners do not share a DB.
export async function verifyLessonOwner(pool: Pool, config: OwnerConfig, token: string, input: LessonOwnerInput) {
  const started = Date.now();
  const headers = { authorization: "Bearer " + token };
  const me = account.parse(await data(await fetchOwner(config.identityUrl, "/api/v1/auth/me", headers)));
  if (me.id !== input.accountId || me.role !== "student" || !me.active) throw denied();
  const identity = await fetchOwner(config.identityUrl, "/api/v1/auth/learner", headers);
  let memberships: { learnerId: string; branchId: string }[] = [];
  if (identity.status === 403) {
    // Identity uses this exact denial when a live student has no learner links.
    const error = z.object({ error: z.object({ code: z.literal("FORBIDDEN"),
      message: z.literal("Learner authority denied") }) }).safeParse(await identity.json());
    if (!error.success) throw unavailable();
  } else {
    const learner = LearnerMemberships.parse(await data(identity));
    memberships = learner.memberships;
    if (learner.accountId !== me.id || !memberships.some(m => m.branchId === learner.branchId && m.learnerId === learner.learnerId) ||
        new Set(memberships.map(m => m.learnerId + ":" + m.branchId)).size !== memberships.length) throw denied();
  }
  const { selection, courseCode } = input;
  let manual = false;
  if (input.manualCourseCode === courseCode && selection?.scope !== "enrollment") {
    const mapping = z.record(z.string(), z.unknown()).parse(JSON.parse(config.manualGrants ?? "{}"));
    manual = Object.hasOwn(mapping, me.id) && z.array(z.string()).parse(mapping[me.id]).includes(courseCode);
  }
  const endpoint = "/api/v1/student/enrollments";
  const detail = async (key: string) => {
    const raw = await data(await fetchOwner(config.enrollmentUrl, endpoint + "/" + key, headers));
    const state = summary.parse(raw);
    if (state.id !== key || state.status !== "CONFIRMED" || state.currentEntitlement.state !== "ACTIVE") throw denied();
    return enrollment.parse(raw);
  };
  let truncated = false;
  let purchases: Purchase[] = [];
  if (selection?.scope === "enrollment") {
    if (!memberships.length) throw denied();
    purchases = [await detail(selection.enrollmentId)];
  } else if (!selection && memberships.length) {
    const raw = z.array(z.unknown()).max(enrollmentListCap).parse(await data(
      await fetchOwner(config.enrollmentUrl, endpoint, headers)));
    const rows = raw.map(row => summary.parse(row));
    if (new Set(rows.map(row => row.id)).size !== rows.length) throw unavailable();
    truncated = rows.length === enrollmentListCap;
    purchases = raw.flatMap((row, index) => rows[index].status === "CONFIRMED" &&
      rows[index].currentEntitlement.state === "ACTIVE" ? [enrollment.parse(row)] : []);
  }
  if (purchases.some(p => !memberships.some(m => p.learnerId === m.learnerId && p.branchId === m.branchId))) throw denied();
  const active = purchases.filter(p => !p.currentEntitlement.expiresAt || Date.parse(p.currentEntitlement.expiresAt) > Date.now());
  if (!manual && !active.length) throw denied();
  const catalog = await offers(pool, courseCode, active.map(p => p.currentEntitlement.packageId), manual, false);
  const packages = new Map(catalog.map(o => [o.packageId, o]));
  const paid = active.flatMap(purchase => {
    const current = packages.get(purchase.currentEntitlement.packageId);
    if (!current) return [];
    // The original snapshot persists across transfers. The current package and
    // committed target seat must agree on the target course.
    if (purchase.snapshot.packageId === current.packageId && purchase.snapshot.courseId !== current.courseId)
      throw denied();
    return [{ offer: current, purchase }];
  });
  const candidates: Candidate[] = await committedSeats(config, paid);
  const listed = catalog.find(o => o.visible && (o.sellable || isOpenCourse(courseCode)));
  if (manual && listed) candidates.push({ offer: listed });
  const now = Date.now();
  const valid = candidates.filter(row => expires(row, started) > now);
  if (!valid.length || now < started) throw denied();
  if (!selection && (truncated || valid.length > 1)) {
    return { kind: "choose" as const, choices: valid.map(selectionFor), truncated };
  }
  const row = valid[0];
  if (valid.length !== 1 || (selection && !isDeepStrictEqual(selectionFor(row), selection))) throw denied();
  if (row.purchase && !isDeepStrictEqual(row.purchase, await detail(row.purchase.id))) throw denied();
  const until = expires(row, started);
  if (Date.now() >= until || Date.now() < started) throw denied();
  return { kind: "ready" as const, proof: { ...row, selection: selectionFor(row), until } };
}
