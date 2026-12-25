import { isDeepStrictEqual } from "node:util";
import { cookies } from "next/headers";
import { z } from "zod";
import {
  lessonReadInput, lessonReadPath, proofLifetimeMs, studentReadEnvelope,
} from "@spacex/contracts/dist/lesson-read.server.js";
import { apiError, authenticatedFetch, checkOrigin } from "./server-session";
import { grantedCourseCodes } from "./student-course-grants";

const denied = () => apiError(403, "LESSON_DENIED", "Bạn chưa có quyền truy cập bài học.");
const unavailable = () => apiError(503, "LESSON_UNAVAILABLE", "Chưa tải được bài học. Vui lòng thử lại.");
const account = z.object({ id: z.uuid(), role: z.literal("student"), active: z.literal(true) });

async function parseBody(request: Request) {
  if (!request.body || new URL(request.url).search ||
      request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(4096);
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > bytes.length) {
      await reader.cancel();
      return;
    }
    bytes.set(value, length);
    length += value.length;
  }
  return lessonReadInput.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length))));
}

// A separate read-only route. No mutation of library, progress, consent or grants.
export async function readStudentLesson(request: Request) {
  if (process.env.LESSON_READ_ENABLED !== "true") return apiError(404, "LESSON_READ_DISABLED", "Không tìm thấy bài học.");
  if (!process.env.PORTAL_ORIGIN || !checkOrigin(request)) return denied();
  const body = await parseBody(request).catch(() => undefined);
  if (!body) return apiError(400, "INVALID_INPUT", "Yêu cầu không hợp lệ.");
  try {
    const secret = process.env.LESSON_READ_SECRET;
    const url = process.env.CATALOG_URL;
    if (!url || new URL(url).origin !== url.replace(/\/$/, "") || !secret || secret !== secret.trim() ||
        Buffer.byteLength(secret) < 32 || secret === process.env.CATALOG_LEARNING_SECRET) return unavailable();
    const session = await authenticatedFetch("/api/v1/auth/me");
    if (session.status === 401) return apiError(401, "UNAUTHORIZED", "Vui lòng đăng nhập học viên.");
    if (session.status === 403) return denied();
    if (!session.ok) return unavailable();
    const me = account.safeParse((await session.json()).data);
    // An old tab may outlive a session change. This header can only deny a
    // mismatch. The authenticated session still supplies the actual account.
    const expected = request.headers.get("x-lesson-account");
    if (!me.success || (expected !== null && me.data.id !== expected)) return denied();
    // Read the HttpOnly cookie after authenticatedFetch has handled rotation.
    const token = (await cookies()).get("hub_access")?.value;
    if (!token) return denied();
    const manual = body.selection?.scope !== "enrollment" &&
      grantedCourseCodes(me.data, process.env.STUDENT_COURSE_GRANTS ?? "{}").includes(body.courseCode);
    if (body.selection?.scope === "manual" && !manual) return denied();
    const response = await fetch(new URL(lessonReadPath, url), {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000),
      headers: { "content-type": "application/json", "x-lesson-read-secret": secret, authorization: "Bearer " + token },
      body: JSON.stringify({ ...body, accountId: me.data.id, ...(manual ? { manualCourseCode: body.courseCode } : {}) }),
    });
    if (response.status === 403) return denied();
    if (response.status === 401) return apiError(401, "UNAUTHORIZED", "Vui lòng đăng nhập học viên.");
    if (response.status === 404) return apiError(404, "NOT_FOUND", "Không tìm thấy bài học.");
    if (response.status === 409) return apiError(409, "LESSON_CHANGED", "Bài học đã thay đổi. Vui lòng tải lại.");
    if (response.status !== 200) return unavailable();
    const result = studentReadEnvelope.parse(await response.json());
    const { data } = result;
    if (data.kind === "choose") {
      if (body.selection || (!manual && data.choices.some(item => item.scope === "manual"))) return unavailable();
    } else {
      const now = Date.now();
      const until = Date.parse(data.validUntil);
      if (until <= now || until > now + proofLifetimeMs || data.lesson.courseCode !== body.courseCode ||
          data.lesson.lessonId !== body.lessonId || (data.selection.scope === "manual" && !manual) ||
          (body.selection && !isDeepStrictEqual(data.selection, body.selection))) return unavailable();
    }
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch { return unavailable(); }
}
