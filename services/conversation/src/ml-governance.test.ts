import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { MlConsentCheckInput, MlConsentDecision } from "@spacex/contracts";
import {
  authorizeConversationDataCollection,
  authorizeConversationTraining,
  authorizeConversationTrainingExport,
  guestSessionConsentGrantsMl,
  readConversationNluMode,
  runConversationAuthorizedNlu,
  type ConversationMlConsentVerifier,
  type ConversationMlObservation,
  type NluArtifactMetadata,
} from "./ml-governance.js";

const id = (n: number) => `70000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const conversationId = id(1);
const personId = id(2);
const branchId = id(3);
const enrollmentId = id(4);
const classId = id(5);
const scope = { personId, branchId, enrollmentId, classId };
const head = createHash("sha256").update("conv-head").digest("hex");
const artifact: NluArtifactMetadata = {
  modelName: "nlu",
  version: "1.0.0-synth",
  dataset: "synthetic",
  sha256: createHash("sha256").update("nlu-weights").digest("hex"),
  featureSchemaVersion: "nlu-1a-v1",
};

function makePool(row?: { branch_id?: string; erased_at?: string | null; revoked_at?: string | null; active?: boolean }) {
  return {
    query: vi.fn(async () => ({
      rows: row === undefined ? [] : [{
        branch_id: row.branch_id ?? branchId,
        erased_at: row.erased_at ?? null,
        revoked_at: row.revoked_at ?? null,
        active: row.active ?? true,
      }],
    })),
  };
}

const allow = (req: MlConsentCheckInput, grantEventId = id(90)): MlConsentDecision => ({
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
  statementVersion: "ml-nlu-v1",
  validFrom: "2026-01-01T00:00:00.000Z",
  validUntil: "2027-12-31T00:00:00.000Z",
  checkedAt: new Date().toISOString(),
});

const deny = (req: MlConsentCheckInput, reason: MlConsentDecision["reason"] = "NO_CONSENT"): MlConsentDecision => ({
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

describe("Conversation M5 governance (M1 NLU)", () => {
  it("defaults to off and never treats guest web-chat consent as ML consent", async () => {
    expect(readConversationNluMode({})).toBe("off");
    expect(guestSessionConsentGrantsMl()).toBe(false);

    const predict = vi.fn(() => "nlu-output");
    const guestResult = await runConversationAuthorizedNlu({
      pool: makePool({}),
      conversationId,
      mode: "on",
      dataset: "synthetic",
      scope: undefined,
      artifact,
      verifier: async req => allow(req),
      fallback: () => "rule-advisor",
      predict,
      accept: () => true,
    });
    expect(guestResult).toBe("rule-advisor");
    expect(predict).not.toHaveBeenCalled();
  });

  it("blocks erased conversations, revoked/expired sessions, and cross-branch scope", async () => {
    const verifier: ConversationMlConsentVerifier = async req => allow(req);
    const predict = vi.fn(() => "bad");
    for (const row of [
      { erased_at: "2026-12-01T00:00:00.000Z" },
      { revoked_at: "2026-12-01T00:00:00.000Z" },
      { active: false },
      { branch_id: id(999) },
    ]) {
      const out = await runConversationAuthorizedNlu({
        pool: makePool(row),
        conversationId,
        mode: "on",
        dataset: "synthetic",
        scope,
        artifact,
        verifier,
        fallback: () => "rule-advisor",
        predict,
        accept: () => true,
      });
      expect(out).toBe("rule-advisor");
    }
    expect(predict).not.toHaveBeenCalled();
  });

  it("allows exact scoped inference, rechecks pinned grant/head in on and deferred shadow, and rejects replays", async () => {
    const verifier = vi.fn<ConversationMlConsentVerifier>(async req => allow(req));
    const ok = await runConversationAuthorizedNlu({
      pool: makePool({}),
      conversationId,
      mode: "on",
      dataset: "synthetic",
      scope,
      artifact,
      verifier,
      fallback: () => "rule-advisor",
      predict: () => "nlu-result",
      accept: () => true,
    });
    expect(ok).toBe("nlu-result");
    expect(verifier).toHaveBeenCalledTimes(2);
    expect(verifier.mock.calls[1][0]).toMatchObject({
      expectedGrantEventId: id(90),
      expectedScopeSeq: 1,
      expectedHeadDigest: head,
    });

    // Mid-flight revocation discards on-mode prediction
    let calls = 0;
    const observe = vi.fn<(e: ConversationMlObservation) => void>();
    const revoked = await runConversationAuthorizedNlu({
      pool: makePool({}),
      conversationId,
      mode: "on",
      dataset: "synthetic",
      scope,
      artifact,
      verifier: async req => (++calls === 1 ? allow(req) : deny(req, "REVOKED")),
      fallback: () => "rule-advisor",
      predict: () => "must-discard",
      accept: () => true,
      observe,
    });
    expect(revoked).toBe("rule-advisor");
    expect(observe).toHaveBeenCalledWith(expect.objectContaining({ outcome: "denied", reason: "REVOKED" }));

    // Deferred shadow revocation prevents predict
    let sCalls = 0;
    const shadowPredict = vi.fn(() => "shadow");
    const shadowOut = await runConversationAuthorizedNlu({
      pool: makePool({}),
      conversationId,
      mode: "shadow",
      dataset: "synthetic",
      scope,
      artifact,
      verifier: async req => (++sCalls === 1 ? allow(req) : deny(req, "REVOKED")),
      fallback: () => "rule-advisor",
      predict: shadowPredict,
      accept: () => true,
    });
    expect(shadowOut).toBe("rule-advisor");
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(shadowPredict).not.toHaveBeenCalled();

    // Replay of stale grant denied
    let rCalls = 0;
    const replay = await runConversationAuthorizedNlu({
      pool: makePool({}),
      conversationId,
      mode: "on",
      dataset: "synthetic",
      scope,
      artifact,
      verifier: async req => (++rCalls === 1 ? allow(req, id(90)) : allow(req, id(91))),
      fallback: () => "rule-advisor",
      predict: () => "bad",
      accept: () => true,
    });
    expect(replay).toBe("rule-advisor");
  });

  it("falls back for invalid, quarantined, or live-gated artifacts", async () => {
    const verifier: ConversationMlConsentVerifier = async req => allow(req);
    const badSha: NluArtifactMetadata = { ...artifact, sha256: "bad" };
    expect(
      await runConversationAuthorizedNlu({
        pool: makePool({}), conversationId, mode: "on", dataset: "synthetic", scope,
        artifact: badSha, verifier, fallback: () => "rule", predict: () => "bad", accept: () => true,
      }),
    ).toBe("rule");

    expect(
      await runConversationAuthorizedNlu({
        pool: makePool({}), conversationId, mode: "on", dataset: "synthetic", scope,
        artifact, isArtifactAllowed: () => false, verifier, fallback: () => "rule", predict: () => "bad", accept: () => true,
      }),
    ).toBe("rule");

    expect(
      await runConversationAuthorizedNlu({
        pool: makePool({}), conversationId, mode: "on", dataset: "live", liveEnabled: false, scope,
        artifact: { ...artifact, dataset: "live" }, verifier, fallback: () => "rule", predict: () => "bad", accept: () => true,
      }),
    ).toBe("rule");
  });

  it("enforces independent data collection and training permissions in Conversation", async () => {
    const pool = makePool({});
    const granted = new Set<string>(["ML_MODEL_TRAINING"]);
    const verifier: ConversationMlConsentVerifier = async req =>
      granted.has(req.purpose) ? allow(req) : deny(req);

    expect((await authorizeConversationTraining(pool, conversationId, scope, verifier)).allowed).toBe(true);
    expect((await authorizeConversationDataCollection(pool, conversationId, scope, verifier)).allowed).toBe(false);
    expect((await authorizeConversationTrainingExport(pool, conversationId, scope, verifier)).allowed).toBe(false);

    granted.add("ML_DATA_COLLECTION");
    expect((await authorizeConversationTrainingExport(pool, conversationId, scope, verifier)).allowed).toBe(true);
  });
});

it("production refuses same-branch guest plus somebody else's exact-looking cohort/consent", async () => {
  const pool=makePool({}), verifier=vi.fn(async (req:MlConsentCheckInput)=>allow(req)),predict=vi.fn(()=>"bad");
  vi.stubEnv("NODE_ENV","production");
  try {
    expect(await runConversationAuthorizedNlu({pool,conversationId,mode:"on",dataset:"synthetic",liveEnabled:true,scope,artifact,verifier,
      fallback:()=>"rules",predict,accept:()=>true})).toBe("rules");
    expect((await authorizeConversationTrainingExport(pool,conversationId,scope,verifier)).allowed).toBe(false);
    expect(pool.query).not.toHaveBeenCalled();expect(verifier).not.toHaveBeenCalled();expect(predict).not.toHaveBeenCalled();
  } finally {vi.unstubAllEnvs();}
});