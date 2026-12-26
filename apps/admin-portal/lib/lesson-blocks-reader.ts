import { isValidUuid, type StudentLessonViewV1 } from "@spacex/contracts/dist/lesson-blocks.js";
import {
  proofLifetimeMs,
  studentReadEnvelope,
  type LessonActions,
  type LessonSelection,
  type StudentReadResult,
} from "@spacex/contracts/dist/lesson-reader.js";
import type { Lesson } from "./student-lessons";

export type ReaderSection = "text" | "video" | "simulation" | "flashcards" | "questions" | "practice" | "resources" | "quiz" | "notes";
export const sectionLabel: Record<ReaderSection, string> = {
  text: "Bài giảng",
  video: "Video",
  simulation: "Mô phỏng",
  flashcards: "Thẻ ghi nhớ",
  questions: "Câu hỏi",
  practice: "Thực hành",
  resources: "Tài nguyên",
  quiz: "Quiz tự luyện",
  notes: "Ghi chú",
};

export type ReaderState =
  | { kind: "loading" | "disabled" | "missing" | "error" | "denied" }
  | Extract<StudentReadResult, { kind: "choose" }>
  | {
      kind: "ready";
      view: StudentLessonViewV1;
      scopeKey: string;
      selection: LessonSelection;
      actions?: LessonActions;
      sqlVideoBinding?: string;
      until: number;
      active: boolean;
    };

export function selectionKey(choice: LessonSelection) {
  return choice.scope === "manual" ? "manual" : choice.enrollmentId;
}

function scopeValid(key: string) {
  return (
    typeof key === "string" &&
    key.length > 0 &&
    key.length <= 512 &&
    key === key.trim() &&
    !/[\u0000-\u001f\u007f]/.test(key)
  );
}
export function buildLessonViewKey(view: StudentLessonViewV1, scopeKey: string): string {
  if (!scopeValid(scopeKey)) throw new Error("Invalid lesson scope");
  const ref = view.baseRef;
  return JSON.stringify([
    scopeKey,
    view.courseCode,
    view.lessonId,
    ref.source,
    ref.source === "legacy" ? ref.version : ref.publishedVersion,
    ref.contentFingerprint,
    view.releaseId ?? null,
    view.revision ?? null,
  ]);
}

export function resolveReaderMode(
  status: number,
  body: unknown,
  expected: { accountId: string; courseCode: string; lessonId: string; selection?: LessonSelection },
  now: number,
): ReaderState {
  if (status === 401 || status === 403) return { kind: "denied" };
  if (status === 404) {
    const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
    // Never downgrade a previously verified purchase to the old course-wide grant.
    if (code === "LESSON_READ_DISABLED" && !expected.selection) return { kind: "disabled" };
    return { kind: "missing" };
  }
  if (status !== 200 || !Number.isSafeInteger(now)) return { kind: "error" };
  const result = studentReadEnvelope.safeParse(body);
  if (!result.success) return { kind: "error" };
  const { data } = result.data;
  if (data.kind === "choose") return expected.selection ? { kind: "error" } : data;
  const until = Date.parse(data.validUntil);
  const id = isValidUuid(expected.lessonId) ? expected.lessonId.toLowerCase() : expected.lessonId;
  if (
    !expected.accountId ||
    data.lesson.courseCode !== expected.courseCode ||
    data.lesson.lessonId !== id ||
    !Number.isSafeInteger(until) ||
    until <= now ||
    until > now + proofLifetimeMs ||
    (expected.selection && selectionKey(expected.selection) !== selectionKey(data.selection))
  )
    return { kind: "error" };
  const key = JSON.stringify([expected.accountId, selectionKey(data.selection)]);
  return {
    kind: "ready",
    view: data.lesson,
    scopeKey: buildLessonViewKey(data.lesson, key),
    until,
    selection: data.selection,
    actions: data.actions,
    ...(data.sqlVideoBinding && { sqlVideoBinding: data.sqlVideoBinding }),
    active: true,
  };
}

// Keep existing video checkpoints, CSV download, notes and course quiz. Do not
// merge missing fields from the older library response into a verified view.
export function lessonFromView(view: StudentLessonViewV1): Lesson {
  const text = view.blocks.find((block) => block.kind === "text");
  const video = view.blocks.find((block) => block.kind === "video");
  return {
    id: view.lessonId,
    title: view.title,
    module: view.module,
    body: text?.body ?? "",
    example: text?.example,
    practice: text?.instruction ?? "",
    resources: view.resources,
    download: view.download,
    video: video && {
      title: video.title,
      source: video.source,
      ...(video.protectedAsset ? { protectedAsset: video.protectedAsset } : video.embed
        ? { embed: video.embed }
        : { mediaId: video.mediaId!, durationSeconds: video.durationSeconds }),
    },
  };
}

export function availableSections(lesson: Lesson, view: StudentLessonViewV1 | undefined, quiz: boolean, actions?: LessonActions) {
  const sections: ReaderSection[] = [];
  if (!view || lesson.body) sections.push("text");
  if (lesson.video) sections.push("video");
  for (const block of view?.blocks ?? []) {
    if (block.kind === "simulation" || block.kind === "flashcards") sections.push(block.kind);
    if (!view?.releaseId || !view.revision) continue;
    if (block.kind === "questions" && actions?.grade) sections.push(block.kind);
    if (block.kind === "practice" && actions?.practice) sections.push(block.kind);
  }
  sections.push("resources");
  if (quiz) sections.push("quiz");
  sections.push("notes");
  return sections;
}
