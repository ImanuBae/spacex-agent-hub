import { afterEach, expect, it, vi } from "vitest";
import { createLocalAdvisor } from "./local-advisor.js";
import { explicitStudyTopic, profile } from "./learner.js";

const branch = "caa60000-0000-4000-8000-000000000001";
const origin = "http://catalog.fixture.invalid";
const run = (texts: string[]) => createLocalAdvisor("", origin, origin, origin)(
  texts.map(text => ({ text })), branch, new AbortController().signal);
const originals = [
  "tôi muốn làm giàu thì bạn recommend thế nào",
  "tôi học an ninh mạng thì có cái nào phù hợp cho tôi không?",
  "tôi muốn học rust cấp tốc thì sao",
];
afterEach(() => vi.unstubAllGlobals());

it("handles the actual three-turn topic changes without inventing courses", async () => {
  const queries: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe(origin + "/internal/catalog/offer-search");
    const input = JSON.parse(String(init.body));
    expect(input.branchId).toBe(branch);
    queries.push(input.query);
    return Response.json({ data: [] });
  }));
  const first = await run(originals.slice(0, 1));
  expect(first).toMatchObject({ sources: [], text: expect.stringMatching(/không có khóa học nào bảo đảm làm giàu.*đang học hoặc làm/) });
  const cyber = await run(originals.slice(0, 2));
  expect(cyber).toMatchObject({ sources: [], text: expect.stringMatching(/an ninh mạng.*Chưa tìm thấy khóa.*môi trường được phép/) });
  expect(profile(originals.slice(0, 2).map(text => ({ text })))).toMatchObject({
    goal: "an ninh mang", background: "an ninh mang", known: new Set(),
  });
  const rust = await run(originals);
  expect(rust).toMatchObject({ sources: [], text: expect.stringMatching(/Rust cấp tốc.*Chưa tìm thấy khóa Rust.*chưa thể xác nhận thời gian/) });
  expect(queries).toEqual(["an ninh mang", "rust"]);
});

it.each([
  ["Em đang học an toàn thông tin thì có khóa nào phù hợp?", "an toan thong tin"],
  ["Mình muốn học Rust cấp tốc thì sao?", "rust"],
  ["Tôi cần học Python cấp tốc trong 2 tuần", "python"],
  ["Muốn học Go thì bạn recommend thế nào?", "go"],
])("normalizes explicit study topic without inferring mastery: %s", (text, goal) => {
  expect(explicitStudyTopic(text)).toBe(goal);
  expect(profile([{ text }]).goal).toBe(goal);
});

it.each([
  "Không muốn học Rust cấp tốc", "Tôi không muốn học Rust cấp tốc",
  "Nếu tôi muốn học Rust cấp tốc thì sao", "Tôi chưa học Rust, có phù hợp không",
  "Tôi muốn học Rust hay Go cấp tốc", "Tôi muốn học Rust và Python cấp tốc",
  "Tôi muốn học Rust cấp tốc nhưng không muốn Rust nữa",
  "Tôi muốn học Rust cấp tốc, không học Rust nữa",
  'Tôi nói "muốn học Rust cấp tốc" thay người khác',
])("does not reinterpret negated, conditional, quoted or compound topics: %s", text => {
  expect(explicitStudyTopic(text)).toBeUndefined();
});

it("renders a real matching catalog Rust offer instead of the no-course advice", async () => {
  const offer = {
    courseId: "caa60000-0000-4000-8000-000000000010", courseCode: "FIX-RUST", courseName: "Lập trình Rust",
    packageId: "caa60000-0000-4000-8000-000000000020", packageName: "Rust cơ bản", priceVnd: 900000,
    sessionCount: 8, sellable: true, reason: "Thực hành Rust.",
  };
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: [offer] })));
  const result = await run(["Mình muốn học Rust cấp tốc thì sao"]);
  expect(result).toMatchObject({ text: expect.stringContaining("Rust cơ bản") });
  expect(JSON.stringify(result)).not.toContain("Chưa tìm thấy khóa Rust");
  expect(result).toMatchObject({ sources: [expect.objectContaining({ api: "catalog.packages" })] });
});

it("keeps budget and branch filters when normalizing an intensive-learning query", async () => {
  const fetch = vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ query: "rust", branchId: branch, budget: { ceiling: 1000000, exclusive: true } });
    return Response.json({ data: [] });
  });
  vi.stubGlobal("fetch", fetch);
  await run(["Tôi muốn học Rust cấp tốc dưới 1 triệu"]);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("keeps handoff precedence and does not turn negated income into an earnings pitch", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: [] })));
  await expect(run(["Tôi muốn làm giàu, cho tôi gặp nhân viên"])).resolves.toEqual({ errorCode: "HANDOFF" });
  const denied = await run(["Tôi không muốn làm giàu, tôi muốn học SQL"]);
  expect(JSON.stringify(denied)).not.toContain("Bạn đang học hoặc làm lĩnh vực gì");
});


it("finds a published cybersecurity course after the earlier income topic", async () => {
  const offer = {
    courseId: "caa60000-0000-4000-8000-000000000011", courseCode: "OER-CODE-CS50CYBER", courseName: "Nhập môn an ninh mạng",
    packageId: "caa60000-0000-4000-8000-000000000021", packageName: "An ninh mạng cơ bản", priceVnd: 850000,
    sessionCount: 10, sellable: true, reason: "Kiến thức an ninh mạng cơ bản.",
  };
  const queries: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe(origin + "/internal/catalog/offer-search");
    queries.push(JSON.parse(String(init.body)).query);
    return Response.json({ data: [offer] });
  }));
  const result = await run(originals.slice(0, 2));
  expect(queries).toEqual(["an ninh mang"]);
  expect(result).toMatchObject({
    text: expect.stringContaining("An ninh mạng cơ bản"),
    sources: [expect.objectContaining({ offers: [expect.objectContaining({ packageId: offer.packageId })] })],
  });
  expect(JSON.stringify(result)).not.toMatch(/giau recommend|Chưa tìm thấy khóa/);
});

it.each(["Go", "Kotlin", "C#"])("understands another intensive learning goal without inventing a course: %s", async language => {
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    expect(JSON.parse(String(init.body)).query).toBe(language.toLowerCase());
    return Response.json({ data: [] });
  }));
  const result = await run(["Tôi muốn học " + language + " cấp tốc thì sao"]);
  expect(result).toMatchObject({ sources: [], text: expect.stringMatching(/Mình hiểu.*chưa tìm thấy khóa.*thời hạn/) });
  expect(JSON.stringify(result)).not.toContain("Mình chưa hiểu");
});
