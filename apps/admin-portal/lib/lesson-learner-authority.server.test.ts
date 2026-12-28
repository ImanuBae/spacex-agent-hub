import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { toStudentLessonView } from "@spacex/contracts";
import { createLessonBase } from "@spacex/contracts/dist/lesson-base.server.js";
import { studentLessons } from "@spacex/contracts/dist/lesson-source.js";
import { POST } from "../app/api/student-library/lesson/route";
import { POST as quizPost } from "../app/api/student-library/lesson/quiz/route";
import { POST as practicePost } from "../app/api/student-library/lesson/practice/route";

const jar = vi.hoisted(() => ({ get: vi.fn(), delete: vi.fn(), set: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));

const origin = "https://portal.example";
const account = { id: "10000000-0000-4000-8000-000000000001", active: true, role: "student" };
const enrollmentId = "20000000-0000-4000-8000-000000000001";
const secret = "dedicated-synthetic-lesson-reader-secret";
const input = { courseCode: "DEMO-PYTHON", lessonId: "lists" };
const manual = { scope: "manual" };
const enrollment = { scope: "enrollment", enrollmentId };
const base = createLessonBase(input.courseCode, studentLessons(input.courseCode)!.lessons[0], { source: "legacy" });
const lesson = toStudentLessonView(base.baseSnapshot);
const fetchMock = vi.fn();
const expire = () => new Date(Date.now() + 30000).toISOString();
const ready = () => ({ kind: "lesson", selection: manual, lesson, validUntil: expire() });

beforeEach(() => {
  vi.stubEnv("LESSON_READ_ENABLED", "true");
  vi.stubEnv("LESSON_GRADE_ENABLED", undefined);
  vi.stubEnv("LESSON_PRACTICE_CONFIG_ENABLED", undefined);
  vi.stubEnv("LESSON_READ_SECRET", secret);
  vi.stubEnv("CATALOG_URL", "https://catalog.example");
  vi.stubEnv("GATEWAY_URL", "https://gateway.example");
  vi.stubEnv("PORTAL_ORIGIN", origin);
  vi.stubEnv("STUDENT_COURSE_GRANTS", JSON.stringify({ [account.id]: [input.courseCode] }));
  jar.get.mockImplementation((name: string) => name === "hub_access" ? { value: "session-only" } : undefined);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function send(body: unknown = input, source = origin, expected = account.id) {
  const res = await POST(new Request(origin + "/api/student-library/lesson", {
    method: "POST", headers: { "x-lesson-account": expected, origin: source, "content-type": "application/json", authorization: "Bearer rogue" },
    body: JSON.stringify(body),
  }));
  expect(res.headers.get("cache-control")).toBe("no-store");
  return res;
}
function mockSuccess(data: unknown) {
  fetchMock.mockResolvedValueOnce(Response.json({ data: account })).mockResolvedValueOnce(Response.json({ data }));
}

it("stays disabled before any owner call", async () => {
  vi.stubEnv("LESSON_READ_ENABLED", undefined);
  const res = await send();
  expect(res.status).toBe(404);
  expect((await res.json()).error.code).toBe("LESSON_READ_DISABLED");
  expect(fetchMock).not.toHaveBeenCalled();
});
it("requires exact origin and rejects caller-provided scope proofs or oversized input", async () => {
  expect((await send(input, origin + ".other")).status).toBe(403);
  for (const extra of [{ accountId: account.id }, { verified: true }, { manualCourseCode: input.courseCode },
    { selection: { ...enrollment, classId: enrollmentId } }, { lessonId: "x".repeat(4097) }]) {
    expect((await send({ ...input, ...extra })).status).toBe(400);
  }
  expect(fetchMock).not.toHaveBeenCalled();
});
it("uses only the session token and the configured manual mapping", async () => {
  const data = ready();
  mockSuccess(data);
  const response = await send({ ...input, selection: manual });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ data });
  const [url, init] = fetchMock.mock.calls[1];
  expect(String(url)).toBe("https://catalog.example/internal/lessons/student-read");
  expect(init.headers).toMatchObject({ authorization: "Bearer session-only", "x-lesson-read-secret": secret });
  expect(init).toMatchObject({ cache: "no-store", redirect: "error" });
  expect(JSON.parse(init.body)).toEqual({ ...input, selection: manual, accountId: account.id, manualCourseCode: input.courseCode });
});
it("retains enrollment IDs for explicit selection including capped lists", async () => {
  const data = { kind: "choose", truncated: true, choices: [manual, enrollment] };
  mockSuccess(data);
  expect(await (await send()).json()).toEqual({ data });
  mockSuccess({ ...ready(), selection: enrollment });
  expect((await send({ ...input, selection: enrollment })).status).toBe(200);
  expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toEqual({ ...input, selection: enrollment, accountId: account.id });
});
it("never falls back to a grant when identity fails", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ data: { ...account, role: "teacher" } }));
  expect((await send()).status).toBe(403);
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
  expect((await send()).status).toBe(503);
  vi.stubEnv("STUDENT_COURSE_GRANTS", "{}");
  fetchMock.mockResolvedValueOnce(Response.json({ data: account }));
  expect((await send({ ...input, selection: manual })).status).toBe(403);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});
it("rejects leaked, mismatched or expired downstream DTOs", async () => {
  for (const extra of [{ validUntil: new Date(0).toISOString() }, { validUntil: new Date(Date.now() + 100000).toISOString() },
    { lesson: { ...lesson, starter: "private" } }, { lesson: { ...lesson, lessonId: "csv" } },
    { selection: enrollment }, { learnerId: account.id }]) {
    mockSuccess({ ...ready(), ...extra });
    const response = await send({ ...input, selection: manual });
    expect(response.status).toBe(503);
    expect(await response.text()).not.toMatch(/private|starter|learnerId/);
  }
});

it("rejects an old account tab before forwarding and distinguishes a missing lesson", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ data: account }));
  expect((await send(input, origin, enrollmentId)).status).toBe(403);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fetchMock.mockResolvedValueOnce(Response.json({ data: account })).mockResolvedValueOnce(new Response(null, { status: 404 }));
  const res = await send();
  expect(res.status).toBe(404);
  expect((await res.json()).error.code).toBe("NOT_FOUND");
});

const releaseId = "30000000-0000-4000-8000-000000000001", quizId = "30000000-0000-4000-8000-000000000002";
const questionId = "30000000-0000-4000-8000-000000000003", choiceId = "30000000-0000-4000-8000-000000000004";
const attemptId = "30000000-0000-4000-8000-000000000005", blockId = "30000000-0000-4000-8000-000000000006";
const quizScope = { ...input, releaseId, revision: 2, quizId };
const quizBody = { ...quizScope, selection: manual, answers: [{ questionId, choiceId }] };
const configBody = { ...input, releaseId, revision: 2, blockId, selection: enrollment };
const graded = { scope: quizScope, attemptId, score: 1, total: 1, feedback: [{ questionId, correct: true, explanation: "Correct" }] };
const practice = () => ({ ...configBody, schemaVersion: 1, engine: "monty-python", engineVersion: "1.7.0",
  starter: "print(1)", publicChecks: [[1]], validUntil: expire() });
async function action(kind: "quiz" | "practice", body: unknown, key = attemptId, source = origin, query = "", viewer: string | null = account.id) {
  const method = kind === "quiz" ? quizPost : practicePost;
  const res = await method(new Request(origin + "/api/student-library/lesson/" + kind + query, {
    method: "POST", headers: { origin: source, "content-type": "application/json", authorization: "Bearer rogue", "idempotency-key": key,
      ...(viewer === null ? {} : { "x-lesson-account": viewer }) },
    body: JSON.stringify(body),
  }));
  expect(res.headers.get("cache-control")).toBe("no-store"); return res;
}
it("keeps each action off until its server flag and read flag are explicitly enabled", async () => {
  expect((await action("quiz", quizBody)).status).toBe(404);
  expect((await action("practice", configBody)).status).toBe(404);
  vi.stubEnv("LESSON_GRADE_ENABLED", "true"); vi.stubEnv("LESSON_PRACTICE_CONFIG_ENABLED", "true");
  vi.stubEnv("LESSON_READ_ENABLED", undefined);
  expect((await action("quiz", quizBody)).status).toBe(404); expect((await action("practice", configBody)).status).toBe(404);
  expect(fetchMock).not.toHaveBeenCalled();
});
it("rejects invalid origin, missing key, scope spoof, arbitrary code, oversized or query input before I/O", async () => {
  vi.stubEnv("LESSON_GRADE_ENABLED", "true"); vi.stubEnv("LESSON_PRACTICE_CONFIG_ENABLED", "true");
  expect((await action("quiz", quizBody, attemptId, origin + ".other")).status).toBe(403);
  expect((await action("quiz", quizBody, "bad")).status).toBe(400);
  for (const bad of [{ courseId: account.id }, { accountId: account.id }, { verified: true }, { selection: undefined }, { idempotencyKey: attemptId }])
    expect((await action("quiz", { ...quizBody, ...bad })).status).toBe(400);
  for (const bad of [{ code: "print(1)" }, { output: "1" }, { starter: "x".repeat(4097) }, { classId: enrollmentId }])
    expect((await action("practice", { ...configBody, ...bad })).status).toBe(400);
  expect((await action("practice", configBody, attemptId, origin, "?run=true")).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});
it("sends exactly the BFF-verified owner selection and HttpOnly token, plus frozen attempt header", async () => {
  vi.stubEnv("LESSON_GRADE_ENABLED", "true"); mockSuccess(graded);
  const result = await action("quiz", quizBody); expect(result.status).toBe(200); expect(await result.json()).toEqual({ data: graded });
  const [url, init] = fetchMock.mock.calls[1]; expect(String(url)).toBe("https://catalog.example/internal/lessons/student-grade");
  expect(init.headers).toMatchObject({ authorization: "Bearer session-only", "x-lesson-read-secret": secret, "idempotency-key": attemptId });
  expect(JSON.parse(init.body)).toEqual({ ...quizBody, accountId: account.id, manualCourseCode: input.courseCode });
  expect(init).toMatchObject({ cache: "no-store", redirect: "error" });
});
it("returns only exact selection-bound practice configuration; never sends learner code or grant flags", async () => {
  vi.stubEnv("LESSON_PRACTICE_CONFIG_ENABLED", "true"); const data = practice(); mockSuccess(data);
  const result = await action("practice", configBody); expect(result.status).toBe(200); expect(await result.json()).toEqual({ data });
  const [url, init] = fetchMock.mock.calls[1]; expect(String(url)).toBe("https://catalog.example/internal/lessons/student-practice");
  expect(JSON.parse(init.body)).toEqual({ ...configBody, accountId: account.id });
  expect(init.headers).not.toHaveProperty("idempotency-key");
});
it("drops wrong scope/attempt, question ids, mismatched score or leaked secrets in grade response", async () => {
  vi.stubEnv("LESSON_GRADE_ENABLED", "true");
  for (const data of [{ ...graded, scope: { ...quizScope, courseId: account.id } }, { ...graded, attemptId: enrollmentId },
    { ...graded, scope: { ...quizScope, revision: 3 } }, { ...graded, score: 0 },
    { ...graded, feedback: [{ questionId: choiceId, correct: true }] }, { ...graded, correctChoiceId: choiceId }]) {
    mockSuccess(data); const result = await action("quiz", quizBody); expect(result.status).toBe(503); expect(await result.text()).not.toContain(choiceId);
  }
});
it("intersects owner approval with the Portal checker flag and rejects request overrides", async()=>{
  vi.stubEnv("LESSON_PRACTICE_CONFIG_ENABLED","true");
  const checker={template:"list-sum-average",baseFingerprint:base.baseRef.contentFingerprint};
  for(const enabled of [undefined,"true"]){
    vi.stubEnv("LESSON_PRACTICE_CHECKER_ENABLED",enabled);
    mockSuccess({...practice(), checker});
    const data=(await (await action("practice",configBody)).json()).data;
    expect(data.checker).toEqual(enabled ? checker : undefined);
    expect(data.starter).toBe("print(1)");
  }
  expect((await action("practice",{...configBody,checker})).status).toBe(400);
  mockSuccess({...practice(),checker:{...checker,template:"filter-sort-demo"}});
  expect((await action("practice",configBody)).status).toBe(503);
});
it("drops mismatched practice release/selection/block, unsupported versions, expired/wide grants or hidden fields", async () => {
  vi.stubEnv("LESSON_PRACTICE_CONFIG_ENABLED", "true");
  for (const data of [{ ...practice(), releaseId: quizId }, { ...practice(), blockId: quizId }, { ...practice(), selection: manual },
    { ...practice(), engineVersion: "2.0.0" }, { ...practice(), validUntil: new Date(0).toISOString() },
    { ...practice(), validUntil: new Date(Date.now() + 60001 + 10000).toISOString() }, { ...practice(), learnerId: account.id }]) {
    mockSuccess(data); const result = await action("practice", configBody); expect(result.status).toBe(503); expect(await result.text()).not.toContain("print(1)");
  }
});
it("propagates stale/denied action and no fallback; blocks revoked manual grant", async () => {
  vi.stubEnv("LESSON_GRADE_ENABLED", "true"); vi.stubEnv("LESSON_PRACTICE_CONFIG_ENABLED", "true");
  for (const status of [400,401,403,404,409]) {
    fetchMock.mockResolvedValueOnce(Response.json({ data: account })).mockResolvedValueOnce(new Response(null,{ status }));
    expect((await action("practice", configBody)).status).toBe(status);
  }
  vi.stubEnv("STUDENT_COURSE_GRANTS", "{}"); fetchMock.mockResolvedValueOnce(Response.json({ data: account }));
  expect((await action("quiz", quizBody)).status).toBe(403); expect(fetchMock).toHaveBeenCalledTimes(11);
});
it.each(["practice", "quiz"] as const)("requires matching account for %s without accepting it as proof", async kind => {
  vi.stubEnv("LESSON_GRADE_ENABLED", "true");
  vi.stubEnv("LESSON_PRACTICE_CONFIG_ENABLED", "true");
  for (const viewer of [null, enrollmentId]) {
    fetchMock.mockResolvedValueOnce(Response.json({ data: account }));
    expect((await action(kind, kind === "quiz" ? quizBody : configBody, attemptId, origin, "", viewer)).status).toBe(403);
  }
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
it("intersects UI actions and rejects unknown capabilities or client overrides", async () => {
  const advertised = { ...ready(), actions: { grade: true, practice: true } };
  mockSuccess(advertised);
  expect((await (await send()).json()).data.actions).toEqual({ grade: false, practice: false });
  vi.stubEnv("LESSON_GRADE_ENABLED", "true");
  mockSuccess(advertised);
  expect((await (await send()).json()).data.actions).toEqual({ grade: true, practice: false });
  mockSuccess({ ...advertised, actions: { grade: true, practice: true, runner: true } });
  expect((await send()).status).toBe(503);
  expect((await send({ ...input, actions: advertised.actions })).status).toBe(400);
});
