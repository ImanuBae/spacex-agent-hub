import { describe, expect, it } from "vitest";
import { compileSkillPfa, compileKnowledgeTracingRaschV2, createModelRuntimeTracker } from "./index.js";

describe("createModelRuntimeTracker", () => {
  it("transitions across off, fallback, and on and records honest isolated counters", () => {
    const offTracker = createModelRuntimeTracker("nlu", "off");
    expect(offTracker.snapshot()).toMatchObject({ configuredMode: "off", effectiveStatus: "off", lastFallbackReason: "MODE_OFF" });
    expect(offTracker.canRunLive()).toBe(false);

    const tracker = createModelRuntimeTracker("knowledge-tracing", "on");
    expect(tracker.snapshot()).toMatchObject({ configuredMode: "on", effectiveStatus: "fallback", artifactLoaded: false });
    expect(tracker.canRunLive()).toBe(false);

    tracker.setArtifactFailed("CHECKSUM_MISMATCH");
    expect(tracker.snapshot()).toMatchObject({ effectiveStatus: "fallback", lastFallbackReason: "CHECKSUM_MISMATCH", lastOutcome: "fallback" });

    tracker.setArtifactLoaded({ version: "1.0.0", sha256: "a".repeat(64), dataset: "synthetic", schemaVersion: "m2-rasch-dev-exploration-v2" });
    expect(tracker.canRunLive()).toBe(true);
    expect(tracker.snapshot()).toMatchObject({ effectiveStatus: "on", artifactLoaded: true, lastFallbackReason: null });

    tracker.recordApplied(3.214);
    tracker.recordDenied("NO_CONSENT");
    tracker.recordIneligible("INSUFFICIENT_QUIZ_HISTORY");
    tracker.recordError("INFERENCE_EXCEPTION", 1.5);
    tracker.recordFallback("LOW_CONFIDENCE", 0.8);

    expect(tracker.snapshot()).toMatchObject({
      effectiveStatus: "on",
      invocations: 5,
      modelApplied: 1,
      fallbacks: 4,
      errors: 1,
      deniedNoConsent: 1,
      ineligibleData: 1,
      lastLatencyMs: 0.8,
      lastOutcome: "fallback",
      lastFallbackReason: "LOW_CONFIDENCE",
    });
  });
});

it("PFA separates unseen skills and rejects invalid weights or non-prior events", () => {
  const score = compileSkillPfa({ bias: 0, coefficients: [1,-1,.1,-.1] });
  const at = "2026-12-25T10:00:00Z";
  const history = [{ at: "2026-12-23T10:00:00Z", skill: "sql", correct: true }];
  const sql = score({ targetSkill: "sql", history, at });
  expect(sql.mastery).toBeGreaterThan(score({ targetSkill: "excel", history, at }).mastery);
  expect(() => score({ targetSkill: "sql", history, at: history[0].at })).toThrow();
  expect(() => compileSkillPfa({ bias: 0, coefficients: [1,1,.1,-.1] })).toThrow();
});

describe("compileKnowledgeTracingRaschV2", () => {
  it("computes bounded mastery for prior graded quiz events", () => {
    const skills = ["python.list.index", "python.condition", "python.csv"];
    const item_order = skills.flatMap(skill => [1, 2, 3, 4].map(i => `synthetic-${skill}-${i}`));
    const score = compileKnowledgeTracingRaschV2({
      dataset: "synthetic",
      enable: false,
      schema: "m2-rasch-dev-exploration-v2",
      item_order,
      other_weight: 0.25,
      ridge: 1,
      prior: { gap: -0.05, items: item_order.map((_, i) => -0.2 + i * 0.05), progression: 0.15 },
    });
    const out = score({
      targetSkill: "python.condition",
      at: "2026-12-25T12:00:00.000Z",
      history: [
        { skill: "python.condition", correct: true, at: "2026-12-24T10:00:00.000Z" },
        { skill: "python.list.index", correct: false, at: "2026-12-24T10:05:00.000Z" },
        { skill: "python.condition", correct: true, at: "2026-12-25T10:00:00.000Z" },
      ],
    });
    expect(Number.isFinite(out.mastery)).toBe(true);
    expect(out.mastery).toBeGreaterThanOrEqual(0.01);
    expect(out.mastery).toBeLessThanOrEqual(0.99);
    expect(out.observations).toBe(3);
  });

  it("rejects unmapped skills and keeps simultaneous sibling observations at one time", () => {
    const skills = ["python.list.index", "python.condition", "python.csv"];
    const item_order = skills.flatMap(skill => [1, 2, 3, 4].map(i => "synthetic-" + skill + "-" + i));
    const score = compileKnowledgeTracingRaschV2({
      dataset:"synthetic", enable:false, schema:"m2-rasch-dev-exploration-v2",item_order,
      other_weight:.25,ridge:1,prior:{gap:0,items:item_order.map(()=>0),progression:.15},
    });
    const at="2026-12-25T12:00:00.000Z", prior="2026-12-24T10:00:00.000Z";
    const valid={skill:"python.condition",correct:true,at:prior,questionIndex:0};
    expect(()=>score({targetSkill:"security.data",at,history:[valid]})).toThrow("Unmapped M2 skill");
    expect(()=>score({targetSkill:"python.condition",at,history:[{...valid,skill:"unknown-condition"}]})).toThrow("Unmapped M2 skill");
    const equal=[valid,{...valid,correct:false,questionIndex:1}];
    const result=score({targetSkill:"python.condition",at,history:equal});
    expect(result.observations).toBe(2);
    expect(score({targetSkill:"python.condition",at,history:[...equal].reverse()})).toEqual(result);
  });
});
