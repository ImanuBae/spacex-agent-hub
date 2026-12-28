import type { PoolClient } from 'pg';
import { z } from 'zod';
import {
  CurriculumInput, hasManagedLearning, isAllowedLegacyLessonSlug, isValidUuid, lessonCourseCodeSchema,
} from '@spacex/contracts';
import { publishedLessons, studentLessons } from '@spacex/contracts/dist/lesson-source.js';
import { createLessonBase } from '@spacex/contracts/dist/lesson-base.server.js';
import type {
  AuthoritativeBaseResolver, AuthoritativeBaseResolution, ReleaseTargetAuthorizer, ResolveAuthoritativeBaseScope,
} from './lesson-editions.js';

export type BaseAuthorityErrorCode =
  | 'DEPENDENCY_ERROR'
  | 'MALFORMED_SOURCE'
  | 'DUPLICATE_SOURCE'
  | 'CONTRACT_VIOLATION';

export class BaseAuthorityError extends Error {
  readonly code: BaseAuthorityErrorCode;
  constructor(code: BaseAuthorityErrorCode, message: string) {
    super(message);
    this.name = 'BaseAuthorityError';
    this.code = code;
  }
}

export type ManualReleasePolicy = (
  client: PoolClient,
  input: {
    readonly courseId: string;
    readonly courseCode: string;
    readonly lessonKey: string;
    readonly actorId: string;
  },
) => boolean | Promise<boolean>;

const MANAGED_CURRICULUM_SQL =
  'SELECT published_version, published_modules FROM course_curricula WHERE course_id = $1 FOR SHARE';

// The calling edition service obtains courseCode from a locked courses row.
function validLessonScope(scope: ResolveAuthoritativeBaseScope) {
  return isValidUuid(scope.courseId) && lessonCourseCodeSchema.safeParse(scope.courseCode).success &&
    (isAllowedLegacyLessonSlug(scope.courseCode, scope.lessonKey) ||
      (isValidUuid(scope.lessonKey) && hasManagedLearning(scope.courseCode)));
}

async function resolveManagedBase(
  client: PoolClient,
  scope: ResolveAuthoritativeBaseScope,
): Promise<AuthoritativeBaseResolution | null> {
  let rows: Record<string, unknown>[];
  try {
    const res = await client.query<Record<string, unknown>>(MANAGED_CURRICULUM_SQL, [scope.courseId]);
    rows = res.rows;
  } catch {
    throw new BaseAuthorityError('DEPENDENCY_ERROR', 'Failed to query published curriculum');
  }
  if (rows.length === 0) return null;
  if (rows.length > 1) throw new BaseAuthorityError('DUPLICATE_SOURCE', 'Duplicate curriculum records');
  const row = rows[0]!;
  const pubVersion = row.published_version;
  const pubModules = row.published_modules;
  if (pubVersion === null && Array.isArray(pubModules) && pubModules.length === 0) return null;
  if (typeof pubVersion !== 'number' || !Number.isInteger(pubVersion) || pubVersion < 1 || pubVersion > 2_147_483_647) {
    throw new BaseAuthorityError('MALFORMED_SOURCE', 'Invalid published curriculum version');
  }
  // CurriculumInput.version is the pre-publication CAS version. Never derive the base version from a request.
  const source = CurriculumInput.safeParse({ version: pubVersion - 1, publish: true, modules: pubModules });
  if (!source.success) throw new BaseAuthorityError('MALFORMED_SOURCE', 'Invalid published curriculum');
  const modules = source.data.modules;
  const ids = modules.flatMap(mod => [mod.id, ...mod.lessons.flatMap(item =>
    [item.id, ...item.materials.map(material => material.id)])]);
  if (new Set(ids.map(id => id.toLowerCase())).size !== ids.length) {
    throw new BaseAuthorityError('DUPLICATE_SOURCE', 'Ambiguous curriculum identifiers');
  }
  const lesson = publishedLessons(modules).find(item => item.id.toLowerCase() === scope.lessonKey.toLowerCase());
  if (!lesson) return null;
  return createLessonBase(scope.courseCode, lesson,
    { source: 'catalog', publishedVersion: pubVersion });
}

export function createAuthoritativeBaseResolver(): AuthoritativeBaseResolver {
  return async (client, scope) => {
    if (!validLessonScope(scope)) return null;
    try {
      if (isValidUuid(scope.lessonKey)) return await resolveManagedBase(client, scope);
      const matches = studentLessons(scope.courseCode)?.lessons.filter(item => item.id === scope.lessonKey);
      if (matches?.length !== 1) throw new BaseAuthorityError('MALFORMED_SOURCE', 'Invalid legacy manifest');
      return createLessonBase(scope.courseCode, matches[0], { source: 'legacy' }, process.env.LESSON_SQL_VIDEO_ENABLED === 'true');
    } catch (error) {
      if (error instanceof BaseAuthorityError) throw error;
      throw new BaseAuthorityError('CONTRACT_VIOLATION', 'Invalid published lesson');
    }
  };
}

export function createReleaseTargetAuthorizer(
  options: { readonly manualPolicy?: ManualReleasePolicy } = {},
): ReleaseTargetAuthorizer {
  return async (client, input) => {
    // Class Schedule provides no immutable run identity yet. Neither a class ID,
    // its mutable version/schedule nor caller-supplied proof can authorize release.
    if (!validLessonScope(input) || !isValidUuid(input.actorId) ||
        !z.strictObject({ scope: z.literal('manual') }).safeParse(input.requestedTarget).success) {
      return null;
    }
    if (!options.manualPolicy) return null;
    const allowed = await options.manualPolicy(client, {
      courseId: input.courseId,
      courseCode: input.courseCode,
      lessonKey: input.lessonKey,
      actorId: input.actorId,
    });
    return allowed === true ? { scope: 'manual', courseId: input.courseId } : null;
  };
}
