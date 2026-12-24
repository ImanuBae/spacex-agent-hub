import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { InterestView, isOpenCourse, type PublicClass, type PublicOffer } from "@spacex/contracts";
import { apiError, authenticatedFetch, checkOrigin, gatewayFetch } from "../../../lib/server-session";
let windowStart = 0, requests = 0;

async function catalog(path: string, body?: object) {
  const secret = process.env.CATALOG_LEARNING_SECRET;
  if (!secret) throw new Error("Interest unavailable");
  return fetch((process.env.CATALOG_URL ?? "http://127.0.0.1:4001") + path, {
    method: body ? "POST" : "GET", body: body && JSON.stringify(body), cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(5000), headers: { "content-type": "application/json", "x-catalog-learning-secret": secret },
  });
}
async function account() {
  const jar = await cookies();
  if (!jar.has("hub_access") && !jar.has("hub_refresh")) return null;
  const response = await authenticatedFetch("/api/v1/auth/me");
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Identity unavailable");
  return (await response.json()).data as { id: string; role: string; active: boolean };
}
export async function GET() {
  try {
    const user = await account();
    if (!user || user.role !== "student" || !user.active) return apiError(401, "UNAUTHORIZED", "Đăng nhập học viên để lưu yêu thích.");
    const response = await catalog("/internal/interest/favorites/" + user.id);
    return new NextResponse(await response.text(), { status: response.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch { return apiError(503, "INTEREST_UNAVAILABLE", "Chưa tải được yêu thích."); }
}
export async function POST(request: Request) {
  if (!checkOrigin(request)) return apiError(403, "FORBIDDEN", "Invalid origin");
  // Single Portal instance; anonymous aggregation has no persistent visitor identifier.
  if (Date.now() - windowStart >= 60000) { windowStart = Date.now(); requests = 0; }
  if (++requests > 600) return apiError(429, "RATE_LIMITED", "Vui lòng thử lại sau một phút.");
  try {
    const input = await request.json();
    if (!input || typeof input !== "object") return apiError(400, "INVALID_INPUT", "Dữ liệu không hợp lệ.");
    const user = await account();
    const dataset = process.env.INSIGHTS_DATASET === "synthetic" ? "synthetic" : "live";
    if (input.kind === "favorite") {
      if (!user || user.role !== "student" || !user.active) return apiError(401, "UNAUTHORIZED", "Đăng nhập học viên để lưu yêu thích.");
      if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(input.courseId) || typeof input.active !== "boolean") return apiError(400, "INVALID_INPUT", "Dữ liệu không hợp lệ.");
      const response = await catalog("/internal/interest/favorite", { accountId: user.id, courseId: input.courseId, active: input.active, dataset });
      return new NextResponse(await response.text(), { status: response.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    }
    const parsed = InterestView.safeParse(input);
    if (!parsed.success) return apiError(400, "INVALID_INPUT", "Lượt xem không hợp lệ.");
    if (user && (user.role !== "student" || !user.active) || /bot|crawler|spider|headless/i.test(request.headers.get("user-agent") ?? "") ||
      process.env.INSIGHTS_EXCLUDE === "true") return new NextResponse(null, { status: 204 });
    const offerResponse = await gatewayFetch("/api/v1/public-offers/" + parsed.data.packageId);
    if (!offerResponse.ok) return new NextResponse(null, { status: 204 });
    const offer: PublicOffer = (await offerResponse.json()).data;
    let availability = isOpenCourse(offer.courseCode) ? "open" : !offer.sellable ? "closed" : "unknown";
    if (offer.sellable && !isOpenCourse(offer.courseCode)) {
      const classes = await gatewayFetch("/api/v1/public-checkouts/classes/" + offer.packageId).catch(() => null);
      if (classes?.ok) {
        const rows: PublicClass[] = (await classes.json()).data;
        availability = rows.some(c => c.availableSeats > 0) ? "available" : rows.length ? "full" : "no_class";
      }
    }
    const response = await catalog("/internal/interest/view", { view: parsed.data,
      accountId: parsed.data.visitor ? user?.id ?? null : null, availability, dataset });
    return new NextResponse(null, { status: response.ok ? 204 : 503 });
  } catch { return apiError(503, "INTEREST_UNAVAILABLE", "Chưa ghi nhận được quan tâm."); }
}
