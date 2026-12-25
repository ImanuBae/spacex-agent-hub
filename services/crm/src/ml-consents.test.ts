import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Pool, PoolClient } from "pg";
import { signAccessToken, verifyAccessToken, type AuthConfig } from "@spacex/auth";
import { MlConsentPurpose, MlModelKey } from "@spacex/contracts";
import { createCrmApp } from "./app.js";
import { anonymizeCrmSubject } from "./erasure.js";
import type { MlConsentLedgerRow, MlConsentSubjectRow, MlConsentPolicy } from "./ml-consents.js";

// Synthetic fixture statements only; not approved legal policy.
const FIXTURE_POLICIES: readonly MlConsentPolicy[] = Object.freeze([
  { modelKey:"knowledge-tracing",purpose:"ML_PERSONALIZED_INFERENCE",statementVersion:"ml-kt-v1",statementSha256:"a826a49af890ab642601e369d4c0fc717adbbca29501f70745790a115d84dc57" },
  { modelKey:"duration-estimator",purpose:"ML_PERSONALIZED_INFERENCE",statementVersion:"ml-dur-v1",statementSha256:"09f7a028c65e4da63fc944c7fca7d53dfb64cc7261af7bdf0ab6f6e92149e6da" },
  { modelKey:"pace-reminder-bandit",purpose:"ML_MODEL_TRAINING",statementVersion:"ml-train-v1",statementSha256:"fb120337a210a81c0f6c5e729f422544f7a5a170d34c9bea090167e5ad56bc18" },
  { modelKey:"nlu",purpose:"ML_PERSONALIZED_INFERENCE",statementVersion:"ml-nlu-expired-fixture-v1",statementSha256:"8abd0aa3f928fe25e5f79e3a4856a8525d6fd093d5971cc32b5b964e74bd4fcb" },
  { modelKey:"nlu",purpose:"ML_PERSONALIZED_INFERENCE",statementVersion:"ml-nlu-erasure-fixture-v1",statementSha256:"7b8f755bee3d225bc683759c63883d9e5ffb6f2df2e586abac3c8ccf902d8029" },
]);
const SECRET = "crm-ml-consent-test-secret-32-bytes-ok";
const branchA = "10000000-0000-4000-8000-000000000011";
const branchB = "10000000-0000-4000-8000-000000000012";
const learnerA = "20000000-0000-4000-8000-000000000001";
const learnerB = "20000000-0000-4000-8000-000000000002";
const contactA = "20000000-0000-4000-8000-000000000003";
const accountStudentA = "30000000-0000-4000-8000-000000000001";
const accountStudentB = "30000000-0000-4000-8000-000000000002";
const accountStaffA = "30000000-0000-4000-8000-000000000010";
const accountStaffB = "30000000-0000-4000-8000-000000000011";
const enrollA1 = "40000000-0000-4000-8000-000000000001";
const enrollA2 = "40000000-0000-4000-8000-000000000002";
const enrollB1 = "40000000-0000-4000-8000-000000000003";
const classA1 = "50000000-0000-4000-8000-000000000001";
const classA2 = "50000000-0000-4000-8000-000000000002";
const classB1 = "50000000-0000-4000-8000-000000000003";

const validFrom = "2026-06-01T00:00:00.000Z";
const validUntil = "2027-05-01T00:00:00.000Z";
const expiredFrom = "2025-01-01T00:00:00.000Z";
const expiredUntil = "2025-12-31T00:00:00.000Z";

type EnrollmentRecord = {
  id: string;
  learnerId: string;
  branchId: string;
  classId: string;
  state: string;
  expiresAt: string | null;
};

class FakeCrmDb {
  people = new Map<string, MlConsentSubjectRow>();
  legacyConsents: { person_id: string; purpose: string; status: string }[] = [];
  tombstones = new Set<string>();
  erasureRequests = new Map<string, { id: string; person_id: string; branch_id: string; status: string }>();
  mlConsents: MlConsentLedgerRow[] = [];
  queryLog: string[] = [];
  operations = new Map<string, { actor_id: string; namespace: string; operation_key: string; request_hash: string; resource_id: string }>();
  audit: { id: string; actor_id: string; action: string; target_id: string | null; branch_id: string | null; correlation_id: string; version: number | null }[] = [];

  reset() {
    this.people.clear();
    this.people.set(learnerA, { id: learnerA, branch_id: branchA, kind: "LEARNER", status: "ACTIVE", merged_into: null, version: 1 });
    this.people.set(learnerB, { id: learnerB, branch_id: branchB, kind: "LEARNER", status: "ACTIVE", merged_into: null, version: 1 });
    this.people.set(contactA, { id: contactA, branch_id: branchA, kind: "CONTACT", status: "ACTIVE", merged_into: null, version: 1 });
    this.legacyConsents = [
      { person_id: learnerA, purpose: "ADMISSIONS", status: "GRANTED" },
      { person_id: learnerA, purpose: "MARKETING", status: "GRANTED" },
      { person_id: learnerA, purpose: "COURSE_NOTICES", status: "GRANTED" },
    ];
    this.tombstones.clear();
    this.erasureRequests.clear();
    this.mlConsents = [];
    this.queryLog = [];
    this.operations.clear();
    this.audit = [];
  }

  private scopeHeads(personId?: string, branchId?: string, enrollmentId?: string, classId?: string, modelKey?: string, purpose?: string) {
    return this.mlConsents
      .filter(r =>
        (!personId || r.person_id === personId) &&
        (!branchId || r.branch_id === branchId) &&
        (!enrollmentId || r.enrollment_id === enrollmentId) &&
        (!classId || r.class_id === classId) &&
        (!modelKey || r.model_key === modelKey) &&
        (!purpose || r.purpose === purpose),
      )
      .sort((a, b) => Number(b.scope_seq) - Number(a.scope_seq));
  }

  async query(sql: string, params: unknown[] = []) {
    const q = sql.replace(/\s+/g, " ").trim();
    this.queryLog.push(q);
    if (q === "BEGIN" || q === "COMMIT" || q === "ROLLBACK" || q.startsWith("SET LOCAL ") || q.startsWith("SELECT pg_advisory_xact_lock")) {
      return { rows: [], rowCount: 0 };
    }
    if (q === "SELECT clock_timestamp() AS checked_at") return { rows: [{ checked_at: new Date() }], rowCount: 1 };
    if (q.startsWith("SELECT id, branch_id, kind, status, merged_into, version FROM crm_people WHERE id=$1")) {
      const p = this.people.get(params[0] as string);
      return { rows: p ? [{ ...p }] : [], rowCount: p ? 1 : 0 };
    }
    if (q.startsWith("SELECT * FROM crm_people WHERE id=ANY($1::uuid[])")) {
      const ids = params[0] as string[];
      const rows = ids.map(id => this.people.get(id)).filter(Boolean).map(p => ({ ...p }));
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith("SELECT 1 FROM crm_erasure_requests WHERE person_id=$1 AND status IN ('VERIFIED','PROCESSING')")) {
      const found = [...this.erasureRequests.values()].some(r => r.person_id === params[0] && (r.status === "VERIFIED" || r.status === "PROCESSING"));
      return { rows: found ? [{ "?column?": 1 }] : [], rowCount: found ? 1 : 0 };
    }
    if (q.includes("AS has_tombstone") && q.includes("AS has_active_lock")) {
      const pid = params[0] as string;
      const has_tombstone = this.tombstones.has(pid);
      const has_active_lock = [...this.erasureRequests.values()].some(r => r.person_id === pid && (r.status === "VERIFIED" || r.status === "PROCESSING"));
      return { rows: [{ has_tombstone, has_active_lock }], rowCount: 1 };
    }
    if (q.startsWith("SELECT EXISTS( SELECT 1 FROM crm_erasure_requests WHERE person_id=$1 AND status IN ('VERIFIED','PROCESSING') ) AS locked")) {
      const locked = [...this.erasureRequests.values()].some(r => r.person_id === params[0] && (r.status === "VERIFIED" || r.status === "PROCESSING"));
      return { rows: [{ locked }], rowCount: 1 };
    }
    if (q.startsWith("SELECT * FROM crm_ml_consents WHERE person_id=$1 AND branch_id=$2 AND enrollment_id=$3 AND class_id=$4 AND model_key=$5 AND purpose=$6 ORDER BY scope_seq DESC LIMIT")) {
      const limit = q.endsWith("LIMIT 2") ? 2 : 1;
      const rows = this.scopeHeads(
        params[0] as string, params[1] as string, params[2] as string,
        params[3] as string, params[4] as string, params[5] as string,
      ).slice(0, limit);
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith("SELECT DISTINCT ON (person_id, branch_id, enrollment_id, class_id, model_key, purpose) * FROM crm_ml_consents WHERE person_id = $1 AND branch_id = $2")) {
      const filtered = this.scopeHeads(params[0] as string, params[1] as string);
      const latest = new Map<string, MlConsentLedgerRow>();
      for (const r of filtered) {
        const key = `${r.enrollment_id}:${r.class_id}:${r.model_key}:${r.purpose}`;
        if (!latest.has(key)) latest.set(key, r);
      }
      const rows = [...latest.values()];
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith("SELECT * FROM crm_ml_consents WHERE person_id = $1 AND branch_id = $2")) {
      let rows = this.mlConsents.filter(r => r.person_id === params[0] && r.branch_id === params[1]);
      let idx = 2;
      if (q.includes("enrollment_id = $")) rows = rows.filter(r => r.enrollment_id === params[idx++]);
      if (q.includes("class_id = $")) rows = rows.filter(r => r.class_id === params[idx++]);
      if (q.includes("model_key = $")) rows = rows.filter(r => r.model_key === params[idx++]);
      if (q.includes("purpose = $")) rows = rows.filter(r => r.purpose === params[idx++]);
      rows.sort((a, b) => Date.parse(String(b.recorded_at)) - Date.parse(String(a.recorded_at)) || Number(b.scope_seq) - Number(a.scope_seq));
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith("SELECT request_hash, resource_id FROM crm_operations WHERE actor_id=$1 AND namespace=$2 AND operation_key=$3")) {
      const op = this.operations.get(`${params[0]}:${params[1]}:${params[2]}`);
      return { rows: op ? [{ request_hash: op.request_hash, resource_id: op.resource_id }] : [], rowCount: op ? 1 : 0 };
    }
    if (q.startsWith("INSERT INTO crm_operations VALUES($1,$2,$3,$4,$5)")) {
      const [actor_id, namespace, operation_key, request_hash, resource_id] = params as string[];
      this.operations.set(`${actor_id}:${namespace}:${operation_key}`, { actor_id, namespace, operation_key, request_hash, resource_id });
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("INSERT INTO crm_ml_consents(")) {
      const isRevokeSql = q.includes("'REVOKE'");
      const p = params;
      const row: MlConsentLedgerRow = isRevokeSql
        ? {
            event_id: p[0] as string,
            person_id: p[1] as string,
            branch_id: p[2] as string,
            enrollment_id: p[3] as string,
            class_id: p[4] as string,
            model_key: p[5] as MlConsentLedgerRow["model_key"],
            purpose: p[6] as MlConsentLedgerRow["purpose"],
            scope_seq: p[7] as number,
            action: "REVOKE",
            prior_event_id: p[8] as string | null,
            grant_event_id: p[9] as string | null,
            person_version: p[10] as number,
            statement_version: p[11] as string,
            statement_sha256: p[12] as string,
            method: "ERASURE_SYSTEM",
            actor_id: p[13] as string,
            valid_from: p[14] as string,
            valid_until: p[15] as string,
            head_digest: p[16] as string,
            recorded_at: new Date().toISOString(),
          }
        : {
            event_id: p[0] as string,
            person_id: p[1] as string,
            branch_id: p[2] as string,
            enrollment_id: p[3] as string,
            class_id: p[4] as string,
            model_key: p[5] as MlConsentLedgerRow["model_key"],
            purpose: p[6] as MlConsentLedgerRow["purpose"],
            scope_seq: p[7] as number,
            action: p[8] as "GRANT" | "REVOKE",
            prior_event_id: p[9] as string | null,
            grant_event_id: p[10] as string | null,
            person_version: p[11] as number,
            statement_version: p[12] as string,
            statement_sha256: p[13] as string,
            method: p[14] as MlConsentLedgerRow["method"],
            actor_id: p[15] as string,
            valid_from: p[16] as string,
            valid_until: p[17] as string,
            head_digest: p[18] as string,
            recorded_at: new Date().toISOString(),
          };
      this.mlConsents.push(row);
      return { rows: [row], rowCount: 1 };
    }
    if (q.startsWith("INSERT INTO crm_audit(")) {
      this.audit.push({
        id: params[0] as string,
        actor_id: params[1] as string,
        action: q.includes("'crm.ml_consent.erasure_revoked'") ? "crm.ml_consent.erasure_revoked" : (params[2] as string),
        target_id: (q.includes("'crm.ml_consent.erasure_revoked'") ? params[2] : params[3]) as string | null,
        branch_id: (q.includes("'crm.ml_consent.erasure_revoked'") ? params[3] : params[4]) as string | null,
        correlation_id: (q.includes("'crm.ml_consent.erasure_revoked'") ? params[4] : params[5]) as string,
        version: (q.includes("'crm.ml_consent.erasure_revoked'") ? params[5] : params[6] ?? null) as number | null,
      });
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("INSERT INTO event_outbox")) {
      return { rows: [{ identical: true }], rowCount: 1 };
    }
    if (q.startsWith("UPDATE crm_people SET full_name='Đã ẩn danh'")) {
      const p = this.people.get(params[0] as string);
      if (p && p.branch_id === params[1]) {
        p.status = "ERASED";
        p.version += 1;
      }
      return { rows: [], rowCount: p ? 1 : 0 };
    }
    if (q.startsWith("INSERT INTO crm_erasure_tombstones")) {
      this.tombstones.add(params[0] as string);
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("UPDATE crm_consents SET status='REVOKED'")) {
      for (const c of this.legacyConsents) {
        if (c.person_id === params[0]) c.status = "REVOKED";
      }
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("UPDATE crm_operations SET request_hash='ERASED' WHERE namespace=$1")) {
      for (const op of this.operations.values()) {
        if (op.namespace === params[0]) op.request_hash = "ERASED";
      }
      return { rows: [], rowCount: 1 };
    }
    if (
      q.startsWith("UPDATE crm_leads SET") ||
      q.startsWith("UPDATE crm_relationships SET") ||
      q.startsWith("UPDATE crm_operations SET request_hash='ERASED'") ||
      q.startsWith("UPDATE crm_erasure_tasks SET") ||
      q.startsWith("UPDATE crm_erasure_requests SET")
    ) {
      return { rows: [], rowCount: 1 };
    }
    throw new Error(`Unexpected SQL in FakeCrmDb: ${q}`);
  }

  asPool(): Pool {
    const client = {
      query: (sql: string, params?: unknown[]) => this.query(sql, params),
      release: () => undefined,
    } as unknown as PoolClient;
    return {
      query: (sql: string, params?: unknown[]) => this.query(sql, params),
      connect: async () => client,
    } as unknown as Pool;
  }
}

const db = new FakeCrmDb();
const auth: AuthConfig = {
  secret: "crm-ml-test-jwt-secret-at-least-32-bytes",
  issuer: "crm-ml-test",
  audience: "crm-ml-test",
  identityUrl: "",
};
const enrollments = new Map<string, EnrollmentRecord>();
const studentMemberships = new Map<string, { learnerId: string; branchId: string }[]>([
  [accountStudentA, [{ learnerId: learnerA, branchId: branchA }]],
  [accountStudentB, [{ learnerId: learnerB, branchId: branchB }]],
]);

let identityServer: Server;
let enrollmentServer: Server;
let crmServer: Server;
let crmUrl = "";
let studentTokenA = "";
let studentTokenB = "";
let staffTokenA = "";
let staffTokenB = "";

async function listen(server: Server) {
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function reqJson(
  path: string,
  method = "GET",
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const response = await fetch(`${crmUrl}${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

beforeAll(async () => {
  identityServer = createServer(async (req, res) => {
    const url = req.url ?? "";
    const token = req.headers.authorization?.slice(7) ?? "";
    try {
      const claims = await verifyAccessToken(token, auth);
      res.setHeader("content-type", "application/json");
      if (req.method === "POST" && url === "/api/v1/auth/introspect") {
        res.end(JSON.stringify({ data: claims }));
        return;
      }
      if (req.method === "GET" && url === "/api/v1/auth/learner") {
        const memberships = studentMemberships.get(claims.sub);
        if (!memberships) {
          res.writeHead(403).end(JSON.stringify({ error: { code: "FORBIDDEN" } }));
          return;
        }
        res.end(JSON.stringify({ data: { accountId: claims.sub, ...memberships[0], memberships } }));
        return;
      }
      res.writeHead(404).end();
    } catch {
      res.writeHead(401).end(JSON.stringify({ error: { code: "UNAUTHORIZED" } }));
    }
  });
  auth.identityUrl = await listen(identityServer);

  enrollmentServer = createServer(async (req, res) => {
    const url = req.url ?? "";
    const token = req.headers.authorization?.slice(7) ?? "";
    try {
      const claims = await verifyAccessToken(token, auth);
      res.setHeader("content-type", "application/json");
      const studentMatch = /^\/api\/v1\/student\/enrollments\/([^/?]+)$/.exec(url);
      if (studentMatch) {
        const rec = enrollments.get(studentMatch[1]);
        const memberships = studentMemberships.get(claims.sub) ?? [];
        if (!rec || !memberships.some(m => m.learnerId === rec.learnerId && m.branchId === rec.branchId)) {
          res.writeHead(403).end(JSON.stringify({ error: { code: "FORBIDDEN" } }));
          return;
        }
        res.end(
          JSON.stringify({
            data: {
              id: rec.id,
              branchId: rec.branchId,
              learnerId: rec.learnerId,
              currentEntitlement: {
                classId: rec.classId,
                state: rec.state,
                expiresAt: rec.expiresAt,
              },
            },
          }),
        );
        return;
      }
      const staffMatch = /^\/api\/v1\/enrollments\/([^/?]+)\/entitlement$/.exec(url);
      if (staffMatch) {
        const rec = enrollments.get(staffMatch[1]);
        if (!rec || !claims.branchIds.includes(rec.branchId)) {
          res.writeHead(403).end(JSON.stringify({ error: { code: "FORBIDDEN" } }));
          return;
        }
        res.end(
          JSON.stringify({
            data: {
              id: rec.id,
              branchId: rec.branchId,
              learnerId: rec.learnerId,
              state: rec.state,
              classId: rec.classId,
            },
          }),
        );
        return;
      }
      res.writeHead(404).end();
    } catch {
      res.writeHead(401).end();
    }
  });
  const enrollmentUrl = await listen(enrollmentServer);

  const app = createCrmApp(db.asPool(), auth, {
    orgUrl: "http://127.0.0.1:1",
    catalogUrl: "http://127.0.0.1:1",
    enrollmentUrl,
    mlConsentSecret: SECRET,
    testPolicyRegistry: FIXTURE_POLICIES,
  });
  crmServer = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => crmServer.once("listening", resolve));
  crmUrl = `http://127.0.0.1:${(crmServer.address() as AddressInfo).port}`;

  studentTokenA = await signAccessToken({ id: accountStudentA, role: "student", branchIds: [branchA] }, randomUUID(), auth);
  studentTokenB = await signAccessToken({ id: accountStudentB, role: "student", branchIds: [branchB] }, randomUUID(), auth);
  staffTokenA = await signAccessToken({ id: accountStaffA, role: "admissions", branchIds: [branchA] }, randomUUID(), auth);
  staffTokenB = await signAccessToken({ id: accountStaffB, role: "admissions", branchIds: [branchB] }, randomUUID(), auth);
});

afterEach(() => {
  db.reset();
  enrollments.clear();
  enrollments.set(enrollA1, { id: enrollA1, learnerId: learnerA, branchId: branchA, classId: classA1, state: "ACTIVE", expiresAt: validUntil });
  enrollments.set(enrollA2, { id: enrollA2, learnerId: learnerA, branchId: branchA, classId: classA2, state: "ACTIVE", expiresAt: validUntil });
  enrollments.set(enrollB1, { id: enrollB1, learnerId: learnerB, branchId: branchB, classId: classB1, state: "ACTIVE", expiresAt: validUntil });
});

afterAll(async () => {
  for (const s of [crmServer, enrollmentServer, identityServer]) {
    await new Promise<void>(resolve => s.close(() => resolve()));
  }
});

describe("CRM M5 ML consent ledger & APIs", () => {
  it("defaults to NOT consented for every model × purpose and ignores ADMISSIONS/MARKETING/COURSE_NOTICES", async () => {
    db.reset();
    for (const modelKey of MlModelKey.options) {
      for (const purpose of MlConsentPurpose.options) {
        const res = await reqJson(
          "/internal/crm/ml-consents/check",
          "POST",
          { personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1, modelKey, purpose },
          { "x-ml-consent-secret": SECRET },
        );
        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({ allowed: false, reason: "NO_CONSENT" });
      }
    }
    const denied = await reqJson("/internal/crm/ml-consents/check", "POST", {
      personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1,
      modelKey: "nlu", purpose: "ML_PERSONALIZED_INFERENCE",
    });
    expect(denied.status).toBe(403);
  });

  it("allows student self-grant for exact cohort/model/purpose and denies cross-user/class/enrollment/branch/model", async () => {
    const grantBody = {
      personId: learnerA,
      branchId: branchA,
      enrollmentId: enrollA1,
      classId: classA1,
      modelKey: "knowledge-tracing",
      purpose: "ML_PERSONALIZED_INFERENCE",
      action: "GRANT",
      expectedScopeSeq: 0,
      priorEventId: null,
      statementVersion: "ml-kt-v1",
      statementText: "Tôi đồng ý dùng mô hình theo dõi kỹ năng trong đợt học này.",
      method: "STUDENT_PORTAL",
      validFrom,
      validUntil,
    };
    // Caller-selected text/version (and policy copied to another model/purpose) is not consent.
    for (const override of [{statementText:"Arbitrary unapproved version of the statement."}, {statementVersion:"invented-v1"},
      {modelKey:"course-ranker"}, {purpose:"ML_MODEL_TRAINING"}]) {
      const denied = await reqJson("/api/v1/student/ml-consents","POST",{...grantBody,...override},
        {authorization:`Bearer ${studentTokenA}`,"idempotency-key":randomUUID()});
      expect(denied.status).toBe(403);
    }
    expect(db.mlConsents).toHaveLength(0);
    vi.stubEnv("NODE_ENV","production");
    try {
      const denied = await reqJson("/api/v1/student/ml-consents","POST",grantBody,
        {authorization:`Bearer ${studentTokenA}`,"idempotency-key":randomUUID()});
      expect(denied.status).toBe(403);
    } finally { vi.unstubAllEnvs(); }
    const granted = await reqJson("/api/v1/student/ml-consents", "POST", grantBody, {
      authorization: `Bearer ${studentTokenA}`,
      "idempotency-key": randomUUID(),
    });
    expect(granted.status, JSON.stringify(granted.body)).toBe(201);
    expect(granted.body.data).toMatchObject({ action: "GRANT", scopeSeq: 1, method: "STUDENT_PORTAL" });

    // Exact match allowed
    const checkStart = db.queryLog.length;
    const ok = await reqJson(
      "/internal/crm/ml-consents/check",
      "POST",
      { personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1, modelKey: "knowledge-tracing", purpose: "ML_PERSONALIZED_INFERENCE" },
      { "x-ml-consent-secret": SECRET },
    );
    expect(ok.body.data.allowed).toBe(true);
    expect(ok.body.data.grantEventId).toBe(granted.body.data.eventId);
    const checkQueries=db.queryLog.slice(checkStart);
    expect(checkQueries[0]).toBe("BEGIN");
    expect(checkQueries[2]).toContain("crm_people WHERE id=$1 FOR UPDATE");
    expect(checkQueries[3]).toContain("AS has_tombstone");
    expect(checkQueries[4]).toContain("ORDER BY scope_seq DESC LIMIT 2");
    expect(checkQueries[5]).toBe("SELECT clock_timestamp() AS checked_at");
    expect(checkQueries[6]).toBe("COMMIT");
    // A syntactically valid stored fixture grant cannot authorize a live request.
    vi.stubEnv("NODE_ENV","production");
    try {
      const restored = await reqJson("/internal/crm/ml-consents/check","POST",
        {personId:learnerA,branchId:branchA,enrollmentId:enrollA1,classId:classA1,modelKey:"knowledge-tracing",purpose:"ML_PERSONALIZED_INFERENCE"},
        {"x-ml-consent-secret":SECRET});
      expect(restored.body.data).toMatchObject({allowed:false,reason:"NO_CONSENT"});
    } finally {vi.unstubAllEnvs();}

    // Other user / branch / enrollment / class / model / purpose all denied
    for (const override of [
      { personId: learnerB, branchId: branchB },
      { enrollmentId: enrollA2 },
      { classId: classA2 },
      { branchId: branchB },
      { modelKey: "duration-estimator" },
      { purpose: "ML_DATA_COLLECTION" },
      { purpose: "ML_MODEL_TRAINING" },
    ]) {
      const check = await reqJson(
        "/internal/crm/ml-consents/check",
        "POST",
        { personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1, modelKey: "knowledge-tracing", purpose: "ML_PERSONALIZED_INFERENCE", ...override },
        { "x-ml-consent-secret": SECRET },
      );
      expect(check.body.data.allowed).toBe(false);
    }

    // Student B cannot grant or read for Learner A
    const forgedGrant = await reqJson("/api/v1/student/ml-consents", "POST", grantBody, {
      authorization: `Bearer ${studentTokenB}`,
      "idempotency-key": randomUUID(),
    });
    expect(forgedGrant.status).toBe(403);
  });

  it("denies staff self-asserted WRITTEN grants even for an active cohort and denies forged methods", async () => {
    const base = {
      enrollmentId: enrollA1,
      classId: classA1,
      modelKey: "course-ranker",
      purpose: "ML_PERSONALIZED_INFERENCE",
      action: "GRANT",
      expectedScopeSeq: 0,
      priorEventId: null,
      statementVersion: "ml-ltr-v1",
      statementText: "Học viên ký đồng ý sử dụng xếp hạng khóa học cá nhân hóa.",
      validFrom,
      validUntil,
    };

    // Staff cannot forge STUDENT_PORTAL method
    const forgedMethod = await reqJson(`/api/v1/crm/people/${learnerA}/ml-consents`, "POST", { ...base, method: "STUDENT_PORTAL" }, {
      authorization: `Bearer ${staffTokenA}`,
      "idempotency-key": randomUUID(),
    });
    expect(forgedMethod.status).toBe(403);

    // Other branch staff denied
    const wrongBranch = await reqJson(`/api/v1/crm/people/${learnerA}/ml-consents`, "POST", { ...base, method: "WRITTEN" }, {
      authorization: `Bearer ${staffTokenB}`,
      "idempotency-key": randomUUID(),
    });
    expect(wrongBranch.status).toBe(403);

    // Contact (non-LEARNER) rejected
    const contactAttempt = await reqJson(`/api/v1/crm/people/${contactA}/ml-consents`, "POST", { ...base, method: "WRITTEN" }, {
      authorization: `Bearer ${staffTokenA}`,
      "idempotency-key": randomUUID(),
    });
    expect(contactAttempt.status).toBe(409);

    // Inactive enrollment rejected
    enrollments.set(enrollA1, { ...enrollments.get(enrollA1)!, state: "CANCELLED" });
    const inactive = await reqJson(`/api/v1/crm/people/${learnerA}/ml-consents`, "POST", { ...base, method: "WRITTEN" }, {
      authorization: `Bearer ${staffTokenA}`,
      "idempotency-key": randomUUID(),
    });
    expect(inactive.status).toBe(403);

    // Even active enrollment cannot authorize an unverified staff assertion.
    enrollments.set(enrollA1, { ...enrollments.get(enrollA1)!, state: "ACTIVE" });
    const ok = await reqJson(`/api/v1/crm/people/${learnerA}/ml-consents`, "POST", { ...base, method: "WRITTEN" }, {
      authorization: `Bearer ${staffTokenA}`,
      "idempotency-key": randomUUID(),
    });
    expect(ok.status).toBe(403);
    expect(db.mlConsents).toHaveLength(0);
  });

  it("handles revocation (even after cohort expiry) and prevents stale idempotency/head replay", async () => {
    const grantKey = randomUUID();
    const grantPayload = {
      personId: learnerA,
      branchId: branchA,
      enrollmentId: enrollA1,
      classId: classA1,
      modelKey: "duration-estimator",
      purpose: "ML_PERSONALIZED_INFERENCE",
      action: "GRANT",
      expectedScopeSeq: 0,
      priorEventId: null,
      statementVersion: "ml-dur-v1",
      statementText: "Tôi đồng ý dùng mô hình ước lượng thời lượng học.",
      method: "STUDENT_PORTAL",
      validFrom,
      validUntil,
    };
    const g1 = await reqJson("/api/v1/student/ml-consents", "POST", grantPayload, {
      authorization: `Bearer ${studentTokenA}`,
      "idempotency-key": grantKey,
    });
    expect(g1.status).toBe(201);

    // Safe idempotent retry while still head
    const g1Retry = await reqJson("/api/v1/student/ml-consents", "POST", grantPayload, {
      authorization: `Bearer ${studentTokenA}`,
      "idempotency-key": grantKey,
    });
    expect(g1Retry.status).toBe(201);
    expect(g1Retry.body.data.eventId).toBe(g1.body.data.eventId);

    // Revoke succeeds even after cohort expires
    enrollments.set(enrollA1, { ...enrollments.get(enrollA1)!, state: "EXPIRED" });
    const r1 = await reqJson("/api/v1/student/ml-consents", "POST", {
      ...grantPayload,
      action: "REVOKE",
      expectedScopeSeq: 1,
      priorEventId: g1.body.data.eventId,
      grantEventId: g1.body.data.eventId,
    }, {
      authorization: `Bearer ${studentTokenA}`,
      "idempotency-key": randomUUID(),
    });
    expect(r1.status).toBe(201);
    expect(r1.body.data).toMatchObject({ action: "REVOKE", scopeSeq: 2, grantEventId: g1.body.data.eventId });

    // Check immediately returns REVOKED
    const afterRevoke = await reqJson("/internal/crm/ml-consents/check", "POST", {
      personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1,
      modelKey: "duration-estimator", purpose: "ML_PERSONALIZED_INFERENCE",
    }, { "x-ml-consent-secret": SECRET });
    expect(afterRevoke.body.data).toMatchObject({ allowed: false, reason: "REVOKED" });

    // Replaying old grant Idempotency-Key after revoke MUST return 409 (never resurrect!)
    // Restore enrollment to ACTIVE so we specifically prove the replay/stale-head fence fires.
    enrollments.set(enrollA1, { ...enrollments.get(enrollA1)!, state: "ACTIVE" });
    const replayedKey = await reqJson("/api/v1/student/ml-consents", "POST", grantPayload, {
      authorization: `Bearer ${studentTokenA}`,
      "idempotency-key": grantKey,
    });
    expect(replayedKey.status).toBe(409);
    expect(replayedKey.body.error.code).toBe("ML_CONSENT_REPLAY_OR_STALE_HEAD");

    // Re-grant creates new eventId/head; checking with old grantEventId or old headDigest fails
    const g2 = await reqJson("/api/v1/student/ml-consents", "POST", {
      ...grantPayload,
      expectedScopeSeq: 2,
      priorEventId: r1.body.data.eventId,
    }, {
      authorization: `Bearer ${studentTokenA}`,
      "idempotency-key": randomUUID(),
    });
    expect(g2.status).toBe(201);
    expect(g2.body.data.eventId).not.toBe(g1.body.data.eventId);

    const staleGrantCheck = await reqJson("/internal/crm/ml-consents/check", "POST", {
      personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1,
      modelKey: "duration-estimator", purpose: "ML_PERSONALIZED_INFERENCE",
      expectedGrantEventId: g1.body.data.eventId,
    }, { "x-ml-consent-secret": SECRET });
    expect(staleGrantCheck.body.data).toMatchObject({ allowed: false, reason: "REPLAY_STALE_GRANT" });

    const staleHeadCheck = await reqJson("/internal/crm/ml-consents/check", "POST", {
      personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1,
      modelKey: "duration-estimator", purpose: "ML_PERSONALIZED_INFERENCE",
      expectedHeadDigest: g1.body.data.headDigest,
    }, { "x-ml-consent-secret": SECRET });
    expect(staleHeadCheck.body.data).toMatchObject({ allowed: false, reason: "REPLAY_STALE_HEAD" });
  });

  it("keeps ML_MODEL_TRAINING independent and denies expired grants", async () => {
    const trainGrant = await reqJson("/api/v1/student/ml-consents", "POST", {
      personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1,
      modelKey: "pace-reminder-bandit", purpose: "ML_MODEL_TRAINING", action: "GRANT",
      expectedScopeSeq: 0, priorEventId: null, statementVersion: "ml-train-v1",
      statementText: "Tôi đồng ý dùng dữ liệu ẩn danh để huấn luyện mô hình nhịp học.",
      method: "STUDENT_PORTAL", validFrom, validUntil,
    }, { authorization: `Bearer ${studentTokenA}`, "idempotency-key": randomUUID() });
    expect(trainGrant.status).toBe(201);

    const trainCheck = await reqJson("/internal/crm/ml-consents/check", "POST", {
      personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1,
      modelKey: "pace-reminder-bandit", purpose: "ML_MODEL_TRAINING",
    }, { "x-ml-consent-secret": SECRET });
    expect(trainCheck.body.data.allowed).toBe(true);

    for (const otherPurpose of ["ML_PERSONALIZED_INFERENCE", "ML_DATA_COLLECTION"]) {
      const otherCheck = await reqJson("/internal/crm/ml-consents/check", "POST", {
        personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1,
        modelKey: "pace-reminder-bandit", purpose: otherPurpose,
      }, { "x-ml-consent-secret": SECRET });
      expect(otherCheck.body.data).toMatchObject({ allowed: false, reason: "NO_CONSENT" });
    }

    const expiredGrant = await reqJson("/api/v1/student/ml-consents", "POST", {
      personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1,
      modelKey: "nlu", purpose: "ML_PERSONALIZED_INFERENCE", action: "GRANT",
      expectedScopeSeq: 0, priorEventId: null, statementVersion: "ml-nlu-expired-fixture-v1",
      statementText: "Tôi đồng ý thử nghiệm NLU trong giai đoạn trước đây.",
      method: "STUDENT_PORTAL", validFrom: expiredFrom, validUntil: expiredUntil,
    }, { authorization: `Bearer ${studentTokenA}`, "idempotency-key": randomUUID() });
    expect(expiredGrant.status).toBe(201);

    const expiredCheck = await reqJson("/internal/crm/ml-consents/check", "POST", {
      personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1,
      modelKey: "nlu", purpose: "ML_PERSONALIZED_INFERENCE",
    }, { "x-ml-consent-secret": SECRET });
    expect(expiredCheck.body.data).toMatchObject({ allowed: false, reason: "EXPIRED" });
  });

  it("blocks active erasure lock, revokes all active ML consents on anonymization, and emits audit without storing statement text", async () => {
    const stmt = "Nội dung câu đồng ý ML có thể dài nhưng không được lưu thô vào ledger.";
    const granted = await reqJson("/api/v1/student/ml-consents", "POST", {
      personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1,
      modelKey: "nlu", purpose: "ML_PERSONALIZED_INFERENCE", action: "GRANT",
      expectedScopeSeq: 0, priorEventId: null, statementVersion: "ml-nlu-erasure-fixture-v1",
      statementText: stmt, method: "STUDENT_PORTAL", validFrom, validUntil,
    }, { authorization: `Bearer ${studentTokenA}`, "idempotency-key": randomUUID() });
    expect(granted.status).toBe(201);
    expect(JSON.stringify(db.mlConsents)).not.toContain(stmt);

    // Privacy lock denies check and blocks new GRANT
    const erasureId = randomUUID();
    db.erasureRequests.set(erasureId, { id: erasureId, person_id: learnerA, branch_id: branchA, status: "VERIFIED" });
    const lockedCheck = await reqJson("/internal/crm/ml-consents/check", "POST", {
      personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1,
      modelKey: "nlu", purpose: "ML_PERSONALIZED_INFERENCE",
    }, { "x-ml-consent-secret": SECRET });
    expect(lockedCheck.body.data).toMatchObject({ allowed: false, reason: "PRIVACY_LOCKED" });

    // Anonymization appends ERASURE_SYSTEM revocation + audit + scrubs operations
    const pool = db.asPool();
    const client = await pool.connect();
    await anonymizeCrmSubject(client, { id: erasureId, person_id: learnerA, branch_id: branchA }, accountStaffA);
    expect(db.mlConsents.at(-1)).toMatchObject({
      action: "REVOKE",
      method: "ERASURE_SYSTEM",
      grant_event_id: granted.body.data.eventId,
    });
    expect(db.audit.some(a => a.action === "crm.ml_consent.erasure_revoked" && a.target_id === learnerA)).toBe(true);
    expect([...db.operations.values()].filter(o => o.namespace === `ml-consent:${learnerA}`).every(o => o.request_hash === "ERASED")).toBe(true);

    const erasedCheck = await reqJson("/internal/crm/ml-consents/check", "POST", {
      personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1,
      modelKey: "nlu", purpose: "ML_PERSONALIZED_INFERENCE",
    }, { "x-ml-consent-secret": SECRET });
    expect(erasedCheck.body.data).toMatchObject({ allowed: false, reason: "SUBJECT_ERASED" });
  });

  it("registers 0005_ml_consents migration with append-only and trigger guards", async () => {
    const migrateSrc = await readFile(new URL("./migrate.ts", import.meta.url), "utf8");
    const sql = await readFile(new URL("../migrations/0005_ml_consents.sql", import.meta.url), "utf8");
    expect(migrateSrc).toContain('"0005_ml_consents"');
    expect(sql).toContain("CREATE TABLE crm_ml_consents");
    expect(sql).toContain("BEFORE UPDATE OR DELETE ON crm_ml_consents");
    expect(sql).toContain("BEFORE TRUNCATE ON crm_ml_consents");
    expect(sql).toContain("ML_PERSONALIZED_INFERENCE");
    expect(sql).toContain("ML_DATA_COLLECTION");
    expect(sql).toContain("ML_MODEL_TRAINING");
  });

  it("allows explicit GRANT and REVOKE of APPROVED_ML_CONSENT_POLICIES in production", async () => {
    const { APPROVED_ML_CONSENT_POLICIES } = await import("@spacex/contracts");
    const policy = APPROVED_ML_CONSENT_POLICIES.find(p => p.modelKey === "knowledge-tracing")!;
    vi.stubEnv("NODE_ENV", "production");
    try {
      const grantBody = {
        personId: learnerA,
        branchId: branchA,
        enrollmentId: enrollA1,
        classId: classA1,
        modelKey: policy.modelKey,
        purpose: policy.purpose,
        action: "GRANT",
        expectedScopeSeq: 0,
        priorEventId: null,
        statementVersion: policy.statementVersion,
        statementText: policy.statementText,
        method: "STUDENT_PORTAL",
        validFrom,
        validUntil,
      };
      const g = await reqJson("/api/v1/student/ml-consents", "POST", grantBody, {
        authorization: `Bearer ${studentTokenA}`,
        "idempotency-key": randomUUID(),
      });
      expect(g.status, JSON.stringify(g.body)).toBe(201);

      const allowed = await reqJson("/internal/crm/ml-consents/check", "POST", {
        personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1,
        modelKey: policy.modelKey, purpose: policy.purpose,
      }, { "x-ml-consent-secret": SECRET });
      expect(allowed.body.data.allowed).toBe(true);

      const r = await reqJson("/api/v1/student/ml-consents", "POST", {
        ...grantBody,
        action: "REVOKE",
        expectedScopeSeq: 1,
        priorEventId: g.body.data.eventId,
        grantEventId: g.body.data.eventId,
      }, {
        authorization: `Bearer ${studentTokenA}`,
        "idempotency-key": randomUUID(),
      });
      expect(r.status).toBe(201);

      const revoked = await reqJson("/internal/crm/ml-consents/check", "POST", {
        personId: learnerA, branchId: branchA, enrollmentId: enrollA1, classId: classA1,
        modelKey: policy.modelKey, purpose: policy.purpose,
      }, { "x-ml-consent-secret": SECRET });
      expect(revoked.body.data).toMatchObject({ allowed: false, reason: "REVOKED" });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
