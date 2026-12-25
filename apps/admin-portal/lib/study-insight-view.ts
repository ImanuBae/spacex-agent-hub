import type { StudyView } from "@spacex/contracts";

// Optional response extension from backend commit f8f0e052; compatible with bdbaa088.
// Display only: never add these fields to StudyCommand or send model controls.
export type StudyInsightView = StudyView & {
  guidance?: {
    review?: { courseId: string; lessonId: string; skill: string; source: "rule" | "model"; mastery?: number };
    workload: { remainingLessons: number; videoMinutes?: number; estimatedMinutes?: number };
    pace: { validDays: number; planned: number; done: number; suggestedLimit?: number; source: "rule" | "model" };
    suggestedReminder?: string;
  };
};

// Response extensions are optional across rolling deployments. Discard a malformed
// extension rather than crashing the existing study screen or inventing metrics.
type Guidance = NonNullable<StudyInsightView["guidance"]>;
const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const count = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const minutes = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const nonempty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const source = (value: unknown): value is "rule" | "model" => value === "rule" || value === "model";

export function readStudyGuidance(value: unknown): Guidance | undefined {
  const data = record(value), workload = record(data?.workload), pace = record(data?.pace);
  if (!workload || !pace || !count(workload.remainingLessons) || !count(pace.validDays) ||
      !count(pace.planned) || !count(pace.done) || pace.done > pace.planned || !source(pace.source)) return;
  const result: Guidance = {
    workload: { remainingLessons: workload.remainingLessons },
    pace: { validDays: pace.validDays, planned: pace.planned, done: pace.done, source: pace.source },
  };
  if (minutes(workload.videoMinutes)) result.workload.videoMinutes = workload.videoMinutes;
  if (minutes(workload.estimatedMinutes)) result.workload.estimatedMinutes = workload.estimatedMinutes;
  if (count(pace.suggestedLimit) && pace.suggestedLimit > 0) result.pace.suggestedLimit = pace.suggestedLimit;
  const review = record(data?.review);
  if (review && nonempty(review.courseId) && nonempty(review.lessonId) && nonempty(review.skill) && source(review.source)) {
    result.review = { courseId: review.courseId, lessonId: review.lessonId, skill: review.skill, source: review.source };
    if (review.source === "model" && minutes(review.mastery) && review.mastery <= 1) result.review.mastery = review.mastery;
  }
  if (typeof data?.suggestedReminder === "string" && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(data.suggestedReminder)) result.suggestedReminder = data.suggestedReminder;
  return result;
}
