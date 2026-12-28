// Browser-safe Admin selectors. Only the Class service supplies the immutable run.
import { z } from "zod";
import { lessonCourseCodeSchema } from "./lesson-blocks.js";

const id = z.uuid().toLowerCase();
const version = z.int().positive().max(2147483647);
export const classSelector = z.strictObject({
  scope: z.literal("class"),
  classId: id,
  expectedClassVersion: version,
});
export const releaseSelector = z.discriminatedUnion("scope", [
  z.strictObject({ scope: z.literal("manual") }),
  classSelector,
]);
export type ReleaseSelector = z.infer<typeof releaseSelector>;
export const classPage = z.int().min(1).max(1000);
const fields = {
  code: z.string().trim().min(1).max(50),
  name: z.string().trim().min(1).max(200),
  status: z.enum(["OPEN", "IN_PROGRESS"]),
  version,
};
export const classOption = z.strictObject({ id, ...fields });
export const classOptions = z.strictObject({
  items: z
    .array(classOption)
    .max(50)
    .refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length),
  page: classPage,
  hasMore: z.boolean(),
});
export const classTarget = z
  .strictObject({
    classId: id,
    ...fields,
    activeReleaseId: id.nullable(),
    activeRevision: version.nullable(),
  })
  .refine((row) => (row.activeReleaseId === null) === (row.activeRevision === null));
export type ClassOptions = z.infer<typeof classOptions>;
export type ClassTarget = z.infer<typeof classTarget>;

export function classPilotCodes(enabled: string | undefined, raw: string | undefined, pilot: readonly string[]) {
  if (enabled !== "true" || !raw || new Set(pilot).size !== pilot.length) return [];
  try {
    const codes = z.array(lessonCourseCodeSchema).min(1).max(30).parse(JSON.parse(raw));
    return new Set(codes).size === codes.length && codes.every((c) => pilot.includes(c)) ? codes : [];
  } catch {
    return [];
  }
}
