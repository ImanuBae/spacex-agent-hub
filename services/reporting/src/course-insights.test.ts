import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { CatalogInsightsSource, InsightEnrollment, InsightIdentity, InsightMovement, InsightsFilter } from "@spacex/contracts";
import { courseInsights } from "./course-insights.js";

const courseId = randomUUID(), packageId = randomUUID(), branchId = randomUUID();
const f: InsightsFilter = { start: "2026-11-01", end: "2026-11-30", dataset: "synthetic" };
function fixture() {
  const catalog: CatalogInsightsSource = { measuredSince: "2026-10-01T00:00:00Z", courses: [{ id: courseId, name: "Python" }],
    packages: [{ id: packageId, courseId, name: "Python buổi tối" }], views: [], favorites: [], activities: [], measurable: [courseId] };
  const enrollments: InsightEnrollment[] = [], movements: InsightMovement[] = [], identities: InsightIdentity[] = [];
  for (let i = 0; i < 800; i++) {
    const n = i < 550 ? 1 : i < 750 ? 2 : 5;
    for (let j = 0; j < n; j++) catalog.views.push({ id: randomUUID(), courseId, packageId, accountId: "person-" + i,
      visitorId: "browser-" + i, sessionId: "session-" + i + "-" + j, source: "home", availability: i < 500 ? "available" : "full",
      at: `2026-11-02T0${j}:00:00Z`, dataset: "synthetic" });
  }
  for (let i = 0; i < 100; i++) enrollments.push({ id: randomUUID(), courseId, packageId, branchId, classId: randomUUID(), learnerId: "learner-" + i,
    journeyId: catalog.views[i].id, previewAt: "2026-11-03T00:00:00Z", orderedAt: i < 60 ? "2026-11-04T00:00:00Z" : null,
    confirmedAt: i < 45 ? "2026-11-05T00:00:00Z" : null, effectiveAt: i < 45 ? "2026-11-05T00:00:00Z" : null, dataset: "synthetic" });
  for (let i = 0; i < 100; i++) catalog.favorites.push({ accountId: "old-" + i, courseId, active: true, at: "2026-10-31T00:00:00Z", dataset: "synthetic" });
  for (let i = 0; i < 30; i++) catalog.favorites.push({ accountId: "new-" + i, courseId, active: true, at: "2026-11-10T00:00:00Z", dataset: "synthetic" });
  for (let i = 0; i < 10; i++) catalog.favorites.push({ accountId: "old-" + i, courseId, active: false, at: "2026-11-11T00:00:00Z", dataset: "synthetic" });
  return { catalog, enrollments, movements, identities };
}
const run = (data: ReturnType<typeof fixture>, filter = f, branches: string[] | null = null, now = Date.parse("2026-12-10")) =>
  courseInsights(filter, data.catalog, data.enrollments, data.movements, data.identities, branches, now);

describe("course business measurements", () => {
  it("reconciles 1200 views, 800 viewers, 120 favorites and the mature 9% funnel", () => {
    const report = run(fixture());
    expect(report.totals).toMatchObject({ views: 1200, viewers: 800, favorites: 120, confirmed: 45 });
    expect(report.viewers).toMatchObject({ once: 550, twice: 200, often: 50, average: 1.5, returnRate: 250 / 800 });
    expect(report.funnel).toMatchObject({ eligible: 500, preview: 100, ordered: 60, confirmed: 45, rate: 0.09 });
    expect(report.previous.favorites).toBe(100);
    expect(report.daily.reduce((n, d) => n + d.added - d.removed, 0)).toBe(20);
  });
  it("deduplicates viewers across dates and packages while retaining each visit", () => {
    const data = fixture();
    data.catalog.views = data.catalog.views.slice(0, 1);
    data.catalog.views.push({ ...data.catalog.views[0], id: randomUUID(), packageId: randomUUID(), at: "2026-11-03T00:00:00Z" },
      { ...data.catalog.views[0], id: randomUUID(), at: "2026-11-04T00:00:00Z" });
    expect(run(data).totals).toMatchObject({ views: 3, viewers: 1 });
    expect(run(data).funnel.eligible).toBe(1);
  });
  it("uses the first eligible visit as source rather than reassigning on a later visit", () => {
    const data = fixture();
    data.catalog.views.push({ ...data.catalog.views[0], id: randomUUID(), at: "2026-11-03T00:00:00Z", source: "search" });
    expect(run(data, { ...f, source: "search" }).funnel.eligible).toBe(0);
    expect(run(data).sources.find(s => s.source === "home")?.confirmed).toBe(45);
  });
  it("keeps anonymous totals while excluding unidentified visits from viewer-dependent metrics", () => {
    const data = fixture();
    data.catalog.views = [{ ...data.catalog.views[0], accountId: null, visitorId: null, sessionId: null }];
    const report = run(data);
    expect(report.totals).toMatchObject({ views: 1, viewers: 0 });
    expect(report.viewers.average).toBeNull(); expect(report.funnel.rate).toBeNull();
  });
  it("separates immature journeys, full classes and open courses", () => {
    const data = fixture();
    data.catalog.views[0].at = "2026-11-29T00:00:00Z";
    data.catalog.views[1].availability = "open";
    data.catalog.views.sort((a, b) => a.at.localeCompare(b.at));
    const report = run(data, f, null, Date.parse("2026-12-01"));
    expect(report.funnel.pending).toBe(1); expect(report.funnel.eligible).toBe(498); expect(report.funnel.open).toBe(1);
  });
  it("requires ordered server timestamps in one package within seven days", () => {
    const data = fixture();
    data.enrollments[0].confirmedAt = "2026-11-01T00:00:00Z";
    data.enrollments[1].confirmedAt = "2026-11-20T00:00:00Z";
    data.enrollments[2].packageId = randomUUID();
    expect(run(data).funnel.confirmed).toBe(42);
  });
  it("uses actual allocated money and refunds in their own period without rounding bigint", () => {
    const data = fixture(), id = data.enrollments[0].id;
    data.movements.push({ id: randomUUID(), enrollmentId: id, branchId, at: "2026-11-10T00:00:00Z", received: "9007199254740993", refunded: "0", dataset: "synthetic" },
      { id: randomUUID(), enrollmentId: id, branchId, at: "2026-12-01T00:00:00Z", received: "0", refunded: "5", dataset: "synthetic" },
      { id: randomUUID(), enrollmentId: null, branchId: null, at: "2026-11-10T00:00:00Z", received: "7", refunded: "0", dataset: "synthetic" });
    expect(run(data).totals.net).toBe("9007199254740993"); expect(run(data).unassignedReceived).toBe("7");
    expect(run(data, { ...f, start: "2026-12-01", end: "2026-12-02" }).totals.net).toBe("-5");
  });
  it("hides unscoped interest and conversion for branch users", () => {
    const report = run(fixture(), f, [randomUUID()]);
    expect(report.totals).toEqual({ views: null, viewers: null, favorites: null, confirmed: 0, net: "0" });
    expect(report.daily).toEqual([]); expect(report.funnelAvailable).toBe(false); expect(report.funnel.rate).toBeNull();
    expect(report.unassignedReceived).toBe("0");
  });
  it("does not fabricate measurements before collection began, or mix datasets", () => {
    const data = fixture(); data.catalog.measuredSince = "2026-12-01T00:00:00Z";
    expect(run(data).totals.views).toBeNull(); expect(run(data).coveredDays).toBe(0);
    expect(run(data, { ...f, dataset: "live" }).totals.confirmed).toBe(0);
  });
  it("counts learning activation only for a mature, measurable enrollment cohort", () => {
    const data = fixture();
    data.identities.push({ accountId: "account", learnerId: "learner-0", branchId, name: "An" });
    data.catalog.activities.push({ accountId: "account", courseId, sessionId: "session", at: "2026-11-06T00:00:00Z" },
      { accountId: "account", courseId, sessionId: "another-lesson", at: "2026-11-06T00:10:00Z" });
    expect(run(data).activation[0]).toMatchObject({ eligible: 45, started: 1, rate: 1 / 45 });
    expect(run(data).activation[0].sessions).toEqual({ zero: 44, once: 1, twice: 0, often: 0 });
    data.catalog.measurable = []; expect(run(data).activation[0].rate).toBeNull();
  });
});
