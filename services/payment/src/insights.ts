import type { Express } from "express";
import type { Pool } from "pg";
import { bearer, verifyReportingMachine, type AuthConfig } from "@spacex/auth";
import { InsightsFilter } from "@spacex/contracts";

export function registerPaymentInsights(app: Express, pool: Pool, auth: AuthConfig) {
  app.get("/internal/reporting/course-source", async (req, res) => {
    await verifyReportingMachine(auth, bearer(req.get("authorization")), "payment");
    const { start, end } = InsightsFilter.parse(req.query);
    const { rows } = await pool.query(`WITH movements AS (
      SELECT l.id,p.enrollment_id,p.branch_id,l.received_at AS at,
        CASE WHEN p.snapshot ? 'onlineCheckout' THEN a.amount ELSE l.amount END AS received,0::bigint AS refunded,
        CASE WHEN l.provider='SEPAY' THEN 'live' ELSE 'synthetic' END AS dataset
      FROM payment_ledger l LEFT JOIN payment_allocations a ON a.ledger_id=l.id
      LEFT JOIN payment_requests p ON p.id=a.payment_id
      UNION ALL
      SELECT l.id,NULL::uuid,NULL::uuid,l.received_at,l.amount-a.amount,0::bigint,
        CASE WHEN l.provider='SEPAY' THEN 'live' ELSE 'synthetic' END
      FROM payment_ledger l JOIN LATERAL (
        SELECT sum(allocated.amount)::bigint AS amount FROM payment_allocations allocated
          JOIN payment_requests member ON member.id=allocated.payment_id
          WHERE allocated.ledger_id=l.id AND member.snapshot ? 'onlineCheckout'
      ) a ON true WHERE l.amount>a.amount
      UNION ALL
      SELECT x.id,a.enrollment_id,a.branch_id,x.created_at,
        CASE WHEN x.direction='CHARGE' THEN x.amount ELSE 0 END,
        CASE WHEN x.direction<>'CHARGE' THEN x.amount ELSE 0 END,'synthetic'
      FROM synthetic_payment_executions x JOIN payment_adjustments a ON a.id=x.adjustment_id
      WHERE (a.status='EXECUTED' AND a.receipt_id=x.id AND x.direction IN ('CHARGE','REFUND'))
        OR (a.status='REVOKED' AND (x.direction='CHARGE' OR (x.direction='REVERSAL' AND a.receipt_id=x.id)))
    ) SELECT id,enrollment_id AS "enrollmentId",branch_id AS "branchId",at,received::text,refunded::text,dataset
      FROM movements WHERE at>=($1::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
        AND at<(($2::date+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') ORDER BY at,id`, [start, end]);
    res.set("cache-control", "no-store").json({ data: rows });
  });
}
