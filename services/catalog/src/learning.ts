import type { Express, RequestHandler } from "express";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { allowRoles } from "@spacex/auth";
import { HttpError, requireServiceSecret } from "@spacex/http";
import {
  CurriculumInput, LearningUpdate, hasManagedLearning, pythonCourseCode, pythonLegacyLessons,
  type Curriculum, type CurriculumModule, type LearningChange, type LearningProgress,
} from "@spacex/contracts";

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

async function transaction<T>(pool: Pool, run: (client: PoolClient) => Promise<T>) {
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

export function registerLearningRoutes(app: Express, pool: Pool, secret = process.env.CATALOG_LEARNING_SECRET) {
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
    const { version, change } = LearningUpdate.parse(req.body);
    const serialized = JSON.stringify(change);
    const data = await transaction(pool, async client => {
      const code = await course(client, courseId);
      const { rows: [curriculum] } = await client.query<{ published_modules: CurriculumModule[] }>(
        "SELECT published_modules FROM course_curricula WHERE course_id=$1 FOR SHARE", [courseId]);
      await client.query("INSERT INTO course_learning_progress(course_id,account_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [courseId, accountId]);
      const { rows: [row] } = await client.query<{ progress: LearningProgress; version: number; replay: boolean }>(
        "SELECT progress,version,(last_change=$3::jsonb) AS replay FROM course_learning_progress WHERE course_id=$1 AND account_id=$2 FOR UPDATE",
        [courseId, accountId, serialized]);
      const replay = version + 1 === row.version && row.replay;
      if (!replay && row.version !== version) throw stale();
      const progress = progressAfter({ ...row.progress, version }, change, curriculum?.published_modules ?? [], code === pythonCourseCode);
      if (replay) return { ...row.progress, version: row.version };
      await client.query("UPDATE course_learning_progress SET version=version+1,progress=$3,last_change=$4 WHERE course_id=$1 AND account_id=$2",
        [courseId, accountId, JSON.stringify(progress), serialized]);
      return { ...progress, version: version + 1 };
    });
    res.json({ data });
  });
}
