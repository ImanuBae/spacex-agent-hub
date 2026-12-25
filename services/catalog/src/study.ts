import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { HttpError } from "@spacex/http";
import type { StudyCommand, StudyGrant, StudyPreview, StudyView } from "@spacex/contracts";
import { advance, event, newDay, saveDay, type State } from "./study-days.js";
import { key, localTime, schedule, shift, valid } from "./study-schedule.js";
import { currentStudyReview, suggestion } from "./study-rules.js";
import { studyGuidance, type StudyModels } from "./study-guidance.js";
import type { Pool } from "pg";
import type { LiveCatalogModels } from "./live-ml.js";

const stale = () => new HttpError(409, "PLAN_CHANGED", "Lịch hoặc tiến độ đã thay đổi. Hãy tải lại và xem trước lịch mới.");
const denied = () => new HttpError(403, "COURSE_NOT_GRANTED", "Bạn không còn quyền học khóa này.");
const week = (p: StudyPreview, today: string) => {
  const until = shift(today, 7);
  return { ...p, days: p.days.filter((d,i) => i === 0 || d.day < until) };
};

async function configure(client: PoolClient, state: State, command: Extract<StudyCommand, { kind: "preview" | "save" }>) {
  const { courses, today, account, plan, days } = state;
  const { settings } = command;
  const chosen = courses.filter(c => settings.courseIds.includes(c.id) && c.lessons.length);
  if (chosen.length !== settings.courseIds.length) throw denied();
  const from = plan ? shift(today) : today;
  if (settings.start < today && settings.start !== plan?.settings.start)
    throw new HttpError(400, "PAST_START", "Ngày bắt đầu phải từ hôm nay.");
  const labels = new Set(chosen.flatMap(c => [c.code, ...(c.learning?.skills ?? [])]));
  const skills = new Set(courses.flatMap(c => [...(c.learning?.skills ?? []), ...(c.learning?.requires ?? [])]));
  if (!labels.has(settings.goal) || settings.known.some(s => !skills.has(s)))
    throw new HttpError(400, "INVALID_GOAL", "Hãy chọn khóa hoặc kỹ năng trong danh mục.");
  const preview = schedule(settings, courses, from, days, true);
  const signature = createHash("sha256").update(JSON.stringify([account, today, settings, command.version,
    chosen.map(c => [c.id, c.version, c.expiresAt, c.lessons.map(l => [l.id, l.done])]),
    preview.days.map(d => [d.day, d.items.map(key)])])).digest("hex");
  if (command.kind === "preview") return { ...week(preview, today), preview: signature };
  if (signature !== command.preview) throw stale();
  const targets: Record<string, string[]> = {};
  for (const c of chosen) targets[c.id] = c.lessons.filter(l => l.done).map(() => from);
  for (const i of days.at(-1)?.items ?? []) if (!i.done && !i.exempt && targets[i.courseId]) targets[i.courseId].push(today);
  for (const d of preview.days) for (const i of d.items) if (i.kind !== "review") targets[i.courseId].push(d.day);
  const version = command.version + 1;
  const grants = courses.filter(c => chosen.includes(c) || days.at(-1)?.items.some(i => i.courseId === c.id)).map(c => c.grant);
  const { rows: [row] } = await client.query<{ id: string }>(`INSERT INTO study_plans
    (account_id,version,settings,grants,targets,next_day,dataset) VALUES($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT(account_id) DO UPDATE SET version=$2,settings=$3,grants=$4,targets=$5,paused=false,
      updated_at=clock_timestamp() RETURNING id`, [account, version, settings, JSON.stringify(grants), targets, shift(today), process.env.INSIGHTS_DATASET === "synthetic" ? "synthetic" : "live"]);
  state.plan = { id: row.id, settings, grants, version, targets, paused: false, next: shift(today) };
  if (!plan) {
    const day = newDay(state.plan, today, courses, []);
    day.items = preview.days.find(d => d.day === today)?.items ?? [];
    await saveDay(client, account, day);
    days.push(day);
  }
  await event(client, state, "plan", { planId: row.id, preview: signature, before: plan?.settings, settings, from, grants,
    timezone: "Asia/Ho_Chi_Minh", reason: plan ? "edit" : "create", finish: preview.finish, days: preview.days }, { source: "student" });
}

async function reminder(client: PoolClient, state: State, command: StudyCommand): Promise<StudyView["reminder"]> {
  const { account, plan, today, days, courses } = state;
  const current = days.at(-1);
  if (!plan || !current || current.day !== today || plan.paused || !plan.settings.reminder) return;
  const missing = valid(current).filter(i => !i.done);
  if (!missing.length) return;
  const { rows } = await client.query<{ id: string; kind: string; choice?: string }>(
    "SELECT id,kind,payload->>'choice' AS choice FROM study_events WHERE account_id=$1 AND day=$2 AND kind IN ('reminder','response') ORDER BY seq DESC",
    [account, today]);
  const last = rows[0];
  if (last?.choice === "later") return "later";
  if (last?.choice === "hide") return;
  const active = "active" in command && command.active;
  const first = missing[0], course = courses.find(c => c.id === first.courseId);
  if (!course || (missing.length === 1 && active === course.code + "/" + first.lessonId)) return;
  const due = localTime().slice(-5) >= plan.settings.reminder;
  const mode = due ? "due" : missing.length === 1 ? "last" : undefined;
  if (command.kind !== "remind" || !mode) return mode;
  if (command.day !== today) throw stale();
  const shown = rows.find(r => r.kind === "reminder");
  const reminderId = shown?.id ?? randomUUID();
  if (!shown) {
    await event(client, state, "reminder", { time: plan.settings.reminder, mode, missing: missing.length, itemId: first.id }, { id: reminderId });
  }
  if (command.choice !== "shown" && last?.choice !== command.choice) {
    await event(client, state, "response", { choice: command.choice, missing: missing.length, reminderId }, { source: "student" });
  }
  return command.choice === "later" ? "later" : command.choice === "hide" ? undefined : mode;
}

export async function study(client: PoolClient, account: string, grants: StudyGrant[], command: StudyCommand, models?: StudyModels, liveModels?: LiveCatalogModels, pool?: Pool): Promise<StudyView> {
  const state = await advance(client, account, grants);
  const { today, days, courses } = state;
  const old = state.plan;
  if (command.kind === "review") {
    const { rows: [prior] } = await client.query("SELECT kind,payload FROM study_events WHERE account_id=$1 AND id=$2", [account, command.operationId]);
    if (prior) {
      if (prior.kind !== "review_complete" || prior.payload.itemId !== command.itemId || prior.payload.completed !== command.completed) throw stale();
      command = { kind: "view" };
    }
  }
  if (command.kind === "decide") {
    const { rows: [prior] } = await client.query("SELECT status,applied_version FROM study_suggestions WHERE account_id=$1 AND id=$2", [account, command.id]);
    if (prior?.status === (command.accept ? "accepted" : "declined") && (!command.accept || prior.applied_version === old?.version)) command = { kind: "view" };
  }
  if (command.kind !== "view" && command.version !== (old?.version ?? 0)) {
    if (!old || old.version !== command.version + 1 || !["save","pause","notification"].includes(command.kind)) throw stale();
    const { rows: [previous] } = await client.query(
      "SELECT kind,payload FROM study_events WHERE account_id=$1 AND plan_version=$2 AND kind IN ('plan','pause','notification') ORDER BY seq DESC LIMIT 1",
      [account, old.version]);
    const replay = command.kind === "save" && previous?.payload.preview === command.preview ||
      command.kind === "pause" && previous?.kind === "pause" && old.paused === command.paused ||
      command.kind === "notification" && previous?.kind === "notification" && old.settings.reminder === command.reminder;
    if (!replay) throw stale();
    command = { kind: "view" };
  }
  let draft: StudyPreview | undefined;
  if (command.kind === "decide") {
    if (!old) throw stale();
    await suggestion(client, state);
    const { rows: [row] } = await client.query("SELECT suggestion,status,plan_version FROM study_suggestions WHERE account_id=$1 AND id=$2 FOR UPDATE", [account, command.id]);
    if (!row || row.status !== "pending" || row.plan_version !== old.version) throw stale();
    const proposal = row.suggestion;
    if (command.accept && proposal.kind === "pace") {
      const settings = { ...old.settings, limit: proposal.limit };
      const preview = await configure(client, state, { kind: "preview", version: old.version, settings });
      await configure(client, state, { kind: "save", version: old.version, settings, preview: preview!.preview! });
    } else if (command.accept && proposal.kind === "review") {
      const review = proposal.review;
      if (!currentStudyReview(courses, old.settings.courseIds, review)) throw denied();
      const { rows: [queued] } = await client.query("INSERT INTO study_reviews(account_id,course_id,lesson_id,after_day,suggestion_id) VALUES($1,$2,$3,$4,$5) RETURNING id",
        [account, review.courseId, review.lessonId, shift(today), command.id]);
      const course = courses.find(c => c.id === review.courseId)!;
      (course.reviews ??= []).push({ id: queued.id, lessonId: review.lessonId, after: shift(today) });
      await client.query("UPDATE study_plans SET version=version+1 WHERE account_id=$1", [account]);
      old.version++;
    }
    await client.query("UPDATE study_suggestions SET status=$3,decided_at=clock_timestamp(),applied_version=$4 WHERE account_id=$1 AND id=$2",
      [account, command.id, command.accept ? "accepted" : "declined", state.plan?.version]);
    await event(client, state, "suggestion_decision", { id: command.id, accept: command.accept, appliedVersion: state.plan?.version }, { source: "student" });
  } else if (command.kind === "review") {
    const current = days.at(-1), item = current?.items.find(i => i.id === command.itemId && i.kind === "review" && !i.exempt);
    if (!current || current.closed || !item?.reviewId) throw stale();
    const { rows: [review] } = await client.query<{ courseId: string; lessonId: string; skill: string }>(
      `SELECT r.course_id AS "courseId",r.lesson_id AS "lessonId",s.suggestion->'review'->>'skill' AS skill
      FROM study_reviews r JOIN study_suggestions s ON s.id=r.suggestion_id AND s.account_id=r.account_id
      WHERE r.account_id=$1 AND r.id=$2 AND r.course_id=$3 AND r.lesson_id=$4`,
      [account, item.reviewId, item.courseId, item.lessonId]);
    if (!currentStudyReview(courses, old?.settings.courseIds ?? [], review)) throw denied();
    item.done = command.completed;
    await saveDay(client, account, current);
    await client.query("UPDATE study_reviews SET completed=$3 WHERE account_id=$1 AND id=$2", [account, item.reviewId, command.completed]);
    const course = courses.find(c => c.id === item.courseId)!;
    course.reviews = course.reviews?.filter(r => r.id !== item.reviewId) ?? [];
    if (!command.completed) course.reviews.push({ id: item.reviewId, lessonId: item.lessonId, after: today });
    await client.query("UPDATE study_plans SET version=version+1 WHERE account_id=$1", [account]);
    state.plan!.version++;
    await event(client, state, "review_complete", { itemId: item.id, completed: command.completed }, { id: command.operationId, source: "student", course: item.courseId, lesson: item.lessonId });
  } else if (command.kind === "save" || command.kind === "preview") {
    draft = await configure(client, state, command);
  } else if (command.kind === "pause" || command.kind === "notification") {
    if (!old) throw stale();
    const before = { paused: old.paused, reminder: old.settings.reminder };
    if (command.kind === "pause") {
      old.paused = command.paused;
      const day = days.at(-1)!;
      day.paused = command.paused;
      await saveDay(client, account, day);
    } else old.settings.reminder = command.reminder;
    await client.query("UPDATE study_plans SET version=version+1,paused=$2,settings=$3,updated_at=clock_timestamp() WHERE account_id=$1",
      [account, old.paused, old.settings]);
    old.version++;
    await event(client, state, command.kind, { before, paused: old.paused, reminder: old.settings.reminder }, { source: "student" });
  }
  const proposed = await suggestion(client, state);
  const { plan } = state;
  const notice = await reminder(client, state, command);
  const forecast = plan && !plan.paused ? schedule(plan.settings, courses, shift(today), days, notice !== "later") : undefined;
  if (forecast && !forecast.total && valid(days.at(-1)!).some(i => !i.done)) forecast.finish = today;
  const recent = days.filter(d => d.closed && valid(d).length).slice(-2);
  const support = !plan?.paused && recent.length === 2 && recent.every(d => valid(d).some(i => !i.done)) &&
    recent.some(d => valid(d).some(i => !i.done && courses.some(c => c.id === i.courseId &&
      (i.kind === "review" ? c.reviews?.some(r => r.id === i.reviewId) : c.lessons.some(l => l.id === i.lessonId && !l.done)))));
  return {
    guidance: await studyGuidance(state, proposed, notice, models, liveModels, pool),
    today, days: days.slice(-30), draft, reminder: notice, support, forecast: forecast && week(forecast, today),
    settings: plan?.settings, version: plan?.version ?? 0, paused: !!plan?.paused, suggestion: proposed,
    courses: courses.filter(c => c.lessons.length).map(({ id, code, name, lessons, expiresAt, learning }) =>
      ({ id, code, name, lessons, expiresAt, learning })),
  };
}
