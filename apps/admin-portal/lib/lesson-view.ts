import {
  LESSON_BLOCK_SCHEMA_VERSION,
  LESSON_VIEW_SCHEMA_VERSION,
  authorLessonBlockV1Schema,
  authorLessonViewV1Schema,
  buildLegacyBlockId,
  catalogBaseRefSchema,
  compareLessonBlockKind,
  isAllowedLegacyLessonSlug,
  isLegacyCourseCode,
  legacyBaseRefSchema,
  toStudentLessonView,
  type AuthorLessonBlockV1,
  type AuthorLessonViewV1,
  type AuthorTextBlockV1,
  type AuthorVideoBlockV1,
  type CatalogBaseRef,
  type LegacyBaseRef,
  type LessonBaseRef,
  type LessonResource,
  type StudentLessonViewV1,
} from "@spacex/contracts";
import type { Lesson } from "./student-lessons";

export { toStudentLessonView };

export type LegacyLessonNormalizeOptions = {
  releaseId?: string;
  revision?: number;
};

export type LegacyReleaseCompositionOptions = {
  releaseId: string;
  revision: number;
};

function sourceBlockId(
  source: LessonBaseRef["source"],
  courseCode: string,
  lessonId: string,
  kind: "text" | "video",
  mediaId?: string,
) {
  if (source === "legacy") {
    if (!isLegacyCourseCode(courseCode)) throw new Error("Invalid legacy course");
    return buildLegacyBlockId({ courseCode, lessonId, kind, mediaId });
  }
  return `catalog:${courseCode}:${lessonId}:${kind}${mediaId ? ":" + mediaId : ""}`;
}

function buildSourceVideoBlock(
  source: LessonBaseRef["source"],
  courseCode: string,
  lessonId: string,
  video: NonNullable<Lesson["video"]>,
): AuthorVideoBlockV1 {
  if (("mediaId" in video) === ("embed" in video)) {
    throw new Error("Lesson video requires exactly one of mediaId or embed");
  }
  const normalizedSource = video.source;
  const title = video.title.trim();

  if ("mediaId" in video) {
    return {
      schemaVersion: LESSON_BLOCK_SCHEMA_VERSION,
      id: sourceBlockId(source, courseCode, lessonId, "video", video.mediaId),
      kind: "video",
      published: true,
      title,
      source: normalizedSource,
      mediaId: video.mediaId,
    };
  }

  return {
    schemaVersion: LESSON_BLOCK_SCHEMA_VERSION,
    id: sourceBlockId(source, courseCode, lessonId, "video"),
    kind: "video",
    published: true,
    title,
    source: normalizedSource,
    embed: video.embed,
  };
}

/**
 * Pure adapter that normalizes a legacy Lesson into an AuthorLessonViewV1
 * using an externally supplied, trusted legacy baseRef.
 *
 * - Never invents hashes, practice blocks, or quiz blocks.
 * - Embeds legacy `practice` instruction text inside the `text` block's `instruction`.
 * - Preserves deterministic legacy block IDs, canonical block order, resources, and download.
 * - Does not verify authorization or live publication state; caller is responsible.
 */
export function normalizeLegacyLesson(
  courseCode: string,
  lesson: Lesson,
  baseRef: LegacyBaseRef,
  options?: LegacyLessonNormalizeOptions,
): AuthorLessonViewV1 {
  const validatedBaseRef = legacyBaseRefSchema.parse(baseRef);

  if (!isLegacyCourseCode(courseCode)) {
    throw new Error(`Unsupported legacy courseCode "${courseCode}"`);
  }
  if (!isAllowedLegacyLessonSlug(courseCode, lesson.id)) {
    throw new Error(
      `Lesson id "${lesson.id}" is not an allowed legacy slug for "${courseCode}"`,
    );
  }
  return normalizeSourceLesson(courseCode, lesson, validatedBaseRef, options);
}

/** Input is the already-authorized, published Lesson shape returned by the Portal BFF. */
export function normalizeCatalogLesson(
  courseCode: string,
  lesson: Lesson,
  baseRef: CatalogBaseRef,
): AuthorLessonViewV1 {
  return normalizeSourceLesson(courseCode, lesson, catalogBaseRefSchema.parse(baseRef));
}

function normalizeSourceLesson(
  courseCode: string,
  lesson: Lesson,
  validatedBaseRef: LessonBaseRef,
  options?: LegacyLessonNormalizeOptions,
): AuthorLessonViewV1 {
  const blocks: AuthorLessonBlockV1[] = [];

  const trimmedBody = lesson.body.trim();
  if (!trimmedBody && (lesson.example?.trim() || lesson.practice.trim())) {
    throw new Error("Cannot preserve an example or instruction without a text body");
  }
  if (trimmedBody.length > 0) {
    const textBlock: AuthorTextBlockV1 = {
      schemaVersion: LESSON_BLOCK_SCHEMA_VERSION,
      id: sourceBlockId(validatedBaseRef.source, courseCode, lesson.id, "text"),
      kind: "text",
      published: true,
      body: trimmedBody,
    };

    if (lesson.example !== undefined && lesson.example.trim().length > 0) {
      textBlock.example = lesson.example;
    }
    if (lesson.practice.trim().length > 0) {
      textBlock.instruction = lesson.practice.trim();
    }

    blocks.push(textBlock);
  }

  if (lesson.video !== undefined) {
    blocks.push(buildSourceVideoBlock(validatedBaseRef.source, courseCode, lesson.id, lesson.video));
  }

  const candidate: AuthorLessonViewV1 = {
    schemaVersion: LESSON_VIEW_SCHEMA_VERSION,
    courseCode,
    lessonId: lesson.id,
    title: lesson.title.trim(),
    baseRef: validatedBaseRef,
    blocks,
  };

  if (lesson.module !== undefined && lesson.module.trim().length > 0) {
    candidate.module = lesson.module.trim();
  }
  if (options?.releaseId !== undefined) {
    candidate.releaseId = options.releaseId;
  }
  if (options?.revision !== undefined) {
    candidate.revision = options.revision;
  }
  if (lesson.resources !== undefined && lesson.resources.length > 0) {
    candidate.resources = lesson.resources.map((resource) => {
      const mapped: LessonResource = {
        title: resource.title.trim(),
        href: resource.href,
      };
      if (resource.id !== undefined) {
        mapped.id = resource.id;
      }
      return mapped;
    });
  }
  if (lesson.download !== undefined) {
    candidate.download = {
      name: lesson.download.name.trim(),
      content: lesson.download.content,
    };
  }

  return authorLessonViewV1Schema.parse(candidate);
}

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
