import { afterEach, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { catalogCourseReply, createLocalAdvisor } from "./local-advisor.js";

const offer = {
  courseId: "python", courseName: "Lập trình Python", goal: "Học Python cơ bản",
  description: "Biến, vòng lặp và hàm", packageId: "9fe132f8-6efa-4879-9f62-ec44ddf9d385",
  packageName: "Gói cơ bản", branchIds: [], sellable: true, priceVnd: 1800000, sessionCount: 12,
};
const reply = createLocalAdvisor("qwen3:1.7b", "http://catalog.local", "http://classes.local");
const signal = new AbortController().signal;
afterEach(() => vi.unstubAllGlobals());

it("renders the selected course, fee and available classes from public data", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ data: [offer] }))
    .mockResolvedValueOnce(Response.json({ message: { content: '{"course":0}' } }))
    .mockResolvedValueOnce(Response.json({ data: [
      { branchId: "branch", name: "PY01", startsAt: "2027-01-01T08:00:00Z", availableSeats: 3 },
      { branchId: "other", name: "PY02", startsAt: "2027-01-01T08:00:00Z", availableSeats: 1 },
    ] }));
  vi.stubGlobal("fetch", fetch);
  const result = await reply(["gói học python và lịch lớp"], "branch", signal);
  expect(result).toMatchObject({
    text: expect.stringMatching(/Gói cơ bản: 12 buổi, 1\.800\.000 ₫.[\s\S]*PY01:.*còn 3 chỗ/),
    sources: [{ api: "catalog.packages", offers: [{ packageId: offer.packageId, name: offer.packageName }] }, { api: "classes.list" }].map(source => expect.objectContaining(source)),
  });
  expect(JSON.stringify(result)).not.toContain("PY02");
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    "http://catalog.local/api/v1/public-offers", "http://127.0.0.1:11434/api/chat", `http://classes.local/public/classes/${offer.packageId}`,
  ]);
});

it("requests a handoff when Ollama returns an invalid course selection", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ data: [offer] }))
    .mockResolvedValueOnce(Response.json({ message: { content: '{"course":42}' } })));
  await expect(reply(["gói học python"], "branch", signal)).resolves.toEqual({ errorCode: "MODEL_ERROR" });
});

it("sends the exact budget boundary and chat branch to Catalog before rendering the returned courses", async () => {
  const branch = randomUUID();
  const sql = { ...offer, courseId: randomUUID(), courseName: "Cơ sở dữ liệu với SQL", priceVnd: 900_000, reason: "Thiết kế bảng và truy vấn." };
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ data: [sql] }));
  vi.stubGlobal("fetch", fetch);
  const catalog = (question: string) => catalogCourseReply(question, branch, "http://catalog.local", "https://portal.example.test", signal);

  expect(await catalog("Mình muốn học mảng data, có khóa nào dưới 1 triệu đồng không?")).toMatchObject({
    text: expect.stringMatching(/900\.000 ₫.*\nThiết kế bảng và truy vấn/),
    sources: [expect.objectContaining({ offers: [{ packageId: sql.packageId, name: sql.packageName }] })],
  });
  await catalog("Có khóa Toán nào tối đa 1.000.000 đồng?");
  expect(fetch.mock.calls.map(([url, init]) => [url, JSON.parse(init.body as string)])).toEqual([
    ["http://catalog.local/internal/catalog/offer-search", { branchId: branch, budget: { ceiling: 1_000_000, exclusive: true }, query: "Mình muốn học mảng data, có khóa nào   không?" }],
    ["http://catalog.local/internal/catalog/offer-search", { branchId: branch, budget: { ceiling: 1_000_000, exclusive: false }, query: expect.stringContaining("Toán") }],
  ]);
  expect(await catalog("Cho mình gặp tư vấn viên")).toEqual({ errorCode: "HANDOFF" });
  expect(fetch.mock.calls).toHaveLength(2);
});

it("links an offer with closed registration and leaves a no-match turn for clarification", async () => {
  const algebra = { ...offer, courseId: randomUUID(), courseName: "Đại số tuyến tính", sellable: false, reason: "Làm việc với ma trận." };
  const branch = randomUUID();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ data: [algebra] })).mockResolvedValueOnce(Response.json({ data: [] })));
  const catalog = (question: string) => catalogCourseReply(question, branch, "http://catalog.local", "https://portal.example.test", signal);

  const result = await catalog("bên bạn có khóa học nào liên quan đến toán ko");
  expect(result).toMatchObject({
    text: expect.stringContaining(`Đại số tuyến tính\nHiện chưa mở đăng ký trên website.\nLàm việc với ma trận.\nhttps://portal.example.test/khoa-hoc/${algebra.packageId}`),
  });
  await expect(catalog("Có lớp học lái tàu biển không?")).resolves.toBeUndefined();
});
