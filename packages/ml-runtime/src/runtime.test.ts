import { createHash } from "node:crypto";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isVerifiedArtifact, loadJsonArtifact, parseModelMode, runModel, type ModelObservation, type ModelRun } from "./index.js";

const expected = { modelName: "nlu", dataset: "synthetic", featureSchemaVersion: "nlu-1a-v1" } as const;
const bytes = Buffer.from('{"label":"synthetic model"}');
const fallback = () => "safe baseline";
let dir: string;

beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "spacex-ml-runtime-")); });
afterEach(async () => {
  for (const file of ["manifest.json", "weights.json"]) {
    await unlink(join(dir, file)).catch(error => { if (error.code !== "ENOENT") throw error; });
  }
  await rmdir(dir);
});

async function fixture(overrides: object = {}, weights = bytes) {
  const sha256 = createHash("sha256").update(weights).digest("hex");
  await writeFile(join(dir, "manifest.json"), JSON.stringify({ ...expected, version: "1.0.0-synthetic",
    trainedAt: "2026-12-23T00:00:00Z", sha256, runtime: "json-weights",
    metrics: { macroF1: 0.91 }, thresholds: { minConfidence: 0.8 }, ...overrides }));
  await writeFile(join(dir, "weights.json"), weights);
}
function parseWeights(value: unknown) {
  if (!value || typeof value !== "object" || !("label" in value) || typeof value.label !== "string")
    throw new Error("Invalid model weights");
  return { label: value.label };
}

describe("verified artifact gate", () => {
  it("loads matching, bounded, hashed JSON", async () => {
    await fixture();
    const artifact = await loadJsonArtifact(dir, expected, parseWeights);
    expect(artifact.weights.label).toBe("synthetic model");
    expect(artifact.manifest.dataset).toBe("synthetic");
    expect(artifact.manifest.thresholds.minConfidence).toBe(0.8);
  });

  it("rejects a missing manifest and missing weight file", async () => {
    await expect(loadJsonArtifact(dir, expected, parseWeights)).rejects.toThrow();
    await fixture();
    await unlink(join(dir, "weights.json"));
    await expect(loadJsonArtifact(dir, expected, parseWeights)).rejects.toThrow();
  });

  it("rejects mismatched model, runtime, schema and dataset before model parse", async () => {
    const parse = vi.fn(parseWeights);
    for (const mismatch of [{ modelName: "course-ranker" }, { runtime: "onnx" },
      { featureSchemaVersion: "unrelated-v1" }, { dataset: "live" }]) {
      await fixture(mismatch);
      await expect(loadJsonArtifact(dir, expected, parse)).rejects.toThrow("Incompatible artifact");
    }
    expect(parse).not.toHaveBeenCalled();
  });

  it("rejects changed digest, overlarge artifact, malformed JSON and model-specific shape", async () => {
    const parse = vi.fn(parseWeights);
    await fixture({ sha256: "0".repeat(64) });
    await expect(loadJsonArtifact(dir, expected, parse)).rejects.toThrow("Invalid artifact digest");
    await expect(loadJsonArtifact(dir, { ...expected, maxBytes: 1 }, parse)).rejects.toThrow("Invalid artifact file");
    await fixture({}, Buffer.from("{"));
    await expect(loadJsonArtifact(dir, expected, parse)).rejects.toThrow(SyntaxError);
    expect(parse).not.toHaveBeenCalled();
    await fixture({}, Buffer.from('{"label":123}'));
    await expect(loadJsonArtifact(dir, expected, parse)).rejects.toThrow("Invalid model weights");
    expect(parse).toHaveBeenCalledOnce();
  });

  it("rejects invalid date, extra manifest fields and non-probability thresholds", async () => {
    for (const fields of [{ trainedAt: "2026-02-31T00:00:00Z" }, { version: "synthetic\n" }, { privateField: 1 }, { thresholds: { minConfidence: 1.01 } }]) {
      await fixture(fields);
      await expect(loadJsonArtifact(dir, expected, parseWeights)).rejects.toThrow();
    }
  });
});

describe("fallback and shadow runtime", () => {
  it("defaults unknown modes to off, and does not call inference without verification", async () => {
    expect(parseModelMode(undefined)).toBe("off");
    expect(parseModelMode("unexpected")).toBe("off");
    await fixture();
    const artifact = await loadJsonArtifact(dir, expected, parseWeights), predict = vi.fn();
    await expect(runModel({ mode: "off", dataset: "synthetic", artifact, predict, input: "unused", fallback, accept: () => true })).resolves.toBe("safe baseline");
    await expect(runModel({ mode: "on", dataset: "synthetic", predict, input: "unused", fallback, accept: () => true })).resolves.toBe("safe baseline");
    expect(predict).not.toHaveBeenCalled();
  });

  it("rejects synthetic artifacts in live execution before inference or observation", async () => {
    await fixture();
    const artifact = await loadJsonArtifact(dir, expected, parseWeights);
    const predict = vi.fn(), observe = vi.fn();
    for (const mode of ["shadow", "on"] as const) {
      await expect(runModel({ mode, dataset: "live", artifact, input: "private input", fallback,
        predict, observe, accept: () => true })).resolves.toBe("safe baseline");
    }
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(predict).not.toHaveBeenCalled();
    expect(observe).not.toHaveBeenCalled();
  });

  it("denies even a hash-verified live artifact without authenticated owner authority", async () => {
    await fixture({ dataset: "live" });
    const artifact = await loadJsonArtifact(dir, { ...expected, dataset: "live" }, parseWeights);
    expect(isVerifiedArtifact(artifact)).toBe(true);
    expect(artifact.manifest.dataset).toBe("live");
    const baseline = Object.freeze({ answer: "synthetic rules fixture" });
    const liveFallback = vi.fn(() => baseline), predict = vi.fn(() => ({ answer: "must not run" }));
    const observe = vi.fn(), accept = vi.fn(() => true), compare = vi.fn(() => true);
    for (const mode of ["shadow", "on"] as const) {
      const result = await runModel({ mode, dataset: "live", artifact, input: "fictional input", fallback: liveFallback,
        predict, observe, accept, compare });
      expect(result).toBe(baseline);
    }
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(liveFallback).toHaveBeenCalledTimes(2);
    for (const callback of [predict, observe, accept, compare]) expect(callback).not.toHaveBeenCalled();
  });

  it("rechecks dataset at deferred shadow execution after baseline resolution", async () => {
    await fixture();
    const artifact = await loadJsonArtifact(dir, expected, parseWeights);
    const predict = vi.fn(() => "must not run"), observe = vi.fn(), accept = vi.fn(() => true);
    const options: ModelRun<string, typeof artifact.weights, string> = {
      mode: "shadow", dataset: "synthetic", artifact, input: "fictional input", predict, observe, accept,
      fallback: async () => { options.dataset = "live"; return "safe baseline"; },
    };
    await expect(runModel(options)).resolves.toBe("safe baseline");
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(predict).not.toHaveBeenCalled();
    expect(observe).not.toHaveBeenCalled();
    expect(accept).not.toHaveBeenCalled();
  });

  it("returns baseline before shadow prediction and logs only aggregate comparison", async () => {
    await fixture();
    const artifact = await loadJsonArtifact(dir, expected, parseWeights);
    let report!: (event: ModelObservation) => void;
    const observation = new Promise<ModelObservation>(resolve => { report = resolve; });
    const predict = vi.fn(() => "person@example.test");
    const response = await runModel({ mode: "shadow", dataset: "synthetic", artifact, predict, input: { text: "private input" },
      fallback, accept: () => true, compare: (a, b) => a === b, observe: report });
    expect(response).toBe("safe baseline");
    expect(predict).not.toHaveBeenCalled();
    const event = await observation;
    expect(event).toEqual({ modelName: "nlu", dataset: "synthetic", mode: "shadow", outcome: "accepted",
      artifactVersion: artifact.manifest.version, artifactSha256: artifact.manifest.sha256,
      featureSchemaVersion: artifact.manifest.featureSchemaVersion, elapsedMs: expect.any(Number), comparison: "different" });
    expect(JSON.stringify(event)).not.toMatch(/private input|person@example|safe baseline/);
  });

  it("on requires explicit guardrail and falls back on rejection or error", async () => {
    await fixture();
    const artifact = await loadJsonArtifact(dir, expected, parseWeights);
    const options = { mode: "on", dataset: "synthetic", artifact, input: "test fixture", predict: () => artifact.weights.label, fallback } as const;
    await expect(runModel(options)).resolves.toBe("safe baseline");
    await expect(runModel({ ...options, accept: () => false })).resolves.toBe("safe baseline");
    await expect(runModel({ ...options, accept: () => true })).resolves.toBe("synthetic model");
    const observe = vi.fn();
    await expect(runModel({ ...options, predict: () => { throw new Error("secret error"); },
      accept: () => true, observe })).resolves.toBe("safe baseline");
    expect(observe).toHaveBeenCalledWith(expect.objectContaining({ outcome:"error" }));
    expect(JSON.stringify(observe.mock.calls)).not.toContain("secret error");
  });

  it("cooperatively aborts async timeouts; discards synchronous result past deadline", async () => {
    await fixture();
    const artifact = await loadJsonArtifact(dir, expected, parseWeights), observe = vi.fn();
    let signal: AbortSignal | undefined;
    const options = { mode: "on", dataset: "synthetic", artifact, input: "test fixture", fallback, timeoutMs: 3, accept: () => true, observe } as const;
    await expect(runModel({ ...options, predict: (_input, _weights, current) => {
      signal = current;
      return new Promise<string>(() => { /* bounded by runner */ });
    } })).resolves.toBe("safe baseline");
    expect(signal?.aborted).toBe(true);
    await expect(runModel({ ...options, predict: () => {
      const stop = performance.now() + 12;
      while (performance.now() < stop) { /* simulate a synchronous overrun */ }
      return "late";
    } })).resolves.toBe("safe baseline");
    expect(observe.mock.calls.map(([event]) => event.outcome)).toEqual(["timeout", "timeout"]);
  });
});
