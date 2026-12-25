// Response DTO only. Owner queries and authorization stay in lesson-read.server.
import { z } from "zod";
import { studentLessonViewV1Schema } from "./lesson-blocks.js";

export const proofLifetimeMs = 60_000;
export const enrollmentListCap = 100;
export const selection = z.discriminatedUnion("scope", [
  z.strictObject({ scope: z.literal("manual") }),
  z.strictObject({ scope: z.literal("enrollment"), enrollmentId: z.uuid().toLowerCase() }),
]);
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

export type StudentReadResult = z.infer<typeof studentReadEnvelope>["data"];
