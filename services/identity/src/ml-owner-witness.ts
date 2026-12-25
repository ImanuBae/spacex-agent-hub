import type { Express } from "express";
import type { Pool } from "pg";
import { z } from "zod";
import { bearer, type Principal } from "@spacex/auth";
import { HttpError } from "@spacex/http";

const Request = z.strictObject({ requestId: z.uuid(), learnerId: z.uuid(), branchId: z.uuid() });
const Epoch = z.string().regex(/^[1-9][0-9]{0,18}$/);
const Row = z.strictObject({ accountEpoch: Epoch, membershipEpoch: Epoch, observedAt: z.date(), expiresAt: z.date() });
const denied = () => new HttpError(403, "ML_OWNER_UNVERIFIED", "ML learner owner scope unavailable");

// A current owner response is not a bearer credential or consent. Consumers must
// query this owner over authenticated transport for their exact in-flight request.
export function registerIdentityMlOwnerWitness(app: Express, pool: Pick<Pool, "query">,
  live: (token: string) => Promise<Principal>) {
  app.get("/api/v1/auth/ml-owner-witness", async (req, res) => {
    const input = Request.parse(req.query);
    const user = await live(bearer(req.get("authorization")));
    if (user.role !== "student" || !user.branchIds.includes(input.branchId)) throw denied();
    const { rows } = await pool.query(`SELECT a.ml_scope_epoch::text AS "accountEpoch", l.ml_scope_epoch::text AS "membershipEpoch",
      statement_timestamp() AS "observedAt",
      LEAST(s.expires_at, statement_timestamp() + interval '10 seconds') AS "expiresAt"
      FROM sessions s JOIN accounts a ON a.id=s.account_id
      JOIN learner_identities l ON l.account_id=a.id
      WHERE s.id=$1 AND a.id=$2 AND s.revoked_at IS NULL AND s.expires_at>statement_timestamp()
      AND a.active=true AND a.role='student' AND l.learner_id=$3 AND l.branch_id=$4
      AND l.branch_id=ANY(a.branch_ids) AND a.ml_scope_epoch IS NOT NULL AND l.ml_scope_epoch IS NOT NULL`,
    [user.sid, user.sub, input.learnerId, input.branchId]);
    const row = rows.length === 1 ? Row.safeParse(rows[0]) : undefined;
    if (!row?.success || row.data.expiresAt.getTime() <= row.data.observedAt.getTime()) throw denied();
    res.set("cache-control", "no-store").json({ data: { ...input, accountId: user.sub,
      accountEpoch: row.data.accountEpoch, membershipEpoch: row.data.membershipEpoch,
      observedAt: row.data.observedAt.toISOString(), expiresAt: row.data.expiresAt.toISOString() } });
  });
}
