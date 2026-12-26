import type { Pool } from "pg";
import {
  compileKnowledgeTracingRaschV2,
  compileSkillPfa,
  compileSyntheticDurationSecondsArtifact,
  compileSyntheticPaceScorer,
  compileSyntheticScalarTreeArtifact,
  createModelRuntimeTracker,
  loadVerifiedProductionArtifact,
  type ModelLiveStatusSnapshot,
  type ModelManifest,
  type ModelRuntimeTracker,
} from "@spacex/ml-runtime";
import type { OfferRanker } from "./offer-ranker.js";

const pilotWeights = {
  m2: "8953d9cb0814fdbc5df6d0cc1d52ee54cc8d2a7b8c117a729224277c1750b668",
  m3a: "cdb9d0fab97a06865631912e166801902be0cf80d8a2ed89d9be9b3dc3198d34",
  m3b: "636ef8627d258f3f3612e31f98dbd54fa88edb64e6dee2520f430fd63d6ca0fb",
  m4: "df8b5427761153df1930f553185e7c68705aa3944efbd8f5c34cfdebd53b7dca",
};

function checkPilot(key: keyof typeof pilotWeights, manifest: ModelManifest, tracker: ModelRuntimeTracker) {
  if (tracker.snapshot().configuredMode === "shadow") return;
  if (manifest.dataset !== "synthetic" || manifest.version !== key + "-pilot-20261227-v1" ||
      manifest.sha256 !== pilotWeights[key]) throw new Error("Unapproved " + key + " release");
}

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
  if (m2Tracker.snapshot().configuredMode !== "off") {
    const dir = env.ML_ARTIFACT_DIR_M2;
    if (!dir) m2Tracker.setArtifactFailed("ARTIFACT_DIR_MISSING");
    else try {
      const loaded = await loadVerifiedProductionArtifact(
        dir,
        { modelName: "knowledge-tracing" },
        (weights, manifest) => {
          if (manifest.featureSchemaVersion === "m2-rasch-dev-exploration-v2") return compileKnowledgeTracingRaschV2(weights);
          if (manifest.featureSchemaVersion === "m2-skill-pfa-v1" && manifest.dataset === "synthetic") {
            checkPilot("m2", manifest, m2Tracker);
            return compileSkillPfa(weights);
          }
          throw new Error("Incompatible M2 schema or mode");
        },
      );
      m2Score = loaded.artifact.weights;
      m2Tracker.setArtifactLoaded(loaded);
    } catch (err) {
      m2Tracker.setArtifactFailed(err instanceof Error ? err.message : "M2_LOAD_FAILED");
    }
  }

  let m3aScore: LiveCatalogModels["m3aScore"];
  if (m3aTracker.snapshot().configuredMode !== "off") {
    const dir = env.ML_ARTIFACT_DIR_M3A;
    if (!dir) m3aTracker.setArtifactFailed("ARTIFACT_DIR_MISSING");
    else try {
      const loaded = await loadVerifiedProductionArtifact(
        dir,
        { modelName: "duration-estimator", featureSchemaVersion: "m3a-offline-duration-v1" },
        weights => compileSyntheticDurationSecondsArtifact(weights),
      );
      if (/-shadow-|-pilot-/.test(loaded.version)) checkPilot("m3a", loaded.artifact.manifest, m3aTracker);
      m3aScore = loaded.artifact.weights;
      m3aTracker.setArtifactLoaded(loaded);
    } catch (err) {
      m3aTracker.setArtifactFailed(err instanceof Error ? err.message : "M3A_LOAD_FAILED");
    }
  }

  let m3bScore: LiveCatalogModels["m3bScore"];
  if (m3bTracker.snapshot().configuredMode !== "off") {
    const dir = env.ML_ARTIFACT_DIR_M3B;
    if (!dir) m3bTracker.setArtifactFailed("ARTIFACT_DIR_MISSING");
    else try {
      const loaded = await loadVerifiedProductionArtifact(
        dir,
        { modelName: "pace-reminder-bandit", featureSchemaVersion: "m3b-offline-logistic-v1" },
        weights => compileSyntheticPaceScorer(weights),
      );
      if (/-shadow-|-pilot-/.test(loaded.version)) checkPilot("m3b", loaded.artifact.manifest, m3bTracker);
      m3bScore = loaded.artifact.weights;
      m3bTracker.setArtifactLoaded(loaded);
    } catch (err) {
      m3bTracker.setArtifactFailed(err instanceof Error ? err.message : "M3B_LOAD_FAILED");
    }
  }

  let m4Ranker: OfferRanker | undefined;
  if (m4Tracker.snapshot().configuredMode !== "off") {
    const dir = env.ML_ARTIFACT_DIR_M4;
    if (!dir) m4Tracker.setArtifactFailed("ARTIFACT_DIR_MISSING");
    else try {
      const loaded = await loadVerifiedProductionArtifact(
        dir,
        { modelName: "course-ranker" },
        (weights, manifest) => {
          const overlap = manifest.featureSchemaVersion === "catalog-overlap-v2";
          if (!overlap && manifest.featureSchemaVersion !== "dev-catalog-lexical-v1") throw new Error("Invalid M4 schema");
          if (overlap) checkPilot("m4", manifest, m4Tracker);
          return compileSyntheticScalarTreeArtifact(weights, "lambdarank", overlap);
        },
      );
      m4Tracker.setArtifactLoaded(loaded);
      m4Ranker = {
        dataset: loaded.dataset,
        mode: m4Tracker.snapshot().configuredMode,
        allowProduction: true,
        catalogOverlap: loaded.schemaVersion === "catalog-overlap-v2",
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

// Only count completed, non-imported plan items. Return no preference for ties or a single day.
export async function completionHour(pool: Pool, accountId: string, courseId: string, planVersion: number,
  today: string, completedIds: string[]): Promise<number | null> {
  if (completedIds.length < 2) return null;
  const { rows } = await pool.query<{ hour: number; days: number }>(`
    WITH completions AS (
      SELECT DISTINCT ON (payload->>'itemId') day,
        extract(hour FROM received_at AT TIME ZONE 'Asia/Ho_Chi_Minh') AS h
      FROM study_events
      WHERE account_id=$1 AND course_id=$2 AND plan_version=$3 AND kind='complete' AND source='student'
        AND day >= $4::date - 7 AND day < $4::date
        AND payload->>'itemId'=ANY($5::text[]) AND payload->'change'->'completed'='true'::jsonb
      ORDER BY payload->>'itemId', seq DESC
    )
    SELECT CASE WHEN h<11 THEN 8 WHEN h<17 THEN 14 ELSE 20 END AS hour, count(DISTINCT day)::int AS days
    FROM completions GROUP BY 1 ORDER BY days DESC LIMIT 2
  `, [accountId, courseId, planVersion, today, completedIds]);
  return rows[0]?.days >= 2 && rows[0].days !== rows[1]?.days ? rows[0].hour : null;
}

export async function loadLearnerQuizHistoryForM2(
  pool: Pool,
  accountId: string,
  courseId: string,
  scope: { enrollmentId: string; classId: string; branchId: string; curriculum: number },
): Promise<{ skill: string; correct: boolean; at: string }[]> {
  // Old quiz receipts do not attest an enrollment/edition. Never score them as a new run.
  if (!scope.enrollmentId || !scope.classId || !scope.branchId || !Number.isSafeInteger(scope.curriculum) || scope.curriculum < 1) return [];
  const { rows } = await pool.query<{ payload: { enrollmentId?: string; classId?: string; branchId?: string; curriculum?: number; version?: number; renderRevision?: string; questions?: { skill?: string; correct?: boolean }[] }; received_at: Date }>(`
    SELECT payload, received_at
    FROM study_events
    WHERE account_id = $1 AND course_id = $2 AND kind = 'quiz'
      AND payload->>'enrollmentId' = $3 AND payload->>'classId' = $4
      AND payload->>'branchId' = $5 AND payload->>'curriculum' = $6::text
      AND payload->>'renderRevision' ~ '^[0-9a-f]{64}$'
    ORDER BY received_at DESC, seq DESC
    LIMIT 64
  `, [accountId, courseId, scope.enrollmentId, scope.classId, scope.branchId, scope.curriculum]);
  const events: { skill: string; correct: boolean; at: string }[] = [];
  const scoped = rows.filter(({payload}) => payload?.enrollmentId === scope.enrollmentId &&
    payload.classId === scope.classId && payload.branchId === scope.branchId && payload.curriculum === scope.curriculum &&
    Number.isSafeInteger(payload.version) && (payload.version ?? 0) > 0 && /^[0-9a-f]{64}$/.test(payload.renderRevision ?? ""));
  const latest = scoped[0]?.payload;
  for (const row of scoped.slice().reverse()) {
    if (row.payload?.version !== latest?.version || row.payload?.renderRevision !== latest?.renderRevision) continue;
    const baseMs = row.received_at instanceof Date ? row.received_at.getTime() : Date.parse(String(row.received_at));
    if (!Number.isFinite(baseMs)) continue;
    const questions = Array.isArray(row.payload?.questions) ? row.payload.questions : [];
    questions.forEach(q => {
      if (typeof q?.skill === "string" && q.skill.trim() && typeof q.correct === "boolean") {
        events.push({
          skill: q.skill.trim(),
          correct: q.correct,
          at: new Date(baseMs).toISOString(),
        });
      }
    });
  }
  return events.slice(-64);
}
