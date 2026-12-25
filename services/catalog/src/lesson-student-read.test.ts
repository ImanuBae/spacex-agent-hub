import { once } from "node:events";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLessonBase } from "@spacex/contracts/dist/lesson-base.server.js";
import { studentLessons } from "@spacex/contracts/dist/lesson-source.js";
import { createApp } from "./app.js";
import { registerLessonStudentRead } from "./lesson-student-read.js";

const accountId = randomUUID(), learnerId = randomUUID(), branchId = randomUUID(), classId = randomUUID();
const courseId = randomUUID(), packageId = randomUUID(), classRunId = randomUUID(), id = randomUUID();
const courseCode = "DEMO-PYTHON", lessonId = "lists";
const body = { accountId, courseCode, lessonId };
const manual = { ...body, manualCourseCode: courseCode, selection: { scope: "manual" } };
const selection = { scope: "enrollment", enrollmentId: id };
const me = { id: accountId, role: "student", active: true };
const linked = { accountId, learnerId, branchId, memberships: [{ learnerId, branchId }] };
const row = { id, branchId, learnerId, status: "CONFIRMED", version: 5, snapshot: { packageId, classId, courseId },
  currentEntitlement: { classId, packageId, seatId: randomUUID(), holdId: randomUUID(),
    state: "ACTIVE", version: 9, expiresAt: null } };
const offer = { courseId, courseCode, packageId, visible: true, sellable: true, selfStudy: false };
const run = { classId, packageId, branchId, courseId, classRunId, version: 6, position: 0,
  selfPaced: false, status: "OPEN", holdStatus: "COMMITTED" };
const base = createLessonBase(courseCode, studentLessons(courseCode)!.lessons.find(l => l.id === lessonId)!, { source: "legacy" });
const block = { schemaVersion: 1, id: randomUUID(), published: true, kind: "flashcards",
  cards: [{ id: randomUUID(), front: "Front", back: "Back" }] };
const release = { id: randomUUID(), scope: "class", revision: 2, course_id: courseId, lesson_key: lessonId,
  branch_id: branchId, package_id: packageId, class_id: classId, run_key: classRunId,
  state: "published", schema_version: 1, published_at: new Date(0), withdrawn_at: null,
  starts_at: new Date(0), ends_at: null, revoked_at: null, base_ref: base.baseRef,
  base_snapshot: base.baseSnapshot, blocks: [block] };
const secret = "synthetic-lesson-read-test-credential";
const seatSecret = "synthetic-seat-authority-test-credential";
const originalFetch = globalThis.fetch;
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

interface Options {
  enabled?: boolean; credential?: string; input?: unknown; who?: unknown; identity?: unknown;
  membershipStatus?: number; list?: unknown[]; detail?: unknown; last?: unknown;
  offers?: unknown[]; seats?: unknown[]; releases?: unknown[]; expireOnCommit?: boolean; grants?: string;
}
async function read(opts: Options = {}) {
  const calls: string[] = [];
  const start = Date.now();
  let details = 0;
  const query = vi.fn(async (sql: string, args?: unknown[]) => {
    calls.push(sql);
    if (sql.includes("JOIN course_packages")) return { rows: opts.offers ?? [offer] };
    if (sql.includes("SELECT id, code FROM courses")) return { rows: [{ id: courseId, code: courseCode }] };
    if (sql.includes("FROM lesson_releases")) return { rows: opts.releases ?? [] };
    if (sql === "COMMIT" && opts.expireOnCommit) vi.spyOn(Date, "now").mockReturnValue(start + 61000);
    return { command: sql, rows: [], args };
  });
  const pool = { query, connect: async () => ({ query, release: vi.fn() }) } as unknown as Pool;
  vi.stubGlobal("fetch", vi.fn(async (url: URL, init: RequestInit) => {
    const path = url.pathname;
    calls.push(path);
    const response = (data: unknown) => Response.json({ data });
    if (path === "/internal/classes/lesson-seat-authority") {
      expect(init.headers).toHaveProperty("x-lesson-seat-secret", seatSecret);
      expect(init.headers).not.toHaveProperty("authorization");
      expect(JSON.parse(String(init.body)).seats[0]).toMatchObject({ classId, packageId, courseId,
        learnerId, branchId, holdId: row.currentEntitlement.holdId, seatId: row.currentEntitlement.seatId });
      return response(opts.seats ?? [{ ...run, readAt: new Date(start).toISOString() }]);
    }
    expect(init.headers).toEqual({ authorization: "Bearer synthetic" });
    if (path === "/api/v1/auth/me") return response(opts.who ?? me);
    if (path === "/api/v1/auth/learner") {
      if (opts.membershipStatus) return Response.json({ error: {
        code: "FORBIDDEN", message: "Learner authority denied",
      } }, { status: opts.membershipStatus });
      return response(opts.identity ?? linked);
    }
    if (path === "/api/v1/student/enrollments") return response(opts.list ?? [row]);
    if (path === "/api/v1/student/enrollments/" + id) {
      details++;
      return response((opts.input === undefined || details > 1 ? opts.last : opts.detail) ?? row);
    }
    throw new Error("unexpected owner");
  }));
  const app = createApp("student-read", app => registerLessonStudentRead(app, pool, {
    enabled: opts.enabled ?? true, secret, seatSecret, identityUrl: "https://iam.test",
    enrollmentUrl: "https://enrollment.test", classUrl: "https://classes.test",
    manualGrants: opts.grants ?? JSON.stringify({ [accountId]: [courseCode] }),
  }));
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const { port } = server.address() as AddressInfo;
    const response = await originalFetch("http://127.0.0.1:" + port + "/internal/lessons/student-read", {
      method: "POST", headers: { "content-type": "application/json", "x-lesson-read-secret": opts.credential ?? secret,
        authorization: "Bearer synthetic" }, body: JSON.stringify(opts.input ?? body),
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    const raw = await response.text();
    for (const key of [accountId, learnerId, branchId, classRunId, seatSecret, "correctChoiceId", "publicChecks", "starter"])
      expect(raw).not.toContain(key);
    return { status: response.status, json: JSON.parse(raw), calls, query, details };
  } finally { server.close(); }
}

describe("student lesson read", () => {
  it("is default-off, service guarded and rejects caller proofs before I/O", async () => {
    for (const [opts, expected] of [[{ enabled: false }, 404], [{ credential: "invalid" }, 403],
      [{ input: { ...body, verified: true } }, 400], [{ input: { ...body, classRunId } }, 400],
      [{ input: { ...body, manualCourseCode: "OTHER" } }, 400]] as const) {
      const result = await read(opts);
      expect(result.status).toBe(expected);
      expect(result.calls).toEqual([]);
    }
  });
  it("allows a matching sellable manual grant without learner, and no other fallback", async () => {
    const opts = { input: manual, membershipStatus: 403 };
    const result = await read(opts);
    expect(result.status).toBe(200);
    expect(result.json.data.selection).toEqual({ scope: "manual" });
    expect(result.calls).not.toContain("/api/v1/student/enrollments");
    expect((await read({ ...opts, grants: "{}" })).status).toBe(403);
    expect((await read({ ...opts, offers: [{ ...offer, sellable: false }] })).status).toBe(403);
    expect((await read({ ...opts, membershipStatus: 500 })).status).toBe(503);
    expect((await read({ ...opts, who: { ...me, active: false } })).status).toBe(403);
    expect((await read({ ...opts, who: { ...me, role: "STUDENT" } })).status).toBe(403);
  });
  it("requires exact membership and rejects duplicate enrollments", async () => {
    expect((await read({ identity: { ...linked, accountId: randomUUID() } })).status).toBe(403);
    expect((await read({ list: [{ ...row, branchId: randomUUID() }] })).status).toBe(403);
    expect((await read({ list: [row, row] })).status).toBe(503);
    expect((await read({ membershipStatus: 403 })).status).toBe(403);
  });
  it("returns reselectable choices at cap without N+1 detail requests", async () => {
    const other = Array.from({ length: 99 }, () => ({ ...row, id: randomUUID(), status: "PENDING_HOLD" }));
    const result = await read({ list: [row, ...other] });
    expect(result.json.data).toEqual({ kind: "choose", choices: [selection], truncated: true });
    expect(result.details).toBe(0);
    const both = await read({ input: { ...body, manualCourseCode: courseCode } });
    expect(both.json.data.choices).toEqual([selection, { scope: "manual" }]);
    const selected = await read({ input: { ...body, selection } });
    expect(selected.details).toBe(2);
    expect(selected.calls).not.toContain("/api/v1/student/enrollments");
    expect(selected.json.data.selection).toEqual(selection);
  });
  it("uses the exact delisted package, nullable expiry and current transferred seat", async () => {
    const changed = { ...row, snapshot: { packageId: randomUUID(), courseId: randomUUID(), classId: randomUUID() } };
    const result = await read({ list: [changed], last: changed, offers: [{ ...offer, visible: false, sellable: false }],
      releases: [release] });
    expect(result.status).toBe(200);
    expect(result.json.data.lesson.blocks.at(-1)).toMatchObject({ kind: "flashcards" });
    expect(result.json.data.lesson.baseRef).toEqual(base.baseRef);
    const query = result.query.mock.calls.find(([sql]) => sql.includes("FROM lesson_releases"))!;
    expect(query[1]).toEqual([courseId, lessonId, "class", branchId, packageId, classId, classRunId]);
    expect(query[0]).toContain("FOR SHARE OF r, e");
    expect(result.calls.some(sql => sql.includes("courses WHERE id=$1 FOR SHARE"))).toBe(true);
    expect(result.calls.at(-1)).toBe("COMMIT");
  });
  it("paid self-study requires a real seat and stays base only", async () => {
    const opts = { offers: [{ ...offer, selfStudy: true }], releases: [release] };
    const success = await read({ ...opts, seats: [{ ...run, selfPaced: true, readAt: new Date().toISOString() }] });
    expect(success.status).toBe(200);
    expect(success.json.data.lesson).not.toHaveProperty("releaseId");
    expect(success.calls.some(sql => sql.includes("FROM lesson_releases"))).toBe(false);
    expect((await read({ ...opts, seats: [] })).status).toBe(403);
    expect((await read(opts)).status).toBe(503);
  });
  it.each([{ seatId: randomUUID() }, { holdId: randomUUID() }, { classId: randomUUID() }, { packageId: randomUUID() },
    { version: 10 }, { state: "SUSPENDED" }, { expiresAt: new Date(0).toISOString() }])(
    "rejects enrollment drift after witness %#", async change => {
      const result = await read({ last: { ...row, currentEntitlement: { ...row.currentEntitlement, ...change } } });
      expect(result.status).toBe(403);
      expect(result.calls).not.toContain("BEGIN");
    });
  it("detects changed enrollment version or payment while ignoring a past HELD deadline", async () => {
    const confirmed = { ...row, paymentRequestId: randomUUID(), holdExpiresAt: new Date(0).toISOString() };
    expect((await read({ list: [confirmed], last: confirmed })).status).toBe(200);
    for (const diff of [{ version: row.version + 1 }, { paymentRequestId: randomUUID() }, { learnerId: randomUUID() }]) {
      expect((await read({ list: [confirmed], last: { ...confirmed, ...diff } })).status).toBe(403);
    }
  });
  it("does not deliver after expiry while committing or from stale seat snapshots", async () => {
    expect((await read({ expireOnCommit: true })).status).toBe(403);
    vi.restoreAllMocks();
    expect((await read({ seats: [{ ...run, readAt: new Date(0).toISOString() }] })).status).toBe(403);
  });
  it("clamps to the release end and purchase expiry and uses base outside the window", async () => {
    const end = new Date(Date.now() + 15000);
    const result = await read({ releases: [{ ...release, ends_at: end }] });
    expect(result.json.data.validUntil).toBe(end.toISOString());
    const purchase = { ...row, currentEntitlement: { ...row.currentEntitlement, expiresAt: end.toISOString() } };
    expect((await read({ list: [purchase], last: purchase })).json.data.validUntil).toBe(end.toISOString());
    const expired = await read({ releases: [{ ...release, ends_at: new Date(1) }] });
    expect(expired.json.data.lesson).not.toHaveProperty("revision");
  });
  it.each([[release, release], [{ ...release, state: "draft" }], [{ ...release, branch_id: randomUUID() }],
    [{ ...release, run_key: randomUUID() }], [{ ...release, revoked_at: new Date() }],
    [{ ...release, base_ref: {} }], [{ ...release, base_snapshot: { ...base.baseSnapshot, title: "tampered" } }],
    [{ ...release, blocks: [{ ...block, published: false }] }], [{ ...release, blocks: [block, block] }]])("rejects malformed, stale or ambiguous editions %#", async (...releases) => {
      const result = await read({ releases });
      expect(result.status).toBe(409);
      expect(result.calls.at(-1)).toBe("ROLLBACK");
    });
});
