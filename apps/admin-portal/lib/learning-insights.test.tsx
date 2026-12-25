import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StudyInsights, StudyView } from "@spacex/contracts";
import { LearningInsightsView } from "../app/student/LearningInsights";
import LearningModelGovernance from "../app/dashboard/study-progress/LearningModelGovernance";

const courseId = "cafe0000-0000-4000-8000-000000000001";
const data = (): StudyView => ({
  today: "2026-12-25", version: 2, paused: false, support: false, days: [],
  courses: [{ id: courseId, code: "PYTHON", name: "Python tổng hợp", lessons: [
    { id: "loops", title: "Vòng lặp", done: true, skills: ["python.loops"] }
  ] }],
  settings: { goal: "Python", known: [], courseIds: [courseId], start: "2026-12-25", deadline: "2027-01-25",
    weekdays: [1, 3, 5], limit: 2, reminder: "20:00" },
  forecast: { days: [], finish: "2027-01-04", warnings: [], required: 4, available: 8, total: 4 },
});
const render = (view: StudyView) => renderToStaticMarkup(<LearningInsightsView data={view} retry={() => undefined} />);
describe("learning insight panels in the existing portals", () => {
  it("shows actual saved pace, reminder and forecast without invented mastery or duration", () => {
    const html = render(data());
    expect(html).toContain("2 bài/ngày"); expect(html).toContain("20:00"); expect(html).toContain("04/01/2027");
    expect(html).toContain("chưa được dịch vụ cung cấp");
    expect(html).not.toMatch(/\d+%|\d+ phút/);
  });
  it("renders only a mapped, completed lesson review and links to the existing approval flow", () => {
    const view = data();
    view.suggestion = { id: courseId, kind: "review", source: "rule", reason: "Ôn kỹ năng vòng lặp", before: null, after: null,
      period: "2/0", version: 2, evidence: { days: 2, planned: 0, done: 0, rate: null },
      review: { courseId, lessonId: "loops", skill: "python.loops" } };
    expect(render(view)).toContain("python.loops"); expect(render(view)).toContain('/student#hom-nay');
    expect(renderToStaticMarkup(<LearningInsightsView data={view} filter="OTHER" retry={() => undefined} />)).not.toContain("python.loops");
    view.courses[0].lessons[0].done = false; expect(render(view)).not.toContain("python.loops");
  });
  it("does not display stale skill or pace values on a failed refresh", () => {
    const html = renderToStaticMarkup(<LearningInsightsView data={data()} error="unavailable" retry={() => undefined} />);
    expect(html).toContain('role="alert"'); expect(html).not.toContain("2 bài/ngày"); expect(html).not.toContain("20:00");
  });
  it("distinguishes missing plan, paused plan and disabled reminder", () => {
    const view = data(); delete view.settings;
    expect(render(view)).toContain("Lập lịch tự học"); expect(render(view)).not.toContain("0 bài/ngày");
    const paused = data(); paused.paused = true; paused.settings!.reminder = null;
    expect(render(paused)).toContain("Đang tạm dừng"); expect(render(paused)).toContain("Đã tắt");
  });
  it("keeps admin operational completion distinct from absent model quality and labels synthetic data", () => {
    const report = { totals: { completionRate: 0.75 } } as StudyInsights;
    const html = renderToStaticMarkup(<LearningModelGovernance report={report} dataset="synthetic" />);
    expect(html).toContain("Dữ liệu mô phỏng"); expect(html).toContain("75%");
    expect(html).toContain("Chỉ số vận hành"); expect(html).toContain("Chưa được dịch vụ báo cáo");
    expect(html).not.toContain('type="checkbox"');
    expect(renderToStaticMarkup(<LearningModelGovernance report={{ totals: { completionRate: null } } as StudyInsights} dataset="live" />)).toContain("Chưa đủ dữ liệu");
  });
});


describe("optional owner guidance response", () => {
  it("distinguishes supplied model mastery, predicted duration, published video and suggested reminder", () => {
    const view: import("./study-insight-view").StudyInsightView = data();
    view.guidance = { review: { courseId, lessonId: "loops", skill: "python.loops", source: "model", mastery: 0.42 },
      workload: { remainingLessons: 2, videoMinutes: 12, estimatedMinutes: 24 },
      pace: { validDays: 5, planned: 10, done: 7, source: "model" }, suggestedReminder: "14:00" };
    const html = renderToStaticMarkup(<LearningInsightsView data={view} retry={() => undefined} />);
    expect(html).toContain("Ước lượng mức thành thạo: 42%");
    expect(html).toContain("24 phút cho bài còn lại");
    expect(html).toContain("video đã công bố: 12 phút");
    expect(html).toContain("14:00"); expect(html).toContain("20:00");
    expect(html).not.toContain('href="/student#hom-nay"');
  });
  it("does not turn absent or invalid mastery into a score or create a foreign-skill action", () => {
    const view: import("./study-insight-view").StudyInsightView = data();
    view.guidance = { review: { courseId: "foreign", lessonId: "loops", skill: "foreign.skill", source: "model", mastery: 2 },
      workload: { remainingLessons: 0 }, pace: { validDays: 0, planned: 0, done: 0, source: "rule" } };
    const html = renderToStaticMarkup(<LearningInsightsView data={view} retry={() => undefined} />);
    expect(html).not.toContain("foreign.skill"); expect(html).not.toContain("200%"); expect(html).not.toContain("0%");
    expect(html).toContain("Chưa có thời lượng hợp lệ");
  });

  it("preserves the existing planner when optional guidance is malformed or incomplete", () => {
    const view = data();
    for (const guidance of [
      {}, { workload: null }, { workload: { remainingLessons: 2 }, pace: { validDays: 5, planned: 2, done: 3, source: "model" } },
      { workload: { remainingLessons: -1 }, pace: { validDays: 5, planned: 3, done: 2, source: "rule" } },
    ]) {
      expect(() => render({ ...view, guidance } as unknown as StudyView)).not.toThrow();
      const html = render({ ...view, guidance } as unknown as StudyView);
      expect(html).toContain("20:00");
      expect(html).not.toContain("3/2");
    }
  });
  it("discards malformed optional estimates without dropping valid rule counts", () => {
    const view = data();
    const guidance = { workload: { remainingLessons: 2, videoMinutes: -10, estimatedMinutes: Infinity },
      pace: { validDays: 5, planned: 10, done: 7, source: "rule" },
      review: { courseId, lessonId: "loops", skill: "python.loops", source: "unknown", mastery: .8 },
      suggestedReminder: "25:90" };
    const html = render({ ...view, guidance } as unknown as StudyView);
    expect(html).toContain("7/10");
    expect(html).not.toMatch(/Infinity|25:90|80%|python\.loops|NaN/);
  });
  it("keeps the legitimate pending review when an optional model hint targets an ungranted lesson", () => {
    const view: import("./study-insight-view").StudyInsightView = data();
    view.suggestion = { id: courseId, kind: "review", source: "rule", reason: "Pending rule review", before: null, after: null,
      period: "2/0", version: 2, evidence: { days: 2, planned: 0, done: 0, rate: null },
      review: { courseId, lessonId: "loops", skill: "python.loops" } };
    view.guidance = { review: { courseId: "foreign", lessonId: "unknown", skill: "foreign.skill", source: "model", mastery: .88 },
      workload: { remainingLessons: 2 }, pace: { validDays: 5, planned: 10, done: 7, source: "model" } };
    const html = render(view);
    expect(html).toContain("Pending rule review");
    expect(html).toContain("/student#hom-nay");
    expect(html).not.toContain("foreign.skill");
    expect(html).not.toContain("88%");
  });});
