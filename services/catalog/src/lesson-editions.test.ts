// Real P1 contracts, synthetic content, mocked pg and server callbacks. No live database.
import type { Pool, PoolClient, QueryResult } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { toStudentLessonView, type AuthorLessonBlockV1 } from '@spacex/contracts';
import {
  createLessonEditionsService,
  LessonEditionError,
  type AuthoritativeBaseResolver,
  type AuthoritativeBaseResolution,
  type LessonEditionAuditEvent,
  type ReleaseTargetAuthorizer,
} from './lesson-editions.js';

const COURSE_ID = '11111111-1111-4111-8111-111111111111';
const PACKAGE_ID = '22222222-2222-4222-8222-222222222222';
const AUTHOR_ID = '33333333-3333-4333-8333-333333333333';
const ACTOR_ID = '44444444-4444-4444-8444-444444444444';
const RELEASE_ID_1 = '55555555-5555-4555-8555-555555555555';
const RELEASE_ID_2 = '66666666-6666-4666-8666-666666666666';
const FP_V1 = 'a'.repeat(64);
const FP_V2 = 'b'.repeat(64);
const FIXED_NOW = new Date('2026-12-26T00:00:00.000Z');
const LESSON_ID = 'a1111111-1111-4111-8111-111111111111';
const BRANCH_ID = 'b1111111-1111-4111-8111-111111111111';
const CLASS_ID = 'c1111111-1111-4111-8111-111111111111';
const simulation: AuthorLessonBlockV1 = {
  schemaVersion: 1, id: '71111111-1111-4111-8111-111111111111', published: true,
  kind: 'simulation', templateVersion: 1, description: 'Trace sum',
  config: { template: 'python-sum-v1', numbers: [1, 2] },
};
const draftQuestion: AuthorLessonBlockV1 = {
  schemaVersion: 1, id: '72111111-1111-4111-8111-111111111111', kind: 'questions',
  published: false, quizId: '73111111-1111-4111-8111-111111111111',
  questions: [{
    id: '74111111-1111-4111-8111-111111111111', prompt: 'Choose one',
    choices: [
      { id: '75111111-1111-4111-8111-111111111111', text: 'A' },
      { id: '76111111-1111-4111-8111-111111111111', text: 'B' },
    ],
    correctChoiceId: '75111111-1111-4111-8111-111111111111', explanation: 'private', skill: 'python.foo',
  }],
};

interface RecordedQuery {
  sql: string;
  params: readonly unknown[] | undefined;
}

type QueryHandler = (sql: string, params?: readonly unknown[]) => QueryResult | Promise<QueryResult>;

function createMockDb(handler: QueryHandler, fault?: 'rollback' | 'commit') {
  const queries: RecordedQuery[] = [];
  const release = vi.fn();

  const client = {
    query: vi.fn(async (sql: string, params?: readonly unknown[]) => {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      queries.push({ sql: normalized, params });
      if (normalized === 'BEGIN ISOLATION LEVEL READ COMMITTED' || normalized === 'COMMIT' || normalized === 'ROLLBACK') {
        if (normalized === 'ROLLBACK' && fault === 'rollback') throw new Error('Transport lost');
        const command = normalized === 'COMMIT' && fault === 'commit' ? 'ROLLBACK' : normalized.split(' ')[0];
        return { command, rows: [], rowCount: 0 } as unknown as QueryResult;
      }
      return handler(normalized, params);
    }),
    release,
  } as unknown as PoolClient;

  const pool = {
    connect: vi.fn(async () => client),
  } as unknown as Pool;

  return { pool, client, queries, release };
}

function makeCatalogBase(
  overrides: { courseCode?: string; lessonId?: string; publishedVersion?: number; fp?: string } = {},
): AuthoritativeBaseResolution {
  const courseCode = overrides.courseCode ?? 'SYNTH-CAT-01';
  const lessonId = overrides.lessonId ?? LESSON_ID;
  const baseRef = {
    source: 'catalog' as const,
    publishedVersion: overrides.publishedVersion ?? 3,
    contentFingerprint: overrides.fp ?? FP_V1,
  };
  return {
    baseRef,
    baseSnapshot: {
      schemaVersion: 1 as const,
      courseCode,
      lessonId,
      title: 'Synthetic Unit 1',
      baseRef,
      blocks: [],
    },
  };
}

function makeEditionRow(overrides: Record<string, unknown> = {}) {
  const base = makeCatalogBase();
  return {
    course_id: COURSE_ID,
    lesson_key: LESSON_ID,
    revision: 1,
    state: 'draft',
    schema_version: 1,
    base_ref: base.baseRef,
    base_snapshot: base.baseSnapshot,
    blocks: overrides.state === 'published' ? [simulation] : [simulation, draftQuestion],
    author_id: AUTHOR_ID,
    created_at: FIXED_NOW,
    published_at: null,
    ...overrides,
  };
}

function makeReleaseRow(overrides: Record<string, unknown> = {}) {
  return {
    id: RELEASE_ID_1,
    course_id: COURSE_ID,
    lesson_key: LESSON_ID,
    revision: 2,
    scope: 'class',
    branch_id: BRANCH_ID,
    package_id: PACKAGE_ID,
    class_id: CLASS_ID,
    run_key: 'run-canonical',
    starts_at: FIXED_NOW,
    ends_at: null,
    revoked_at: null,
    revoked_by: null,
    revoke_reason: null,
    actor_id: ACTOR_ID,
    reason: 'Initial class rollout',
    created_at: FIXED_NOW,
    ...overrides,
  };
}

describe('createLessonEditionsService (mocked pg transactions & resolvers)', () => {
  it('saves a new immutable draft under locked course row and verifies exact SQL sequence & params', async () => {
    const base = makeCatalogBase();
    const { pool, client, queries, release } = createMockDb((sql) => {
      if (sql.startsWith('SELECT id, code FROM courses')) {
        return { rows: [{ id: COURSE_ID, code: 'SYNTH-CAT-01' }], rowCount: 1 } as QueryResult;
      }
      if (sql.includes('MAX(revision)')) {
        return { rows: [{ current_revision: 0 }], rowCount: 1 } as QueryResult;
      }
      if (sql.startsWith('INSERT INTO lesson_editions')) {
        return { rows: [makeEditionRow({ revision: 1, state: 'draft', published_at: null })], rowCount: 1 } as QueryResult;
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });

    const resolveBase = vi.fn<AuthoritativeBaseResolver>(async (txClient, scope) => {
      expect(txClient).toBe(client);
      expect(scope).toEqual({
        courseId: COURSE_ID,
        courseCode: 'SYNTH-CAT-01',
        lessonKey: LESSON_ID,
      });
      return base;
    });
    const authorizeReleaseTarget = vi.fn<ReleaseTargetAuthorizer>();
    const auditEvents: LessonEditionAuditEvent[] = [];

    const service = createLessonEditionsService({
      actorId: AUTHOR_ID,
      pool,
      resolveBase,
      authorizeReleaseTarget,
      auditLog: (e) => auditEvents.push(e),
      now: () => FIXED_NOW,
    });

    const saved = await service.saveDraftEdition({
      courseId: COURSE_ID,
      lessonKey: LESSON_ID,
      expectedRevision: 0,
      expectedBaseRef: base.baseRef,
      blocks: [draftQuestion, simulation],
    });

    expect(saved.revision).toBe(1);
    expect(saved.state).toBe('draft');
    expect(saved.publishedAt).toBeNull();
    expect(authorizeReleaseTarget).not.toHaveBeenCalled();
    expect(queries.map((q) => q.sql.split(' ').slice(0, 3).join(' '))).toEqual([
      'BEGIN ISOLATION LEVEL',
      'SELECT id, code',
      'SELECT COALESCE(MAX(revision), 0)',
      'INSERT INTO lesson_editions',
      'COMMIT',
    ]);
    expect(queries[1]).toEqual({
      sql: 'SELECT id, code FROM courses WHERE id = $1 FOR UPDATE',
      params: [COURSE_ID],
    });
    expect(queries[2]?.params).toEqual([COURSE_ID, LESSON_ID]);
    expect(queries[3]?.params?.[0]).toBe(COURSE_ID);
    expect(queries[3]?.params?.[1]).toBe(LESSON_ID);
    expect(queries[3]?.params?.[2]).toBe(1);
    expect(queries[3]?.params?.[6]).toBe(AUTHOR_ID);
    expect(JSON.parse(String(queries[3]?.params?.[4]))).toEqual(base.baseSnapshot);
    expect(JSON.parse(String(queries[3]?.params?.[5]))).toEqual([simulation, draftQuestion]);
    expect(release).toHaveBeenCalledTimes(1);
    expect(auditEvents).toEqual([
      {
        event: 'draft_saved',
        courseId: COURSE_ID,
        lessonKey: LESSON_ID,
        revision: 1,
        actorId: AUTHOR_ID,
      },
    ]);
  });

  it('rejects optimistic concurrency revision mismatch with 409 and rolls back', async () => {
    const base = makeCatalogBase();
    const { pool, queries, release } = createMockDb((sql) => {
      if (sql.startsWith('SELECT id, code FROM courses')) {
        return { rows: [{ id: COURSE_ID, code: 'SYNTH-CAT-01' }], rowCount: 1 } as QueryResult;
      }
      if (sql.includes('MAX(revision)')) {
        return { rows: [{ current_revision: 2 }], rowCount: 1 } as QueryResult;
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });

    const service = createLessonEditionsService({
      actorId: ACTOR_ID,
      pool,
      resolveBase: vi.fn(async () => base),
      authorizeReleaseTarget: vi.fn(),
    });

    await expect(
      service.saveDraftEdition({
        courseId: COURSE_ID,
        lessonKey: LESSON_ID,
        expectedRevision: 1,
        expectedBaseRef: base.baseRef,
        blocks: [simulation],
      }),
    ).rejects.toMatchObject({ statusCode: 409, kind: 'REVISION_CONFLICT' });

    expect(queries.at(-1)?.sql).toBe('ROLLBACK');
    expect(queries.some((q) => q.sql.startsWith('INSERT'))).toBe(false);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('fails closed on stale base fingerprint (409) and missing base source (404) with rollback', async () => {
    const { pool, queries, release } = createMockDb((sql) => {
      if (sql.startsWith('SELECT id, code FROM courses')) {
        return { rows: [{ id: COURSE_ID, code: 'SYNTH-CAT-01' }], rowCount: 1 } as QueryResult;
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });

    const staleService = createLessonEditionsService({
      actorId: ACTOR_ID,
      pool,
      resolveBase: vi.fn(async () => makeCatalogBase({ fp: FP_V2 })),
      authorizeReleaseTarget: vi.fn(),
    });

    await expect(
      staleService.saveDraftEdition({
        courseId: COURSE_ID,
        lessonKey: LESSON_ID,
        expectedRevision: 0,
        expectedBaseRef: makeCatalogBase({ fp: FP_V1 }).baseRef,
        blocks: [simulation],
      }),
    ).rejects.toMatchObject({ statusCode: 409, kind: 'STALE_BASE' });

    expect(queries.at(-1)?.sql).toBe('ROLLBACK');

    const missingService = createLessonEditionsService({
      actorId: ACTOR_ID,
      pool,
      resolveBase: vi.fn(async () => null),
      authorizeReleaseTarget: vi.fn(),
    });

    await expect(
      missingService.saveDraftEdition({
        courseId: COURSE_ID,
        lessonKey: LESSON_ID,
        expectedRevision: 0,
        expectedBaseRef: makeCatalogBase().baseRef,
        blocks: [simulation],
      }),
    ).rejects.toMatchObject({ statusCode: 404, kind: 'NOT_FOUND' });

    expect(release).toHaveBeenCalledTimes(2);
  });

  it('forbids overriding legacy text/video blocks and rejects untrusted caller snapshot/verified fields (422)', async () => {
    const { pool } = createMockDb(() => {
      throw new Error('DB should not be touched on validation rejection');
    });

    const service = createLessonEditionsService({
      actorId: ACTOR_ID,
      pool,
      resolveBase: vi.fn(),
      authorizeReleaseTarget: vi.fn(),
    });

    for (const forbidden of [
      { schemaVersion: 1, id: LESSON_ID, kind: 'text', published: true, body: 'replacement' },
      { schemaVersion: 1, id: LESSON_ID, kind: 'video', published: true,
        title: 'replacement', source: 'https://example.org/video', mediaId: PACKAGE_ID },
    ]) {
      await expect(
        service.saveDraftEdition({
          courseId: COURSE_ID,
          lessonKey: LESSON_ID,
          expectedRevision: 0,
          expectedBaseRef: makeCatalogBase().baseRef,
          blocks: [forbidden],
        }),
      ).rejects.toMatchObject({ statusCode: 422, kind: 'FORBIDDEN_BLOCK_OVERRIDE' });
    }

    await expect(
      service.saveDraftEdition({
        courseId: COURSE_ID,
        lessonKey: LESSON_ID,
        expectedRevision: 0,
        expectedBaseRef: makeCatalogBase().baseRef,
        blocks: [simulation],
        ...({ baseSnapshot: makeCatalogBase().baseSnapshot, verified: true } as Record<string, unknown>),
      }),
    ).rejects.toMatchObject({ statusCode: 422, kind: 'VALIDATION_ERROR' });

    expect(pool.connect).not.toHaveBeenCalled();
  });

  it('publishes draft into a new immutable revision containing only published=true allowed blocks', async () => {
    const base = makeCatalogBase();
    const { pool, queries } = createMockDb((sql) => {
      if (sql.startsWith('SELECT id, code FROM courses')) {
        return { rows: [{ id: COURSE_ID, code: 'SYNTH-CAT-01' }], rowCount: 1 } as QueryResult;
      }
      if (sql.includes('MAX(revision)')) {
        return { rows: [{ current_revision: 1 }], rowCount: 1 } as QueryResult;
      }
      if (sql.startsWith('SELECT course_id, lesson_key, revision')) {
        return { rows: [makeEditionRow({ revision: 1, state: 'draft' })], rowCount: 1 } as QueryResult;
      }
      if (sql.startsWith('INSERT INTO lesson_editions')) {
        return {
          rows: [
            makeEditionRow({
              revision: 2,
              state: 'published',
              published_at: FIXED_NOW,
              blocks: [simulation],
            }),
          ],
          rowCount: 1,
        } as QueryResult;
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });

    const service = createLessonEditionsService({
      actorId: ACTOR_ID,
      pool,
      resolveBase: vi.fn(async () => base),
      authorizeReleaseTarget: vi.fn(),
    });

    const published = await service.publishEdition({
      courseId: COURSE_ID,
      lessonKey: LESSON_ID,
      draftRevision: 1,
      expectedRevision: 1,
    });

    expect(published.revision).toBe(2);
    expect(published.state).toBe('published');
    expect(published.blocks).toEqual([simulation]);
    const insertCall = queries.find((q) => q.sql.startsWith('INSERT INTO lesson_editions'));
    expect(insertCall?.params?.[2]).toBe(2);
    expect(JSON.parse(String(insertCall?.params?.[5]))).toEqual([simulation]);
    expect(insertCall?.params?.[6]).toBe(ACTOR_ID);
    expect(queries.some((q) => q.sql.includes('lesson_releases'))).toBe(false);
    expect(queries.at(-1)?.sql).toBe('COMMIT');
  });

  it('atomically revokes prior release and inserts canonical class replacement under course row lock', async () => {
    const base = makeCatalogBase();
    const { pool, client, queries } = createMockDb((sql) => {
      if (sql.startsWith('SELECT id, code FROM courses')) {
        return { rows: [{ id: COURSE_ID, code: 'SYNTH-CAT-01' }], rowCount: 1 } as QueryResult;
      }
      if (sql.startsWith('SELECT course_id, lesson_key, revision')) {
        return {
          rows: [makeEditionRow({ revision: 2, state: 'published', published_at: FIXED_NOW })],
          rowCount: 1,
        } as QueryResult;
      }
      if (sql.startsWith('SELECT id FROM course_packages')) {
        return { rows: [{ id: PACKAGE_ID }], rowCount: 1 } as QueryResult;
      }
      if (sql.startsWith('SELECT id, course_id, lesson_key')) {
        return { rows: [makeReleaseRow({ id: RELEASE_ID_1, revision: 1 })], rowCount: 1 } as QueryResult;
      }
      if (sql.startsWith('UPDATE lesson_releases')) {
        return { rows: [{ id: RELEASE_ID_1 }], rowCount: 1 } as QueryResult;
      }
      if (sql.startsWith('INSERT INTO lesson_releases')) {
        return {
          rows: [
            makeReleaseRow({
              id: RELEASE_ID_2,
              revision: 2,
              branch_id: BRANCH_ID,
              class_id: CLASS_ID,
              run_key: 'run-canonical',
            }),
          ],
          rowCount: 1,
        } as QueryResult;
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });

    const authorizeReleaseTarget = vi.fn<ReleaseTargetAuthorizer>(async (txClient, req) => {
      expect(txClient).toBe(client);
      expect(req.courseId).toBe(COURSE_ID);
      expect(req.actorId).toBe(ACTOR_ID);
      expect(req.requestedTarget).toEqual({ scope: 'class', classId: CLASS_ID, runKey: 'run-canonical' });
      return {
        scope: 'class',
        courseId: COURSE_ID,
        branchId: BRANCH_ID,
        packageId: PACKAGE_ID,
        classId: CLASS_ID,
        runKey: 'run-canonical',
      };
    });

    const service = createLessonEditionsService({
      actorId: ACTOR_ID,
      pool,
      resolveBase: vi.fn(async () => base),
      authorizeReleaseTarget,
      now: () => FIXED_NOW,
    });

    const released = await service.releaseEdition({
      courseId: COURSE_ID,
      lessonKey: LESSON_ID,
      revision: 2,
      expectedReleaseId: RELEASE_ID_1,
      target: {
        scope: 'class',
        classId: CLASS_ID,
        runKey: 'run-canonical',
      },
      reason: 'Promote revision 2',
      revokeReason: 'Superseded by revision 2',
    });

    expect(released.id).toBe(RELEASE_ID_2);
    expect(released.branchId).toBe(BRANCH_ID);
    const pkgQuery = queries.find((q) => q.sql.startsWith('SELECT id FROM course_packages'));
    expect(pkgQuery?.params).toEqual([PACKAGE_ID, COURSE_ID]);
    const updateQuery = queries.find((q) => q.sql.startsWith('UPDATE lesson_releases'));
    expect(updateQuery?.params).toEqual([RELEASE_ID_1, COURSE_ID, ACTOR_ID, 'Superseded by revision 2', LESSON_ID]);
    expect(pkgQuery?.sql).toContain('FOR SHARE');
    expect(queries.find(q => q.sql.includes("scope = 'class'"))?.sql).toContain('FOR UPDATE');
    const insertQuery = queries.find((q) => q.sql.startsWith('INSERT INTO lesson_releases'));
    expect(insertQuery?.params?.slice(0, 8)).toEqual([
      COURSE_ID,
      LESSON_ID,
      2,
      'class',
      BRANCH_ID,
      PACKAGE_ID,
      CLASS_ID,
      'run-canonical',
    ]);
    expect(insertQuery?.params?.slice(8)).toEqual([null, ACTOR_ID, 'Promote revision 2']);
    expect(queries.at(-1)?.sql).toBe('COMMIT');
  });

  it('rejects stale expectedReleaseId and blocks new release over expired-but-unrevoked release (409)', async () => {
    const expiredUnrevoked = makeReleaseRow({
      id: RELEASE_ID_1,
      scope: 'manual', branch_id: null, package_id: null, class_id: null, run_key: null,
      starts_at: new Date('2025-01-01T00:00:00.000Z'),
      ends_at: new Date('2026-01-01T00:00:00.000Z'),
      revoked_at: null,
    });
    const { pool, queries } = createMockDb((sql) => {
      if (sql.startsWith('SELECT id, code FROM courses')) {
        return { rows: [{ id: COURSE_ID, code: 'SYNTH-CAT-01' }], rowCount: 1 } as QueryResult;
      }
      if (sql.startsWith('SELECT course_id, lesson_key, revision')) {
        return {
          rows: [makeEditionRow({ revision: 2, state: 'published', published_at: FIXED_NOW })],
          rowCount: 1,
        } as QueryResult;
      }
      if (sql.startsWith('SELECT id, course_id, lesson_key')) {
        return { rows: [expiredUnrevoked], rowCount: 1 } as QueryResult;
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });

    const service = createLessonEditionsService({
      actorId: ACTOR_ID,
      pool,
      resolveBase: vi.fn(async () => makeCatalogBase()),
      authorizeReleaseTarget: vi.fn(async () => ({ scope: 'manual' as const, courseId: COURSE_ID })),
      now: () => FIXED_NOW,
    });

    await expect(
      service.releaseEdition({
        courseId: COURSE_ID,
        lessonKey: LESSON_ID,
        revision: 2,
        expectedReleaseId: null,
        target: { scope: 'manual' },
        reason: 'Attempt without explicit revoke',
      }),
    ).rejects.toMatchObject({ statusCode: 409, kind: 'RELEASE_CONFLICT' });

    await expect(
      service.releaseEdition({
        courseId: COURSE_ID,
        lessonKey: LESSON_ID,
        revision: 2,
        expectedReleaseId: RELEASE_ID_2,
        target: { scope: 'manual' },
        reason: 'Wrong expected release ID',
      }),
    ).rejects.toMatchObject({ statusCode: 409, kind: 'RELEASE_CONFLICT' });

    expect(queries.filter((q) => q.sql === 'ROLLBACK')).toHaveLength(2);
    expect(queries.some((q) => q.sql.startsWith('INSERT INTO lesson_releases'))).toBe(false);
  });

  it('rejects unauthorized targets, invalid class/manual shapes, and package-course mismatch (422)', async () => {
    const { pool, queries } = createMockDb((sql) => {
      if (sql.startsWith('SELECT id, code FROM courses')) {
        return { rows: [{ id: COURSE_ID, code: 'SYNTH-CAT-01' }], rowCount: 1 } as QueryResult;
      }
      if (sql.startsWith('SELECT course_id, lesson_key, revision')) {
        return {
          rows: [makeEditionRow({ revision: 2, state: 'published', published_at: FIXED_NOW })],
          rowCount: 1,
        } as QueryResult;
      }
      if (sql.startsWith('SELECT id FROM course_packages')) {
        return result();
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });

    const unauthorizedService = createLessonEditionsService({
      actorId: ACTOR_ID,
      pool,
      resolveBase: vi.fn(async () => makeCatalogBase()),
      authorizeReleaseTarget: vi.fn(async () => null),
      now: () => FIXED_NOW,
    });

    // Unauthorized manual target
    await expect(
      unauthorizedService.releaseEdition({
        courseId: COURSE_ID,
        lessonKey: LESSON_ID,
        revision: 2,
        expectedReleaseId: null,
        target: { scope: 'manual' },
        reason: 'Manual override without grant',
      }),
    ).rejects.toMatchObject({ statusCode: 422, kind: 'UNAUTHORIZED_TARGET' });

    // Invalid manual target containing class fields + caller authority flag
    await expect(
      unauthorizedService.releaseEdition({
        courseId: COURSE_ID,
        lessonKey: LESSON_ID,
        revision: 2,
        expectedReleaseId: null,
        target: { scope: 'manual', classId: 'should-fail' } as unknown as { scope: 'manual' },
        reason: 'Malformed manual scope',
      }),
    ).rejects.toMatchObject({ statusCode: 422, kind: 'VALIDATION_ERROR' });

    // Invalid date range (endsAt <= startsAt)
    await expect(
      unauthorizedService.releaseEdition({
        courseId: COURSE_ID,
        lessonKey: LESSON_ID,
        revision: 2,
        expectedReleaseId: null,
        target: { scope: 'manual' },
        reason: 'Bad window',
        endsAt: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ statusCode: 422, kind: 'INVALID_DATE_RANGE' });

    // Package does not belong to course in same transaction
    const wrongPkgService = createLessonEditionsService({
      actorId: ACTOR_ID,
      pool,
      resolveBase: vi.fn(async () => makeCatalogBase()),
      authorizeReleaseTarget: vi.fn(async () => ({
        scope: 'class' as const,
        courseId: COURSE_ID,
        branchId: BRANCH_ID,
        packageId: PACKAGE_ID,
        classId: CLASS_ID,
        runKey: 'run-1',
      })),
      now: () => FIXED_NOW,
    });

    await expect(
      wrongPkgService.releaseEdition({
        courseId: COURSE_ID,
        lessonKey: LESSON_ID,
        revision: 2,
        expectedReleaseId: null,
        target: {
          scope: 'class',
          classId: CLASS_ID,
          runKey: 'run-1',
        },
        reason: 'Mismatched package course',
      }),
    ).rejects.toMatchObject({ statusCode: 422, kind: 'PACKAGE_COURSE_MISMATCH' });

    expect(queries.filter((q) => q.sql === 'ROLLBACK')).toHaveLength(2);
  });

  it('revokes by lesson and release ID, keeps the reason out of logs and sanitizes errors', async () => {
    const auditEvents: LessonEditionAuditEvent[] = [];
    const { pool, queries, release } = createMockDb((sql) => {
      if (sql.startsWith('SELECT id, code FROM courses')) {
        return { rows: [{ id: COURSE_ID, code: 'SYNTH-CAT-01' }], rowCount: 1 } as QueryResult;
      }
      if (sql.startsWith('SELECT id, course_id, lesson_key')) {
        return { rows: [makeReleaseRow({ id: RELEASE_ID_1, revoked_at: null })], rowCount: 1 } as QueryResult;
      }
      if (sql.startsWith('UPDATE lesson_releases')) {
        return {
          rows: [
            makeReleaseRow({
              id: RELEASE_ID_1,
              revoked_at: FIXED_NOW,
              revoked_by: ACTOR_ID,
              revoke_reason: 'Course window ended',
            }),
          ],
          rowCount: 1,
        } as QueryResult;
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });

    const service = createLessonEditionsService({
      actorId: ACTOR_ID,
      pool,
      resolveBase: vi.fn(async () => {
        throw new Error('SECRET_INTERNAL_DSN_LEAK');
      }),
      authorizeReleaseTarget: vi.fn(),
      auditLog: (e) => auditEvents.push(e),
    });

    const revoked = await service.revokeRelease({
      courseId: COURSE_ID,
      lessonKey: LESSON_ID,
      releaseId: RELEASE_ID_1,
      reason: 'Course window ended',
    });

    expect(queries[2]?.sql).toContain('lesson_key = $3 FOR UPDATE');
    expect(queries[2]?.params).toEqual([RELEASE_ID_1, COURSE_ID, LESSON_ID]);
    expect(queries[3]?.params).toEqual([RELEASE_ID_1, COURSE_ID, ACTOR_ID, 'Course window ended', LESSON_ID]);
    expect(revoked.id).toBe(RELEASE_ID_1);
    expect(revoked.revokeReason).toBe('Course window ended');
    expect(auditEvents).toEqual([
      {
        event: 'release_revoked',
        courseId: COURSE_ID,
        lessonKey: LESSON_ID,
        revision: 2,
        releaseId: RELEASE_ID_1,
        scope: 'class',
        actorId: ACTOR_ID,
      },
    ]);

    try {
      await service.saveDraftEdition({
        courseId: COURSE_ID,
        lessonKey: LESSON_ID,
        expectedRevision: 0,
        expectedBaseRef: makeCatalogBase().baseRef,
        blocks: [simulation],
      });
      throw new Error('Expected failure');
    } catch (err) {
      expect(err).toBeInstanceOf(LessonEditionError);
      const typed = err as LessonEditionError;
      expect(typed.statusCode).toBe(503);
      expect(typed.kind).toBe('DEPENDENCY_UNAVAILABLE');
      expect(typed.message).not.toContain('SECRET_INTERNAL_DSN_LEAK');
    }

    expect(queries.at(-1)?.sql).toBe('ROLLBACK');
    expect(release).toHaveBeenCalledTimes(2);
  });

  const identity = { courseId: COURSE_ID, lessonKey: LESSON_ID };
  const saveInput = { ...identity, expectedRevision: 0, expectedBaseRef: makeCatalogBase().baseRef, blocks: [simulation] };
  const publishInput = { ...identity, draftRevision: 1, expectedRevision: 1 };
  const releaseInput = {
    ...identity, revision: 2, expectedReleaseId: null, target: { scope: 'manual' as const }, reason: 'Initial rollout',
  };
  const published = makeEditionRow({ state: 'published', published_at: FIXED_NOW, revision: 2 });
  const manual = makeReleaseRow({ scope: 'manual', branch_id: null, package_id: null, class_id: null, run_key: null });
  const result = (...rows: Record<string, unknown>[]): QueryResult => ({
    command: 'SELECT', fields: [], oid: 0, rowCount: rows.length, rows,
  });
  const course = result({ id: COURSE_ID, code: 'SYNTH-CAT-01' });
  const deps = {
    actorId: ACTOR_ID,
    resolveBase: async () => makeCatalogBase(),
    authorizeReleaseTarget: async () => ({ scope: 'manual' as const, courseId: COURSE_ID }),
  };

  it('rejects supplied identities, branch/package authority, backdating and overflow before BEGIN', async () => {
    const { pool } = createMockDb(() => result());
    const service = createLessonEditionsService({ ...deps, pool });
    for (const extra of [{ authorId: AUTHOR_ID }, { verified: true }, { expectedRevision: 2_147_483_647 }]) {
      await expect(service.saveDraftEdition({ ...saveInput, ...extra })).rejects.toMatchObject({ statusCode: 422 });
    }
    for (const extra of [
      { actorId: AUTHOR_ID }, { startsAt: FIXED_NOW }, { target: { scope: 'manual' as const, authorized: true } },
      { target: { scope: 'class' as const, classId: CLASS_ID, runKey: 'x', branchId: BRANCH_ID, packageId: PACKAGE_ID } },
    ]) {
      await expect(service.releaseEdition({ ...releaseInput, ...extra })).rejects.toMatchObject({ statusCode: 422 });
    }
    await expect(service.publishEdition({ ...publishInput, expectedRevision: 2 }))
      .rejects.toMatchObject({ kind: 'REVISION_CONFLICT' });
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it('checks duplicate kinds and nested IDs across the whole lesson using P1', async () => {
    const { pool, queries } = createMockDb(() => course);
    const service = createLessonEditionsService({ ...deps, pool });
    for (const blocks of [[simulation, { ...simulation, id: CLASS_ID }],
      [simulation, { ...draftQuestion, quizId: simulation.id }]]) {
      await expect(service.saveDraftEdition({ ...saveInput, blocks })).rejects.toMatchObject({ kind: 'VALIDATION_ERROR' });
    }
    expect(queries.filter(q => q.sql === 'ROLLBACK')).toHaveLength(2);
    expect(queries.some(q => q.sql.startsWith('INSERT'))).toBe(false);
  });

  it('restricts legacy lesson slugs to their actual course and preserves its locked snapshot', async () => {
    const baseRef = { source: 'legacy' as const, version: 1, contentFingerprint: FP_V1 };
    const baseSnapshot: AuthoritativeBaseResolution['baseSnapshot'] = {
      schemaVersion: 1, courseCode: 'DEMO-PYTHON', lessonId: 'lists', title: 'Lists', baseRef,
      blocks: [{ schemaVersion: 1, kind: 'text', id: 'legacy:DEMO-PYTHON:lists:text', published: true, body: 'Lists' }],
    };
    const resolveBase = vi.fn(async () => ({ baseRef, baseSnapshot }));
    const { pool, queries } = createMockDb(sql => {
      if (sql.includes('FROM courses')) return result({ id: COURSE_ID, code: 'DEMO-PYTHON' });
      if (sql.includes('MAX(revision)')) return result({ current_revision: 0 });
      return result(makeEditionRow({ lesson_key: 'lists', base_ref: baseRef, base_snapshot: baseSnapshot, blocks: [] }));
    });
    const service = createLessonEditionsService({ ...deps, pool, resolveBase });
    const input = { ...saveInput, expectedBaseRef: baseRef, blocks: [] };
    await expect(service.saveDraftEdition({ ...input, lessonKey: 'select' })).rejects.toMatchObject({ statusCode: 422 });
    expect(resolveBase).not.toHaveBeenCalled();
    await expect(service.saveDraftEdition({ ...input, lessonKey: 'lists' })).resolves.toMatchObject({ baseSnapshot });
    expect(JSON.parse(String(queries.find(q => q.sql.startsWith('INSERT'))?.params?.[4]))).toEqual(baseSnapshot);
  });

  it('rejects mismatched course, injected blocks, unpublished text and release metadata from a resolver', async () => {
    const { pool, queries } = createMockDb(() => course);
    const base = makeCatalogBase();
    const bad: Partial<AuthoritativeBaseResolution['baseSnapshot']>[] = [
      { courseCode: 'OTHER' }, { blocks: [simulation] }, { releaseId: RELEASE_ID_1, revision: 1 },
      { blocks: [{ schemaVersion: 1, id: CLASS_ID, kind: 'text', published: false, body: 'Draft' }] },
    ];
    for (const change of bad) {
      const resolveBase = async () => ({ ...base, baseSnapshot: { ...base.baseSnapshot, ...change } });
      const service = createLessonEditionsService({ ...deps, pool, resolveBase });
      await expect(service.saveDraftEdition(saveInput)).rejects.toMatchObject({ kind: 'DEPENDENCY_UNAVAILABLE' });
    }
    expect(queries.filter(q => q.sql === 'ROLLBACK')).toHaveLength(bad.length);
    expect(queries.some(q => q.sql.includes('MAX(revision)'))).toBe(false);
  });

  it('rechecks the entire immutable snapshot even if its fingerprint is unchanged', async () => {
    const { pool, queries } = createMockDb((sql, params) => {
      if (sql.includes('FROM courses')) return course;
      if (sql.includes('MAX(revision)')) return result({ current_revision: 1 });
      return result(params?.[2] === 1 ? makeEditionRow() : published);
    });
    const changed = makeCatalogBase();
    changed.baseSnapshot.title = 'Changed';
    const authorizeReleaseTarget = vi.fn();
    const service = createLessonEditionsService({ ...deps, pool, resolveBase: async () => changed, authorizeReleaseTarget });
    await expect(service.publishEdition(publishInput)).rejects.toMatchObject({ kind: 'STALE_BASE' });
    await expect(service.releaseEdition(releaseInput)).rejects.toMatchObject({ kind: 'STALE_BASE' });
    expect(authorizeReleaseTarget).not.toHaveBeenCalled();
    expect(queries.filter(q => q.sql === 'ROLLBACK')).toHaveLength(2);
  });

  it('blocks empty publication, draft release and malformed stored versions', async () => {
    let row = makeEditionRow({ blocks: [draftQuestion] });
    const { pool, queries } = createMockDb(sql => {
      if (sql.includes('FROM courses')) return course;
      if (sql.includes('MAX(revision)')) return result({ current_revision: 1 });
      return result(row);
    });
    const service = createLessonEditionsService({ ...deps, pool });
    await expect(service.publishEdition(publishInput)).rejects.toMatchObject({ kind: 'VALIDATION_ERROR' });
    await expect(service.releaseEdition({ ...releaseInput, revision: 1 })).rejects.toMatchObject({ kind: 'EDITION_STATE_CONFLICT' });
    for (const overrides of [
      { schema_version: 2 }, { blocks: [draftQuestion] }, { published_at: null },
      { base_ref: makeCatalogBase({ fp: FP_V2 }).baseRef },
    ]) {
      row = makeEditionRow({ ...published, ...overrides });
      await expect(service.releaseEdition(releaseInput)).rejects.toMatchObject({ statusCode: 503 });
    }
    expect(queries.some(q => q.sql.startsWith('INSERT'))).toBe(false);
  });

  it('keeps private question and practice material out of P1 Student projection from a published row', async () => {
    const blocks: AuthorLessonBlockV1[] = [
      { ...draftQuestion, published: true },
      { schemaVersion: 1, id: CLASS_ID, kind: 'practice', published: true, engine: 'sqlite-wasm',
        engineVersion: '3.45.1', task: 'Select orders', starter: 'SELECT id FROM orders',
        datasetId: 'demo-orders-v1', publicChecks: [['expected-count', 3]] },
    ];
    const { pool } = createMockDb(sql => {
      if (sql.includes('FROM courses')) return course;
      if (sql.includes('MAX(revision)')) return result({ current_revision: 1 });
      return result(sql.startsWith('INSERT') ? { ...published, blocks } : makeEditionRow({ blocks }));
    });
    const admin = await createLessonEditionsService({ ...deps, pool }).publishEdition(publishInput);
    const student = toStudentLessonView({ ...admin.baseSnapshot, blocks: [...admin.blocks] });
    expect(student.blocks.map(b => b.kind)).toEqual(['questions', 'practice']);
    expect(JSON.stringify(student)).not.toMatch(/correctChoiceId|explanation|skill|private|starter|publicChecks|expected-count|SELECT id/);
  });

  it('refuses canonical authorization for the wrong course, scope, class or run', async () => {
    const { pool, queries } = createMockDb(sql => sql.includes('FROM courses') ? course : result(published));
    const target = { scope: 'class' as const, classId: CLASS_ID, runKey: 'run' };
    const canonical = { ...target, courseId: COURSE_ID, branchId: BRANCH_ID, packageId: PACKAGE_ID };
    for (const wrong of [
      { ...canonical, courseId: CLASS_ID }, { scope: 'manual' as const, courseId: COURSE_ID },
      { ...canonical, classId: COURSE_ID }, { ...canonical, runKey: 'other' },
    ]) {
      const service = createLessonEditionsService({ ...deps, pool, authorizeReleaseTarget: async () => wrong });
      await expect(service.releaseEdition({ ...releaseInput, target })).rejects.toMatchObject({ kind: 'UNAUTHORIZED_TARGET' });
    }
    expect(queries.some(q => q.sql.includes('lesson_releases'))).toBe(false);
  });

  it('inserts a manual release without class fields and keeps free text in parameters only', async () => {
    const reason = "Review 'manual' -- $1";
    const { pool, queries } = createMockDb(sql => {
      if (sql.includes('FROM courses')) return course;
      if (sql.includes('FROM lesson_editions')) return result(published);
      if (sql.startsWith('INSERT')) return result({ ...manual, reason });
      return result();
    });
    const auditLog = vi.fn(() => { throw new Error('Notification unavailable'); });
    const service = createLessonEditionsService({ ...deps, pool, auditLog });
    await expect(service.releaseEdition({ ...releaseInput, reason })).resolves.toMatchObject({ scope: 'manual' });
    const insert = queries.find(q => q.sql.startsWith('INSERT'));
    expect(insert?.params).toEqual([COURSE_ID, LESSON_ID, 2, 'manual', null, null, null, null, null, ACTOR_ID, reason]);
    expect(insert?.sql).not.toContain(reason);
    expect(queries.at(-1)?.sql).toBe('COMMIT');
    expect(auditLog).toHaveBeenCalledOnce();
    expect(JSON.stringify(auditLog.mock.calls)).not.toContain(reason);
  });

  it.each(['23505', '40001', '40P01'])('rolls back revoke and replacement on %s without success audit', async code => {
    const { pool, queries, release } = createMockDb(sql => {
      if (sql.includes('FROM courses')) return course;
      if (sql.includes('FROM lesson_editions')) return result(published);
      if (sql.includes('FROM lesson_releases')) return result(manual);
      if (sql.startsWith('UPDATE')) return result({ id: RELEASE_ID_1 });
      throw Object.assign(new Error('private details'), { code });
    });
    const auditLog = vi.fn();
    const service = createLessonEditionsService({ ...deps, pool, auditLog });
    await expect(service.releaseEdition({ ...releaseInput, expectedReleaseId: RELEASE_ID_1 }))
      .rejects.toMatchObject({ statusCode: 409, kind: 'RELEASE_CONFLICT' });
    expect(queries.slice(-3).map(q => q.sql.split(' ')[0])).toEqual(['UPDATE', 'INSERT', 'ROLLBACK']);
    expect(release).toHaveBeenCalledWith(false);
    expect(auditLog).not.toHaveBeenCalled();
  });

  it('locks before withdrawal, requires all releases revoked and persists the server principal', async () => {
    let active = true;
    const { pool, queries } = createMockDb(sql => {
      if (sql.includes('FROM courses')) return course;
      if (sql.includes('FROM lesson_editions')) return result(published);
      if (sql.includes('FROM lesson_releases')) return active ? result({ id: RELEASE_ID_1 }) : result();
      return result({ ...published, state: 'withdrawn' });
    });
    const service = createLessonEditionsService({ ...deps, pool });
    const input = { ...identity, revision: 2, reason: 'Correction' };
    await expect(service.withdrawEdition(input)).rejects.toMatchObject({ kind: 'EDITION_STATE_CONFLICT' });
    expect(queries[2]?.sql).toContain('FOR UPDATE');
    expect(queries.at(-1)?.sql).toBe('ROLLBACK');
    active = false;
    await expect(service.withdrawEdition(input)).resolves.toMatchObject({ state: 'withdrawn' });
    expect(queries.filter(q => q.sql.startsWith('UPDATE'))).toHaveLength(1);
    expect(queries.at(-2)?.params).toEqual([COURSE_ID, LESSON_ID, 2, ACTOR_ID, 'Correction']);
    expect(queries.at(-2)?.sql).toContain('withdrawn_by = $4, withdraw_reason = $5');
  });

  it('maps a concurrent edition primary-key collision to revision conflict', async () => {
    const { pool, queries } = createMockDb(sql => {
      if (sql.includes('FROM courses')) return course;
      if (sql.includes('MAX(revision)')) return result({ current_revision: 0 });
      throw Object.assign(new Error('private data'), { code: '23505', constraint: 'lesson_editions_pkey' });
    });
    await expect(createLessonEditionsService({ ...deps, pool }).saveDraftEdition(saveInput))
      .rejects.toMatchObject({ kind: 'REVISION_CONFLICT', statusCode: 409 });
    expect(queries.at(-1)?.sql).toBe('ROLLBACK');
  });

  it('discards a connection on failed rollback without masking the original conflict', async () => {
    const { pool, release } = createMockDb(sql =>
      sql.includes('FROM courses') ? course : result({ current_revision: 8 }), 'rollback');
    await expect(createLessonEditionsService({ ...deps, pool }).saveDraftEdition(saveInput))
      .rejects.toMatchObject({ kind: 'REVISION_CONFLICT' });
    expect(release).toHaveBeenCalledWith(true);
  });

  it('never reports success when COMMIT returns a rollback command', async () => {
    const { pool } = createMockDb(sql => {
      if (sql.includes('FROM courses')) return course;
      if (sql.includes('MAX(revision)')) return result({ current_revision: 0 });
      return result(makeEditionRow({ blocks: [simulation] }));
    }, 'commit');
    const auditLog = vi.fn();
    await expect(createLessonEditionsService({ ...deps, pool, auditLog }).saveDraftEdition(saveInput))
      .rejects.toMatchObject({ statusCode: 503 });
    expect(auditLog).not.toHaveBeenCalled();
  });
});
