import type { Express, RequestHandler } from "express";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { InsightsFilter, type InsightEnrollment, type InsightIdentity, type StudyDay, type StudyInsights } from "@spacex/contracts";
import { HttpError, requireServiceSecret } from "@spacex/http";
import { advance, lock, transaction } from "./study-days.js";
import { storeSuggestion } from "./study-rules.js";
import { localTime, shift, valid } from "./study-schedule.js";

const identity = z.strictObject({ accountId: z.uuid(), learnerId: z.uuid(), branchId: z.uuid(), name: z.string().max(200) });
const enrollment = z.object({ id: z.uuid(), learnerId: z.uuid().nullable(), branchId: z.uuid(), classId: z.uuid(), courseId: z.uuid(), packageId: z.uuid(),
  previewAt: z.iso.datetime().nullable(), orderedAt: z.iso.datetime().nullable(), confirmedAt: z.iso.datetime().nullable(), journeyId: z.uuid().nullable(),
  effectiveAt: z.iso.datetime().nullable(), dataset: z.enum(["live", "synthetic"]),
  currentClassId: z.uuid().optional(), currentCourseId: z.uuid().optional(), currentPackageId: z.uuid().optional() });
const Scope = z.object({ filter: InsightsFilter, identities: z.array(identity), enrollments: z.array(enrollment), center: z.boolean() });
type Scope = { filter: z.infer<typeof InsightsFilter>; identities: InsightIdentity[]; enrollments: InsightEnrollment[]; center: boolean };
const denied = () => new HttpError(404, "NOT_FOUND", "Không tìm thấy học viên trong phạm vi quản lý.");

export async function studyInsights(client: PoolClient, input: Scope, accountId?: string) {
  const { filter: f, center } = input;
  const { rows: tombstones } = await client.query("SELECT account_id FROM study_erased_accounts WHERE account_id=ANY($1::uuid[])", [input.identities.map(i => i.accountId)]);
  const erased = input.identities.filter(i => tombstones.some(t => t.account_id === i.accountId));
  const identities = input.identities.filter(i => !tombstones.some(t => t.account_id === i.accountId));
  const roster = input.enrollments.filter(e => !erased.some(i => i.learnerId === e.learnerId && i.branchId === e.branchId) && e.confirmedAt && (!f.branchId || e.branchId === f.branchId) &&
    (!f.classId || e.classId === f.classId || e.currentClassId === f.classId) && (!f.courseId || e.courseId === f.courseId || e.currentCourseId === f.courseId) &&
    (!f.packageId || e.packageId === f.packageId || e.currentPackageId === f.packageId));
  const unrestricted = center && !f.branchId && !f.classId && !f.packageId;
  const memberships = identities.filter(i => roster.some(e => e.learnerId === i.learnerId && e.branchId === i.branchId));
  const accounts = [...new Set(memberships.map(i => i.accountId))];
  if (accountId && !unrestricted && !accounts.includes(accountId)) throw denied();
  const { rows: allPlans } = await client.query(`SELECT account_id,version,settings,paused,dataset FROM study_plans
    WHERE ($1::uuid[] IS NULL OR account_id=ANY($1)) AND ($2::uuid IS NULL OR account_id=$2)
    AND NOT EXISTS(SELECT 1 FROM study_erased_accounts x WHERE x.account_id=study_plans.account_id)`, [unrestricted ? null : accounts, accountId]);
  const plans = allPlans.filter(p => p.dataset === f.dataset);
  if (accountId && allPlans.length && !plans.length) throw denied();
  const selected = accountId ? [accountId] : [...new Set([...accounts.filter(id => !allPlans.some(p => p.account_id === id && p.dataset !== f.dataset)), ...plans.map(p => p.account_id)])];
  if (accountId && !plans.length && !memberships.some(i => i.accountId === accountId)) throw denied();
  const { rows: records } = await client.query<{ account_id: string; result: StudyDay }>(
    "SELECT account_id,result FROM study_days WHERE account_id=ANY($1::uuid[]) AND day BETWEEN $2 AND $3 ORDER BY day,account_id", [selected, f.start, f.end]);
  const authorized = (account: string, item: StudyDay["items"][number]) => (!f.courseId || item.courseId === f.courseId) &&
    (unrestricted || !!item.enrollmentId && roster.some(e => e.id === item.enrollmentId && (e.courseId === item.courseId || e.currentCourseId === item.courseId) &&
      (!item.branchId || item.branchId === e.branchId) && (!f.classId || (item.classId ?? e.classId) === f.classId) &&
      memberships.some(i => i.accountId === account && i.learnerId === e.learnerId && i.branchId === e.branchId)));
  const daysByAccount = new Map(selected.map(account => [account, records.filter(r => r.account_id === account).map(({ result: d }) => ({
    ...d, items: d.items.filter(i => authorized(account, i)),
    extra: unrestricted ? d.extra.filter(i => !f.courseId || i.courseId === f.courseId) : [],
    cumulative: unrestricted ? Object.fromEntries(Object.entries(d.cumulative).filter(([id]) => !f.courseId || id === f.courseId)) : {},
  }))]));
  const { rows: last } = await client.query(`SELECT account_id,max(received_at) AS at FROM study_events WHERE account_id=ANY($1::uuid[])
    AND kind='complete' AND payload->'change'->>'completed'='true'
    AND ($2::uuid IS NULL OR course_id=$2) AND ($3::uuid[] IS NULL OR (payload->>'itemId')::uuid=ANY($3)) GROUP BY account_id`,
    [selected, f.courseId, unrestricted ? null : [...daysByAccount.values()].flatMap(days => days.flatMap(d => d.items.map(i => i.id)))]);
  const { rows: progress } = await client.query("SELECT account_id,course_id,progress FROM course_learning_progress WHERE account_id=ANY($1::uuid[])", [selected]);
  const { rows: reviews } = await client.query("SELECT id FROM study_reviews WHERE account_id=ANY($1::uuid[]) AND completed=false", [selected]);
  const learners: StudyInsights["learners"] = selected.map(account => {
    const days = daysByAccount.get(account) ?? [];
    const recent = days.filter(d => d.closed && valid(d).length).slice(-2);
    const outstanding = recent.some(d => valid(d).some(i => !i.done && (i.kind === "review" ? reviews.some(r => r.id === i.reviewId)
      : !progress.find(p => p.account_id === account && p.course_id === i.courseId)?.progress.lessons[i.lessonId]?.completed)));
    return { accountId: account, name: memberships.find(i => i.accountId === account)?.name ?? identities.find(i => i.accountId === account)?.name ?? "Học viên " + account.slice(0, 8),
      support: outstanding && recent.length === 2 && recent.every(d => valid(d).some(i => !i.done)) && !plans.find(p => p.account_id === account)?.paused,
      lastCompleted: last.find(r => r.account_id === account)?.at?.toISOString() ?? null,
      days: days.map(d => ({ day: d.day, planned: valid(d).length, done: valid(d).filter(i => i.done).length, closed: d.closed })) };
  });
  const daily: StudyInsights["days"] = [];
  const unlinked = [...new Map(roster.filter(e => e.learnerId && !identities.some(i => i.learnerId === e.learnerId && i.branchId === e.branchId))
    .map(e => [e.learnerId, e])).values()];
  for (let d = f.start; d <= f.end; d = shift(d)) {
    const rows = [...daysByAccount.values()].flat().filter(r => r.day === d && valid(r).length);
    const planned = rows.reduce((n, r) => n + valid(r).length, 0), done = rows.reduce((n, r) => n + valid(r).filter(i => i.done).length, 0);
    daily.push({ day: d, full: rows.filter(r => valid(r).every(i => i.done)).length,
      partial: rows.filter(r => valid(r).some(i => i.done) && valid(r).some(i => !i.done)).length,
      zero: rows.filter(r => valid(r).every(i => !i.done)).length, unscheduled: selected.filter(id => !plans.some(p => p.account_id === id)).length +
        unlinked.filter(e => localTime(Date.parse(e.confirmedAt!)).slice(0, 10) <= d).length,
      planned, done, rate: planned ? done / planned : null, provisional: rows.some(r => !r.closed) || d >= localTime().slice(0, 10) });
  }
  const closed = daily.filter(d => !d.provisional), latest = closed.filter(d => d.planned).at(-1);
  const planned = closed.reduce((n, d) => n + d.planned, 0), done = closed.reduce((n, d) => n + d.done, 0);
  const groups: StudyInsights["groups"] = [];
  const grouped = new Map<string, Map<string, StudyDay["items"]>>();
  for (const [account, days] of daysByAccount) for (const d of days.filter(d => d.day === latest?.day)) for (const item of valid(d)) {
    const link = roster.find(e => e.id === item.enrollmentId);
    const id = f.classId ? item.courseId : item.classId ?? link?.classId;
    if (!id) continue;
    const members = grouped.get(id) ?? new Map<string, StudyDay["items"]>();
    members.set(account, [...members.get(account) ?? [], item]); grouped.set(id, members);
  }
  const { rows: names } = await client.query("SELECT id,name FROM courses WHERE id=ANY($1::uuid[])", [[...grouped.keys()]]);
  for (const [id, members] of grouped) {
    const results = [...members.values()];
    const full = results.filter(r => r.every(i => i.done)).length;
    groups.push({ id, name: f.classId ? names.find(c => c.id === id)?.name ?? "Khóa " + id.slice(0, 8) : "Lớp " + id.slice(0, 8), full, learners: results.length, rate: results.length ? full / results.length : null });
  }
  if (accountId) {
    const plan = plans[0];
    const authorizedCourses = new Set(roster.filter(e => memberships.some(i => i.accountId === accountId && i.learnerId === e.learnerId)).flatMap(e => [e.courseId, e.currentCourseId]));
    const canSuggest = !!plan && !plan.paused && (unrestricted || plan.settings.courseIds.every((id: string) => authorizedCourses.has(id)));
    const { rows: history } = await client.query("SELECT id,status,suggestion,outcome,created_at AS at FROM study_suggestions WHERE account_id=$1 ORDER BY created_at DESC LIMIT 20", [accountId]);
    return { ...learners[0], days: daysByAccount.get(accountId), version: plan?.version, limit: canSuggest ? plan.settings.limit : undefined,
      canSuggest, suggestions: canSuggest ? history : [] };
  }
  return { updatedAt: new Date().toISOString(), days: daily, learners, groups,
    totals: { full: latest?.full ?? 0, learners: latest ? latest.full + latest.partial + latest.zero : 0, planned, done,
      fullRate: latest && latest.planned ? latest.full / (latest.full + latest.partial + latest.zero) : null, completionRate: planned ? done / planned : null } } satisfies StudyInsights;
}

export async function eraseStudyAccount(client: PoolClient, account: string) {
  await lock(client, account);
  await client.query("INSERT INTO study_erased_accounts(account_id) VALUES($1) ON CONFLICT DO NOTHING", [account]);
  for (const table of ["study_reviews", "study_suggestions", "study_events", "study_plans", "course_learning_progress", "course_favorites", "favorite_events", "interest_views", "study_account_links"])
    await client.query("DELETE FROM " + table + " WHERE account_id=$1", [account]);
}

export function registerStudyInsights(app: Express, pool: Pool, secret = process.env.CATALOG_LEARNING_SECRET) {
  const internal: RequestHandler = (req, res, next) => { requireServiceSecret(secret, req.get("x-catalog-learning-secret")); res.set("cache-control", "no-store"); next(); };
  app.post("/internal/insights/study", internal, async (req, res) => {
    const input = Scope.extend({ accountId: z.uuid().optional() }).parse(req.body);
    res.json({ data: await transaction(pool, c => studyInsights(c, input, input.accountId)) });
  });
  app.post("/internal/insights/suggest", internal, async (req, res) => {
    const input = Scope.extend({ accountId: z.uuid(), version: z.int().nonnegative(), limit: z.int().positive().max(1000), actor: z.uuid() }).parse(req.body);
    const data = await transaction(pool, async c => {
      await lock(c, input.accountId);
      const detail = await studyInsights(c, input, input.accountId);
      if (!("canSuggest" in detail) || !detail.canSuggest || detail.version !== input.version || detail.limit === input.limit) throw new HttpError(409, "PLAN_CHANGED", "Lịch đã thay đổi hoặc đề xuất trùng lịch hiện tại.");
      const state = await advance(c, input.accountId);
      await c.query("UPDATE study_suggestions SET status='expired',decided_at=clock_timestamp() WHERE account_id=$1 AND status='pending'", [input.accountId]);
      return storeSuggestion(c, state, { kind: "pace", limit: input.limit, reason: "Trung tâm đề xuất nhịp học mới để bạn xem xét. Lịch chỉ đổi khi bạn đồng ý.",
        evidence: { days: 0, planned: 0, done: 0, rate: null } }, "admin/" + crypto.randomUUID(), "admin", input.actor);
    });
    res.json({ data });
  });
  app.post("/internal/insights/link", internal, async (req, res) => {
    const { accountId, memberships } = z.strictObject({ accountId: z.uuid(), memberships: z.array(identity.omit({ accountId: true, name: true })).max(100) }).parse(req.body);
    await transaction(pool, async c => {
      await lock(c, accountId);
      if ((await c.query("SELECT 1 FROM study_erased_accounts WHERE account_id=$1", [accountId])).rowCount) return;
      for (const m of memberships) await c.query("INSERT INTO study_account_links(account_id,learner_id,branch_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING", [accountId, m.learnerId, m.branchId]);
    });
    res.status(204).end();
  });
  app.post("/internal/insights/erase-person", internal, async (req, res) => {
    const { personId, branchId } = z.strictObject({ personId: z.uuid(), branchId: z.uuid() }).parse(req.body);
    const data = await transaction(pool, async c => {
      const { rows } = await c.query("SELECT DISTINCT account_id FROM study_account_links WHERE learner_id=$1 AND branch_id=$2 ORDER BY account_id", [personId, branchId]);
      for (const { account_id } of rows) {
        await lock(c, account_id);
        const other = await c.query("SELECT 1 FROM study_account_links WHERE account_id=$1 AND branch_id<>$2", [account_id, branchId]);
        if (other.rowCount) return { status: "BLOCKED", code: "SHARED_LEARNER_ACCOUNT" };
      }
      for (const { account_id } of rows) await eraseStudyAccount(c, account_id);
      return { status: rows.length ? "DONE" : "NOT_APPLICABLE", code: rows.length ? "STUDY_ERASED" : "NO_LINKED_ACCOUNT" };
    });
    res.json({ data });
  });
}
