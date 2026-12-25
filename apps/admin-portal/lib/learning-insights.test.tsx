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
  });

  it("renders suggestedLimit without auto-applying it to the saved pace", () => {
    const view: import("./study-insight-view").StudyInsightView = data();
    view.guidance = {
      workload: { remainingLessons: 3 },
      pace: { validDays: 5, planned: 10, done: 6, suggestedLimit: 1, source: "rule" },
    };
    const html = render(view);
    expect(html).toContain("2 bài/ngày");
    expect(html).toContain("Nhịp học gợi ý: 1 bài/ngày");
    expect(html).toContain("Chưa tự áp dụng vào lịch");
  });

  it("renders mastery progressbar only when model mastery is valid and shows practiced skills neutrally", () => {
    const withMastery: import("./study-insight-view").StudyInsightView = data();
    withMastery.courses[0].lessons.push({ id: "funcs", title: "Hàm", done: true, skills: ["python.functions"] });
    withMastery.guidance = {
      review: { courseId, lessonId: "loops", skill: "python.loops", source: "model", mastery: 0.42 },
      workload: { remainingLessons: 1 },
      pace: { validDays: 4, planned: 8, done: 6, source: "model" },
    };
    const htmlWith = render(withMastery);
    expect(htmlWith).toContain('role="progressbar"');
    expect(htmlWith).toContain('aria-valuenow="42"');
    expect(htmlWith).toContain("python.functions");
    expect(htmlWith).toContain("Chưa đủ dữ liệu");

    const withoutMastery = data();
    withoutMastery.courses[0].lessons.push({ id: "funcs", title: "Hàm", done: true, skills: ["python.functions"] });
    const htmlWithout = render(withoutMastery);
    expect(htmlWithout).not.toContain('role="progressbar"');
    expect(htmlWithout).toContain("Chưa đủ dữ liệu");
    expect(htmlWithout).toContain("—");
    expect(htmlWithout).not.toMatch(/\d+%|\d+ phút/);
  });

  it("shows M1–M4 read-only status, period, missing-evidence denominator and group drilldown in admin governance", () => {
    const report = {
      updatedAt: "2026-12-25T08:00:00Z",
      days: [{ day: "2026-12-24", full: 1, partial: 1, zero: 0, unscheduled: 3, planned: 4, done: 3, rate: 0.75, provisional: false }],
      totals: { full: 1, learners: 2, planned: 4, done: 3, fullRate: 0.5, completionRate: 0.75 },
      learners: [{ accountId: "a1", name: "Học viên A", support: true, lastCompleted: null, days: [] }],
      groups: [{ id: "g1", name: "Lớp Python K12", full: 1, learners: 2, rate: 0.5 }],
    } satisfies StudyInsights;
    const html = renderToStaticMarkup(
      <LearningModelGovernance
        report={report}
        dataset="live"
        filter={{ start: "2026-12-01", end: "2026-12-25" }}
        scopeLabel="Toàn trung tâm"
      />,
    );
    expect(html).toContain("Toàn trung tâm");
    expect(html).toContain("01/12/2026 – 25/12/2026");
    expect(html).toContain("Trạng thái triển khai chưa được xác minh");
    expect(html).not.toContain("Cờ mô hình ML: TẮT");
    expect(html).toContain("M1 · NLU tư vấn hội thoại");
    expect(html).toContain("M2 · Kỹ năng &amp; đánh giá");
    expect(html).toContain("M3a · Thời lượng học");
    expect(html).toContain("M3b · Nhịp học &amp; nhắc học");
    expect(html).toContain("M4 · Xếp hạng khóa học");
    expect(html).toContain("3 · Chưa đủ dữ liệu");
    expect(html).toContain("Lớp Python K12");
    expect(html).not.toContain('type="checkbox"');
  });
});
