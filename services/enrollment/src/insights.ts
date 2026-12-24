import type { Express } from "express";
import type { Pool } from "pg";
import { bearer, verifyReportingMachine, type AuthConfig } from "@spacex/auth";
import { InsightsFilter } from "@spacex/contracts";

export function registerEnrollmentInsights(app: Express, pool: Pool, auth: AuthConfig) {
  app.get("/internal/reporting/course-source", async (req, res) => {
    await verifyReportingMachine(auth, bearer(req.get("authorization")), "enrollment");
    InsightsFilter.parse(req.query);
    // Confirmed enrollments outside the window still form the authorized class roster.
    const { rows } = await pool.query(`WITH previews AS (
      SELECT c.enrollment_id AS id,c.snapshot->>'learnerId' AS learner,c.branch_id,c.snapshot->>'classId' AS class,
        c.snapshot->'quote'->>'courseId' AS course,c.snapshot->>'packageId' AS package,c.created_at AS preview_at,
        NULL::text AS journey,c.snapshot->>'termsVersion' AS terms
      FROM confirmations c WHERE c.snapshot->>'selfRegistration' IS DISTINCT FROM 'true'
      UNION ALL
      SELECT (item->>'enrollment_id')::uuid,c.snapshot->>'learnerId', (item->'offer'->'cls'->>'branchId')::uuid,
        item->'offer'->'cls'->>'id',item->'offer'->'quote'->>'courseId',item->'offer'->>'packageId',s.created_at,
        item->'offer'->>'journeyId',item->'offer'->>'termsVersion'
      FROM self_registrations s CROSS JOIN LATERAL jsonb_array_elements(coalesce(s.cart_items,
        jsonb_build_array(jsonb_build_object('id',s.id,'enrollment_id',s.enrollment_id,'offer',s.offer)))) item
      LEFT JOIN confirmations c ON c.id=(item->>'id')::uuid
    ) SELECT p.id,p.learner AS "learnerId",p.branch_id AS "branchId",p.class AS "classId",p.course AS "courseId",p.package AS "packageId",
      p.preview_at AS "previewAt",e.created_at AS "orderedAt",coalesce(e.confirmed_at,confirmed.at) AS "confirmedAt",coalesce(e.confirmed_at,confirmed.at) AS "effectiveAt",p.journey AS "journeyId",
      CASE WHEN p.terms LIKE 'DEMO-%' THEN 'synthetic' ELSE 'live' END AS dataset,
      coalesce(t.class_id::text,p.class) AS "currentClassId",coalesce(t.package_id::text,p.package) AS "currentPackageId",
      coalesce(a.target->'quote'->>'courseId',p.course) AS "currentCourseId"
      FROM previews p LEFT JOIN enrollments e ON e.id=p.id
      LEFT JOIN enrollment_entitlements t ON t.enrollment_id=e.id
      LEFT JOIN enrollment_adjustments a ON a.id=t.adjustment_id
      LEFT JOIN LATERAL (SELECT min((event->>'occurredAt')::timestamptz) AS at FROM event_outbox
        WHERE event->>'type'='enrollment.confirmed' AND event->>'entityId'=p.id::text) confirmed ON true
      WHERE p.course IS NOT NULL ORDER BY p.preview_at,p.id`);
    res.set("cache-control", "no-store").json({ data: rows });
  });
}
