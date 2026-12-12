import { NextResponse } from "next/server";
import { LearningUpdate, hasManagedLearning, isOpenCourse, type LearningProgress, type PublicOffer, type PublishedLearning } from "@spacex/contracts";
import { apiError, authenticatedFetch, checkOrigin, gatewayFetch } from "../../../lib/server-session";
import { grantedCourseCodes, practiceSessions } from "../../../lib/student-course-grants";
import { studentLessons, studentQuiz, type Lesson } from "../../../lib/student-lessons";
import type { Enrollment, LibraryCourse, StudentAccount } from "../../../lib/student-portal";

type AccessCourse = LibraryCourse & { courseId: string };

function result(data: unknown) {
  return NextResponse.json({ data }, { headers: { "cache-control": "no-store" } });
}

async function courseAccess(requested: string | null) {
  const session = await authenticatedFetch("/api/v1/auth/me");
  if (session.status === 401) return apiError(401, "UNAUTHORIZED", "Vui lòng đăng nhập học viên.");
  if (!session.ok) throw new Error("Không tải được phiên học viên.");
  const { data: account } = await session.json() as { data: StudentAccount };
  if (account.role !== "student" || !account.active) return apiError(403, "FORBIDDEN", "Thư viện dành cho học viên.");

  const grants = new Set(grantedCourseCodes(account, process.env.STUDENT_COURSE_GRANTS ?? "{}"));
  const packages = new Set<string>();
  if (!requested || !grants.has(requested)) {
    const response = await authenticatedFetch("/api/v1/student/enrollments");
    if (response.status === 401) return apiError(401, "UNAUTHORIZED", "Vui lòng đăng nhập học viên.");
    if (response.ok) {
      const { data: enrollments } = await response.json() as { data: Enrollment[] };
      for (const row of enrollments) {
        const entitlement = row.currentEntitlement;
        const packageId = entitlement.packageId ?? row.snapshot.packageId;
        if (packageId && entitlement.state === "ACTIVE" && (!entitlement.expiresAt || Date.parse(entitlement.expiresAt) > Date.now())) {
          packages.add(packageId);
        }
      }
    } else if (response.status >= 500 && (!grants.size || requested)) {
      throw new Error("Không tải được quyền học.");
    }
  }

  const courses = new Map<string, AccessCourse>();
  if (grants.size || packages.size) {
    const response = await gatewayFetch("/api/v1/public-offers");
    if (!response.ok) throw new Error("Không tải được danh mục.");
    const { data: offers } = await response.json() as { data: PublicOffer[] };
    const visiblePackages = new Set(offers.map(offer => offer.packageId));
    const unlisted = await Promise.all([...packages].filter(id => !visiblePackages.has(id)).map(async id => {
      const detail = await gatewayFetch(`/api/v1/public-offers/${id}`);
      if (detail.status === 404) return [];
      if (!detail.ok) throw new Error("Không tải được gói học đã đăng ký.");
      const { data } = await detail.json() as { data: PublicOffer };
      return data.packageId === id ? [data] : [];
    }));
    const entitledOffers = [...offers.filter(offer => packages.has(offer.packageId)), ...unlisted.flat()];
    for (const { packageId, courseId, courseCode, courseName, goal, description, sellable } of [...entitledOffers, ...offers]) {
      if ((requested && courseCode !== requested) || courses.has(courseCode)) continue;
      const manuallyGranted = grants.has(courseCode) && (sellable || (isOpenCourse(courseCode) && visiblePackages.has(packageId)));
      if (!manuallyGranted && !packages.has(packageId)) continue;
      const sessions = manuallyGranted && !packages.has(packageId)
        ? practiceSessions(process.env.STUDENT_PRACTICE_SCHEDULES ?? "{}", account.id, courseCode) : [];
      courses.set(courseCode, { packageId, courseId, courseCode, courseName, goal, description, ...(sessions.length ? { practiceSessions: sessions } : {}) });
    }
  }
  return { account, courses };
}

const unavailable = () => apiError(503, "STUDENT_LIBRARY_UNAVAILABLE", "Chưa tải được học liệu. Vui lòng thử lại.");
const notGranted = () => apiError(403, "COURSE_NOT_GRANTED", "Bạn chưa được cấp quyền vào học liệu này.");
const lessonNotFound = () => apiError(404, "LESSON_NOT_FOUND", "Không tìm thấy bài học.");

function learningRequest(course: AccessCourse, accountId: string, change?: string) {
  const secret = process.env.CATALOG_LEARNING_SECRET;
  if (!hasManagedLearning(course.courseCode) || !secret) return null;
  const url = (process.env.CATALOG_URL ?? "http://127.0.0.1:4001").replace(/\/$/, "");
  return fetch(url + "/internal/learning/" + course.courseId + "/" + accountId, {
    method: change === undefined ? "GET" : "PUT", body: change,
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
      const quiz = studentQuiz(requested).map(({ prompt, choices }) => ({ prompt, choices }));
      return result({ ...course, ...content, lessonIds: content.lessons.map(lesson => lesson.id), ...(quiz.length ? { quiz } : {}) });
    }
    return result(await Promise.all([...courses.values()].map(async course => {
      const { lessons, progress } = await reading(course, account.id);
      return { ...course, progress, lessonIds: lessons.map(lesson => lesson.id) };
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
  const requested = new URL(request.url).searchParams.get("course");
  if (!requested) return apiError(400, "INVALID_QUIZ", "Chọn bài tự luyện.");
  try {
    const access = await courseAccess(requested);
    if (access instanceof Response) return access;
    if (!access.courses.has(requested)) return notGranted();
    const quiz = studentQuiz(requested);
    if (!quiz.length) return apiError(404, "QUIZ_NOT_FOUND", "Khóa học chưa có quiz tự luyện.");
    const input: unknown = await request.json().catch(() => null);
    if (!Array.isArray(input) || input.length !== quiz.length ||
      !input.every((answer, index) => Number.isInteger(answer) && answer >= 0 && answer < quiz[index].choices.length)) {
      return apiError(400, "INVALID_ANSWERS", "Chọn một phương án cho mỗi câu.");
    }
    const feedback = quiz.map(({ answer, explanation }, index) => ({ correct: input[index] === answer, explanation }));
    return result({ score: feedback.filter(item => item.correct).length, feedback });
  } catch { return unavailable(); }
}
