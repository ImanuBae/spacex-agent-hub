import type { Express } from "express";
import type { Pool } from "pg";
import { z } from "zod";
import { authenticate, allowRoles, bearer, principal, type AuthConfig } from "@spacex/auth";
import { LearnerMemberships } from "@spacex/contracts";
import { HttpError } from "@spacex/http";

const Request = z.strictObject({ requestId: z.uuid() });
const Entitlement = z.strictObject({ enrollmentId: z.uuid(), learnerId: z.uuid(), branchId: z.uuid(),
  classId: z.uuid(), packageId: z.uuid(), enrollmentVersion: z.int().positive(), entitlementVersion: z.int().positive(),
  observedAt: z.date(), expiresAt: z.date() });
const Offer = z.object({ data: z.object({ packageId: z.uuid(), courseId: z.uuid(), branchIds: z.array(z.uuid()),
  selfStudy: z.literal(false), sellable: z.literal(true) }) });
const denied = () => new HttpError(403, "ML_OWNER_UNVERIFIED", "ML enrollment owner scope unavailable");
const unavailable = () => new HttpError(503, "ML_OWNER_UNAVAILABLE", "ML owner source unavailable");

// No synthetic legacy entitlement projection. Only an actual persisted active
// entitlement and current Catalog mapping can establish an advisory witness.
export function registerEnrollmentMlOwnerWitness(app: Express, pool: Pick<Pool, "query">, auth: AuthConfig,
  catalogUrl: string, learner: (token: string) => Promise<z.infer<typeof LearnerMemberships>>) {
  async function current(id: string) {
    const { rows } = await pool.query(`SELECT e.id AS "enrollmentId", t.learner_id AS "learnerId", t.branch_id AS "branchId",
      t.class_id AS "classId", t.package_id AS "packageId", e.version AS "enrollmentVersion", t.version AS "entitlementVersion",
      statement_timestamp() AS "observedAt",
      LEAST(COALESCE(t.expires_at, statement_timestamp() + interval '10 seconds'), statement_timestamp() + interval '10 seconds') AS "expiresAt"
      FROM enrollments e JOIN enrollment_entitlements t ON t.enrollment_id=e.id
      WHERE e.id=$1 AND e.status='CONFIRMED' AND t.state='ACTIVE'
      AND t.learner_id=e.learner_id AND t.branch_id=e.branch_id
      AND (t.expires_at IS NULL OR t.expires_at>statement_timestamp())`, [id]);
    const row = rows.length === 1 ? Entitlement.safeParse(rows[0]) : undefined;
    if (!row?.success || row.data.enrollmentId !== id || row.data.expiresAt.getTime() <= row.data.observedAt.getTime()) throw denied();
    return row.data;
  }
  function owns(identity: z.infer<typeof LearnerMemberships>, account: string, row: z.infer<typeof Entitlement>) {
    return identity.accountId === account && identity.memberships.some(m => m.learnerId === row.learnerId && m.branchId === row.branchId);
  }
  function scope(row: z.infer<typeof Entitlement>) {
    return [row.enrollmentId,row.learnerId,row.branchId,row.classId,row.packageId,row.enrollmentVersion,row.entitlementVersion];
  }
  app.get("/api/v1/student/enrollments/:id/ml-owner-witness", authenticate(auth), allowRoles("student"), async (req,res) => {
    const id = z.uuid().parse(req.params.id), {requestId} = Request.parse(req.query);
    const token = bearer(req.get("authorization")), account = principal(res).sub;
    const identity = await learner(token), before = await current(id);
    if (!owns(identity,account,before)) throw denied();
    let response: Response;
    // Public owner metadata only; no learner identifiers or user bearer forwarded to Catalog.
    try { response = await fetch(catalogUrl.replace(/\/$/,"") + "/api/v1/public-offers/" + before.packageId,
      { signal: AbortSignal.timeout(4000), redirect: "error", cache: "no-store" }); }
    catch { throw unavailable(); }
    if (!response.ok) throw unavailable();
    const offer = Offer.safeParse(await response.json().catch(() => null));
    if (!offer.success || offer.data.data.packageId !== before.packageId ||
        (offer.data.data.branchIds.length > 0 && !offer.data.data.branchIds.includes(before.branchId))) throw denied();
    const afterIdentity = await learner(token), after = await current(id);
    if (!owns(afterIdentity,account,after) || JSON.stringify(scope(before)) !== JSON.stringify(scope(after)) ||
        after.observedAt.getTime() < before.observedAt.getTime() || after.observedAt.getTime() >= before.expiresAt.getTime()) throw denied();
    // Cross-owner evidence is bounded, not a distributed transaction or reservation.
    const expiresAt = new Date(Math.min(before.expiresAt.getTime(),after.expiresAt.getTime()));
    if (expiresAt.getTime() <= after.observedAt.getTime()) throw denied();
    res.set("cache-control","no-store").json({ data: { requestId, accountId: account, enrollmentId: after.enrollmentId,
      learnerId: after.learnerId, branchId: after.branchId, classId: after.classId, packageId: after.packageId,
      courseId: offer.data.data.courseId, enrollmentVersion: after.enrollmentVersion, entitlementVersion: after.entitlementVersion,
      observedAt: before.observedAt.toISOString(), expiresAt: expiresAt.toISOString() } });
  });
}
