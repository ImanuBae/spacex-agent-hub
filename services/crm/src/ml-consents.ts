import { createHash, randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import {
  APPROVED_ML_CONSENT_POLICIES,
  MlConsentCheckInput,
  MlConsentDecision,
  MlConsentEventView,
  MlConsentQuery,
  MlConsentRecordInput,
  MlConsentScope,
  MlConsentStateView,
  StudentMlConsentRecordInput,
  type MlConsentDenyReason,
  type MlConsentLedgerMethod,
} from "@spacex/contracts";
import { allowRoles, authenticate, checkBranch, principal, type AuthConfig, type Principal } from "@spacex/auth";
import { HttpError, requireServiceSecret } from "@spacex/http";

// Explicit conversion of PostgreSQL row boundary, matching services/crm/src/app.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export type MlConsentSubjectRow = {
  id: string;
  branch_id: string;
  kind: string;
  status: string;
  merged_into: string | null;
  version: number;
};

export type MlConsentErasureState = {
  hasTombstone: boolean;
  hasActiveLock: boolean;
};

export type MlConsentLedgerRow = {
  event_id: string;
  person_id: string;
  branch_id: string;
  enrollment_id: string;
  class_id: string;
  model_key: MlConsentScope["modelKey"];
  purpose: MlConsentScope["purpose"];
  scope_seq: string | number;
  action: "GRANT" | "REVOKE";
  prior_event_id: string | null;
  grant_event_id: string | null;
  person_version: number;
  statement_version: string;
  statement_sha256: string;
  method: MlConsentLedgerMethod;
  actor_id: string;
  valid_from: Date | string;
  valid_until: Date | string;
  head_digest: string;
  recorded_at: Date | string;
};

export type MlConsentRouteHelpers = {
  transaction: <T>(work: (c: PoolClient) => Promise<T>) => Promise<T>;
  audit: (
    c: PoolClient,
    res: Response,
    action: string,
    target: string | null,
    branch: string | null,
    version?: number,
    emit?: boolean,
  ) => Promise<void>;
  people: (c: PoolClient, ids: string[], user: Principal, active?: boolean) => Promise<Row[]>;
};

export type MlConsentPolicy = Readonly<Pick<MlConsentScope,"modelKey"|"purpose"> & {
  statementVersion: string; statementSha256: string;
}>;
// Versioned Vietnamese consent policies for ML_PERSONALIZED_INFERENCE (M2, M3a, M3b).
// ML_DATA_COLLECTION and ML_MODEL_TRAINING remain fail-closed unless explicitly approved.
const approvedPolicies: readonly MlConsentPolicy[] = Object.freeze(
  APPROVED_ML_CONSENT_POLICIES.map(p =>
    Object.freeze({
      modelKey: p.modelKey,
      purpose: p.purpose,
      statementVersion: p.statementVersion,
      statementSha256: p.statementSha256,
    }),
  ),
);
export type MlConsentRouteConfig = {
  testPolicyRegistry?: readonly MlConsentPolicy[];
  enrollmentUrl?: string;
  mlConsentSecret?: string;
};

function policyApproved(config: MlConsentRouteConfig, modelKey: MlConsentScope["modelKey"], purpose: MlConsentScope["purpose"], version: string, sha: string) {
  const policies = process.env.NODE_ENV === "test" && config.testPolicyRegistry ? config.testPolicyRegistry : approvedPolicies;
  const matches = policies.filter(p => p.modelKey === modelKey && p.purpose === purpose && p.statementVersion === version);
  return matches.length === 1 && matches[0].statementSha256 === sha;
}
const Id = z.uuid();
const conflict = (code: string, message: string) => new HttpError(409, code, message);
const missing = () => new HttpError(404, "NOT_FOUND", "Không tìm thấy hồ sơ học viên CRM");
const forbidden = (message = "Không có quyền thực hiện thao tác đồng ý ML") =>
  new HttpError(403, "FORBIDDEN", message);

const isoString = (value: Date | string) =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

export function statementSha256(statementText: string): string {
  return createHash("sha256").update(statementText, "utf8").digest("hex");
}

export function computeMlConsentHeadDigest(fields: {
  priorHeadDigest: string | null;
  eventId: string;
  personId: string;
  branchId: string;
  enrollmentId: string;
  classId: string;
  modelKey: string;
  purpose: string;
  scopeSeq: number;
  action: "GRANT" | "REVOKE";
  priorEventId: string | null;
  grantEventId: string | null;
  personVersion: number;
  statementVersion: string;
  statementSha256: string;
  method: MlConsentLedgerMethod;
  actorId: string;
  validFrom: string;
  validUntil: string;
}): string {
  const canonical = JSON.stringify([
    fields.priorHeadDigest ?? "genesis",
    fields.eventId,
    fields.personId,
    fields.branchId,
    fields.enrollmentId,
    fields.classId,
    fields.modelKey,
    fields.purpose,
    fields.scopeSeq,
    fields.action,
    fields.priorEventId,
    fields.grantEventId,
    fields.personVersion,
    fields.statementVersion,
    fields.statementSha256,
    fields.method,
    fields.actorId,
    isoString(fields.validFrom),
    isoString(fields.validUntil),
  ]);
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

function eventView(r: MlConsentLedgerRow) {
  return MlConsentEventView.parse({
    eventId: r.event_id,
    personId: r.person_id,
    branchId: r.branch_id,
    enrollmentId: r.enrollment_id,
    classId: r.class_id,
    modelKey: r.model_key,
    purpose: r.purpose,
    scopeSeq: Number(r.scope_seq),
    action: r.action,
    priorEventId: r.prior_event_id,
    grantEventId: r.grant_event_id,
    personVersion: Number(r.person_version),
    statementVersion: r.statement_version,
    statementSha256: r.statement_sha256,
    method: r.method,
    actorId: r.actor_id,
    validFrom: isoString(r.valid_from),
    validUntil: isoString(r.valid_until),
    headDigest: r.head_digest,
    recordedAt: isoString(r.recorded_at),
  });
}

function stateView(head: MlConsentLedgerRow, nowMs: number) {
  const fromMs = Date.parse(isoString(head.valid_from));
  const untilMs = Date.parse(isoString(head.valid_until));
  let status: "GRANTED" | "REVOKED" | "EXPIRED" | "NOT_YET_VALID" = "REVOKED";
  if (head.action === "GRANT") {
    status = nowMs < fromMs ? "NOT_YET_VALID" : nowMs >= untilMs ? "EXPIRED" : "GRANTED";
  }
  return MlConsentStateView.parse({
    scope: {
      personId: head.person_id,
      branchId: head.branch_id,
      enrollmentId: head.enrollment_id,
      classId: head.class_id,
      modelKey: head.model_key,
      purpose: head.purpose,
    },
    status,
    allowedNow: status === "GRANTED",
    scopeSeq: Number(head.scope_seq),
    latestEventId: head.event_id,
    grantEventId: head.action === "GRANT" ? head.event_id : head.grant_event_id,
    headDigest: head.head_digest,
    personVersion: Number(head.person_version),
    statementVersion: head.statement_version,
    method: head.method,
    validFrom: isoString(head.valid_from),
    validUntil: isoString(head.valid_until),
    recordedAt: isoString(head.recorded_at),
  });
}

function buildDenied(
  scope: MlConsentScope,
  reason: MlConsentDenyReason,
  nowMs: number,
  extras?: Partial<{
    grantEventId: string | null;
    latestEventId: string | null;
    scopeSeq: number;
    headDigest: string | null;
    personVersion: number | null;
    statementVersion: string | null;
    validFrom: string | null;
    validUntil: string | null;
  }>,
) {
  return MlConsentDecision.parse({
    allowed: false,
    reason,
    scope,
    grantEventId: extras?.grantEventId ?? null,
    latestEventId: extras?.latestEventId ?? null,
    scopeSeq: extras?.scopeSeq ?? 0,
    headDigest: extras?.headDigest ?? null,
    personVersion: extras?.personVersion ?? null,
    statementVersion: extras?.statementVersion ?? null,
    validFrom: extras?.validFrom ?? null,
    validUntil: extras?.validUntil ?? null,
    checkedAt: new Date(nowMs).toISOString(),
  });
}

// Pure evaluation against authoritative CRM state. Never inspects legacy crm_consents.
export function evaluateMlConsentCheck(
  subject: MlConsentSubjectRow | undefined,
  erasure: MlConsentErasureState,
  head: MlConsentLedgerRow | undefined,
  priorHeadDigest: string | null,
  input: MlConsentCheckInput,
  nowMs = Date.now(),
) {
  const scope: MlConsentScope = {
    personId: input.personId,
    branchId: input.branchId,
    enrollmentId: input.enrollmentId,
    classId: input.classId,
    modelKey: input.modelKey,
    purpose: input.purpose,
  };
  if (!subject) return buildDenied(scope, "SUBJECT_NOT_FOUND", nowMs);
  if (subject.branch_id !== input.branchId) return buildDenied(scope, "SCOPE_MISMATCH", nowMs);
  if (subject.kind !== "LEARNER") return buildDenied(scope, "SUBJECT_NOT_LEARNER", nowMs);
  if (subject.merged_into) return buildDenied(scope, "SUBJECT_MERGED", nowMs);
  if (subject.status !== "ACTIVE" || erasure.hasTombstone) {
    return buildDenied(scope, "SUBJECT_ERASED", nowMs, { personVersion: Number(subject.version) });
  }
  if (erasure.hasActiveLock) {
    return buildDenied(scope, "PRIVACY_LOCKED", nowMs, { personVersion: Number(subject.version) });
  }
  if (!head) {
    return buildDenied(scope, "NO_CONSENT", nowMs, { personVersion: Number(subject.version) });
  }

  const headSeq = Number(head.scope_seq);
  const headExtras = {
    grantEventId: head.action === "GRANT" ? head.event_id : head.grant_event_id,
    latestEventId: head.event_id,
    scopeSeq: headSeq,
    headDigest: head.head_digest,
    personVersion: Number(head.person_version),
    statementVersion: head.statement_version,
    validFrom: isoString(head.valid_from),
    validUntil: isoString(head.valid_until),
  };

  if (
    head.person_id !== input.personId ||
    head.branch_id !== input.branchId ||
    head.enrollment_id !== input.enrollmentId ||
    head.class_id !== input.classId ||
    head.model_key !== input.modelKey ||
    head.purpose !== input.purpose
  ) {
    return buildDenied(scope, "SCOPE_MISMATCH", nowMs, headExtras);
  }

  const recomputedDigest = computeMlConsentHeadDigest({
    priorHeadDigest,
    eventId: head.event_id,
    personId: head.person_id,
    branchId: head.branch_id,
    enrollmentId: head.enrollment_id,
    classId: head.class_id,
    modelKey: head.model_key,
    purpose: head.purpose,
    scopeSeq: headSeq,
    action: head.action,
    priorEventId: head.prior_event_id,
    grantEventId: head.grant_event_id,
    personVersion: Number(head.person_version),
    statementVersion: head.statement_version,
    statementSha256: head.statement_sha256,
    method: head.method,
    actorId: head.actor_id,
    validFrom: isoString(head.valid_from),
    validUntil: isoString(head.valid_until),
  });
  if (recomputedDigest !== head.head_digest) {
    return buildDenied(scope, "REPLAY_STALE_HEAD", nowMs, headExtras);
  }

  if (head.action !== "GRANT") {
    return buildDenied(scope, "REVOKED", nowMs, headExtras);
  }
  if (Number(head.person_version) !== Number(subject.version)) {
    return buildDenied(scope, "REPLAY_STALE_HEAD", nowMs, headExtras);
  }
  if (input.expectedGrantEventId !== undefined && head.event_id !== input.expectedGrantEventId) {
    return buildDenied(scope, "REPLAY_STALE_GRANT", nowMs, headExtras);
  }
  if (input.expectedScopeSeq !== undefined && headSeq !== input.expectedScopeSeq) {
    return buildDenied(scope, "REPLAY_STALE_HEAD", nowMs, headExtras);
  }
  if (input.expectedHeadDigest !== undefined && head.head_digest !== input.expectedHeadDigest) {
    return buildDenied(scope, "REPLAY_STALE_HEAD", nowMs, headExtras);
  }
  if (
    input.expectedPersonVersion !== undefined &&
    Number(head.person_version) !== input.expectedPersonVersion
  ) {
    return buildDenied(scope, "REPLAY_STALE_HEAD", nowMs, headExtras);
  }

  const fromMs = Date.parse(headExtras.validFrom);
  const untilMs = Date.parse(headExtras.validUntil);
  if (nowMs < fromMs) return buildDenied(scope, "NOT_YET_VALID", nowMs, headExtras);
  if (nowMs >= untilMs) return buildDenied(scope, "EXPIRED", nowMs, headExtras);

  return MlConsentDecision.parse({
    allowed: true,
    scope,
    grantEventId: head.event_id,
    latestEventId: head.event_id,
    scopeSeq: headSeq,
    headDigest: head.head_digest,
    personVersion: Number(head.person_version),
    statementVersion: head.statement_version,
    validFrom: headExtras.validFrom,
    validUntil: headExtras.validUntil,
    checkedAt: new Date(nowMs).toISOString(),
  });
}

// Appends ERASURE_SYSTEM revocations for every active ML consent scope during CRM anonymization.
export async function revokeAllMlConsentsForErasure(
  c: PoolClient,
  personId: string,
  branchId: string,
  actorId: string,
  requestId: string,
): Promise<number> {
  const { rows: activeHeads } = await c.query<MlConsentLedgerRow>(
    `SELECT DISTINCT ON (person_id, branch_id, enrollment_id, class_id, model_key, purpose) *
     FROM crm_ml_consents
     WHERE person_id = $1 AND branch_id = $2
     ORDER BY person_id, branch_id, enrollment_id, class_id, model_key, purpose, scope_seq DESC`,
    [personId, branchId],
  );
  let revoked = 0;
  for (const head of activeHeads) {
    if (head.action !== "GRANT") continue;
    const eventId = randomUUID();
    const nextSeq = Number(head.scope_seq) + 1;
    const validFrom = isoString(head.valid_from);
    const validUntil = isoString(head.valid_until);
    const headDigest = computeMlConsentHeadDigest({
      priorHeadDigest: head.head_digest,
      eventId,
      personId: head.person_id,
      branchId: head.branch_id,
      enrollmentId: head.enrollment_id,
      classId: head.class_id,
      modelKey: head.model_key,
      purpose: head.purpose,
      scopeSeq: nextSeq,
      action: "REVOKE",
      priorEventId: head.event_id,
      grantEventId: head.event_id,
      personVersion: Number(head.person_version),
      statementVersion: head.statement_version,
      statementSha256: head.statement_sha256,
      method: "ERASURE_SYSTEM",
      actorId,
      validFrom,
      validUntil,
    });
    await c.query(
      `INSERT INTO crm_ml_consents(
        event_id, person_id, branch_id, enrollment_id, class_id, model_key, purpose,
        scope_seq, action, prior_event_id, grant_event_id, person_version,
        statement_version, statement_sha256, method, actor_id, valid_from, valid_until, head_digest
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'REVOKE',$9,$10,$11,$12,$13,'ERASURE_SYSTEM',$14,$15,$16,$17)`,
      [
        eventId,
        head.person_id,
        head.branch_id,
        head.enrollment_id,
        head.class_id,
        head.model_key,
        head.purpose,
        nextSeq,
        head.event_id,
        head.event_id,
        Number(head.person_version),
        head.statement_version,
        head.statement_sha256,
        actorId,
        validFrom,
        validUntil,
        headDigest,
      ],
    );
    revoked++;
  }
  await c.query("UPDATE crm_operations SET request_hash='ERASED' WHERE namespace=$1", [
    `ml-consent:${personId}`,
  ]);
  if (revoked > 0) {
    await c.query(
      `INSERT INTO crm_audit(id, actor_id, action, target_id, branch_id, correlation_id, version)
       VALUES($1, $2, 'crm.ml_consent.erasure_revoked', $3, $4, $5, $6)`,
      [randomUUID(), actorId, personId, branchId, requestId, revoked],
    );
  }
  return revoked;
}

const LearnerIdentityResponse = z.object({
  data: z.object({
    accountId: z.uuid(),
    memberships: z
      .array(z.object({ learnerId: z.uuid(), branchId: z.uuid() }))
      .min(1),
  }),
});

const StudentEnrollmentResponse = z.object({
  data: z.object({
    id: z.uuid(),
    branchId: z.uuid(),
    learnerId: z.uuid(),
    currentEntitlement: z.object({
      classId: z.uuid().nullable(),
      state: z.string(),
      expiresAt: z.string().nullable().optional(),
    }),
  }),
});

async function fetchJson<T>(url: string, authorization: string, schema: z.ZodType<T>): Promise<T> {
  let response: globalThis.Response;
  try {
    response = await fetch(url, {
      headers: { authorization },
      signal: AbortSignal.timeout(5_000),
      redirect: "error",
    });
  } catch {
    throw new HttpError(503, "UPSTREAM_UNAVAILABLE", "Chưa xác minh được quyền học viên hoặc đợt học");
  }
  if (response.status === 401) throw new HttpError(401, "UNAUTHORIZED", "Phiên đăng nhập không hợp lệ");
  if (response.status === 403 || response.status === 404) throw forbidden("Phạm vi học viên hoặc đợt học không hợp lệ");
  if (!response.ok) throw new HttpError(503, "UPSTREAM_UNAVAILABLE", "Chưa xác minh được quyền học viên hoặc đợt học");
  return schema.parse(await response.json());
}

async function queryEventsAndStates(
  c: PoolClient,
  personId: string,
  branchId: string,
  filter: MlConsentQuery,
) {
  const params: unknown[] = [personId, branchId];
  const clauses = ["person_id = $1", "branch_id = $2"];
  if (filter.enrollmentId) {
    params.push(filter.enrollmentId);
    clauses.push(`enrollment_id = $${params.length}`);
  }
  if (filter.classId) {
    params.push(filter.classId);
    clauses.push(`class_id = $${params.length}`);
  }
  if (filter.modelKey) {
    params.push(filter.modelKey);
    clauses.push(`model_key = $${params.length}`);
  }
  if (filter.purpose) {
    params.push(filter.purpose);
    clauses.push(`purpose = $${params.length}`);
  }
  const { rows } = await c.query<MlConsentLedgerRow>(
    `SELECT * FROM crm_ml_consents WHERE ${clauses.join(" AND ")} ORDER BY recorded_at DESC, scope_seq DESC LIMIT 500`,
    params,
  );
  const latestByScope = new Map<string, MlConsentLedgerRow>();
  for (const row of rows) {
    const key = `${row.person_id}:${row.branch_id}:${row.enrollment_id}:${row.class_id}:${row.model_key}:${row.purpose}`;
    const existing = latestByScope.get(key);
    if (!existing || Number(row.scope_seq) > Number(existing.scope_seq)) {
      latestByScope.set(key, row);
    }
  }
  const nowMs = Date.now();
  return {
    states: [...latestByScope.values()].map(row => stateView(row, nowMs)),
    events: rows.map(eventView),
  };
}

async function appendMlConsentRecord(
  c: PoolClient,
  req: Request,
  res: Response,
  helpers: MlConsentRouteHelpers,
  params: {
    personId: string;
    branchId: string;
    enrollmentId: string;
    classId: string;
    modelKey: MlConsentScope["modelKey"];
    purpose: MlConsentScope["purpose"];
    action: "GRANT" | "REVOKE";
    expectedScopeSeq: number;
    priorEventId: string | null;
    grantEventId?: string | null;
    statementVersion: string;
    statementText: string;
    method: Exclude<MlConsentLedgerMethod, "ERASURE_SYSTEM">;
    validFrom: string;
    validUntil: string;
  },
) {
  const actor = principal(res).sub;
  const key = Id.parse(req.get("idempotency-key"));
  const namespace = `ml-consent:${params.personId}`;
  const requestHash = createHash("sha256").update(JSON.stringify(params)).digest("hex");

  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,4005))", [
    `${actor}:${namespace}:${key}`,
  ]);

  const { rows: [priorOp] } = await c.query<{ request_hash: string; resource_id: string }>(
    "SELECT request_hash, resource_id FROM crm_operations WHERE actor_id=$1 AND namespace=$2 AND operation_key=$3",
    [actor, namespace, key],
  );

  // Lock subject row and read current scope head for strict monotonic/replay fencing.
  const { rows: [person] } = await c.query<MlConsentSubjectRow>(
    "SELECT id, branch_id, kind, status, merged_into, version FROM crm_people WHERE id=$1 FOR UPDATE",
    [params.personId],
  );
  if (!person) throw missing();
  if (person.branch_id !== params.branchId) throw forbidden("Sai chi nhánh hồ sơ học viên");
  if (person.kind !== "LEARNER") {
    throw conflict("SUBJECT_NOT_LEARNER", "Quyền đồng ý ML chỉ áp dụng cho hồ sơ học viên (LEARNER)");
  }
  if (person.merged_into) throw conflict("PERSON_MERGED", "Hồ sơ đã gộp; không thể ghi nhận đồng ý ML");
  if (person.status !== "ACTIVE") throw conflict("PERSON_ERASED", "Hồ sơ đã ẩn danh; không thể ghi nhận đồng ý ML");

  const { rows: [head] } = await c.query<MlConsentLedgerRow>(
    `SELECT * FROM crm_ml_consents
     WHERE person_id=$1 AND branch_id=$2 AND enrollment_id=$3 AND class_id=$4 AND model_key=$5 AND purpose=$6
     ORDER BY scope_seq DESC LIMIT 1`,
    [
      params.personId,
      params.branchId,
      params.enrollmentId,
      params.classId,
      params.modelKey,
      params.purpose,
    ],
  );

  if (priorOp) {
    if (priorOp.request_hash !== requestHash) {
      throw conflict("IDEMPOTENCY_CONFLICT", "Khóa thao tác đã dùng cho nội dung khác");
    }
    // Reject stale replay of a superseded event (never resurrect a revoked grant or replay old state).
    if (!head || head.event_id !== priorOp.resource_id) {
      throw conflict(
        "ML_CONSENT_REPLAY_OR_STALE_HEAD",
        "Khóa thao tác cũ không còn là trạng thái hiện hành của phạm vi đồng ý ML",
      );
    }
    return eventView(head);
  }

  // Check active erasure lock for GRANT; allow REVOKE even while request is PENDING_VERIFICATION/locked?
  // Note: active VERIFIED/PROCESSING erasure blocks GRANT; REVOKE is always allowed to reduce processing.
  const { rows: [erasureRow] } = await c.query<{ locked: boolean }>(
    `SELECT EXISTS(
      SELECT 1 FROM crm_erasure_requests WHERE person_id=$1 AND status IN ('VERIFIED','PROCESSING')
    ) AS locked`,
    [params.personId],
  );
  if (params.action === "GRANT" && erasureRow?.locked) {
    throw conflict("PRIVACY_LOCKED", "Hồ sơ đang xử lý yêu cầu xóa, không thể cấp mới quyền ML");
  }

  const currentSeq = head ? Number(head.scope_seq) : 0;
  const currentEventId = head ? head.event_id : null;
  if (currentSeq !== params.expectedScopeSeq || currentEventId !== params.priorEventId) {
    throw conflict(
      "ML_CONSENT_REPLAY_OR_STALE_HEAD",
      "Trạng thái đồng ý ML đã thay đổi; tải lại trạng thái mới trước khi gửi",
    );
  }

  let personVersion = Number(person.version);
  let stmtVersion = params.statementVersion;
  let stmtSha = statementSha256(params.statementText);
  let validFrom = isoString(params.validFrom);
  let validUntil = isoString(params.validUntil);
  let grantEventId: string | null = null;

  if (params.action === "GRANT") {
    if (head?.action === "GRANT") {
      throw conflict("INVALID_TRANSITION", "Phạm vi đồng ý ML này đang ở trạng thái GRANTED");
    }
  } else {
    if (!head || head.action !== "GRANT" || params.grantEventId !== head.event_id) {
      throw conflict("INVALID_TRANSITION", "Chỉ có thể thu hồi đúng bản ghi GRANT đang hiệu lực");
    }
    // Bind REVOKE strictly to the exact prior grant's immutable terms.
    personVersion = Number(head.person_version);
    stmtVersion = head.statement_version;
    stmtSha = head.statement_sha256;
    validFrom = isoString(head.valid_from);
    validUntil = isoString(head.valid_until);
    grantEventId = head.event_id;
  }

  const eventId = randomUUID();
  const nextSeq = currentSeq + 1;
  const headDigest = computeMlConsentHeadDigest({
    priorHeadDigest: head?.head_digest ?? null,
    eventId,
    personId: params.personId,
    branchId: params.branchId,
    enrollmentId: params.enrollmentId,
    classId: params.classId,
    modelKey: params.modelKey,
    purpose: params.purpose,
    scopeSeq: nextSeq,
    action: params.action,
    priorEventId: currentEventId,
    grantEventId,
    personVersion,
    statementVersion: stmtVersion,
    statementSha256: stmtSha,
    method: params.method,
    actorId: actor,
    validFrom,
    validUntil,
  });

  const { rows: [inserted] } = await c.query<MlConsentLedgerRow>(
    `INSERT INTO crm_ml_consents(
      event_id, person_id, branch_id, enrollment_id, class_id, model_key, purpose,
      scope_seq, action, prior_event_id, grant_event_id, person_version,
      statement_version, statement_sha256, method, actor_id, valid_from, valid_until, head_digest
    ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
    RETURNING *`,
    [
      eventId,
      params.personId,
      params.branchId,
      params.enrollmentId,
      params.classId,
      params.modelKey,
      params.purpose,
      nextSeq,
      params.action,
      currentEventId,
      grantEventId,
      personVersion,
      stmtVersion,
      stmtSha,
      params.method,
      actor,
      validFrom,
      validUntil,
      headDigest,
    ],
  );
  await c.query("INSERT INTO crm_operations VALUES($1,$2,$3,$4,$5)", [
    actor,
    namespace,
    key,
    requestHash,
    eventId,
  ]);
  await helpers.audit(
    c,
    res,
    params.action === "GRANT" ? "crm.ml_consent.granted" : "crm.ml_consent.revoked",
    params.personId,
    params.branchId,
    nextSeq,
  );
  return eventView(inserted);
}

export function registerMlConsentPublicAndInternalRoutes(
  app: Express,
  _pool: Pool,
  auth: AuthConfig,
  config: MlConsentRouteConfig,
  helpers: MlConsentRouteHelpers,
) {
  // Internal authoritative read-only check used by Catalog and Conversation ML governance gates.
  app.post("/internal/crm/ml-consents/check", async (req, res) => {
    requireServiceSecret(config.mlConsentSecret, req.get("x-ml-consent-secret"));
    const input = MlConsentCheckInput.parse(req.body);
    const decision = await helpers.transaction(async c => {
      const { rows: [subject] } = await c.query<MlConsentSubjectRow>(
        "SELECT id, branch_id, kind, status, merged_into, version FROM crm_people WHERE id=$1 FOR UPDATE",
        [input.personId],
      );
      const { rows: [erasure] } = await c.query<{ has_tombstone: boolean; has_active_lock: boolean }>(
        `SELECT
          EXISTS(SELECT 1 FROM crm_erasure_tombstones WHERE person_id=$1) AS has_tombstone,
          EXISTS(SELECT 1 FROM crm_erasure_requests WHERE person_id=$1 AND status IN ('VERIFIED','PROCESSING')) AS has_active_lock`,
        [input.personId],
      );
      const { rows: heads } = await c.query<MlConsentLedgerRow>(
        `SELECT * FROM crm_ml_consents
         WHERE person_id=$1 AND branch_id=$2 AND enrollment_id=$3 AND class_id=$4 AND model_key=$5 AND purpose=$6
         ORDER BY scope_seq DESC LIMIT 2`,
        [
          input.personId,
          input.branchId,
          input.enrollmentId,
          input.classId,
          input.modelKey,
          input.purpose,
        ],
      );
      const { rows: [clock] } = await c.query<{ checked_at: Date }>("SELECT clock_timestamp() AS checked_at");
      const now = clock?.checked_at instanceof Date ? clock.checked_at.getTime() : NaN;
      if (!Number.isFinite(now)) throw new HttpError(503,"CONSENT_CLOCK_UNAVAILABLE","Consent clock unavailable");
      const evaluated = evaluateMlConsentCheck(
        subject,
        {
          hasTombstone: !!erasure?.has_tombstone,
          hasActiveLock: !!erasure?.has_active_lock,
        },
        heads[0],
        heads[1]?.head_digest ?? null,
        input,
        now,
      );
      // Require an approved policy statement (never bypass policy review).
      if (evaluated.allowed &&
        !policyApproved(config, input.modelKey, input.purpose, heads[0].statement_version, heads[0].statement_sha256)) {
        return buildDenied(evaluated.scope, "NO_CONSENT", now);
      }
      return evaluated;
    });
    res.set("cache-control", "no-store").json({ data: decision });
  });

  // Internal aggregate status endpoint for M5 governance dashboard (no PII).
  app.get("/internal/ml/status", async (req, res) => {
    if (config.mlConsentSecret) {
      requireServiceSecret(config.mlConsentSecret, req.get("x-ml-consent-secret"));
    }
    try {
      const { rows: [stats] } = await _pool.query<{ total_events: number; active_grants: number }>(`
        WITH heads AS (
          SELECT DISTINCT ON (person_id, branch_id, enrollment_id, class_id, model_key, purpose) action, valid_from, valid_until
          FROM crm_ml_consents
          ORDER BY person_id, branch_id, enrollment_id, class_id, model_key, purpose, scope_seq DESC
        )
        SELECT
          (SELECT count(*)::int FROM crm_ml_consents) AS total_events,
          (SELECT count(*)::int FROM heads WHERE action='GRANT' AND valid_from <= clock_timestamp() AND valid_until > clock_timestamp()) AS active_grants
      `);
      res.set("cache-control", "no-store").json({
        data: {
          ledgerTableReady: true,
          totalEvents: stats?.total_events ?? 0,
          activeGrants: stats?.active_grants ?? 0,
          policiesCount: approvedPolicies.length,
        },
      });
    } catch {
      res.set("cache-control", "no-store").json({
        data: {
          ledgerTableReady: false,
          totalEvents: null,
          activeGrants: null,
          policiesCount: approvedPolicies.length,
        },
      });
    }
  });

  // Student self-service endpoints: read/grant/revoke strictly within verified student memberships.
  app.get(
    "/api/v1/student/ml-consents",
    authenticate(auth),
    allowRoles("student"),
    async (req, res) => {
      const user = principal(res);
      const filter = MlConsentQuery.parse(req.query);
      const authHeader = req.get("authorization")!;
      const identity = await fetchJson(
        `${auth.identityUrl}/api/v1/auth/learner`,
        authHeader,
        LearnerIdentityResponse,
      );
      if (identity.data.accountId !== user.sub) {
        throw forbidden("Danh tính học viên không khớp phiên đăng nhập");
      }
      const data = await helpers.transaction(async c => {
        const states: z.infer<typeof MlConsentStateView>[] = [];
        const events: z.infer<typeof MlConsentEventView>[] = [];
        for (const membership of identity.data.memberships) {
          const result = await queryEventsAndStates(
            c,
            membership.learnerId,
            membership.branchId,
            filter,
          );
          states.push(...result.states);
          events.push(...result.events);
          await helpers.audit(
            c,
            res,
            "crm.ml_consent.read",
            membership.learnerId,
            membership.branchId,
            undefined,
            false,
          );
        }
        return { memberships: identity.data.memberships, states, events, policies: APPROVED_ML_CONSENT_POLICIES };
      });
      res.set("cache-control", "no-store").json({ data });
    },
  );

  app.post(
    "/api/v1/student/ml-consents",
    authenticate(auth),
    allowRoles("student"),
    async (req, res) => {
      const user = principal(res);
      const input = StudentMlConsentRecordInput.parse(req.body);
      const authHeader = req.get("authorization")!;
      const identity = await fetchJson(
        `${auth.identityUrl}/api/v1/auth/learner`,
        authHeader,
        LearnerIdentityResponse,
      );
      if (identity.data.accountId !== user.sub) {
        throw forbidden("Danh tính học viên không khớp phiên đăng nhập");
      }
      const ownsMembership = identity.data.memberships.some(
        m => m.learnerId === input.personId && m.branchId === input.branchId,
      );
      if (!ownsMembership) {
        throw forbidden("Bạn chỉ có thể quản lý quyền đồng ý ML cho chính mình");
      }
      if (input.action === "GRANT") {
        if (!policyApproved(config, input.modelKey, input.purpose, input.statementVersion, statementSha256(input.statementText))) {
          throw forbidden("Chính sách đồng ý ML chưa được phê duyệt hoặc không khớp phiên bản.");
        }
        if (!config.enrollmentUrl) {
          throw new HttpError(503, "ENROLLMENT_UNAVAILABLE", "Chưa cấu hình dịch vụ xác minh đợt học");
        }
        const enrollment = await fetchJson(
          `${config.enrollmentUrl}/api/v1/student/enrollments/${input.enrollmentId}`,
          authHeader,
          StudentEnrollmentResponse,
        );
        const ent = enrollment.data.currentEntitlement;
        if (
          enrollment.data.id !== input.enrollmentId ||
          enrollment.data.learnerId !== input.personId ||
          enrollment.data.branchId !== input.branchId ||
          ent.classId !== input.classId ||
          ent.state !== "ACTIVE" ||
          (ent.expiresAt && Date.parse(ent.expiresAt) <= Date.now())
        ) {
          throw conflict("COHORT_UNVERIFIED", "Đợt học không còn hiệu lực hoặc không khớp phạm vi học viên/lớp");
        }
      }
      const data = await helpers.transaction(c =>
        appendMlConsentRecord(c, req, res, helpers, input),
      );
      res.status(201).set("cache-control", "no-store").json({ data });
    },
  );
}

export function registerMlConsentStaffRoutes(
  app: Express,
  _config: MlConsentRouteConfig,
  helpers: MlConsentRouteHelpers,
) {
  // Mounted under /api/v1/crm after authenticate(auth) + allowRoles(center_director, branch_director, admissions).
  app.get("/api/v1/crm/people/:id/ml-consents", async (req, res) => {
    const personId = Id.parse(req.params.id);
    const filter = MlConsentQuery.parse(req.query);
    const data = await helpers.transaction(async c => {
      const [person] = await helpers.people(c, [personId], principal(res), false);
      checkBranch(principal(res), person.branch_id);
      if (person.kind !== "LEARNER") {
        throw conflict("SUBJECT_NOT_LEARNER", "Quyền đồng ý ML chỉ áp dụng cho hồ sơ học viên (LEARNER)");
      }
      const result = await queryEventsAndStates(c, personId, person.branch_id, filter);
      await helpers.audit(c, res, "crm.ml_consent.read", personId, person.branch_id, undefined, false);
      return { personId, branchId: person.branch_id, ...result };
    });
    res.set("cache-control", "no-store").json({ data });
  });

  app.post("/api/v1/crm/people/:id/ml-consents", async (req, res) => {
    const personId = Id.parse(req.params.id);
    const input = MlConsentRecordInput.parse(req.body);
    if (input.method !== "WRITTEN" && input.method !== "VERIFIED_REPRESENTATIVE") {
      throw forbidden("Nhân viên chỉ được ghi nhận phương thức WRITTEN hoặc VERIFIED_REPRESENTATIVE");
    }
    const user = principal(res);

    const data = await helpers.transaction(async c => {
      const [person] = await helpers.people(c, [personId], user, input.action === "GRANT");
      checkBranch(user, person.branch_id);
      if (person.kind !== "LEARNER") {
        throw conflict("SUBJECT_NOT_LEARNER", "Quyền đồng ý ML chỉ áp dụng cho hồ sơ học viên (LEARNER)");
      }
      // Staff method strings are not verified written or representative evidence.
      if (input.action === "GRANT") throw forbidden("Verified consent evidence is unavailable");
      return appendMlConsentRecord(c, req, res, helpers, {
        ...input,
        personId,
        branchId: person.branch_id,
      });
    });
    res.status(201).set("cache-control", "no-store").json({ data });
  });
}
