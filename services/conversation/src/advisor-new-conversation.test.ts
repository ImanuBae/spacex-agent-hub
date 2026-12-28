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
  expect(cyber).toMatchObject({ sources: [], text: expect.stringMatching(/chưa tìm thấy khóa.*an ninh mạng.*thực hành/i) });
  expect(profile(originals.slice(0, 2).map(text => ({ text })))).toMatchObject({
    goal: "an ninh mang", background: "an ninh mang", known: new Set(),
  });
  const rust = await run(originals);
  expect(rust).toMatchObject({ sources: [], text: expect.stringMatching(/chưa tìm thấy khóa.*rust.*cấp tốc.*để làm gì/i) });
  expect(JSON.stringify(rust)).not.toMatch(/an ninh mạng|bảo đảm hoàn thành|http/);
  expect(queries).toEqual(["an ninh mang", "rust"]);
});

it.each([
  ["Em đang học an toàn thông tin thì có khóa nào phù hợp?", "an toan thong tin"],
  ["Mình muốn học Rust cấp tốc thì sao?", "rust"],
  ["Tôi cần học Python cấp tốc trong 2 tuần", "python"],
  ["Muốn học Go thì bạn recommend thế nào?", "go"],
  ["Có khóa Rust cấp tốc nào không?", "rust"],
  ["Có khóa nào dạy Rust cấp tốc không?", "rust"],
  ["Bên bạn có dạy Kotlin không?", "kotlin"],
  ["Mình muốn học vẽ màu nước", "ve mau nuoc"],
  ["Tôi muốn học an ninh mạng online dưới 1 triệu thì sao?", "an ninh mang"],
  ["Em cần học Power BI trong hai tuần để làm báo cáo", "power bi"],
  ["Bạn có khóa Kotlin không?", "kotlin"],
  ["Tư vấn giúp mình khóa Go cấp tốc được không?", "go"],
  ["Học Node.js cấp tốc", "node.js"],
  ["Rust cấp tốc", "rust"],
  ["Mình muốn học tư duy phản biện", "tu duy phan bien"],
  ["Em cần học mạng máy tính trong 3 tuần", "mang may tinh"],
  ["Mình muốn học cơ sở dữ liệu", "co so du lieu"],
  ["Tôi muốn học học máy", "hoc may"],
])("normalizes explicit study topic without inferring mastery: %s", (text, goal) => {
  expect(explicitStudyTopic(text)).toBe(goal);
  expect(profile([{ text }]).goal).toBe(goal);
});

it.each([
  "Không muốn học Rust cấp tốc", "Tôi không muốn học Rust cấp tốc",
  "Nếu tôi muốn học Rust cấp tốc thì sao", "Tôi chưa học Rust, có phù hợp không",
  "Tôi muốn học Rust hay Go cấp tốc", "Tôi muốn học Rust và Python cấp tốc",
  "Tôi muốn học React, SQL",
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
  expect(JSON.stringify(result)).not.toMatch(/chưa tìm thấy khóa/i);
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
  expect(JSON.stringify(result)).not.toMatch(/giau recommend|chưa tìm thấy khóa/i);
});

it.each(["Go", "Kotlin", "C#"])("understands another intensive learning goal without inventing a course: %s", async language => {
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    expect(JSON.parse(String(init.body)).query).toBe(language.toLowerCase());
    return Response.json({ data: [] });
  }));
  const result = await run(["Tôi muốn học " + language + " cấp tốc thì sao"]);
  expect(result).toMatchObject({ sources: [], text: expect.stringMatching(/chưa tìm thấy khóa.*cấp tốc.*thực hành/i) });
  expect(JSON.stringify(result)).toContain(language);
  expect(JSON.stringify(result)).not.toContain("Mình chưa hiểu");
});

function catalog() {
  const requests: { query: string; mode?: string; budget?: { ceiling: number; exclusive: boolean } }[] = [];
  let offers: unknown[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)));
    return Response.json({ data: offers });
  }));
  return { requests, publish(name: string, aliases: string[] = []) {
    offers = [{
      courseId: crypto.randomUUID(), packageId: crypto.randomUUID(), courseName: name,
      packageName: "Nhập môn", priceVnd: 500000, sessionCount: 5, sellable: true,
      reason: "Thực hành theo bài mẫu.", learning: { aliases },
    }];
  } };
}

it("uses the next Catalog result for a previously unseen subject and a new alias", async () => {
  const { requests, publish } = catalog();
  const ask = ["Em muốn học vẽ màu nước online dưới 1 triệu"];
  expect(await run(ask)).toMatchObject({ sources: [], text: expect.stringContaining("vẽ màu nước") });
  publish("Hội họa cuối tuần", ["Vẽ màu nước"]);
  expect(await run(ask)).toMatchObject({
    text: expect.stringContaining("Hội họa cuối tuần"),
    sources: [expect.objectContaining({ api: "catalog.packages" })],
  });
  expect(requests).toHaveLength(2);
  for (const req of requests) expect(req).toMatchObject({
    query: "ve mau nuoc", mode: "online", branchId: branch, budget: { ceiling: 1000000, exclusive: true },
  });
});

it.each([
  ["kế toán", "Thiết kế và phân tích thuật toán"],
  ["C#", "Lập trình C"],
  ["C++", "Lập trình C"],
  ["Java", "JavaScript căn bản"],
  ["lập trình Rust", "Lập trình Python"],
])("does not sell a partial match for %s", async (goal, unrelated) => {
  const { publish } = catalog();
  publish(unrelated);
  const answer = await run(["Mình muốn học " + goal]);
  expect(answer).toMatchObject({ sources: [], text: expect.stringContaining(goal) });
  expect(JSON.stringify(answer)).not.toContain(unrelated);
});

it("keeps the topic, purpose and available time across replies and resets purpose on a new topic", async () => {
  const { requests } = catalog();
  const turns = [...originals, "Mình đã biết Python, cần dùng Rust viết CLI trong 2 tuần"];
  const reply = await run(turns);
  expect(reply).toMatchObject({ sources: [], text: expect.stringMatching(/2 tuần.*viết CLI.*Mỗi tuần/) });
  expect(JSON.stringify(reply)).not.toMatch(/bao lâu|nền tảng gì|chưa hiểu|để làm gì/);
  expect(await run([...turns, "Mỗi tuần 4 tiếng"])).toMatchObject({
    text: expect.stringMatching(/8 giờ.*viết CLI.*2 giờ đầu.*4 giờ tiếp theo.*2 giờ cuối[^?]*$/), sources: [],
  });
  const next = await run([...turns, "Mình muốn học làm gốm"]);
  expect(JSON.stringify(next)).not.toMatch(/CLI|rust|2 tuần/i);
  expect(requests.map(r => r.query)).toEqual(["rust", "rust", "lam gom"]);
});

it("keeps the answer to a duration or experience question without repeating that question", async () => {
  const { requests } = catalog();
  const result = await run(["Có khóa Rust cấp tốc nào không?", "Mình biết Python rồi, mình có 2 tuần"]);
  expect(result).toMatchObject({ text: expect.stringMatching(/Rust.*2 tuần.*đã biết/) });
  expect(JSON.stringify(result)).not.toMatch(/bao lâu|thời hạn|nền tảng gì/);
  expect(requests.map(r => r.query)).toEqual(["rust"]);
});

it("looks up the learner's occupation and tool, never the income question", async () => {
  const { requests, publish } = catalog();
  const turns = [originals[0], "Mình đang làm kế toán, muốn nhận dự án ngoài giờ"];
  publish("Thiết kế thuật toán");
  expect(await run(turns)).toMatchObject({ sources: [], text: expect.stringMatching(/kế toán.*công cụ/) });
  publish("Excel cho công việc");
  for (const messages of [[...turns, "Mình dùng Excel"], ["Tôi muốn tăng thu nhập bằng Excel, tôi đang làm kế toán"]]) {
    expect(await run(messages)).toMatchObject({ text: expect.stringMatching(/kế toán.*Excel cho công việc/s) });
  }
  expect(requests.map(r => r.query)).toEqual(["ke toan", "excel", "excel"]);
});

it("distinguishes service failure from a confirmed empty Catalog", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
  expect(await run(["Có khóa Rust cấp tốc nào không?"])).toMatchObject({
    text: expect.stringContaining("chưa kết nối"), sources: [],
  });
});

it("accepts short answers without searching for a loose combination of occupation keywords", async () => {
  const { publish, requests } = catalog();
  const turns = [originals[0], "Kế toán"];
  publish("Thiết kế và phân tích thuật toán");
  expect(await run(turns)).toMatchObject({ sources: [], text: expect.stringContaining("công cụ") });
  publish("Excel thực hành");
  expect(await run([...turns, "Excel"])).toMatchObject({ text: expect.stringMatching(/Kế toán.*Excel thực hành/s) });
  expect(requests.map(r => r.query)).toEqual(["ke toan", "excel"]);
});

it("keeps the original day deadline and stops asking about experience after a beginner answers", async () => {
  catalog();
  const turns = ["Em muốn học Kotlin gấp trong 10 ngày để làm app", "Mình mới bắt đầu"];
  const answer = await run(turns);
  expect(answer).toMatchObject({ text: expect.stringMatching(/Kotlin.*10 ngày.*làm app.*Mỗi tuần/) });
  expect(JSON.stringify(answer)).not.toMatch(/nền tảng gì|bao lâu/);
});

it("distinguishes a language subject from a language filter and honors requested course level", async () => {
  const { publish, requests } = catalog();
  const prior = ["Em muốn học tiếng Anh"];
  publish("Excel căn bản");
  expect(await run([...prior, "Em muốn học Excel"])).toMatchObject({ text: expect.stringContaining("Excel căn bản") });
  expect(await run(["Em muốn học Excel nâng cao"])).toMatchObject({ sources: [], text: expect.stringContaining("nâng cao") });
  expect(requests.map(r => r.query)).toEqual(["excel", "excel"]);
});

it("does not convert a label containing a dimension into a budget", async () => {
  const { requests } = catalog();
  await run(["Mình muốn học 3D animation gấp"]);
  expect(requests[0].query).toBe("3d animation");
  expect(requests[0].budget).toBeUndefined();
});
