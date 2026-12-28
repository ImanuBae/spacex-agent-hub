import {
  lessonPracticeRequestSchema,
  lessonPracticeEnvelope,
  type LessonPracticeRequest,
  type LessonPracticeConfig,
} from "@spacex/contracts/dist/lesson-actions.js";
import { studentPracticeBlockSchema, type StudentPracticeBlockV1 } from "@spacex/contracts/dist/lesson-blocks.js";

import { proofLifetimeMs } from "@spacex/contracts/dist/lesson-reader.js";

export const MAX_DRAFT_BYTES = 16_384;
const bytes = (s: string) => new TextEncoder().encode(s).byteLength;
type Fetcher = typeof fetch;
export type OwnerPracticeResult =
  | { kind: "ready"; config: LessonPracticeConfig; expiresAtMs: number; boundAccountId: string; parentValidUntil: string }
  | { kind: "denied" | "stale" | "unavailable" | "expired" | "cancelled" };
export type OwnerScope = Omit<LessonPracticeRequest, "blockId">;
export function preparePracticeRequest(
  scope: OwnerScope,
  block: StudentPracticeBlockV1,
): LessonPracticeRequest | null {
  const b = studentPracticeBlockSchema.safeParse(block);
  if (!b.success) return null;
  const r = lessonPracticeRequestSchema.safeParse({ ...scope, blockId: b.data.id });
  return r.success ? r.data : null;
}
function sameSelection(a: LessonPracticeRequest["selection"], b: LessonPracticeRequest["selection"]) {
  return (
    a.scope === b.scope &&
    (a.scope === "manual" || (b.scope === "enrollment" && a.enrollmentId === b.enrollmentId))
  );
}
function timeBound(validUntil: string, now: number): number | null {
  const value = Date.parse(validUntil);
  return Number.isFinite(value) && value > now && value - now <= proofLifetimeMs ? value : null;
}
export function parentIsFresh(parentValidUntil: string, now: number) {
  return timeBound(parentValidUntil, now) !== null;
}
export async function loadOwnerPractice(
  request: LessonPracticeRequest,
  block: StudentPracticeBlockV1,
  parentValidUntil: string,
  signal: AbortSignal,
  accountId: string,
  fetcher: Fetcher = fetch,
  now: () => number = Date.now,
): Promise<OwnerPracticeResult> {
  const input = lessonPracticeRequestSchema.safeParse(request),
    parsedBlock = studentPracticeBlockSchema.safeParse(block);
  if (
    !accountId ||
    !input.success ||
    !parsedBlock.success ||
    input.data.blockId !== parsedBlock.data.id.toLowerCase()
  )
    return { kind: "unavailable" };
  const before = now();
  if (!parentIsFresh(parentValidUntil, before)) return { kind: "expired" };
  if (signal.aborted) return { kind: "cancelled" };
  try {
    const r = await fetcher("/api/student-library/lesson/practice", {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      redirect: "error",
      signal,
      headers: { "content-type": "application/json", "x-lesson-account": accountId },
      body: JSON.stringify(input.data),
    });
    if (signal.aborted) return { kind: "cancelled" };
    if (r.status === 401 && typeof window !== "undefined") window.dispatchEvent(new Event("hub:unauthorized"));
    if (r.status === 401 || r.status === 403) return { kind: "denied" };
    if (r.status === 409) return { kind: "stale" };
    if (r.status !== 200) return { kind: "unavailable" };
    const output = lessonPracticeEnvelope.safeParse(await r.json());
    if (signal.aborted) return { kind: "cancelled" };
    if (!output.success) return { kind: "unavailable" };
    const t = now(),
      parent = timeBound(parentValidUntil, t),
      d = output.data.data,
      server = timeBound(d.validUntil, t);
    if (parent === null || server === null) return { kind: "expired" };
    const x = input.data;
    if (
      d.courseCode !== x.courseCode ||
      d.lessonId !== x.lessonId ||
      d.releaseId !== x.releaseId ||
      d.revision !== x.revision ||
      d.blockId !== x.blockId ||
      !sameSelection(d.selection, x.selection) ||
      d.engine !== parsedBlock.data.engine ||
      d.engineVersion !== parsedBlock.data.engineVersion
    )
      return { kind: "stale" };
    return { kind: "ready", config: d, boundAccountId: accountId, parentValidUntil, expiresAtMs: Math.min(parent, server) };
  } catch {
    return signal.aborted ? { kind: "cancelled" } : { kind: "unavailable" };
  }
}
export type PracticeState = {
  kind: "idle" | "loading" | "ready" | "hidden" | "denied" | "stale" | "unavailable" | "expired";
  result: Extract<OwnerPracticeResult, { kind: "ready" }> | null;
  draft: string;
  request: number;
};
export const cleared = (kind: PracticeState["kind"] = "idle", request = 0): PracticeState => ({
  kind,
  result: null,
  draft: "",
  request,
});
export type Action =
  | { type: "pause" }
  | { type: "begin"; request: number; now: number }
  | { type: "resolved"; request: number; value: OwnerPracticeResult; now: number }
  | { type: "edit"; draft: string; now: number }
  | { type: "reset"; now: number }
  | { type: "clear"; kind: PracticeState["kind"] };
export function activeConfig(s: PracticeState, now = Date.now()) {
  return s.kind === "ready" && s.result && s.result.expiresAtMs > now ? s.result.config : null;
}
export function practiceReducer(s: PracticeState, a: Action): PracticeState {
  switch (a.type) {
    case "pause":
      if (!s.result?.config.checker) return s;
      return { ...s, result: { ...s.result, config: { ...s.result.config, checker: undefined } } };
    case "begin":
      return activeConfig(s, a.now) ? { ...s, request: a.request } : cleared("loading", a.request);
    case "resolved": {
      if ((s.kind !== "loading" && s.kind !== "ready") || a.request !== s.request || a.value.kind === "cancelled")
        return s;
      const old = activeConfig(s, a.now);
      const keep =
        old &&
        a.value.kind === "ready" &&
        old.courseCode === a.value.config.courseCode &&
        old.lessonId === a.value.config.lessonId &&
        old.starter === a.value.config.starter &&
        old.blockId === a.value.config.blockId &&
        old.releaseId === a.value.config.releaseId &&
        old.revision === a.value.config.revision &&
        sameSelection(old.selection, a.value.config.selection);
      return a.value.kind === "ready" && a.value.expiresAtMs > a.now
        ? { kind: "ready", result: a.value, draft: keep ? s.draft : a.value.config.starter, request: s.request }
        : cleared(a.value.kind === "ready" ? "expired" : a.value.kind, s.request);
    }
    case "edit":
      return activeConfig(s, a.now)
        ? a.draft.length <= MAX_DRAFT_BYTES && bytes(a.draft) <= MAX_DRAFT_BYTES
          ? { ...s, draft: a.draft }
          : s
        : cleared("expired", s.request + 1);
    case "reset": {
      const c = activeConfig(s, a.now);
      return c ? { ...s, draft: c.starter } : cleared("expired", s.request + 1);
    }
    case "clear":
      return cleared(a.kind, s.request + 1);
  }
}
