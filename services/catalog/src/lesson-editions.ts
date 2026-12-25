/**
 * P2a Lesson Editions & Releases domain storage and transaction boundary.
 *
 * Security & architecture boundaries:
 * - Domain layer only: no HTTP routes, no runtime auth assumption. Server routes
 *   (outside P2a) must enforce center_director authorization before invoking this service.
 * - Never expose LessonEditionRecord / LessonReleaseRecord payloads in student-facing
 *   responses; future student delivery must project only through toStudentLessonView.
 * - Never trusts request-provided base snapshots, verified flags, course codes, or
 *   caller-supplied authority flags (all request schemas use strict mode).
 * - Instantiate per authorized server principal. The base and target resolvers
 *   must lock their authoritative rows in the supplied transaction or use an
 *   immutable, version-pinned manifest. A release does not grant enrollment.
 * - Only the four extension kinds can be authored here. Base text, video and
 *   lesson resources are supplied by the resolver. This service is Admin-only.
 */

import { isDeepStrictEqual } from 'node:util';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { z } from 'zod';
import {
  authorLessonBlockV1Schema,
  authorLessonViewV1Schema,
  isAllowedLegacyLessonSlug,
  compareLessonBlockKind,
  isValidUuid,
  lessonBaseRefSchema,
  type AuthorLessonBlockV1,
  type AuthorLessonViewV1,
  type LessonBaseRef,
} from '@spacex/contracts';

const uuidSchema = z.uuid().toLowerCase();
const boundedKeySchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/);
const lessonKeySchema = boundedKeySchema.transform((key) => isValidUuid(key) ? key.toLowerCase() : key);
const reasonSchema = z.string().trim().min(1).max(500).refine((text) => !text.includes('\0'));
const revisionSchema = z.number().int().positive().max(2_147_483_647);

export type LessonEditionErrorStatus = 404 | 409 | 422 | 503;

export type LessonEditionErrorKind =
  | 'NOT_FOUND'
  | 'REVISION_CONFLICT'
  | 'STALE_BASE'
  | 'EDITION_STATE_CONFLICT'
  | 'RELEASE_CONFLICT'
  | 'VALIDATION_ERROR'
  | 'FORBIDDEN_BLOCK_OVERRIDE'
  | 'UNAUTHORIZED_TARGET'
  | 'PACKAGE_COURSE_MISMATCH'
  | 'INVALID_DATE_RANGE'
  | 'DEPENDENCY_UNAVAILABLE';

export class LessonEditionError extends Error {
  public readonly kind: LessonEditionErrorKind;
  public readonly statusCode: LessonEditionErrorStatus;

  constructor(
    kind: LessonEditionErrorKind,
    statusCode: LessonEditionErrorStatus,
    message: string,
  ) {
    super(message);
    this.name = 'LessonEditionError';
    this.kind = kind;
    this.statusCode = statusCode;
  }
}

export type LessonEditionState = 'draft' | 'published' | 'withdrawn';
export type LessonReleaseScope = 'class' | 'manual';

export interface LessonEditionRecord {
  readonly courseId: string;
  readonly lessonKey: string;
  readonly revision: number;
  readonly state: LessonEditionState;
  readonly schemaVersion: 1;
  readonly baseRef: LessonBaseRef;
  readonly baseSnapshot: AuthorLessonViewV1;
  readonly blocks: readonly AuthorLessonBlockV1[];
  readonly authorId: string;
  readonly createdAt: Date;
  readonly publishedAt: Date | null;
}

export interface LessonReleaseRecord {
  readonly id: string;
  readonly courseId: string;
  readonly lessonKey: string;
  readonly revision: number;
  readonly scope: LessonReleaseScope;
  readonly branchId: string | null;
  readonly packageId: string | null;
  readonly classId: string | null;
  readonly runKey: string | null;
  readonly startsAt: Date;
  readonly endsAt: Date | null;
  readonly revokedAt: Date | null;
  readonly revokedBy: string | null;
  readonly revokeReason: string | null;
  readonly actorId: string;
  readonly reason: string;
  readonly createdAt: Date;
}

export interface AuthoritativeBaseResolution {
  readonly baseRef: LessonBaseRef;
  readonly baseSnapshot: AuthorLessonViewV1;
}

export interface ResolveAuthoritativeBaseScope {
  readonly courseId: string;
  readonly courseCode: string;
  readonly lessonKey: string;
}

export type AuthoritativeBaseResolver = (
  client: PoolClient,
  scope: ResolveAuthoritativeBaseScope,
) => Promise<AuthoritativeBaseResolution | null>;

const classReleaseTargetSchema = z
  .object({
    scope: z.literal('class'),
    classId: uuidSchema,
    runKey: boundedKeySchema,
  })
  .strict();

const manualReleaseTargetSchema = z
  .object({
    scope: z.literal('manual'),
  })
  .strict();

const releaseTargetRequestSchema = z.discriminatedUnion('scope', [
  classReleaseTargetSchema,
  manualReleaseTargetSchema,
]);

const canonicalClassTargetSchema = classReleaseTargetSchema.extend({
  courseId: uuidSchema,
  branchId: uuidSchema,
  packageId: uuidSchema,
});

const canonicalManualTargetSchema = manualReleaseTargetSchema.extend({
  courseId: uuidSchema,
});

const authorizedReleaseTargetSchema = z.discriminatedUnion('scope', [
  canonicalClassTargetSchema,
  canonicalManualTargetSchema,
]);

export type ReleaseTargetRequest = z.infer<typeof releaseTargetRequestSchema>;
export type AuthorizedReleaseTarget = z.infer<typeof authorizedReleaseTargetSchema>;

export interface AuthorizeReleaseTargetInput {
  readonly courseId: string;
  readonly courseCode: string;
  readonly lessonKey: string;
  readonly actorId: string;
  readonly requestedTarget: ReleaseTargetRequest;
}

export type ReleaseTargetAuthorizer = (
  client: PoolClient,
  input: AuthorizeReleaseTargetInput,
) => Promise<AuthorizedReleaseTarget | null>;

/** Operational identifiers only. Never log a snapshot, block, or free-text reason. */
export interface LessonEditionAuditEvent {
  readonly event: 'draft_saved' | 'edition_published' | 'edition_withdrawn' | 'release_created' | 'release_revoked';
  readonly courseId: string;
  readonly lessonKey: string;
  readonly actorId: string;
  readonly revision?: number;
  readonly releaseId?: string;
  readonly replacedReleaseId?: string | null;
  readonly scope?: LessonReleaseScope;
}

export type LessonEditionAuditLogger = (event: LessonEditionAuditEvent) => void;

export interface LessonEditionsServiceDeps {
  /** From the authenticated server session, never the request body. */
  readonly actorId: string;
  readonly pool: Pool;
  readonly resolveBase: AuthoritativeBaseResolver;
  readonly authorizeReleaseTarget: ReleaseTargetAuthorizer;
  readonly auditLog?: LessonEditionAuditLogger;
  readonly now?: () => Date;
  readonly authorizeCourse?: (courseCode: string) => boolean;
  readonly canPublishBlocks?: (blocks: readonly AuthorLessonBlockV1[]) => boolean;
}

const readAdminEditionSchema = z.strictObject({
  courseId: uuidSchema,
  lessonKey: lessonKeySchema,
  limit: z.number().int().min(1).max(20),
  includeWithdrawn: z.boolean(),
  includeRevoked: z.boolean(),
  revision: revisionSchema.optional(),
});

const saveDraftInputSchema = z
  .object({
    courseId: uuidSchema,
    lessonKey: lessonKeySchema,
    expectedRevision: z.number().int().min(0).max(2_147_483_646),
    expectedBaseRef: lessonBaseRefSchema,
    blocks: z.array(z.unknown()).max(4),
  })
  .strict();

const publishEditionInputSchema = z
  .object({
    courseId: uuidSchema,
    lessonKey: lessonKeySchema,
    draftRevision: revisionSchema,
    expectedRevision: revisionSchema.max(2_147_483_646),
  })
  .strict();

const withdrawEditionInputSchema = z
  .object({
    courseId: uuidSchema,
    lessonKey: lessonKeySchema,
    revision: revisionSchema,
    reason: reasonSchema,
  })
  .strict();

const releaseEditionInputSchema = z
  .object({
    courseId: uuidSchema,
    lessonKey: lessonKeySchema,
    revision: revisionSchema,
    expectedReleaseId: uuidSchema.nullable(),
    target: releaseTargetRequestSchema,
    reason: reasonSchema,
    revokeReason: reasonSchema.optional(),
    endsAt: z.date().nullable().optional(),
  })
  .strict();

const revokeReleaseInputSchema = z
  .object({
    courseId: uuidSchema,
    releaseId: uuidSchema,
    lessonKey: lessonKeySchema,
    reason: reasonSchema,
  })
  .strict();

export type SaveDraftEditionInput = z.infer<typeof saveDraftInputSchema>;
export type PublishEditionInput = z.infer<typeof publishEditionInputSchema>;
export type WithdrawEditionInput = z.infer<typeof withdrawEditionInputSchema>;
export type ReleaseEditionInput = z.infer<typeof releaseEditionInputSchema>;
export type RevokeReleaseInput = z.infer<typeof revokeReleaseInputSchema>;

interface CourseRow extends QueryResultRow {
  id: string;
  code: string;
}

interface MaxRevisionRow extends QueryResultRow {
  current_revision: number | string;
}

interface LessonEditionRow extends QueryResultRow {
  course_id: string;
  lesson_key: string;
  revision: number;
  state: LessonEditionState;
  schema_version: number;
  base_ref: unknown;
  base_snapshot: unknown;
  blocks: unknown;
  author_id: string;
  created_at: Date | string;
  published_at: Date | string | null;
}

interface LessonReleaseRow extends QueryResultRow {
  id: string;
  course_id: string;
  lesson_key: string;
  revision: number;
  scope: LessonReleaseScope;
  branch_id: string | null;
  package_id: string | null;
  class_id: string | null;
  run_key: string | null;
  starts_at: Date | string;
  ends_at: Date | string | null;
  revoked_at: Date | string | null;
  revoked_by: string | null;
  revoke_reason: string | null;
  actor_id: string;
  reason: string;
  created_at: Date | string;
}

function parseStrict<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new LessonEditionError('VALIDATION_ERROR', 422, 'Invalid request payload');
  }
  return result.data;
}

function baseRefsEqual(a: LessonBaseRef, b: LessonBaseRef): boolean {
  if (a.source !== b.source || a.contentFingerprint !== b.contentFingerprint) return false;
  if (a.source === 'legacy' && b.source === 'legacy') return a.version === b.version;
  if (a.source === 'catalog' && b.source === 'catalog') {
    return a.publishedVersion === b.publishedVersion;
  }
  return false;
}

function validateAllowedAuthorBlocks(rawBlocks: readonly unknown[]): AuthorLessonBlockV1[] {
  const blocks = rawBlocks.map((item) => parseStrict(authorLessonBlockV1Schema, item));
  for (const block of blocks) {
    if (!['simulation', 'questions', 'flashcards', 'practice'].includes(block.kind)) {
      throw new LessonEditionError('FORBIDDEN_BLOCK_OVERRIDE', 422, 'Base blocks cannot be overridden');
    }
  }
  return blocks.sort((a, b) => compareLessonBlockKind(a.kind, b.kind));
}

function isBaseOnly(snapshot: AuthorLessonViewV1): boolean {
  return snapshot.revision === undefined && snapshot.releaseId === undefined &&
    snapshot.blocks.every((block) => block.published && (block.kind === 'text' || block.kind === 'video'));
}

// P1 checks order, size, unique kinds and nested IDs across the complete lesson.
function validateComposition(snapshot: AuthorLessonViewV1, blocks: readonly AuthorLessonBlockV1[]): void {
  parseStrict(authorLessonViewV1Schema, { ...snapshot, blocks: [...snapshot.blocks, ...blocks] });
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function mapEditionRow(row: LessonEditionRow): LessonEditionRecord {
  const baseRef = lessonBaseRefSchema.safeParse(row.base_ref);
  const baseSnapshot = authorLessonViewV1Schema.safeParse(row.base_snapshot);
  const malformed = new LessonEditionError('DEPENDENCY_UNAVAILABLE', 503, 'Stored edition is malformed');
  if (row.schema_version !== 1 || !revisionSchema.safeParse(row.revision).success ||
      !['draft', 'published', 'withdrawn'].includes(row.state) ||
      (row.state === 'published' && row.published_at == null) ||
      (row.state === 'draft' && row.published_at !== null) ||
      !baseRef.success || !baseSnapshot.success ||
      !isBaseOnly(baseSnapshot.data) || baseSnapshot.data.lessonId !== row.lesson_key ||
      !baseRefsEqual(baseRef.data, baseSnapshot.data.baseRef) ||
      !Array.isArray(row.blocks) || row.blocks.length > 4) {
    throw malformed;
  }
  let blocks: AuthorLessonBlockV1[];
  try {
    blocks = validateAllowedAuthorBlocks(row.blocks);
    validateComposition(baseSnapshot.data, blocks);
  } catch {
    throw malformed;
  }
  if (row.published_at !== null && (!blocks.length || blocks.some((block) => !block.published))) {
    throw malformed;
  }
  return {
    courseId: row.course_id,
    lessonKey: row.lesson_key,
    revision: Number(row.revision),
    state: row.state,
    schemaVersion: 1,
    baseRef: baseRef.data,
    baseSnapshot: baseSnapshot.data,
    blocks,
    authorId: row.author_id,
    createdAt: toDate(row.created_at),
    publishedAt: row.published_at === null ? null : toDate(row.published_at),
  };
}

function mapReleaseRow(row: LessonReleaseRow): LessonReleaseRecord {
  return {
    id: row.id,
    courseId: row.course_id,
    lessonKey: row.lesson_key,
    revision: Number(row.revision),
    scope: row.scope,
    branchId: row.branch_id,
    packageId: row.package_id,
    classId: row.class_id,
    runKey: row.run_key,
    startsAt: toDate(row.starts_at),
    endsAt: row.ends_at === null ? null : toDate(row.ends_at),
    revokedAt: row.revoked_at === null ? null : toDate(row.revoked_at),
    revokedBy: row.revoked_by,
    revokeReason: row.revoke_reason,
    actorId: row.actor_id,
    reason: row.reason,
    createdAt: toDate(row.created_at),
  };
}

function mapStorageError(err: unknown): LessonEditionError {
  if (err instanceof LessonEditionError) return err;
  const pgCode =
    typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string'
      ? err.code
      : null;
  if (pgCode === '23505') {
    const revision = typeof err === 'object' && err !== null &&
      'constraint' in err && err.constraint === 'lesson_editions_pkey';
    return new LessonEditionError(revision ? 'REVISION_CONFLICT' : 'RELEASE_CONFLICT', 409, 'Concurrent state conflict');
  }
  if (pgCode === '23514') {
    return new LessonEditionError('VALIDATION_ERROR', 422, 'Storage constraint validation failed');
  }
  if (pgCode === '40001' || pgCode === '40P01') {
    return new LessonEditionError('RELEASE_CONFLICT', 409, 'Transaction conflict; retry required');
  }
  return new LessonEditionError('DEPENDENCY_UNAVAILABLE', 503, 'Catalog storage operation failed');
}

export function createLessonEditionsService(deps: LessonEditionsServiceDeps) {
  const actorId = parseStrict(uuidSchema, deps.actorId);
  const now = deps.now ?? (() => new Date());

  async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    let client: PoolClient;
    try {
      client = await deps.pool.connect();
    } catch {
      throw new LessonEditionError('DEPENDENCY_UNAVAILABLE', 503, 'Catalog storage unavailable');
    }
    let began = false;
    let discard = true;
    try {
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      began = true;
      discard = false;
      const result = await fn(client);
      const commit = await client.query('COMMIT');
      began = false;
      if (commit.command !== 'COMMIT') {
        throw new LessonEditionError('DEPENDENCY_UNAVAILABLE', 503, 'Catalog transaction was not committed');
      }
      return result;
    } catch (err) {
      if (began) {
        try {
          await client.query('ROLLBACK');
        } catch {
          discard = true; // A failed rollback must not return an open transaction to the pool.
        }
      }
      throw mapStorageError(err);
    } finally {
      client.release(discard);
    }
  }

  async function lockCourse(client: PoolClient, courseId: string): Promise<CourseRow> {
    const res = await client.query<CourseRow>(
      'SELECT id, code FROM courses WHERE id = $1 FOR UPDATE',
      [courseId],
    );
    const course = res.rows[0];
    if (!course) {
      throw new LessonEditionError('NOT_FOUND', 404, 'Course not found');
    }
    if (deps.authorizeCourse && !deps.authorizeCourse(course.code)) throw new LessonEditionError('NOT_FOUND', 404, 'Course not found');
    return course;
  }

  function assertLessonScopeValid(courseCode: string, lessonKey: string): void {
    if (!isValidUuid(lessonKey) && !isAllowedLegacyLessonSlug(courseCode, lessonKey)) {
      throw new LessonEditionError('VALIDATION_ERROR', 422, 'Lesson key is not valid for this course');
    }
  }

  async function resolveAndVerifyBase(
    client: PoolClient,
    course: CourseRow,
    lessonKey: string,
    expectedBaseRef?: LessonBaseRef,
    expectedSnapshot?: AuthorLessonViewV1,
  ): Promise<AuthoritativeBaseResolution> {
    let resolved: AuthoritativeBaseResolution | null;
    try {
      resolved = await deps.resolveBase(client, {
        courseId: course.id,
        courseCode: course.code,
        lessonKey,
      });
    } catch {
      throw new LessonEditionError(
        'DEPENDENCY_UNAVAILABLE',
        503,
        'Authoritative lesson base resolver unavailable',
      );
    }
    if (!resolved) {
      throw new LessonEditionError('NOT_FOUND', 404, 'Authoritative published base lesson not found');
    }

    const parsedRef = lessonBaseRefSchema.safeParse(resolved.baseRef);
    const parsedSnap = authorLessonViewV1Schema.safeParse(resolved.baseSnapshot);
    if (!parsedRef.success || !parsedSnap.success) {
      throw new LessonEditionError(
        'DEPENDENCY_UNAVAILABLE',
        503,
        'Authoritative lesson base resolver returned invalid contract',
      );
    }
    if (
      parsedSnap.data.courseCode !== course.code ||
      parsedSnap.data.lessonId !== lessonKey ||
      !baseRefsEqual(parsedSnap.data.baseRef, parsedRef.data) ||
      !isBaseOnly(parsedSnap.data)
    ) {
      throw new LessonEditionError(
        'DEPENDENCY_UNAVAILABLE',
        503,
        'Authoritative lesson base identity mismatch',
      );
    }
    // JSONB omits optional undefined properties. Compare the same persisted representation.
    if ((expectedBaseRef && !baseRefsEqual(expectedBaseRef, parsedRef.data)) ||
        (expectedSnapshot && !isDeepStrictEqual(expectedSnapshot, JSON.parse(JSON.stringify(parsedSnap.data))))) {
      throw new LessonEditionError(
        'STALE_BASE',
        409,
        'Authoritative published base has changed; reload base before saving or releasing',
      );
    }
    return { baseRef: parsedRef.data, baseSnapshot: parsedSnap.data };
  }

  async function assertExpectedRevision(
    client: PoolClient,
    courseId: string,
    lessonKey: string,
    expectedRevision: number,
  ): Promise<void> {
    const revRes = await client.query<MaxRevisionRow>(
      `SELECT COALESCE(MAX(revision), 0) AS current_revision
       FROM lesson_editions
       WHERE course_id = $1 AND lesson_key = $2`,
      [courseId, lessonKey],
    );
    const currentRevision = Number(revRes.rows[0]?.current_revision);
    if (!Number.isSafeInteger(currentRevision) || currentRevision < 0) {
      throw new LessonEditionError('DEPENDENCY_UNAVAILABLE', 503, 'Invalid current revision');
    }
    if (currentRevision !== expectedRevision) {
      throw new LessonEditionError(
        'REVISION_CONFLICT',
        409,
        'Expected revision does not match current latest revision',
      );
    }
  }

  function emitAudit(event: LessonEditionAuditEvent): void {
    // This optional notification is best effort. The audit columns were committed atomically.
    try {
      void Promise.resolve(deps.auditLog?.(event)).catch(() => undefined);
    } catch {
      // Do not report a failed write or invite a retry after COMMIT.
    }
  }

  return {
    /** Admin only. Filtering history must never change the revision used for the next write. */
    async readAdminEdition(rawInput: z.infer<typeof readAdminEditionSchema>) {
      const input = parseStrict(readAdminEditionSchema, rawInput);
      return withTransaction(async client => {
        const course = await lockCourse(client, input.courseId);
        assertLessonScopeValid(course.code, input.lessonKey);
        const key = [course.id, input.lessonKey];
        const head = await client.query<LessonEditionRow>(
          `SELECT course_id, lesson_key, revision, state, schema_version, base_ref, base_snapshot,
                  blocks, author_id, created_at, published_at
           FROM lesson_editions WHERE course_id = $1 AND lesson_key = $2
           ORDER BY revision DESC LIMIT 1`, key);
        const latest = head.rows[0] ? mapEditionRow(head.rows[0]) : null;
        let base: AuthoritativeBaseResolution | null;
        try {
          base = await resolveAndVerifyBase(client, course, input.lessonKey);
        } catch (error) {
          // Keep history and revoke controls available after the base was unpublished.
          if (!latest || !(error instanceof LessonEditionError) || error.kind !== 'NOT_FOUND') throw error;
          base = null;
        }
        const history = await client.query<LessonEditionRow>(
          `SELECT course_id, lesson_key, revision, state, schema_version, base_ref, base_snapshot,
                  blocks, author_id, created_at, published_at
           FROM lesson_editions WHERE course_id = $1 AND lesson_key = $2
             AND ($3::integer IS NULL OR revision = $3) AND ($4::boolean OR state <> 'withdrawn')
           ORDER BY revision DESC LIMIT $5`,
          [...key, input.revision ?? null, input.includeWithdrawn, input.limit]);
        const releases = await client.query<LessonReleaseRow>(
          `SELECT id, course_id, lesson_key, revision, scope, branch_id, package_id, class_id,
                  run_key, starts_at, ends_at, revoked_at, revoked_by, revoke_reason, actor_id, reason, created_at
           FROM lesson_releases WHERE course_id = $1 AND lesson_key = $2
             AND ($3::integer IS NULL OR revision = $3) AND ($4::boolean OR revoked_at IS NULL)
           ORDER BY (revoked_at IS NULL) DESC, created_at DESC, id DESC LIMIT $5`,
          [...key, input.revision ?? null, input.includeRevoked, input.limit]);
        return {
          courseId: course.id, lessonKey: input.lessonKey, base,
          latestRevision: latest?.revision ?? 0, latestState: latest?.state ?? null,
          activeDraft: latest?.state === 'draft' ? latest : null,
          editions: history.rows.map(mapEditionRow), releases: releases.rows.map(mapReleaseRow),
        };
      });
    },

    /**
     * Saves a new immutable draft revision. Never auto-publishes or assigns a release.
     */
    async saveDraftEdition(rawInput: SaveDraftEditionInput): Promise<LessonEditionRecord> {
      const input = parseStrict(saveDraftInputSchema, rawInput);
      const validatedBlocks = validateAllowedAuthorBlocks(input.blocks);

      const record = await withTransaction(async (client) => {
        const course = await lockCourse(client, input.courseId);
        assertLessonScopeValid(course.code, input.lessonKey);
        const resolved = await resolveAndVerifyBase(
          client,
          course,
          input.lessonKey,
          input.expectedBaseRef,
        );
        validateComposition(resolved.baseSnapshot, validatedBlocks);
        await assertExpectedRevision(client, course.id, input.lessonKey, input.expectedRevision);

        const nextRevision = input.expectedRevision + 1;
        const insertRes = await client.query<LessonEditionRow>(
          `INSERT INTO lesson_editions (
             course_id, lesson_key, revision, state, schema_version,
             base_ref, base_snapshot, blocks, author_id, published_at
           )
           VALUES ($1, $2, $3, 'draft', 1, $4::jsonb, $5::jsonb, $6::jsonb, $7, NULL)
           RETURNING course_id, lesson_key, revision, state, schema_version,
                     base_ref, base_snapshot, blocks, author_id, created_at, published_at`,
          [
            course.id,
            input.lessonKey,
            nextRevision,
            JSON.stringify(resolved.baseRef),
            JSON.stringify(resolved.baseSnapshot),
            JSON.stringify(validatedBlocks),
            actorId,
          ],
        );
        const row = insertRes.rows[0];
        if (!row) {
          throw new LessonEditionError('DEPENDENCY_UNAVAILABLE', 503, 'Failed to persist draft edition');
        }
        return mapEditionRow(row);
      });

      emitAudit({
        event: 'draft_saved',
        courseId: record.courseId,
        lessonKey: record.lessonKey,
        revision: record.revision,
        actorId: record.authorId,
      });
      return record;
    },

    /**
     * Publishes an existing draft revision by persisting a new immutable published revision
     * containing only published=true filtered selected author blocks. Does not release.
     */
    async publishEdition(rawInput: PublishEditionInput): Promise<LessonEditionRecord> {
      const input = parseStrict(publishEditionInputSchema, rawInput);
      if (input.draftRevision !== input.expectedRevision) {
        throw new LessonEditionError('REVISION_CONFLICT', 409, 'Only the latest draft can be published');
      }
      const record = await withTransaction(async (client) => {
        const course = await lockCourse(client, input.courseId);
        assertLessonScopeValid(course.code, input.lessonKey);
        await assertExpectedRevision(client, course.id, input.lessonKey, input.expectedRevision);

        const draftRes = await client.query<LessonEditionRow>(
          `SELECT course_id, lesson_key, revision, state, schema_version,
                  base_ref, base_snapshot, blocks, author_id, created_at, published_at
           FROM lesson_editions
           WHERE course_id = $1 AND lesson_key = $2 AND revision = $3 FOR SHARE`,
          [course.id, input.lessonKey, input.draftRevision],
        );
        const draftRow = draftRes.rows[0];
        if (!draftRow) {
          throw new LessonEditionError('NOT_FOUND', 404, 'Draft edition revision not found');
        }
        const draft = mapEditionRow(draftRow);
        if (draft.state !== 'draft') {
          throw new LessonEditionError(
            'EDITION_STATE_CONFLICT',
            409,
            'Only draft revisions can be published',
          );
        }

        const resolved = await resolveAndVerifyBase(client, course, input.lessonKey, draft.baseRef, draft.baseSnapshot);
        const publishedBlocks = draft.blocks.filter((block) => block.published);
        if (deps.canPublishBlocks && !deps.canPublishBlocks(publishedBlocks)) throw new LessonEditionError("VALIDATION_ERROR", 422, "Renderer unavailable");
        if (publishedBlocks.length === 0) {
          throw new LessonEditionError(
            'VALIDATION_ERROR',
            422,
            'Cannot publish edition without at least one published author block',
          );
        }

        const nextRevision = input.expectedRevision + 1;
        const insertRes = await client.query<LessonEditionRow>(
          `INSERT INTO lesson_editions (
             course_id, lesson_key, revision, state, schema_version,
             base_ref, base_snapshot, blocks, author_id, published_at
           )
           VALUES ($1, $2, $3, 'published', 1, $4::jsonb, $5::jsonb, $6::jsonb, $7, statement_timestamp())
           RETURNING course_id, lesson_key, revision, state, schema_version,
                     base_ref, base_snapshot, blocks, author_id, created_at, published_at`,
          [
            course.id,
            input.lessonKey,
            nextRevision,
            JSON.stringify(resolved.baseRef),
            JSON.stringify(resolved.baseSnapshot),
            JSON.stringify(publishedBlocks),
            actorId,
          ],
        );
        const row = insertRes.rows[0];
        if (!row) {
          throw new LessonEditionError('DEPENDENCY_UNAVAILABLE', 503, 'Failed to persist published edition');
        }
        return mapEditionRow(row);
      });

      emitAudit({
        event: 'edition_published',
        courseId: record.courseId,
        lessonKey: record.lessonKey,
        revision: record.revision,
        actorId,
      });
      return record;
    },

    /**
     * Transitions an edition to withdrawn without mutating its immutable content.
     * Refuses while any unrevoked release still references the edition.
     */
    async withdrawEdition(rawInput: WithdrawEditionInput): Promise<LessonEditionRecord> {
      const input = parseStrict(withdrawEditionInputSchema, rawInput);

      const record = await withTransaction(async (client) => {
        const course = await lockCourse(client, input.courseId);
        assertLessonScopeValid(course.code, input.lessonKey);
        const editionRes = await client.query<LessonEditionRow>(
          `SELECT course_id, lesson_key, revision, state, schema_version,
                  base_ref, base_snapshot, blocks, author_id, created_at, published_at
           FROM lesson_editions
           WHERE course_id = $1 AND lesson_key = $2 AND revision = $3 FOR UPDATE`,
          [course.id, input.lessonKey, input.revision],
        );
        const existing = editionRes.rows[0];
        if (!existing) {
          throw new LessonEditionError('NOT_FOUND', 404, 'Lesson edition not found');
        }
        if (existing.state === 'withdrawn') {
          throw new LessonEditionError('EDITION_STATE_CONFLICT', 409, 'Lesson edition already withdrawn');
        }

        const activeRel = await client.query<{ id: string }>(
          `SELECT id
           FROM lesson_releases
           WHERE course_id = $1 AND lesson_key = $2 AND revision = $3 AND revoked_at IS NULL
           LIMIT 1`,
          [course.id, input.lessonKey, input.revision],
        );
        if (activeRel.rows.length > 0) {
          throw new LessonEditionError(
            'EDITION_STATE_CONFLICT',
            409,
            'Cannot withdraw edition with unrevoked releases',
          );
        }

        const updateRes = await client.query<LessonEditionRow>(
          `UPDATE lesson_editions
           SET state = 'withdrawn', withdrawn_at = statement_timestamp(),
               withdrawn_by = $4, withdraw_reason = $5
           WHERE course_id = $1 AND lesson_key = $2 AND revision = $3 AND state <> 'withdrawn'
           RETURNING course_id, lesson_key, revision, state, schema_version,
                     base_ref, base_snapshot, blocks, author_id, created_at, published_at`,
          [course.id, input.lessonKey, input.revision, actorId, input.reason],
        );
        const updated = updateRes.rows[0];
        if (!updated) {
          throw new LessonEditionError('EDITION_STATE_CONFLICT', 409, 'Failed to withdraw edition');
        }
        return mapEditionRow(updated);
      });

      emitAudit({
        event: 'edition_withdrawn',
        courseId: record.courseId,
        lessonKey: record.lessonKey,
        revision: record.revision,
        actorId,
      });
      return record;
    },

    /**
     * Releases a published edition to a canonical authorized class or manual target.
     * Atomically revokes expectedReleaseId (if replacing) and inserts the new release
     * under the locked course row.
     */
    async releaseEdition(rawInput: ReleaseEditionInput): Promise<LessonReleaseRecord> {
      const input = parseStrict(releaseEditionInputSchema, rawInput);
      const effectiveStart = now();
      if (input.endsAt !== undefined && input.endsAt !== null) {
        if (input.endsAt.getTime() <= effectiveStart.getTime()) {
          throw new LessonEditionError(
            'INVALID_DATE_RANGE',
            422,
            'Release end timestamp must be strictly after start timestamp',
          );
        }
      }

      const { release, replacedReleaseId } = await withTransaction(async (client) => {
        const course = await lockCourse(client, input.courseId);
        assertLessonScopeValid(course.code, input.lessonKey);

        const editionRes = await client.query<LessonEditionRow>(
          `SELECT course_id, lesson_key, revision, state, schema_version,
                  base_ref, base_snapshot, blocks, author_id, created_at, published_at
           FROM lesson_editions
           WHERE course_id = $1 AND lesson_key = $2 AND revision = $3 FOR SHARE`,
          [course.id, input.lessonKey, input.revision],
        );
        const editionRow = editionRes.rows[0];
        if (!editionRow) {
          throw new LessonEditionError('NOT_FOUND', 404, 'Lesson edition not found');
        }
        const edition = mapEditionRow(editionRow);
        if (edition.state !== 'published') {
          throw new LessonEditionError(
            'EDITION_STATE_CONFLICT',
            409,
            'Only published editions can be released',
          );
        }

        if (deps.canPublishBlocks && !deps.canPublishBlocks(edition.blocks)) throw new LessonEditionError("VALIDATION_ERROR", 422, "Renderer unavailable");
        // Re-verify authoritative base is still current before releasing.
        await resolveAndVerifyBase(client, course, input.lessonKey, edition.baseRef, edition.baseSnapshot);

        let rawCanonical: AuthorizedReleaseTarget | null;
        try {
          rawCanonical = await deps.authorizeReleaseTarget(client, {
            courseId: course.id,
            courseCode: course.code,
            lessonKey: input.lessonKey,
            actorId,
            requestedTarget: { ...input.target },
          });
        } catch {
          throw new LessonEditionError(
            'DEPENDENCY_UNAVAILABLE',
            503,
            'Release target authorizer unavailable',
          );
        }
        if (!rawCanonical) {
          throw new LessonEditionError('UNAUTHORIZED_TARGET', 422, 'Release target is not authorized');
        }

        const parsedCanonical = authorizedReleaseTargetSchema.safeParse(rawCanonical);
        if (
          !parsedCanonical.success ||
          parsedCanonical.data.courseId !== course.id ||
          parsedCanonical.data.scope !== input.target.scope ||
          (parsedCanonical.data.scope === 'class' && (input.target.scope !== 'class' ||
            parsedCanonical.data.classId !== input.target.classId || parsedCanonical.data.runKey !== input.target.runKey))
        ) {
          throw new LessonEditionError(
            'UNAUTHORIZED_TARGET',
            422,
            'Release target authorization mismatch',
          );
        }
        const canonical = parsedCanonical.data;

        if (canonical.scope === 'class') {
          const pkgRes = await client.query<{ id: string }>(
            'SELECT id FROM course_packages WHERE id = $1 AND course_id = $2 FOR SHARE',
            [canonical.packageId, course.id],
          );
          if (pkgRes.rows.length !== 1) {
            throw new LessonEditionError(
              'PACKAGE_COURSE_MISMATCH',
              422,
              'Package does not belong to course',
            );
          }
        }

        // Check unrevoked release slot (expired releases still block until explicitly revoked).
        const activeRes =
          canonical.scope === 'class'
            ? await client.query<LessonReleaseRow>(
                `SELECT id, course_id, lesson_key, revision, scope,
                        branch_id, package_id, class_id, run_key,
                        starts_at, ends_at, revoked_at, revoked_by, revoke_reason,
                        actor_id, reason, created_at
                 FROM lesson_releases
                 WHERE course_id = $1
                   AND lesson_key = $2
                   AND scope = 'class'
                   AND branch_id = $3
                   AND package_id = $4
                   AND class_id = $5
                   AND run_key = $6
                   AND revoked_at IS NULL FOR UPDATE`,
                [
                  course.id,
                  input.lessonKey,
                  canonical.branchId,
                  canonical.packageId,
                  canonical.classId,
                  canonical.runKey,
                ],
              )
            : await client.query<LessonReleaseRow>(
                `SELECT id, course_id, lesson_key, revision, scope,
                        branch_id, package_id, class_id, run_key,
                        starts_at, ends_at, revoked_at, revoked_by, revoke_reason,
                        actor_id, reason, created_at
                 FROM lesson_releases
                 WHERE course_id = $1
                   AND lesson_key = $2
                   AND scope = 'manual'
                   AND revoked_at IS NULL FOR UPDATE`,
                [course.id, input.lessonKey],
              );

        if (activeRes.rows.length > 1) {
          throw new LessonEditionError('RELEASE_CONFLICT', 409, 'Multiple active releases detected');
        }
        const current = activeRes.rows[0] ?? null;
        if (input.expectedReleaseId === null && current !== null) {
          throw new LessonEditionError(
            'RELEASE_CONFLICT',
            409,
            'An unrevoked release already exists for this target; revoke or pass expectedReleaseId',
          );
        }
        if (
          input.expectedReleaseId !== null &&
          (current === null || current.id !== input.expectedReleaseId)
        ) {
          throw new LessonEditionError(
            'RELEASE_CONFLICT',
            409,
            'Expected active release identifier does not match current release',
          );
        }

        if (current !== null) {
          const revokeRes = await client.query<{ id: string }>(
            `UPDATE lesson_releases
             SET revoked_at = statement_timestamp(),
                 revoked_by = $3,
                 revoke_reason = $4
             WHERE id = $1 AND course_id = $2 AND lesson_key = $5 AND revoked_at IS NULL
             RETURNING id`,
            [current.id, course.id, actorId, input.revokeReason ?? input.reason, input.lessonKey],
          );
          if (revokeRes.rows.length !== 1) {
            throw new LessonEditionError('RELEASE_CONFLICT', 409, 'Failed to revoke prior release');
          }
        }

        const insertRes = await client.query<LessonReleaseRow>(
          `INSERT INTO lesson_releases (
             course_id, lesson_key, revision, scope,
             branch_id, package_id, class_id, run_key,
             starts_at, ends_at, actor_id, reason
           )
           VALUES (
             $1, $2, $3, $4,
             $5, $6, $7, $8,
             statement_timestamp(), $9::timestamptz, $10, $11
           )
           RETURNING id, course_id, lesson_key, revision, scope,
                     branch_id, package_id, class_id, run_key,
                     starts_at, ends_at, revoked_at, revoked_by, revoke_reason,
                     actor_id, reason, created_at`,
          [
            course.id,
            input.lessonKey,
            input.revision,
            canonical.scope,
            canonical.scope === 'class' ? canonical.branchId : null,
            canonical.scope === 'class' ? canonical.packageId : null,
            canonical.scope === 'class' ? canonical.classId : null,
            canonical.scope === 'class' ? canonical.runKey : null,
            input.endsAt ?? null,
            actorId,
            input.reason,
          ],
        );
        const inserted = insertRes.rows[0];
        if (!inserted) {
          throw new LessonEditionError('DEPENDENCY_UNAVAILABLE', 503, 'Failed to create release');
        }
        return { release: mapReleaseRow(inserted), replacedReleaseId: current?.id ?? null };
      });

      emitAudit({
        event: 'release_created',
        courseId: release.courseId,
        lessonKey: release.lessonKey,
        revision: release.revision,
        releaseId: release.id,
        replacedReleaseId,
        scope: release.scope,
        actorId: release.actorId,
      });
      return release;
    },

    /**
     * Revokes an exact unrevoked release. The reason stays in the database.
     */
    async revokeRelease(rawInput: RevokeReleaseInput): Promise<LessonReleaseRecord> {
      const input = parseStrict(revokeReleaseInputSchema, rawInput);

      const revoked = await withTransaction(async (client) => {
        const course = await lockCourse(client, input.courseId);
        assertLessonScopeValid(course.code, input.lessonKey);
        const existingRes = await client.query<LessonReleaseRow>(
          `SELECT id, course_id, lesson_key, revision, scope,
                  branch_id, package_id, class_id, run_key,
                  starts_at, ends_at, revoked_at, revoked_by, revoke_reason,
                  actor_id, reason, created_at
           FROM lesson_releases
           WHERE id = $1 AND course_id = $2 AND lesson_key = $3 FOR UPDATE`,
          [input.releaseId, course.id, input.lessonKey],
        );
        const existing = existingRes.rows[0];
        if (!existing) {
          throw new LessonEditionError('NOT_FOUND', 404, 'Lesson release not found');
        }
        if (existing.revoked_at !== null) {
          throw new LessonEditionError('RELEASE_CONFLICT', 409, 'Lesson release is already revoked');
        }

        const updateRes = await client.query<LessonReleaseRow>(
          `UPDATE lesson_releases
           SET revoked_at = statement_timestamp(),
               revoked_by = $3,
               revoke_reason = $4
           WHERE id = $1 AND course_id = $2 AND lesson_key = $5 AND revoked_at IS NULL
           RETURNING id, course_id, lesson_key, revision, scope,
                     branch_id, package_id, class_id, run_key,
                     starts_at, ends_at, revoked_at, revoked_by, revoke_reason,
                     actor_id, reason, created_at`,
          [input.releaseId, course.id, actorId, input.reason, input.lessonKey],
        );
        const row = updateRes.rows[0];
        if (!row) {
          throw new LessonEditionError('RELEASE_CONFLICT', 409, 'Release was already revoked');
        }
        return mapReleaseRow(row);
      });

      emitAudit({
        event: 'release_revoked',
        courseId: revoked.courseId,
        lessonKey: revoked.lessonKey,
        revision: revoked.revision,
        releaseId: revoked.id,
        scope: revoked.scope,
        actorId,
      });
      return revoked;
    },
  };
}
