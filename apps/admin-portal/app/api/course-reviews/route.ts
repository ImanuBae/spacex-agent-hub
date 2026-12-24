import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { CourseReviewInput, type PublicOffer } from "@spacex/contracts";
import { apiError, authenticatedFetch, checkOrigin, gatewayFetch } from "../../../lib/server-session";
import { grantedCourseCodes } from "../../../lib/student-course-grants";
import type { Enrollment, StudentAccount } from "../../../lib/student-portal";

const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function catalogRequest(path: string, method: "GET" | "PUT" = "GET", body?: object) {
  const secret = process.env.CATALOG_LEARNING_SECRET;
  if (!secret) throw new Error("Reviews unavailable");
  const base = (process.env.CATALOG_URL ?? "http://127.0.0.1:4001").replace(/\/$/, "");
  return fetch(base + path, {
    method,
    body: body ? JSON.stringify(body) : undefined,
    headers: { "content-type": "application/json", "x-catalog-learning-secret": secret },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
}

async function currentStudent(): Promise<StudentAccount | null> {
  const jar = await cookies();
  if (!jar.has("hub_access") && !jar.has("hub_refresh")) return null;
  const response = await authenticatedFetch("/api/v1/auth/me");
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Identity unavailable");
  const { data } = (await response.json()) as { data: StudentAccount };
  return data.role === "student" && data.active ? data : null;
}

function isPurchasedEnrollment(row: Enrollment) {
  if (["ACTIVE", "COMPLETED", "SUSPENDED"].includes(row.currentEntitlement?.state)) return true;
  return row.status === "CONFIRMED";
}

async function hasCourseAccess(student: StudentAccount, courseId: string): Promise<boolean> {
  const [enrollmentsRes, offersRes] = await Promise.all([
    authenticatedFetch("/api/v1/student/enrollments").catch(() => null),
    gatewayFetch("/api/v1/public-offers").catch(() => null),
  ]);

  const offers: PublicOffer[] = offersRes?.ok ? (await offersRes.json()).data : [];
  const packageToCourse = new Map(offers.map(offer => [offer.packageId, offer.courseId]));
  const grants = new Set(grantedCourseCodes(student, process.env.STUDENT_COURSE_GRANTS ?? "{}"));

  if (offers.some(offer => offer.courseId === courseId && grants.has(offer.courseCode))) {
    return true;
  }

  if (!enrollmentsRes?.ok) return false;
  const { data: enrollments } = (await enrollmentsRes.json()) as { data: Enrollment[] };
  for (const row of enrollments) {
    if (!isPurchasedEnrollment(row)) continue;
    if (row.snapshot?.courseId === courseId) return true;
    const pkgId = row.currentEntitlement?.packageId ?? row.snapshot?.packageId;
    if (pkgId && packageToCourse.get(pkgId) === courseId) return true;
    if (pkgId && !packageToCourse.has(pkgId)) {
      const detail = await gatewayFetch(`/api/v1/public-offers/${pkgId}`).catch(() => null);
      if (detail?.ok) {
        const offer = (await detail.json()).data as PublicOffer | undefined;
        if (offer?.courseId === courseId) return true;
      }
    }
  }
  return false;
}

export async function GET(request: Request) {
  const courseId = new URL(request.url).searchParams.get("courseId") ?? "";
  if (!uuidPattern.test(courseId)) {
    return apiError(400, "INVALID_COURSE", "Mã khóa học không hợp lệ.");
  }
  try {
    const student = await currentStudent().catch(() => null);
    const [reviewsRes, canReview] = await Promise.all([
      catalogRequest(
        `/internal/reviews/${courseId}${student ? `?accountId=${encodeURIComponent(student.id)}` : ""}`,
      ),
      student ? hasCourseAccess(student, courseId).catch(() => false) : Promise.resolve(false),
    ]);
    if (!reviewsRes.ok) {
      return apiError(503, "REVIEWS_UNAVAILABLE", "Chưa tải được đánh giá khóa học.");
    }
    const { data } = await reviewsRes.json();
    return NextResponse.json(
      { data: { ...data, canReview, isStudent: Boolean(student) } },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return apiError(503, "REVIEWS_UNAVAILABLE", "Chưa tải được đánh giá khóa học.");
  }
}

export async function POST(request: Request) {
  if (!checkOrigin(request)) return apiError(403, "FORBIDDEN", "Yêu cầu không hợp lệ.");
  try {
    const student = await currentStudent();
    if (!student) {
      return apiError(401, "UNAUTHORIZED", "Vui lòng đăng nhập học viên để gửi đánh giá.");
    }
    const parsed = CourseReviewInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return apiError(400, "INVALID_REVIEW", parsed.error.issues[0]?.message ?? "Đánh giá không hợp lệ.");
    }
    const eligible = await hasCourseAccess(student, parsed.data.courseId);
    if (!eligible) {
      return apiError(
        403,
        "REVIEW_REQUIRES_PURCHASE",
        "Chỉ học viên đã mua và có quyền học khóa này mới có thể đánh giá.",
      );
    }
    const reviewerName = (student.name || student.email.split("@")[0] || "Học viên").trim().slice(0, 120);
    const response = await catalogRequest(
      `/internal/reviews/${parsed.data.courseId}/${student.id}`,
      "PUT",
      {
        rating: parsed.data.rating,
        comment: parsed.data.comment,
        reviewerName,
      },
    );
    if (response.status === 404) {
      return apiError(404, "NOT_FOUND", "Không tìm thấy khóa học.");
    }
    if (!response.ok) {
      return apiError(503, "REVIEWS_UNAVAILABLE", "Chưa lưu được đánh giá. Vui lòng thử lại.");
    }
    const { data } = await response.json();
    return NextResponse.json(
      { data: { ...data, canReview: true, isStudent: true, myReview: data.review } },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return apiError(503, "REVIEWS_UNAVAILABLE", "Chưa lưu được đánh giá. Vui lòng thử lại.");
  }
}
