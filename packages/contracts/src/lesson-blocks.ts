import { z } from "zod";
import { pythonLegacyLessons } from "./learning.js";

export const LESSON_VIEW_SCHEMA_VERSION = 1 as const;
export const LESSON_BLOCK_SCHEMA_VERSION = 1 as const;
export const SIMULATION_TEMPLATE_VERSION = 1 as const;
export const LEGACY_BASE_REF_VERSION = 1 as const;

export const MAX_AUTHOR_BLOCKS_TOTAL_BYTES = 48 * 1024;
export const MAX_PRACTICE_STARTER_BYTES = 8 * 1024;
export const MAX_DOWNLOAD_CONTENT_BYTES = 64 * 1024;
export const MAX_TEXT_BODY_CHARS = 8000;
export const MAX_TEXT_EXAMPLE_CHARS = 8000;
export const MAX_TEXT_INSTRUCTION_CHARS = 4000;
export const MAX_URL_CHARS = 2048;

export const APPROVED_VIDEO_EMBED_HOST = "video.cs50.io" as const;

export const LESSON_BLOCK_KINDS = [
  "text",
  "video",
  "simulation",
  "questions",
  "flashcards",
  "practice",
] as const;

export type LessonBlockKind = (typeof LESSON_BLOCK_KINDS)[number];

const LESSON_BLOCK_KIND_ORDER: Record<LessonBlockKind, number> = {
  text: 0,
  video: 1,
  simulation: 2,
  questions: 3,
  flashcards: 4,
  practice: 5,
};

export const LEGACY_LESSON_SLUGS = {
  "DEMO-PYTHON": pythonLegacyLessons,
  "DEMO-SQL": ["select", "join", "aggregate"] as const,
} as const;

export type LegacyCourseCode = keyof typeof LEGACY_LESSON_SLUGS;

export const APPROVED_SQL_DATASETS = {
  "demo-orders-v1": ["id", "customer", "category", "amount", "status"] as const,
  "demo-students-v1": ["id", "name", "cohort", "score", "completed"] as const,
  "demo-courses-v1": ["id", "code", "title", "level", "credits"] as const,
} as const;

export const APPROVED_SQL_DATASET_IDS = [
  "demo-orders-v1",
  "demo-students-v1",
  "demo-courses-v1",
] as const;

export type ApprovedSqlDatasetId = (typeof APPROVED_SQL_DATASET_IDS)[number];

export const APPROVED_SQL_COLUMNS = [
  "id",
  "customer",
  "category",
  "amount",
  "status",
  "name",
  "cohort",
  "score",
  "completed",
  "code",
  "title",
  "level",
  "credits",
] as const;

export type ApprovedSqlColumn = (typeof APPROVED_SQL_COLUMNS)[number];

export const PRACTICE_ENGINES = ["monty-python", "sqlite-wasm"] as const;
export type PracticeEngine = (typeof PRACTICE_ENGINES)[number];

export const APPROVED_PRACTICE_DATASETS_BY_ENGINE = {
  "monty-python": ["demo-csv-dang-ky-v1"] as const,
  "sqlite-wasm": APPROVED_SQL_DATASET_IDS,
} as const;

export const APPROVED_PRACTICE_DATASET_IDS = [
  "demo-csv-dang-ky-v1",
  "demo-orders-v1",
  "demo-students-v1",
  "demo-courses-v1",
] as const;

export type ApprovedPracticeDatasetId = (typeof APPROVED_PRACTICE_DATASET_IDS)[number];

const utf8Encoder = new TextEncoder();
const uuidSchema = z.uuid();

const SAFE_HOSTNAME_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const SAFE_EMBED_PATH_RE = /^\/[A-Za-z0-9_-]{1,128}$/;
const CONTROL_OR_WHITESPACE_RE = /[\p{Cc}\s\\]/u;
const FORBIDDEN_SIMULATION_TEXT_RE =
  /[<>]|(?:javascript|vbscript|data):|https?:\/\//i;

export function utf8ByteLength(value: string): number {
  return utf8Encoder.encode(value).byteLength;
}

export function isValidUuid(value: string): boolean {
  return uuidSchema.safeParse(value).success;
}

export function isLegacyCourseCode(value: string): value is LegacyCourseCode {
  return Object.prototype.hasOwnProperty.call(LEGACY_LESSON_SLUGS, value);
}

export function isAllowedLegacyLessonSlug(
  courseCode: string,
  lessonId: string,
): boolean {
  if (!isLegacyCourseCode(courseCode)) {
    return false;
  }
  return (LEGACY_LESSON_SLUGS[courseCode] as readonly string[]).includes(lessonId);
}

export function compareLessonBlockKind(
  left: LessonBlockKind,
  right: LessonBlockKind,
): number {
  return LESSON_BLOCK_KIND_ORDER[left] - LESSON_BLOCK_KIND_ORDER[right];
}

export function buildLegacyBlockId(params: {
  courseCode: LegacyCourseCode;
  lessonId: string;
  kind: "text" | "video";
  mediaId?: string;
}): string {
  const base = `legacy:${params.courseCode}:${params.lessonId}:${params.kind}`;
  if (params.mediaId !== undefined && params.mediaId.length > 0) {
    return `${base}:${params.mediaId}`;
  }
  return base;
}

function isValidHttpsUrlNoCredentials(raw: string): boolean {
  // Check the original authority too. URL canonicalization can discard empty user info.
  if (raw.length > MAX_URL_CHARS || CONTROL_OR_WHITESPACE_RE.test(raw)) return false;
  const authority = /^https:\/\/([^/?#]+)/i.exec(raw)?.[1];
  if (!authority || authority.includes("@") || authority.includes("%")) return false;
  const parsed = URL.parse(raw);
  return !!parsed && parsed.protocol === "https:" && !parsed.username && !parsed.password
    && SAFE_HOSTNAME_RE.test(parsed.hostname);
}

function isApprovedVideoEmbedUrl(raw: string): boolean {
  const prefix = `https://${APPROVED_VIDEO_EMBED_HOST}`;
  return raw.startsWith(prefix) && SAFE_EMBED_PATH_RE.test(raw.slice(prefix.length));
}

export const contentFingerprintSchema = z
  .string()
  .regex(/^[0-9a-f]{64}$/, "contentFingerprint must be 64 lowercase hex characters");

export const lessonCourseCodeSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,49}$/, "Invalid courseCode format");

export const lessonIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/, "Invalid lessonId format");

// Only base text/video may use derived IDs. Verify their exact scope on the whole view.
export const blockIdSchema = z.union([
  uuidSchema,
  z.string().max(160).regex(/^(?:legacy|catalog):[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:(?:text|video(?::[a-fA-F0-9-]+)?)$/),
]);
export const stableNestedIdSchema = uuidSchema;
export const mediaIdSchema = uuidSchema;
export const releaseIdSchema = uuidSchema;

export const httpsUrlSchema = z
  .string()
  .min(1)
  .max(MAX_URL_CHARS)
  .refine(isValidHttpsUrlNoCredentials, {
    message: "Must be a valid HTTPS URL without credentials",
  });

export const approvedVideoEmbedUrlSchema = z
  .string()
  .min(1)
  .max(MAX_URL_CHARS)
  .refine(isApprovedVideoEmbedUrl, {
    message: `Video embed must use HTTPS on exact host ${APPROVED_VIDEO_EMBED_HOST} with a safe path and no credentials`,
  });

export const legacyBaseRefSchema = z.strictObject({
  source: z.literal("legacy"),
  version: z.number().int().min(1),
  contentFingerprint: contentFingerprintSchema,
});

export const catalogBaseRefSchema = z.strictObject({
  source: z.literal("catalog"),
  publishedVersion: z.number().int().min(1),
  contentFingerprint: contentFingerprintSchema,
});

export const lessonBaseRefSchema = z.discriminatedUnion("source", [
  legacyBaseRefSchema,
  catalogBaseRefSchema,
]);

export const lessonResourceSchema = z.strictObject({
  id: stableNestedIdSchema.optional(),
  title: z.string().trim().min(1).max(200),
  href: httpsUrlSchema,
});

export const lessonDownloadSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*\.csv$/i, "Invalid CSV filename")
    .refine((name) => !name.includes(".."), {
      message: "Download filename must not contain path traversal segments",
    }),
  content: z
    .string()
    .min(1)
    .refine((content) => utf8ByteLength(content) <= MAX_DOWNLOAD_CONTENT_BYTES, {
      message: `Download content exceeds ${MAX_DOWNLOAD_CONTENT_BYTES} bytes UTF-8`,
    }),
});

export const videoCaptionTrackSchema = z.strictObject({
  lang: z
    .string()
    .trim()
    .regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/, "Invalid caption language tag"),
  label: z.string().trim().min(1).max(80),
  url: httpsUrlSchema,
});

const textBlockBaseShape = {
  schemaVersion: z.literal(LESSON_BLOCK_SCHEMA_VERSION),
  id: blockIdSchema,
  kind: z.literal("text"),
  body: z.string().trim().min(1).max(MAX_TEXT_BODY_CHARS),
  example: z.string().max(MAX_TEXT_EXAMPLE_CHARS).refine(value => !!value.trim()).optional(),
  instruction: z.string().trim().min(1).max(MAX_TEXT_INSTRUCTION_CHARS).optional(),
};

export const SQL_VIDEO_PATH = "/api/student-library/lesson/sql-video" as const;
export const SQL_VIDEO_ASSET = Object.freeze({
  key: "sql-select-vi", version: 1, size: 491910,
  sha256: "278eed8b1cdfa49b4808ecc9bbd57c2c5a93aba922037ba315cd927f1a68db70",
} as const);
const protectedAsset = z.strictObject({
  key: z.literal(SQL_VIDEO_ASSET.key), version: z.literal(SQL_VIDEO_ASSET.version),
  size: z.literal(SQL_VIDEO_ASSET.size), sha256: z.literal(SQL_VIDEO_ASSET.sha256),
});

const videoBlockBaseShape = {
  schemaVersion: z.literal(LESSON_BLOCK_SCHEMA_VERSION),
  id: blockIdSchema,
  kind: z.literal("video"),
  title: z.string().trim().min(1).max(200),
  source: z.union([httpsUrlSchema, z.literal(SQL_VIDEO_PATH)]),
  protectedAsset: protectedAsset.optional(),
  mediaId: mediaIdSchema.optional(),
  embed: approvedVideoEmbedUrlSchema.optional(),
  durationSeconds: z.number().int().min(1).max(86_400).optional(),
  captions: z.array(videoCaptionTrackSchema).min(1).max(10).optional(),
};

function refineVideoBlock(
  block: {
    id: string;
    source: string;
    protectedAsset?: typeof SQL_VIDEO_ASSET;
    durationSeconds?: number;
    mediaId?: string | undefined;
    embed?: string | undefined;
    captions?: readonly { lang: string }[] | undefined;
  },
  ctx: z.RefinementCtx,
): void {
  const hasMediaId = block.mediaId !== undefined;
  const hasEmbed = block.embed !== undefined;
  const local = block.protectedAsset !== undefined;
  if (local !== (block.source === SQL_VIDEO_PATH) ||
      (local && (block.id !== "legacy:DEMO-SQL:select:video" || block.durationSeconds !== undefined || block.captions !== undefined))) {
    ctx.addIssue({ code: "custom", path: ["source"], message: "Invalid protected SQL video" });
  }
  if (Number(hasMediaId) + Number(hasEmbed) + Number(local) !== 1) {
    ctx.addIssue({
      code: "custom",
      path: hasMediaId ? ["embed"] : ["mediaId"],
      message: "Video block must specify exactly one of mediaId, embed or protectedAsset",
    });
  }
  if (block.captions !== undefined) {
    const seenLangs = new Set<string>();
    block.captions.forEach((track, index) => {
      const normalized = track.lang.toLowerCase();
      if (seenLangs.has(normalized)) {
        ctx.addIssue({
          code: "custom",
          path: ["captions", index, "lang"],
          message: `Duplicate caption language "${track.lang}"`,
        });
      }
      seenLangs.add(normalized);
    });
  }
}

export const pythonSumV1ConfigSchema = z.strictObject({
  template: z.literal("python-sum-v1"),
  numbers: z
    .array(z.number().int().min(-10_000).max(10_000))
    .min(1)
    .max(20),
});

export const sqlFilterV1ConfigSchema = z
  .strictObject({
    template: z.literal("sql-filter-v1"),
    datasetId: z.enum(APPROVED_SQL_DATASET_IDS),
    columns: z.array(z.enum(APPROVED_SQL_COLUMNS)).min(1).max(5),
  })
  .superRefine((config, ctx) => {
    const allowedColumns = new Set<string>(APPROVED_SQL_DATASETS[config.datasetId]);
    const seenColumns = new Set<string>();
    config.columns.forEach((column, index) => {
      if (!allowedColumns.has(column)) {
        ctx.addIssue({
          code: "custom",
          path: ["columns", index],
          message: `Column "${column}" is not declared for dataset "${config.datasetId}"`,
        });
      }
      if (seenColumns.has(column)) {
        ctx.addIssue({
          code: "custom",
          path: ["columns", index],
          message: `Duplicate column "${column}"`,
        });
      }
      seenColumns.add(column);
    });
  });

export const simulationConfigSchema = z.discriminatedUnion("template", [
  pythonSumV1ConfigSchema,
  sqlFilterV1ConfigSchema,
]);

const simulationDescriptionSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine((value) => !FORBIDDEN_SIMULATION_TEXT_RE.test(value), {
    message: "Simulation description must not contain HTML, SVG, scripts, or URLs",
  });

const simulationBlockBaseShape = {
  schemaVersion: z.literal(LESSON_BLOCK_SCHEMA_VERSION),
  id: uuidSchema,
  kind: z.literal("simulation"),
  templateVersion: z.literal(SIMULATION_TEMPLATE_VERSION),
  description: simulationDescriptionSchema,
  config: simulationConfigSchema,
};

export const questionChoiceSchema = z.strictObject({
  id: stableNestedIdSchema,
  text: z.string().trim().min(1).max(300),
});

function refineDistinctChoices(
  choices: readonly { id: string; text: string }[],
  ctx: z.RefinementCtx,
): Set<string> {
  const seen = new Set<string>();
  const labels = new Set<string>();
  choices.forEach((choice, index) => {
    const label = choice.text.normalize("NFC");
    if (labels.has(label)) {
      ctx.addIssue({ code: "custom", path: ["choices", index, "text"], message: "Duplicate choice text" });
    }
    labels.add(label);
    if (seen.has(choice.id)) {
      ctx.addIssue({
        code: "custom",
        path: ["choices", index, "id"],
        message: `Duplicate choice id "${choice.id}"`,
      });
    }
    seen.add(choice.id);
  });
  return seen;
}

export const authorQuestionItemSchema = z
  .strictObject({
    id: stableNestedIdSchema,
    prompt: z.string().trim().min(1).max(1000),
    choices: z.array(questionChoiceSchema).min(2).max(6),
    correctChoiceId: stableNestedIdSchema,
    skill: z.string().trim().min(1).max(120).optional(),
    explanation: z.string().trim().min(1).max(1000).optional(),
  })
  .superRefine((question, ctx) => {
    const choiceIds = refineDistinctChoices(question.choices, ctx);
    if (!choiceIds.has(question.correctChoiceId)) {
      ctx.addIssue({
        code: "custom",
        path: ["correctChoiceId"],
        message: "The correct choice must belong to the question",
      });
    }
  });

export const studentQuestionItemSchema = z
  .strictObject({
    id: stableNestedIdSchema,
    prompt: z.string().trim().min(1).max(1000),
    choices: z.array(questionChoiceSchema).min(2).max(6),
  })
  .superRefine((question, ctx) => {
    refineDistinctChoices(question.choices, ctx);
  });

function refineDistinctQuestionIds(
  questions: readonly { id: string }[],
  ctx: z.RefinementCtx,
): void {
  const seen = new Set<string>();
  questions.forEach((question, index) => {
    if (seen.has(question.id)) {
      ctx.addIssue({
        code: "custom",
        path: ["questions", index, "id"],
        message: `Duplicate question id "${question.id}"`,
      });
    }
    seen.add(question.id);
  });
}

export const flashcardItemSchema = z.strictObject({
  id: stableNestedIdSchema,
  front: z.string().trim().min(1).max(500),
  back: z.string().trim().min(1).max(500),
});

function refineDistinctCardIds(
  cards: readonly { id: string }[],
  ctx: z.RefinementCtx,
): void {
  const seen = new Set<string>();
  cards.forEach((card, index) => {
    if (seen.has(card.id)) {
      ctx.addIssue({
        code: "custom",
        path: ["cards", index, "id"],
        message: `Duplicate flashcard id "${card.id}"`,
      });
    }
    seen.add(card.id);
  });
}

export const practiceEngineSchema = z.enum(PRACTICE_ENGINES);

export const practiceEngineVersionSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(
    /^[0-9]+(?:\.[0-9]+){1,2}(?:-[A-Za-z0-9.-]{1,16})?$/,
    "Invalid practice engineVersion format",
  );

export const finiteJsonPrimitiveSchema = z.union([
  z.string().max(256),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);

export const publicCheckRowSchema = z
  .array(finiteJsonPrimitiveSchema)
  .min(1)
  .max(20);

export const practicePublicChecksSchema = z
  .array(publicCheckRowSchema)
  .max(20);

function enforceSingleAuthorBlockByteBudget(
  block: unknown,
  ctx: z.RefinementCtx,
): void {
  const byteSize = utf8ByteLength(JSON.stringify(block));
  if (byteSize > MAX_AUTHOR_BLOCKS_TOTAL_BYTES) {
    ctx.addIssue({
      code: "custom",
      message: `Author block exceeds ${MAX_AUTHOR_BLOCKS_TOTAL_BYTES} bytes UTF-8 (${byteSize} bytes)`,
    });
  }
}

export const authorTextBlockSchema = z
  .strictObject({
    ...textBlockBaseShape,
    published: z.boolean(),
  })
  .superRefine(enforceSingleAuthorBlockByteBudget);

export const authorVideoBlockSchema = z
  .strictObject({
    ...videoBlockBaseShape,
    published: z.boolean(),
  })
  .superRefine((block, ctx) => {
    refineVideoBlock(block, ctx);
    enforceSingleAuthorBlockByteBudget(block, ctx);
  });

export const authorSimulationBlockSchema = z
  .strictObject({
    ...simulationBlockBaseShape,
    published: z.boolean(),
  })
  .superRefine(enforceSingleAuthorBlockByteBudget);

export const authorQuestionsBlockSchema = z
  .strictObject({
    schemaVersion: z.literal(LESSON_BLOCK_SCHEMA_VERSION),
    id: uuidSchema,
    kind: z.literal("questions"),
    published: z.boolean(),
    quizId: stableNestedIdSchema,
    questions: z.array(authorQuestionItemSchema).min(1).max(10),
  })
  .superRefine((block, ctx) => {
    refineDistinctQuestionIds(block.questions, ctx);
    enforceSingleAuthorBlockByteBudget(block, ctx);
  });

export const authorFlashcardsBlockSchema = z
  .strictObject({
    schemaVersion: z.literal(LESSON_BLOCK_SCHEMA_VERSION),
    id: uuidSchema,
    kind: z.literal("flashcards"),
    published: z.boolean(),
    cards: z.array(flashcardItemSchema).min(1).max(30),
  })
  .superRefine((block, ctx) => {
    refineDistinctCardIds(block.cards, ctx);
    enforceSingleAuthorBlockByteBudget(block, ctx);
  });

export const authorPracticeBlockSchema = z
  .strictObject({
    schemaVersion: z.literal(LESSON_BLOCK_SCHEMA_VERSION),
    id: uuidSchema,
    kind: z.literal("practice"),
    published: z.boolean(),
    engine: practiceEngineSchema,
    engineVersion: practiceEngineVersionSchema,
    task: z.string().trim().min(1).max(2000),
    starter: z
      .string()
      .refine((value) => value.trim().length > 0, {
        message: "Practice starter must be non-empty",
      })
      .refine((value) => utf8ByteLength(value) <= MAX_PRACTICE_STARTER_BYTES, {
        message: `Practice starter exceeds ${MAX_PRACTICE_STARTER_BYTES} bytes UTF-8`,
      }),
    datasetId: z.enum(APPROVED_PRACTICE_DATASET_IDS).optional(),
    publicChecks: practicePublicChecksSchema,
  })
  .superRefine((block, ctx) => {
    if (block.datasetId !== undefined) {
      const allowedForEngine = APPROVED_PRACTICE_DATASETS_BY_ENGINE[block.engine];
      if (!(allowedForEngine as readonly string[]).includes(block.datasetId)) {
        ctx.addIssue({
          code: "custom",
          path: ["datasetId"],
          message: `Dataset "${block.datasetId}" is not approved for engine "${block.engine}"`,
        });
      }
    }
    enforceSingleAuthorBlockByteBudget(block, ctx);
  });

export const authorLessonBlockV1Schema = z.discriminatedUnion("kind", [
  authorTextBlockSchema,
  authorVideoBlockSchema,
  authorSimulationBlockSchema,
  authorQuestionsBlockSchema,
  authorFlashcardsBlockSchema,
  authorPracticeBlockSchema,
]);

export const studentTextBlockSchema = z.strictObject(textBlockBaseShape);

export const studentVideoBlockSchema = z
  .strictObject(videoBlockBaseShape)
  .superRefine(refineVideoBlock);

export const studentSimulationBlockSchema = z.strictObject(
  simulationBlockBaseShape,
);

export const studentQuestionsBlockSchema = z
  .strictObject({
    schemaVersion: z.literal(LESSON_BLOCK_SCHEMA_VERSION),
    id: uuidSchema,
    kind: z.literal("questions"),
    quizId: stableNestedIdSchema,
    questions: z.array(studentQuestionItemSchema).min(1).max(10),
  })
  .superRefine((block, ctx) => {
    refineDistinctQuestionIds(block.questions, ctx);
  });

export const studentFlashcardsBlockSchema = z
  .strictObject({
    schemaVersion: z.literal(LESSON_BLOCK_SCHEMA_VERSION),
    id: uuidSchema,
    kind: z.literal("flashcards"),
    cards: z.array(flashcardItemSchema).min(1).max(30),
  })
  .superRefine((block, ctx) => {
    refineDistinctCardIds(block.cards, ctx);
  });

export const studentPracticeBlockSchema = z.strictObject({
  schemaVersion: z.literal(LESSON_BLOCK_SCHEMA_VERSION),
  id: uuidSchema,
  kind: z.literal("practice"),
  engine: practiceEngineSchema,
  engineVersion: practiceEngineVersionSchema,
  task: z.string().trim().min(1).max(2000),
});

export const studentLessonBlockV1Schema = z.discriminatedUnion("kind", [
  studentTextBlockSchema,
  studentVideoBlockSchema,
  studentSimulationBlockSchema,
  studentQuestionsBlockSchema,
  studentFlashcardsBlockSchema,
  studentPracticeBlockSchema,
]).brand<"StudentLessonBlockV1">();

type ScopeCheckedBlock =
  | z.infer<typeof authorLessonBlockV1Schema>
  | z.input<typeof studentLessonBlockV1Schema>;

type ScopeCheckedLessonView = {
  courseCode: string;
  lessonId: string;
  baseRef: z.infer<typeof lessonBaseRefSchema>;
  blocks: readonly ScopeCheckedBlock[];
  releaseId?: string;
  revision?: number;
  resources?: readonly { id?: string; href: string }[];
};

function refineLessonViewScopeAndInvariants(
  view: ScopeCheckedLessonView,
  ctx: z.RefinementCtx,
  enforceAuthorByteBudget: boolean,
): void {
  if (view.baseRef.source === "legacy") {
    if (!isLegacyCourseCode(view.courseCode)) {
      ctx.addIssue({
        code: "custom",
        path: ["courseCode"],
        message: `Course "${view.courseCode}" is not a valid legacy course`,
      });
    } else if (!isAllowedLegacyLessonSlug(view.courseCode, view.lessonId)) {
      ctx.addIssue({
        code: "custom",
        path: ["lessonId"],
        message: `Lesson "${view.lessonId}" is not an allowed legacy slug for "${view.courseCode}"`,
      });
    }
  } else {
    if (!isValidUuid(view.lessonId)) {
      ctx.addIssue({
        code: "custom",
        path: ["lessonId"],
        message: "Managed catalog lessons require a valid UUID lessonId",
      });
    }
  }

  if ((view.releaseId === undefined) !== (view.revision === undefined)) {
    ctx.addIssue({ code: "custom", path: ["releaseId"], message: "Release ID and revision must be supplied together" });
  }

  const seenIds = new Set<string>();
  function registerId(id: string, path: (string | number)[]) {
    const key = id.toLowerCase();
    if (seenIds.has(key)) ctx.addIssue({ code: "custom", path, message: "Duplicate ID in lesson" });
    seenIds.add(key);
  }
  const seenKinds = new Set<LessonBlockKind>();
  let previousOrder = -1;

  view.blocks.forEach((block, index) => {
    const path = ["blocks", index];
    registerId(block.id, [...path, "id"]);
    if (block.kind === "questions") {
      registerId(block.quizId, [...path, "quizId"]);
      block.questions.forEach((q, i) => {
        const questionPath = [...path, "questions", i];
        registerId(q.id, [...questionPath, "id"]);
        q.choices.forEach((choice, j) => registerId(choice.id, [...questionPath, "choices", j, "id"]));
      });
    }
    if (block.kind === "flashcards") {
      block.cards.forEach((card, i) => registerId(card.id, [...path, "cards", i, "id"]));
    }

    if (seenKinds.has(block.kind)) {
      ctx.addIssue({
        code: "custom",
        path: ["blocks", index, "kind"],
        message: `Duplicate block kind "${block.kind}" (at most one per lesson)`,
      });
    }
    seenKinds.add(block.kind);

    const order = LESSON_BLOCK_KIND_ORDER[block.kind];
    if (order < previousOrder) {
      ctx.addIssue({
        code: "custom",
        path: ["blocks", index, "kind"],
        message: `Block kind "${block.kind}" is out of deterministic order`,
      });
    }
    previousOrder = order;

    if (block.kind === "video" && block.protectedAsset &&
        (view.baseRef.source !== "legacy" || view.courseCode !== "DEMO-SQL" || view.lessonId !== "select")) {
      ctx.addIssue({ code: "custom", path, message: "Protected video outside approved legacy lesson" });
    }
    if (block.kind === "video" && block.mediaId) registerId(block.mediaId, [...path, "mediaId"]);
    if (block.kind === "text" || block.kind === "video") {
      const media = block.kind === "video" && block.mediaId ? ":" + block.mediaId : "";
      const expected = `${view.baseRef.source}:${view.courseCode}:${view.lessonId}:${block.kind}${media}`;
      if ((view.baseRef.source === "legacy" || !isValidUuid(block.id)) && block.id !== expected) {
        ctx.addIssue({ code: "custom", path: [...path, "id"], message: "Incorrect base block scope" });
      }
    }
  });

  const links = new Set<string>();
  view.resources?.forEach((resource, index) => {
    if (resource.id !== undefined) registerId(resource.id, ["resources", index, "id"]);
    else if (links.has(resource.href)) {
      ctx.addIssue({ code: "custom", path: ["resources", index, "href"], message: "Duplicate resource key" });
    } else links.add(resource.href);
  });

  if (enforceAuthorByteBudget) {
    const totalBytes = utf8ByteLength(JSON.stringify(view.blocks));
    if (totalBytes > MAX_AUTHOR_BLOCKS_TOTAL_BYTES) {
      ctx.addIssue({
        code: "custom",
        path: ["blocks"],
        message: `Author blocks total size exceeds ${MAX_AUTHOR_BLOCKS_TOTAL_BYTES} bytes UTF-8 (${totalBytes} bytes)`,
      });
    }
  }
}

const lessonViewCommonShape = {
  schemaVersion: z.literal(LESSON_VIEW_SCHEMA_VERSION),
  courseCode: lessonCourseCodeSchema,
  lessonId: lessonIdSchema,
  title: z.string().trim().min(1).max(200),
  module: z.string().trim().min(1).max(160).optional(),
  baseRef: lessonBaseRefSchema,
  releaseId: releaseIdSchema.optional(),
  revision: z.number().int().min(1).optional(),
  resources: z.array(lessonResourceSchema).max(20).optional(),
  download: lessonDownloadSchema.optional(),
};

export const authorLessonViewV1Schema = z
  .strictObject({
    ...lessonViewCommonShape,
    blocks: z.array(authorLessonBlockV1Schema).max(LESSON_BLOCK_KINDS.length),
  })
  .superRefine((view, ctx) => {
    refineLessonViewScopeAndInvariants(view, ctx, true);
  });

export const studentLessonViewV1Schema = z
  .strictObject({
    ...lessonViewCommonShape,
    blocks: z.array(studentLessonBlockV1Schema).max(LESSON_BLOCK_KINDS.length),
  })
  .superRefine((view, ctx) => {
    refineLessonViewScopeAndInvariants(view, ctx, false);
  }).brand<"StudentLessonViewV1">();

export type LegacyBaseRef = z.infer<typeof legacyBaseRefSchema>;
export type CatalogBaseRef = z.infer<typeof catalogBaseRefSchema>;
export type LessonBaseRef = z.infer<typeof lessonBaseRefSchema>;
export type LessonResource = z.infer<typeof lessonResourceSchema>;
export type LessonDownload = z.infer<typeof lessonDownloadSchema>;
export type VideoCaptionTrack = z.infer<typeof videoCaptionTrackSchema>;

export type AuthorTextBlockV1 = z.infer<typeof authorTextBlockSchema>;
export type AuthorVideoBlockV1 = z.infer<typeof authorVideoBlockSchema>;
export type AuthorSimulationBlockV1 = z.infer<typeof authorSimulationBlockSchema>;
export type AuthorQuestionsBlockV1 = z.infer<typeof authorQuestionsBlockSchema>;
export type AuthorFlashcardsBlockV1 = z.infer<typeof authorFlashcardsBlockSchema>;
export type AuthorPracticeBlockV1 = z.infer<typeof authorPracticeBlockSchema>;
export type AuthorLessonBlockV1 = z.infer<typeof authorLessonBlockV1Schema>;

export type StudentTextBlockV1 = z.infer<typeof studentTextBlockSchema>;
export type StudentVideoBlockV1 = z.infer<typeof studentVideoBlockSchema>;
export type StudentSimulationBlockV1 = z.infer<typeof studentSimulationBlockSchema>;
export type StudentQuestionsBlockV1 = z.infer<typeof studentQuestionsBlockSchema>;
export type StudentFlashcardsBlockV1 = z.infer<typeof studentFlashcardsBlockSchema>;
export type StudentPracticeBlockV1 = z.infer<typeof studentPracticeBlockSchema>;
export type StudentLessonBlockV1 = z.infer<typeof studentLessonBlockV1Schema>;

export type AuthorLessonViewV1 = z.infer<typeof authorLessonViewV1Schema>;
export type StudentLessonViewV1 = z.infer<typeof studentLessonViewV1Schema>;

function assertNever(_value: never): never {
  throw new Error("Unhandled lesson block kind");
}

function cloneBaseRef(baseRef: LessonBaseRef): LessonBaseRef {
  if (baseRef.source === "legacy") {
    return {
      source: "legacy",
      version: baseRef.version,
      contentFingerprint: baseRef.contentFingerprint,
    };
  }
  return {
    source: "catalog",
    publishedVersion: baseRef.publishedVersion,
    contentFingerprint: baseRef.contentFingerprint,
  };
}

function projectStudentLessonBlockExplicit(
  block: AuthorLessonBlockV1,
): z.input<typeof studentLessonBlockV1Schema> {
  switch (block.kind) {
    case "text": {
      const out: StudentTextBlockV1 = {
        schemaVersion: LESSON_BLOCK_SCHEMA_VERSION,
        id: block.id,
        kind: "text",
        body: block.body,
      };
      if (block.example !== undefined) {
        out.example = block.example;
      }
      if (block.instruction !== undefined) {
        out.instruction = block.instruction;
      }
      return out;
    }
    case "video": {
      const out: StudentVideoBlockV1 = {
        schemaVersion: LESSON_BLOCK_SCHEMA_VERSION,
        id: block.id,
        kind: "video",
        title: block.title,
        source: block.source,
      };
      if (block.protectedAsset) out.protectedAsset = { ...block.protectedAsset };
      if (block.mediaId !== undefined) {
        out.mediaId = block.mediaId;
      }
      if (block.embed !== undefined) {
        out.embed = block.embed;
      }
      if (block.durationSeconds !== undefined) {
        out.durationSeconds = block.durationSeconds;
      }
      if (block.captions !== undefined) {
        out.captions = block.captions.map((track) => ({
          lang: track.lang,
          label: track.label,
          url: track.url,
        }));
      }
      return out;
    }
    case "simulation": {
      const config =
        block.config.template === "python-sum-v1"
          ? {
              template: "python-sum-v1" as const,
              numbers: block.config.numbers.map((value) => value),
            }
          : {
              template: "sql-filter-v1" as const,
              datasetId: block.config.datasetId,
              columns: block.config.columns.map((column) => column),
            };
      return {
        schemaVersion: LESSON_BLOCK_SCHEMA_VERSION,
        id: block.id,
        kind: "simulation",
        templateVersion: SIMULATION_TEMPLATE_VERSION,
        description: block.description,
        config,
      };
    }
    case "questions": {
      return {
        schemaVersion: LESSON_BLOCK_SCHEMA_VERSION,
        id: block.id,
        kind: "questions",
        quizId: block.quizId,
        questions: block.questions.map((question) => ({
          id: question.id,
          prompt: question.prompt,
          choices: question.choices.map((choice) => ({
            id: choice.id,
            text: choice.text,
          })),
        })),
      };
    }
    case "flashcards": {
      return {
        schemaVersion: LESSON_BLOCK_SCHEMA_VERSION,
        id: block.id,
        kind: "flashcards",
        cards: block.cards.map((card) => ({
          id: card.id,
          front: card.front,
          back: card.back,
        })),
      };
    }
    case "practice": {
      return {
        schemaVersion: LESSON_BLOCK_SCHEMA_VERSION,
        id: block.id,
        kind: "practice",
        engine: block.engine,
        engineVersion: block.engineVersion,
        task: block.task,
      };
    }
    default:
      return assertNever(block);
  }
}

/**
 * Pure DTO projection from an AuthorLessonViewV1 to a strict StudentLessonViewV1.
 *
 * Security note: this pure helper does NOT authenticate users, verify course
 * enrollment/entitlement, or verify catalog publication status against storage.
 * Real authorization and publication resolution are the caller's responsibility.
 */
export function toStudentLessonView(
  authorView: AuthorLessonViewV1,
): StudentLessonViewV1 {
  const parsed = authorLessonViewV1Schema.safeParse(authorView);
  if (!parsed.success) throw new Error("Invalid author lesson view");
  const validated = parsed.data;
  const studentBlocks: z.input<typeof studentLessonBlockV1Schema>[] = [];
  for (const block of validated.blocks) {
    if (block.published) {
      studentBlocks.push(projectStudentLessonBlockExplicit(block));
    }
  }

  const candidate: z.input<typeof studentLessonViewV1Schema> = {
    schemaVersion: LESSON_VIEW_SCHEMA_VERSION,
    courseCode: validated.courseCode,
    lessonId: validated.lessonId,
    title: validated.title,
    baseRef: cloneBaseRef(validated.baseRef),
    blocks: studentBlocks,
  };

  if (validated.module !== undefined) {
    candidate.module = validated.module;
  }
  if (validated.releaseId !== undefined) {
    candidate.releaseId = validated.releaseId;
  }
  if (validated.revision !== undefined) {
    candidate.revision = validated.revision;
  }
  if (validated.resources !== undefined) {
    candidate.resources = validated.resources.map((resource) => {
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
  if (validated.download !== undefined) {
    candidate.download = {
      name: validated.download.name,
      content: validated.download.content,
    };
  }

  return studentLessonViewV1Schema.parse(candidate);
}
