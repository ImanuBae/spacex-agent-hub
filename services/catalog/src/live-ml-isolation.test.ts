import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createModelRuntimeTracker } from "@spacex/ml-runtime";
import { studyGuidance } from "./study-guidance.js";
import type { State } from "./study-days.js";
import { completionHour, loadLearnerQuizHistoryForM2, loadLiveCatalogModels, type LiveCatalogModels } from "./live-ml.js";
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
        lessons: [
          { id: randomUUID(), title: "Rẽ nhánh", done: true, skills: ["python.condition"] },
          { id: lessonId, title: "Biến và kiểu dữ liệu", done: false, skills: ["python.condition"] },
        ],
        videoSeconds: new Map([[lessonId, 600]]), lessonMeta:new Map([[lessonId,{words:71,links:3,difficulty:1}]]),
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
    if (sql.includes("WITH completions")) return { rows: [{ hour: 20, days: 3 }] };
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
  const pilot = process.env.ML_PILOT_ARTIFACT_DIR;
  const shadow = process.env.ML_QUALITY_ARTIFACT_DIR;
  it.skipIf(!pilot || !shadow)("loads the promoted weights only and returns guidance for the completed lesson", async () => {
    const load = (root: string) => loadLiveCatalogModels({
      ML_ARTIFACT_DIR_M2: root + "/m2", ML_ARTIFACT_DIR_M3A: root + "/m3a",
      ML_ARTIFACT_DIR_M3B: root + "/m3b", ML_ARTIFACT_DIR_M4: root + "/m4",
      ML_MODE_KNOWLEDGE_TRACING: "on", ML_MODE_DURATION_ESTIMATOR: "on",
      ML_MODE_PACE_REMINDER_BANDIT: "on", ML_MODE_OFFER_RANKER: "on",
      CRM_URL: "http://crm.local", ML_CONSENT_SECRET: "fixture",
    });
    const blocked = await load(shadow!);
    expect(blocked.statusSnapshots().every(s => !s.artifactLoaded)).toBe(true);
    const models = await load(pilot!);
    expect(models.statusSnapshots().every(s => s.effectiveStatus === "on")).toBe(true);
    const state = makeState();
    const course = state.courses[0];
    course.lessonMeta = new Map([[course.lessons[1].id, { words: 71, links: 3, difficulty: 1 }]]);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { allowed: true } })));
    const result = await studyGuidance(state, undefined, "due", undefined, models, fakePool);
    expect(result?.review).toMatchObject({source:"model", lessonId: course.lessons[0].id});
    expect(result?.workload.estimatedMinutes).toBeGreaterThan(0);
    expect(result?.suggestedReminder).toBeUndefined();
    course.lessons[0].done = false;
    expect((await studyGuidance(state, undefined, "due", undefined, models, fakePool))?.review).toBeUndefined();
  });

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

  it("scores three shadow models only after consent and never mutates guidance", async () => {
    const state = makeState();
    const course = state.courses[0];
    course.lessonMeta = new Map([[course.lessons[1].id, { words: 71, links: 3, difficulty: 1 }]]);
    const current = state.days[0];
    state.days = [20,21,22,23,24].map(day => ({
      ...current, closed: true, day: "2026-12-" + day,
      items: current.items.map(item => ({ ...item, id: randomUUID(), done: true })),
    })).concat(current);
    const expected = await studyGuidance(state, undefined, "due");
    const models = makeLiveModels();
    models.m2HistoryAuthority = {
      resolve: async request => ({ ...request, edition: 1 }),
      verify: async grade => grade.m2Evidence.receipt === "fixture-only" ? grade.questions.map((_, i) => i) : undefined,
      targetIndex: () => 0,
    };
    for (const key of ["m2Tracker", "m3aTracker", "m3bTracker"] as const) {
      const tracker = createModelRuntimeTracker(models[key].snapshot().modelName, "shadow");
      tracker.setArtifactLoaded({ version: "shadow", sha256: "c".repeat(64), dataset: "synthetic", schemaVersion: "v1" });
      models[key] = tracker;
    }
    const duration = vi.fn(() => 900);
    models.m3aScore = duration;
    const check = vi.fn(async () => Response.json({ data: { allowed: true } }));
    vi.stubGlobal("fetch", check);
    const result = await studyGuidance(state, undefined, "due", undefined, models, fakePool);
    expect(result).toEqual(expected);
    expect(check).not.toHaveBeenCalled();
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(check).toHaveBeenCalledTimes(3);
    expect(duration).toHaveBeenCalledWith([600,1,71,3,1,1,0,0]);
    expect(result).toEqual(expected);
    for (const t of [models.m2Tracker,models.m3aTracker,models.m3bTracker]) {
      expect(t.snapshot()).toMatchObject({ modelApplied: 0, errors: 0, shadow: { evaluated: 1 } });
    }
    check.mockImplementation(async () => Response.json({ data: { allowed: false } }));
    await studyGuidance(state, undefined, "due", undefined, models, fakePool);
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(duration).toHaveBeenCalledTimes(1);
    expect(models.m2Tracker.snapshot().deniedNoConsent).toBe(1);
  });

  it("requires multiple distinct completion days and a unique leading hour", async () => {
    const query = vi.fn().mockResolvedValueOnce({rows:[{hour:8,days:1}]})
      .mockResolvedValueOnce({rows:[{hour:8,days:2},{hour:20,days:2}]})
      .mockResolvedValueOnce({rows:[{hour:14,days:3},{hour:8,days:2}]});
    const hour = () => completionHour({query} as unknown as Pool, "account", "course", 2, "2026-12-24", ["one","two"]);
    expect(await hour()).toBeNull();
    expect(await hour()).toBeNull();
    expect(await hour()).toBe(14);
    expect(query.mock.calls[2][1]).toEqual(["account","course",2,"2026-12-24",["one","two"]]);
  });

  it("keeps the latest 64 answers in time order within the most recent quiz revision", async () => {
    const scope = { accountId: randomUUID(), courseId: randomUUID(), personId: randomUUID(),
      enrollmentId: randomUUID(), classId: randomUUID(), branchId: randomUUID(), edition: 1, curriculum: 2 };
    const rows = Array.from({length: 5}, (_,i) => ({
      received_at: new Date(Date.UTC(2026, 0, 5-i)),
      payload: { quizId: "python-practice", attempt: randomUUID(),
        m2Evidence: { scope: { ...scope, enrollmentId: i === 3 ? randomUUID() : scope.enrollmentId }, receipt: "fixture-only" },
        version: 2, renderRevision: (i === 1 ? "b" : "a").repeat(64),
        questions: Array.from({length: 32}, (_, q) => ({ id: "q"+q, skill: "python.condition", correct: true })) },
    }));
    const query = vi.fn(async () => ({ rows }));
    const result = await loadLearnerQuizHistoryForM2({ query } as unknown as Pool, scope, {
      resolve: async () => scope,
      verify: async grade => grade.version === 2 && grade.renderRevision === "a".repeat(64) ? grade.questions.map((_, i) => i % 4) : undefined,
      targetIndex: () => 0,
    });
    expect(query).toHaveBeenCalledWith(expect.stringContaining("ORDER BY received_at DESC, seq DESC"), [scope.accountId, scope.courseId, JSON.stringify(scope)]);
    expect(result).toHaveLength(64);
    expect(result[0].at).toEqual(rows[2].received_at.toISOString());
    expect(result[63].skill).toBe("python.condition");
    expect(result[63].at).toEqual(rows[0].received_at.toISOString());
  });

  it("does not apply M2 to a legacy or foreign enrollment receipt", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({data: {allowed: true}})));
    const score = vi.fn(() => ({mastery: .6, ability: .2, observations: 2}));
    const models = makeLiveModels({m2Score: score});
    const pool = {query: async () => ({rows: [{received_at: new Date(),payload: {
      version: 1, renderRevision: "a".repeat(64), questions:[{skill:"python.condition",correct:false},{skill:"python.condition",correct:false}]
    }}]})} as unknown as Pool;
    const result = await studyGuidance(makeState(), undefined, "due", undefined, models, pool);
    expect(score).not.toHaveBeenCalled();
    expect(result?.review).toBeUndefined();
    expect(models.m2Tracker.snapshot()).toMatchObject({modelApplied:0,lastFallbackReason:"M2_RUN_OR_QUESTION_MAPPING_UNVERIFIED"});
    expect(result?.workload.estimatedMinutes).toBe(15);
  });

  it("does not estimate duration without published lesson metadata", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({data:{allowed:true}})));
    const state = makeState(); state.courses[0].lessonMeta = undefined;
    const models = makeLiveModels();
    const result = await studyGuidance(state, undefined, "due", undefined, models, fakePool);
    expect(result?.workload.estimatedMinutes).toBeUndefined();
    expect(models.m3aTracker.snapshot()).toMatchObject({modelApplied:0,lastFallbackReason:"UNPUBLISHED_OR_MISSING_LESSON_METADATA"});
  });

  it("allows M4 production ranker to rerank tail and fall back on exception", () => {
    vi.spyOn(performance, "now").mockReturnValue(0);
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

    const shadow = createModelRuntimeTracker("course-ranker", "shadow");
    shadow.setArtifactLoaded({ version: "shadow", sha256: "c".repeat(64), dataset: "synthetic", schemaVersion: "v2" });
    const unchanged = rerank(offers, fields, { branchId, query: "lap trinh", candidates: 48 }, {
      ...ranker, tracker: shadow, mode: "shadow", catalogOverlap: true,
    });
    expect(unchanged).toBe(offers);
    expect(shadow.snapshot()).toMatchObject({ modelApplied: 0, shadow: { evaluated: 1, changed: 1 } });

    const broken = rerank(offers, fields, { branchId, query: "lap trinh", candidates: 48 }, {
      ...ranker,
      score: () => { throw new Error("m4 failure"); },
    });
    expect(broken).toBe(offers);
    expect(m4Tracker.snapshot()).toMatchObject({ modelApplied: 1, errors: 1, effectiveStatus: "on" });
  });
});
