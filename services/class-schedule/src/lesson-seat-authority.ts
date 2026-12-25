import type { Express } from "express";
import type { Pool } from "pg";
import { HttpError, requireServiceSecret } from "@spacex/http";
import { lessonSeatPath, seatQueries, seatSnapshots } from "@spacex/contracts/dist/lesson-read.server.js";

// One statement, one snapshot. A transferred seat uses target_seat_id as
// holds.enrollment_id. holds.expires_at limits HELD reservations only.
const committedSeats = `
  SELECT (q.ordinality - 1)::int AS position,
         c.id AS "classId", c.branch_id AS "branchId", c.course_id AS "courseId",
         c.package_id AS "packageId", c.class_run_id AS "classRunId", c.version,
         c.self_paced AS "selfPaced", c.status, h.status AS "holdStatus",
         to_char(timezone('UTC', statement_timestamp()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "readAt"
  FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS q(item, ordinality)
  JOIN classes c ON c.id = (q.item->>'classId')::uuid
    AND c.branch_id = (q.item->>'branchId')::uuid AND c.course_id = (q.item->>'courseId')::uuid
    AND c.package_id = (q.item->>'packageId')::uuid AND c.class_run_scope_valid IS TRUE
  JOIN holds h ON h.class_id = c.id AND h.package_id = c.package_id
    AND h.id = (q.item->>'holdId')::uuid AND h.enrollment_id = (q.item->>'seatId')::uuid
    AND h.learner_id = (q.item->>'learnerId')::uuid AND h.status = 'COMMITTED'
  WHERE c.status IN ('PLANNED','OPEN','IN_PROGRESS','COMPLETED')
  ORDER BY q.ordinality`;

export function registerLessonSeatAuthority(app: Express, pool: Pool, secret?: string) {
  app.post(lessonSeatPath, async (req, res) => {
    res.set("cache-control", "no-store");
    const unavailable = () => new HttpError(503, "SEAT_UNAVAILABLE", "Seat authority unavailable");
    if (!secret || secret.trim() !== secret || Buffer.byteLength(secret) < 32) throw unavailable();
    requireServiceSecret(secret, req.get("x-lesson-seat-secret"));
    const input = seatQueries.safeParse(req.body);
    if (!input.success || req.originalUrl !== lessonSeatPath || !req.is("application/json"))
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid seat request");
    const { seats } = input.data;
    try {
      const { rows } = await pool.query(committedSeats, [JSON.stringify(seats)]);
      const result = seatSnapshots.parse({ data: rows });
      for (const row of result.data) {
        const item = seats[row.position];
        if (!item || row.classId !== item.classId || row.branchId !== item.branchId ||
            row.courseId !== item.courseId || row.packageId !== item.packageId) throw unavailable();
      }
      res.json(result);
    } catch { throw unavailable(); }
  });
}
