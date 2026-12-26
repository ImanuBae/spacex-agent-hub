import { isDeepStrictEqual } from "node:util";
import type { Express, Request } from "express";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { bearer } from "@spacex/auth";
import { authorLessonViewV1Schema, toStudentLessonView, lessonPracticeEnginePins, lessonGradeEnvelope, lessonGradeRequestSchema,
  lessonIdempotencyKeySchema, lessonPracticeEnvelope, lessonPracticeRequestSchema,
  type AuthorLessonViewV1 } from "@spacex/contracts";
import { lessonOwnerInput, lessonReadPath, lessonGradePath, lessonPracticePath, studentReadEnvelope } from "@spacex/contracts/dist/lesson-read.server.js";
import { HttpError, requireServiceSecret } from "@spacex/http";
import { createAuthoritativeBaseResolver } from "./lesson-base-authority.js";
import { denied, lockVerifiedOffer, unavailable, verifyLessonOwner, type LessonProof, type OwnerConfig } from "./lesson-learner-authority.js";

import { gradeLesson, lessonChanged as conflict, practiceConfig } from "./lesson-student-actions.js";

import { practiceChecker, matchesPracticeTemplate, type LessonPracticeRequest } from "@spacex/contracts/dist/lesson-actions.js";

const resolveBase = createAuthoritativeBaseResolver();
const pin = lessonPracticeRequestSchema.extend({
  accountId: z.uuid().toLowerCase(), ...practiceChecker.shape,
  engine: z.enum(["monty-python", "sqlite-wasm"]), engineVersion: z.string(),
}).refine(value => matchesPracticeTemplate(value.template, value));
type Pins = readonly z.infer<typeof pin>[];

export function practicePins(env: Record<string, string | undefined>): Pins {
  const raw = env.LESSON_PRACTICE_CHECKER_PINS;
  if (env.LESSON_PRACTICE_CHECKER_ENABLED !== "true" || !raw || raw.length > 65536) return [];
  try {
    return z.array(pin).min(1).max(100).parse(JSON.parse(raw));
  } catch {
    return [];
  }
}

// Called inside the locked projection, after the owner, edition and original base were verified.
// Pinning this illustration can never grant access to the underlying manual exercise.
function approvedPractice(author: AuthorLessonViewV1, request: LessonPracticeRequest, until: number,
  accountId: string, pins: Pins) {
  const config = practiceConfig(author, request, until);
  if (!pins.length || config.datasetId !== undefined || author.baseRef.source !== "legacy") return config;
  const { engine, engineVersion } = config;
  const baseFingerprint = author.baseRef.contentFingerprint;
  const exact = { ...request, accountId, baseFingerprint, engine, engineVersion };
  const approved = pins.filter(({ template, ...scope }) =>
    matchesPracticeTemplate(template, config) && isDeepStrictEqual(scope, exact));
  if (approved.length !== 1) return config;
  return { ...config, checker: { template: approved[0]!.template, baseFingerprint } };
}


const ownerFields = { accountId: z.uuid().toLowerCase(), manualCourseCode: z.string().optional() };
const gradeOwnerInput = lessonGradeRequestSchema.extend(ownerFields);
const practiceOwnerInput = lessonPracticeRequestSchema.extend(ownerFields);
type ExpectedRelease = { releaseId: string; revision: number };
const release = z.strictObject({
  id: z.uuid(), revision: z.int().positive(), scope: z.enum(["manual", "class"]),
  course_id: z.uuid(), lesson_key: z.string(), branch_id: z.uuid().nullable(),
  package_id: z.uuid().nullable(), class_id: z.uuid().nullable(), run_key: z.uuidv4().nullable(),
  starts_at: z.date(), ends_at: z.date().nullable(), revoked_at: z.null(),
  state: z.literal("published"), schema_version: z.literal(1), published_at: z.date(), withdrawn_at: z.null(),
  base_ref: z.unknown(), base_snapshot: z.unknown(), blocks: z.array(z.unknown()).min(1).max(4),
});

async function readLocked(client: PoolClient, proof: LessonProof, lessonKey: string, expected?: ExpectedRelease) {
  if (Date.now() >= proof.until) throw denied();
  const { courseId, courseCode } = proof.offer;
  // Same lock order as the edition writer, before any curriculum or release read.
  const course = await client.query("SELECT id, code FROM courses WHERE id=$1 FOR SHARE", [courseId]);
  if (course.rows.length !== 1 || course.rows[0].id !== courseId || course.rows[0].code !== courseCode)
    throw denied();
  await lockVerifiedOffer(client, proof);
  const base = await resolveBase(client, { courseId, courseCode, lessonKey });
  if (!base) { if (expected) throw conflict(); throw new HttpError(404, "NOT_FOUND", "Lesson not found"); }
  const current = base.baseSnapshot;
  const plain = () => { if (expected) throw conflict(); return { author: current, until: proof.until }; };
  const seat = proof.seat;
  const manual = proof.selection.scope === "manual";
  if (!manual && (!seat || !proof.purchase)) throw denied();
  // Self-study purchases and paused/finished cohorts have no class extension policy.
  if (seat && (seat.selfPaced || !["OPEN", "IN_PROGRESS"].includes(seat.status))) {
    if (expected) throw denied();
    return plain();
  }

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
  if (!result.rows.length) {
    if (expected) {
      // The owner and exact target were already verified. Distinguish an elapsed
      // window on this same release from stale/revoked/replaced IDs, never fall back.
      const old = await client.query(`SELECT ends_at FROM lesson_releases
        WHERE id=$1 AND revision=$2 AND course_id=$3 AND lesson_key=$4 AND scope=$5 AND revoked_at IS NULL
          AND branch_id IS NOT DISTINCT FROM $6::uuid AND package_id IS NOT DISTINCT FROM $7::uuid
          AND class_id IS NOT DISTINCT FROM $8::uuid AND run_key IS NOT DISTINCT FROM $9::text FOR SHARE`,
        [expected.releaseId, expected.revision, courseId, lessonKey, scope, target.branch_id,
          target.package_id, target.class_id, target.run_key]);
      const end = old.rows[0]?.ends_at;
      if (old.rows.length === 1 && end instanceof Date && end.getTime() <= Date.now()) throw denied();
    }
    return plain();
  }
  const parsed = release.safeParse(result.rows[0]);
  if (result.rows.length !== 1 || !parsed.success) throw conflict();
  const row = parsed.data;
  if (row.course_id !== courseId || row.lesson_key !== lessonKey || row.scope !== scope ||
      row.branch_id !== target.branch_id || row.package_id !== target.package_id ||
      row.class_id !== target.class_id || row.run_key !== target.run_key ||
      (row.ends_at && row.ends_at <= row.starts_at)) throw conflict();
  const now = Date.now();
  if (row.starts_at.getTime() > now) return plain();
  if (row.ends_at && row.ends_at.getTime() <= now) { if (expected) throw denied(); return plain(); }
  if (expected && (row.id !== expected.releaseId || row.revision !== expected.revision)) throw conflict();
  if (row.published_at.getTime() > now || !isDeepStrictEqual(row.base_ref, base.baseRef) ||
      !isDeepStrictEqual(row.base_snapshot, current)) throw conflict();
  const view = authorLessonViewV1Schema.safeParse({
    ...current, releaseId: row.id, revision: row.revision, blocks: [...current.blocks, ...row.blocks],
  });
  if (!view.success || view.data.blocks.slice(current.blocks.length).some(block =>
    !block.published || block.kind === "text" || block.kind === "video")) throw conflict();
  return { author: view.data, until: Math.min(proof.until, row.ends_at?.getTime() ?? Infinity) };
}

async function deliver<T>(pool: Pool, proof: LessonProof, key: string, project: (author: AuthorLessonViewV1, until: number) => T, expected?: ExpectedRelease) {
  const client = await pool.connect();
  let discard = true;
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout='4s'");
    const { author, until } = await readLocked(client, proof, key, expected);
    if (Date.now() >= until) throw denied();
    const result = project(author, until);
    if ((await client.query("COMMIT")).command !== "COMMIT") throw unavailable();
    discard = false;
    return { result, until };
  } catch (error) {
    try { discard = (await client.query("ROLLBACK")).command !== "ROLLBACK"; }
    catch { discard = true; }
    throw error;
  } finally { client.release(discard); }
}

export function registerLessonStudentRead(app: Express, pool: Pool,
  config: OwnerConfig & { enabled: boolean; secret?: string; gradeEnabled?: boolean; practiceEnabled?: boolean; checkerPins?: Pins }) {
  if (!config.enabled) return;
  function guard(req: Request, path: string) {
    const { secret } = config;
    if (!secret || secret !== secret.trim() || Buffer.byteLength(secret) < 32 || secret === config.seatSecret)
      throw unavailable();
    requireServiceSecret(secret, req.get("x-lesson-read-secret"));
    if (req.originalUrl !== path || !req.is("application/json") || !req.body ||
        Buffer.byteLength(JSON.stringify(req.body), "utf8") > 4096)
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid lesson request");
    return bearer(req.get("authorization"));
  }
  app.post(lessonReadPath, async (req, res) => {
    res.set("cache-control", "no-store");
    const token = guard(req, lessonReadPath);
    const input = lessonOwnerInput.safeParse(req.body);
    if (!input.success) throw new HttpError(400, "VALIDATION_ERROR", "Invalid lesson request");
    try {
      const access = await verifyLessonOwner(pool, config, token, input.data);
      if (access.kind === "choose") {
        res.json(studentReadEnvelope.parse({ data: access }));
        return;
      }
      const { result: lesson, until } = await deliver(pool, access.proof, input.data.lessonId, toStudentLessonView);
      const grade = config.gradeEnabled === true && lesson.blocks.some(b => b.kind === "questions");
      const practice = config.practiceEnabled === true && lesson.blocks.some(b =>
        b.kind === "practice" && b.engineVersion === lessonPracticeEnginePins[b.engine]);
      const response = studentReadEnvelope.parse({ data: {
        ...(lesson.releaseId && (grade || practice) ? { actions: { grade, practice } } : {}),
        kind: "lesson", lesson, selection: access.proof.selection, validUntil: new Date(until).toISOString(),
      } });
      if (Date.now() >= until) throw denied();
      res.json(response);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw unavailable();
    }
  });

  if (config.gradeEnabled) app.post(lessonGradePath, async (req, res) => {
    res.set("cache-control", "no-store");
    const token = guard(req, lessonGradePath);
    const input = gradeOwnerInput.safeParse(req.body);
    const key = lessonIdempotencyKeySchema.safeParse(req.get("idempotency-key"));
    if (!input.success || !key.success) throw new HttpError(400, "VALIDATION_ERROR", "Invalid lesson request");
    const { accountId, manualCourseCode, ...action } = input.data;
    const owner = lessonOwnerInput.safeParse({ accountId, manualCourseCode, courseCode: action.courseCode,
      lessonId: action.lessonId, selection: action.selection });
    if (!owner.success) throw new HttpError(400, "VALIDATION_ERROR", "Invalid lesson request");
    try {
      const access = await verifyLessonOwner(pool, config, token, owner.data);
      if (access.kind !== "ready" || !isDeepStrictEqual(access.proof.selection, action.selection)) throw denied();
      const { result, until } = await deliver(pool, access.proof, action.lessonId,
        author => gradeLesson(author, action, key.data), action);
      if (Date.now() >= until) throw denied();
      res.json(lessonGradeEnvelope.parse({ data: result }));
    } catch (error) { if (error instanceof HttpError) throw error; throw unavailable(); }
  });
  if (config.practiceEnabled) app.post(lessonPracticePath, async (req, res) => {
    res.set("cache-control", "no-store");
    const token = guard(req, lessonPracticePath);
    const input = practiceOwnerInput.safeParse(req.body);
    if (!input.success) throw new HttpError(400, "VALIDATION_ERROR", "Invalid lesson request");
    const { accountId, manualCourseCode, ...action } = input.data;
    const owner = lessonOwnerInput.safeParse({ accountId, manualCourseCode, courseCode: action.courseCode,
      lessonId: action.lessonId, selection: action.selection });
    if (!owner.success) throw new HttpError(400, "VALIDATION_ERROR", "Invalid lesson request");
    try {
      const access = await verifyLessonOwner(pool, config, token, owner.data);
      if (access.kind !== "ready" || !isDeepStrictEqual(access.proof.selection, action.selection)) throw denied();
      const { result, until } = await deliver(pool, access.proof, action.lessonId,
        (author, expiry) => approvedPractice(author, action, expiry, accountId, config.checkerPins ?? []), action);
      if (Date.now() >= until) throw denied();
      res.json(lessonPracticeEnvelope.parse({ data: result }));
    } catch (error) { if (error instanceof HttpError) throw error; throw unavailable(); }
  });
}
