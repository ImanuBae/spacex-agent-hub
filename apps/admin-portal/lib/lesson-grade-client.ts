import {
  lessonGradeRequestSchema,
  lessonIdempotencyKeySchema,
  lessonGradeEnvelope,
  type LessonGradeRequest,
  type LessonGradeResult,
} from "@spacex/contracts/dist/lesson-actions.js";
import { requestScope, sameScope } from "./lesson-questions-state";
export type SubmitOutcome =
  { kind: "ok"; result: LessonGradeResult } | { kind: "stale" | "denied" | "unavailable" | "error" };
export type Submit = (
  payload: { accountId: string; request: LessonGradeRequest; idempotencyKey: string },
  signal: AbortSignal,
) => Promise<SubmitOutcome>;
// Always uses the same-origin BFF. Authorization remains exclusively server-owned.
export const submitLessonGrade: Submit = async (payload, signal) => {
  const request = lessonGradeRequestSchema.safeParse(payload.request),
    key = lessonIdempotencyKeySchema.safeParse(payload.idempotencyKey);
  if (!payload.accountId || !request.success || !key.success || signal.aborted) return { kind: "error" };
  try {
    const response = await fetch("/api/student-library/lesson/quiz", {
      method: "POST",
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
      signal,
      headers: {
        "content-type": "application/json",
        "idempotency-key": key.data,
        "x-lesson-account": payload.accountId,
      },
      body: JSON.stringify(request.data),
    });
    if (signal.aborted) return { kind: "error" };
    if (response.status === 409) return { kind: "stale" };
    if (response.status === 401 || response.status === 403) {
      if (response.status === 401 && typeof window !== "undefined")
        window.dispatchEvent(new Event("hub:unauthorized"));
      return { kind: "denied" };
    }
    if (response.status === 404 || response.status === 400) return { kind: "unavailable" };
    if (response.status !== 200) return { kind: "error" };
    const parsed = lessonGradeEnvelope.safeParse(await response.json());
    if (!parsed.success || signal.aborted) return { kind: "error" };
    const { data } = parsed.data;
    if (
      data.attemptId !== key.data ||
      !sameScope(data.scope, requestScope(request.data)) ||
      data.total !== request.data.answers.length ||
      data.feedback.some((item) => !request.data.answers.some((answer) => answer.questionId === item.questionId))
    )
      return { kind: "error" };
    return { kind: "ok", result: data };
  } catch {
    return { kind: "error" };
  }
};
