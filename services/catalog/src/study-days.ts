import type { Pool, PoolClient } from "pg";
import { HttpError } from "@spacex/http";
import {
  hasManagedLearning, pythonCourseCode, pythonLegacyLessons, pythonLessonTitles,
  type CurriculumModule, type LearningProgress, type StudyDay, type StudyGrant, type StudySettings,
} from "@spacex/contracts";
import { key, localTime, schedule, shift, type Course, type Ref } from "./study-schedule.js";
import { mappedStudyReviewLesson, recordSuggestionOutcomes } from "./study-rules.js";

export type Plan = {
  dataset?: "live" | "synthetic";
  id: string; version: number; settings: StudySettings; paused: boolean; grants: StudyGrant[];
  targets: Record<string, string[]>; next: string;
};
export type State = { plan?: Plan; days: StudyDay[]; courses: Course[]; today: string; account: string };

export async function transaction<T>(pool: Pool, run: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

export async function lock(client: PoolClient, account: string) {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 6006))", [account]);
}

export async function event(client: PoolClient, state: State, kind: string, payload: object,
  options: { id?: string; course?: string; lesson?: string; session?: string; source?: string; day?: string } = {}) {
  const { id, course, lesson, session, source, day } = options;
  await client.query(`INSERT INTO study_events
    (account_id,kind,day,plan_version,payload,id,course_id,lesson_id,session_id,source)
    VALUES ($1,$2,$3,$4,$5,coalesce($6,gen_random_uuid()),$7,$8,$9,$10)`,
  [state.account, kind, day ?? state.today, state.plan?.version, payload, id, course, lesson, session, source ?? "server"]);
}

async function loadCourses(client: PoolClient, account: string, grants: StudyGrant[], asOf?: string) {
  if (!grants.length) return [];
  const { rows } = await client.query<Pick<Course, "id" | "code" | "name" | "learning" | "version"> & {
    level: string; modules: CurriculumModule[]; progress: LearningProgress | null;
  }>(`SELECT s.id,s.code,s.name,s.learning,s.level,coalesce(c.version,0) AS version,c.modules,p.progress
    FROM courses s LEFT JOIN LATERAL (
      SELECT published_version AS version,published_modules AS modules FROM course_curricula
        WHERE course_id=s.id AND $3::timestamptz IS NULL
      UNION ALL (SELECT version,outline->'modules' FROM study_curricula WHERE course_id=s.id
        AND published_at <= $3 ORDER BY version DESC LIMIT 1)
    ) c ON true LEFT JOIN course_learning_progress p ON p.course_id=s.id AND p.account_id=$1
    WHERE s.id=ANY($2::uuid[]) ORDER BY s.name,s.id`, [account, grants.map(g => g.courseId), asOf]);
  const courses: Course[] = [];
  for (const { modules, progress, level, ...c } of rows) {
    if (!hasManagedLearning(c.code)) continue;
    const grant = grants.find(g => g.courseId === c.id)!;
    const legacy = c.code === pythonCourseCode ? pythonLegacyLessons.map(id => ({ id, title: pythonLessonTitles[id] })) : [];
    const legacySkills: Record<string, string[]> = { lists: ["python.list.index"], loops: ["python.condition"], csv: ["python.csv"] };
    const lessons = [...legacy.map(l => ({ ...l, skills: legacySkills[l.id] })), ...(modules ?? []).flatMap(m => m.lessons)].map(({ id, title, skills }) =>
      ({ id, title, skills, done: !!progress?.lessons[id]?.completed }));
    const { rows } = await client.query<{ id: string; lessonId: string; after: string; skill: string | null }>(
      `SELECT r.id,r.lesson_id AS "lessonId",r.after_day::text AS after,s.suggestion->'review'->>'skill' AS skill
      FROM study_reviews r JOIN study_suggestions s ON s.id=r.suggestion_id AND s.account_id=r.account_id
      WHERE r.account_id=$1 AND r.course_id=$2 AND r.completed=false`, [account, c.id]);
    // Historical rollover is not retroactively evaluated against today's skill metadata.
    const reviews = (asOf ? rows : rows.filter(r => r.skill && mappedStudyReviewLesson({ ...c, lessons }, r.skill, r.lessonId)))
      .map(({ id, lessonId, after }) => ({ id, lessonId, after }));
    const videoSeconds = new Map<string, number>();
    const lessonMeta: NonNullable<Course["lessonMeta"]> = new Map();
    const difficulty = ["beginner", "intermediate", "advanced"].indexOf(level) + 1;
    for (const m of modules ?? []) for (const lesson of m.lessons) {
      if (!asOf && difficulty && m.published && lesson.published && lesson.body?.trim()) {
        lessonMeta.set(lesson.id, {
          words: lesson.body.trim().split(/\s+/u).length,
          links: lesson.materials.filter(media => media.published && media.kind === "link").length,
          difficulty,
        });
      }
      const seconds = lesson.materials?.find(media => media.kind === "video" && media.published)?.durationSeconds;
      if (m.published && lesson.published && seconds && seconds > 0 && seconds <= 86400) videoSeconds.set(lesson.id, seconds);
    }
    courses.push({ ...c, lessons, grant, reviews, videoSeconds, lessonMeta, expiresAt: grant.expiresAt });
  }
  return courses;
}

export async function saveDay(client: PoolClient, account: string, day: StudyDay) {
  await client.query(`INSERT INTO study_days(account_id,day,result) VALUES($1,$2,$3)
    ON CONFLICT(account_id,day) DO UPDATE SET result=excluded.result WHERE study_days.result->>'closed'='false'`,
  [account, day.day, day]);
}

function reconcile(day: StudyDay, courses: Course[], selected?: readonly string[]) {
  for (const item of day.items) {
    if (item.exempt || item.done) continue;
    const course = courses.find(c => c.id === item.courseId);
    if (!course) item.exempt = "access";
    else if (!course.lessons.some(l => l.id === item.lessonId)) item.exempt = "removed";
    else if (selected && item.kind === "review" &&
      (!selected.includes(course.id) || !course.reviews?.some(r => r.id === item.reviewId && r.lessonId === item.lessonId)))
      item.exempt = "removed";
  }
  for (const c of courses) {
    if (day.cumulative[c.id]) day.cumulative[c.id].actual = c.lessons.filter(l => l.done).length;
  }
}

export function newDay(plan: Plan, day: string, courses: Course[], history: StudyDay[]): StudyDay {
  const { settings, paused, targets, version } = plan;
  const batch = !paused && day >= settings.start && settings.weekdays.includes(new Date(day).getUTCDay())
    ? schedule(settings, courses, day, history, false, true).days[0] : undefined;
  const cumulative = Object.fromEntries(courses.filter(c => settings.courseIds.includes(c.id)).map(c =>
    [c.id, { target: targets[c.id]?.filter(d => d <= day).length ?? 0, actual: c.lessons.filter(l => l.done).length }]));
  return { day, paused, version, closed: false, cumulative, items: batch?.day === day ? batch.items : [], extra: [] };
}

// Every progress mutation advances the account before writing. A delayed worker can therefore
// use the last saved progress for intervening days, even when no browser was open.
export async function advance(client: PoolClient, account: string, fresh?: StudyGrant[]): Promise<State> {
  if ((await client.query("SELECT 1 FROM study_erased_accounts WHERE account_id=$1", [account])).rowCount)
    throw new HttpError(403, "ACCOUNT_ERASED", "Tài khoản không còn khả dụng.");
  const today = localTime().slice(0, 10);
  const { rows: [plan] } = await client.query<Plan>(
    "SELECT id,version,settings,paused,grants,targets,dataset,next_day::text AS next FROM study_plans WHERE account_id=$1", [account]);
  const grants = (fresh ?? plan?.grants ?? []).filter(g => !g.expiresAt || Date.parse(g.expiresAt) > Date.now());
  const courses = await loadCourses(client, account, grants);
  const state: State = { account, plan, today, courses, days: [] };
  if (!plan) return state;
  const { rows } = await client.query<{ result: StudyDay }>(
    "SELECT result FROM study_days WHERE account_id=$1 ORDER BY day DESC LIMIT 365", [account]);
  const days = rows.reverse().map(r => r.result);
  state.days = days;
  const last = days.at(-1);
  if (last && !last.closed && last.day === today) {
    const before = JSON.stringify(last);
    reconcile(last, courses, plan.settings.courseIds);
    if (JSON.stringify(last) !== before) await saveDay(client, account, last);
  }
  let next = plan.next;
  if (last && !last.closed && last.day < today) next = last.day;
  while (next <= today) {
    const past = next < today;
    const end = shift(next) + "T00:00:00+07:00";
    const entitled = plan.grants.filter(g => !g.expiresAt || Date.parse(g.expiresAt) >= Date.parse(end));
    const active = past ? await loadCourses(client, account, entitled, end) : courses;
    let day = days.at(-1);
    if (!day || day.day !== next) {
      const midnight = next + "T00:00:00+07:00";
      const initial = await loadCourses(client, account,
        plan.grants.filter(g => !g.expiresAt || Date.parse(g.expiresAt) > Date.parse(midnight)), midnight);
      day = newDay(plan, next, initial, days);
      days.push(day);
    }
    reconcile(day, active, past ? undefined : plan.settings.courseIds);
    if (past) {
      day.closed = true;
      const missing = day.items.filter(i => !i.exempt && !i.done).length;
      const skip = day.paused ? "paused" : !day.items.length ? "rest" : !plan.settings.reminder ? "off"
        : !missing ? "complete" : "not_displayed";
      await client.query(`INSERT INTO study_events(account_id,day,kind,plan_version,payload)
        SELECT $1,$2,'reminder_skipped',$3,$4 WHERE NOT EXISTS
        (SELECT 1 FROM study_events WHERE account_id=$1 AND day=$2 AND kind='reminder')`,
      [account, next, day.version, { skip, time: plan.settings.reminder, missing }]);
      await client.query(`INSERT INTO study_events(account_id,day,kind,plan_version,payload)
        SELECT account_id,day,'response',plan_version,jsonb_build_object('reminderId',id,'choice','none')
        FROM study_events WHERE account_id=$1 AND day=$2 AND kind='reminder'
        AND NOT EXISTS(SELECT 1 FROM study_events WHERE account_id=$1 AND day=$2 AND kind='response')`, [account, next]);
    }
    await saveDay(client, account, day);
    next = shift(next);
  }
  const selected = grants.filter(g => plan.settings.courseIds.includes(g.courseId) ||
    days.at(-1)?.items.some(item => item.courseId === g.courseId));
  if (next !== plan.next || fresh) {
    await client.query(`UPDATE study_plans SET next_day=$2,grants=$3
      WHERE account_id=$1 AND (next_day<>$2 OR grants<>$3::jsonb)`, [account, next, JSON.stringify(selected)]);
    plan.grants = selected;
    plan.next = next;
  }
  return state;
}

export async function recordCompletion(client: PoolClient, state: State, ref: Ref, completed: boolean) {
  const day = state.days.at(-1);
  if (!day || day.day !== state.today) return;
  const item = day.items.find(i => key(i) === key(ref) && !i.exempt);
  if (item?.kind === "review") {
    const count = day.cumulative[ref.courseId];
    if (count) count.actual += completed ? 1 : -1;
    await saveDay(client, state.account, day);
    return item.id;
  }
  if (item) item.done = completed;
  else {
    day.extra = day.extra.filter(i => key(i) !== key(ref));
    if (completed) day.extra.push({ ...ref, ahead: state.plan?.settings.courseIds.includes(ref.courseId) });
  }
  const count = day.cumulative[ref.courseId];
  if (count) count.actual += completed ? 1 : -1;
  await saveDay(client, state.account, day);
  return item?.id;
}

export async function rollover(pool: Pool, account?: string) {
  const { rows } = await pool.query<{ account_id: string }>(
    "SELECT account_id FROM study_plans WHERE next_day<=$1 AND ($2::uuid IS NULL OR account_id=$2) ORDER BY next_day LIMIT 100",
    [localTime().slice(0, 10), account]);
  for (const { account_id } of rows) await transaction(pool, async client => {
    await lock(client, account_id);
    const state = await advance(client, account_id);
    await recordSuggestionOutcomes(client, state);
  });
  return rows.length;
}

export async function pruneStudyHistory(pool: Pool) {
  await pool.query(`DELETE FROM study_events WHERE received_at < now() -
    CASE WHEN kind IN ('video','activity') THEN interval '90 days' ELSE interval '365 days' END`);
  await pool.query(`DELETE FROM study_days WHERE day < (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 365
    AND result->>'closed'='true'`);
  await pool.query("DELETE FROM interest_views WHERE occurred_at<now()-interval '90 days'");
  await pool.query(`DELETE FROM favorite_events e WHERE occurred_at<now()-interval '365 days'
    AND seq<>(SELECT max(seq) FROM favorite_events x WHERE x.account_id=e.account_id AND x.course_id=e.course_id
      AND x.occurred_at<now()-interval '365 days')`);
  await pool.query("DELETE FROM study_suggestions WHERE status<>'pending' AND decided_at<now()-interval '365 days'");
}
