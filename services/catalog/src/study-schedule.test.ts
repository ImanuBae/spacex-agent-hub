import { describe, expect, it } from "vitest";
import { StudySettings, type StudyDay } from "@spacex/contracts";
import { localTime, overlapSeconds, schedule, shift, type Course } from "./study-schedule.js";

const start = "2026-12-21", id = "b4d4c3e5-765f-4733-ab51-65a77a931074";
const settings = StudySettings.parse({ start, goal: "OER-A", known: [], limit: 5, deadline: shift(start, 3),
  courseIds: [id], weekdays: [1,2,3,4,5,6,0], reminder: "20:00" });
const course: Course = { code: "OER-A", name: "A", id, grant: { courseId: id }, version: 1,
  lessons: Array.from({ length: 20 }, (_, i) => ({ id: String(i), title: String(i), done: false })) };
describe("Vietnam self-study schedule", () => {
  it("An, Bình and Chi use the same distribution", () => {
    const an = schedule(settings, [course], start);
    expect(an.days.map(d => d.items.length)).toEqual([5,5,5,5]);
    const binh = schedule({ ...settings, deadline: shift(start, 5), limit: 3 },
      [{ ...course, lessons: course.lessons.map((l, i) => ({ ...l, done: i < 8 })) }], start);
    expect(binh.days.map(d => d.items.length)).toEqual([2,2,2,2,2,2]);
    expect(binh.days[0].items[0].lessonId).toBe("8");
    const chi = schedule({ ...settings, limit: 3 }, [course], start);
    expect(chi.days.map(d => d.items.length)).toEqual([3,3,3,3,3,3,2]);
    expect(chi).toMatchObject({ required: 7, available: 4, finish: "2026-12-27" });
  });
  it("shares one limit across courses and skips early completions, rest days and expired rights", () => {
    const other = { ...course, id: "second", expiresAt: "2026-12-23T17:00:00Z" };
    const first = { ...course, lessons: course.lessons.slice(0,2) };
    const p = schedule({ ...settings, courseIds: [id, other.id], weekdays: [1,3,5] }, [first, other], start);
    expect(p.days.map(d => d.items.length)).toEqual([5,5]);
    expect(p.days[0].items.map(i => i.courseId)).toEqual([id,id,"second","second","second"]);
    expect(p.finish).toBeNull();
    expect(p.warnings.join(" ")).toContain("hết quyền");
    const late = schedule(settings, [course], "2026-12-30");
    expect(late.available).toBe(0);
    expect(late.finish).toBe("2027-01-02");
  });
  it("links consecutive makeups and never increases today's target", () => {
    const first = schedule(settings, [course], start).days[0];
    const day: StudyDay = { ...first, closed: true, version: 1, paused: false, cumulative: {}, extra: [] };
    day.items.forEach((item, i) => item.done = i < 4);
    const c = { ...course, lessons: course.lessons.map((l, i) => ({ ...l, done: i < 4 || i === 8 })) };
    const next = schedule(settings, [c], shift(start), [day]).days[0];
    expect(next.items.map(i => i.lessonId)).toEqual(["4","5","6","7","9"]);
    expect(next.items[0].original).toBe(day.items[4].id);
    expect(next.items.map(i => i.kind)).toEqual(["makeup","new","new","new","new"]);
  });
  it("rejects non-positive/fractional caps, empty weekdays and invalid clock input", () => {
    for (const patch of [{limit: 0},{limit: -1},{limit: 1.1},{weekdays: []},{weekdays: [2,2]},{reminder: "24:00"}])
      expect(StudySettings.safeParse({ ...settings, ...patch }).success).toBe(false);
    expect(localTime(Date.parse("2026-12-21T17:00:00Z"))).toBe("2026-12-22T00:00");
    expect(overlapSeconds([[8000,20000],[1000,10000],[2000,3000]])).toBe(19);
  });
});
