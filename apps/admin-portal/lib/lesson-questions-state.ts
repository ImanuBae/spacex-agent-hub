import {
  studentQuestionsBlockSchema,
  type StudentQuestionsBlockV1,
} from "@spacex/contracts/dist/lesson-blocks.js";
import {
  lessonSelectionSchema,
  lessonQuestionScopeSchema,
  lessonGradeRequestSchema,
  lessonIdempotencyKeySchema,
  lessonGradeResultSchema,
  type LessonGradeRequest,
  type LessonGradeResult,
} from "@spacex/contracts/dist/lesson-actions.js";
import type { z } from "zod";
export type Scope = z.infer<typeof lessonQuestionScopeSchema>;
export type Selection = z.infer<typeof lessonSelectionSchema>;
export type Attempt = { readonly key: string; readonly request: LessonGradeRequest };
export type State = {
  selections: Readonly<Record<string, string>>;
  attempt: Attempt | null;
  flight: number | null;
  result: LessonGradeResult | null;
  error: boolean;
  blocked: "stale" | "denied" | "unavailable" | null;
};
export const initial = (): State => ({
  selections: {},
  attempt: null,
  flight: null,
  result: null,
  error: false,
  blocked: null,
});
export function sameScope(a: Scope, b: Scope) {
  return (
    a.courseCode === b.courseCode &&
    a.lessonId === b.lessonId &&
    a.releaseId === b.releaseId &&
    a.revision === b.revision &&
    a.quizId === b.quizId
  );
}
export function sameSelection(a: Selection, b: Selection) {
  return (
    a.scope === b.scope &&
    (a.scope === "manual" || (b.scope === "enrollment" && a.enrollmentId === b.enrollmentId))
  );
}
export function requestScope(r: LessonGradeRequest): Scope {
  return {
    courseCode: r.courseCode,
    lessonId: r.lessonId,
    releaseId: r.releaseId,
    revision: r.revision,
    quizId: r.quizId,
  };
}
export function select(state: State, block: StudentQuestionsBlockV1, q: string, c: string): State {
  q = q.toLowerCase();
  c = c.toLowerCase();
  if (
    state.flight !== null ||
    state.result ||
    state.blocked ||
    !block.questions.some((x) => x.id.toLowerCase() === q && x.choices.some((y) => y.id.toLowerCase() === c)) ||
    state.selections[q] === c
  )
    return state;
  return { ...state, selections: { ...state.selections, [q]: c }, attempt: null, error: false };
}
export function complete(block: StudentQuestionsBlockV1, state: State): boolean {
  return (
    block.questions.every((q) =>
      q.choices.some((c) => c.id.toLowerCase() === state.selections[q.id.toLowerCase()]),
    ) && Object.keys(state.selections).length === block.questions.length
  );
}
export function prepare(
  block: StudentQuestionsBlockV1,
  scope: Scope,
  selection: Selection,
  state: State,
  key: () => string,
): Attempt | null {
  if (
    state.flight !== null ||
    state.result ||
    state.blocked ||
    !complete(block, state) ||
    scope.quizId !== block.quizId.toLowerCase()
  )
    return null;
  if (
    state.attempt &&
    sameScope(requestScope(state.attempt.request), scope) &&
    sameSelection(state.attempt.request.selection, selection)
  )
    return state.attempt;
  const parsed = lessonGradeRequestSchema.safeParse({
    ...scope,
    selection,
    answers: block.questions.map((q) => ({
      questionId: q.id.toLowerCase(),
      choiceId: state.selections[q.id.toLowerCase()],
    })),
  });
  if (!parsed.success) return null;
  const request = parsed.data;
  Object.freeze(request.selection);
  request.answers.forEach(Object.freeze);
  Object.freeze(request.answers);
  Object.freeze(request);
  return Object.freeze({ key: lessonIdempotencyKeySchema.parse(key()), request });
}
export const begin = (state: State, attempt: Attempt, flight: number): State => ({
  ...state,
  flight,
  attempt,
  error: false,
});
export function failure(state: State, flight: number, blocked: State["blocked"] = null): State {
  return state.flight === flight
    ? blocked
      ? { ...initial(), error: true, blocked }
      : { ...state, flight: null, error: true }
    : state;
}
export function accept(state: State, flight: number, block: StudentQuestionsBlockV1, raw: unknown): State {
  if (state.flight !== flight || !state.attempt) return state;
  const parsed = lessonGradeResultSchema.safeParse(raw);
  if (!parsed.success) return failure(state, flight);
  const r = parsed.data,
    a = state.attempt;
  if (
    !sameScope(requestScope(a.request), r.scope) ||
    r.attemptId !== a.key ||
    r.total !== block.questions.length ||
    r.feedback.some((x, i) => x.questionId !== block.questions[i]?.id.toLowerCase())
  )
    return failure(state, flight);
  return { ...state, flight: null, result: r, error: false };
}
export function validateStudent(block: unknown, scope: unknown, selection: unknown) {
  const b = studentQuestionsBlockSchema.safeParse(block),
    s = lessonQuestionScopeSchema.safeParse(scope),
    a = lessonSelectionSchema.safeParse(selection);
  if (!b.success || !s.success || !a.success || b.data.quizId.toLowerCase() !== s.data.quizId) return null;
  const ids = [
    b.data.id,
    b.data.quizId,
    ...b.data.questions.flatMap((q) => [q.id, ...q.choices.map((c) => c.id)]),
  ].map((id) => id.toLowerCase());
  if (new Set(ids).size !== ids.length) return null;
  return { block: b.data, scope: s.data, selection: a.data };
}
