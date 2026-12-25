import { z } from "zod";
import type { LearningMetadata } from "./catalog.js";

const unique = <T>(items: T[]) => new Set(items).size === items.length;
const StudyLimit = z.int().positive();
export const StudySettings = z.strictObject({
  goal: z.string().trim().min(1).max(80), known: z.array(z.string().trim().min(1).max(80)).max(50),
  courseIds: z.array(z.uuid()).min(1).max(50).refine(unique),
  start: z.iso.date().max(10).refine(d => d < "9000"), deadline: z.iso.date(),
  weekdays: z.array(z.int().min(0).max(6)).min(1).max(7).refine(unique),
  limit: StudyLimit, reminder: z.iso.time({ precision: -1 }).nullable(),
}).refine(s => s.deadline >= s.start && Date.parse(s.deadline) - Date.parse(s.start) <= 3660 * 86400000);
export type StudySettings = z.infer<typeof StudySettings>;
export const StudyGrant = z.strictObject({
  courseId: z.uuid(), expiresAt: z.iso.datetime().nullish(),
  enrollmentId: z.uuid().optional(),
  classId: z.uuid().optional(), branchId: z.uuid().optional(),
  learnerId: z.uuid().optional(),
});
export type StudyGrant = z.infer<typeof StudyGrant>;
export const StudyActivity = z.strictObject({
  sessionId: z.uuid(), lessonId: z.string().min(1).max(36), operationId: z.uuid(),
  seconds: z.int().min(1).max(30),
});
const day = z.iso.date(), version = z.int().nonnegative();
export const StudyCommand = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("view"), active: z.string().max(100).optional() }),
  z.strictObject({ kind: z.literal("notification"), reminder: z.iso.time({ precision: -1 }).nullable(), version }),
  z.strictObject({ kind: z.literal("preview"), settings: StudySettings, version }),
  z.strictObject({ kind: z.literal("save"), settings: StudySettings, version, preview: z.string().length(64) }),
  z.strictObject({ kind: z.literal("pause"), paused: z.boolean(), version }),
  z.strictObject({ kind: z.literal("decide"), id: z.uuid(), accept: z.boolean(), version }),
  z.strictObject({ kind: z.literal("review"), itemId: z.uuid(), operationId: z.uuid(), completed: z.boolean(), version }),
  z.strictObject({ kind: z.literal("remind"), day, version, active: z.string().max(100).optional(),
    choice: z.enum(["shown", "hide", "later", "continue"]) }),
]);
export type StudyCommand = z.infer<typeof StudyCommand>;
export type StudyCourse = {
  id: string; code: string; name: string; learning?: LearningMetadata;
  lessons: { id: string; title: string; done: boolean; skills?: string[] }[]; expiresAt?: string | null;
};
export type StudyItem = {
  id: string; courseId: string; lessonId: string; kind: "new" | "makeup" | "review";
  original?: string; enrollmentId?: string; done: boolean;
  reviewId?: string;
  classId?: string; branchId?: string;
  exempt?: "access" | "removed" | "imported"; curriculum: number;
};
export type StudyDay = {
  day: string; version: number; closed: boolean; paused: boolean; items: StudyItem[];
  extra: {courseId: string; lessonId: string; ahead?: boolean}[];
  cumulative: Record<string, { target: number; actual: number }>;
};
export type StudyPreview = {
  days: {day: string; items: StudyItem[]}[]; finish: string | null; warnings: string[];
  required: number; available: number; total: number; preview?: string;
};
// Display-only. Suggestions still require an explicit decision via the existing command.
export type StudyGuidance = {
  review?: { courseId: string; lessonId: string; skill: string; source: "rule" | "model"; mastery?: number };
  workload: { remainingLessons: number; videoMinutes?: number; estimatedMinutes?: number };
  pace: { validDays: number; planned: number; done: number; suggestedLimit?: number; source: "rule" | "model" };
  suggestedReminder?: string;
};
export type StudyView = {
  guidance?: StudyGuidance;
  today: string; courses: StudyCourse[]; settings?: StudySettings; version: number; paused: boolean;
  days: StudyDay[]; forecast?: StudyPreview; draft?: StudyPreview; reminder?: "last" | "due" | "later";
  support: boolean;
  suggestion?: StudySuggestion;
};
export type StudySuggestion = {
  id: string; source: "rule" | "admin"; reason: string; kind: "pace" | "review" | "availability";
  limit?: number; review?: { courseId: string; lessonId: string; skill: string };
  before: string | null; after: string | null; period: string; version: number;
  attempts?: string[];
  evidence: { days: number; planned: number; done: number; rate: number | null };
};
