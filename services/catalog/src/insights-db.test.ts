import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { InsightEnrollment, InsightIdentity, StudyDay, StudyInsights, StudyView } from "@spacex/contracts";
import { createApp } from "./app.js";
import { registerInterest } from "./interest.js";
import { registerLearningRoutes } from "./learning.js";
import { eraseStudyAccount, registerStudyInsights, studyInsights } from "./study-insights.js";
import { transaction } from "./study-days.js";
import { localTime, shift } from "./study-schedule.js";
import { recordSuggestionOutcomes } from "./study-rules.js";

const database = process.env.CATALOG_TEST_DATABASE_URL;
describe.skipIf(!database)("interest, admin progress and adjustments on PostgreSQL", () => {
  const pool = new pg.Pool({ connectionString: database }), courseId = randomUUID(), packageId = randomUUID(), secondPackage = randomUUID();
  const code = "OER-" + randomUUID(), branchId = randomUUID(), secret = randomUUID();
  const today = localTime().slice(0, 10), yesterday = shift(today, -1);
  const accounts: string[] = [], views: string[] = [];
  const lessons = Array.from({ length: 20 }, (_, i) => ({ id: randomUUID(), title: "Bài " + i, skills: ["skill.test"], materials: [] }));
  const settings = { goal: code, known: [], courseIds: [courseId], start: shift(today, -5), deadline: shift(today, 10),
    limit: 5, weekdays: [0, 1, 2, 3, 4, 5, 6], reminder: "20:00" };
  let server: Server, base: string;
  const request = (path: string, body: object, headers: Record<string, string> = { "x-catalog-learning-secret": secret }) => fetch(base + path, {
    method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body),
  });
  async function read<T>(response: Promise<Response>): Promise<T> {
    const r = await response, body = await r.json(); expect(r.status, JSON.stringify(body)).toBe(200); return body.data;
  }
  const view = (account: string, command: object = { kind: "view" }): Promise<StudyView> => read(request("/internal/study/" + account, { command, grants: [{ courseId }] }));
  function account() { const id = randomUUID(); accounts.push(id); return id; }
  function day(done: number, date: string, enrollmentId?: string): StudyDay {
    return { day: date, version: 1, closed: true, paused: false, extra: [], cumulative: {},
      items: lessons.slice(0, 5).map((l, i) => ({ id: randomUUID(), courseId, lessonId: l.id, kind: "new", curriculum: 1, done: i < done, enrollmentId })) };
  }
  async function plan(id: string, history: StudyDay[]) {
    await pool.query("INSERT INTO study_plans(account_id,version,settings,grants,targets,next_day,dataset) VALUES($1,1,$2,$3,'{}',$4,'synthetic')",
      [id, settings, JSON.stringify([{ courseId }]), today]);
    for (const d of history) await pool.query("INSERT INTO study_days(account_id,day,result) VALUES($1,$2,$3)", [id, d.day, d]);
    await pool.query("INSERT INTO study_events(account_id,kind,day,plan_version,payload) VALUES($1,'plan',$2,1,$3)", [id, settings.start, { from: settings.start }]);
  }
  beforeAll(async () => {
    await pool.query("INSERT INTO courses(id,code,name,goal,level,delivery_modes,price_vnd,status) VALUES($1,$2,'Python synthetic','Synthetic','beginner','{online}',0,'active')", [courseId, code]);
    for (const id of [packageId, secondPackage]) await pool.query("INSERT INTO course_packages(id,course_id,code,name,session_count,price_vnd,status) VALUES($1::uuid,$2,$1::text,'Synthetic',20,0,'active')", [id, courseId]);
    await pool.query("INSERT INTO course_curricula(course_id,published_version,published_modules) VALUES($1,1,$2)", [courseId, JSON.stringify([{ id: randomUUID(), lessons }])]);
    await pool.query("UPDATE study_curricula SET published_at=$2 WHERE course_id=$1", [courseId, shift(today, -10) + "T00:00:00Z"]);
    server = createApp("insights-test", app => { registerInterest(app, pool, secret); registerStudyInsights(app, pool, secret); registerLearningRoutes(app, pool, secret); }).listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve)); base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  });
  afterAll(async () => {
    server?.close();
    for (const table of ["study_reviews", "study_suggestions", "study_events", "study_plans", "course_learning_progress", "course_favorites", "favorite_events", "study_account_links", "study_erased_accounts"])
      await pool.query("DELETE FROM " + table + " WHERE account_id=ANY($1::uuid[])", [accounts]);
    await pool.query("DELETE FROM interest_views WHERE id=ANY($1::uuid[])", [views]);
    await pool.query("DELETE FROM course_curricula WHERE course_id=$1", [courseId]);
    await pool.query("DELETE FROM study_curricula WHERE course_id=$1", [courseId]);
    await pool.query("DELETE FROM course_packages WHERE course_id=$1", [courseId]);
    await pool.query("DELETE FROM courses WHERE id=$1", [courseId]); await pool.end();
  });
  it("requires service authentication and stores retries once", async () => {
    const input = { view: { id: randomUUID(), packageId, source: "home", visitor: randomUUID(), session: randomUUID() }, accountId: account(), availability: "full", dataset: "synthetic" };
    views.push(input.view.id);
    expect((await request("/internal/interest/view", input, {})).status).toBe(403);
    for (let i = 0; i < 3; i++) expect((await request("/internal/interest/view", input)).status).toBe(204);
    const ids = [randomUUID(), randomUUID()]; views.push(...ids);
    for (const id of ids) expect((await request("/internal/interest/view", { ...input, view: { ...input.view, id, packageId: secondPackage } })).status).toBe(204);
    const { rows } = await pool.query("SELECT * FROM interest_views WHERE account_id=$1", [input.accountId]);
    expect(rows).toHaveLength(3); expect(new Set(rows.map(r => r.account_id)).size).toBe(1);
    expect(rows.every(r => r.availability === "open")).toBe(true);
  });
  it("makes favorite desired-state updates atomic across packages and devices", async () => {
    const id = account(), input = { accountId: id, courseId, active: true, dataset: "synthetic" };
    await Promise.all([read(request("/internal/interest/favorite", input)), read(request("/internal/interest/favorite", input))]);
    expect((await pool.query("SELECT * FROM favorite_events WHERE account_id=$1", [id])).rows).toHaveLength(1);
    await read(request("/internal/interest/favorite", { ...input, active: false }));
    expect((await pool.query("SELECT * FROM course_favorites WHERE account_id=$1 AND active", [id])).rows).toHaveLength(0);
    await read(request("/internal/interest/favorite", input));
    expect((await pool.query("SELECT * FROM course_favorites WHERE account_id=$1 AND active", [id])).rows).toHaveLength(1);
    expect((await pool.query("SELECT * FROM favorite_events WHERE account_id=$1", [id])).rows).toHaveLength(3);
  });
  it("reproduces 60% learners and 84% on-time tasks from immutable daily history", async () => {
    const identities: InsightIdentity[] = [], enrollments: InsightEnrollment[] = [];
    for (let i = 0; i < 10; i++) {
      const id = account(), learnerId = randomUUID(), enrollmentId = randomUUID();
      identities.push({ accountId: id, learnerId, branchId, name: "Học viên " + i });
      enrollments.push({ id: enrollmentId, learnerId, branchId, classId: branchId, courseId, packageId, dataset: "synthetic", journeyId: null,
        confirmedAt: yesterday + "T00:00:00Z", previewAt: yesterday + "T00:00:00Z", orderedAt: yesterday + "T00:00:00Z", effectiveAt: yesterday + "T00:00:00Z" });
      await plan(id, [day(i < 6 ? 5 : i < 9 ? 4 : 0, yesterday, enrollmentId)]);
    }
    const input = { filter: { start: yesterday, end: yesterday, dataset: "synthetic" as const, branchId }, identities, enrollments, center: false };
    const report = await read<StudyInsights>(request("/internal/insights/study", input));
    expect(report.totals).toEqual({ full: 6, learners: 10, planned: 50, done: 42, fullRate: 0.6, completionRate: 0.84 });
    const rebuilt = await read<StudyInsights>(request("/internal/insights/study", input)); expect(rebuilt.totals).toEqual(report.totals);
    const live = await read<StudyInsights>(request("/internal/insights/study", { ...input, filter: { ...input.filter, dataset: "live" } }));
    expect(live.learners).toEqual([]); expect(live.totals.completionRate).toBeNull();
    const outsider = account(); await plan(outsider, [day(5, yesterday)]);
    expect((await request("/internal/insights/study", { ...input, accountId: outsider })).status).toBe(404);
    const otherBranch = await read<StudyInsights>(request("/internal/insights/study", { ...input, filter: { ...input.filter, branchId: randomUUID() } }));
    expect(otherBranch.learners).toEqual([]); expect(otherBranch.totals.completionRate).toBeNull();
  });
  it("keeps the plan on refusal, suppresses repeats and applies acceptance only to future days", async () => {
    const id = account(); await plan(id, [day(3, shift(today, -2)), day(3, yesterday)]);
    const offered = await view(id); expect(offered.suggestion?.limit).toBe(3);
    const declined = await view(id, { kind: "decide", id: offered.suggestion!.id, accept: false, version: offered.version });
    expect(declined.settings?.limit).toBe(5); expect((await view(id)).suggestion).toBeUndefined();
    const acceptedId = account(); await plan(acceptedId, [day(3, shift(today, -2)), day(3, yesterday)]);
    const next = await view(acceptedId), command = { kind: "decide", id: next.suggestion!.id, accept: true, version: next.version };
    const result = await view(acceptedId, command);
    expect(result.settings?.limit).toBe(3); expect(result.days.at(-1)?.items).toHaveLength(2);
    expect(result.days.at(-1)?.items).toEqual(next.days.at(-1)?.items);
    expect((await view(acceptedId, command)).version).toBe(result.version);
    expect(result.forecast?.days.every(d => d.items.length <= 3)).toBe(true);
  });
  it("schedules consented skill reviews within the daily limit and requires explicit review confirmation", async () => {
    const id = account(); await plan(id, []);
    await pool.query("INSERT INTO course_learning_progress(course_id,account_id,progress) VALUES($1,$2,$3)", [courseId, id, { lessons: { [lessons[0].id]: { completed: true } } }]);
    for (let i = 0; i < 2; i++) await pool.query("INSERT INTO study_events(account_id,course_id,kind,payload) VALUES($1,$2,'quiz',$3)", [id, courseId, { questions: [{ id: "q", correct: false }] }]);
    expect((await view(id)).suggestion).toBeUndefined();
    for (let i = 0; i < 2; i++) await pool.query("INSERT INTO study_events(account_id,course_id,kind,payload) VALUES($1,$2,'quiz',$3)", [id, courseId, { questions: [{ id: "q", skill: "skill.test", correct: false }] }]);
    const offered = await view(id); expect(offered.suggestion?.kind).toBe("review");
    await view(id, { kind: "decide", id: offered.suggestion!.id, accept: true, version: offered.version });
    await pool.query("UPDATE study_reviews SET after_day=$2 WHERE account_id=$1", [id, today]);
    await pool.query("DELETE FROM study_days WHERE account_id=$1", [id]);
    await pool.query("UPDATE study_plans SET next_day=$2 WHERE account_id=$1", [id, today]);
    const next = await view(id), review = next.days.at(-1)?.items.find(i => i.kind === "review");
    expect(review).toBeDefined(); expect(next.days.at(-1)!.items.length).toBeLessThanOrEqual(5);
    const command = { kind: "review", itemId: review!.id, operationId: randomUUID(), completed: true, version: next.version };
    const completed = await view(id, command);
    expect((await view(id, command)).version).toBe(completed.version);
    expect((await request("/internal/study/" + id, { grants: [{ courseId }], command: { ...command, operationId: randomUUID(), completed: false } })).status).toBe(409);
    expect(completed.days.at(-1)!.items.find(i => i.id === review!.id)?.done).toBe(true);
    const progress = (await pool.query("SELECT progress FROM course_learning_progress WHERE account_id=$1", [id])).rows[0].progress;
    expect(Object.values(progress.lessons).filter((l: unknown) => (l as { completed?: boolean }).completed)).toHaveLength(1);
  });
  it("offers a skill review before increasing an otherwise successful learner's pace", async () => {
    const id = account(); await plan(id, [5, 5, 5, 4, 4].map((n, i) => day(n, shift(today, i - 5))));
    await pool.query("INSERT INTO course_learning_progress(course_id,account_id,progress) VALUES($1,$2,$3)", [courseId, id,
      { lessons: Object.fromEntries(lessons.slice(0, 5).map(l => [l.id, { completed: true }])) }]);
    for (let i = 0; i < 2; i++) await pool.query("INSERT INTO study_events(account_id,course_id,kind,payload) VALUES($1,$2,'quiz',$3)", [id, courseId, { questions: [{ id: "q", skill: "skill.test", correct: false }] }]);
    const result = await view(id); expect(result.suggestion?.kind).toBe("review"); expect(result.suggestion?.attempts).toHaveLength(2);
  });
  it("erases history and projections and prevents data from returning on rebuild or later writes", async () => {
    const id = account(); await plan(id, [day(2, yesterday)]);
    await transaction(pool, c => eraseStudyAccount(c, id));
    const personId = randomUUID();
    const report = await transaction(pool, c => studyInsights(c, { filter: { start: yesterday, end: today, dataset: "synthetic" }, center: true,
      identities: [{ accountId: id, learnerId: personId, branchId, name: "Erased learner" }],
      enrollments: [{ id: randomUUID(), learnerId: personId, branchId, classId: branchId, courseId, packageId, confirmedAt: yesterday + "T00:00:00Z",
        previewAt: null, orderedAt: null, effectiveAt: yesterday + "T00:00:00Z", journeyId: null, dataset: "synthetic" }] }));
    expect("learners" in report && report.learners.some(l => l.accountId === id)).toBe(false);
    expect(JSON.stringify(report)).not.toContain("Erased learner");
    expect((await request("/internal/study/" + id, { command: { kind: "view" }, grants: [{ courseId }] })).status).toBe(403);
    expect((await pool.query("SELECT * FROM study_events WHERE account_id=$1", [id])).rows).toHaveLength(0);
  });
  it("records the seven-study-day outcome without requiring another student login", async () => {
    const id = account(), suggestion = randomUUID();
    await pool.query("INSERT INTO study_suggestions(id,account_id,period,plan_version,source,suggestion,status,decided_at) VALUES($1,$2,'outcome',1,'rule','{}','accepted',$3)", [suggestion, id, shift(today, -10) + "T00:00:00Z"]);
    const history = Array.from({ length: 7 }, (_, i) => day(3, shift(today, i - 9)));
    await transaction(pool, c => recordSuggestionOutcomes(c, { account: id, today, courses: [], days: history }));
    const outcome = (await pool.query("SELECT outcome FROM study_suggestions WHERE id=$1", [suggestion])).rows[0].outcome;
    expect(outcome).toMatchObject({ planned: 35, done: 21, rate: 0.6 });
    expect(outcome.days).toHaveLength(7);
  });
  it("blocks branch erasure for a shared account and erases a single-branch account through the workflow endpoint", async () => {
    const id = account(), personId = randomUUID(), otherBranch = randomUUID(); await plan(id, [day(2, yesterday)]);
    await pool.query("INSERT INTO study_account_links VALUES($1,$2,$3),($1,$2,$4)", [id, personId, branchId, otherBranch]);
    const blocked = await read<{ status: string }>(request("/internal/insights/erase-person", { personId, branchId }));
    expect(blocked.status).toBe("BLOCKED"); expect((await pool.query("SELECT 1 FROM study_plans WHERE account_id=$1", [id])).rowCount).toBe(1);
    await pool.query("DELETE FROM study_account_links WHERE account_id=$1 AND branch_id=$2", [id, otherBranch]);
    expect((await read<{ status: string }>(request("/internal/insights/erase-person", { personId, branchId }))).status).toBe("DONE");
    expect((await pool.query("SELECT 1 FROM study_plans WHERE account_id=$1", [id])).rowCount).toBe(0);
  });
});
