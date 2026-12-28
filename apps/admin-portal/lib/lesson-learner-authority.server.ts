import { createHmac, timingSafeEqual } from "node:crypto";
import { contentFingerprintSchema } from "@spacex/contracts/dist/lesson-blocks.js";
import { createLessonBase } from "@spacex/contracts/dist/lesson-base.server.js";
import { studentLessons } from "@spacex/contracts/dist/lesson-source.js";
import type { LessonSelection } from "@spacex/contracts/dist/lesson-reader.js";
import { isDeepStrictEqual } from "node:util";
import { cookies } from "next/headers";
import { z } from "zod";
import { lessonGradeEnvelope, lessonGradeRequestSchema, lessonIdempotencyKeySchema,
  lessonPracticeEnvelope, lessonPracticeRequestSchema, lessonSelectionSchema, type LessonGradeRequest, type LessonPracticeRequest } from "@spacex/contracts/dist/lesson-actions.js";
import {
  lessonReadInput, lessonReadPath, lessonGradePath, lessonPracticePath, proofLifetimeMs, studentReadEnvelope,
} from "@spacex/contracts/dist/lesson-read.server.js";
import { apiError, authenticatedFetch, checkOrigin } from "./server-session";
import { grantedCourseCodes } from "./student-course-grants";

const denied = () => apiError(403, "LESSON_DENIED", "Bạn chưa có quyền truy cập bài học.");
const unavailable = () => apiError(503, "LESSON_UNAVAILABLE", "Chưa tải được bài học. Vui lòng thử lại.");
const invalid = () => apiError(400, "INVALID_INPUT", "Yêu cầu không hợp lệ.");
const account = z.object({ id: z.uuid(), role: z.literal("student"), active: z.literal(true) });
type Kind = "read" | "grade" | "practice";
type RequestInput = { kind: "read"; body: z.infer<typeof lessonReadInput> } |
  { kind: "grade"; body: LessonGradeRequest; key: string } | { kind: "practice"; body: LessonPracticeRequest };

async function parseBody(request: Request) {
  if (!request.body || new URL(request.url).search ||
      request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(4096);
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > bytes.length) { await reader.cancel(); return; }
    bytes.set(value, length); length += value.length;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length))) as unknown;
}
async function parseRequest(request: Request, kind: Kind): Promise<RequestInput> {
  const raw = await parseBody(request);
  switch (kind) {
    case "read": return { kind, body: lessonReadInput.parse(raw) };
    case "grade": return { kind, body: lessonGradeRequestSchema.parse(raw), key: lessonIdempotencyKeySchema.parse(request.headers.get("idempotency-key")) };
    case "practice": return { kind, body: lessonPracticeRequestSchema.parse(raw) };
  }
}
function validExpiry(value: string) {
  const now = Date.now(), until = Date.parse(value);
  return until > now && until <= now + proofLifetimeMs;
}

// Read-only actions. Each request rechecks the session and owner.
async function dispatch(request: Request, kind: Kind) {
  const grade = process.env.LESSON_GRADE_ENABLED === "true";
  const practice = process.env.LESSON_PRACTICE_CONFIG_ENABLED === "true";
  if (process.env.LESSON_READ_ENABLED !== "true" || (kind === "grade" && !grade) || (kind === "practice" && !practice))
    return apiError(404, kind === "read" ? "LESSON_READ_DISABLED" : "NOT_FOUND", "Không tìm thấy bài học.");
  if (!process.env.PORTAL_ORIGIN || !checkOrigin(request)) return denied();
  const parsed = await parseRequest(request, kind).catch(() => undefined);
  if (!parsed) return invalid();
  return verifiedAction(parsed, request.headers.get("x-lesson-account"), grade, practice);
}

async function verifiedAction(parsed: RequestInput, expected: string | null, grade: boolean, practice: boolean) {
  const body = parsed.body;
  try {
    const secret = process.env.LESSON_READ_SECRET, url = process.env.CATALOG_URL;
    if (!url || new URL(url).origin !== url.replace(/\/$/, "") || !secret || secret !== secret.trim() ||
        Buffer.byteLength(secret) < 32 || secret === process.env.CATALOG_LEARNING_SECRET) return unavailable();
    const session = await authenticatedFetch("/api/v1/auth/me");
    if (session.status === 401) return apiError(401, "UNAUTHORIZED", "Vui lòng đăng nhập học viên.");
    if (session.status === 403) return denied();
    if (!session.ok) return unavailable();
    const me = account.safeParse((await session.json()).data);
    // An old tab may outlive a session change. This header can only deny a
    // mismatch. The authenticated session still supplies the actual account.
    if (!me.success || ((parsed.kind !== "read" || expected !== null) && me.data.id !== expected)) return denied();
    // Read the HttpOnly cookie after authenticatedFetch has handled rotation.
    const token = (await cookies()).get("hub_access")?.value;
    if (!token) return denied();
    const manual = body.selection?.scope !== "enrollment" &&
      grantedCourseCodes(me.data, process.env.STUDENT_COURSE_GRANTS ?? "{}").includes(body.courseCode);
    if (body.selection?.scope === "manual" && !manual) return denied();
    const path = parsed.kind === "read" ? lessonReadPath : parsed.kind === "grade" ? lessonGradePath : lessonPracticePath;
    const response = await fetch(new URL(path, url), {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000),
      headers: { "content-type": "application/json", "x-lesson-read-secret": secret, authorization: "Bearer " + token,
        ...(parsed.kind === "grade" ? { "idempotency-key": parsed.key } : {}) },
      body: JSON.stringify({ ...body, accountId: me.data.id, ...(manual ? { manualCourseCode: body.courseCode } : {}) }),
    });
    if (response.status === 403) return denied();
    if (response.status === 401) return apiError(401, "UNAUTHORIZED", "Vui lòng đăng nhập học viên.");
    if (response.status === 404) return apiError(404, "NOT_FOUND", "Không tìm thấy bài học.");
    if (response.status === 409) return apiError(409, "LESSON_CHANGED", "Bài học đã thay đổi. Vui lòng tải lại.");
    if (response.status === 400 && parsed.kind !== "read") return invalid();
    if (response.status !== 200) return unavailable();
    const raw: unknown = await response.json();
    if (parsed.kind === "grade") {
      const result = lessonGradeEnvelope.parse(raw), { data } = result, input = parsed.body;
      const expectedScope = { courseCode: input.courseCode, lessonId: input.lessonId,
        releaseId: input.releaseId, revision: input.revision, quizId: input.quizId };
      if (data.attemptId !== parsed.key || !isDeepStrictEqual(data.scope, expectedScope) || data.total !== input.answers.length ||
          data.feedback.some(item => !input.answers.some(answer => answer.questionId === item.questionId))) return unavailable();
      return Response.json(result, { headers: { "cache-control": "no-store" } });
    }
    if (parsed.kind === "practice") {
      const result = lessonPracticeEnvelope.parse(raw), { data } = result, input = parsed.body;
      if (!validExpiry(data.validUntil) || data.courseCode !== input.courseCode || data.lessonId !== input.lessonId ||
          data.releaseId !== input.releaseId || data.revision !== input.revision || data.blockId !== input.blockId ||
          !isDeepStrictEqual(data.selection, input.selection)) return unavailable();
      if (process.env.LESSON_PRACTICE_CHECKER_ENABLED !== "true") delete data.checker;
      return Response.json(result, { headers: { "cache-control": "no-store" } });
    }
    const result = studentReadEnvelope.parse(raw), { data } = result;
    if (data.kind === "choose") {
      if (body.selection || (!manual && data.choices.some(item => item.scope === "manual"))) return unavailable();
    } else if (!validExpiry(data.validUntil) || data.lesson.courseCode !== body.courseCode ||
        data.lesson.lessonId !== body.lessonId || (data.selection.scope === "manual" && !manual) ||
        (body.selection && !isDeepStrictEqual(data.selection, body.selection))) return unavailable();
    if (data.kind === "lesson") {
      // A binding only detects a changed view. Every range request still needs a fresh owner read.
      if (data.sqlVideoBinding !== undefined) return unavailable();
      if (data.lesson.blocks.some(b => b.kind === "video" && b.protectedAsset)) {
        const lesson = studentLessons("DEMO-SQL")?.lessons.find(item => item.id === "select");
        if (!lesson || data.lesson.courseCode !== "DEMO-SQL" || data.lesson.lessonId !== "select" || process.env.LESSON_SQL_VIDEO_ENABLED !== "true") return unavailable();
        const base = createLessonBase("DEMO-SQL", lesson, { source: "legacy" }, true);
        if (!isDeepStrictEqual(base.baseRef, data.lesson.baseRef)) return unavailable();
        data.sqlVideoBinding = createHmac("sha256", secret).update(JSON.stringify([
          "SpaceX protected SQL video binding v1", me.data.id, data.selection.scope,
          data.selection.scope === "enrollment" ? data.selection.enrollmentId : null,
          data.lesson.courseCode, data.lesson.lessonId, base.baseRef.source, base.baseRef.contentFingerprint,
          data.lesson.releaseId ?? null, data.lesson.revision ?? null,
        ])).digest("hex");
      }
    }
    // The UI can only advertise features enabled on both servers.
    if (data.kind === "lesson" && data.actions) {
      data.actions.grade &&= grade;
      data.actions.practice &&= practice;
    }
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch { return unavailable(); }
}
// Native media requests do not carry the custom account header. Compare the old view
// against the session and current Catalog view without synthesizing a POST Origin.
export async function sqlVideoOwner(selection: LessonSelection, binding: string) {
  if (process.env.LESSON_READ_ENABLED !== "true" || process.env.LESSON_SQL_VIDEO_ENABLED !== "true")
    return { status: 404 } as const;
  const choice = lessonSelectionSchema.safeParse(selection), proof = contentFingerprintSchema.safeParse(binding);
  if (!choice.success || !proof.success) return { status: 400 };
  const response = await verifiedAction({
    kind: "read", body: {courseCode: "DEMO-SQL", lessonId: "select", selection: choice.data}
  }, null, false, false);
  if (!response.ok) return { status: response.status };
  const { data } = studentReadEnvelope.parse(await response.json());
  if (data.kind !== "lesson" || !data.sqlVideoBinding || !isDeepStrictEqual(data.selection, choice.data) ||
      !timingSafeEqual(Buffer.from(data.sqlVideoBinding, "hex"), Buffer.from(proof.data, "hex"))) return { status: 409 };
  if (!validExpiry(data.validUntil)) return { status: 403 };
  return { status: 200, until: Date.parse(data.validUntil) };
}

export function readStudentLesson(request: Request) { return dispatch(request, "read"); }
export function gradeStudentLesson(request: Request) { return dispatch(request, "grade"); }
export function readPracticeConfig(request: Request) { return dispatch(request, "practice"); }
