// Response DTO only. Owner queries and authorization stay in lesson-read.server.
import { z } from "zod";
import { lessonSelectionSchema as selection } from "./lesson-actions.js";
import { studentLessonViewV1Schema } from "./lesson-blocks.js";

export const proofLifetimeMs = 60_000;
export const enrollmentListCap = 100;
const lessonActions = z.strictObject({ grade: z.boolean(), practice: z.boolean() });
export type LessonActions = z.infer<typeof lessonActions>;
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
      actions: lessonActions.optional(),
      sqlVideoBinding: z.string().regex(/^[0-9a-f]{64}$/).optional(),
    }),
  ]),
});

export type StudentReadResult = z.infer<typeof studentReadEnvelope>["data"];
