import { z } from "zod";
import { APPROVED_PRACTICE_DATASETS_BY_ENGINE, APPROVED_PRACTICE_DATASET_IDS,
  MAX_PRACTICE_STARTER_BYTES, isValidUuid, lessonCourseCodeSchema, lessonIdSchema,
  practiceEngineSchema, practiceEngineVersionSchema, practicePublicChecksSchema, utf8ByteLength } from "./lesson-blocks.js";

// Browser-safe action DTOs. Selection identifies a source to reverify; it is not authority.
const id = z.uuid().toLowerCase();
export const lessonSelectionSchema = z.discriminatedUnion("scope", [
  z.strictObject({ scope: z.literal("manual") }),
  z.strictObject({ scope: z.literal("enrollment"), enrollmentId: id }),
]);
export const lessonReleaseScopeSchema = z.strictObject({
  courseCode: lessonCourseCodeSchema,
  lessonId: lessonIdSchema.transform(key => isValidUuid(key) ? key.toLowerCase() : key),
  releaseId: id, revision: z.int().min(1).max(2147483647),
});
export const lessonQuestionScopeSchema = lessonReleaseScopeSchema.extend({ quizId: id });
export const lessonGradeRequestSchema = lessonQuestionScopeSchema.extend({
  selection: lessonSelectionSchema,
  answers: z.array(z.strictObject({ questionId: id, choiceId: id })).min(1).max(10)
    .refine(rows => new Set(rows.map(row => row.questionId)).size === rows.length),
});
export const lessonIdempotencyKeySchema = id;
export const lessonGradeResultSchema = z.strictObject({
  scope: lessonQuestionScopeSchema, attemptId: id,
  score: z.int().min(0).max(10), total: z.int().min(1).max(10),
  feedback: z.array(z.strictObject({ questionId: id, correct: z.boolean(),
    explanation: z.string().trim().min(1).max(1000).optional() })).min(1).max(10),
}).refine(value => value.feedback.length === value.total &&
  new Set(value.feedback.map(row => row.questionId)).size === value.total &&
  value.feedback.filter(row => row.correct).length === value.score);
export const lessonGradeEnvelope = z.strictObject({ data: lessonGradeResultSchema });
export type LessonGradeRequest = z.infer<typeof lessonGradeRequestSchema>;
export type LessonGradeResult = z.infer<typeof lessonGradeResultSchema>;

export const lessonPracticeRequestSchema = lessonReleaseScopeSchema.extend({
  selection: lessonSelectionSchema, blockId: id,
});
// Pinned engines were tested as synthetic runtime probes; this endpoint only returns
// bounded manual practice configuration, not an executable or a runtime grant.
export const lessonPracticeEnginePins = {
  "monty-python": "1.7.0", "sqlite-wasm": "3.55.0-build1",
} as const;
export const lessonPracticeConfigSchema = lessonPracticeRequestSchema.extend({
  schemaVersion: z.literal(1), engine: practiceEngineSchema, engineVersion: practiceEngineVersionSchema,
  starter: z.string().refine(value => value.trim().length > 0 && utf8ByteLength(value) <= MAX_PRACTICE_STARTER_BYTES),
  datasetId: z.enum(APPROVED_PRACTICE_DATASET_IDS).optional(),
  publicChecks: practicePublicChecksSchema, validUntil: z.iso.datetime(),
}).refine(value => value.engineVersion === lessonPracticeEnginePins[value.engine] &&
  (value.datasetId === undefined || (APPROVED_PRACTICE_DATASETS_BY_ENGINE[value.engine] as readonly string[]).includes(value.datasetId)));
export const lessonPracticeEnvelope = z.strictObject({ data: lessonPracticeConfigSchema });
export type LessonPracticeRequest = z.infer<typeof lessonPracticeRequestSchema>;
export type LessonPracticeConfig = z.infer<typeof lessonPracticeConfigSchema>;
