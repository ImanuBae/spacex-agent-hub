import {
  isVerifiedArtifact,
  MODEL_NAMES,
  type Dataset,
  type JsonArtifact,
  type ModelManifest,
  type ModelName,
} from "./manifest.js";
import { parseModelMode, type ModelMode } from "./runner.js";

export const ML_CONSENT_PURPOSES = [
  "ML_PERSONALIZED_INFERENCE",
  "ML_DATA_COLLECTION",
  "ML_MODEL_TRAINING",
] as const;
export type MlConsentPurpose = (typeof ML_CONSENT_PURPOSES)[number];

export type MlConsentDenyReason =
  | "NO_CONSENT"
  | "REVOKED"
  | "EXPIRED"
  | "NOT_YET_VALID"
  | "SCOPE_MISMATCH"
  | "SUBJECT_NOT_FOUND"
  | "SUBJECT_NOT_LEARNER"
  | "SUBJECT_ERASED"
  | "SUBJECT_MERGED"
  | "PRIVACY_LOCKED"
  | "REPLAY_STALE_GRANT"
  | "REPLAY_STALE_HEAD"
  | "IDENTITY_UNVERIFIED"
  | "COHORT_UNVERIFIED"
  | "MODEL_MODE_OFF"
  | "INVALID_ARTIFACT"
  | "ARTIFACT_QUARANTINED"
  | "CONSENT_SERVICE_UNAVAILABLE";

export type MlConsentScope = Readonly<{
  personId: string;
  branchId: string;
  enrollmentId: string;
  classId: string;
  modelKey: ModelName;
  purpose: MlConsentPurpose;
}>;

export type MlInferenceScope = Omit<MlConsentScope, "purpose">;

export type MlConsentCheckRequest = Readonly<
  MlConsentScope & {
    expectedGrantEventId?: string;
    expectedScopeSeq?: number;
    expectedHeadDigest?: string;
    expectedPersonVersion?: number;
  }
>;

export type MlConsentDecision = Readonly<{
  allowed: boolean;
  reason?: MlConsentDenyReason;
  scope: MlConsentScope;
  grantEventId: string | null;
  latestEventId: string | null;
  scopeSeq: number;
  headDigest: string | null;
  personVersion: number | null;
  statementVersion: string | null;
  validFrom: string | null;
  validUntil: string | null;
  checkedAt: string;
}>;

export type MlConsentVerifier = (
  request: MlConsentCheckRequest,
  signal?: AbortSignal,
) => Promise<MlConsentDecision>;

export type MlGovernanceObservation = Readonly<{
  modelName: ModelName;
  dataset: Dataset | "unknown";
  mode: "shadow" | "on";
  outcome: "accepted" | "rejected" | "timeout" | "error" | "denied";
  reason?: MlConsentDenyReason;
  artifactVersion?: string;
  artifactSha256?: string;
  featureSchemaVersion?: string;
  elapsedMs: number;
  comparison: "same" | "different" | "not-compared";
}>;

export type AuthorizedModelRun<Input, Weights, Output> = {
  mode: ModelMode;
  dataset: Dataset;
  liveEnabled?: boolean;
  scope: MlInferenceScope;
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

export type TrainingCohortGrantRef = Readonly<{
  personId: string;
  branchId: string;
  enrollmentId: string;
  classId: string;
  modelKey: ModelName;
  grantEventId: string;
  scopeSeq: number;
  headDigest: string;
}>;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_REGEX = /^[a-f0-9]{64}$/;
const MAX_TIMEOUT_MS = 80;
const DEFAULT_VERIFY_TIMEOUT_MS = 2_000;
const MIN_SECRET_BYTES = 32;

const DENY_REASONS = new Set<MlConsentDenyReason>([
  "NO_CONSENT",
  "REVOKED",
  "EXPIRED",
  "NOT_YET_VALID",
  "SCOPE_MISMATCH",
  "SUBJECT_NOT_FOUND",
  "SUBJECT_NOT_LEARNER",
  "SUBJECT_ERASED",
  "SUBJECT_MERGED",
  "PRIVACY_LOCKED",
  "REPLAY_STALE_GRANT",
  "REPLAY_STALE_HEAD",
  "IDENTITY_UNVERIFIED",
  "COHORT_UNVERIFIED",
  "MODEL_MODE_OFF",
  "INVALID_ARTIFACT",
  "ARTIFACT_QUARANTINED",
  "CONSENT_SERVICE_UNAVAILABLE",
]);

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

function isSha256(value: unknown): value is string {
  return typeof value === "string" && SHA256_REGEX.test(value);
}

function isValidIso(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function isValidScope(scope: unknown): scope is MlConsentScope {
  if (!scope || typeof scope !== "object") return false;
  const s = scope as Record<string, unknown>;
  return (
    isUuid(s.personId) &&
    isUuid(s.branchId) &&
    isUuid(s.enrollmentId) &&
    isUuid(s.classId) &&
    MODEL_NAMES.includes(s.modelKey as ModelName) &&
    ML_CONSENT_PURPOSES.includes(s.purpose as MlConsentPurpose)
  );
}

function isValidInferenceScope(scope: unknown): scope is MlInferenceScope {
  if (!scope || typeof scope !== "object") return false;
  const s = scope as Record<string, unknown>;
  return (
    isUuid(s.personId) &&
    isUuid(s.branchId) &&
    isUuid(s.enrollmentId) &&
    isUuid(s.classId) &&
    MODEL_NAMES.includes(s.modelKey as ModelName)
  );
}

export function deniedDecision(
  scope: MlConsentScope,
  reason: MlConsentDenyReason,
  nowMs = Date.now(),
): MlConsentDecision {
  return Object.freeze({
    allowed: false,
    reason,
    scope: Object.freeze({
      personId: scope.personId,
      branchId: scope.branchId,
      enrollmentId: scope.enrollmentId,
      classId: scope.classId,
      modelKey: scope.modelKey,
      purpose: scope.purpose,
    }),
    grantEventId: null,
    latestEventId: null,
    scopeSeq: 0,
    headDigest: null,
    personVersion: null,
    statementVersion: null,
    validFrom: null,
    validUntil: null,
    checkedAt: new Date(nowMs).toISOString(),
  });
}

function scopesMatch(a: MlConsentScope, b: MlConsentScope): boolean {
  return (
    a.personId === b.personId &&
    a.branchId === b.branchId &&
    a.enrollmentId === b.enrollmentId &&
    a.classId === b.classId &&
    a.modelKey === b.modelKey &&
    a.purpose === b.purpose
  );
}

// Validates that a decision returned by any verifier (HTTP or injected) strictly matches
// the requested scope, pins, grant shape, and validity window at nowMs.
export function validateVerifiedDecision(
  request: MlConsentCheckRequest,
  decision: unknown,
  nowMs = Date.now(),
): MlConsentDecision {
  const safeScope: MlConsentScope = {
    personId: request.personId,
    branchId: request.branchId,
    enrollmentId: request.enrollmentId,
    classId: request.classId,
    modelKey: request.modelKey,
    purpose: request.purpose,
  };
  if (!isValidScope(safeScope)) {
    return deniedDecision(safeScope, "SCOPE_MISMATCH", nowMs);
  }
  if (!decision || typeof decision !== "object") {
    return deniedDecision(safeScope, "CONSENT_SERVICE_UNAVAILABLE", nowMs);
  }
  const d = decision as Record<string, unknown>;
  if (!isValidScope(d.scope) || !scopesMatch(safeScope, d.scope)) {
    return deniedDecision(safeScope, "SCOPE_MISMATCH", nowMs);
  }
  if (typeof d.allowed !== "boolean") {
    return deniedDecision(safeScope, "CONSENT_SERVICE_UNAVAILABLE", nowMs);
  }
  if (!d.allowed) {
    const reason =
      typeof d.reason === "string" && DENY_REASONS.has(d.reason as MlConsentDenyReason)
        ? (d.reason as MlConsentDenyReason)
        : "NO_CONSENT";
    return Object.freeze({
      allowed: false,
      reason,
      scope: Object.freeze({ ...safeScope }),
      grantEventId: isUuid(d.grantEventId) ? d.grantEventId : null,
      latestEventId: isUuid(d.latestEventId) ? d.latestEventId : null,
      scopeSeq:
        typeof d.scopeSeq === "number" && Number.isSafeInteger(d.scopeSeq) && d.scopeSeq >= 0
          ? d.scopeSeq
          : 0,
      headDigest: isSha256(d.headDigest) ? d.headDigest : null,
      personVersion:
        typeof d.personVersion === "number" &&
        Number.isSafeInteger(d.personVersion) &&
        d.personVersion > 0
          ? d.personVersion
          : null,
      statementVersion: typeof d.statementVersion === "string" ? d.statementVersion : null,
      validFrom: isValidIso(d.validFrom) ? d.validFrom : null,
      validUntil: isValidIso(d.validUntil) ? d.validUntil : null,
      checkedAt: isValidIso(d.checkedAt) ? d.checkedAt : new Date(nowMs).toISOString(),
    });
  }

  // allowed === true must carry a complete, valid, non-expired grant proof.
  if (
    !isUuid(d.grantEventId) ||
    !isUuid(d.latestEventId) ||
    d.grantEventId !== d.latestEventId ||
    typeof d.scopeSeq !== "number" ||
    !Number.isSafeInteger(d.scopeSeq) ||
    d.scopeSeq <= 0 ||
    !isSha256(d.headDigest) ||
    typeof d.personVersion !== "number" ||
    !Number.isSafeInteger(d.personVersion) ||
    d.personVersion <= 0 ||
    typeof d.statementVersion !== "string" ||
    !d.statementVersion.trim() ||
    !isValidIso(d.validFrom) ||
    !isValidIso(d.validUntil) ||
    !isValidIso(d.checkedAt)
  ) {
    return deniedDecision(safeScope, "SCOPE_MISMATCH", nowMs);
  }

  if (request.expectedGrantEventId !== undefined && d.grantEventId !== request.expectedGrantEventId) {
    return deniedDecision(safeScope, "REPLAY_STALE_GRANT", nowMs);
  }
  if (request.expectedScopeSeq !== undefined && d.scopeSeq !== request.expectedScopeSeq) {
    return deniedDecision(safeScope, "REPLAY_STALE_HEAD", nowMs);
  }
  if (request.expectedHeadDigest !== undefined && d.headDigest !== request.expectedHeadDigest) {
    return deniedDecision(safeScope, "REPLAY_STALE_HEAD", nowMs);
  }
  if (
    request.expectedPersonVersion !== undefined &&
    d.personVersion !== request.expectedPersonVersion
  ) {
    return deniedDecision(safeScope, "REPLAY_STALE_HEAD", nowMs);
  }

  const fromMs = Date.parse(d.validFrom);
  const untilMs = Date.parse(d.validUntil);
  if (fromMs >= untilMs) return deniedDecision(safeScope, "EXPIRED", nowMs);
  if (nowMs < fromMs) return deniedDecision(safeScope, "NOT_YET_VALID", nowMs);
  if (nowMs >= untilMs) return deniedDecision(safeScope, "EXPIRED", nowMs);

  return Object.freeze({
    allowed: true,
    scope: Object.freeze({ ...safeScope }),
    grantEventId: d.grantEventId,
    latestEventId: d.latestEventId,
    scopeSeq: d.scopeSeq,
    headDigest: d.headDigest,
    personVersion: d.personVersion,
    statementVersion: d.statementVersion,
    validFrom: d.validFrom,
    validUntil: d.validUntil,
    checkedAt: d.checkedAt,
  });
}

export type HttpMlConsentVerifierOptions = {
  crmUrl: string;
  secret: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

export function createHttpMlConsentVerifier(options: HttpMlConsentVerifierOptions): MlConsentVerifier {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs =
    typeof options.timeoutMs === "number" &&
    Number.isFinite(options.timeoutMs) &&
    options.timeoutMs > 0
      ? Math.min(options.timeoutMs, 5_000)
      : DEFAULT_VERIFY_TIMEOUT_MS;

  let endpoint: string | null = null;
  try {
    const parsed = new URL(options.crmUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      endpoint = `${parsed.origin}/internal/crm/ml-consents/check`;
    }
  } catch {
    endpoint = null;
  }

  const secretValid =
    typeof options.secret === "string" &&
    Buffer.byteLength(options.secret, "utf8") >= MIN_SECRET_BYTES;

  return async (request, signal) => {
    const nowMs = Date.now();
    if (!endpoint || !secretValid) {
      return deniedDecision(request, "CONSENT_SERVICE_UNAVAILABLE", nowMs);
    }
    try {
      const timeoutSignal = AbortSignal.timeout(timeoutMs);
      const combined = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
      const body: Record<string, unknown> = {
        personId: request.personId,
        branchId: request.branchId,
        enrollmentId: request.enrollmentId,
        classId: request.classId,
        modelKey: request.modelKey,
        purpose: request.purpose,
      };
      if (request.expectedGrantEventId !== undefined) {
        body.expectedGrantEventId = request.expectedGrantEventId;
      }
      if (request.expectedScopeSeq !== undefined) {
        body.expectedScopeSeq = request.expectedScopeSeq;
      }
      if (request.expectedHeadDigest !== undefined) {
        body.expectedHeadDigest = request.expectedHeadDigest;
      }
      if (request.expectedPersonVersion !== undefined) {
        body.expectedPersonVersion = request.expectedPersonVersion;
      }
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-ml-consent-secret": options.secret,
        },
        body: JSON.stringify(body),
        redirect: "error",
        signal: combined,
      });
      if (!response.ok) {
        return deniedDecision(request, "CONSENT_SERVICE_UNAVAILABLE", Date.now());
      }
      const payload = (await response.json()) as { data?: unknown };
      return validateVerifiedDecision(request, payload?.data, Date.now());
    } catch {
      return deniedDecision(request, "CONSENT_SERVICE_UNAVAILABLE", Date.now());
    }
  };
}

async function checkConsent(
  request: MlConsentCheckRequest,
  verifier: MlConsentVerifier | undefined,
  signal?: AbortSignal,
): Promise<MlConsentDecision> {
  // No current owner-backed subject/cohort proof is available outside fixtures.
  if (process.env.NODE_ENV !== "test") return deniedDecision(request, "IDENTITY_UNVERIFIED");
  if (!verifier) return deniedDecision(request, "CONSENT_SERVICE_UNAVAILABLE");
  try {
    const raw = await verifier(request, signal);
    return validateVerifiedDecision(request, raw);
  } catch {
    return deniedDecision(request, "CONSENT_SERVICE_UNAVAILABLE");
  }
}

function emitObservation(
  observe: AuthorizedModelRun<unknown, unknown, unknown>["observe"],
  event: MlGovernanceObservation,
) {
  try {
    observe?.(Object.freeze(event));
  } catch {
    // Observation errors must never affect the request path.
  }
}

async function executeAuthorizedPrediction<I, W, O>(
  options: AuthorizedModelRun<I, W, O>,
  artifact: JsonArtifact<W>,
  mode: "shadow" | "on",
  pre: MlConsentDecision,
  inferenceRequest: MlConsentCheckRequest,
  baseline?: O,
): Promise<{ outcome: "accepted"; value: O } | { outcome: Exclude<MlGovernanceObservation["outcome"], "accepted">; reason?: MlConsentDenyReason }> {
  const start = performance.now();
  const baseEvent = {
    modelName: artifact.manifest.modelName,
    dataset: artifact.manifest.dataset,
    mode,
    artifactVersion: artifact.manifest.version,
    artifactSha256: artifact.manifest.sha256,
    featureSchemaVersion: artifact.manifest.featureSchemaVersion,
  } as const;

  if (mode === "shadow") {
    // Re-check immediately before deferred shadow prediction, pinning the pre-check grant/head.
    const recheck = await checkConsent(
      {
        ...inferenceRequest,
        expectedGrantEventId: pre.grantEventId!,
        expectedScopeSeq: pre.scopeSeq,
        expectedHeadDigest: pre.headDigest!,
      },
      options.verifier,
    );
    if (!recheck.allowed) {
      emitObservation(options.observe, {
        ...baseEvent,
        outcome: "denied",
        reason: recheck.reason ?? "NO_CONSENT",
        elapsedMs: Math.ceil(performance.now() - start),
        comparison: "not-compared",
      });
      return { outcome: "denied", reason: recheck.reason ?? "NO_CONSENT" };
    }
  }

  const timeoutMs =
    typeof options.timeoutMs === "number" &&
    Number.isFinite(options.timeoutMs) &&
    options.timeoutMs > 0
      ? Math.min(MAX_TIMEOUT_MS, options.timeoutMs)
      : MAX_TIMEOUT_MS;
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<{ outcome: "timeout" }>(resolve => {
    timer = setTimeout(() => {
      resolve({ outcome: "timeout" });
      abort.abort();
    }, timeoutMs);
  });
  const prediction = (async (): Promise<
    { outcome: "accepted"; value: O } | { outcome: "rejected" | "error" | "timeout" }
  > => {
    try {
      const value = await options.predict(options.input, artifact.weights, abort.signal);
      if (abort.signal.aborted || performance.now() - start >= timeoutMs) {
        return { outcome: "timeout" };
      }
      return options.accept?.(value, artifact.manifest) === true
        ? { outcome: "accepted", value }
        : { outcome: "rejected" };
    } catch {
      return { outcome: "error" };
    }
  })();
  const settled = await Promise.race([timeout, prediction]);
  if (timer) clearTimeout(timer);
  const duration = performance.now() - start;
  const result = duration >= timeoutMs ? { outcome: "timeout" as const } : settled;
  if (result.outcome === "timeout") abort.abort();

  if (mode === "on" && result.outcome === "accepted") {
    // Re-check consent pinned to exact pre-check grant/head before returning any prediction.
    // Closes the in-flight revocation / erasure / stale-head TOCTOU window.
    const post = await checkConsent(
      {
        ...inferenceRequest,
        expectedGrantEventId: pre.grantEventId!,
        expectedScopeSeq: pre.scopeSeq,
        expectedHeadDigest: pre.headDigest!,
      },
      options.verifier,
    );
    if (!post.allowed) {
      emitObservation(options.observe, {
        ...baseEvent,
        outcome: "denied",
        reason: post.reason ?? "REVOKED",
        elapsedMs: Math.min(MAX_TIMEOUT_MS + 1, Math.ceil(performance.now() - start)),
        comparison: "not-compared",
      });
      return { outcome: "denied", reason: post.reason ?? "REVOKED" };
    }
  }

  let comparison: MlGovernanceObservation["comparison"] = "not-compared";
  if (mode === "shadow" && result.outcome === "accepted" && options.compare) {
    try {
      const same = options.compare(baseline as O, result.value);
      if (typeof same === "boolean") comparison = same ? "same" : "different";
    } catch {
      // Comparison errors must never affect the request path.
    }
  }

  emitObservation(options.observe, {
    ...baseEvent,
    outcome: result.outcome,
    elapsedMs: Math.min(MAX_TIMEOUT_MS + 1, Math.ceil(duration)),
    comparison,
  });
  return result;
}

export async function runAuthorizedModel<Input, Weights, Output>(
  options: AuthorizedModelRun<Input, Weights, Output>,
): Promise<Output> {
  const mode = parseModelMode(options.mode);
  if (mode === "off" || process.env.NODE_ENV !== "test") return options.fallback();

  const start = performance.now();
  const safeModelName = MODEL_NAMES.includes(options.scope?.modelKey)
    ? options.scope.modelKey
    : ("nlu" as ModelName);
  const safeDataset: Dataset | "unknown" =
    options.dataset === "live" || options.dataset === "synthetic" ? options.dataset : "unknown";

  if (!isValidInferenceScope(options.scope)) {
    emitObservation(options.observe, {
      modelName: safeModelName,
      dataset: safeDataset,
      mode,
      outcome: "denied",
      reason: "SCOPE_MISMATCH",
      elapsedMs: Math.ceil(performance.now() - start),
      comparison: "not-compared",
    });
    return options.fallback();
  }

  if (options.dataset !== "synthetic" && options.dataset !== "live") {
    emitObservation(options.observe, {
      modelName: options.scope.modelKey,
      dataset: "unknown",
      mode,
      outcome: "denied",
      reason: "INVALID_ARTIFACT",
      elapsedMs: Math.ceil(performance.now() - start),
      comparison: "not-compared",
    });
    return options.fallback();
  }

  if (options.dataset === "live" && options.liveEnabled !== true) {
    emitObservation(options.observe, {
      modelName: options.scope.modelKey,
      dataset: "live",
      mode,
      outcome: "denied",
      reason: "MODEL_MODE_OFF",
      elapsedMs: Math.ceil(performance.now() - start),
      comparison: "not-compared",
    });
    return options.fallback();
  }

  const artifact = options.artifact;
  if (
    !isVerifiedArtifact(artifact) ||
    artifact.manifest.modelName !== options.scope.modelKey ||
    artifact.manifest.dataset !== options.dataset ||
    (options.expectedFeatureSchemaVersion !== undefined &&
      artifact.manifest.featureSchemaVersion !== options.expectedFeatureSchemaVersion)
  ) {
    emitObservation(options.observe, {
      modelName: options.scope.modelKey,
      dataset: options.dataset,
      mode,
      outcome: "denied",
      reason: "INVALID_ARTIFACT",
      elapsedMs: Math.ceil(performance.now() - start),
      comparison: "not-compared",
    });
    return options.fallback();
  }

  if (options.isArtifactAllowed) {
    let allowedArtifact: boolean;
    try {
      allowedArtifact = (await options.isArtifactAllowed(artifact.manifest)) === true;
    } catch {
      allowedArtifact = false;
    }
    if (!allowedArtifact) {
      emitObservation(options.observe, {
        modelName: artifact.manifest.modelName,
        dataset: artifact.manifest.dataset,
        mode,
        outcome: "denied",
        reason: "ARTIFACT_QUARANTINED",
        artifactVersion: artifact.manifest.version,
        artifactSha256: artifact.manifest.sha256,
        featureSchemaVersion: artifact.manifest.featureSchemaVersion,
        elapsedMs: Math.ceil(performance.now() - start),
        comparison: "not-compared",
      });
      return options.fallback();
    }
  }

  // Hard-coded purpose: neither ML_DATA_COLLECTION nor ML_MODEL_TRAINING may authorize inference.
  const inferenceRequest: MlConsentCheckRequest = Object.freeze({
    personId: options.scope.personId,
    branchId: options.scope.branchId,
    enrollmentId: options.scope.enrollmentId,
    classId: options.scope.classId,
    modelKey: options.scope.modelKey,
    purpose: "ML_PERSONALIZED_INFERENCE",
  });
  const pre = await checkConsent(inferenceRequest, options.verifier);
  if (!pre.allowed) {
    emitObservation(options.observe, {
      modelName: artifact.manifest.modelName,
      dataset: artifact.manifest.dataset,
      mode,
      outcome: "denied",
      reason: pre.reason ?? "NO_CONSENT",
      artifactVersion: artifact.manifest.version,
      artifactSha256: artifact.manifest.sha256,
      featureSchemaVersion: artifact.manifest.featureSchemaVersion,
      elapsedMs: Math.ceil(performance.now() - start),
      comparison: "not-compared",
    });
    return options.fallback();
  }

  if (mode === "shadow") {
    const baseline = await options.fallback();
    setImmediate(() => {
      void executeAuthorizedPrediction(
        options,
        artifact,
        mode,
        pre,
        inferenceRequest,
        baseline,
      ).catch(() => undefined);
    });
    return baseline;
  }

  if (!options.accept) {
    return options.fallback();
  }
  const result = await executeAuthorizedPrediction(options, artifact, mode, pre, inferenceRequest);
  return result.outcome === "accepted" ? result.value : options.fallback();
}

export async function authorizeDataCollection(
  scope: MlInferenceScope,
  verifier: MlConsentVerifier | undefined,
  signal?: AbortSignal,
): Promise<MlConsentDecision> {
  return checkConsent(
    Object.freeze({ ...scope, purpose: "ML_DATA_COLLECTION" }),
    verifier,
    signal,
  );
}

export async function authorizeModelTraining(
  scope: MlInferenceScope,
  verifier: MlConsentVerifier | undefined,
  signal?: AbortSignal,
): Promise<MlConsentDecision> {
  return checkConsent(
    Object.freeze({ ...scope, purpose: "ML_MODEL_TRAINING" }),
    verifier,
    signal,
  );
}

export async function authorizeTrainingExport(
  scope: MlInferenceScope,
  verifier: MlConsentVerifier | undefined,
  signal?: AbortSignal,
): Promise<{
  allowed: boolean;
  reason?: MlConsentDenyReason;
  collection: MlConsentDecision;
  training: MlConsentDecision;
}> {
  const [collection, training] = await Promise.all([
    authorizeDataCollection(scope, verifier, signal),
    authorizeModelTraining(scope, verifier, signal),
  ]);
  if (!collection.allowed) {
    return { allowed: false, reason: collection.reason ?? "NO_CONSENT", collection, training };
  }
  if (!training.allowed) {
    return { allowed: false, reason: training.reason ?? "NO_CONSENT", collection, training };
  }
  return { allowed: true, collection, training };
}

export async function verifyTrainingCohortLineage(
  grants: readonly TrainingCohortGrantRef[],
  verifier: MlConsentVerifier | undefined,
  signal?: AbortSignal,
): Promise<{ allowed: boolean; failedIndex?: number; reason?: MlConsentDenyReason }> {
  if (!Array.isArray(grants) || grants.length === 0) {
    return { allowed: false, reason: "NO_CONSENT" };
  }
  for (let i = 0; i < grants.length; i++) {
    const grant = grants[i];
    const decision = await checkConsent(
      Object.freeze({
        personId: grant.personId,
        branchId: grant.branchId,
        enrollmentId: grant.enrollmentId,
        classId: grant.classId,
        modelKey: grant.modelKey,
        purpose: "ML_MODEL_TRAINING",
        expectedGrantEventId: grant.grantEventId,
        expectedScopeSeq: grant.scopeSeq,
        expectedHeadDigest: grant.headDigest,
      }),
      verifier,
      signal,
    );
    if (!decision.allowed) {
      return { allowed: false, failedIndex: i, reason: decision.reason ?? "NO_CONSENT" };
    }
  }
  return { allowed: true };
}
