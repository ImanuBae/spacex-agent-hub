import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { toStudentLessonView } from "@spacex/contracts";
import { createLessonBase } from "@spacex/contracts/dist/lesson-base.server.js";
import { studentLessons } from "@spacex/contracts/dist/lesson-source.js";
import { POST } from "../app/api/student-library/lesson/route";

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
