import { createHash } from "node:crypto";
import { lstat, open } from "node:fs/promises";
import { join } from "node:path";

export const MODEL_NAMES = ["nlu", "knowledge-tracing", "duration-estimator", "pace-reminder-bandit", "course-ranker"] as const;
export type ModelName = typeof MODEL_NAMES[number];
export type Dataset = "synthetic" | "live";
export type ArtifactRuntime = "onnx" | "json-weights";
export type ModelManifest = Readonly<{
  modelName: ModelName;
  version: string;
  dataset: Dataset;
  trainedAt: string;
  sha256: string;
  featureSchemaVersion: string;
  runtime: ArtifactRuntime;
  metrics: Readonly<Record<string, number>>;
  thresholds: Readonly<Record<string, number>>;
}>;
export type ArtifactExpectations = {
  modelName: ModelName;
  dataset: Dataset;
  featureSchemaVersion: string;
  maxBytes?: number;
};
const verified = Symbol("verified-json-weights");
export type JsonArtifact<T> = Readonly<{
  [verified]: true;
  manifest: ModelManifest;
  weights: T;
}>;
const manifestFields = [
  "modelName", "version", "dataset", "trainedAt", "sha256", "featureSchemaVersion", "runtime", "metrics", "thresholds",
];
const token = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const hash = /^[a-f0-9]{64}$/;
const MAX_WEIGHTS_BYTES = 10 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 16 * 1024;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function string(value: unknown, regex: RegExp): value is string {
  return typeof value === "string" && regex.exec(value)?.[0] === value;
}
function utcTimestamp(value: unknown): value is string {
  if (!string(value, utc) || value.startsWith("0000-")) return false;
  const instant = new Date(value);
  return Number.isFinite(instant.getTime()) && instant.toISOString().slice(0, 19) === value.slice(0, 19);
}
function numbers(value: unknown, bounded: boolean): Readonly<Record<string, number>> {
  if (!record(value)) throw new Error("Invalid artifact metadata");
  const entries = Object.entries(value);
  if (entries.length === 0 || entries.length > 32) throw new Error("Invalid artifact metadata");
  const parsed: Record<string, number> = Object.create(null);
  for (const [key, item] of entries) {
    if (!string(key, /^[A-Za-z][A-Za-z0-9_.@-]{0,62}$/) || ["constructor", "prototype"].includes(key) ||
        typeof item !== "number" || !Number.isFinite(item) || (bounded && (item < 0 || item > 1))) {
      throw new Error("Invalid artifact metadata");
    }
    parsed[key] = item;
  }
  return Object.freeze(parsed);
}

export function parseManifest(value: unknown): ModelManifest {
  if (!record(value) || Object.keys(value).length !== manifestFields.length ||
      !manifestFields.every(key => Object.hasOwn(value, key))) throw new Error("Invalid artifact manifest");
  const { modelName, version, dataset, trainedAt, sha256, featureSchemaVersion, runtime } = value;
  if (!MODEL_NAMES.includes(modelName as ModelName) || !string(version, token) ||
      (dataset !== "live" && dataset !== "synthetic") || !utcTimestamp(trainedAt) ||
      !string(sha256, hash) || !string(featureSchemaVersion, token) ||
      (runtime !== "onnx" && runtime !== "json-weights")) throw new Error("Invalid artifact manifest");
  return Object.freeze({ modelName: modelName as ModelName, version, dataset, trainedAt, sha256, featureSchemaVersion, runtime,
    metrics: numbers(value.metrics, false), thresholds: numbers(value.thresholds, true) });
}

async function readBounded(path: string, max: number): Promise<Buffer> {
  const named = await lstat(path);
  if (!named.isFile() || named.size > max) throw new Error("Invalid artifact file");
  const handle = await open(path, "r");
  try {
    const file = await handle.stat();
    if (!file.isFile() || file.size > max) throw new Error("Invalid artifact file");
    const buffer = Buffer.alloc(file.size + 1);
    let bytes = 0;
    while (bytes < buffer.length) {
      const result = await handle.read(buffer, bytes, buffer.length - bytes, bytes);
      if (result.bytesRead === 0) break;
      bytes += result.bytesRead;
    }
    if (bytes !== file.size) throw new Error("Changed artifact file");
    return buffer.subarray(0, bytes);
  } finally {
    await handle.close();
  }
}

function json(bytes: Buffer): unknown {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

export async function loadJsonArtifact<T>(directory: string, expected: ArtifactExpectations,
  parseWeights: (value: unknown) => T): Promise<JsonArtifact<T>> {
  const max = expected.maxBytes ?? MAX_WEIGHTS_BYTES;
  if (!Number.isSafeInteger(max) || max < 1 || max > MAX_WEIGHTS_BYTES) throw new Error("Invalid artifact size limit");
  const manifest = parseManifest(json(await readBounded(join(directory, "manifest.json"), MAX_MANIFEST_BYTES)));
  if (manifest.modelName !== expected.modelName || manifest.dataset !== expected.dataset ||
      manifest.featureSchemaVersion !== expected.featureSchemaVersion || manifest.runtime !== "json-weights") {
    throw new Error("Incompatible artifact");
  }
  const bytes = await readBounded(join(directory, "weights.json"), max);
  if (createHash("sha256").update(bytes).digest("hex") !== manifest.sha256) throw new Error("Invalid artifact digest");
  return Object.freeze({ [verified]: true as const, manifest, weights: parseWeights(json(bytes)) });
}

export function isVerifiedArtifact<T>(value: JsonArtifact<T> | undefined): value is JsonArtifact<T> {
  return value?.[verified] === true;
}

export type VerifiedProductionArtifact<T> = Readonly<{
  artifact: JsonArtifact<T>;
  sha256: string;
  version: string;
  dataset: Dataset;
  schemaVersion: string;
}>;

export async function loadVerifiedProductionArtifact<T>(
  directory: string,
  expected: { modelName: ModelName; featureSchemaVersion?: string; maxBytes?: number },
  compile: (weights: unknown, manifest: ModelManifest) => T,
): Promise<VerifiedProductionArtifact<T>> {
  const max = expected.maxBytes ?? MAX_WEIGHTS_BYTES;
  if (!Number.isSafeInteger(max) || max < 1 || max > MAX_WEIGHTS_BYTES) throw new Error("Invalid artifact size limit");
  const manifest = parseManifest(json(await readBounded(join(directory, "manifest.json"), MAX_MANIFEST_BYTES)));
  if (manifest.modelName !== expected.modelName || manifest.runtime !== "json-weights") {
    throw new Error("Incompatible artifact model");
  }
  if (expected.featureSchemaVersion && manifest.featureSchemaVersion !== expected.featureSchemaVersion) {
    throw new Error("Incompatible artifact schema");
  }
  const bytes = await readBounded(join(directory, "weights.json"), max);
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== manifest.sha256) throw new Error("Invalid artifact digest");
  const compiled = compile(json(bytes), manifest);
  const artifact = Object.freeze({ [verified]: true as const, manifest, weights: compiled });
  return Object.freeze({
    artifact,
    sha256: digest,
    version: manifest.version,
    dataset: manifest.dataset,
    schemaVersion: manifest.featureSchemaVersion,
  });
}
