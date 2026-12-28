import { once } from "node:events";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLessonBase } from "@spacex/contracts/dist/lesson-base.server.js";
import { studentLessons } from "@spacex/contracts/dist/lesson-source.js";
import { createApp } from "./app.js";
import { registerLessonStudentRead, practicePins } from "./lesson-student-read.js";
import { lessonReadPath, lessonGradePath, lessonPracticePath } from "@spacex/contracts/dist/lesson-read.server.js";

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
  checkerPins?: ReturnType<typeof practicePins>; path?: string; gradeEnabled?: boolean; practiceEnabled?: boolean; attempt?: string; historicalEnd?: Date;
}
async function read(opts: Options = {}) {
  const calls: string[] = [];
  const start = Date.now();
  let details = 0;
  const query = vi.fn(async (sql: string, args?: unknown[]) => {
    calls.push(sql);
    if (sql.includes("JOIN course_packages")) return { rows: opts.offers ?? [offer] };
    if (sql.includes("SELECT id, code FROM courses")) return { rows: [{ id: courseId, code: courseCode }] };
    if (sql.includes("SELECT ends_at FROM lesson_releases")) return { rows: opts.historicalEnd ? [{ ends_at: opts.historicalEnd }] : [] };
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
    enabled: opts.enabled ?? true, gradeEnabled: opts.gradeEnabled, practiceEnabled: opts.practiceEnabled, checkerPins: opts.checkerPins,
    secret, seatSecret, identityUrl: "https://iam.test",
    enrollmentUrl: "https://enrollment.test", classUrl: "https://classes.test",
    manualGrants: opts.grants ?? JSON.stringify({ [accountId]: [courseCode] }),
  }));
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const { port } = server.address() as AddressInfo;
    const response = await originalFetch("http://127.0.0.1:" + port + (opts.path ?? lessonReadPath), {
      method: "POST", headers: { "content-type": "application/json", "x-lesson-read-secret": opts.credential ?? secret,
        authorization: "Bearer synthetic", ...(opts.attempt ? { "idempotency-key": opts.attempt } : {}) }, body: JSON.stringify(opts.input ?? body),
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    const raw = await response.text();
    for (const key of [accountId, learnerId, branchId, classRunId, seatSecret, "correctChoiceId",
      ...(opts.path !== lessonPracticePath || response.status !== 200 ? ["publicChecks", "starter"] : [])])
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


const qid = randomUUID(), q1 = randomUUID(), q2 = randomUUID(), c1 = randomUUID(), c2 = randomUUID(), c3 = randomUUID(), c4 = randomUUID();
const qBlock = { schemaVersion: 1, kind: "questions", id: randomUUID(), published: true, quizId: qid, questions: [
  { id: q1, prompt: "First?", choices: [{ id: c1, text: "One" }, { id: c2, text: "Two" }], correctChoiceId: c1, explanation: "Review first", skill: "private-skill" },
  { id: q2, prompt: "Second?", choices: [{ id: c3, text: "Three" }, { id: c4, text: "Four" }], correctChoiceId: c4 },
] };
const practiceBlock = { schemaVersion: 1, kind: "practice", id: randomUUID(), published: true,
  engine: "monty-python", engineVersion: "1.7.0", task: "Synthetic practice", starter: "print(1)",
  datasetId: "demo-csv-dang-ky-v1", publicChecks: [[1]] };
const actionRelease = { ...release, blocks: [qBlock, block, practiceBlock] };
const gradeBody = { ...body, selection, releaseId: release.id, revision: release.revision, quizId: qid,
  answers: [{ questionId: q2, choiceId: c3 }, { questionId: q1, choiceId: c1 }] };
const practiceBody = { ...body, selection, releaseId: release.id, revision: release.revision, blockId: practiceBlock.id };
const attempt = randomUUID();
const grade = (opts: Options = {}) => read({ path: lessonGradePath, gradeEnabled: true, input: gradeBody, attempt, releases: [actionRelease], ...opts });
const practice = (opts: Options = {}) => read({ path: lessonPracticePath, practiceEnabled: true, input: practiceBody, releases: [actionRelease], ...opts });
const checkerPin = { ...practiceBody, template:"list-sum-average", baseFingerprint:base.baseRef.contentFingerprint,
  engine:practiceBlock.engine, engineVersion:practiceBlock.engineVersion };
const checkerEnv = (pins: unknown) => practicePins({LESSON_PRACTICE_CHECKER_ENABLED:"true", LESSON_PRACTICE_CHECKER_PINS:JSON.stringify(pins)});
const noDataset = [{ ...actionRelease, blocks:[{ ...practiceBlock, datasetId:undefined }] }];
it("only adds an exact configured illustration under a current owner and release", async () => {
  const checkerPins=checkerEnv([checkerPin]);
  const approved = await practice({checkerPins, releases:noDataset});
  expect(approved.json.data.checker).toEqual({template:checkerPin.template, baseFingerprint:checkerPin.baseFingerprint});
  expect((await practice({checkerPins})).json.data.checker).toBeUndefined();
  expect((await practice({checkerPins,releases:noDataset,seats:[]})).status).toBe(403);
  expect((await practice({checkerPins,releases:noDataset,expireOnCommit:true})).status).toBe(403);
  expect((await practice({checkerPins,releases:[]})).status).toBe(409);
  expect((await practice({checkerPins,input:{...practiceBody,checker:approved.json.data.checker}})).status).toBe(400);
});
it("rejects malformed, duplicate, missing and nonmatching pins without disabling the manual guide",async()=>{
  expect(practicePins({LESSON_PRACTICE_CHECKER_PINS:JSON.stringify([checkerPin])})).toEqual([]);
  expect(practicePins({LESSON_PRACTICE_CHECKER_ENABLED:"true",LESSON_PRACTICE_CHECKER_PINS:"malformed"})).toEqual([]);
  for(const patch of [{accountId:randomUUID()},{selection:{scope:"manual"}},{releaseId:randomUUID()},
    {releaseId:"bb9d439"},{blockId:randomUUID()},{revision:5},{courseCode:"DEMO-SQL"},{lessonId:"join"},
    {template:"filter-sort-demo"},{engineVersion:"9.0"},{baseFingerprint:"a".repeat(64)}, {accountId:undefined},{}]){
    const checkerPins=checkerEnv(Object.keys(patch).length?[{...checkerPin,...patch}]:[checkerPin,checkerPin]);
    const result=await practice({checkerPins,releases:noDataset});
    expect(result.json.data.starter).toEqual(practiceBlock.starter);
    expect(result.json.data.checker).toBeUndefined();
  }
});

describe("lesson quiz and manual config actions", () => {
  it("defaults each action off and remains off when read disabled", async () => {
    for (const check of [() => grade({ gradeEnabled: false }), () => practice({ practiceEnabled: false }),
      () => grade({ enabled: false }), () => practice({ enabled: false })]) {
      const r = await check(); expect(r.status).toBe(404); expect(r.calls).toEqual([]);
    }
  });
  it("advertises only enabled, released, supported actions", async () => {
    const both = { gradeEnabled: true, practiceEnabled: true };
    expect((await read({ ...both })).json.data.actions).toBeUndefined();
    expect((await read({ releases: [actionRelease] })).json.data.actions).toBeUndefined();
    expect((await read({ ...both, releases: [actionRelease] })).json.data.actions).toEqual({ grade: true, practice: true });
    expect((await read({ gradeEnabled: true, releases: [actionRelease] })).json.data.actions).toEqual({ grade: true, practice: false });
    expect((await read({ ...both, releases: [{ ...actionRelease, blocks: [qBlock,
      { ...practiceBlock, engineVersion: "2.0.0" }] }] })).json.data.actions).toEqual({ grade: true, practice: false });
  });
  it("requires secret, UUID attempt and exact strict action bodies before any owner read", async () => {
    for (const [call, status] of [[() => grade({ credential: "invalid" }), 403], [() => grade({ attempt: undefined }), 400],
      [() => grade({ attempt: "bad" }), 400], [() => grade({ input: { ...gradeBody, courseId } }), 400],
      [() => grade({ input: { ...gradeBody, selection: undefined } }), 400],
      [() => grade({ input: { ...gradeBody, answers: [gradeBody.answers[0], gradeBody.answers[0]] } }), 400],
      [() => practice({ input: { ...practiceBody, starter: "print(secret)" } }), 400],
      [() => practice({ input: { ...practiceBody, code: "print(secret)" } }), 400],
      [() => practice({ input: { ...practiceBody, result: "passed" } }), 400]] as const) {
      const r = await call(); expect(r.status).toBe(status); expect(r.calls).toEqual([]);
    }
  });
  it("reverifies enrollment+committed seat and grades deterministic answer IDs inside the same locked read", async () => {
    const a = await grade(), b = await grade();
    expect(a.status).toBe(200); expect(b.json).toEqual(a.json);
    expect(a.json.data).toEqual({ scope: { courseCode, lessonId, releaseId: release.id, revision: release.revision, quizId: qid },
      attemptId: attempt, score: 1, total: 2, feedback: [{ questionId: q1, correct: true, explanation: "Review first" }, { questionId: q2, correct: false }] });
    expect(a.details).toBe(2); expect(a.calls).toContain("/internal/classes/lesson-seat-authority");
    expect(a.calls.filter(s => s.includes("FROM lesson_releases"))).toHaveLength(1);
    expect(a.calls.some(s => s.includes("FOR SHARE OF r, e"))).toBe(true); expect(a.calls.at(-1)).toBe("COMMIT");
    expect(a.calls.some(s => /\b(INSERT|UPDATE|DELETE)\b/.test(s))).toBe(false);
    for (const privateValue of [courseId, c1, c2, c3, c4, "private-skill", "correctChoiceId", "starter"])
      expect(JSON.stringify(a.json)).not.toContain(privateValue);
  });
  it.each([{ releaseId: randomUUID() }, { revision: release.revision + 1 }, { quizId: randomUUID() }, { lessonId: randomUUID() }])("returns409 for changed question release %#", async change => {
    const r = await grade({ input: { ...gradeBody, ...change } }); expect(r.status).toBe(409);
    expect(r.calls.at(-1)).toBe("ROLLBACK"); expect(r.json).not.toHaveProperty("data");
  });
  it("rejects incomplete or cross-question choice IDs, never grades a partial answer set", async () => {
    for (const answers of [[gradeBody.answers[0]], [{ questionId: q1, choiceId: c3 }, { questionId: q2, choiceId: c4 }],
      [{ questionId: randomUUID(), choiceId: c1 }, { questionId: q2, choiceId: c4 }]]) {
      const r = await grade({ input: { ...gradeBody, answers } }); expect(r.status).toBe(400); expect(r.json).not.toHaveProperty("data");
    }
  });
  it("does not grade expired release, unavailable/revoked release, stale seat or transferred entitlement", async () => {
    expect((await grade({ releases: [], historicalEnd: new Date(0) })).status).toBe(403);
    expect((await grade({ releases: [{ ...actionRelease, ends_at: new Date(1) }] })).status).toBe(403);
    expect((await grade({ releases: [] })).status).toBe(409);
    expect((await grade({ seats: [] })).status).toBe(403);
    expect((await grade({ last: { ...row, currentEntitlement: { ...row.currentEntitlement, version: 10 } } })).status).toBe(403);
    expect((await grade({ offers: [{ ...offer, selfStudy: true }], seats: [{ ...run, selfPaced: true, readAt: new Date().toISOString() }] })).status).toBe(403);
  });
  it("manual action requires manual grant and matching release, never falls back to another scope", async () => {
    const current = { ...actionRelease, scope: "manual", branch_id: null, package_id: null, class_id: null, run_key: null };
    const input = { ...gradeBody, manualCourseCode: courseCode, selection: { scope: "manual" } };
    expect((await grade({ input, membershipStatus: 403, releases: [current] })).status).toBe(200);
    expect((await grade({ input, membershipStatus: 403, releases: [current], grants: "{}" })).status).toBe(403);
    expect((await grade({ input, membershipStatus: 403, releases: [actionRelease] })).status).toBe(409);
  });
  it("returns only pinned exact practice config and clamped expiry; initial lesson remains metadata-only", async () => {
    const end = new Date(Date.now() + 15000), result = await practice({ releases: [{ ...actionRelease, ends_at: end }] });
    expect(result.status).toBe(200); expect(result.json.data).toEqual({ courseCode, lessonId, releaseId: release.id,
      revision: release.revision, blockId: practiceBlock.id, selection, schemaVersion: 1, engine: "monty-python", engineVersion: "1.7.0", starter: "print(1)",
      datasetId: "demo-csv-dang-ky-v1", publicChecks: [[1]], validUntil: end.toISOString() });
    expect(result.details).toBe(2); expect(result.calls.some(s => /\b(INSERT|UPDATE|DELETE)\b/.test(s))).toBe(false);
    const initial = await read({ releases: [actionRelease] }); expect(initial.status).toBe(200);
    expect(initial.json.data.lesson.blocks.find((x: { kind: string }) => x.kind === "practice")).toEqual({
      schemaVersion: 1, id: practiceBlock.id, kind: "practice", engine: "monty-python", engineVersion: "1.7.0", task: "Synthetic practice" });
  });
  it.each([{ blockId: randomUUID() }, { releaseId: randomUUID() }, { revision: 99 }])("rejects stale practice target %#", async change => {
    const r = await practice({ input: { ...practiceBody, ...change } }); expect(r.status).toBe(409); expect(r.json).not.toHaveProperty("data");
  });
  it("denies unsupported practice policy, expired or denied entitlement and expiry during commit", async () => {
    expect((await practice({ releases: [{ ...actionRelease, blocks: [qBlock, { ...practiceBlock, engineVersion: "2.0.0" }] }] })).status).toBe(409);
    expect((await practice({ releases: [{ ...actionRelease, blocks: [qBlock, { ...practiceBlock, engine: "sqlite-wasm", engineVersion: "3.55.0-build1" }] }] })).status).toBe(409);
    expect((await practice({ seats: [] })).status).toBe(403);
    expect((await practice({ releases: [], historicalEnd: new Date(0) })).status).toBe(403);
    expect((await practice({ expireOnCommit: true })).status).toBe(403);
  });
});
