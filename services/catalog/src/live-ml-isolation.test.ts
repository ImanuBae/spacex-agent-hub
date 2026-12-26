import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createModelRuntimeTracker } from "@spacex/ml-runtime";
import { studyGuidance } from "./study-guidance.js";
import type { State } from "./study-days.js";
import type { LiveCatalogModels } from "./live-ml.js";
import { rerank, type OfferRanker } from "./offer-ranker.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function makeState(): State {
  const courseId = randomUUID();
  const lessonId = randomUUID();
  const enrollmentId = randomUUID();
  const classId = randomUUID();
  const branchId = randomUUID();
  const learnerId = randomUUID();
  return {
    account: randomUUID(),
    today: "2026-12-25",
    plan: {
      id: randomUUID(),
      version: 2,
      paused: false,
      next: "2026-12-26",
      targets: {},
      grants: [],
      settings: {
        courseIds: [courseId],
        goal: "PY-01",
        known: [],
        days: [1, 2, 3, 4, 5],
        limit: 2,
        start: "2026-12-18",
        reminder: "20:00",
      },
    },
    courses: [
      {
        id: courseId,
        code: "PY-01",
        name: "Python Cơ bản",
        version: 1,
        grant: { courseId, learnerId, enrollmentId, classId, branchId },
        lessons: [{ id: lessonId, title: "Biến và kiểu dữ liệu", done: false, skills: ["python.condition"] }],
        videoSeconds: new Map([[lessonId, 600]]),
      },
    ],
    days: [
      {
        day: "2026-12-25",
        version: 2,
        closed: false,
        paused: false,
        items: [{ id: randomUUID(), courseId, curriculum: 1, enrollmentId, classId, branchId, lessonId, done: false, kind: "lesson" }],
      },
    ],
  } as unknown as State;
}

function makeLiveModels(overrides: Partial<LiveCatalogModels> = {}): LiveCatalogModels {
  const loadedMeta = { version: "1.0.0", sha256: "b".repeat(64), dataset: "synthetic" as const, schemaVersion: "v1" };
  const m2Tracker = createModelRuntimeTracker("knowledge-tracing", "on");
  const m3aTracker = createModelRuntimeTracker("duration-estimator", "on");
  const m3bTracker = createModelRuntimeTracker("pace-reminder-bandit", "on");
  const m4Tracker = createModelRuntimeTracker("course-ranker", "on");
  m2Tracker.setArtifactLoaded(loadedMeta);
  m3aTracker.setArtifactLoaded(loadedMeta);
  m3bTracker.setArtifactLoaded(loadedMeta);
  m4Tracker.setArtifactLoaded(loadedMeta);
  return {
    m2Tracker,
    m3aTracker,
    m3bTracker,
    m4Tracker,
    crmUrl: "http://crm.local",
    mlConsentSecret: "x".repeat(32),
    m2Score: () => ({ mastery: 0.62, ability: 0.3, observations: 2 }),
    m3aScore: () => 900,
    m3bScore: () => ({ reward: 1, completionRate: 0.8, uniqueLessons: 2, hideRate: 0.05 }),
    statusSnapshots: () => [m2Tracker.snapshot(), m3aTracker.snapshot(), m3bTracker.snapshot(), m4Tracker.snapshot()],
    ...overrides,
  };
}

const fakePool = {
  query: vi.fn(async (sql: string, args: unknown[] = []) => {
    if (sql.includes("FROM study_events")) {
      return {
        rows: [
          {
            received_at: new Date("2026-12-24T10:00:00.000Z"),
            payload: {
              quizId:"python-practice",version:1,renderRevision:"a".repeat(64),attempt:randomUUID(),
              m2Evidence:{scope:JSON.parse(String(args[2])),receipt:"fixture-only"},
              questions: [
                { id:"q1",skill: "python.condition", correct: true },
                { id:"q2",skill: "python.condition", correct: false },
              ],
            },
          },
        ],
      };
    }
    return { rows: [] };
  }),
} as unknown as Pool;

describe("Live ML per-model auto-fallback isolation", () => {
  it("isolates M2 inference failure so M3a remains ON and computes estimatedMinutes", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { allowed: true } })));
    const models = makeLiveModels({
      m2Score: () => { throw new Error("boom"); },
      m2HistoryAuthority:{
        resolve:async scope=>({...scope,edition:1}),
        verify:async grade=>grade.m2Evidence.receipt==="fixture-only" ? [0,1] : undefined,
        targetIndex:()=>0,
      },
    });
    const guidance = await studyGuidance(makeState(), undefined, "due", undefined, models, fakePool);
    expect(guidance?.review).toBeUndefined();
    expect(guidance?.workload.estimatedMinutes).toBe(15);
    expect(models.m2Tracker.snapshot()).toMatchObject({ effectiveStatus: "on", errors: 1, modelApplied: 0, lastOutcome: "error" });
    expect(models.m3aTracker.snapshot()).toMatchObject({ effectiveStatus: "on", errors: 0, modelApplied: 1, lastOutcome: "applied" });
    expect(models.m3bTracker.snapshot()).toMatchObject({ effectiveStatus: "on", errors: 0, ineligibleData: 1 });
  });

  it("denies M2/M3a/M3b cleanly when learner has not consented", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { allowed: false, reason: "NO_CONSENT" } })));
    const models = makeLiveModels();
    const guidance = await studyGuidance(makeState(), undefined, "due", undefined, models, fakePool);
    expect(guidance?.workload.videoMinutes).toBe(10);
    expect(guidance?.workload.estimatedMinutes).toBeUndefined();
    expect(models.m2Tracker.snapshot()).toMatchObject({ deniedNoConsent: 1, modelApplied: 0, lastFallbackReason: "NO_CONSENT" });
    expect(models.m3aTracker.snapshot()).toMatchObject({ deniedNoConsent: 1, modelApplied: 0, lastFallbackReason: "NO_CONSENT" });
    expect(models.m3bTracker.snapshot()).toMatchObject({ deniedNoConsent: 1, modelApplied: 0, lastFallbackReason: "NO_CONSENT" });
  });

  it("allows M4 production ranker to rerank tail and fall back on exception", () => {
    vi.stubEnv("NODE_ENV", "production");
    const branchId = randomUUID();
    const m4Tracker = createModelRuntimeTracker("course-ranker", "on");
    m4Tracker.setArtifactLoaded({ version: "1.0.0", sha256: "c".repeat(64), dataset: "synthetic", schemaVersion: "dev-catalog-lexical-v1" });
    const offers = [300000, 600000, 900000].map(priceVnd => ({
      courseId: randomUUID(), packageId: randomUUID(), priceVnd, sellable: true, deliveryModes: ["online"],
    }));
    const fields = offers.map((o, i) => ({
      courseId: o.courseId, packageId: o.packageId, branch_ids: [branchId],
      keyword_score: "15", title_hits: "1", exact_title: i === 0, exact_label: false,
      exact_meta: false, exact_field: false, exact_title_length: i === 0 ? 6 : 0,
    }));
    const ranker: OfferRanker = {
      dataset: "synthetic",
      mode: "on",
      allowProduction: true,
      tracker: m4Tracker,
      eligibility: scope => ({ ...scope, available: true, scheduleFits: true, funnelReady: true }),
      score: f => f[3],
    };
    const ranked = rerank(offers, fields, { branchId, query: "lap trinh", candidates: 48 }, ranker);
    expect(ranked).toEqual([offers[0], offers[2], offers[1]]);
    expect(m4Tracker.snapshot()).toMatchObject({ modelApplied: 1, errors: 0 });

    const broken = rerank(offers, fields, { branchId, query: "lap trinh", candidates: 48 }, {
      ...ranker,
      score: () => { throw new Error("m4 failure"); },
    });
    expect(broken).toBe(offers);
    expect(m4Tracker.snapshot()).toMatchObject({ modelApplied: 1, errors: 1, effectiveStatus: "on" });
  });
});
