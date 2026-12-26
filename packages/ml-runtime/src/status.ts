import type { Dataset, ModelName } from "./manifest.js";
import { parseModelMode, type ModelMode } from "./runner.js";

export type ModelEffectiveStatus = "on" | "fallback" | "off";

export type ModelLiveStatusSnapshot = Readonly<{
  modelName: ModelName;
  configuredMode: ModelMode;
  effectiveStatus: ModelEffectiveStatus;
  artifactLoaded: boolean;
  artifactVersion: string | null;
  artifactSha256: string | null;
  artifactDataset: Dataset | null;
  schemaVersion: string | null;
  invocations: number;
  modelApplied: number;
  shadow?: Readonly<{ evaluated: number; changed: number; notCompared: number }>;
  fallbacks: number;
  errors: number;
  deniedNoConsent: number;
  ineligibleData: number;
  lastLatencyMs: number | null;
  lastOutcome: "applied" | "fallback" | "error" | "denied" | "ineligible" | null;
  lastFallbackReason: string | null;
  lastCheckedAt: string | null;
}>;

export type ModelRuntimeTracker = {
  setArtifactLoaded: (meta: { version: string; sha256: string; dataset: Dataset; schemaVersion: string }) => void;
  setArtifactFailed: (reason: string) => void;
  recordApplied: (latencyMs: number) => void;
  recordShadow: (latencyMs: number, changed?: boolean) => void;
  canEvaluate: () => boolean;
  recordFallback: (reason: string, latencyMs?: number) => void;
  recordError: (reason: string, latencyMs?: number) => void;
  recordDenied: (reason?: string) => void;
  recordIneligible: (reason: string) => void;
  snapshot: () => ModelLiveStatusSnapshot;
  canRunLive: () => boolean;
};

export function createModelRuntimeTracker(modelName: ModelName, rawMode: unknown): ModelRuntimeTracker {
  const configuredMode = parseModelMode(rawMode);
  let artifactLoaded = false;
  let artifactVersion: string | null = null;
  let artifactSha256: string | null = null;
  let artifactDataset: Dataset | null = null;
  let schemaVersion: string | null = null;
  let invocations = 0;
  let modelApplied = 0;
  const shadow = { evaluated: 0, changed: 0, notCompared: 0 };
  let fallbacks = 0;
  let errors = 0;
  let deniedNoConsent = 0;
  let ineligibleData = 0;
  let lastLatencyMs: number | null = null;
  let lastOutcome: ModelLiveStatusSnapshot["lastOutcome"] = null;
  let lastFallbackReason: string | null = configuredMode === "off" ? "MODE_OFF" : "ARTIFACT_NOT_LOADED";
  let lastCheckedAt: string | null = null;

  const stamp = () => { lastCheckedAt = new Date().toISOString(); };
  const safeMs = (value?: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value * 100) / 100 : null;

  return {
    setArtifactLoaded(meta) {
      artifactLoaded = true;
      artifactVersion = meta.version;
      artifactSha256 = meta.sha256;
      artifactDataset = meta.dataset;
      schemaVersion = meta.schemaVersion;
      if (configuredMode === "on") lastFallbackReason = null;
      if (configuredMode === "shadow") lastFallbackReason = "SHADOW";
      stamp();
    },
    setArtifactFailed(reason) {
      artifactLoaded = false;
      artifactVersion = null;
      artifactSha256 = null;
      artifactDataset = null;
      schemaVersion = null;
      lastFallbackReason = reason.slice(0, 120);
      lastOutcome = "fallback";
      stamp();
    },
    canEvaluate() {
      return configuredMode !== "off" && artifactLoaded;
    },
    recordShadow(latencyMs, changed) {
      if (configuredMode !== "shadow" || !artifactLoaded) return;
      shadow.evaluated += 1;
      if (changed === undefined) shadow.notCompared += 1;
      else if (changed) shadow.changed += 1;
      this.recordFallback("SHADOW", latencyMs);
    },
    recordApplied(latencyMs) {
      invocations += 1;
      modelApplied += 1;
      lastLatencyMs = safeMs(latencyMs);
      lastOutcome = "applied";
      stamp();
    },
    recordFallback(reason, latencyMs) {
      invocations += 1;
      fallbacks += 1;
      const ms = safeMs(latencyMs);
      if (ms !== null) lastLatencyMs = ms;
      lastOutcome = "fallback";
      lastFallbackReason = reason.slice(0, 120);
      stamp();
    },
    recordError(reason, latencyMs) {
      invocations += 1;
      fallbacks += 1;
      errors += 1;
      const ms = safeMs(latencyMs);
      if (ms !== null) lastLatencyMs = ms;
      lastOutcome = "error";
      lastFallbackReason = reason.slice(0, 120);
      stamp();
    },
    recordDenied(reason = "NO_CONSENT") {
      invocations += 1;
      fallbacks += 1;
      deniedNoConsent += 1;
      lastOutcome = "denied";
      lastFallbackReason = reason.slice(0, 120);
      stamp();
    },
    recordIneligible(reason) {
      invocations += 1;
      fallbacks += 1;
      ineligibleData += 1;
      lastOutcome = "ineligible";
      lastFallbackReason = reason.slice(0, 120);
      stamp();
    },
    canRunLive() {
      return configuredMode === "on" && artifactLoaded;
    },
    snapshot() {
      const effectiveStatus: ModelEffectiveStatus = configuredMode === "off"
        ? "off"
        : configuredMode === "on" && artifactLoaded
          ? "on"
          : "fallback";
      return Object.freeze({
        modelName,
        configuredMode,
        effectiveStatus,
        artifactLoaded,
        artifactVersion,
        artifactSha256,
        artifactDataset,
        schemaVersion,
        invocations,
        modelApplied,
        ...(configuredMode === "shadow" ? { shadow: Object.freeze({ ...shadow }) } : {}),
        fallbacks,
        errors,
        deniedNoConsent,
        ineligibleData,
        lastLatencyMs,
        lastOutcome,
        lastFallbackReason,
        lastCheckedAt,
      });
    },
  };
}
