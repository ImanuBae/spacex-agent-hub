import type { Express, RequestHandler } from "express";
import type { Pool } from "pg";
import { z } from "zod";
import { allowRoles } from "@spacex/auth";
import { HttpError, requireServiceSecret } from "@spacex/http";
import {
  CurriculumInput, LearningUpdate, StudyActivity, StudyCommand, StudyGrant, hasManagedLearning, pythonCourseCode, pythonLegacyLessons,
  type Curriculum, type CurriculumModule, type LearningChange, type LearningProgress,
} from "@spacex/contracts";

import { advance, event, lock, recordCompletion, saveDay, transaction } from "./study-days.js";
import { study } from "./study.js";
import type { StudyModels } from "./study-guidance.js";
import type { LiveCatalogModels } from "./live-ml.js";
import { localTime, overlapSeconds } from "./study-schedule.js";

function publication(modules: CurriculumModule[]) {
  return modules.filter(module => module.published).map(module => ({
    ...module, lessons: module.lessons.filter(lesson => lesson.published).map(lesson => ({
      ...lesson, materials: lesson.materials.filter(material => material.published),
    })),
  }));
}

const legacyIds = new Set<string>(pythonLegacyLessons);
const notFound = () => new HttpError(404, "NOT_FOUND", "Không tìm thấy bài học hoặc giáo trình.");
const stale = () => new HttpError(409, "LEARNING_VERSION_CHANGED", "Dữ liệu đã thay đổi. Tải phiên bản mới rồi thử lại.");

function progressAfter(progress: LearningProgress, change: LearningChange, modules: CurriculumModule[], legacy: boolean) {
  const now = Date.now();
  const lessonId = change.kind === "import" ? change.last : change.lessonId;
  const lesson = modules.flatMap(module => module.lessons).find(item => item.id === lessonId);
  if (!lesson && !(legacy && legacyIds.has(lessonId))) throw notFound();
  if (change.kind === "import") {
    if (!legacy) throw notFound();
    if (progress.version !== 0) throw stale();
    return {
      last: change.last, at: now,
      lessons: Object.fromEntries(change.completed.map(({ id, at }) => [id, { completed: true, completedAt: Math.min(at ?? now, now) }])),
    };
  }
  const { last, at, lessons } = progress;
  if (change.kind === "open") return { last: lessonId, at: now, lessons };
  const previous = lessons[lessonId];
  if (change.kind === "video") {
    if (!lesson?.materials.some(item => item.id === change.mediaId && item.kind === "video")) throw notFound();
    const { mediaId, seconds } = change;
    return { last, at, lessons: { ...lessons, [lessonId]: { ...previous, mediaId, seconds } } };
  }
  return { last, at, lessons: { ...lessons, [lessonId]: {
    ...previous, completed: change.completed, completedAt: change.completed ? previous?.completedAt ?? now : undefined,
  } } };
}

export function registerLearningRoutes(app: Express, pool: Pool, secret = process.env.CATALOG_LEARNING_SECRET, models?: StudyModels, liveModels?: LiveCatalogModels) {
  const catalogue = "/api/v1/courses/:courseId/curriculum";
  const learner = "/internal/learning/:courseId/:accountId";
  const director = allowRoles("center_director");
  const id = z.uuid();
  const empty: LearningProgress = { version: 0, lessons: {} };
  const internal: RequestHandler = (req, res, next) => {
    requireServiceSecret(secret, req.get("x-catalog-learning-secret"));
    res.set("cache-control", "no-store");
    next();
  };
  async function course(client: Pick<Pool, "query">, courseId: string) {
    const { rows: [row] } = await client.query<{ code: string }>("SELECT code FROM courses WHERE id=$1", [courseId]);
    if (!row || !hasManagedLearning(row.code)) throw notFound();
    return row.code;
  }

  app.post("/internal/study/:accountId", internal, async (req, res) => {
    const account = id.parse(req.params.accountId);
    const { grants, command } = z.strictObject({ grants: z.array(StudyGrant), command: StudyCommand }).parse(req.body);
    const data = await transaction(pool, async client => {
      await lock(client, account);
      return study(client, account, grants, command, models, liveModels, pool);
    });
    res.json({ data });
  });

  app.post(learner + "/quiz", internal, async (req, res) => {
    const courseId = id.parse(req.params.courseId), accountId = id.parse(req.params.accountId);
    const input = z.strictObject({
      attempt: id, quizId: z.literal("python-practice"), version: z.int().positive(),
      renderRevision: z.string().regex(/^[a-f0-9]{64}$/).optional(),
      questions: z.array(z.strictObject({ id: z.string().max(60), skill: z.string().max(80).optional(), correct: z.boolean() })).min(1).max(100),
    }).parse(req.body);
    if (await course(pool, courseId) !== pythonCourseCode) throw notFound();
    const payload = { ...input, score: input.questions.filter(q => q.correct).length, total: input.questions.length };
    const row = await transaction(pool, async client => {
      await lock(client, accountId);
      await advance(client, accountId);
      const args = [accountId, courseId, input.attempt, payload];
      const { rows: [inserted] } = await client.query(`INSERT INTO study_events(account_id,course_id,id,kind,payload)
      VALUES($1,$2,$3,'quiz',$4) ON CONFLICT(account_id,id) DO NOTHING RETURNING payload`, args);
      if (inserted) return inserted;
      const { rows: [replay] } = await client.query(`SELECT payload FROM study_events
      WHERE account_id=$1 AND course_id=$2 AND id=$3 AND kind='quiz' AND payload=$4::jsonb`, args);
      if (!replay) throw stale();
      return replay;
    });
    res.json({ data: row.payload });
  });

  app.post(learner + "/activity", internal, async (req, res) => {
    const courseId = id.parse(req.params.courseId), account = id.parse(req.params.accountId);
    const { operationId, sessionId, lessonId, seconds } = StudyActivity.parse(req.body);
    await transaction(pool, async client => {
      await lock(client, account);
      const { rows: [opened] } = await client.query(`SELECT received_at FROM study_events WHERE account_id=$1
        AND course_id=$2 AND lesson_id=$3 AND session_id=$4 AND kind IN ('open','import','activity') ORDER BY seq DESC LIMIT 1`,
      [account, courseId, lessonId, sessionId]);
      if (!opened) throw notFound();
      const end = Date.now(), today = localTime(end).slice(0, 10);
      const start = Math.max(end - seconds * 1000, opened.received_at.getTime(), Date.parse(today + "T00:00:00+07:00"));
      const { rows } = await client.query(`SELECT payload FROM study_events WHERE account_id=$1 AND day=$2 AND kind='activity'
        AND (payload->>'end')::bigint > $3`, [account, today, start]);
      const previous: [number, number][] = rows.map(r => [r.payload.start, r.payload.end]);
      const unique = overlapSeconds([...previous, [start, end]]) - overlapSeconds(previous);
      await client.query(`INSERT INTO study_events(account_id,course_id,lesson_id,session_id,id,kind,payload,day)
        VALUES($1,$2,$3,$4,$5,'activity',$6,$7) ON CONFLICT(account_id,id) DO NOTHING`,
      [account, courseId, lessonId, sessionId, operationId, { start, end, seconds: unique, quality: "estimated" }, today]);
    });
    res.status(204).end();
  });

  app.get(catalogue, director, async (req, res) => {
    const courseId = id.parse(req.params.courseId);
    await course(pool, courseId);
    const { rows } = await pool.query<Curriculum>(
      'SELECT version,modules,published_version AS "publishedVersion" FROM course_curricula WHERE course_id=$1', [courseId]);
    res.json({ data: rows[0] ?? { version: 0, modules: [], publishedVersion: null } });
  });
  app.put(catalogue, director, async (req, res) => {
    const courseId = id.parse(req.params.courseId);
    const { version, modules, publish } = CurriculumInput.parse(req.body);
    if (!secret || Buffer.byteLength(secret) < 32) throw new HttpError(503, "LEARNING_NOT_CONFIGURED", "Chưa cấu hình giáo trình trên máy chủ.");
    const data = await transaction(pool, async client => {
      await course(client, courseId);
      await client.query("INSERT INTO course_curricula(course_id) VALUES($1) ON CONFLICT DO NOTHING", [courseId]);
      const { rows } = await client.query<Curriculum>(
        'UPDATE course_curricula SET version=version+1, modules=$3, published_version=CASE WHEN $4 THEN version+1 ELSE published_version END, ' +
        'published_modules=CASE WHEN $4 THEN $5 ELSE published_modules END WHERE course_id=$1 AND version=$2 ' +
        'RETURNING version,modules,published_version AS "publishedVersion"',
        [courseId, version, JSON.stringify(modules), publish, JSON.stringify(publish ? publication(modules) : [])]);
      if (!rows[0]) throw stale();
      return rows[0];
    });
    res.json({ data });
  });

  app.get(learner, internal, async (req, res) => {
    const courseId = id.parse(req.params.courseId), accountId = id.parse(req.params.accountId);
    const { rows: [row] } = await pool.query<{ code: string; modules: CurriculumModule[] | null; progress: LearningProgress | null; version: number | null }>(
      "SELECT s.code,c.published_modules AS modules,p.progress,p.version FROM courses s LEFT JOIN course_curricula c ON c.course_id=s.id " +
      "LEFT JOIN course_learning_progress p ON p.course_id=s.id AND p.account_id=$2 WHERE s.id=$1", [courseId, accountId]);
    if (!row || !hasManagedLearning(row.code)) throw notFound();
    res.json({ data: { modules: row.modules ?? [], progress: row.progress ? { ...row.progress, version: row.version } : empty } });
  });
  app.put(learner, internal, async (req, res) => {
    const courseId = id.parse(req.params.courseId), accountId = id.parse(req.params.accountId);
    const { version, change, operationId, sessionId } = LearningUpdate.parse(req.body);
    const serialized = JSON.stringify(change);
    const data = await transaction(pool, async client => {
      await lock(client, accountId);
      const code = await course(client, courseId);
      if (operationId) {
        const { rows: [old] } = await client.query(`SELECT payload, course_id=$3 AND payload->'change'=$4::jsonb AS matches
          FROM study_events WHERE account_id=$1 AND id=$2`, [accountId, operationId, courseId, serialized]);
        if (old) {
          if (!old.matches || old.payload.version !== version) throw stale();
          return old.payload.result;
        }
      }
      const { rows: [curriculum] } = await client.query<{ published_modules: CurriculumModule[] }>(
        "SELECT published_modules FROM course_curricula WHERE course_id=$1 FOR SHARE", [courseId]);
      await client.query("INSERT INTO course_learning_progress(course_id,account_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [courseId, accountId]);
      const { rows: [row] } = await client.query<{ progress: LearningProgress; version: number; replay: boolean }>(
        "SELECT progress,version,(last_change=$3::jsonb) AS replay FROM course_learning_progress WHERE course_id=$1 AND account_id=$2 FOR UPDATE",
        [courseId, accountId, serialized]);
      const replay = !operationId && version + 1 === row.version && row.replay;
      if (!replay && row.version !== version) throw stale();
      const progress = progressAfter({ ...row.progress, version }, change, curriculum?.published_modules ?? [], code === pythonCourseCode);
      if (replay) return { ...row.progress, version: row.version };
      const state = await advance(client, accountId);
      const current = state.days.at(-1);
      if (change.kind === "import" && current) {
        for (const item of current.items) {
          if (!item.exempt && item.courseId === courseId && change.completed.some(c => c.id === item.lessonId))
            item.exempt = "imported";
        }
        await saveDay(client, accountId, current);
      }
      const lesson = change.kind === "import" ? change.last : change.lessonId;
      const itemId = change.kind === "complete" && !!row.progress.lessons[lesson]?.completed !== change.completed
        ? await recordCompletion(client, state, { courseId, lessonId: lesson }, change.completed)
        : state.days.at(-1)?.items.find(i => i.courseId === courseId && i.lessonId === lesson)?.id;
      const result = { ...progress, version: version + 1 };
      await event(client, state, change.kind, { version, change, itemId, result: operationId ? result : undefined },
        { course: courseId, lesson, session: sessionId, id: operationId, source: change.kind === "import" ? "device" : "student" });
      await client.query("UPDATE course_learning_progress SET version=version+1,progress=$3,last_change=$4 WHERE course_id=$1 AND account_id=$2",
        [courseId, accountId, JSON.stringify(progress), serialized]);
      return result;
    });
    res.json({ data });
  });
}
