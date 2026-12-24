import { randomUUID } from "node:crypto";
import express from "express";
import type { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@spacex/http";
import type { AuthConfig } from "@spacex/auth";
import { registerLearnerRoutes, type LearnerConfig } from "./learner.js";

interface AccountRow { id: string; email: string; name: string; password_hash: string; role: string; branch_ids: string[]; active: boolean }
interface IdentityRow { account_id: string; learner_id: string; branch_id: string; verified_by: string; enrollment_id: string | null; created_at: Date }
interface ChallengeRow {
  id: string; enrollment_id?: string; learner_id?: string; branch_id?: string; email?: string; account_id?: string;
  session_binding: string; purpose?: string; code_hash: string; expires_at: Date; failures: number;
  consumed_at: Date | null; delivery_ref: string | null; created_at: Date;
}

function makeFakePool() {
  const accounts: AccountRow[] = [];
  const identities: IdentityRow[] = [];
  const standardChallenges: ChallengeRow[] = [];
  const checkoutChallenges: ChallengeRow[] = [];
  const audits: Array<{ actor: string; action: string; target: string }> = [];

  async function query(sql: string, params: unknown[] = []) {
    const s = sql.replace(/\s+/g, " ").trim();
    if (s === "BEGIN" || s === "COMMIT" || s === "ROLLBACK" || s.startsWith("SELECT pg_advisory_xact_lock")) return { rows: [], rowCount: 0 };
    if (s.startsWith("DELETE FROM checkout_otp_challenges")) return { rows: [], rowCount: 0 };
    if (s.startsWith("INSERT INTO identity_audit")) {
      audits.push({ actor: String(params[1]), action: String(params[2]), target: String(params[3]) });
      return { rows: [], rowCount: 1 };
    }
    if (s.includes("FROM accounts a JOIN learner_identities l")) {
      const email = String(params[0]);
      const acc = accounts.find(a => a.email === email && a.active && a.role === "student");
      const idn = acc && identities.find(i => i.account_id === acc.id && acc.branch_ids.includes(i.branch_id));
      return acc && idn ? { rows: [{ ...acc, learner_id: idn.learner_id, branch_id: idn.branch_id }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (s === "SELECT role,active FROM accounts WHERE email=$1") {
      const acc = accounts.find(a => a.email === params[0]);
      return { rows: acc ? [{ role: acc.role, active: acc.active }] : [], rowCount: acc ? 1 : 0 };
    }
    if (s.startsWith("SELECT * FROM accounts WHERE email=$1")) {
      const acc = accounts.find(a => a.email === params[0]);
      return { rows: acc ? [{ ...acc }] : [], rowCount: acc ? 1 : 0 };
    }
    if (s.startsWith("INSERT INTO accounts(")) {
      const existing = accounts.find(a => a.email === params[1]);
      if (existing) return { rows: [], rowCount: 0 };
      const acc: AccountRow = { id: String(params[0]), email: String(params[1]), name: String(params[2]), password_hash: String(params[3]), role: "student", branch_ids: [...(params[4] as string[])], active: true };
      accounts.push(acc);
      return { rows: [{ ...acc }], rowCount: 1 };
    }
    if (s.startsWith("UPDATE accounts SET branch_ids=$2")) {
      const acc = accounts.find(a => a.id === params[0]);
      if (acc) acc.branch_ids = [...(params[1] as string[])];
      return { rows: acc ? [{ ...acc }] : [], rowCount: acc ? 1 : 0 };
    }
    if (s.startsWith("INSERT INTO learner_identities(")) {
      const exists = identities.find(i => i.learner_id === params[1]);
      if (exists) return { rows: [], rowCount: 0 };
      identities.push({ account_id: String(params[0]), learner_id: String(params[1]), branch_id: String(params[2]), verified_by: String(params[0]), enrollment_id: String(params[3]), created_at: new Date() });
      return { rows: [], rowCount: 1 };
    }
    if (s === "SELECT * FROM learner_identities WHERE learner_id=$1") {
      const row = identities.find(i => i.learner_id === params[0]);
      return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 };
    }
    if (s.startsWith("UPDATE learner_identities SET enrollment_id=$2")) {
      const row = identities.find(i => i.learner_id === params[0]);
      if (row) row.enrollment_id = String(params[1]);
      return { rows: [], rowCount: row ? 1 : 0 };
    }
    if (s.startsWith("SELECT 1 FROM learner_identities WHERE account_id=$1")) {
      const count = identities.filter(i => i.account_id === params[0] && (params[1] as string[]).includes(i.branch_id)).length;
      return { rows: count ? [{}] : [], rowCount: count };
    }
    if (s.includes("FROM checkout_otp_challenges WHERE email=$1")) {
      const count = checkoutChallenges.filter(c => c.email === params[0]).length;
      return { rows: [{ count, retry_after: 900 }], rowCount: 1 };
    }
    if (s.includes("FROM otp_challenges WHERE account_id=$1")) {
      const count = standardChallenges.filter(c => c.account_id === params[0]).length;
      return { rows: [{ count, retry_after: 900 }], rowCount: 1 };
    }
    if (s.startsWith("INSERT INTO checkout_otp_challenges(")) {
      const expires_at = new Date(Date.now() + 5 * 60_000);
      checkoutChallenges.push({
        id: String(params[0]), enrollment_id: String(params[1]), learner_id: String(params[2]), branch_id: String(params[3]),
        email: String(params[4]), session_binding: String(params[5]), code_hash: String(params[6]),
        expires_at, failures: 0, consumed_at: null, delivery_ref: null, created_at: new Date(),
      });
      return { rows: [{ expires_at }], rowCount: 1 };
    }
    if (s.startsWith("INSERT INTO otp_challenges(")) {
      const expires_at = new Date(Date.now() + 5 * 60_000);
      standardChallenges.push({
        id: String(params[0]), account_id: String(params[1]), session_binding: String(params[2]), purpose: String(params[3]),
        code_hash: String(params[4]), expires_at, failures: 0, consumed_at: null, delivery_ref: null, created_at: new Date(),
      });
      return { rows: [{ expires_at }], rowCount: 1 };
    }
    if (s === "UPDATE checkout_otp_challenges SET delivery_ref=$2 WHERE id=$1") {
      const row = checkoutChallenges.find(c => c.id === params[0]);
      if (row) row.delivery_ref = String(params[1]);
      return { rows: [], rowCount: row ? 1 : 0 };
    }
    if (s === "UPDATE otp_challenges SET delivery_ref=$2 WHERE id=$1") {
      const row = standardChallenges.find(c => c.id === params[0]);
      if (row) row.delivery_ref = String(params[1]);
      return { rows: [], rowCount: row ? 1 : 0 };
    }
    if (s === "SELECT 1 FROM otp_challenges WHERE id=$1") {
      const row = standardChallenges.find(c => c.id === params[0]);
      return { rows: row ? [{}] : [], rowCount: row ? 1 : 0 };
    }
    if (s === "SELECT email FROM checkout_otp_challenges WHERE id=$1") {
      const row = checkoutChallenges.find(c => c.id === params[0]);
      return { rows: row ? [{ email: row.email }] : [], rowCount: row ? 1 : 0 };
    }
    if (s.startsWith("SELECT *,expires_at>clock_timestamp() AS valid FROM checkout_otp_challenges WHERE id=$1")) {
      const row = checkoutChallenges.find(c => c.id === params[0]);
      return { rows: row ? [{ ...row, valid: row.expires_at.getTime() > Date.now() }] : [], rowCount: row ? 1 : 0 };
    }
    if (s.startsWith("SELECT a.* FROM accounts a JOIN otp_challenges o")) {
      const ch = standardChallenges.find(c => c.id === params[0]);
      const acc = ch && accounts.find(a => a.id === ch.account_id);
      return { rows: acc ? [{ ...acc }] : [], rowCount: acc ? 1 : 0 };
    }
    if (s.startsWith("SELECT *,expires_at>clock_timestamp() AS valid FROM otp_challenges WHERE id=$1")) {
      const row = standardChallenges.find(c => c.id === params[0]);
      return { rows: row ? [{ ...row, valid: row.expires_at.getTime() > Date.now() }] : [], rowCount: row ? 1 : 0 };
    }
    if (s === "UPDATE checkout_otp_challenges SET failures=failures+1 WHERE id=$1") {
      const row = checkoutChallenges.find(c => c.id === params[0]);
      if (row) row.failures += 1;
      return { rows: [], rowCount: row ? 1 : 0 };
    }
    if (s === "UPDATE otp_challenges SET failures=failures+1 WHERE id=$1") {
      const row = standardChallenges.find(c => c.id === params[0]);
      if (row) row.failures += 1;
      return { rows: [], rowCount: row ? 1 : 0 };
    }
    if (s === "UPDATE checkout_otp_challenges SET consumed_at=clock_timestamp() WHERE id=$1") {
      const row = checkoutChallenges.find(c => c.id === params[0]);
      if (row) row.consumed_at = new Date();
      return { rows: [], rowCount: row ? 1 : 0 };
    }
    if (s === "UPDATE otp_challenges SET consumed_at=clock_timestamp() WHERE id=$1") {
      const row = standardChallenges.find(c => c.id === params[0]);
      if (row) row.consumed_at = new Date();
      return { rows: [], rowCount: row ? 1 : 0 };
    }
    throw new Error(`Unhandled SQL in test: ${s}`);
  }

  const pool = {
    query,
    connect: async () => ({ query, release: () => undefined }),
  } as unknown as Pool;

  return { pool, accounts, identities, standardChallenges, checkoutChallenges, audits };
}

function setupServer(db: ReturnType<typeof makeFakePool>) {
  const app = express();
  app.use(express.json());
  const auth = { secret: "x".repeat(40) } as unknown as AuthConfig;
  const config: LearnerConfig = {
    crmUrl: "http://crm.test",
    notificationUrl: "http://notification.test",
    notificationSecret: "n".repeat(40),
    enrollmentUrl: "http://enrollment.test",
    enrollmentSecret: "e".repeat(40),
  };
  registerLearnerRoutes(
    app,
    db.pool,
    auth,
    config,
    async () => { throw new HttpError(401, "UNAUTHORIZED", "unauthenticated"); },
    async (_c, account) => ({ accessToken: "tok", user: { id: account.id, email: account.email, role: account.role } }),
  );
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof HttpError) { res.status(err.status).json({ error: { code: err.code, message: err.message } }); return; }
    res.status(500).json({ error: { code: "INTERNAL", message: String(err) } });
  });
  const server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Failed to bind");
  return { server, url: `http://127.0.0.1:${address.port}` };
}

const realFetch = globalThis.fetch;
afterEach(() => { vi.restoreAllMocks(); });

describe("learner OTP recovery for confirmed self-registrations", () => {
  it("allows an unverified confirmed self-registration to request and verify OTP from /student/login", async () => {
    const db = makeFakePool();
    const { server, url } = setupServer(db);
    const learnerId = randomUUID(), enrollmentId = randomUUID(), branchId = randomUUID();
    let sentCode = "";

    vi.stubGlobal("fetch", async (target: string | URL | Request, init?: RequestInit) => {
      const targetUrl = String(target);
      if (targetUrl.startsWith(url)) return realFetch(target, init);
      if (targetUrl.endsWith("/internal/enrollment/self-registration/by-email")) {
        const body = JSON.parse(String(init?.body)) as { email: string };
        if (body.email !== "thca2712@gmail.com") return new Response(JSON.stringify({ error: { code: "CHECKOUT_NOT_FOUND" } }), { status: 404 });
        return new Response(JSON.stringify({ data: { enrollmentId, learnerId, branchId, email: "thca2712@gmail.com", name: "Ruby", enrollments: [{ enrollmentId, learnerId, branchId }] } }), { status: 200 });
      }
      if (targetUrl.endsWith("/internal/notification/otp")) {
        sentCode = (JSON.parse(String(init?.body)) as { code: string }).code;
        return new Response(JSON.stringify({ data: { intentId: randomUUID() } }), { status: 201 });
      }
      throw new Error(`Unexpected fetch: ${targetUrl}`);
    });

    try {
      const sessionId = randomUUID();
      const reqRes = await fetch(`${url}/api/v1/auth/otp/request`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "thca2712@gmail.com", challengeSessionId: sessionId, purpose: "STUDENT_LOGIN" }),
      });
      expect(reqRes.status).toBe(201);
      const { data: { challengeId } } = await reqRes.json() as { data: { challengeId: string } };
      expect(sentCode).toMatch(/^\d{6}$/);
      expect(db.checkoutChallenges).toHaveLength(1);
      expect(db.accounts).toHaveLength(0);

      // Wrong code increments failures and returns 401 OTP_INVALID
      const badVerify = await fetch(`${url}/api/v1/auth/otp/verify`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ challengeId, challengeSessionId: sessionId, purpose: "STUDENT_LOGIN", code: sentCode === "000000" ? "000001" : "000000" }),
      });
      expect(badVerify.status).toBe(401);
      expect(((await badVerify.json()) as { error: { code: string } }).error.code).toBe("OTP_INVALID");
      expect(db.checkoutChallenges[0].failures).toBe(1);

      // Valid code activates account and links learner identity
      const okVerify = await fetch(`${url}/api/v1/auth/otp/verify`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ challengeId, challengeSessionId: sessionId, purpose: "STUDENT_LOGIN", code: sentCode }),
      });
      expect(okVerify.status).toBe(200);
      expect(db.accounts).toHaveLength(1);
      expect(db.accounts[0].email).toBe("thca2712@gmail.com");
      expect(db.identities).toHaveLength(1);
      expect(db.identities[0].enrollment_id).toBe(enrollmentId);
      expect(db.checkoutChallenges[0].consumed_at).not.toBeNull();
      expect(db.audits.some(a => a.action === "learner.checkout_verified" && a.target === enrollmentId)).toBe(true);
    } finally {
      server.close();
    }
  });

  it("rejects unknown or typo emails (.con) with 401 OTP_INVALID", async () => {
    const db = makeFakePool();
    const { server, url } = setupServer(db);
    vi.stubGlobal("fetch", async (target: string | URL | Request, init?: RequestInit) => {
      if (String(target).startsWith(url)) return realFetch(target, init);
      return new Response(JSON.stringify({ error: { code: "CHECKOUT_NOT_FOUND" } }), { status: 404 });
    });
    try {
      const res = await fetch(`${url}/api/v1/auth/otp/request`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "thca2712@gmail.con", challengeSessionId: randomUUID(), purpose: "STUDENT_LOGIN" }),
      });
      expect(res.status).toBe(401);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("OTP_INVALID");
    } finally {
      server.close();
    }
  });

  it("rejects non-student or inactive accounts without querying enrollment", async () => {
    const db = makeFakePool();
    db.accounts.push({ id: randomUUID(), email: "staff@spacex.test", name: "Staff", password_hash: "x", role: "admissions", branch_ids: [], active: true });
    const fetchSpy = vi.fn();
    const { server, url } = setupServer(db);
    vi.stubGlobal("fetch", async (target: string | URL | Request, init?: RequestInit) => {
      if (String(target).startsWith(url)) return realFetch(target, init);
      return fetchSpy(target, init);
    });
    try {
      const res = await fetch(`${url}/api/v1/auth/otp/request`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "staff@spacex.test", challengeSessionId: randomUUID(), purpose: "STUDENT_LOGIN" }),
      });
      expect(res.status).toBe(401);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      server.close();
    }
  });

  it("links newly confirmed unlinked self-registration enrollments for returning students", async () => {
    const db = makeFakePool();
    const accountId = randomUUID(), branchA = randomUUID(), branchB = randomUUID();
    const learner1 = randomUUID(), enrollment1 = randomUUID(), learner2 = randomUUID(), enrollment2 = randomUUID();
    db.accounts.push({ id: accountId, email: "returning@gmail.com", name: "Ruby", password_hash: "x", role: "student", branch_ids: [branchA], active: true });
    db.identities.push({ account_id: accountId, learner_id: learner1, branch_id: branchA, verified_by: accountId, enrollment_id: enrollment1, created_at: new Date() });
    let sentCode = "";

    vi.stubGlobal("fetch", async (target: string | URL | Request, init?: RequestInit) => {
      const targetUrl = String(target);
      if (targetUrl.startsWith(url)) return realFetch(target, init);
      if (targetUrl.endsWith("/internal/notification/otp")) {
        sentCode = (JSON.parse(String(init?.body)) as { code: string }).code;
        return new Response(JSON.stringify({ data: { intentId: randomUUID() } }), { status: 201 });
      }
      if (targetUrl.endsWith("/internal/enrollment/self-registration/by-email")) {
        return new Response(JSON.stringify({
          data: {
            enrollmentId: enrollment1, learnerId: learner1, branchId: branchA, email: "returning@gmail.com", name: "Ruby",
            enrollments: [
              { enrollmentId: enrollment1, learnerId: learner1, branchId: branchA },
              { enrollmentId: enrollment2, learnerId: learner2, branchId: branchB },
            ],
          },
        }), { status: 200 });
      }
      throw new Error(`Unexpected fetch: ${targetUrl}`);
    });

    const { server, url } = setupServer(db);
    try {
      const sessionId = randomUUID();
      const reqRes = await fetch(`${url}/api/v1/auth/otp/request`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "returning@gmail.com", challengeSessionId: sessionId, purpose: "STUDENT_LOGIN" }),
      });
      expect(reqRes.status).toBe(201);
      const { data: { challengeId } } = await reqRes.json() as { data: { challengeId: string } };
      const okVerify = await fetch(`${url}/api/v1/auth/otp/verify`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ challengeId, challengeSessionId: sessionId, purpose: "STUDENT_LOGIN", code: sentCode }),
      });
      expect(okVerify.status).toBe(200);
      expect(db.identities).toHaveLength(2);
      expect(db.identities.some(i => i.enrollment_id === enrollment2)).toBe(true);
      expect(db.accounts[0].branch_ids).toContain(branchB);
    } finally {
      server.close();
    }
  });
});
