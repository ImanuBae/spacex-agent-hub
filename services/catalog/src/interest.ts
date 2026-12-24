import type { Express, RequestHandler } from "express";
import type { Pool } from "pg";
import { z } from "zod";
import { InterestView, OfferAvailability, InsightsFilter, hasManagedLearning, isOpenCourse, type CatalogInsightsSource } from "@spacex/contracts";
import { HttpError, requireServiceSecret } from "@spacex/http";
import { lock, transaction } from "./study-days.js";

export function registerInterest(app: Express, pool: Pool, secret = process.env.CATALOG_LEARNING_SECRET) {
  const internal: RequestHandler = (req, res, next) => {
    requireServiceSecret(secret, req.get("x-catalog-learning-secret"));
    res.set("cache-control", "no-store"); next();
  };
  app.post("/internal/interest/view", internal, async (req, res) => {
    const { view, accountId, availability, dataset } = z.strictObject({
      view: InterestView, accountId: z.uuid().nullable(), availability: OfferAvailability,
      dataset: z.enum(["live", "synthetic"]),
    }).parse(req.body);
    const { rows: [offer] } = await pool.query(`SELECT c.id,c.code FROM courses c JOIN course_packages p ON p.course_id=c.id
      WHERE p.id=$1 AND p.status<>'draft' AND c.status<>'draft' AND p.effective_at<=now() AND c.effective_at<=now()`, [view.packageId]);
    if (!offer) throw new HttpError(404, "NOT_FOUND", "Không tìm thấy gói học.");
    await transaction(pool, async client => {
      if (accountId) await lock(client, accountId);
      await client.query(`INSERT INTO interest_views(id,course_id,package_id,account_id,visitor_id,session_id,source,availability,dataset)
      SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9 WHERE NOT EXISTS(SELECT 1 FROM study_erased_accounts WHERE account_id=$4)
      AND (SELECT count(*) FROM interest_views WHERE occurred_at>now()-interval '1 minute'
        AND (account_id=$4 OR visitor_id=$5))<60 ON CONFLICT DO NOTHING`,
    [view.id, offer.id, view.packageId, accountId, view.visitor, view.session, view.source,
      isOpenCourse(offer.code) ? "open" : availability, dataset]);
    });
    res.status(204).end();
  });
  app.post("/internal/interest/favorite", internal, async (req, res) => {
    const { accountId, courseId, active, dataset } = z.strictObject({
      accountId: z.uuid(), courseId: z.uuid(), active: z.boolean(), dataset: z.enum(["live", "synthetic"]),
    }).parse(req.body);
    await transaction(pool, async c => {
      await lock(c, accountId);
      const exists = await c.query("SELECT id FROM courses WHERE id=$1 AND status<>'draft' AND effective_at<=now()", [courseId]);
      if (!exists.rowCount) throw new HttpError(404, "NOT_FOUND", "Không tìm thấy khóa học.");
      if ((await c.query("SELECT 1 FROM study_erased_accounts WHERE account_id=$1", [accountId])).rowCount)
        throw new HttpError(403, "ACCOUNT_ERASED", "Tài khoản không còn khả dụng.");
      const { rows: [old] } = await c.query("SELECT active FROM course_favorites WHERE account_id=$1 AND course_id=$2", [accountId, courseId]);
      if ((old?.active ?? false) === active) return;
      await c.query(`INSERT INTO course_favorites(account_id,course_id,active,dataset) VALUES($1,$2,$3,$4)
        ON CONFLICT(account_id,course_id) DO UPDATE SET active=$3,dataset=$4,updated_at=clock_timestamp()`, [accountId, courseId, active, dataset]);
      await c.query("INSERT INTO favorite_events(account_id,course_id,active,dataset) VALUES($1,$2,$3,$4)", [accountId, courseId, active, dataset]);
    });
    res.json({ data: { active } });
  });
  app.get("/internal/interest/favorites/:accountId", internal, async (req, res) => {
    const { rows } = await pool.query("SELECT course_id FROM course_favorites WHERE account_id=$1 AND active=true", [z.uuid().parse(req.params.accountId)]);
    res.json({ data: rows.map(r => r.course_id) });
  });
  app.post("/internal/insights/source", internal, async (req, res) => {
    const f = InsightsFilter.parse(req.body);
    const params = [f.start, f.end, f.dataset];
    const [started, courses, packages, views, favorites, activities, curricula] = await Promise.all([
      pool.query("SELECT started_at FROM interest_started"),
      pool.query("SELECT id,name,code FROM courses ORDER BY name"),
      pool.query('SELECT id,course_id AS "courseId",name FROM course_packages ORDER BY name'),
      pool.query(`SELECT id,course_id AS "courseId",package_id AS "packageId",account_id AS "accountId",visitor_id AS "visitorId",
        session_id AS "sessionId",source,availability,occurred_at AS at,dataset FROM interest_views
        WHERE occurred_at>=($1::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
        AND occurred_at<(($2::date+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') AND dataset=$3 ORDER BY occurred_at,id`, params),
      pool.query(`SELECT account_id AS "accountId",course_id AS "courseId",active,occurred_at AS at,dataset FROM favorite_events
        WHERE occurred_at<(($1::date+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') AND dataset=$2 ORDER BY occurred_at,seq`, [f.end, f.dataset]),
      pool.query(`SELECT account_id AS "accountId",course_id AS "courseId",session_id AS "sessionId",received_at AS at
        FROM study_events WHERE kind='activity' AND (payload->>'seconds')::int>0
        AND received_at>=($1::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
        AND received_at<(($2::date+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') ORDER BY received_at`, params.slice(0, 2)),
      pool.query("SELECT course_id FROM course_curricula WHERE published_version IS NOT NULL AND jsonb_array_length(published_modules)>0"),
    ]);
    const data: CatalogInsightsSource = {
      measuredSince: new Date(Math.max(started.rows[0].started_at.getTime(), Date.now() - 90 * 86400000)).toISOString(), courses: courses.rows, packages: packages.rows,
      views: views.rows, favorites: favorites.rows, activities: activities.rows,
      measurable: courses.rows.filter(c => hasManagedLearning(c.code) &&
        (c.code === "DEMO-PYTHON" || curricula.rows.some(r => r.course_id === c.id))).map(c => c.id),
    };
    res.json({ data });
  });
}
