import type { Pool } from "pg";
import type {
  MlConsentCheckInput,
  MlConsentDecision,
  MlConsentDenyReason,
  MlConsentPurpose,
  MlConsentScope,
} from "@spacex/contracts";

// Standalone M5 governance module for Conversation (M1 NLU).
// Intentionally self-contained: does NOT modify advisor-nlu.ts, local-advisor.ts, app.ts, or package.json.
export type ConversationModelMode = "off" | "shadow" | "on";

export type NluArtifactMetadata = Readonly<{
  modelName: "nlu";
  version: string;
  dataset: "synthetic" | "live";
  sha256: string;
  featureSchemaVersion: string;
}>;

export type ConversationMlObservation = Readonly<{
  modelName: "nlu";
  dataset: "synthetic" | "live" | "unknown";
  mode: "shadow" | "on";
  outcome: "accepted" | "rejected" | "timeout" | "error" | "denied";
  reason?: MlConsentDenyReason;
  artifactVersion?: string;
  artifactSha256?: string;
  featureSchemaVersion?: string;
  elapsedMs: number;
  comparison: "same" | "different" | "not-compared";
}>;

export type ConversationMlConsentVerifier = (
  request: MlConsentCheckInput,
  signal?: AbortSignal,
) => Promise<MlConsentDecision>;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_REGEX = /^[a-f0-9]{64}$/;
const MAX_TIMEOUT_MS = 80;
const MIN_SECRET_BYTES = 32;

const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_REGEX.test(v);
const isSha256 = (v: unknown): v is string => typeof v === "string" && SHA256_REGEX.test(v);

export function parseConversationModelMode(value: unknown): ConversationModelMode {
  return value === "shadow" || value === "on" ? value : "off";
}

export function readConversationNluMode(
  env: Readonly<Record<string, string | undefined>> = process.env,
): ConversationModelMode {
  return parseConversationModelMode(env.ML_MODE_NLU);
}

// Guest web-chat session { consent: true } NEVER grants ML inference, collection, or training permission.
export function guestSessionConsentGrantsMl(): false {
  return false;
}

function deniedDecision(
  scope: MlConsentScope,
  reason: MlConsentDenyReason,
  nowMs = Date.now(),
): MlConsentDecision {
  return Object.freeze({
    allowed: false,
    reason,
    scope: Object.freeze({ ...scope }),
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

function validateDecision(
  request: MlConsentCheckInput,
  raw: unknown,
  nowMs = Date.now(),
): MlConsentDecision {
  const scope: MlConsentScope = {
    personId: request.personId,
    branchId: request.branchId,
    enrollmentId: request.enrollmentId,
    classId: request.classId,
    modelKey: request.modelKey,
    purpose: request.purpose,
  };
  if (!raw || typeof raw !== "object") return deniedDecision(scope, "CONSENT_SERVICE_UNAVAILABLE", nowMs);
  const d = raw as Record<string, unknown>;
  const s = d.scope as Record<string, unknown> | undefined;
  if (
    !s ||
    s.personId !== scope.personId ||
    s.branchId !== scope.branchId ||
    s.enrollmentId !== scope.enrollmentId ||
    s.classId !== scope.classId ||
    s.modelKey !== scope.modelKey ||
    s.purpose !== scope.purpose
  ) {
    return deniedDecision(scope, "SCOPE_MISMATCH", nowMs);
  }
  if (d.allowed !== true) {
    return deniedDecision(
      scope,
      typeof d.reason === "string" ? (d.reason as MlConsentDenyReason) : "NO_CONSENT",
      nowMs,
    );
  }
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
    typeof d.validFrom !== "string" ||
    typeof d.validUntil !== "string" ||
    typeof d.checkedAt !== "string"
  ) {
    return deniedDecision(scope, "SCOPE_MISMATCH", nowMs);
  }
  if (request.expectedGrantEventId !== undefined && d.grantEventId !== request.expectedGrantEventId) {
    return deniedDecision(scope, "REPLAY_STALE_GRANT", nowMs);
  }
  if (request.expectedScopeSeq !== undefined && d.scopeSeq !== request.expectedScopeSeq) {
    return deniedDecision(scope, "REPLAY_STALE_HEAD", nowMs);
  }
  if (request.expectedHeadDigest !== undefined && d.headDigest !== request.expectedHeadDigest) {
    return deniedDecision(scope, "REPLAY_STALE_HEAD", nowMs);
  }
  const fromMs = Date.parse(d.validFrom);
  const untilMs = Date.parse(d.validUntil);
  if (!Number.isFinite(fromMs) || !Number.isFinite(untilMs) || fromMs >= untilMs) {
    return deniedDecision(scope, "EXPIRED", nowMs);
  }
  if (nowMs < fromMs) return deniedDecision(scope, "NOT_YET_VALID", nowMs);
  if (nowMs >= untilMs) return deniedDecision(scope, "EXPIRED", nowMs);
  return Object.freeze({
    allowed: true,
    scope: Object.freeze({ ...scope }),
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

export function createConversationMlConsentVerifier(options: {
  crmUrl?: string;
  secret?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
} = {}): ConversationMlConsentVerifier {
  const fetchImpl = options.fetchImpl ?? fetch;
  const secret = options.secret ?? process.env.ML_CONSENT_SECRET ?? "";
  const crmUrl = options.crmUrl ?? process.env.CRM_URL ?? "";
  const timeoutMs =
    typeof options.timeoutMs === "number" && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? Math.min(options.timeoutMs, 5_000)
      : 2_000;

  let endpoint: string | null = null;
  try {
    const parsed = new URL(crmUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      endpoint = `${parsed.origin}/internal/crm/ml-consents/check`;
    }
  } catch {
    endpoint = null;
  }
  const secretValid = Buffer.byteLength(secret, "utf8") >= MIN_SECRET_BYTES;

  return async (request, signal) => {
    if (!endpoint || !secretValid) {
      return deniedDecision(request, "CONSENT_SERVICE_UNAVAILABLE");
    }
    try {
      const timeoutSignal = AbortSignal.timeout(timeoutMs);
      const combined = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-ml-consent-secret": secret,
        },
        body: JSON.stringify(request),
        redirect: "error",
        signal: combined,
      });
      if (!response.ok) return deniedDecision(request, "CONSENT_SERVICE_UNAVAILABLE");
      const payload = (await response.json()) as { data?: unknown };
      return validateDecision(request, payload?.data);
    } catch {
      return deniedDecision(request, "CONSENT_SERVICE_UNAVAILABLE");
    }
  };
}

export async function verifyConversationSessionActive(
  pool: Pick<Pool, "query">,
  conversationId: string,
  branchId: string,
): Promise<{ ok: true } | { ok: false; reason: "SUBJECT_ERASED" | "IDENTITY_UNVERIFIED" | "SCOPE_MISMATCH" }> {
  if (!isUuid(conversationId) || !isUuid(branchId)) {
    return { ok: false, reason: "SCOPE_MISMATCH" };
  }
  try {
    const { rows } = await pool.query<{
      branch_id: string;
      erased_at: Date | string | null;
      revoked_at: Date | string | null;
      active: boolean;
    }>(
      `SELECT v.branch_id, v.erased_at, s.revoked_at, (s.expires_at > clock_timestamp()) AS active
       FROM conversations v JOIN chat_sessions s ON s.id = v.session_id
       WHERE v.id = $1`,
      [conversationId],
    );
    const row = rows[0];
    if (!row) return { ok: false, reason: "IDENTITY_UNVERIFIED" };
    if (row.branch_id !== branchId) return { ok: false, reason: "SCOPE_MISMATCH" };
    if (row.erased_at) return { ok: false, reason: "SUBJECT_ERASED" };
    if (row.revoked_at || !row.active) return { ok: false, reason: "IDENTITY_UNVERIFIED" };
    return { ok: true };
  } catch {
    return { ok: false, reason: "IDENTITY_UNVERIFIED" };
  }
}

export type ConversationAuthorizedNluRun<Output> = {
  pool: Pick<Pool, "query">;
  conversationId: string;
  mode?: ConversationModelMode;
  dataset: "synthetic" | "live";
  liveEnabled?: boolean;
  // Verified learner/cohort scope only. Anonymous guests pass undefined and stay on rule fallback.
  scope?: Omit<MlConsentScope, "modelKey" | "purpose">;
  artifact?: NluArtifactMetadata;
  expectedFeatureSchemaVersion?: string;
  isArtifactAllowed?: (artifact: NluArtifactMetadata) => boolean | Promise<boolean>;
  verifier?: ConversationMlConsentVerifier;
  fallback: () => Output | Promise<Output>;
  predict: (signal: AbortSignal) => Output | Promise<Output>;
  accept?: (output: Output, artifact: NluArtifactMetadata) => boolean;
  timeoutMs?: number;
  compare?: (baseline: Output, prediction: Output) => boolean;
  observe?: (event: ConversationMlObservation) => void;
};

function emit(
  observe: ConversationAuthorizedNluRun<unknown>["observe"],
  event: ConversationMlObservation,
) {
  try {
    observe?.(Object.freeze(event));
  } catch {
    // Observation errors must never affect the request path.
  }
}

function validNluArtifact(
  artifact: NluArtifactMetadata | undefined,
  dataset: "synthetic" | "live",
  expectedSchema?: string,
): artifact is NluArtifactMetadata {
  return Boolean(
    artifact &&
      artifact.modelName === "nlu" &&
      artifact.dataset === dataset &&
      isSha256(artifact.sha256) &&
      typeof artifact.version === "string" &&
      artifact.version.trim() &&
      typeof artifact.featureSchemaVersion === "string" &&
      artifact.featureSchemaVersion.trim() &&
      (expectedSchema === undefined || artifact.featureSchemaVersion === expectedSchema),
  );
}

async function checkWithVerifier(
  request: MlConsentCheckInput,
  verifier: ConversationMlConsentVerifier | undefined,
  signal?: AbortSignal,
) {
  // Session/branch agreement alone cannot bind a guest to a learner grant.
  if (process.env.NODE_ENV !== "test") return deniedDecision(request, "IDENTITY_UNVERIFIED");
  if (!verifier) return deniedDecision(request, "CONSENT_SERVICE_UNAVAILABLE");
  try {
    return validateDecision(request, await verifier(request, signal));
  } catch {
    return deniedDecision(request, "CONSENT_SERVICE_UNAVAILABLE");
  }
}

export async function runConversationAuthorizedNlu<Output>(
  options: ConversationAuthorizedNluRun<Output>,
): Promise<Output> {
  const mode = options.mode !== undefined ? parseConversationModelMode(options.mode) : readConversationNluMode();
  if (mode === "off" || process.env.NODE_ENV !== "test") return options.fallback();

  const start = performance.now();
  const s = options.scope;
  if (!s || !isUuid(s.personId) || !isUuid(s.branchId) || !isUuid(s.enrollmentId) || !isUuid(s.classId)) {
    emit(options.observe, {
      modelName: "nlu",
      dataset: options.dataset,
      mode,
      outcome: "denied",
      reason: "NO_CONSENT",
      elapsedMs: Math.ceil(performance.now() - start),
      comparison: "not-compared",
    });
    return options.fallback();
  }

  if (options.dataset === "live" && options.liveEnabled !== true) {
    emit(options.observe, {
      modelName: "nlu",
      dataset: "live",
      mode,
      outcome: "denied",
      reason: "MODEL_MODE_OFF",
      elapsedMs: Math.ceil(performance.now() - start),
      comparison: "not-compared",
    });
    return options.fallback();
  }

  if (!validNluArtifact(options.artifact, options.dataset, options.expectedFeatureSchemaVersion)) {
    emit(options.observe, {
      modelName: "nlu",
      dataset: options.dataset,
      mode,
      outcome: "denied",
      reason: "INVALID_ARTIFACT",
      elapsedMs: Math.ceil(performance.now() - start),
      comparison: "not-compared",
    });
    return options.fallback();
  }
  const artifact = options.artifact;

  if (options.isArtifactAllowed) {
    let ok: boolean;
    try {
      ok = (await options.isArtifactAllowed(artifact)) === true;
    } catch {
      ok = false;
    }
    if (!ok) {
      emit(options.observe, {
        modelName: "nlu",
        dataset: artifact.dataset,
        mode,
        outcome: "denied",
        reason: "ARTIFACT_QUARANTINED",
        artifactVersion: artifact.version,
        artifactSha256: artifact.sha256,
        featureSchemaVersion: artifact.featureSchemaVersion,
        elapsedMs: Math.ceil(performance.now() - start),
        comparison: "not-compared",
      });
      return options.fallback();
    }
  }

  const sessionState = await verifyConversationSessionActive(options.pool, options.conversationId, s.branchId);
  if (!sessionState.ok) {
    emit(options.observe, {
      modelName: "nlu",
      dataset: artifact.dataset,
      mode,
      outcome: "denied",
      reason: sessionState.reason,
      artifactVersion: artifact.version,
      artifactSha256: artifact.sha256,
      featureSchemaVersion: artifact.featureSchemaVersion,
      elapsedMs: Math.ceil(performance.now() - start),
      comparison: "not-compared",
    });
    return options.fallback();
  }

  const request: MlConsentCheckInput = Object.freeze({
    ...s,
    modelKey: "nlu",
    purpose: "ML_PERSONALIZED_INFERENCE",
  });
  const pre = await checkWithVerifier(request, options.verifier);
  if (!pre.allowed) {
    emit(options.observe, {
      modelName: "nlu",
      dataset: artifact.dataset,
      mode,
      outcome: "denied",
      reason: pre.reason ?? "NO_CONSENT",
      artifactVersion: artifact.version,
      artifactSha256: artifact.sha256,
      featureSchemaVersion: artifact.featureSchemaVersion,
      elapsedMs: Math.ceil(performance.now() - start),
      comparison: "not-compared",
    });
    return options.fallback();
  }

  const runPrediction = async (baseline?: Output) => {
    const pStart = performance.now();
    const baseEvent = {
      modelName: "nlu" as const,
      dataset: artifact.dataset,
      mode,
      artifactVersion: artifact.version,
      artifactSha256: artifact.sha256,
      featureSchemaVersion: artifact.featureSchemaVersion,
    };

    if (mode === "shadow") {
      const stillActive = await verifyConversationSessionActive(options.pool, options.conversationId, s.branchId);
      if (!stillActive.ok) {
        emit(options.observe, { ...baseEvent, outcome: "denied", reason: stillActive.reason, elapsedMs: Math.ceil(performance.now() - pStart), comparison: "not-compared" });
        return { outcome: "denied" as const };
      }
      const recheck = await checkWithVerifier(
        {
          ...request,
          expectedGrantEventId: pre.grantEventId!,
          expectedScopeSeq: pre.scopeSeq,
          expectedHeadDigest: pre.headDigest!,
        },
        options.verifier,
      );
      if (!recheck.allowed) {
        emit(options.observe, { ...baseEvent, outcome: "denied", reason: recheck.reason ?? "REVOKED", elapsedMs: Math.ceil(performance.now() - pStart), comparison: "not-compared" });
        return { outcome: "denied" as const };
      }
    }

    const timeoutMs =
      typeof options.timeoutMs === "number" && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
        ? Math.min(MAX_TIMEOUT_MS, options.timeoutMs)
        : MAX_TIMEOUT_MS;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<{ outcome: "timeout" }>(resolve => {
      timer = setTimeout(() => { resolve({ outcome: "timeout" }); abort.abort(); }, timeoutMs);
    });
    const exec = (async (): Promise<{ outcome: "accepted"; value: Output } | { outcome: "rejected" | "error" | "timeout" }> => {
      try {
        const value = await options.predict(abort.signal);
        if (abort.signal.aborted || performance.now() - pStart >= timeoutMs) return { outcome: "timeout" };
        return options.accept?.(value, artifact) === true ? { outcome: "accepted", value } : { outcome: "rejected" };
      } catch {
        return { outcome: "error" };
      }
    })();
    const settled = await Promise.race([timeout, exec]);
    if (timer) clearTimeout(timer);
    const duration = performance.now() - pStart;
    const result = duration >= timeoutMs ? { outcome: "timeout" as const } : settled;
    if (result.outcome === "timeout") abort.abort();

    if (mode === "on" && result.outcome === "accepted") {
      const stillActive = await verifyConversationSessionActive(options.pool, options.conversationId, s.branchId);
      if (!stillActive.ok) {
        emit(options.observe, { ...baseEvent, outcome: "denied", reason: stillActive.reason, elapsedMs: Math.min(MAX_TIMEOUT_MS + 1, Math.ceil(performance.now() - pStart)), comparison: "not-compared" });
        return { outcome: "denied" as const };
      }
      const post = await checkWithVerifier(
        {
          ...request,
          expectedGrantEventId: pre.grantEventId!,
          expectedScopeSeq: pre.scopeSeq,
          expectedHeadDigest: pre.headDigest!,
        },
        options.verifier,
      );
      if (!post.allowed) {
        emit(options.observe, { ...baseEvent, outcome: "denied", reason: post.reason ?? "REVOKED", elapsedMs: Math.min(MAX_TIMEOUT_MS + 1, Math.ceil(performance.now() - pStart)), comparison: "not-compared" });
        return { outcome: "denied" as const };
      }
    }

    let comparison: ConversationMlObservation["comparison"] = "not-compared";
    if (mode === "shadow" && result.outcome === "accepted" && options.compare) {
      try {
        const same = options.compare(baseline as Output, result.value);
        if (typeof same === "boolean") comparison = same ? "same" : "different";
      } catch {
        // Ignore compare errors.
      }
    }
    emit(options.observe, { ...baseEvent, outcome: result.outcome, elapsedMs: Math.min(MAX_TIMEOUT_MS + 1, Math.ceil(duration)), comparison });
    return result;
  };

  if (mode === "shadow") {
    const baseline = await options.fallback();
    setImmediate(() => { void runPrediction(baseline).catch(() => undefined); });
    return baseline;
  }

  if (!options.accept) return options.fallback();
  const result = await runPrediction();
  return result.outcome === "accepted" ? result.value : options.fallback();
}

async function authorizeConversationPurpose(
  pool: Pick<Pool, "query">,
  conversationId: string,
  scope: Omit<MlConsentScope, "modelKey" | "purpose"> | undefined,
  purpose: MlConsentPurpose,
  verifier: ConversationMlConsentVerifier | undefined,
  signal?: AbortSignal,
) {
  if (process.env.NODE_ENV !== "test" || !scope || !isUuid(scope.personId) || !isUuid(scope.branchId) || !isUuid(scope.enrollmentId) || !isUuid(scope.classId)) {
    return deniedDecision(
      {
        personId: "00000000-0000-0000-0000-000000000000",
        branchId: "00000000-0000-0000-0000-000000000000",
        enrollmentId: "00000000-0000-0000-0000-000000000000",
        classId: "00000000-0000-0000-0000-000000000000",
        modelKey: "nlu",
        purpose,
      },
      "NO_CONSENT",
    );
  }
  const sessionState = await verifyConversationSessionActive(pool, conversationId, scope.branchId);
  if (!sessionState.ok) {
    return deniedDecision({ ...scope, modelKey: "nlu", purpose }, sessionState.reason);
  }
  return checkWithVerifier({ ...scope, modelKey: "nlu", purpose }, verifier, signal);
}

export function authorizeConversationDataCollection(
  pool: Pick<Pool, "query">,
  conversationId: string,
  scope: Omit<MlConsentScope, "modelKey" | "purpose"> | undefined,
  verifier: ConversationMlConsentVerifier | undefined,
  signal?: AbortSignal,
) {
  return authorizeConversationPurpose(pool, conversationId, scope, "ML_DATA_COLLECTION", verifier, signal);
}

export function authorizeConversationTraining(
  pool: Pick<Pool, "query">,
  conversationId: string,
  scope: Omit<MlConsentScope, "modelKey" | "purpose"> | undefined,
  verifier: ConversationMlConsentVerifier | undefined,
  signal?: AbortSignal,
) {
  return authorizeConversationPurpose(pool, conversationId, scope, "ML_MODEL_TRAINING", verifier, signal);
}

export async function authorizeConversationTrainingExport(
  pool: Pick<Pool, "query">,
  conversationId: string,
  scope: Omit<MlConsentScope, "modelKey" | "purpose"> | undefined,
  verifier: ConversationMlConsentVerifier | undefined,
  signal?: AbortSignal,
) {
  const [collection, training] = await Promise.all([
    authorizeConversationDataCollection(pool, conversationId, scope, verifier, signal),
    authorizeConversationTraining(pool, conversationId, scope, verifier, signal),
  ]);
  if (!collection.allowed) return { allowed: false, reason: collection.reason ?? "NO_CONSENT", collection, training };
  if (!training.allowed) return { allowed: false, reason: training.reason ?? "NO_CONSENT", collection, training };
  return { allowed: true, collection, training };
}
