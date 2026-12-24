import type { PoolClient } from "pg";
import { HttpError } from "@spacex/http";
import type { StudyDay, StudySuggestion } from "@spacex/contracts";
import type { State } from "./study-days.js";
import { schedule, shift, valid, type Course } from "./study-schedule.js";

type Choice = Pick<StudySuggestion, "kind" | "reason" | "limit" | "review" | "evidence" | "attempts">;
// A review is useful only while its exact completed lesson still teaches the skill.
export function mappedStudyReviewLesson(course: Pick<Course, "learning" | "lessons">, skill: string, lessonId?: string) {
  if (!skill || (course.learning?.skills && !course.learning.skills.includes(skill))) return;
  return course.lessons.find(l => (lessonId === undefined || l.id === lessonId) && l.done && l.skills?.includes(skill));
}

export function currentStudyReview(courses: Course[], selected: readonly string[], review: StudySuggestion["review"]) {
  if (!review || !selected.includes(review.courseId)) return false;
  const course = courses.find(c => c.id === review.courseId);
  return !!course && !!mappedStudyReviewLesson(course, review.skill, review.lessonId);
}

export function paceRule(days: StudyDay[], limit: number, remaining: number, hasDebt = true): Choice | undefined {
  if (!remaining) return;
  const recent = days.filter(d => d.closed && !d.paused && valid(d).length).slice(-7);
  const planned = recent.reduce((n, d) => n + valid(d).length, 0);
  const done = recent.reduce((n, d) => n + valid(d).filter(i => i.done).length, 0);
  const evidence = { days: recent.length, planned, done, rate: planned ? done / planned : null };
  const missed = recent.slice(-2);
  const support = hasDebt && remaining > 0 && missed.length === 2 && missed.every(d => valid(d).some(i => !i.done));
  if (!support && recent.length < 5) return;
  if (support || done / planned < 0.7) {
    const average = support ? Math.ceil(missed.reduce((n, d) => n + valid(d).filter(i => i.done).length, 0) / 2) : Math.ceil(done / recent.length);
    if (!average) return { kind: "availability", reason: "Bạn chưa hoàn thành bài trong kỳ này. Hãy chọn lại ngày rảnh hoặc tạm dừng lịch.", evidence };
    if (average < limit) return { kind: "pace", limit: average, evidence,
      reason: support ? "Hai ngày học liên tiếp còn bài chưa xong. Thử nhịp gần với số bài bạn đã hoàn thành." : "Tỷ lệ đúng lịch dưới 70%. Thử nhịp gần với số bài đã hoàn thành trung bình." };
    return;
  }
  if (done / planned >= 0.9 && !hasDebt && remaining > limit)
    return { kind: "pace", limit: limit + 1, evidence, reason: "Bạn hoàn thành ít nhất 90% mục tiêu và không còn bài thiếu. Có thể thử tăng một bài mỗi ngày." };
}

export async function suggestion(client: PoolClient, state: State): Promise<StudySuggestion | undefined> {
  const { plan, account, today, courses, days } = state;
  if (!plan || plan.paused) return;
  const { rows: [mode] } = await client.query(`SELECT seq,coalesce(payload->>'from',day::text) AS start FROM study_events
    WHERE account_id=$1 AND kind IN ('plan','pause') ORDER BY seq DESC LIMIT 1`, [account]);
  const history = days.filter(d => d.day >= (mode?.start ?? plan.settings.start) && d.closed && valid(d).length);
  const period = `${mode?.seq ?? plan.version}/${Math.floor(Math.max(0, history.length - 1) / 7)}`;
  await client.query("UPDATE study_suggestions SET status='expired',decided_at=clock_timestamp() WHERE account_id=$1 AND status='pending' AND (plan_version<>$2 OR (source='rule' AND period<>$3))", [account, plan.version, period]);
  const { rows: [pending] } = await client.query("SELECT id,suggestion,plan_version FROM study_suggestions WHERE account_id=$1 AND status='pending' ORDER BY created_at DESC LIMIT 1", [account]);
  await recordSuggestionOutcomes(client, state);
  if (pending && (pending.suggestion.kind !== "review" ||
      currentStudyReview(courses, plan.settings.courseIds, pending.suggestion.review))) return { ...pending.suggestion, id: pending.id, version: pending.plan_version };
  if ((await client.query("SELECT 1 FROM study_suggestions WHERE account_id=$1 AND period=$2", [account, period])).rowCount) return;
  const remaining = courses.filter(c => plan.settings.courseIds.includes(c.id)).reduce((n, c) => n + c.lessons.filter(l => !l.done).length, 0);
  const hasDebt = history.some(d => valid(d).some(i => !i.done && courses.some(c => c.id === i.courseId &&
    (i.kind === "review" ? c.reviews?.some(r => r.id === i.reviewId) : c.lessons.some(l => l.id === i.lessonId && !l.done)))));
  const pace = paceRule(history, plan.settings.limit, remaining, hasDebt);
  const support = hasDebt && history.length >= 2 && history.slice(-2).every(d => valid(d).some(i => !i.done));
  let choice = support ? pace : undefined;
  if (!choice) {
    const { rows: attempts } = await client.query(`SELECT id,course_id,payload FROM study_events WHERE account_id=$1 AND kind='quiz'
      AND received_at>=($2::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') ORDER BY seq DESC`, [account, mode?.start ?? today]);
    for (const c of courses.filter(c => plan.settings.courseIds.includes(c.id))) {
      const pair = attempts.filter(a => a.course_id === c.id).slice(0, 2);
      if (pair.length < 2) continue;
      type Answer = { skill?: string; correct: boolean };
      const wrong = pair.map(a => (a.payload.questions as Answer[]).filter(q => !q.correct && q.skill).map(q => q.skill!));
      const skill = wrong[0].find(s => wrong[1].includes(s));
      const lesson = skill && mappedStudyReviewLesson(c, skill);
      if (!lesson) continue;
      choice = { kind: "review", review: { courseId: c.id, lessonId: lesson.id, skill: skill! },
        attempts: pair.map(a => a.id),
        reason: `Hai lần quiz gần nhất đều có câu sai ở kỹ năng ${skill}. Bạn có thể ôn lại “${lesson.title}”.`,
        evidence: { days: history.length, planned: 0, done: 0, rate: null } };
      break;
    }
  }
  choice ??= pace;
  if (!choice) return;
  return storeSuggestion(client, state, choice, period, "rule");
}

export async function storeSuggestion(client: PoolClient, state: State, choice: Choice, period: string,
  source: "rule" | "admin", actor?: string): Promise<StudySuggestion> {
  const { plan, courses, today, days, account } = state;
  if (!plan) throw new HttpError(409, "PLAN_CHANGED", "Học viên chưa có lịch tự học.");
  const before = schedule(plan.settings, courses, shift(today), days, false).finish;
  const after = choice.limit ? schedule({ ...plan.settings, limit: choice.limit }, courses, shift(today), days, false).finish : before;
  const data = { ...choice, source, period, before, after, version: plan.version };
  const { rows: [row] } = await client.query(`INSERT INTO study_suggestions(account_id,period,plan_version,source,suggestion)
    VALUES($1,$2,$3,$4,$5) RETURNING id`, [account, period, plan.version, source, data]);
  await client.query(`INSERT INTO study_events(account_id,kind,day,plan_version,payload,source)
    VALUES($1,'suggestion',$2,$3,$4,$5)`, [account, today, plan.version,
      { ...data, id: row.id, algorithm: "study-rules-v1", actor }, source]);
  return { ...data, id: row.id };
}

export async function recordSuggestionOutcomes(client: PoolClient, state: State) {
  const { rows } = await client.query("SELECT id,decided_at FROM study_suggestions WHERE account_id=$1 AND status='accepted' AND outcome IS NULL", [state.account]);
  for (const row of rows) {
    const from = new Date(row.decided_at.getTime() + 7 * 3600000).toISOString().slice(0, 10);
    const days = state.days.filter(d => d.closed && d.day > from && valid(d).length).slice(0, 7);
    if (days.length < 7) continue;
    const planned = days.reduce((n, d) => n + valid(d).length, 0), done = days.reduce((n, d) => n + valid(d).filter(i => i.done).length, 0);
    const { rows: [counts] } = await client.query(`SELECT count(DISTINCT (course_id,lesson_id)) FILTER(WHERE kind='complete' AND payload->'change'->>'completed'='true')::int AS unique,
      count(*) FILTER(WHERE kind='reminder')::int AS reminders,count(*) FILTER(WHERE kind='response' AND payload->>'choice'='hide')::int AS hidden
      FROM study_events WHERE account_id=$1 AND day=ANY($2::date[])`, [state.account, days.map(d => d.day)]);
    await client.query("UPDATE study_suggestions SET outcome=$2 WHERE id=$1", [row.id, { days: days.map(d => d.day), planned, done, rate: done / planned, ...counts }]);
  }
}
