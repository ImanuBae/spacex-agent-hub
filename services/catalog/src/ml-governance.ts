import type { Pool } from "pg";
import type { MlConsentPurpose, MlModelKey, StudyGrant } from "@spacex/contracts";
import {
  authorizeDataCollection,
  authorizeModelTraining,
  authorizeTrainingExport,
  createHttpMlConsentVerifier,
  deniedDecision,
  parseModelMode,
  runAuthorizedModel,
  type JsonArtifact,
  type MlConsentDecision,
  type MlConsentVerifier,
  type MlGovernanceObservation,
  type MlInferenceScope,
  type ModelManifest,
  type ModelMode,
} from "@spacex/ml-runtime";

export const CATALOG_MODEL_ENV_KEYS = Object.freeze({
  "knowledge-tracing": "ML_MODE_KNOWLEDGE_TRACING",
  "duration-estimator": "ML_MODE_DURATION_ESTIMATOR",
  "pace-reminder-bandit": "ML_MODE_PACE_REMINDER_BANDIT",
  "course-ranker": "ML_MODE_COURSE_RANKER",
} as const);

export type CatalogModelKey = keyof typeof CATALOG_MODEL_ENV_KEYS;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID_REGEX.test(value);

export function readCatalogModelMode(
  modelKey: CatalogModelKey,
  env: Readonly<Record<string, string | undefined>> = process.env,
): ModelMode {
  return parseModelMode(env[CATALOG_MODEL_ENV_KEYS[modelKey]]);
}

export function getCatalogMlGovernanceStatus(
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  return {
    "knowledge-tracing": { mode: process.env.NODE_ENV === "test" ? readCatalogModelMode("knowledge-tracing", env) : "off", liveConsentAuthority: false },
    "duration-estimator": { mode: process.env.NODE_ENV === "test" ? readCatalogModelMode("duration-estimator", env) : "off", liveConsentAuthority: false },
    "pace-reminder-bandit": { mode: process.env.NODE_ENV === "test" ? readCatalogModelMode("pace-reminder-bandit", env) : "off", liveConsentAuthority: false },
    "course-ranker": { mode: process.env.NODE_ENV === "test" ? readCatalogModelMode("course-ranker", env) : "off", liveConsentAuthority: false },
  } as const;
}

export type CatalogLearnerScopeResolution =
  | { ok: true; scope: MlInferenceScope }
  | { ok: false; reason: "SUBJECT_ERASED" | "IDENTITY_UNVERIFIED" | "COHORT_UNVERIFIED" | "SCOPE_MISMATCH" };

// Resolves a Catalog accountId + StudyGrant to an exact verified learner/cohort ML scope.
// Blocks erased accounts immediately and rejects missing or ambiguous study_account_links.
export async function resolveCatalogLearnerScope(
  pool: Pick<Pool, "query">,
  params: {
    accountId: string;
    grant: StudyGrant;
    modelKey: CatalogModelKey;
    nowMs?: number;
  },
): Promise<CatalogLearnerScopeResolution> {
  // Cached account links and caller StudyGrant do not prove current owner scope.
  if (process.env.NODE_ENV !== "test") return { ok: false, reason: "IDENTITY_UNVERIFIED" };
  const { accountId, grant, modelKey, nowMs = Date.now() } = params;
  if (!isUuid(accountId) || !(modelKey in CATALOG_MODEL_ENV_KEYS)) {
    return { ok: false, reason: "SCOPE_MISMATCH" };
  }
  if (!isUuid(grant.enrollmentId) || !isUuid(grant.classId) || !isUuid(grant.branchId)) {
    return { ok: false, reason: "COHORT_UNVERIFIED" };
  }
  if (grant.expiresAt && Date.parse(grant.expiresAt) <= nowMs) {
    return { ok: false, reason: "COHORT_UNVERIFIED" };
  }

  const erased = await pool.query(
    "SELECT 1 FROM study_erased_accounts WHERE account_id=$1",
    [accountId],
  );
  if ((erased.rowCount ?? erased.rows.length) > 0) {
    return { ok: false, reason: "SUBJECT_ERASED" };
  }

  const links = await pool.query<{ learner_id: string }>(
    "SELECT DISTINCT learner_id FROM study_account_links WHERE account_id=$1 AND branch_id=$2",
    [accountId, grant.branchId],
  );
  if (links.rows.length !== 1 || !isUuid(links.rows[0].learner_id)) {
    return { ok: false, reason: "IDENTITY_UNVERIFIED" };
  }

  return {
    ok: true,
    scope: Object.freeze({
      personId: links.rows[0].learner_id,
      branchId: grant.branchId,
      enrollmentId: grant.enrollmentId,
      classId: grant.classId,
      modelKey,
    }),
  };
}

export function createCatalogMlConsentVerifier(options?: {
  crmUrl?: string;
  secret?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): MlConsentVerifier {
  return createHttpMlConsentVerifier({
    crmUrl: options?.crmUrl ?? process.env.CRM_URL ?? "",
    secret: options?.secret ?? process.env.ML_CONSENT_SECRET ?? "",
    fetchImpl: options?.fetchImpl,
    timeoutMs: options?.timeoutMs,
  });
}

export type CatalogAuthorizedModelRun<Input, Weights, Output> = {
  pool: Pick<Pool, "query">;
  accountId: string;
  grant: StudyGrant;
  modelKey: CatalogModelKey;
  mode?: ModelMode;
  dataset: "synthetic" | "live";
  liveEnabled?: boolean;
  artifact?: JsonArtifact<Weights>;
  expectedFeatureSchemaVersion?: string;
  isArtifactAllowed?: (manifest: ModelManifest) => boolean | Promise<boolean>;
  verifier?: MlConsentVerifier;
  input: Input;
  fallback: () => Output | Promise<Output>;
  predict: (input: Input, weights: Weights, signal: AbortSignal) => Output | Promise<Output>;
  accept?: (output: Output, manifest: ModelManifest) => boolean;
  timeoutMs?: number;
  compare?: (baseline: Output, prediction: Output) => boolean;
  observe?: (event: MlGovernanceObservation) => void;
};

// Standalone M5 governance gate for M2/M3a/M3b/M4 in Catalog.
// Does NOT modify study-guidance.ts, offer-ranker.ts, or offer-search.ts.
export async function runCatalogAuthorizedModel<Input, Weights, Output>(
  options: CatalogAuthorizedModelRun<Input, Weights, Output>,
): Promise<Output> {
  const mode = options.mode !== undefined ? parseModelMode(options.mode) : readCatalogModelMode(options.modelKey);
  if (mode === "off" || process.env.NODE_ENV !== "test") return options.fallback();

  let resolution: CatalogLearnerScopeResolution;
  try {
    resolution = await resolveCatalogLearnerScope(options.pool, {
      accountId: options.accountId,
      grant: options.grant,
      modelKey: options.modelKey,
    });
  } catch {
    resolution = { ok: false, reason: "IDENTITY_UNVERIFIED" };
  }

  if (!resolution.ok) {
    try {
      options.observe?.(
        Object.freeze({
          modelName: options.modelKey,
          dataset: options.dataset,
          mode,
          outcome: "denied",
          reason: resolution.reason,
          elapsedMs: 0,
          comparison: "not-compared",
        }),
      );
    } catch {
      // Telemetry cannot affect fallback.
    }
    return options.fallback();
  }

  return runAuthorizedModel({
    mode,
    dataset: options.dataset,
    liveEnabled: options.liveEnabled,
    scope: resolution.scope,
    artifact: options.artifact,
    expectedFeatureSchemaVersion: options.expectedFeatureSchemaVersion,
    isArtifactAllowed: options.isArtifactAllowed,
    verifier: options.verifier,
    input: options.input,
    fallback: options.fallback,
    predict: options.predict,
    accept: options.accept,
    timeoutMs: options.timeoutMs,
    compare: options.compare,
    observe: options.observe,
  });
}

async function authorizeCatalogPurpose(
  pool: Pick<Pool, "query">,
  accountId: string,
  grant: StudyGrant,
  modelKey: CatalogModelKey,
  purpose: MlConsentPurpose,
  verifier: MlConsentVerifier | undefined,
  signal?: AbortSignal,
): Promise<MlConsentDecision> {
  let resolution: CatalogLearnerScopeResolution;
  try {
    resolution = await resolveCatalogLearnerScope(pool, { accountId, grant, modelKey });
  } catch {
    resolution = { ok: false, reason: "IDENTITY_UNVERIFIED" };
  }
  if (!resolution.ok) {
    return deniedDecision(
      {
        personId: "00000000-0000-0000-0000-000000000000",
        branchId: grant.branchId ?? "00000000-0000-0000-0000-000000000000",
        enrollmentId: grant.enrollmentId ?? "00000000-0000-0000-0000-000000000000",
        classId: grant.classId ?? "00000000-0000-0000-0000-000000000000",
        modelKey: modelKey as MlModelKey,
        purpose,
      },
      resolution.reason,
    );
  }
  if (purpose === "ML_DATA_COLLECTION") {
    return authorizeDataCollection(resolution.scope, verifier, signal);
  }
  return authorizeModelTraining(resolution.scope, verifier, signal);
}

export function authorizeCatalogDataCollection(
  pool: Pick<Pool, "query">,
  accountId: string,
  grant: StudyGrant,
  modelKey: CatalogModelKey,
  verifier: MlConsentVerifier | undefined,
  signal?: AbortSignal,
) {
  return authorizeCatalogPurpose(pool, accountId, grant, modelKey, "ML_DATA_COLLECTION", verifier, signal);
}

export function authorizeCatalogTraining(
  pool: Pick<Pool, "query">,
  accountId: string,
  grant: StudyGrant,
  modelKey: CatalogModelKey,
  verifier: MlConsentVerifier | undefined,
  signal?: AbortSignal,
) {
  return authorizeCatalogPurpose(pool, accountId, grant, modelKey, "ML_MODEL_TRAINING", verifier, signal);
}

export async function authorizeCatalogTrainingExport(
  pool: Pick<Pool, "query">,
  accountId: string,
  grant: StudyGrant,
  modelKey: CatalogModelKey,
  verifier: MlConsentVerifier | undefined,
  signal?: AbortSignal,
) {
  const resolution = await resolveCatalogLearnerScope(pool, { accountId, grant, modelKey });
  if (!resolution.ok) {
    const denied = deniedDecision(
      {
        personId: "00000000-0000-0000-0000-000000000000",
        branchId: grant.branchId ?? "00000000-0000-0000-0000-000000000000",
        enrollmentId: grant.enrollmentId ?? "00000000-0000-0000-0000-000000000000",
        classId: grant.classId ?? "00000000-0000-0000-0000-000000000000",
        modelKey,
        purpose: "ML_MODEL_TRAINING",
      },
      resolution.reason,
    );
    return { allowed: false, reason: resolution.reason, collection: denied, training: denied };
  }
  return authorizeTrainingExport(resolution.scope, verifier, signal);
}
