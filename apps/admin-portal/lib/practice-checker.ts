import { z } from "zod";
import {
  lessonPracticeConfigSchema,
  lessonPracticeRequestSchema,
  type LessonPracticeConfig,
} from "@spacex/contracts/dist/lesson-actions.js";
import { studentLessonViewV1Schema, type StudentLessonViewV1 } from "@spacex/contracts/dist/lesson-blocks.js";
import { proofLifetimeMs } from "@spacex/contracts/dist/lesson-reader.js";

const py = z.strictObject({
  kind: z.literal("list-sum-average"),
  numbers: z.array(z.number().int().min(-10000).max(10000)).min(1).max(20),
});
const sql = z.strictObject({
  kind: z.literal("filter-sort-demo"),
  track: z.enum(["Python", "SQL"]),
  sort: z.enum(["asc", "desc"]),
});
const input = z.discriminatedUnion("kind", [py, sql]);
type Template = z.infer<typeof input>["kind"];

export const UI_NOTICE =
  "Đây là kiểm tra mẫu trên thiết bị, không phải trình thông dịch. Không chạy Python/SQL, không chấm điểm hay ghi tiến độ.";
type ExpectedScope = Pick<
  LessonPracticeConfig,
  "courseCode" | "lessonId" | "releaseId" | "revision" | "selection" | "blockId"
>;
export type Context = {
  view: StudentLessonViewV1;
  expected: ExpectedScope;
  accountId: string;
  boundAccountId: string;
  parentValidUntil: string;
  active: boolean;
  documentVisible: boolean;
  now: number;
};
type Result =
  | { ok: true; kind: "list-sum-average"; sum: number; average: number; count: number }
  | { ok: true; kind: "filter-sort-demo"; rows: readonly { name: string; track: "Python" | "SQL" }[] }
  | { ok: false; reason: "scope" | "expired" | "unapproved" | "input" };
const records = Object.freeze([
  Object.freeze({ name: "An", track: "Python" as const }),
  Object.freeze({ name: "Bình", track: "SQL" as const }),
  Object.freeze({ name: "Chi", track: "SQL" as const }),
]);
function expires(t: string, now: number) {
  const v = Date.parse(t);
  return Number.isSafeInteger(now) && Number.isFinite(v) && v > now && v - now <= proofLifetimeMs;
}
function same(a: ExpectedScope, b: ExpectedScope) {
  return (
    a.courseCode === b.courseCode &&
    a.lessonId === b.lessonId &&
    a.releaseId === b.releaseId &&
    a.revision === b.revision &&
    a.blockId === b.blockId &&
    a.selection.scope === b.selection.scope &&
    (a.selection.scope === "manual" ||
      (b.selection.scope === "enrollment" && a.selection.enrollmentId === b.selection.enrollmentId))
  );
}

export function parseNumbers(text: string) {
  if (!text || text.length > 160) return [];
  const parts = text.split(",").map((p) => p.trim());
  if (parts.length > 20 || parts.some((p) => !/^-?(0|[1-9][0-9]{0,4})$/.test(p))) return [];
  return parts.map(Number);
}

type Failure = Extract<Result, { ok: false }>;
export function currentTemplate(rawConfig: unknown, ctx: Context): Template | Failure {
  if (
    !ctx.active ||
    !ctx.documentVisible ||
    !z.uuid().safeParse(ctx.accountId).success ||
    ctx.accountId !== ctx.boundAccountId
  )
    return { ok: false, reason: "scope" };
  const v = studentLessonViewV1Schema.safeParse(ctx.view),
    c = lessonPracticeConfigSchema.safeParse(rawConfig),
    expected = lessonPracticeRequestSchema.safeParse(ctx.expected);
  if (!v.success || !c.success || !expected.success) return { ok: false, reason: "scope" };
  const view = v.data,
    config = c.data,
    x = expected.data;
  if (
    !same(config, x) ||
    view.courseCode !== x.courseCode ||
    view.lessonId !== x.lessonId ||
    view.releaseId !== x.releaseId ||
    view.revision !== x.revision
  )
    return { ok: false, reason: "scope" };
  const b = view.blocks.find((block) => block.id.toLowerCase() === x.blockId && block.kind === "practice");
  if (!b || b.kind !== "practice" || b.engine !== config.engine || b.engineVersion !== config.engineVersion)
    return { ok: false, reason: "scope" };
  if (!expires(ctx.parentValidUntil, ctx.now) || !expires(config.validUntil, ctx.now))
    return { ok: false, reason: "expired" };

  if (
    !config.checker ||
    view.baseRef.source !== "legacy" ||
    config.checker.baseFingerprint !== view.baseRef.contentFingerprint
  )
    return { ok: false, reason: "unapproved" };
  return config.checker.template;
}

export function evaluateFixedPractice(rawConfig: unknown, ctx: Context, rawInput: unknown): Result {
  const template = currentTemplate(rawConfig, ctx);
  if (typeof template !== "string") return template;
  if (
    typeof rawInput === "object" &&
    rawInput &&
    "numbers" in rawInput &&
    Array.isArray(rawInput.numbers) &&
    rawInput.numbers.length > 20
  )
    return { ok: false, reason: "input" };
  const parse = input.safeParse(rawInput);
  if (!parse.success || parse.data.kind !== template) return { ok: false, reason: "input" };
  const value = parse.data;
  if (value.kind === "list-sum-average") {
    const sum = value.numbers.reduce((a, n) => a + n, 0);
    return {
      ok: true,
      kind: value.kind,
      sum,
      average: sum / value.numbers.length,
      count: value.numbers.length,
    };
  }
  // Fixed illustrative dataset; no sqlite, dynamic SQL, learner data, host or filesystem calls.
  const direction = value.sort === "asc" ? 1 : -1;
  const rows = records
    .filter((r) => r.track === value.track)
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) * direction);
  return { ok: true, kind: value.kind, rows };
}
