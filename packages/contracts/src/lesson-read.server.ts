// Server subpath only. Keep owner inputs out of the browser-facing barrel.
import { z } from "zod";
import { isValidUuid, lessonCourseCodeSchema, lessonIdSchema, studentLessonViewV1Schema } from "./lesson-blocks.js";

export const proofLifetimeMs = 60_000;
export const enrollmentListCap = 100;
export const lessonReadPath = "/internal/lessons/student-read";
export const lessonSeatPath = "/internal/classes/lesson-seat-authority";

const id = z.uuid().toLowerCase();
const selection = z.discriminatedUnion("scope", [
  z.strictObject({ scope: z.literal("manual") }),
  z.strictObject({ scope: z.literal("enrollment"), enrollmentId: id }),
]);
export const lessonReadInput = z.strictObject({
  courseCode: lessonCourseCodeSchema,
  lessonId: lessonIdSchema.transform(key => isValidUuid(key) ? key.toLowerCase() : key),
  selection: selection.optional(),
});
export const lessonOwnerInput = lessonReadInput.extend({
  accountId: id,
  manualCourseCode: lessonCourseCodeSchema.optional(),
}).refine(value => value.manualCourseCode === undefined || value.manualCourseCode === value.courseCode);
export type LessonOwnerInput = z.infer<typeof lessonOwnerInput>;
export type LessonSelection = z.infer<typeof selection>;

export const studentReadEnvelope = z.strictObject({
  data: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("choose"),
      choices: z.array(selection).min(1).max(enrollmentListCap + 1)
        .refine(rows => new Set(rows.map(row => row.scope === "manual" ? row.scope : row.enrollmentId)).size === rows.length),
      truncated: z.boolean(),
    }),
    z.strictObject({
      kind: z.literal("lesson"), selection, lesson: studentLessonViewV1Schema, validUntil: z.iso.datetime(),
    }),
  ]),
});

const classScope = { classId: id, branchId: id, courseId: id, packageId: id };
const seat = z.strictObject({ ...classScope, learnerId: id, seatId: id, holdId: id });
export const seatQueries = z.strictObject({
  seats: z.array(seat).min(1).max(enrollmentListCap)
    .refine(rows => new Set(rows.map(row => row.seatId)).size === rows.length &&
      new Set(rows.map(row => row.holdId)).size === rows.length),
});
export const seatSnapshot = z.strictObject({
  ...classScope,
  position: z.int().min(0).max(enrollmentListCap - 1),
  classRunId: z.uuidv4(), version: z.int().positive(), selfPaced: z.boolean(),
  status: z.enum(["PLANNED", "OPEN", "IN_PROGRESS", "COMPLETED"]),
  holdStatus: z.literal("COMMITTED"), readAt: z.iso.datetime(),
});
export const seatSnapshots = z.strictObject({
  data: z.array(seatSnapshot).max(enrollmentListCap)
    .refine(rows => new Set(rows.map(row => row.position)).size === rows.length),
});
export type SeatSnapshot = z.infer<typeof seatSnapshot>;
