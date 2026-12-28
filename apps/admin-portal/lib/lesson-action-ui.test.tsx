import { afterEach, describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { studentQuestionsBlockSchema } from "@spacex/contracts/dist/lesson-blocks.js";
import { lessonGradeRequestSchema } from "@spacex/contracts/dist/lesson-actions.js";
import { submitLessonGrade } from "./lesson-grade-client";
import {
  initial,
  select,
  complete,
  prepare,
  begin,
  failure,
  accept,
  validateStudent,
} from "./lesson-questions-state";
import { LessonQuestions } from "../app/student/LessonQuestions";
const id = (n: number) => "00000000-0000-4000-8000-" + n.toString(16).padStart(12, "0");
const block = studentQuestionsBlockSchema.parse({
  schemaVersion: 1,
  id: id(1),
  kind: "questions",
  quizId: id(2),
  questions: [
    {
      id: id(3),
      prompt: "One?",
      choices: [
        { id: id(4), text: "A" },
        { id: id(5), text: "B" },
      ],
    },
    {
      id: id(6),
      prompt: "Two?",
      choices: [
        { id: id(7), text: "C" },
        { id: id(8), text: "D" },
      ],
    },
  ],
});
const scope = { courseCode: "DEMO-PYTHON", lessonId: "lists", releaseId: id(9), revision: 14, quizId: id(2) },
  selection = { scope: "enrollment" as const, enrollmentId: id(10) },
  key = id(11);
const answers = [
  { questionId: id(3), choiceId: id(4) },
  { questionId: id(6), choiceId: id(8) },
];
const request = lessonGradeRequestSchema.parse({ ...scope, selection, answers });
const result = {
  scope,
  attemptId: key,
  score: 1,
  total: 2,
  feedback: [
    { questionId: id(3), correct: true, explanation: "Explanation after submit" },
    { questionId: id(6), correct: false },
  ],
};
const controller = new AbortController();
const payload = { accountId: id(12), request, idempotencyKey: key };
afterEach(() => vi.unstubAllGlobals());
function mock(response: Response) {
  const fn = vi.fn(async () => response);
  vi.stubGlobal("fetch", fn);
  return fn;
}
describe("actual same-origin grade adapter", () => {
  it("sends only exact flat DTO, key and own cookie credentials", async () => {
    const f = mock(Response.json({ data: result }));
    expect(await submitLessonGrade(payload, controller.signal)).toEqual({ kind: "ok", result });
    expect(f).toHaveBeenCalledWith(
      "/api/student-library/lesson/quiz",
      expect.objectContaining({
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        redirect: "error",
        signal: controller.signal,
        headers: { "content-type": "application/json", "idempotency-key": key, "x-lesson-account": id(12) },
      }),
    );
    const init = (f.mock.calls as unknown as [string, RequestInit][])[0][1];
    expect(JSON.parse(init.body as string)).toEqual({ ...scope, selection, answers });
    expect(init.body).not.toMatch(/courseId|ownerId|accountId|viewerKey|authorized/);
  });
  it("rejects bad caller scope or duplicate answer before I/O", async () => {
    const f = mock(Response.json({ data: result }));
    for (const value of [
      { ...payload, request: { ...request, accountId: id(99) } },
      { ...payload, request: { ...request, answers: [answers[0], answers[0]] } },
      { ...payload, idempotencyKey: "no" },
    ])
      expect(await submitLessonGrade(value as typeof payload, controller.signal)).toEqual({ kind: "error" });
    expect(f).not.toHaveBeenCalled();
  });
  it.each([
    [409, "stale"],
    [403, "denied"],
    [401, "denied"],
    [404, "unavailable"],
    [400, "unavailable"],
    [503, "error"],
  ] as const)("maps %s to %s", async (status, kind) => {
    mock(new Response("", { status }));
    expect(await submitLessonGrade(payload, controller.signal)).toEqual({ kind });
  });
  it("rejects unmatched revision, attempt, feedback, unknown response fields", async () => {
    for (const data of [
      { ...result, scope: { ...scope, revision: 15 } },
      { ...result, attemptId: id(99) },
      { ...result, feedback: [result.feedback[0], { ...result.feedback[1], questionId: id(99) }] },
      { ...result, courseId: id(99) },
    ]) {
      mock(Response.json({ data }));
      expect(await submitLessonGrade(payload, controller.signal)).toEqual({ kind: "error" });
    }
  });
  it("aborted request skips I/O and aborted late response suppressed", async () => {
    const c = new AbortController();
    c.abort();
    const f = mock(Response.json({ data: result }));
    expect(await submitLessonGrade(payload, c.signal)).toEqual({ kind: "error" });
    expect(f).not.toHaveBeenCalled();
    const mid = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        mid.abort();
        return Response.json({ data: result });
      }),
    );
    expect(await submitLessonGrade(payload, mid.signal)).toEqual({ kind: "error" });
  });
  it("transport exception remains retryable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw Error("network");
      }),
    );
    expect(await submitLessonGrade(payload, controller.signal)).toEqual({ kind: "error" });
  });
});
function selected() {
  return select(select(initial(), block, id(3), id(4)), block, id(6), id(8));
}
describe("immutable attempt, strict scope", () => {
  it("requires complete unique valid selection and uses server-canonical ordering", () => {
    expect(complete(block, initial())).toBe(false);
    const invalid = initial();
    expect(select(invalid, block, id(3), id(7))).toBe(invalid);
    const a = prepare(block, scope, selection, selected(), () => key)!;
    expect(a.request).toEqual(request);
    expect(Object.isFrozen(a.request.answers)).toBe(true);
    expect(Object.isFrozen(a.request.selection)).toBe(true);
  });
  it("same answers+selection after network failure retain exact frozen key/body", () => {
    const s = selected(),
      a = prepare(block, scope, selection, s, () => key)!;
    expect(prepare(block, scope, selection, failure(begin(s, a, 1), 1), () => id(12))).toBe(a);
  });
  it("edit or distinct selection rotates attempt key", () => {
    const s = selected(),
      a = prepare(block, scope, selection, s, () => key)!;
    const retry = failure(begin(s, a, 1), 1);
    const changed = select(retry, block, id(3), id(5));
    expect(prepare(block, scope, selection, changed, () => id(12))?.key).toBe(id(12));
    expect(prepare(block, scope, { scope: "manual" }, retry, () => id(12))?.key).toBe(id(12));
    expect(prepare(block, scope, selection, selected(), () => id(13))?.key).toBe(id(13));
  });
  it("stale or denied resets and suppresses retry; late flight ignored", () => {
    const s = selected(),
      a = prepare(block, scope, selection, s, () => key)!,
      p = begin(s, a, 1);
    for (const b of ["stale", "denied", "unavailable"] as const) {
      const cleared = failure(p, 1, b);
      expect(cleared).toMatchObject({ selections: {}, attempt: null, result: null, blocked: b });
      expect(prepare(block, scope, selection, cleared, () => id(12))).toBeNull();
    }
    expect(accept(p, 2, block, result)).toBe(p);
  });
  it("result ordering and attempt must match immutable request", () => {
    const s = selected(),
      a = prepare(block, scope, selection, s, () => key)!;
    const p = begin(s, a, 1);
    expect(accept(p, 1, block, { ...result, feedback: [...result.feedback].reverse() }).result).toBeNull();
    expect(accept(p, 1, block, { ...result, attemptId: id(99) }).result).toBeNull();
    expect(accept(p, 1, block, result).result).toEqual(result);
  });
  it("normalizes UUID case and prevents author-field leakage in block", () => {
    const upper = structuredClone(block);
    upper.questions[0].id = "00000000-0000-4000-8000-00000000000A";
    const checked = validateStudent(upper, scope, selection);
    expect(checked).not.toBeNull();
    const s = select(initial(), checked!.block, upper.questions[0].id, id(4));
    expect(s.selections["00000000-0000-4000-8000-00000000000a"]).toBe(id(4));
    expect(
      validateStudent(
        { ...block, questions: [{ ...block.questions[0], correctChoiceId: id(4) }, block.questions[1]] },
        scope,
        selection,
      ),
    ).toBeNull();
  });
});
describe("UI rendering guard", () => {
  const props = {
    block,
    scope,
    selection,
    accountId: id(12),
    onStale: vi.fn(),
    onDenied: vi.fn(),
    authorized: true,
    validUntil: new Date(Date.now() + 60000).toISOString(),
  };
  it("renders only public choices, no owner IDs or pre-submit feedback, disabled submit", () => {
    const html = renderToStaticMarkup(createElement(LessonQuestions, props));
    expect(html).toContain("One?");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Kiểm tra/);
    expect(html).not.toMatch(/Explanation after submit|correctChoiceId/);
    expect(html).not.toContain(id(12));
    expect(html).not.toContain(id(10));
  });
  it("denied/expired/malformed or hidden do not render", () => {
    for (const extra of [
      { authorized: false },
      { validUntil: new Date(0).toISOString() },
      { validUntil: "today" },
      { active: false },
      { selection: { scope: "class", enrollmentId: id(10) } },
      { scope: { ...scope, courseId: id(1) } },
    ])
      expect(renderToStaticMarkup(createElement(LessonQuestions, { ...props, ...extra }))).toBe("");
  });
});
