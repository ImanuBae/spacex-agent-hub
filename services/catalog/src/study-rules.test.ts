import { describe, expect, it } from "vitest";
import type { StudyDay } from "@spacex/contracts";
import { paceRule } from "./study-rules.js";

function days(done: number[], count = 20): StudyDay[] {
  return done.map((n, d) => ({ day: `2026-12-${String(d + 1).padStart(2, "0")}`, version: 1, closed: true, paused: false, extra: [], cumulative: {},
    items: Array.from({ length: count }, (_, i) => ({ id: `${d}/${i}`, courseId: "course", lessonId: String(i), done: i < n, kind: "new", curriculum: 1 })) }));
}
describe("weekly and support rules", () => {
  it.each([69, 70, 71, 89, 90, 91])("uses the unrounded %i percent boundary", rate => {
    const values = [20, 20, 20, 20, 20];
    let missing = 100 - rate;
    for (let i = 0; i < values.length && missing; i++) { const n = Math.min(missing, 20); values[i] -= n; missing -= n; }
    const result = paceRule(days(values), 20, 200, false);
    expect(result?.limit).toBe(rate < 70 ? Math.ceil(rate / 5) : rate >= 90 ? 21 : undefined);
  });
  it("requires five valid closed study days for weekly evaluation", () => {
    const history = days([20, 20, 20, 20, 20]); history[0].paused = true;
    expect(paceRule(history, 20, 100, false)).toBeUndefined();
    history[0].paused = false; history[0].closed = false;
    expect(paceRule(history, 20, 100, false)).toBeUndefined();
  });
  it("prioritizes two missed sessions and suggests availability when no lesson was completed", () => {
    expect(paceRule(days([3, 3], 5), 5, 100)?.limit).toBe(3);
    expect(paceRule(days([0, 0], 5), 5, 100)?.kind).toBe("availability");
  });
  it("keeps the current pace in the middle band and suppresses an identical proposal", () => {
    expect(paceRule(days([16, 16, 16, 16, 16]), 20, 100, false)).toBeUndefined();
    expect(paceRule(days([3, 3], 5), 3, 100)).toBeUndefined();
  });
  it("does not speed up while debt remains or too few lessons remain", () => {
    expect(paceRule(days([20, 20, 20, 20, 20]), 20, 100, true)).toBeUndefined();
    expect(paceRule(days([20, 20, 20, 20, 20]), 20, 20, false)).toBeUndefined();
  });
});
