import { createHash } from "node:crypto";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StudyGrant } from "@spacex/contracts";
import {
  loadJsonArtifact,
  type MlConsentCheckRequest,
  type MlConsentDecision,
  type MlConsentVerifier,
  type MlGovernanceObservation,
} from "@spacex/ml-runtime";
import {
  authorizeCatalogDataCollection,
  authorizeCatalogTraining,
  authorizeCatalogTrainingExport,
  getCatalogMlGovernanceStatus,
  readCatalogModelMode,
  resolveCatalogLearnerScope,
  runCatalogAuthorizedModel,
  type CatalogModelKey,
} from "./ml-governance.js";

const id = (n: number) => `60000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const accountId = id(1);
const learnerId = id(2);
const otherLearnerId = id(3);
const branchId = id(10);
const courseId = id(20);
const enrollmentId = id(30);
const classId = id(40);
const head = createHash("sha256").update("catalog-head").digest("hex");
const grant: StudyGrant = {
  courseId,
  enrollmentId,
  classId,
  branchId,
  expiresAt: "2027-12-31T00:00:00.000Z",
};

function makePool(options: { erased?: boolean; learners?: string[] } = {}) {
  return {
    query: vi.fn(async (sql: string) => {
      if (sql.includes("study_erased_accounts")) {
        return { rows: options.erased ? [{ "?column?": 1 }] : [], rowCount: options.erased ? 1 : 0 };
      }
      if (sql.includes("study_account_links")) {
        const learners = options.learners ?? [learnerId];
        return { rows: learners.map(learner_id => ({ learner_id })), rowCount: learners.length };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    }),
  };
}

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "spacex-cat-ml-"));
});
afterEach(async () => {
  for (const file of ["manifest.json", "weights.json"]) {
    await unlink(join(dir, file)).catch(e => { if (e.code !== "ENOENT") throw e; });
  }
  await rmdir(dir);
});

async function makeArtifact(modelKey: CatalogModelKey, dataset: "synthetic" | "live" = "synthetic") {
  const bytes = Buffer.from(`{"model":"${modelKey}"}`);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  await writeFile(join(dir, "manifest.json"), JSON.stringify({
    modelName: modelKey,
    version: "1.0.0-synth",
    dataset,
    trainedAt: "2026-12-01T00:00:00Z",
    sha256,
    featureSchemaVersion: `${modelKey}-v1`,
    runtime: "json-weights",
    metrics: { score: 0.9 },
    thresholds: { minConfidence: 0.7 },
  }));
  await writeFile(join(dir, "weights.json"), bytes);
  return loadJsonArtifact(
    dir,
    { modelName: modelKey, dataset, featureSchemaVersion: `${modelKey}-v1` },
    value => value as { model: string },
  );
}

const allow = (req: MlConsentCheckRequest, grantEventId = id(90)): MlConsentDecision => ({
  allowed: true,
  scope: {
    personId: req.personId,
    branchId: req.branchId,
    enrollmentId: req.enrollmentId,
    classId: req.classId,
    modelKey: req.modelKey,
    purpose: req.purpose,
  },
  grantEventId,
  latestEventId: grantEventId,
  scopeSeq: 1,
  headDigest: head,
  personVersion: 1,
  statementVersion: "ml-v1",
  validFrom: "2026-01-01T00:00:00.000Z",
  validUntil: "2027-12-31T00:00:00.000Z",
  checkedAt: new Date().toISOString(),
});

const deny = (req: MlConsentCheckRequest, reason: MlConsentDecision["reason"] = "NO_CONSENT"): MlConsentDecision => ({
  allowed: false,
  reason,
  scope: {
    personId: req.personId,
    branchId: req.branchId,
    enrollmentId: req.enrollmentId,
    classId: req.classId,
    modelKey: req.modelKey,
    purpose: req.purpose,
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
});

describe("Catalog M5 governance (M2, M3a, M3b, M4)", () => {
  it("defaults all 4 Catalog models to off", () => {
    for (const modelKey of ["knowledge-tracing", "duration-estimator", "pace-reminder-bandit", "course-ranker"] as const) {
      expect(readCatalogModelMode(modelKey, {})).toBe("off");
    }
    const status = getCatalogMlGovernanceStatus({});
    expect(status["knowledge-tracing"]).toEqual({ mode: "off", liveConsentAuthority: false });
  });

  it("blocks erased accounts and missing/ambiguous study_account_links or expired cohorts", async () => {
    const erased = await resolveCatalogLearnerScope(makePool({ erased: true }), {
      accountId, grant, modelKey: "knowledge-tracing",
    });
    expect(erased).toEqual({ ok: false, reason: "SUBJECT_ERASED" });

    const missing = await resolveCatalogLearnerScope(makePool({ learners: [] }), {
      accountId, grant, modelKey: "knowledge-tracing",
    });
    expect(missing).toEqual({ ok: false, reason: "IDENTITY_UNVERIFIED" });

    const ambiguous = await resolveCatalogLearnerScope(makePool({ learners: [learnerId, otherLearnerId] }), {
      accountId, grant, modelKey: "knowledge-tracing",
    });
    expect(ambiguous).toEqual({ ok: false, reason: "IDENTITY_UNVERIFIED" });

    const expired = await resolveCatalogLearnerScope(makePool(), {
      accountId, grant: { ...grant, expiresAt: "2025-01-01T00:00:00.000Z" }, modelKey: "knowledge-tracing",
    });
    expect(expired).toEqual({ ok: false, reason: "COHORT_UNVERIFIED" });
  });

  it("gates all 4 Catalog models independently with revocation, replay, and artifact checks", async () => {
    const models: CatalogModelKey[] = [
      "knowledge-tracing",
      "duration-estimator",
      "pace-reminder-bandit",
      "course-ranker",
    ];
    for (const modelKey of models) {
      const artifact = await makeArtifact(modelKey);
      const pool = makePool();
      const verifier: MlConsentVerifier = async req =>
        req.modelKey === modelKey && req.purpose === "ML_PERSONALIZED_INFERENCE"
          ? allow(req)
          : deny(req);

      const allowedOut = await runCatalogAuthorizedModel({
        pool, accountId, grant, modelKey, mode: "on", dataset: "synthetic",
        artifact, verifier, input: {}, fallback: () => "rule", predict: (_i, w) => w.model, accept: () => true,
      });
      expect(allowedOut).toBe(modelKey);

      // Different class denied
      const wrongClass = await runCatalogAuthorizedModel({
        pool, accountId, grant: { ...grant, classId: id(999) }, modelKey, mode: "on", dataset: "synthetic",
        artifact, verifier: async req => req.classId === classId ? allow(req) : deny(req),
        input: {}, fallback: () => "rule", predict: (_i, w) => w.model, accept: () => true,
      });
      expect(wrongClass).toBe("rule");

      // Mid-flight revocation discards prediction
      let n = 0;
      const observe = vi.fn<(e: MlGovernanceObservation) => void>();
      const revokedOut = await runCatalogAuthorizedModel({
        pool, accountId, grant, modelKey, mode: "on", dataset: "synthetic",
        artifact, verifier: async req => (++n === 1 ? allow(req) : deny(req, "REVOKED")),
        input: {}, fallback: () => "rule", predict: (_i, w) => w.model, accept: () => true, observe,
      });
      expect(revokedOut).toBe("rule");
      expect(observe).toHaveBeenCalledWith(expect.objectContaining({ outcome: "denied", reason: "REVOKED" }));

      // Quarantined artifact falls back
      const quarantined = await runCatalogAuthorizedModel({
        pool, accountId, grant, modelKey, mode: "on", dataset: "synthetic",
        artifact, isArtifactAllowed: () => false, verifier,
        input: {}, fallback: () => "rule", predict: (_i, w) => w.model, accept: () => true,
      });
      expect(quarantined).toBe("rule");
    }
  });

  it("checks independent data collection and model training permissions in Catalog", async () => {
    const pool = makePool();
    const granted = new Set<string>(["ML_DATA_COLLECTION"]);
    const verifier: MlConsentVerifier = async req =>
      granted.has(req.purpose) ? allow(req) : deny(req);

    expect((await authorizeCatalogDataCollection(pool, accountId, grant, "duration-estimator", verifier)).allowed).toBe(true);
    expect((await authorizeCatalogTraining(pool, accountId, grant, "duration-estimator", verifier)).allowed).toBe(false);
    expect((await authorizeCatalogTrainingExport(pool, accountId, grant, "duration-estimator", verifier)).allowed).toBe(false);

    granted.add("ML_MODEL_TRAINING");
    expect((await authorizeCatalogTrainingExport(pool, accountId, grant, "duration-estimator", verifier)).allowed).toBe(true);
  });
});

it("production denies even a caller-supplied exact-looking grant and always-allow verifier before reads or predictions", async () => {
  const artifact = await makeArtifact("knowledge-tracing");
  const pool=makePool(), verifier=vi.fn(async (req:MlConsentCheckRequest)=>allow(req)), predict=vi.fn(()=>"bad");
  vi.stubEnv("NODE_ENV","production");
  try {
    expect(await runCatalogAuthorizedModel({pool,accountId,grant,modelKey:"knowledge-tracing",mode:"on",dataset:"synthetic",liveEnabled:true,
      artifact,verifier,input:{},fallback:()=>"rules",predict,accept:()=>true})).toBe("rules");
    expect((await authorizeCatalogTrainingExport(pool,accountId,grant,"knowledge-tracing",verifier)).allowed).toBe(false);
    expect(pool.query).not.toHaveBeenCalled();expect(verifier).not.toHaveBeenCalled();expect(predict).not.toHaveBeenCalled();
    expect(getCatalogMlGovernanceStatus({CRM_URL:"https://fixture.invalid",ML_CONSENT_SECRET:"fixture",ML_MODE_KNOWLEDGE_TRACING:"on"})["knowledge-tracing"]).toEqual({mode:"off",liveConsentAuthority:false});
  } finally {vi.unstubAllEnvs();}
});