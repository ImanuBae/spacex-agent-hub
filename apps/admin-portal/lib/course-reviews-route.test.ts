import { afterEach, beforeEach, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ has: vi.fn(), get: vi.fn(), set: vi.fn(), delete: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("./server-session", async original => ({
  ...(await original<typeof import("./server-session")>()),
  authenticatedFetch: vi.fn(),
  gatewayFetch: vi.fn(),
}));

import { GET, POST } from "../app/api/course-reviews/route";
import { authenticatedFetch, gatewayFetch } from "./server-session";

const accountId = "838b5055-126b-4474-a824-ba7bfc96e714";
const courseId = "938b5055-126b-4474-a824-ba7bfc96e714";
const packageId = "a38b5055-126b-4474-a824-ba7bfc96e714";

const postRequest = (input: unknown, origin = "https://portal.test") =>
  new Request("https://portal.test/api/course-reviews", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(input),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CATALOG_LEARNING_SECRET", "local-test-secret-local-test-secret");
  jar.has.mockReturnValue(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("blocks cross-origin review submissions", async () => {
  expect((await POST(postRequest({ courseId, rating: 5, comment: "Tốt" }, "https://evil.test"))).status).toBe(403);
  expect(authenticatedFetch).not.toHaveBeenCalled();
});

it("requires student authentication before submitting a review", async () => {
  jar.has.mockReturnValue(false);
  expect((await POST(postRequest({ courseId, rating: 5, comment: "Tốt" }))).status).toBe(401);
});

it("blocks students who have not purchased or been granted the course", async () => {
  vi.mocked(authenticatedFetch)
    .mockResolvedValueOnce(Response.json({ data: { id: accountId, name: "An", email: "an@example.com", role: "student", active: true } }))
    .mockResolvedValueOnce(Response.json({
      data: [{
        id: "e1",
        status: "HELD",
        currentEntitlement: { state: "PENDING", classId: "c1", packageId, amount: 0, remainingSessions: 0 },
        snapshot: { amountDue: 1000, packageId, courseId },
      }],
    }));
  vi.mocked(gatewayFetch).mockResolvedValueOnce(Response.json({ data: [{ packageId, courseId, courseCode: "DEMO-PYTHON" }] }));

  const res = await POST(postRequest({ courseId, rating: 4, comment: "Chưa thanh toán" }));
  expect(res.status).toBe(403);
  expect((await res.json()).error.code).toBe("REVIEW_REQUIRES_PURCHASE");
});

it("allows purchased students to submit reviews and returns updated summary", async () => {
  vi.mocked(authenticatedFetch)
    .mockResolvedValueOnce(Response.json({ data: { id: accountId, name: "Minh Anh", email: "minh@example.com", role: "student", active: true } }))
    .mockResolvedValueOnce(Response.json({
      data: [{
        id: "e1",
        status: "CONFIRMED",
        currentEntitlement: { state: "ACTIVE", classId: "c1", packageId, amount: 2000, remainingSessions: 5 },
        snapshot: { amountDue: 2000, packageId, courseId },
      }],
    }));
  vi.mocked(gatewayFetch).mockResolvedValueOnce(Response.json({ data: [{ packageId, courseId, courseCode: "OER-CODE-CS50WEB" }] }));
  const send = vi.fn().mockResolvedValue(
    Response.json({
      data: {
        review: { id: "r1", reviewerName: "Minh Anh", rating: 5, comment: "Rất hay", updatedAt: "2026-12-23T00:00:00.000Z" },
        ratingAverage: 5,
        ratingCount: 1,
        ratingBreakdown: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 1 },
        reviews: [{ id: "r1", reviewerName: "Minh Anh", rating: 5, comment: "Rất hay", updatedAt: "2026-12-23T00:00:00.000Z" }],
      },
    }),
  );
  vi.stubGlobal("fetch", send);

  const res = await POST(postRequest({ courseId, rating: 5, comment: "Rất hay" }));
  expect(res.status).toBe(200);
  expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({
    rating: 5,
    comment: "Rất hay",
    reviewerName: "Minh Anh",
  });
});

it("returns default 5-star summary for unauthenticated visitors on GET", async () => {
  jar.has.mockReturnValue(false);
  const send = vi.fn().mockResolvedValue(
    Response.json({
      data: {
        ratingAverage: 5,
        ratingCount: 0,
        ratingBreakdown: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 },
        reviews: [],
        myReview: null,
      },
    }),
  );
  vi.stubGlobal("fetch", send);

  const res = await GET(new Request(`https://portal.test/api/course-reviews?courseId=${courseId}`));
  expect(res.status).toBe(200);
  expect((await res.json()).data).toMatchObject({
    ratingAverage: 5,
    ratingCount: 0,
    canReview: false,
    isStudent: false,
  });
});
