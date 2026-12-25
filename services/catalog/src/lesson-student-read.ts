import { isDeepStrictEqual } from "node:util";
import type { Express } from "express";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { bearer } from "@spacex/auth";
import { authorLessonViewV1Schema, toStudentLessonView } from "@spacex/contracts";
import { lessonOwnerInput, lessonReadPath, studentReadEnvelope } from "@spacex/contracts/dist/lesson-read.server.js";
import { HttpError, requireServiceSecret } from "@spacex/http";
import { createAuthoritativeBaseResolver } from "./lesson-base-authority.js";
import { denied, lockVerifiedOffer, unavailable, verifyLessonOwner, type LessonProof, type OwnerConfig } from "./lesson-learner-authority.js";

const resolveBase = createAuthoritativeBaseResolver();
const conflict = () => new HttpError(409, "LESSON_CHANGED", "Lesson changed");
const release = z.strictObject({
  id: z.uuid(), revision: z.int().positive(), scope: z.enum(["manual", "class"]),
  course_id: z.uuid(), lesson_key: z.string(), branch_id: z.uuid().nullable(),
  package_id: z.uuid().nullable(), class_id: z.uuid().nullable(), run_key: z.uuidv4().nullable(),
  starts_at: z.date(), ends_at: z.date().nullable(), revoked_at: z.null(),
  state: z.literal("published"), schema_version: z.literal(1), published_at: z.date(), withdrawn_at: z.null(),
  base_ref: z.unknown(), base_snapshot: z.unknown(), blocks: z.array(z.unknown()).min(1).max(4),
});

async function readLocked(client: PoolClient, proof: LessonProof, lessonKey: string) {
  const { courseId, courseCode } = proof.offer;
  // Same lock order as the edition writer, before any curriculum or release read.
  const course = await client.query("SELECT id, code FROM courses WHERE id=$1 FOR SHARE", [courseId]);
  if (course.rows.length !== 1 || course.rows[0].id !== courseId || course.rows[0].code !== courseCode)
    throw denied();
  await lockVerifiedOffer(client, proof);
  const base = await resolveBase(client, { courseId, courseCode, lessonKey });
  if (!base) throw new HttpError(404, "NOT_FOUND", "Lesson not found");
  const current = base.baseSnapshot;
  const plain = () => ({ lesson: toStudentLessonView(current), until: proof.until });
  const seat = proof.seat;
  const manual = proof.selection.scope === "manual";
  if (!manual && (!seat || !proof.purchase)) throw denied();
  // Self-study purchases and paused/finished cohorts have no class extension policy.
  if (seat && (seat.selfPaced || !["OPEN", "IN_PROGRESS"].includes(seat.status))) return plain();

  const scope = manual ? "manual" : "class";
  const target = {
    branch_id: seat?.branchId ?? null, package_id: seat?.packageId ?? null,
    class_id: seat?.classId ?? null, run_key: seat?.classRunId ?? null,
  };
  const result = await client.query(`
    SELECT r.id, r.course_id, r.lesson_key, r.scope, r.revision, r.branch_id, r.package_id,
           r.class_id, r.run_key, r.starts_at, r.ends_at, r.revoked_at,
           e.state, e.schema_version, e.published_at, e.withdrawn_at, e.base_ref, e.base_snapshot, e.blocks
    FROM lesson_releases r JOIN lesson_editions e USING (course_id, lesson_key, revision)
    WHERE r.course_id=$1 AND r.lesson_key=$2 AND r.scope=$3 AND r.revoked_at IS NULL
      AND r.starts_at<=statement_timestamp() AND (r.ends_at IS NULL OR r.ends_at>statement_timestamp())
      AND r.branch_id IS NOT DISTINCT FROM $4::uuid AND r.package_id IS NOT DISTINCT FROM $5::uuid
      AND r.class_id IS NOT DISTINCT FROM $6::uuid AND r.run_key IS NOT DISTINCT FROM $7::text
    LIMIT 2 FOR SHARE OF r, e`, [courseId, lessonKey, scope, target.branch_id,
    target.package_id, target.class_id, target.run_key]);
  if (!result.rows.length) return plain();
  const parsed = release.safeParse(result.rows[0]);
  if (result.rows.length !== 1 || !parsed.success) throw conflict();
  const row = parsed.data;
  if (row.course_id !== courseId || row.lesson_key !== lessonKey || row.scope !== scope ||
      row.branch_id !== target.branch_id || row.package_id !== target.package_id ||
      row.class_id !== target.class_id || row.run_key !== target.run_key ||
      (row.ends_at && row.ends_at <= row.starts_at)) throw conflict();
  const now = Date.now();
  if (row.starts_at.getTime() > now || (row.ends_at && row.ends_at.getTime() <= now)) return plain();
  if (row.published_at.getTime() > now || !isDeepStrictEqual(row.base_ref, base.baseRef) ||
      !isDeepStrictEqual(row.base_snapshot, current)) throw conflict();
  const view = authorLessonViewV1Schema.safeParse({
    ...current, releaseId: row.id, revision: row.revision, blocks: [...current.blocks, ...row.blocks],
  });
  if (!view.success || view.data.blocks.slice(current.blocks.length).some(block =>
    !block.published || block.kind === "text" || block.kind === "video")) throw conflict();
  return { lesson: toStudentLessonView(view.data), until: Math.min(proof.until, row.ends_at?.getTime() ?? Infinity) };
}

async function deliver(pool: Pool, proof: LessonProof, key: string) {
  const client = await pool.connect();
  let discard = true;
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout='4s'");
    const result = await readLocked(client, proof, key);
    if ((await client.query("COMMIT")).command !== "COMMIT") throw unavailable();
    discard = false;
    return result;
  } catch (error) {
    try { discard = (await client.query("ROLLBACK")).command !== "ROLLBACK"; }
    catch { discard = true; }
    throw error;
  } finally { client.release(discard); }
}

export function registerLessonStudentRead(app: Express, pool: Pool,
  config: OwnerConfig & { enabled: boolean; secret?: string }) {
  if (!config.enabled) return;
  app.post(lessonReadPath, async (req, res) => {
    res.set("cache-control", "no-store");
    const { secret } = config;
    if (!secret || secret !== secret.trim() || Buffer.byteLength(secret) < 32 || secret === config.seatSecret)
      throw unavailable();
    requireServiceSecret(secret, req.get("x-lesson-read-secret"));
    const input = lessonOwnerInput.safeParse(req.body);
    if (!input.success || req.originalUrl !== lessonReadPath || !req.is("application/json"))
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid lesson request");
    const token = bearer(req.get("authorization"));
    try {
      const access = await verifyLessonOwner(pool, config, token, input.data);
      if (access.kind === "choose") {
        res.json(studentReadEnvelope.parse({ data: access }));
        return;
      }
      const { lesson, until } = await deliver(pool, access.proof, input.data.lessonId);
      const response = studentReadEnvelope.parse({ data: {
        kind: "lesson", lesson, selection: access.proof.selection, validUntil: new Date(until).toISOString(),
      } });
      if (Date.now() >= until) throw denied();
      res.json(response);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw unavailable();
    }
  });
}
