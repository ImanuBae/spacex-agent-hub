import { isVerifiedArtifact, type Dataset, type JsonArtifact, type ModelManifest, type ModelName } from "./manifest.js";

export type ModelMode = "off" | "shadow" | "on";
export function parseModelMode(value: unknown): ModelMode {
  return value === "shadow" || value === "on" ? value : "off";
}
export type ModelObservation = Readonly<{
  modelName: ModelName;
  artifactVersion: string;
  artifactSha256: string;
  featureSchemaVersion: string;
  dataset: Dataset;
  mode: "shadow" | "on";
  outcome: "accepted" | "rejected" | "timeout" | "error";
  elapsedMs: number;
  comparison: "same" | "different" | "not-compared";
}>;
type Prediction<T> = { outcome: "accepted"; value: T } | { outcome: Exclude<ModelObservation["outcome"], "accepted"> };
export type ModelRun<Input, Weights, Output> = {
  mode: ModelMode;
  // Caller context is not authorization. Until an authenticated owner is integrated,
  // this disconnected runtime only evaluates synthetic fixtures.
  dataset: Dataset;
  artifact?: JsonArtifact<Weights>;
  input: Input;
  fallback: () => Output | Promise<Output>;
  predict: (input: Input, weights: Weights, signal: AbortSignal) => Output | Promise<Output>;
  // Required to use a prediction. A model-specific caller validates confidence and business guardrails.
  accept?: (output: Output, manifest: ModelManifest) => boolean;
  timeoutMs?: number;
  compare?: (baseline: Output, prediction: Output) => boolean;
  observe?: (event: ModelObservation) => void;
};

const MAX_TIMEOUT_MS = 80;

async function evaluate<I, W, O>(options: ModelRun<I, W, O>, artifact: JsonArtifact<W>,
  mode: "shadow" | "on", baseline?: O): Promise<Prediction<O>> {
  // Recheck at actual execution, including deferred shadow work. A caller can
  // mutate its options after returning the baseline; live must still fail closed.
  if (options.dataset !== "synthetic" || artifact.manifest.dataset !== "synthetic") return { outcome: "rejected" };
  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs! > 0
    ? Math.min(MAX_TIMEOUT_MS, options.timeoutMs!) : MAX_TIMEOUT_MS;
  const start = performance.now();
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Prediction<O>>(resolve => {
    timer = setTimeout(() => {
      resolve({ outcome: "timeout" });
      abort.abort();
    }, timeoutMs);
  });
  const prediction = (async (): Promise<Prediction<O>> => {
    try {
      const value = await options.predict(options.input, artifact.weights, abort.signal);
      if (abort.signal.aborted || performance.now() - start >= timeoutMs) return { outcome: "timeout" };
      return options.accept?.(value, artifact.manifest) === true ? { outcome: "accepted", value } : { outcome: "rejected" };
    } catch {
      return { outcome: "error" };
    }
  })();
  const settled = await Promise.race([timeout, prediction]);
  if (timer) clearTimeout(timer);
  const duration = performance.now() - start;
  const result: Prediction<O> = duration >= timeoutMs ? { outcome: "timeout" } : settled;
  if (result.outcome === "timeout") abort.abort();
  let comparison: ModelObservation["comparison"] = "not-compared";
  if (mode === "shadow" && result.outcome === "accepted" && options.compare) {
    try {
      const same = options.compare(baseline as O, result.value);
      if (typeof same === "boolean") comparison = same ? "same" : "different";
    } catch { /* comparison cannot affect the request */ }
  }
  try {
    options.observe?.(Object.freeze({
      modelName: artifact.manifest.modelName, artifactVersion: artifact.manifest.version,
      artifactSha256: artifact.manifest.sha256, featureSchemaVersion: artifact.manifest.featureSchemaVersion,
      dataset: artifact.manifest.dataset, mode, outcome: result.outcome,
      elapsedMs: Math.min(MAX_TIMEOUT_MS + 1, Math.ceil(duration)), comparison,
    }));
  } catch { /* telemetry cannot affect the request */ }
  return result;
}

export async function runModel<I, W, O>(options: ModelRun<I, W, O>): Promise<O> {
  const mode = parseModelMode(options.mode), artifact = options.artifact;
  if (mode === "off" || options.dataset !== "synthetic" || !isVerifiedArtifact(artifact) || artifact.manifest.dataset !== "synthetic") return options.fallback();
  if (mode === "shadow") {
    const baseline = await options.fallback();
    // Schedule after obtaining the fallback; never await the prediction in the request.
    setImmediate(() => { void evaluate(options, artifact, mode, baseline).catch(() => undefined); });
    return baseline;
  }
  if (!options.accept) return options.fallback();
  const outcome = await evaluate(options, artifact, mode);
  return outcome.outcome === "accepted" ? outcome.value : options.fallback();
}
