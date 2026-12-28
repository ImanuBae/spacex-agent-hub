import type { Pool } from "pg";
import { z } from "zod";
import {
  compileKnowledgeTracingRaschV2,
  compileSyntheticDurationSecondsArtifact,
  compileSyntheticPaceScorer,
  compileSyntheticScalarTreeArtifact,
  createModelRuntimeTracker,
  loadVerifiedProductionArtifact,
  type ModelLiveStatusSnapshot,
  type ModelRuntimeTracker,
} from "@spacex/ml-runtime";
import type { OfferRanker } from "./offer-ranker.js";

export type LiveCatalogModels = {
  m2Tracker: ModelRuntimeTracker;
  m3aTracker: ModelRuntimeTracker;
  m3bTracker: ModelRuntimeTracker;
  m4Tracker: ModelRuntimeTracker;
  m2Score?: ReturnType<typeof compileKnowledgeTracingRaschV2>;
  // Deliberately not installed by loadLiveCatalogModels. A real owner-issued
  // render/grade proof and independently reviewed model question map are required.
  m2HistoryAuthority?: M2HistoryAuthority;
  m3aScore?: ReturnType<typeof compileSyntheticDurationSecondsArtifact>;
  m3bScore?: ReturnType<typeof compileSyntheticPaceScorer>;
  m4Ranker?: OfferRanker;
  crmUrl?: string;
  mlConsentSecret?: string;
  statusSnapshots: () => readonly ModelLiveStatusSnapshot[];
};

export async function loadLiveCatalogModels(env: NodeJS.ProcessEnv = process.env): Promise<LiveCatalogModels> {
  const m2Tracker = createModelRuntimeTracker("knowledge-tracing", env.ML_MODE_KNOWLEDGE_TRACING ?? "off");
  const m3aTracker = createModelRuntimeTracker("duration-estimator", env.ML_MODE_DURATION_ESTIMATOR ?? "off");
  const m3bTracker = createModelRuntimeTracker("pace-reminder-bandit", env.ML_MODE_PACE_REMINDER_BANDIT ?? "off");
  const m4Tracker = createModelRuntimeTracker("course-ranker", env.ML_MODE_OFFER_RANKER ?? env.ML_MODE_COURSE_RANKER ?? "off");

  let m2Score: LiveCatalogModels["m2Score"];
  if (m2Tracker.snapshot().configuredMode === "on") {
    const dir = env.ML_ARTIFACT_DIR_M2;
    if (!dir) m2Tracker.setArtifactFailed("ARTIFACT_DIR_MISSING");
    else try {
      const loaded = await loadVerifiedProductionArtifact(
        dir,
        { modelName: "knowledge-tracing", featureSchemaVersion: "m2-rasch-dev-exploration-v2" },
        weights => compileKnowledgeTracingRaschV2(weights),
      );
      m2Score = loaded.artifact.weights;
      m2Tracker.setArtifactLoaded(loaded);
    } catch (err) {
      m2Tracker.setArtifactFailed(err instanceof Error ? err.message : "M2_LOAD_FAILED");
    }
  }

  let m3aScore: LiveCatalogModels["m3aScore"];
  if (m3aTracker.snapshot().configuredMode === "on") {
    const dir = env.ML_ARTIFACT_DIR_M3A;
    if (!dir) m3aTracker.setArtifactFailed("ARTIFACT_DIR_MISSING");
    else try {
      const loaded = await loadVerifiedProductionArtifact(
        dir,
        { modelName: "duration-estimator", featureSchemaVersion: "m3a-offline-duration-v1" },
        weights => compileSyntheticDurationSecondsArtifact(weights),
      );
      m3aScore = loaded.artifact.weights;
      m3aTracker.setArtifactLoaded(loaded);
    } catch (err) {
      m3aTracker.setArtifactFailed(err instanceof Error ? err.message : "M3A_LOAD_FAILED");
    }
  }

  let m3bScore: LiveCatalogModels["m3bScore"];
  if (m3bTracker.snapshot().configuredMode === "on") {
    const dir = env.ML_ARTIFACT_DIR_M3B;
    if (!dir) m3bTracker.setArtifactFailed("ARTIFACT_DIR_MISSING");
    else try {
      const loaded = await loadVerifiedProductionArtifact(
        dir,
        { modelName: "pace-reminder-bandit", featureSchemaVersion: "m3b-offline-logistic-v1" },
        weights => compileSyntheticPaceScorer(weights),
      );
      m3bScore = loaded.artifact.weights;
      m3bTracker.setArtifactLoaded(loaded);
    } catch (err) {
      m3bTracker.setArtifactFailed(err instanceof Error ? err.message : "M3B_LOAD_FAILED");
    }
  }

  let m4Ranker: OfferRanker | undefined;
  if (m4Tracker.snapshot().configuredMode === "on") {
    const dir = env.ML_ARTIFACT_DIR_M4;
    if (!dir) m4Tracker.setArtifactFailed("ARTIFACT_DIR_MISSING");
    else try {
      const loaded = await loadVerifiedProductionArtifact(
        dir,
        { modelName: "course-ranker", featureSchemaVersion: "dev-catalog-lexical-v1" },
        weights => compileSyntheticScalarTreeArtifact(weights, "lambdarank"),
      );
      m4Tracker.setArtifactLoaded(loaded);
      m4Ranker = {
        dataset: loaded.dataset,
        mode: "on",
        allowProduction: true,
        tracker: m4Tracker,
        score: loaded.artifact.weights,
      };
    } catch (err) {
      m4Tracker.setArtifactFailed(err instanceof Error ? err.message : "M4_LOAD_FAILED");
    }
  }

  return {
    m2Tracker,
    m3aTracker,
    m3bTracker,
    m4Tracker,
    m2Score,
    m3aScore,
    m3bScore,
    m4Ranker,
    crmUrl: env.CRM_URL,
    mlConsentSecret: env.ML_CONSENT_SECRET,
    statusSnapshots: () => [
      m2Tracker.snapshot(),
      m3aTracker.snapshot(),
      m3bTracker.snapshot(),
      m4Tracker.snapshot(),
    ],
  };
}

export async function checkCrmMlConsent(
  models: LiveCatalogModels | undefined,
  scope: { personId: string; branchId: string; enrollmentId: string; classId: string },
  modelKey: "knowledge-tracing" | "duration-estimator" | "pace-reminder-bandit",
): Promise<{ allowed: boolean; reason: string }> {
  if (!models?.crmUrl || !models.mlConsentSecret) {
    return { allowed: false, reason: "CONSENT_SERVICE_UNAVAILABLE" };
  }
  try {
    const response = await fetch(`${models.crmUrl}/internal/crm/ml-consents/check`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-ml-consent-secret": models.mlConsentSecret,
      },
      body: JSON.stringify({
        ...scope,
        modelKey,
        purpose: "ML_PERSONALIZED_INFERENCE",
      }),
      redirect: "error",
      signal: AbortSignal.timeout(1_200),
    });
    if (!response.ok) return { allowed: false, reason: "CONSENT_SERVICE_UNAVAILABLE" };
    const payload = (await response.json()) as { data?: { allowed?: boolean; reason?: string } };
    return payload.data?.allowed === true
      ? { allowed: true, reason: "ALLOWED" }
      : { allowed: false, reason: payload.data?.reason ?? "NO_CONSENT" };
  } catch {
    return { allowed: false, reason: "CONSENT_SERVICE_UNAVAILABLE" };
  }
}

// No legacy quiz row can supply a run scope. The authority is server-only;
// absent a verified issuer and artifact-specific mapping, return no evidence.
const M2Run = z.strictObject({
  accountId: z.uuid(), courseId: z.uuid(), personId: z.uuid(),
  enrollmentId: z.uuid(), classId: z.uuid(), branchId: z.uuid(),
  edition: z.int().positive(), curriculum: z.int().nonnegative(),
});
export type M2RunScope = z.infer<typeof M2Run>;
export type M2ScopeRequest = Omit<M2RunScope, "edition">;
const M2Quiz = z.object({
  quizId: z.literal("python-practice"), version: z.int().positive(),
  renderRevision: z.string().regex(/^[a-f0-9]{64}$/),
  attempt: z.uuid(),
  questions: z.array(z.strictObject({ id: z.string().min(1).max(60),
    skill: z.string().min(1).max(80), correct: z.boolean() })).min(1).max(100),
  m2Evidence: z.strictObject({ scope: M2Run, receipt: z.string().min(1).max(2048) }),
});
export type M2QuizProof = z.infer<typeof M2Quiz>;
export type M2HistoryAuthority = {
  resolve(request: M2ScopeRequest): Promise<M2RunScope | undefined>;
  // Must verify immutable server-issued proof including the whole grade and the
  // scope, and resolve every exact quiz/version/question/skill to artifact item.
  verify(grade: M2QuizProof): Promise<readonly number[] | undefined>;
  targetIndex(skill: string): number | undefined;
};

const knownM2Skills = new Set(["python.list.index", "python.condition", "python.csv"]);
export const isKnownM2Skill = (skill: string) => knownM2Skills.has(skill);
const exactScope = (a: M2RunScope, b: M2RunScope) =>
  a.accountId === b.accountId && a.courseId === b.courseId &&
  a.personId === b.personId && a.enrollmentId === b.enrollmentId &&
  a.classId === b.classId && a.branchId === b.branchId &&
  a.edition === b.edition && a.curriculum === b.curriculum;
const sameRequest = (grant: M2RunScope, request: M2ScopeRequest) =>
  exactScope(grant, { ...request, edition: grant.edition });
const instant = (value: Date | string) => value instanceof Date ? value.getTime() : Date.parse(value);
const MAX_OBSERVATIONS = 64;

export async function loadLearnerQuizHistoryForM2(
  pool: Pick<Pool, "query">,
  request: M2ScopeRequest,
  authority?: M2HistoryAuthority,
): Promise<{ skill: string; correct: boolean; at: string; questionIndex: number }[]> {
  if (!authority) return [];
  const resolved = M2Run.safeParse(await authority.resolve(request));
  if (!resolved.success || !sameRequest(resolved.data, request)) return [];
  const scope = resolved.data;
  const { rows } = await pool.query<{ payload: unknown; received_at: Date }>(`
    SELECT payload, received_at
    FROM study_events
    WHERE account_id = $1 AND course_id = $2 AND kind = 'quiz'
      AND payload->'m2Evidence'->'scope' = $3::jsonb
      AND NOT EXISTS (SELECT 1 FROM study_erased_accounts WHERE account_id = $1)
    ORDER BY received_at DESC, seq DESC
    LIMIT 65
  `, [scope.accountId, scope.courseId, JSON.stringify(scope)]);
  if (rows.length > MAX_OBSERVATIONS) {
    // The sentinel proves the oldest retained timestamp is complete. Drop any
    // timestamp tied to the omitted row (including DB microseconds rounded by pg).
    const cutoff = instant(rows[MAX_OBSERVATIONS].received_at);
    rows.splice(MAX_OBSERVATIONS);
    while (rows.length && instant(rows.at(-1)!.received_at) === cutoff) rows.pop();
  }
  const groups = new Map<number, { skill: string; correct: boolean; at: string; questionIndex: number }[]>();
  for (const row of rows) {
    const time = instant(row.received_at);
    if (!Number.isFinite(time) || time >= Date.now()) continue;
    const parsed = M2Quiz.safeParse(row.payload);
    if (!parsed.success || !exactScope(parsed.data.m2Evidence.scope, scope)) continue;
    const grade = parsed.data;
    if (new Set(grade.questions.map(q => q.id)).size !== grade.questions.length ||
        grade.questions.some(q => !isKnownM2Skill(q.skill))) continue;
    const indices = await authority.verify(grade);
    if (!indices || indices.length !== grade.questions.length ||
        Array.from(indices).some(index => !Number.isInteger(index) || index < 0 || index > 3)) continue;
    const group = groups.get(time) ?? [];
    group.push(...grade.questions.map((q, i) => ({ skill: q.skill, correct: q.correct,
      at: new Date(time).toISOString(), questionIndex: indices[i] })));
    groups.set(time, group);
  }
  const events: { skill: string; correct: boolean; at: string; questionIndex: number }[] = [];
  // Whole timestamp/submission batches, newest first until the observation
  // budget is exhausted. Never split a batch or invent +1 ms ordering.
  for (const [, group] of groups) {
    if (events.length + group.length > MAX_OBSERVATIONS) break;
    events.unshift(...group);
  }
  return events;
}
