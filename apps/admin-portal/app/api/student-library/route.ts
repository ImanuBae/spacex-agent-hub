import { createHash, createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { LearningUpdate, StudyActivity, StudyCommand, type StudyGrant, hasManagedLearning, isOpenCourse, type LearningProgress, type PublicOffer, type PublishedLearning } from "@spacex/contracts";
import { apiError, authenticatedFetch, checkOrigin, gatewayFetch } from "../../../lib/server-session";
import { grantedCourseCodes, practiceSessions } from "../../../lib/student-course-grants";
import { practiceDemo } from "../../../lib/practice-demo";
import { quizVersion, studentLessons, studentQuiz, type Lesson } from "../../../lib/student-lessons";
import type { Enrollment, LibraryCourse, StudentAccount } from "../../../lib/student-portal";

type AccessCourse = LibraryCourse & { courseId: string };

// The persisted practice path uses a keyed digest: hashing a tiny answer key publicly
// would allow guessing it. The local feedback-only path hashes only renderable content.
function quizRenderRevision(code: string, bank: ReturnType<typeof studentQuiz>) {
  const secret = process.env.CATALOG_LEARNING_SECRET;
  const content = JSON.stringify(["practice-quiz-render-v1", code, quizVersion,
    secret ? bank : bank.map(({ id, skill, prompt, choices }) => ({ id, skill, prompt, choices }))]);
  return (secret ? createHmac("sha256", secret) : createHash("sha256")).update(content).digest("hex");
}

// A committed grade must echo the exact server-graded input, not merely the
// display revision. This is feedback integrity, not consent or ML evidence.
const committedQuizGrade = z.strictObject({
  attempt: z.uuid(), quizId: z.literal("python-practice"), version: z.int().positive(),
  renderRevision: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  questions: z.array(z.strictObject({ id: z.string().max(60), skill: z.string().max(80).optional(), correct: z.boolean() })).min(1).max(100),
  score: z.int().nonnegative(), total: z.int().positive(),
});
function renderQuiz(code: string, bank: ReturnType<typeof studentQuiz>) {
  return { quiz: bank.map(({ prompt, choices }) => ({ prompt, choices })), quizRevision: quizRenderRevision(code, bank) };
}
function result(data: unknown) {
  return NextResponse.json({ data }, { headers: { "cache-control": "no-store" } });
}

async function courseAccess(requested: string | null, planning = false) {
  const session = await authenticatedFetch("/api/v1/auth/me");
  if (session.status === 401) return apiError(401, "UNAUTHORIZED", "Vui lòng đăng nhập học viên.");
  if (!session.ok) throw new Error("Không tải được phiên học viên.");
  const { data: account } = await session.json() as { data: StudentAccount };
  if (account.role !== "student" || !account.active) return apiError(403, "FORBIDDEN", "Thư viện dành cho học viên.");
  if (process.env.CATALOG_LEARNING_SECRET) {
    const identity = await authenticatedFetch("/api/v1/auth/learner");
    if (identity.ok) {
      const learner = (await identity.json()).data;
      const linked = await catalog("/internal/insights/link", "POST", JSON.stringify({ accountId: account.id, memberships: learner.memberships }));
      if (!linked.ok) throw new Error("Không đồng bộ được liên kết học viên.");
    } else if (identity.status >= 500) throw new Error("Không kiểm tra được liên kết học viên.");
  }

  const grants = new Set(grantedCourseCodes(account, process.env.STUDENT_COURSE_GRANTS ?? "{}"));
  const packages = new Map<string, Enrollment>();
  const permissions = new Map<string, StudyGrant>();
  if (!requested || !grants.has(requested)) {
    const response = await authenticatedFetch("/api/v1/student/enrollments");
    if (response.status === 401) return apiError(401, "UNAUTHORIZED", "Vui lòng đăng nhập học viên.");
    if (response.ok) {
      const { data: enrollments } = await response.json() as { data: Enrollment[] };
      for (const row of enrollments) {
        const entitlement = row.currentEntitlement;
        const packageId = entitlement.packageId ?? row.snapshot.packageId;
        if (packageId && entitlement.state === "ACTIVE" && (!entitlement.expiresAt || Date.parse(entitlement.expiresAt) > Date.now())) {
          const prior = packages.get(packageId);
          if (!prior || (prior.currentEntitlement.expiresAt && (!entitlement.expiresAt ||
            Date.parse(entitlement.expiresAt) > Date.parse(prior.currentEntitlement.expiresAt)))) packages.set(packageId, row);
        }
      }
    } else if ((planning && response.status !== 403) || (response.status >= 500 && (!grants.size || requested))) {
      throw new Error("Không tải được quyền học.");
    }
  }

  const courses = new Map<string, AccessCourse>();
  if (grants.size || packages.size) {
    const response = await gatewayFetch("/api/v1/public-offers");
    if (!response.ok) throw new Error("Không tải được danh mục.");
    const { data: offers } = await response.json() as { data: PublicOffer[] };
    const visiblePackages = new Set(offers.map(offer => offer.packageId));
    const unlisted = await Promise.all([...packages.keys()].filter(id => !visiblePackages.has(id)).map(async id => {
      const detail = await gatewayFetch(`/api/v1/public-offers/${id}`);
      if (detail.status === 404) return [];
      if (!detail.ok) throw new Error("Không tải được gói học đã đăng ký.");
      const { data } = await detail.json() as { data: PublicOffer };
      return data.packageId === id ? [data] : [];
    }));
    const entitledOffers = [...offers.filter(offer => packages.has(offer.packageId)), ...unlisted.flat()];
    for (const { packageId, courseId, courseCode, courseName, goal, description, sellable, ratingAverage, ratingCount } of [...entitledOffers, ...offers]) {
      if ((requested && courseCode !== requested) || courses.has(courseCode)) continue;
      const manuallyGranted = grants.has(courseCode) && (sellable || (isOpenCourse(courseCode) && visiblePackages.has(packageId)));
      if (!manuallyGranted && !packages.has(packageId)) continue;
      const sessions = manuallyGranted && !packages.has(packageId)
        ? practiceSessions(process.env.STUDENT_PRACTICE_SCHEDULES ?? "{}", account.id, courseCode) : [];
      const purchase = packages.get(packageId);
      if (hasManagedLearning(courseCode)) permissions.set(courseId, { courseId, learnerId: purchase?.learnerId, enrollmentId: purchase?.id,
        classId: purchase?.currentEntitlement.classId, branchId: purchase?.branchId,
        expiresAt: manuallyGranted ? null : purchase?.currentEntitlement.expiresAt });
      courses.set(courseCode, {
        packageId, courseId, courseCode, courseName, goal, description, ratingAverage, ratingCount,
        ...(sessions.length ? { practiceSessions: sessions } : {}),
      });
    }
  }
  return { account, courses, permissions };
}

const unavailable = () => apiError(503, "STUDENT_LIBRARY_UNAVAILABLE", "Chưa tải được học liệu. Vui lòng thử lại.");
const notGranted = () => apiError(403, "COURSE_NOT_GRANTED", "Bạn chưa được cấp quyền vào học liệu này.");
const lessonNotFound = () => apiError(404, "LESSON_NOT_FOUND", "Không tìm thấy bài học.");

function learningRequest(course: AccessCourse, accountId: string, change?: string) {
  const secret = process.env.CATALOG_LEARNING_SECRET;
  if (!hasManagedLearning(course.courseCode) || !secret) return null;
  return catalog("/internal/learning/" + course.courseId + "/" + accountId, change === undefined ? "GET" : "PUT", change);
}

function catalog(path: string, method: string, body?: string) {
  const secret = process.env.CATALOG_LEARNING_SECRET;
  if (!secret) throw new Error("Learning unavailable");
  const url = (process.env.CATALOG_URL ?? "http://127.0.0.1:4001").replace(/\/$/, "");
  return fetch(url + path, {
    method, body,
    headers: { "content-type": "application/json", "x-catalog-learning-secret": secret },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
  });
}

async function reading(course: AccessCourse, accountId: string) {
  const legacy = studentLessons(course.courseCode)?.lessons ?? [];
  const response = await learningRequest(course, accountId);
  if (!response) return { lessons: legacy };
  if (!response.ok) throw new Error("Catalog learning unavailable");
  const { data } = await response.json() as { data: PublishedLearning };
  const managed: Lesson[] = data.modules.flatMap(module => module.lessons.map(lesson => {
    const media = lesson.materials.find(material => material.kind === "video");
    return {
      id: lesson.id, title: lesson.title, body: lesson.body, practice: "", module: module.title,
      resources: lesson.materials.filter(material => material.kind === "link").map(({ id, title, url }) => ({ id, title, href: url })),
      ...(media && { video: { title: media.title, source: media.url, mediaId: media.id } }),
    };
  }));
  const lessons = [...legacy, ...managed];
  const visible = new Set(lessons.map(lesson => lesson.id));
  const progress = {
    ...data.progress,
    last: data.progress.last && visible.has(data.progress.last) ? data.progress.last : undefined,
    lessons: Object.fromEntries(Object.entries(data.progress.lessons).filter(([id]) => visible.has(id))),
  };
  return { lessons, progress };
}

export async function GET(request: Request) {
  const requested = new URL(request.url).searchParams.get("course");
  try {
    const access = await courseAccess(requested);
    if (access instanceof Response) return access;
    const { account, courses } = access;
    if (requested !== null) {
      const course = courses.get(requested);
      if (!course) return notGranted();
      const content = await reading(course, account.id);
      const lesson = new URL(request.url).searchParams.get("lesson");
      if (lesson !== null && !content.lessons.some(item => item.id === lesson)) return lessonNotFound();
      const bank = practiceDemo(account.id, requested)?.quiz ?? studentQuiz(requested);
      return result({ ...course, ...content, lessonIds: content.lessons.map(lesson => lesson.id),
        ...(bank.length ? renderQuiz(requested, bank) : {}) });
    }
    return result(await Promise.all([...courses.values()].map(async course => {
      const { lessons, progress } = await reading(course, account.id);
      const demo = practiceDemo(account.id, course.courseCode);
      const practice = demo && {
        task: { title: demo.task.title, prompt: demo.task.prompt },
        ...renderQuiz(course.courseCode, demo.quiz),
        ...(demo.exam && { exam: renderQuiz(course.courseCode, demo.exam) }),
      };
      return { ...course, progress, lessonIds: lessons.map(lesson => lesson.id), practice };
    })));
  } catch { return unavailable(); }
}

export async function PATCH(request: Request) {
  if (!checkOrigin(request)) return apiError(403, "FORBIDDEN", "Yêu cầu không hợp lệ.");
  const requested = new URL(request.url).searchParams.get("course");
  if (!requested || !hasManagedLearning(requested)) return lessonNotFound();
  try {
    const access = await courseAccess(requested);
    if (access instanceof Response) return access;
    const course = access.courses.get(requested);
    if (!course) return notGranted();
    const input = LearningUpdate.safeParse(await request.json().catch(() => null));
    if (!input.success) return apiError(400, "INVALID_PROGRESS", "Tiến độ học không hợp lệ.");
    const response = await learningRequest(course, access.account.id, JSON.stringify(input.data));
    if (!response) return unavailable();
    if (response.status === 404) return lessonNotFound();
    if (response.status === 409) return apiError(409, "LEARNING_VERSION_CHANGED", "Tiến độ đã thay đổi trên thiết bị khác. Thử lại sau khi tải lại.");
    if (!response.ok) return unavailable();
    const { data } = await response.json() as { data: LearningProgress };
    return result(data);
  } catch { return unavailable(); }
}

export async function POST(request: Request) {
  if (!checkOrigin(request)) return apiError(403, "FORBIDDEN", "Yêu cầu không hợp lệ.");
  const params = new URL(request.url).searchParams;
  if (params.has("study")) {
    const input = StudyCommand.safeParse(await request.json().catch(() => null));
    if (!input.success) return apiError(400, "INVALID_PLAN", "Kiểm tra ngày học, ngày rảnh và số bài mỗi ngày.");
    try {
      const access = await courseAccess(null, true);
      if (access instanceof Response) return access;
      const response = await catalog("/internal/study/" + access.account.id, "POST",
        JSON.stringify({ command: input.data, grants: [...access.permissions.values()] }));
      if (!response.ok) {
        if ([400, 403, 409].includes(response.status)) return apiError(response.status, "STUDY_ERROR",
          (await response.json()).error?.message ?? "Vui lòng tải lại lịch học.");
        return unavailable();
      }
      return result((await response.json()).data);
    } catch { return unavailable(); }
  }
  const requested = params.get("course");
  if (!requested) return apiError(400, "INVALID_QUIZ", "Chọn bài tự luyện.");
  try {
    const access = await courseAccess(requested);
    if (access instanceof Response) return access;
    const course = access.courses.get(requested);
    if (!course) return notGranted();
    const path = "/internal/learning/" + course.courseId + "/" + access.account.id;
    if (params.has("activity")) {
      const input = StudyActivity.safeParse(await request.json().catch(() => null));
      if (!input.success || !hasManagedLearning(requested)) return apiError(400, "INVALID_ACTIVITY", "Phiên học không hợp lệ.");
      const response = await catalog(path + "/activity", "POST", JSON.stringify(input.data));
      return response.ok ? new Response(null, { status: 204 }) : unavailable();
    }
    const demo = practiceDemo(access.account.id, requested);
    if (params.has("task")) {
      if (!demo) return notGranted();
      const answer: unknown = await request.json().catch(() => null);
      if (!Number.isSafeInteger(answer)) return apiError(400, "INVALID_ANSWER", "Nhập kết quả bằng số nguyên.");
      return result({ correct: answer === demo.task.answer, explanation: demo.task.explanation });
    }
    const quiz = params.has("exam") ? demo?.exam ?? [] : demo?.quiz ?? studentQuiz(requested);
    if (!quiz.length) return apiError(404, "QUIZ_NOT_FOUND", "Khóa học chưa có quiz tự luyện.");
    const renderRevision = request.headers.get("x-quiz-revision");
    if (renderRevision !== null && renderRevision !== quizRenderRevision(requested, quiz))
      return apiError(409, "QUIZ_CHANGED", "Vui lòng tải lại đề.");
    const input: unknown = await request.json().catch(() => null);
    if (!Array.isArray(input) || input.length !== quiz.length ||
      !input.every((answer, index) => Number.isInteger(answer) && answer >= 0 && answer < quiz[index].choices.length)) {
      return apiError(400, "INVALID_ANSWERS", "Chọn một phương án cho mỗi câu.");
    }
    const feedback = quiz.map(({ answer, explanation }, index) => ({ correct: input[index] === answer, explanation }));
    // Demo scores must never enter the learner's quiz history or ML inputs.
    if (!demo && process.env.CATALOG_LEARNING_SECRET) {
      const attempt = request.headers.get("idempotency-key") ?? crypto.randomUUID();
      const expectedGrade = {
        attempt, quizId: "python-practice", version: quizVersion,
        ...(renderRevision !== null ? { renderRevision } : {}),
        questions: quiz.map(({ id, skill }, index) => ({ id, skill, correct: feedback[index].correct })),
      };
      const response = await catalog(path + "/quiz", "POST", JSON.stringify(expectedGrade));
      if (response.status === 409) return apiError(409, "QUIZ_ATTEMPT_CONFLICT", "Vui lòng tải lại đề.");
      if (!response.ok) return unavailable();
      const envelope: unknown = await response.json();
      const parsed = z.strictObject({ data: committedQuizGrade }).safeParse(envelope);
      if (!parsed.success) return apiError(409, "QUIZ_COMMIT_MISMATCH", "Kết quả đã lưu không khớp bài tự luyện. Vui lòng tải lại đề.");
      const { data } = parsed.data;
      if (data.version !== quizVersion || data.renderRevision !== expectedGrade.renderRevision)
        return apiError(409, "QUIZ_CHANGED", "Vui lòng tải lại đề.");
      if (data.attempt !== attempt || data.quizId !== expectedGrade.quizId ||
          data.total !== expectedGrade.questions.length || data.questions.length !== expectedGrade.questions.length ||
          data.score !== feedback.filter(item => item.correct).length ||
          data.questions.some((q, i) => q.id !== expectedGrade.questions[i].id ||
            q.skill !== expectedGrade.questions[i].skill || q.correct !== expectedGrade.questions[i].correct)) {
        return apiError(409, "QUIZ_COMMIT_MISMATCH", "Kết quả đã lưu không khớp bài tự luyện. Vui lòng tải lại đề.");
      }
      return result({ score: data.score, feedback });
    }
    return result({ score: feedback.filter(item => item.correct).length, feedback });
  } catch { return unavailable(); }
}
