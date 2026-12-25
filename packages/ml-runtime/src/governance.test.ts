import { createHash } from "node:crypto";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  authorizeDataCollection,
  authorizeModelTraining,
  authorizeTrainingExport,
  createHttpMlConsentVerifier,
  loadJsonArtifact,
  runAuthorizedModel,
  verifyTrainingCohortLineage,
  type MlConsentCheckRequest,
  type MlConsentDecision,
  type MlConsentVerifier,
  type MlGovernanceObservation,
  type MlInferenceScope,
} from "./index.js";

const id = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const digest = (label: string) => createHash("sha256").update(label).digest("hex");
const scope: MlInferenceScope = {
  personId: id(1),
  branchId: id(2),
  enrollmentId: id(3),
  classId: id(4),
  modelKey: "knowledge-tracing",
};
const validFrom = "2026-01-01T00:00:00.000Z";
const validUntil = "2027-12-31T00:00:00.000Z";
const SECRET = "m5-test-secret-with-at-least-32-bytes";
const expected = {
  modelName: "knowledge-tracing",
  dataset: "synthetic",
  featureSchemaVersion: "kt-v1",
} as const;
const weightsBytes = Buffer.from('{"label":"model-output"}');

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "spacex-ml-gov-"));
});
afterEach(async () => {
  for (const file of ["manifest.json", "weights.json"]) {
    await unlink(join(dir, file)).catch(err => {
      if (err.code !== "ENOENT") throw err;
    });
  }
  await rmdir(dir);
});

async function makeArtifact(overrides: object = {}, bytes = weightsBytes) {
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  await writeFile(
    join(dir, "manifest.json"),
    JSON.stringify({
      ...expected,
      version: "1.0.0-synth",
      trainedAt: "2026-12-01T00:00:00Z",
      sha256,
      runtime: "json-weights",
      metrics: { auc: 0.82 },
      thresholds: { minConfidence: 0.7 },
      ...overrides,
    }),
  );
  await writeFile(join(dir, "weights.json"), bytes);
  const exp = {
    modelName: ("modelName" in overrides ? overrides.modelName : expected.modelName) as typeof expected.modelName,
    dataset: ("dataset" in overrides ? overrides.dataset : expected.dataset) as "synthetic" | "live",
    featureSchemaVersion: expected.featureSchemaVersion,
  };
  return loadJsonArtifact(dir, exp, value => value as { label: string });
}

function allowDecision(
  request: MlConsentCheckRequest,
  grantId = id(100),
  seq = 1,
  head = digest("head-1"),
): MlConsentDecision {
  return {
    allowed: true,
    scope: {
      personId: request.personId,
      branchId: request.branchId,
      enrollmentId: request.enrollmentId,
      classId: request.classId,
      modelKey: request.modelKey,
      purpose: request.purpose,
    },
    grantEventId: grantId,
    latestEventId: grantId,
    scopeSeq: seq,
    headDigest: head,
    personVersion: 1,
    statementVersion: "ml-v1",
    validFrom,
    validUntil,
    checkedAt: new Date().toISOString(),
  };
}

function denyDecision(
  request: MlConsentCheckRequest,
  reason: MlConsentDecision["reason"] = "NO_CONSENT",
): MlConsentDecision {
  return {
    allowed: false,
    reason,
    scope: {
      personId: request.personId,
      branchId: request.branchId,
      enrollmentId: request.enrollmentId,
      classId: request.classId,
      modelKey: request.modelKey,
      purpose: request.purpose,
    },
    grantEventId: null,
    latestEventId: null,
    scopeSeq: 0,
    headDigest: null,
    personVersion: 1,
    statementVersion: null,
    validFrom: null,
    validUntil: null,
    checkedAt: new Date().toISOString(),
  };
}

describe("M5 inference-time governance gate", () => {
  it("short-circuits when mode is off without calling verifier or predictor", async () => {
    const artifact = await makeArtifact();
    const verifier = vi.fn<MlConsentVerifier>();
    const predict = vi.fn(() => "model");
    const result = await runAuthorizedModel({
      mode: "off",
      dataset: "synthetic",
      scope,
      artifact,
      verifier,
      input: "secret-input",
      fallback: () => "baseline",
      predict,
      accept: () => true,
    });
    expect(result).toBe("baseline");
    expect(verifier).not.toHaveBeenCalled();
    expect(predict).not.toHaveBeenCalled();
  });

  it("falls back when consent is missing (default not consented) and never invokes predictor", async () => {
    const artifact = await makeArtifact();
    const observe = vi.fn<(e: MlGovernanceObservation) => void>();
    const predict = vi.fn(() => "model");
    const verifier = vi.fn<MlConsentVerifier>(async req => denyDecision(req, "NO_CONSENT"));
    const result = await runAuthorizedModel({
      mode: "on",
      dataset: "synthetic",
      scope,
      artifact,
      verifier,
      input: "user-private-text",
      fallback: () => "baseline",
      predict,
      accept: () => true,
      observe,
    });
    expect(result).toBe("baseline");
    expect(verifier).toHaveBeenCalledTimes(1);
    expect(verifier.mock.calls[0][0].purpose).toBe("ML_PERSONALIZED_INFERENCE");
    expect(predict).not.toHaveBeenCalled();
    expect(observe).toHaveBeenCalledWith(expect.objectContaining({ outcome: "denied", reason: "NO_CONSENT" }));
    expect(JSON.stringify(observe.mock.calls)).not.toMatch(/user-private-text|baseline/);
  });

  it("allows authorized on-mode inference and rechecks pinned grant/head before returning", async () => {
    const artifact = await makeArtifact();
    const verifier = vi.fn<MlConsentVerifier>(async req => allowDecision(req));
    const result = await runAuthorizedModel({
      mode: "on",
      dataset: "synthetic",
      scope,
      artifact,
      verifier,
      input: "ok",
      fallback: () => "baseline",
      predict: (_input, weights) => weights.label,
      accept: () => true,
    });
    expect(result).toBe("model-output");
    expect(verifier).toHaveBeenCalledTimes(2);
    expect(verifier.mock.calls[1][0]).toMatchObject({
      purpose: "ML_PERSONALIZED_INFERENCE",
      expectedGrantEventId: id(100),
      expectedScopeSeq: 1,
      expectedHeadDigest: digest("head-1"),
    });
  });

  it("discards prediction when consent is revoked mid-flight (TOCTOU)", async () => {
    const artifact = await makeArtifact();
    let calls = 0;
    const observe = vi.fn<(e: MlGovernanceObservation) => void>();
    const verifier = vi.fn<MlConsentVerifier>(async req => {
      calls++;
      return calls === 1 ? allowDecision(req) : denyDecision(req, "REVOKED");
    });
    const result = await runAuthorizedModel({
      mode: "on",
      dataset: "synthetic",
      scope,
      artifact,
      verifier,
      input: "sensitive",
      fallback: () => "safe-fallback",
      predict: () => "must-be-discarded",
      accept: () => true,
      observe,
    });
    expect(result).toBe("safe-fallback");
    expect(observe).toHaveBeenCalledWith(expect.objectContaining({ outcome: "denied", reason: "REVOKED" }));
  });

  it("rechecks pinned consent before deferred shadow execution", async () => {
    const artifact = await makeArtifact();
    let calls = 0;
    const predict = vi.fn(() => "shadow-prediction");
    const observe = vi.fn<(e: MlGovernanceObservation) => void>();
    const verifier = vi.fn<MlConsentVerifier>(async req => {
      calls++;
      return calls === 1 ? allowDecision(req) : denyDecision(req, "REVOKED");
    });
    const result = await runAuthorizedModel({
      mode: "shadow",
      dataset: "synthetic",
      scope,
      artifact,
      verifier,
      input: "sensitive",
      fallback: () => "baseline",
      predict,
      accept: () => true,
      observe,
    });
    expect(result).toBe("baseline");
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(verifier).toHaveBeenCalledTimes(2);
    expect(predict).not.toHaveBeenCalled();
    expect(observe).toHaveBeenCalledWith(expect.objectContaining({ mode: "shadow", outcome: "denied", reason: "REVOKED" }));
  });

  it("rejects mismatched scope echo, replayed stale grant/head, and expired decisions", async () => {
    const artifact = await makeArtifact();
    const mismatchVerifier: MlConsentVerifier = async req => ({
      ...allowDecision(req),
      scope: { ...req, classId: id(999) },
    });
    expect(
      await runAuthorizedModel({
        mode: "on",
        dataset: "synthetic",
        scope,
        artifact,
        verifier: mismatchVerifier,
        input: "x",
        fallback: () => "baseline",
        predict: () => "bad",
        accept: () => true,
      }),
    ).toBe("baseline");

    const replayVerifier: MlConsentVerifier = async req =>
      req.expectedGrantEventId ? allowDecision(req, id(200), 2, digest("head-2")) : allowDecision(req);
    const observe = vi.fn<(e: MlGovernanceObservation) => void>();
    expect(
      await runAuthorizedModel({
        mode: "on",
        dataset: "synthetic",
        scope,
        artifact,
        verifier: replayVerifier,
        input: "x",
        fallback: () => "baseline",
        predict: () => "bad",
        accept: () => true,
        observe,
      }),
    ).toBe("baseline");
    expect(observe).toHaveBeenCalledWith(expect.objectContaining({ reason: "REPLAY_STALE_GRANT" }));

    const expiredVerifier: MlConsentVerifier = async req => ({
      ...allowDecision(req),
      validUntil: "2026-02-01T00:00:00.000Z",
    });
    expect(
      await runAuthorizedModel({
        mode: "on",
        dataset: "synthetic",
        scope,
        artifact,
        verifier: expiredVerifier,
        input: "x",
        fallback: () => "baseline",
        predict: () => "bad",
        accept: () => true,
      }),
    ).toBe("baseline");
  });

  it("falls back for invalid, mismatched, quarantined, or live-gated artifacts", async () => {
    const wrongModel = await makeArtifact({ modelName: "nlu" });
    const allow = vi.fn<MlConsentVerifier>(async req => allowDecision(req));
    expect(
      await runAuthorizedModel({
        mode: "on",
        dataset: "synthetic",
        scope,
        artifact: wrongModel,
        verifier: allow,
        input: "x",
        fallback: () => "baseline",
        predict: () => "bad",
        accept: () => true,
      }),
    ).toBe("baseline");
    expect(allow).not.toHaveBeenCalled();

    const valid = await makeArtifact();
    expect(
      await runAuthorizedModel({
        mode: "on",
        dataset: "synthetic",
        scope,
        artifact: valid,
        isArtifactAllowed: () => false,
        verifier: allow,
        input: "x",
        fallback: () => "baseline",
        predict: () => "bad",
        accept: () => true,
      }),
    ).toBe("baseline");

    const liveArtifact = await makeArtifact({ dataset: "live" });
    expect(
      await runAuthorizedModel({
        mode: "on",
        dataset: "live",
        liveEnabled: false,
        scope,
        artifact: liveArtifact,
        verifier: allow,
        input: "x",
        fallback: () => "baseline",
        predict: () => "bad",
        accept: () => true,
      }),
    ).toBe("baseline");
    expect(allow).not.toHaveBeenCalled();
  });

  it("fails closed on HTTP verifier errors, short secret, or invalid CRM URL", async () => {
    const badSecret = createHttpMlConsentVerifier({ crmUrl: "http://127.0.0.1:4005", secret: "short" });
    const d1 = await badSecret({ ...scope, purpose: "ML_PERSONALIZED_INFERENCE" });
    expect(d1).toMatchObject({ allowed: false, reason: "CONSENT_SERVICE_UNAVAILABLE" });

    const badUrl = createHttpMlConsentVerifier({ crmUrl: "ftp://invalid", secret: SECRET });
    const d2 = await badUrl({ ...scope, purpose: "ML_PERSONALIZED_INFERENCE" });
    expect(d2).toMatchObject({ allowed: false, reason: "CONSENT_SERVICE_UNAVAILABLE" });

    const failingFetch = vi.fn<typeof fetch>(async () => {
      throw new Error("network down");
    });
    const verifier = createHttpMlConsentVerifier({
      crmUrl: "http://127.0.0.1:4005",
      secret: SECRET,
      fetchImpl: failingFetch,
    });
    const d3 = await verifier({ ...scope, purpose: "ML_PERSONALIZED_INFERENCE" });
    expect(d3).toMatchObject({ allowed: false, reason: "CONSENT_SERVICE_UNAVAILABLE" });

    const okFetch = vi.fn<typeof fetch>(async () =>
      Response.json({ data: allowDecision({ ...scope, purpose: "ML_PERSONALIZED_INFERENCE" }) }),
    );
    const okVerifier = createHttpMlConsentVerifier({
      crmUrl: "http://127.0.0.1:4005",
      secret: SECRET,
      fetchImpl: okFetch,
    });
    const d4 = await okVerifier({ ...scope, purpose: "ML_PERSONALIZED_INFERENCE" });
    expect(d4.allowed).toBe(true);
    expect(okFetch).toHaveBeenCalledWith(
      "http://127.0.0.1:4005/internal/crm/ml-consents/check",
      expect.objectContaining({
        method: "POST",
        redirect: "error",
      }),
    );
  });

  it("enforces independent data collection, training, export, and cohort lineage permissions", async () => {
    const granted = new Set<string>(["ML_MODEL_TRAINING"]);
    const verifier: MlConsentVerifier = async req =>
      granted.has(req.purpose) ? allowDecision(req) : denyDecision(req, "NO_CONSENT");

    expect((await authorizeModelTraining(scope, verifier)).allowed).toBe(true);
    expect((await authorizeDataCollection(scope, verifier)).allowed).toBe(false);
    expect((await authorizeTrainingExport(scope, verifier)).allowed).toBe(false);

    // Training consent alone MUST NOT authorize inference.
    const artifact = await makeArtifact();
    expect(
      await runAuthorizedModel({
        mode: "on",
        dataset: "synthetic",
        scope,
        artifact,
        verifier,
        input: "x",
        fallback: () => "baseline",
        predict: () => "bad",
        accept: () => true,
      }),
    ).toBe("baseline");

    granted.add("ML_DATA_COLLECTION");
    expect((await authorizeTrainingExport(scope, verifier)).allowed).toBe(true);

    const lineageOk = await verifyTrainingCohortLineage(
      [{ ...scope, grantEventId: id(100), scopeSeq: 1, headDigest: digest("head-1") }],
      verifier,
    );
    expect(lineageOk).toEqual({ allowed: true });

    const lineageStale = await verifyTrainingCohortLineage(
      [{ ...scope, grantEventId: id(100), scopeSeq: 1, headDigest: digest("wrong-head") }],
      verifier,
    );
    expect(lineageStale).toEqual({ allowed: false, failedIndex: 0, reason: "REPLAY_STALE_HEAD" });
  });

  it("falls back cleanly on timeout and predictor error without leaking error text", async () => {
    const artifact = await makeArtifact();
    const observe = vi.fn<(e: MlGovernanceObservation) => void>();
    const verifier: MlConsentVerifier = async req => allowDecision(req);

    expect(
      await runAuthorizedModel({
        mode: "on",
        dataset: "synthetic",
        scope,
        artifact,
        verifier,
        timeoutMs: 3,
        input: "x",
        fallback: () => "baseline",
        predict: () => new Promise<string>(() => {}),
        accept: () => true,
        observe,
      }),
    ).toBe("baseline");

    expect(
      await runAuthorizedModel({
        mode: "on",
        dataset: "synthetic",
        scope,
        artifact,
        verifier,
        input: "x",
        fallback: () => "baseline",
        predict: () => {
          throw new Error("secret-stack");
        },
        accept: () => true,
        observe,
      }),
    ).toBe("baseline");

    expect(observe.mock.calls.map(([e]) => e.outcome)).toEqual(["timeout", "error"]);
    expect(JSON.stringify(observe.mock.calls)).not.toContain("secret-stack");
  });
});

it("generic M5 prediction and data authority are fixture-only until actual live owner proof", async () => {
  const artifact=await makeArtifact(), verifier=vi.fn(async (req:MlConsentCheckRequest)=>allowDecision(req)),predict=vi.fn(()=>"bad");
  vi.stubEnv("NODE_ENV","production");
  try {
    expect(await runAuthorizedModel({mode:"on",scope,dataset:"synthetic",liveEnabled:true,artifact,verifier,input:{},fallback:()=>"rules",predict,accept:()=>true})).toBe("rules");
    expect((await authorizeTrainingExport(scope,verifier)).allowed).toBe(false);
    expect(verifier).not.toHaveBeenCalled();expect(predict).not.toHaveBeenCalled();
  } finally {vi.unstubAllEnvs();}
});