import type { Pool } from "pg";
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

export async function loadLearnerQuizHistoryForM2(
  pool: Pool,
  accountId: string,
  courseId: string,
): Promise<{ skill: string; correct: boolean; at: string }[]> {
  const { rows } = await pool.query<{ payload: { questions?: { skill?: string; correct?: boolean }[] }; received_at: Date }>(`
    SELECT payload, received_at
    FROM study_events
    WHERE account_id = $1 AND course_id = $2 AND kind = 'quiz'
    ORDER BY received_at ASC, seq ASC
    LIMIT 64
  `, [accountId, courseId]);
  const events: { skill: string; correct: boolean; at: string }[] = [];
  for (const row of rows) {
    const baseMs = row.received_at instanceof Date ? row.received_at.getTime() : Date.parse(String(row.received_at));
    if (!Number.isFinite(baseMs)) continue;
    const questions = Array.isArray(row.payload?.questions) ? row.payload.questions : [];
    questions.forEach((q, idx) => {
      if (typeof q?.skill === "string" && q.skill.trim() && typeof q.correct === "boolean") {
        // Offset duplicate timestamps inside one quiz attempt by 1ms to keep strict ordering.
        events.push({
          skill: q.skill.trim(),
          correct: q.correct,
          at: new Date(baseMs + idx).toISOString(),
        });
      }
    });
  }
  return events.slice(-64);
}
