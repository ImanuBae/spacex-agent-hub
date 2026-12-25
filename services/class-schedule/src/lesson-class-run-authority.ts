import type { Express } from "express";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { HttpError, requireServiceSecret } from "@spacex/http";

export const LESSON_CLASS_RUN_AUTHORITY_PATH =
  "/internal/classes/lesson-run-authority" as const;

export const CLASS_RUN_AUTHORITY_HEADER =
  "x-class-run-authority-secret" as const;

const uuidNormalizedSchema = z.uuid().toLowerCase();

/**
 * Strict request contract: classId and expected scope ids only.
 * Rejects any caller-supplied runId/classRunId or unknown keys.
 */
export const lessonClassRunAuthorityRequestSchema = z
  .object({
    classId: uuidNormalizedSchema,
    branchId: uuidNormalizedSchema,
    courseId: uuidNormalizedSchema,
    packageId: uuidNormalizedSchema,
  })
  .strict();

export type LessonClassRunAuthorityRequest = z.infer<
  typeof lessonClassRunAuthorityRequestSchema
>;

const classRunAuthorityDbRowSchema = z.strictObject({
  class_id: uuidNormalizedSchema,
  class_run_id: z.uuidv4().toLowerCase(),
  class_run_scope_valid: z.literal(true),
  course_id: uuidNormalizedSchema,
  package_id: uuidNormalizedSchema,
  branch_id: uuidNormalizedSchema,
  self_paced: z.boolean(),
  status: z.enum(["DRAFT", "PLANNED", "OPEN", "IN_PROGRESS", "COMPLETED", "CANCELLED"]),
  version: z.number().int().positive(),
  read_at: z.iso.datetime(),
});

const unavailable = () => new HttpError(503, "CLASS_RUN_UNAVAILABLE", "Class run authority unavailable");
const missing = () => new HttpError(404, "NOT_FOUND", "Resource not found");

const BEGIN_REPEATABLE_READ_ONLY_SQL =
  "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY";

const SELECT_CLASS_RUN_AUTHORITY_SQL = `
SELECT
  id::text AS class_id,
  class_run_id::text AS class_run_id,
  class_run_scope_valid,
  course_id::text AS course_id,
  package_id::text AS package_id,
  branch_id::text AS branch_id,
  self_paced,
  status::text AS status,
  version,
  to_char(timezone('UTC', statement_timestamp()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS read_at
FROM classes
WHERE id = $1::uuid
  AND branch_id = $2::uuid
  AND course_id = $3::uuid
  AND package_id = $4::uuid
  AND class_run_scope_valid IS TRUE
`.trim();

async function queryCommittedClassRunRow(
  pool: Pick<Pool, "connect">,
  { classId, branchId, courseId, packageId }: LessonClassRunAuthorityRequest,
): Promise<unknown[]> {
  let client: PoolClient | undefined;
  let txStarted = false;
  let destroyOnRelease = true;
  try {
    client = await pool.connect();
    await client.query(BEGIN_REPEATABLE_READ_ONLY_SQL);
    txStarted = true;
    const result = await client.query(SELECT_CLASS_RUN_AUTHORITY_SQL, [
      classId, branchId, courseId, packageId,
    ]);
    const commit = await client.query("COMMIT");
    txStarted = false;
    if (commit.command !== "COMMIT" || !Array.isArray(result.rows)) throw unavailable();
    destroyOnRelease = false;
    return result.rows;
  } catch {
    if (client && txStarted) {
      try {
        const rollback = await client.query("ROLLBACK");
        destroyOnRelease = rollback.command !== "ROLLBACK";
      } catch {
        destroyOnRelease = true;
      }
    }
    throw unavailable();
  } finally {
    client?.release(destroyOnRelease);
  }
}

// A scoped snapshot only. No learner, entitlement or release decision is made here.
export function registerLessonClassRunAuthorityRoutes(
  app: Express,
  pool: Pick<Pool, "connect">,
  configuredSecret?: string,
): void {
  app.post(LESSON_CLASS_RUN_AUTHORITY_PATH, async (req, res) => {
    res.set("cache-control", "no-store");
    if (!configuredSecret || configuredSecret !== configuredSecret.trim() ||
        Buffer.byteLength(configuredSecret) < 32) throw unavailable();
    requireServiceSecret(configuredSecret, req.get(CLASS_RUN_AUTHORITY_HEADER));

    const parsed = lessonClassRunAuthorityRequestSchema.safeParse(req.body);
    if (!parsed.success || !req.is("application/json") || req.originalUrl.includes("?")) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid class run authority request");
    }
    const { classId, branchId, courseId, packageId } = parsed.data;
    const rows = await queryCommittedClassRunRow(pool, parsed.data);
    if (rows.length === 0) throw missing();
    if (rows.length !== 1) throw unavailable();
    const parsedRow = classRunAuthorityDbRowSchema.safeParse(rows[0]);
    if (!parsedRow.success) throw unavailable();
    const row = parsedRow.data;
    if (
      row.class_id !== classId ||
      row.branch_id !== branchId ||
      row.course_id !== courseId ||
      row.package_id !== packageId
    ) throw missing();

    res.json({
      data: {
        classId: row.class_id,
        classRunId: row.class_run_id,
        courseId: row.course_id,
        packageId: row.package_id,
        branchId: row.branch_id,
        selfPaced: row.self_paced,
        status: row.status,
        version: row.version,
        readAt: row.read_at,
      },
    });
  });
}
