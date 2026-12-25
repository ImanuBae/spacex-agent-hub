import type { PoolClient } from "pg";
import { CurriculumInput } from "@spacex/contracts";

// Prospective Catalog owner read; deliberately not mounted by study/learning routes.
// No permission can be inferred from StudyGrant or a publication. A server-owned verifier
// must independently bind Identity, Enrollment and M5 purpose/head at both boundaries.
export type DurationScope = Readonly<{
  accountId: string; learnerId: string; branchId: string; enrollmentId: string; classId: string;
  courseId: string; curriculum: number;
  accountEpoch: string; membershipEpoch: string; entitlementVersion: number;
  grantEventId: string; scopeSeq: number; headDigest: string;
  purpose: "ML_PERSONALIZED_INFERENCE"; modelKey: "duration-estimator";
}>;
export type DurationWitness = DurationScope & { observedAt: number; expiresAt: number };
export type VerifyDurationOwner = (scope: DurationScope) => Promise<DurationWitness | undefined>;
export type DurationFeatures = readonly [number, 0 | 1, number, number, number, number, 0, 0];
const uuid = (x: unknown) => typeof x === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
const epoch = (x: unknown) => typeof x === "string" && /^[1-9][0-9]{0,19}$/.test(x);
const positive = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x > 0;
const scopeKeys = ["accountId", "learnerId", "branchId", "enrollmentId", "classId", "courseId", "curriculum", "accountEpoch", "membershipEpoch", "entitlementVersion", "grantEventId", "scopeSeq", "headDigest", "purpose", "modelKey"] as const;
function validScope(scope: DurationScope) {
  return [scope.accountId, scope.learnerId, scope.branchId, scope.enrollmentId, scope.classId, scope.courseId, scope.grantEventId].every(uuid) &&
    epoch(scope.accountEpoch) && epoch(scope.membershipEpoch) && positive(scope.entitlementVersion) && positive(scope.curriculum) && positive(scope.scopeSeq) &&
    /^[a-f0-9]{64}$/.test(scope.headDigest) && scope.purpose === "ML_PERSONALIZED_INFERENCE" && scope.modelKey === "duration-estimator";
}
function current(witness: DurationWitness | undefined, scope: DurationScope, now: number) {
  return witness && scopeKeys.every(k => witness[k] === scope[k]) && Number.isSafeInteger(witness.observedAt) && Number.isSafeInteger(witness.expiresAt) &&
    witness.observedAt <= now && witness.expiresAt > now && witness.expiresAt - witness.observedAt <= 10_000;
}

// Requires an existing transaction (FOR SHARE pins the exact published row until return).
// Only numeric features leave this adapter; no content, identities or progress are returned.
// Past-active feature is explicitly unavailable per artifact missing-value contract: estimated
// heartbeat, client playback position and server reported-window proxy all remain excluded.
export async function readM3aPublishedFeatures(client: Pick<PoolClient, "query">, request: DurationScope,
  lessonIds: readonly string[], verifyCurrent: VerifyDurationOwner | undefined): Promise<readonly DurationFeatures[] | undefined> {
  try {
    if (!verifyCurrent || !validScope(request) || !Array.isArray(lessonIds) || lessonIds.length < 1 || lessonIds.length > 30 ||
        !lessonIds.every(uuid) || new Set(lessonIds).size !== lessonIds.length) return;
    const scope = Object.freeze({ ...request });
    const ids = Object.freeze([...lessonIds]);
    if (!current(await verifyCurrent(scope), scope, Date.now())) return;
    const { rows } = await client.query<{ published_version: number; published_modules: unknown }>(
      "SELECT published_version,published_modules FROM course_curricula WHERE course_id=$1 AND published_version=$2 FOR SHARE", [scope.courseId, scope.curriculum]);
    if (rows.length !== 1 || rows[0].published_version !== scope.curriculum) return;
    const parsed = CurriculumInput.safeParse({ version: scope.curriculum, publish: true, modules: rows[0].published_modules });
    if (!parsed.success) return;
    const lessons = parsed.data.modules.filter(m => m.published).flatMap(m => m.lessons.filter(l => l.published));
    const output: DurationFeatures[] = [];
    for (const id of ids) {
      const lesson = lessons.find(l => l.id === id);
      if (!lesson?.durationFeatureMetadata || !lesson.skills || lesson.skills.length === 0 || new Set(lesson.skills).size !== lesson.skills.length) return;
      const published = lesson.materials.filter(m => m.published);
      const video = published.find(m => m.kind === "video");
      if (video && !video.durationSeconds) return; // Explicit missing video duration, not zero playback.
      const { textWords, difficulty } = lesson.durationFeatureMetadata;
      output.push(Object.freeze([video?.durationSeconds ?? 0, video ? 1 : 0, textWords,
        published.filter(m => m.kind === "link").length, difficulty, lesson.skills.length, 0, 0]));
    }
    if (output.filter(row => row[1] === 1).length / output.length < .7) return;
    if (!current(await verifyCurrent(scope), scope, Date.now())) return;
    return Object.freeze(output);
  } catch { return undefined; }
}
