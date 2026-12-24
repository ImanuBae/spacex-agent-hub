import { expect, it, vi, afterEach } from "vitest";
import { profile } from "./learner.js";
import { advise, requestsStaff } from "./local-advisor.js";
import { quantities, sessionTime } from "./quantities.js";

const parse = (...messages: string[]) => profile(messages.map((text) => ({ text })));
const goal = "Lộ trình Data Analyst";
afterEach(() => vi.unstubAllGlobals());

it.each([
  ["Mỗi tối em học được nửa tiếng", 3.5],
  ["Mỗi ngày một tiếng rưỡi", 10.5],
  ["Mot tuan tam sau tieng thoi a", 6],
  ["Mỗi tuần mười hai giờ", 12],
  ["Em rảnh ba buổi một tuần, mỗi buổi hai tiếng", 6],
  ["2 tiếng/buổi, 3 buổi/tuần", 6],
  ["Đi làm tám tiếng mỗi ngày nhưng tối rảnh 45 phút mỗi ngày", 5.25],
  ["Mình chỉ học được từ 19h đến 21h", 0],
  ["Mỗi tuần 4 tiếng, à nhầm, 7 tiếng mỗi tuần", 7],
] as const)("understands time in %s", (text, hours) => {
  expect(parse(goal, text)).toMatchObject({ goal: "data analyst", hours });
});

it.each([
  ["Dưới một củ rưỡi nha", 1499999],
  ["Tối đa hai triệu rưỡi", 2500000],
  ["Ngân sách tầm tám trăm nghìn", 800000],
  ["Em có 1 triệu 200 nghìn", 1200000],
  ["Học phí tối đa 1tr5 mỗi khóa, tổng ba triệu", 3000000, 1500000],
  ["Ngân sách hai triệu, à nhầm còn 900k", 900000],
] as const)("understands money in %s", (text, budget, each = undefined) => {
  expect(parse(goal, text)).toMatchObject({ goal: "data analyst", budget, each });
});

it("keeps clauses separate when a learner lists skills and revises them", () => {
  const first = "Em đã biết cả Excel và SQL rồi, chưa biết Python";
  const p = parse(goal, first);
  expect([...p.known]).toEqual(["excel", "sql"]);
  expect([...p.missing]).toEqual(["python"]);
  expect(p.goal).toBe("data analyst");
  const changed = parse(goal, first, "Em nói nhầm, chưa biết SQL, đã biết Python rồi");
  expect([...changed.known]).toEqual(["excel", "python"]);
  expect([...changed.missing]).toEqual(["sql"]);
  expect(changed.goal).toBe(p.goal);
});
it("remembers exclusions and their explicit reversal", () => {
  const no = "Em không muốn học cả Python lẫn SQL";
  expect([...parse(goal, no).refused]).toEqual(["python", "sql"]);
  const p = parse(goal, no, "Python thì học cũng được");
  expect([...p.refused]).toEqual(["sql"]);
  expect(p.goal).toBe("data analyst");
});
it("distinguishes a correction and a refusal", () => {
  expect(parse(goal, "Mình đổi ý, muốn học web thay vì data")).toMatchObject({ goal: "web" });
  expect(parse(goal, "Em chưa từng học SQL nhưng giờ muốn học SQL")).toMatchObject({ goal: "sql" });
});
it("allows clarification without resetting a hard limit", async () => {
  const turns = [goal, "Ngân sách 2tr", "Em có 3 triệu hoặc 4 triệu"].map((text) => ({ text }));
  const network = vi.fn();
  vi.stubGlobal("fetch", network);
  expect(await advise(turns, "", "http://catalog", "", AbortSignal.timeout(3000))).toMatchObject({
    text: expect.stringContaining("ngân sách"),
    sources: [],
  });
  expect(network).not.toHaveBeenCalled();
  expect(profile(turns)).toMatchObject({ budget: 2000000, goal: "data analyst" });
  expect(profile([...turns, { text: "Chốt ba triệu nhé" }])).toMatchObject({ budget: 3000000, goal: "data analyst" });
});
it("keeps the earlier course list for short references", () => {
  expect(parse(goal, "Cái thứ hai ấy ạ")).toMatchObject({ goal: "data analyst", index: 1 });
  expect(parse(goal, "Còn lớp số 3?")).toMatchObject({ goal: "data analyst", index: 2 });
  expect(parse("So sánh Data Science và Data Analyst", "Chọn cái thứ hai")).toMatchObject({
    goal: "data analyst",
    index: -1,
  });
});
it("keeps an explicit request for staff separate from a negative clause", () => {
  expect(requestsStaff("Mình không muốn học online, cho mình gặp nhân viên nhé")).toBe(true);
  expect(requestsStaff("Đừng kết nối với tư vấn viên")).toBe(false);
  expect(requestsStaff("Mình ko muốn gặp người thật")).toBe(false);
});
it("retains the goal when thanked alongside a new time limit", () => {
  expect(parse(goal, "Cảm ơn, em chỉ rảnh hai tiếng mỗi tuần")).toMatchObject({ goal: "data analyst", hours: 2 });
});

it("counts weekly sessions in either order and asks for the missing factor", async () => {
  const frequency = "Mỗi tuần em có ba buổi";
  const duration = "Mỗi buổi bốn mươi lăm phút";
  expect(parse(goal, frequency + ", " + duration)).toMatchObject({ goal: "data analyst", hours: 2.25 });
  expect(parse(goal, frequency, duration)).toMatchObject({ goal: "data analyst", hours: 2.25 });
  expect(parse(goal, duration, frequency)).toMatchObject({ goal: "data analyst", hours: 2.25 });
  expect(parse(goal, "Em có hai tiếng mỗi buổi")).toMatchObject({ hours: 0, action: "askFrequency" });
  expect(await advise([{ text: frequency }], "", "", "", AbortSignal.timeout(2000))).toMatchObject({
    text: expect.stringContaining("Mỗi buổi"),
  });
  expect(parse(goal, "Ngân sách bảy trăm năm mươi nghìn")).toMatchObject({ budget: 750000 });
});

it("combines a student's background, missing skills, hours and budget in prose", () => {
  const p = parse(
    "Em là sinh viên năm hai, chưa biết lập trình, muốn làm AI Engineer, mỗi ngày có thể học hai tiếng và ngân sách khoảng ba triệu.",
  );
  expect(p).toMatchObject({ goal: "ai engineer", background: "sinh vien nam 2", hours: 14, budget: 3000000 });
  expect([...p.missing]).toEqual(["lap trinh"]);
});
it("distinguishes named limits while keeping the track", () => {
  expect(parse(goal, "Tối đa 3 triệu cho cả lộ trình, 1 triệu cho mỗi khóa")).toMatchObject({
    goal: "data analyst",
    budget: 3000000,
    each: 1000000,
  });
  expect(parse(goal, "Ban đầu từng có 2 triệu nhưng giờ chỉ còn 800k")).toMatchObject({
    goal: "data analyst",
    budget: 800000,
  });
});
it("does not treat a skill list or weekday list as a new learning goal", () => {
  const p = parse(goal, "Tớ biết Python, SQL và Excel rồi", "Em rảnh tối thứ hai, thứ tư và thứ sáu");
  expect([...p.known]).toEqual(["python", "sql", "excel"]);
  expect(p).toMatchObject({ goal: "data analyst", availability: "tối thứ hai, thứ tư, thứ sáu" });
  expect([...parse(goal, "Không muốn học SQL nữa").refused]).toEqual(["sql"]);
  expect(parse(goal, "Mình biết Python rồi, giờ muốn học sâu hơn")).toMatchObject({
    goal: "data analyst",
    level: "Nâng cao",
  });
});

it.each([
  ["Ngân sách 1 triệu 5", 1500000],
  ["Ngân sách hai triệu ba trăm", 2300000],
  ["Em chỉ có một củ hai", 1200000],
  ["Dưới một củ hai nha", 1199999],
  ["Tối đa hai triệu ba trăm năm mươi", 2350000],
  ["ngan sach 1 trieu 5", 1500000],
  ["ngan sach hai trieu ba tram", 2300000],
  ["ngan sach mot cu hai", 1200000],
] as const)("understands Vietnamese budget shorthand in %s without changing the goal", (text, budget) => {
  expect(parse(goal, text)).toMatchObject({ goal: "data analyst", budget });
});

it("does not merge adjacent time, course counts, or folded words into larger budgets", () => {
  expect(parse(goal, "Học phí 1 triệu 5 mỗi khóa")).toMatchObject({
    goal: "data analyst",
    budget: undefined,
    each: 1500000,
  });
  expect(parse(goal, "Ngân sách hai triệu 5 giờ/tuần")).toMatchObject({
    goal: "data analyst",
    budget: 2000000,
    hours: 5,
  });
  expect(parse(goal, "ngan sach hai trieu 5 gio/tuan")).toMatchObject({
    goal: "data analyst",
    budget: 2000000,
    hours: 5,
  });
  expect(parse(goal, "Ngân sách hai triệu 2 khóa").budget).toBe(2000000);
  expect(parse(goal, "Ngân sách hai triệu hai khóa").budget).toBe(2000000);
  expect(quantities("hai trieu 5 gio/tuan")).toBe("2 trieu 5 gio/tuan");
  expect(quantities("hai trieu 2 khoa")).toBe("2 trieu 2 khoa");
  expect(quantities("hai trieu hai khoa")).toBe("2 trieu hai khoa");
  expect(quantities("hai trieu 3 lop")).toBe("2 trieu 3 lop");
  expect(quantities("hai trieu nam nay")).toBe("2 trieu nam nay");
  expect(quantities("hai trieu sau nay")).toBe("2 trieu sau nay");
});

it.each([
  ["3 buổi/tuần, mỗi buổi 90 phút", 4.5],
  ["mỗi tuần 2 buổi, 1h30/buổi", 3],
  ["3 buoi/tuan, moi buoi 90 phut", 4.5],
  ["moi tuan 2 buoi, 1h30/buoi", 3],
  ["3 buổi / tuần, mỗi buổi khoảng 90p", 4.5],
] as const)("parses explicit weekly session schedule in %s without changing the goal", (text, hours) => {
  expect(parse(goal, text)).toMatchObject({ goal: "data analyst", hours });
});

it("combines budget shorthand with explicit schedules and ignores course durations as study time", () => {
  expect(parse(goal, "Ngân sách 1 triệu 5, mỗi tuần 2 buổi, 1h30/buổi")).toMatchObject({
    goal: "data analyst",
    budget: 1500000,
    hours: 3,
  });
  expect(parse(goal, "Khóa này kéo dài 8 tuần")).toMatchObject({
    goal: "data analyst",
    hours: 0,
    weeks: 8,
  });
  expect(parse(goal, "Khóa này có 12 buổi")).toMatchObject({
    goal: "data analyst",
    hours: 0,
    action: "",
  });
  expect(sessionTime("khoa hoc 8 tuan, 12 buoi")).toMatchObject({
    count: null,
    hours: null,
  });
});
