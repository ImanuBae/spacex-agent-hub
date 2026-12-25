import { z } from "zod";

export const pythonCourseCode = "DEMO-PYTHON";
export const pythonLegacyLessons = ["lists", "loops", "csv"] as const;
export const pythonLessonTitles = {
  lists: "Biến, kiểu dữ liệu và danh sách",
  loops: "Điều kiện, vòng lặp và hàm",
  csv: "Đọc tệp CSV và tổng hợp dữ liệu",
};
export const openCoursePrefix = "OER-";
export const isOpenCourse = (code: string) => code.startsWith(openCoursePrefix);
export const hasManagedLearning = (code: string) => code === pythonCourseCode || isOpenCourse(code);
const lessonId = z.union([z.uuid(), z.enum(pythonLegacyLessons)]);
const version = z.number().int().min(0).max(2147483646);
const item = {
  id: z.uuid(),
  title: z.string().trim().min(1).max(160),
  published: z.boolean(),
};
const httpsUrl = z.url({ protocol: /^https$/ }).max(2048).refine(value => {
  const url = URL.parse(value);
  return url && !url.username && !url.password;
}, "Use an HTTPS URL without credentials");
const Material = z.strictObject({
  ...item,
  kind: z.enum(["link", "video"]),
  url: httpsUrl,
  durationSeconds: z.number().int().positive().max(86400).optional(),
});
// Versioned, explicitly authored publication metadata. Legacy lessons intentionally omit it.
// Count NFC letter/number tokens over stored body (not rendered prose; markdown syntax is not a token).
export function durationFeatureWordCount(body: string): number {
  return (body.normalize("NFC").match(/[\p{L}\p{N}]+/gu) ?? []).length;
}
export const DurationFeatureMetadata = z.strictObject({
  version: z.literal("m3a-publication-v1"),
  textWords: z.number().int().min(1).max(8000),
  difficulty: z.number().int().min(1).max(5),
});
const Lesson = z.strictObject({
  ...item,
  skills: z.array(z.string().trim().min(1).max(80)).max(24).optional(),
  body: z.string().trim().min(1).max(8000),
  durationFeatureMetadata: DurationFeatureMetadata.optional(),
  materials: z.array(Material).max(20).refine(items => items.filter(item => item.kind === "video").length <= 1, "Use one video per lesson"),
}).refine(lesson => !lesson.durationFeatureMetadata ||
  lesson.durationFeatureMetadata.textWords === durationFeatureWordCount(lesson.body), "Duration feature word count must match stored body");
const Module = z.strictObject({ ...item, lessons: z.array(Lesson).max(30) });
export const CurriculumInput = z.strictObject({
  version,
  publish: z.boolean(),
  modules: z.array(Module).max(20),
}).refine(({ modules }) => {
  const ids = modules.flatMap(module => [module.id, ...module.lessons.flatMap(lesson =>
    [lesson.id, ...lesson.materials.map(material => material.id)])]);
  return new Set(ids).size === ids.length;
}, "Curriculum item IDs must be unique");

export type CurriculumModule = z.infer<typeof Module>;
export type CurriculumLesson = z.infer<typeof Lesson>;
export type CurriculumMaterial = z.infer<typeof Material>;
export type Curriculum = { version: number; publishedVersion: number | null; modules: CurriculumModule[] };

const legacyDate = z.number().int().positive().max(8640000000000000);
export const LearningUpdate = z.strictObject({
  version,
  sessionId: z.uuid().optional(),
  operationId: z.uuid().optional(),
  change: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("open"), lessonId }),
    z.strictObject({ kind: z.literal("complete"), lessonId, completed: z.boolean() }),
    z.strictObject({ kind: z.literal("video"), lessonId, mediaId: z.uuid(), seconds: z.number().int().min(0).max(86400) }),
    z.strictObject({
      kind: z.literal("import"),
      last: lessonId,
      completed: z.array(z.strictObject({ id: z.enum(pythonLegacyLessons), at: legacyDate.optional() })).max(pythonLegacyLessons.length),
    }),
  ]),
});
export type LearningChange = z.infer<typeof LearningUpdate>["change"];
export type LearningProgress = {
  version: number;
  last?: string;
  at?: number;
  lessons: Record<string, { completed?: boolean; completedAt?: number; mediaId?: string; seconds?: number }>;
};
export type PublishedLearning = { modules: CurriculumModule[]; progress: LearningProgress };
