import {
  LESSON_VIEW_SCHEMA_VERSION,
  authorLessonBlockV1Schema,
  authorLessonViewV1Schema,
  catalogBaseRefSchema,
  compareLessonBlockKind,
  toStudentLessonView,
  type AuthorLessonBlockV1,
  type AuthorLessonViewV1,
  type LegacyBaseRef,
  type LessonResource,
  type StudentLessonViewV1,
} from "@spacex/contracts";
import {
  normalizeLegacyLesson, type Lesson, type LegacyLessonNormalizeOptions,
} from "@spacex/contracts/dist/lesson-source.js";
export { normalizeCatalogLesson, normalizeLegacyLesson, type LegacyLessonNormalizeOptions } from "@spacex/contracts/dist/lesson-source.js";
export { toStudentLessonView };

export type LegacyReleaseCompositionOptions = {
  releaseId: string;
  revision: number;
};

/**
 * Pure release composition helper that attaches authored extension blocks
 * onto a normalized legacy AuthorLessonViewV1 without ever overriding a
 * legacy source block across a release.
 */
export function composeLegacyReleaseLessonView(
  legacyBase: AuthorLessonViewV1,
  extensionBlocks: readonly AuthorLessonBlockV1[],
  release: LegacyReleaseCompositionOptions,
): AuthorLessonViewV1 {
  const validatedBase = authorLessonViewV1Schema.parse(legacyBase);
  if (validatedBase.baseRef.source !== "legacy") {
    throw new Error("composeLegacyReleaseLessonView requires a legacy baseRef");
  }

  if (validatedBase.releaseId || validatedBase.blocks.some(
    block => !block.published || (block.kind !== "text" && block.kind !== "video"),
  )) {
    throw new Error("Expected the original, unreleased legacy base");
  }

  const validatedExtensions: AuthorLessonBlockV1[] = [];
  for (const rawExtension of extensionBlocks) {
    const extension = authorLessonBlockV1Schema.parse(rawExtension);
    if (extension.kind === "text" || extension.kind === "video") {
      throw new Error(`Cannot override legacy source block kind "${extension.kind}"`);
    }
    validatedExtensions.push(extension);
  }

  const combinedBlocks = [...validatedBase.blocks, ...validatedExtensions].sort(
    (left, right) => compareLessonBlockKind(left.kind, right.kind),
  );

  const candidate: AuthorLessonViewV1 = {
    schemaVersion: LESSON_VIEW_SCHEMA_VERSION,
    courseCode: validatedBase.courseCode,
    lessonId: validatedBase.lessonId,
    title: validatedBase.title,
    baseRef: {
      source: "legacy",
      version: validatedBase.baseRef.version,
      contentFingerprint: validatedBase.baseRef.contentFingerprint,
    },
    releaseId: release.releaseId,
    revision: release.revision,
    blocks: combinedBlocks,
  };

  if (validatedBase.module !== undefined) {
    candidate.module = validatedBase.module;
  }
  if (validatedBase.resources !== undefined) {
    candidate.resources = validatedBase.resources.map((resource) => {
      const mapped: LessonResource = {
        title: resource.title,
        href: resource.href,
      };
      if (resource.id !== undefined) {
        mapped.id = resource.id;
      }
      return mapped;
    });
  }
  if (validatedBase.download !== undefined) {
    candidate.download = {
      name: validatedBase.download.name,
      content: validatedBase.download.content,
    };
  }

  return authorLessonViewV1Schema.parse(candidate);
}

/**
 * Pure validation helper for native managed (catalog) lessons.
 * Does not claim published verification or perform authorization; caller is responsible.
 */
export function normalizeCatalogLessonView(
  input: AuthorLessonViewV1,
): AuthorLessonViewV1 {
  catalogBaseRefSchema.parse(input.baseRef);
  return authorLessonViewV1Schema.parse(input);
}

/**
 * Pure convenience wrapper to project a legacy Lesson directly into a strict
 * StudentLessonViewV1. Caller remains responsible for authorization.
 */
export function normalizeLegacyLessonForStudent(
  courseCode: string,
  lesson: Lesson,
  baseRef: LegacyBaseRef,
  options?: LegacyLessonNormalizeOptions,
): StudentLessonViewV1 {
  const authorView = normalizeLegacyLesson(courseCode, lesson, baseRef, options);
  return toStudentLessonView(authorView);
}
