import { afterEach, expect, it, vi } from "vitest";
import { createLocalAdvisor } from "./local-advisor.js";
import { profile } from "./learner.js";

const branch = "caa60000-0000-4000-8000-000000000001";
const otherBranch = "caa60000-0000-4000-8000-000000000002";
const origin = "http://fixture.invalid";
const python = {
  courseId: "caa60000-0000-4000-8000-000000000010", courseCode: "DEMO-PYTHON", courseName: "Python fixture",
  packageId: "caa60000-0000-4000-8000-000000000020", packageName: "Python package", priceVnd: 1800000,
  sessionCount: 12, sellable: true, reason: "Python fixture skill",
};
const excel = { ...python, courseId: "caa60000-0000-4000-8000-000000000011", courseCode: "DEMO-EXCEL", courseName: "Excel fixture", packageId: "caa60000-0000-4000-8000-000000000021", priceVnd: 950000 };
const sql = { ...python, courseId: "caa60000-0000-4000-8000-000000000012", courseCode: "DEMO-SQL", courseName: "SQL fixture", packageId: "caa60000-0000-4000-8000-000000000022", priceVnd: 800000 };
const guide = { name: "Data Analyst", work: "read data", fit: "read reports", challenge: "check raw totals", project: "make a report", review: "compare results", beyond: "read more reports" };
const report = { ...python, courseId: "caa60000-0000-4000-8000-000000000040", courseCode: "FIX-REPORT", courseName: "Report fixture", packageId: "caa60000-0000-4000-8000-000000000140", priceVnd: 700000, learning: { aliases: ["bao cao"], tracks: [{ name: "Data Analyst", order: 1 }] }, guides: [guide] };
const run = (texts: string[], model = "") => createLocalAdvisor(model, origin, origin, origin)(texts.map(text => ({ text })), branch, new AbortController().signal);
const request = (init?: RequestInit) => JSON.parse(String(init?.body));
const noDirection = (reply: Awaited<ReturnType<typeof run>>) => {
  expect(reply).toMatchObject({ sources: [] });
  expect(JSON.stringify(reply)).not.toMatch(/Data Analyst|Data Science/);
};
afterEach(() => vi.unstubAllGlobals());

it.each([
  "toi khong thich bao cao", "toi khong\tthich bao cao", "toi khong\nthich bao cao", "toi khong-thich bao cao",
  "toi thich bao cao, du doan", "toi thich bao cao va du doan", "toi co le thich bao cao", "neu toi thich bao cao",
  ...[0, 1, 0xd800, 0xe000, 0xfdd0].map(n => `toi khong${String.fromCharCode(n)}thich bao cao`),
])("keeps unsafe implicit preferences out of Catalog and model requests: %j", async text => {
  const fetch = vi.fn(() => { throw Error("unexpected request"); });
  vi.stubGlobal("fetch", fetch);
  noDirection(await run([text], "fixture-model"));
  expect(fetch).not.toHaveBeenCalled();
});

it.each(["toi khong muon huong nay", "khong muon bao cao", "toi khong\tmuon bao cao", "toi khong\nmuon bao cao", "toi khong-muon hoc bao cao"])(
  "does not use a revoked implicit preference on the same or next turn: %j", async revoke => {
    const fetch = vi.fn(() => { throw Error("unexpected request"); });
    vi.stubGlobal("fetch", fetch);
    noDirection(await run(["toi thich bao cao", revoke], "fixture-model"));
    noDirection(await run(["toi thich bao cao", revoke, "minh chi co 4 gio moi tuan"], "fixture-model"));
    expect(fetch).not.toHaveBeenCalled();
  },
);

it("retains clear preference through hours, renewed preference after revocation and explicit correction", async () => {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    expect(url).toBe(`${origin}/internal/catalog/offer-search`);
    const body = request(init);
    expect(body.branchId).toBe(branch);
    if (body.query === "bao cao" && body.interest === true) return Response.json({ data: [report] });
    if (body.query === "excel" && body.interest === undefined) return Response.json({ data: [excel] });
    throw Error("unexpected Catalog request");
  });
  vi.stubGlobal("fetch", fetch);
  for (const turns of [["Tôi thích báo cáo!"], ["toi thich bao cao", "minh chi co 4 gio moi tuan"], ["toi thich bao cao", "toi khong muon huong nay", "toi thich bao cao"]]) {
    expect(await run(turns)).toMatchObject({ text: expect.stringContaining("Data Analyst") });
  }
  const corrected = await run(["toi thich bao cao", "toi khong muon huong nay", "Không, mình muốn học Excel cơ"]);
  expect(corrected).toMatchObject({ sources: [expect.objectContaining({ offers: [expect.objectContaining({ packageId: excel.packageId, price: excel.priceVnd })] })] });
  expect(JSON.stringify(corrected)).not.toMatch(/Data Analyst|Data Science/);
  expect(fetch).toHaveBeenCalledTimes(4);
});

it.each([503, 200])("requests the exact course and scoped class schedule, status %i", async status => {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === `${origin}/internal/catalog/offer-search`) {
      expect(request(init)).toMatchObject({ query: "python", branchId: branch, candidates: 48 });
      return Response.json({ data: [python] });
    }
    expect(url).toBe(`${origin}/public/classes/${python.packageId}`);
    return status === 503 ? Response.json({}, { status }) : Response.json({ data: [
      { branchId: branch, name: "Fixture class", startsAt: "2027-01-01T08:00:00Z", availableSeats: 3 },
      { branchId: otherBranch, name: "Other branch fixture", startsAt: "2027-01-01T08:00:00Z", availableSeats: 9 },
    ] });
  });
  vi.stubGlobal("fetch", fetch);
  const question = "gói học python và lịch lớp";
  expect(profile([{ text: question }])).toMatchObject({ goal: "python", intent: "schedule" });
  const reply = await run([question]);
  expect(reply).toMatchObject({ sources: expect.arrayContaining([expect.objectContaining({ api: "catalog.packages", offers: [expect.objectContaining({ packageId: python.packageId, price: python.priceVnd })] })]) });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(reply)).not.toContain("Other branch fixture");
  if (status === 503) {
    expect(JSON.stringify(reply)).toContain("chưa tra được lịch lớp");
    expect(JSON.stringify(reply)).not.toContain("classes.list");
  } else {
    expect(JSON.stringify(reply)).toContain("Fixture class");
    expect(JSON.stringify(reply)).toContain("classes.list");
  }
});

it("does not remove a real skill conjunction or invent a course for a bare schedule question", async () => {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    expect(url).toBe(`${origin}/internal/catalog/offer-search`);
    const body = request(init);
    const data = body.query === "python" ? [python] : body.query === "sql" ? [sql] : [];
    return Response.json({ data });
  });
  vi.stubGlobal("fetch", fetch);
  const reply = await run(["toi muon hoc Python va SQL"]);
  expect(JSON.stringify(reply)).toContain(python.packageId);
  expect(JSON.stringify(reply)).toContain(sql.packageId);
  expect(fetch.mock.calls.map(call => request(call[1]).query).sort()).toEqual(["python", "sql"]);
  noDirection(await run(["lich lop?"]));
  expect(fetch).toHaveBeenCalledTimes(2);
});
