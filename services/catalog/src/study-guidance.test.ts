import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool } from "pg";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { compileSyntheticKnowledgeTracing, compileSyntheticPaceScorer, compileSyntheticDurationSecondsArtifact,
  loadJsonArtifact, createModelRuntimeTracker, type ModelName } from "@spacex/ml-runtime";
import type { StudyDay, StudyView } from "@spacex/contracts";
import { POST } from "../../../apps/admin-portal/app/api/student-library/route";
import { authenticatedFetch, gatewayFetch } from "../../../apps/admin-portal/lib/server-session";
import { createApp } from "./app.js";
import { registerLearningRoutes } from "./learning.js";
import { localTime, shift } from "./study-schedule.js";
import type { StudyModels } from "./study-guidance.js";
import type { LiveCatalogModels } from "./live-ml.js";

vi.mock("../../../apps/admin-portal/lib/server-session", () => ({
  authenticatedFetch: vi.fn(), gatewayFetch: vi.fn(),
  checkOrigin: (r: Request) => r.headers.get("origin") === new URL(r.url).origin,
  apiError: (status: number) => new Response(null, { status }),
}));

const account = randomUUID(), planId = randomUUID(), courseId = randomUUID(), enrollmentId = randomUUID();
const branchId = randomUUID(), classId = randomUUID(), lessonId = randomUUID(), packageId = randomUUID();
const skill = "python.list.index", questionId = "synthetic-python.list.index-1";
const today = localTime().slice(0, 10), secret = randomUUID(), origin = "https://portal.test";
const grant = { courseId, enrollmentId, branchId, classId };
const scope = { account, ...grant, planId, version: 2, curriculum: 3 };
const rule = { source: "rule", version: 2, kind: "review", review: { courseId, lessonId: "lists", skill } };
const base = {
  review: { ...rule.review, source: "rule" },
  workload: { remainingLessons: 1, videoMinutes: 3 },
  pace: { validDays: 5, planned: 5, done: 5, source: "rule" },
};

// Temporary, hash-checked artifacts, deliberately not installed in any service.
async function artifact<T>(modelName: ModelName, schema: string, weights: object, metrics: object, compile: (v: unknown) => T) {
  const dir = await mkdtemp(join(tmpdir(), "study-guidance-"));
  try {
    const bytes = JSON.stringify({ dataset: "synthetic", schema, seed: 42, ...weights });
    const expected = { modelName, dataset: "synthetic", featureSchemaVersion: schema } as const;
    await writeFile(join(dir, "weights.json"), bytes);
    await writeFile(join(dir, "manifest.json"), JSON.stringify({
      ...expected, version: "synthetic-1", trainedAt: "2026-01-01T00:00:00Z", runtime: "json-weights",
      sha256: createHash("sha256").update(bytes).digest("hex"), metrics, thresholds: modelName === "duration-estimator" ? { minRelativeMaeGain: .2 } : { review: .55 },
    }));
    return await loadJsonArtifact(dir, expected, compile);
  } finally { await rm(dir, { recursive: true }); }
}

async function models(good = true): Promise<StudyModels> {
  const row = Array(15).fill(0);
  row[9] = 2; // prefer 08:00
  return { ...scope, dataset: "synthetic",
    m2: { mode: "on", lessonId: "lists", skill, questionId,
      history: [1,2].map(day => ({ questionId, correct: false, at: "2020-01-0" + day + "T00:00:00Z" })),
      artifact: await artifact("knowledge-tracing", "m2-offline-exploration-v1", {
        bkt: { [skill]: { initial: .4, learn: .15, slip: .1, guess: .2, fit_log_likelihood: -1 } },
        rasch_item_difficulty: { [questionId]: 0 },
      }, { auc: good ? .8 : .5, brier: .15, baselineBrier: .2 }, compileSyntheticKnowledgeTracing) },
    m3a: { mode: "on", lessons: new Map([[lessonId, { words: 100, attachments: 1, difficulty: 1 }]]),
      artifact: await artifact("duration-estimator", "m3a-offline-duration-v1", {
        label_unit_seconds: 600, feature_order: ["video_seconds","video_available","text_words","attachments","difficulty","skill_count","past_active_seconds","past_available"],
        model: { objective: "huber", num_class: 1, num_tree_per_iteration: 1, average_output: false, max_feature_idx: 7,
          feature_names: Array.from({length:8},(_,i)=>"Column_"+i),
          tree_info: [{tree_index:0,num_cat:0,tree_structure:{leaf_value:.7}}] },
      }, { auditPairedMaeMinutes: good ? 70 : 90, auditPairedMeanMaeMinutes: 100, auditPairedRelativeGain: good ? .3 : .1 }, compileSyntheticDurationSecondsArtifact) },
    m3b: { mode: "on", artifact: await artifact("pace-reminder-bandit", "m3b-offline-logistic-v1",
      { weights: [row,row,Array(15).fill(0),Array(15).fill(0)] },
      { ipsGain: .1, drGain: .1, hideDelta: good ? 0 : .1, uniqueDelta: 0 }, compileSyntheticPaceScorer) },
  };
}

function scenario() {
  const days: StudyDay[] = Array.from({length:6}, (_,i) => ({
    day: shift(today, -i), closed: i > 0, paused: false, version: 2, extra: [], cumulative: {},
    items: [{ ...grant, curriculum: 3, id: randomUUID(), lessonId, done: i > 0, kind: "new" }],
  }));
  return { role: "student", active: true, account, enrolled: true, erased: false, days, dataset: "synthetic",
    version: 2, learnerId: undefined as string | undefined, paused: false, reminder: "20:00" as string|null, choice: "", video: 180, review: rule as {source:string; version:number; kind:string; review?:typeof rule.review; limit?:number}, calls: [] as string[] };
}

let s: ReturnType<typeof scenario>;
let close: () => Promise<void>;

// Exercise the real Portal handler, loopback HTTP, Catalog auth, lock, advance, suggestion,
// reminder and schedule. Only the identity/gateway responses and the SQL client are doubles.
async function start(model?: StudyModels, liveModels?: LiveCatalogModels) {
  const query = async (sql: string, args: unknown[] = []) => {
    s.calls.push(sql);
    const rows = (...values: unknown[]) => ({ rows: structuredClone(values), rowCount: values.length });
    if (["BEGIN","COMMIT","ROLLBACK"].includes(sql)) return rows();
    if (args[0] !== account) throw Error("foreign account");
    if (sql.includes("pg_advisory_xact_lock")) return rows();
    if (sql.includes("FROM study_erased_accounts")) return s.erased ? rows({}) : rows();
    if (sql.includes("FROM study_plans")) return rows({ id: planId, dataset: s.dataset, grants: [grant], next: shift(today),
      version: s.version, paused: s.paused, targets: {}, settings: { courseIds: [courseId], start: shift(today,-10),
        deadline: shift(today,20), limit: 2, goal: "DEMO-PYTHON", known: [], weekdays: [0,1,2,3,4,5,6], reminder: s.reminder } });
    if (sql.includes("FROM courses s")) return rows({ id: courseId, code: "DEMO-PYTHON", name: "Practice", version: 3,
      progress: { lessons: { lists: {completed:true} } }, modules: [{ published:true, lessons: [
        { id: lessonId, title: "Practice", published:true, materials:[{kind:"video",published:true,durationSeconds:s.video}] },
      ] }] });
    if (sql.includes("FROM study_reviews")) return rows();
    if (sql.includes("FROM study_days")) return rows(...s.days.map(result=>({result})));
    if (sql.includes("UPDATE study_plans SET next_day") || sql.includes("INSERT INTO study_days") ||
        sql.includes("UPDATE study_suggestions SET status='expired'")) return rows();
    if (sql.includes("SELECT seq,coalesce")) return rows({seq:1,start:shift(today,-10)});
    if (sql.includes("SELECT id,suggestion,plan_version")) return rows({id:randomUUID(),suggestion:s.review,plan_version:s.review.version});
    if (sql.includes("SELECT id,decided_at")) return rows();
    if (sql.includes("SELECT 1 FROM study_suggestions")) return rows({});
    if (sql.includes("payload->>'choice' AS choice")) return s.choice ? rows({kind:"response",choice:s.choice}) : rows();
    throw Error("Unexpected SQL");
  };
  const pool = { connect: async () => ({query,release(){}}) } as unknown as Pool;
  const app = createApp("catalog", app => {
    registerLearningRoutes(app,pool,secret,model,liveModels);
    if (liveModels) app.post("/internal/crm/ml-consents/check", (_req,res) => res.json({data:{allowed:true}}));
  });
  const server = app.listen(0,"127.0.0.1");
  await new Promise<void>(resolve => server.once("listening",resolve));
  close = () => new Promise(resolve => server.close(()=>resolve()));
  const url = "http://127.0.0.1:"+(server.address() as AddressInfo).port;
  vi.stubEnv("CATALOG_URL",url);
  if (liveModels) liveModels.crmUrl=url;
}

beforeEach(() => {
  s = scenario();
  vi.stubEnv("CATALOG_LEARNING_SECRET",secret);
  vi.stubEnv("STUDENT_COURSE_GRANTS","{}");
  vi.mocked(authenticatedFetch).mockImplementation(async path => {
    if (path === "/api/v1/auth/me") return Response.json({data:{id:s.account,role:s.role,active:s.active}});
    if (path === "/api/v1/auth/learner") return new Response(null,{status:404});
    if (path === "/api/v1/student/enrollments") return Response.json({data:s.enrolled ? [{
      id:enrollmentId, branchId, learnerId:s.learnerId, currentEntitlement:{packageId,classId,state:"ACTIVE"}, snapshot:{},
    }] : []});
    throw Error("Unexpected endpoint");
  });
  vi.mocked(gatewayFetch).mockImplementation(async()=>Response.json({data:[{courseId,packageId,courseCode:"DEMO-PYTHON",courseName:"Practice"}]}));
});
afterEach(async () => { await close?.(); vi.unstubAllEnvs(); vi.resetAllMocks(); });
const request = (command:object={kind:"view"}, site=origin) => POST(new Request(origin+"/api/student-library?study",{
  method:"POST",headers:{origin:site},body:JSON.stringify(command),
}));
async function view(): Promise<StudyView> {
  const response = await request();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  return (await response.json()).data;
}

it("serves current rule, published video and scoped completion totals with models absent", async () => {
  await start();
  expect((await view()).guidance).toEqual(base);
  s.video = 0;
  s.days[1].items[0].enrollmentId = randomUUID();
  expect((await view()).guidance).toEqual({...base, workload:{remainingLessons:1},pace:{...base.pace,validDays:4,planned:4,done:4}});
  s.days[0].items[0].curriculum++;
  expect((await view()).guidance).toBeUndefined();
});

it("runs all three verified synthetic scorers inside the student view without changing plan or reminders", async () => {
  await start(await models());
  const result = await view();
  expect(result.guidance).toMatchObject({ review:{source:"model",skill,mastery:expect.any(Number)},
    workload:{remainingLessons:1,videoMinutes:3,estimatedMinutes:7}, suggestedReminder:"08:00" });
  expect(result.settings?.reminder).toBe("20:00");
  expect(result.suggestion).toMatchObject(rule);
  expect(JSON.stringify(result)).not.toMatch(/synthetic-python|weights|history|artifact|brier/);
  expect(s.calls.some(sql=>/INSERT INTO study_events|SET version=|SET settings=|INSERT INTO study_plans/.test(sql))).toBe(false);
  s.choice="hide"; expect((await view()).guidance?.suggestedReminder).toBeUndefined();
  s.choice="later"; expect((await view()).guidance?.suggestedReminder).toBeUndefined();
  s.choice=""; s.reminder=null; expect((await view()).guidance?.suggestedReminder).toBeUndefined();
  s.reminder="20:00"; s.days.pop(); expect((await view()).guidance?.suggestedReminder).toBeUndefined();
});

it("never accepts caller scope, ML switches, foreign origins, staff, inactive users or absent service auth", async () => {
  await start(await models());
  for (const extra of [{accountId:account},{grants:[]},{dataset:"synthetic"},{mode:"on"},{consent:true}])
    expect((await request({kind:"view",...extra})).status).toBe(400);
  expect((await request({kind:"view"},"https://foreign.test")).status).toBe(403);
  s.role="teacher"; expect((await request()).status).toBe(403);
  s.role="student"; s.active=false; expect((await request()).status).toBe(403);
  expect((await fetch(process.env.CATALOG_URL+"/internal/study/"+account,{method:"POST"})).status).toBe(403);
  expect(s.calls).toHaveLength(0);
});

it("fails closed for live data, stale plan, wrong owner, revoked access, erasure and stale changes", async () => {
  const m = await models(); await start(m);
  s.dataset="live"; expect((await view()).guidance).toEqual(base);
  s.dataset="synthetic"; m.account=randomUUID(); expect((await view()).guidance).toEqual(base);
  m.account=account; m.version++; expect((await view()).guidance).toEqual(base);
  m.version--; m.enrollmentId=randomUUID(); expect((await view()).guidance).toEqual(base);
  m.enrollmentId=enrollmentId; s.paused=true; expect((await view()).guidance).toBeUndefined();
  s.paused=false; s.enrolled=false; expect((await view()).guidance).toBeUndefined();
  s.enrolled=true; expect((await request({kind:"notification",version:0,reminder:"08:00"})).status).toBe(409);
  s.erased=true; expect((await request()).status).toBe(403);
});

it("retains fallback for failed quality gates", async () => {
  await start(await models(false));
  expect((await view()).guidance).toEqual(base);
});
it("isolates malformed features, disabled modes, and missing verified artifacts", async () => {
  const m = await models(); await start(m);
  m.m2!.history.reverse(); m.m3a!.lessons.clear(); m.m3b!.mode="off";
  expect((await view()).guidance).toEqual(base);
  m.m2!.mode="off"; m.m3a!.mode="off"; m.m3b!.mode="on";
  Object.assign(m.m3b!, {artifact:{}});
  expect((await view()).guidance).toEqual(base);
});

it("never surfaces synthetic results in production or shadow, even with verified weights", async () => {
  const m = await models(); await start(m);
  vi.stubEnv("NODE_ENV","production");
  expect((await view()).guidance).toEqual(base);
  vi.stubEnv("NODE_ENV","test");
  m.m2!.mode="shadow"; m.m3a!.mode="shadow"; m.m3b!.mode="shadow";
  expect((await view()).guidance).toEqual(base);
  await new Promise(resolve=>setImmediate(resolve));
  expect(s.calls.some(sql=>sql.includes("INSERT INTO study_events"))).toBe(false);
});

it("keeps decisions with the student and does not relabel admin or stale suggestions", async () => {
  await start(await models());
  s.review = {kind:"pace", source:"rule", version:2, limit:3};
  const result = await view();
  expect(result.guidance?.pace).toEqual({...base.pace,source:"model",suggestedLimit:3});
  expect(result.settings?.limit).toBe(2);
  expect(result.suggestion).toMatchObject(s.review);
  s.review = {...s.review, source:"admin"};
  expect((await view()).guidance?.pace).toEqual(base.pace);
  s.review = {...rule,version:1};
  expect((await view()).guidance?.review).toBeUndefined();
  s.review = {...rule,review:{...rule.review,courseId:randomUUID()}};
  expect((await view()).guidance?.review).toBeUndefined();
  expect(s.calls.some(sql=>/UPDATE study_suggestions SET status=\$3|INSERT INTO study_reviews/.test(sql))).toBe(false);
});

it("real Portal-to-Catalog HTTP M2 request preserves rule grade view even when CRM allows but run authority is absent", async () => {
  s.learnerId = randomUUID();
  const m2Tracker=createModelRuntimeTracker("knowledge-tracing","on");
  m2Tracker.setArtifactLoaded({version:"test",sha256:"a".repeat(64),dataset:"synthetic",schemaVersion:"v1"});
  const m2Score=vi.fn(()=>({mastery:.7,ability:0,observations:2}));
  const m3aTracker=createModelRuntimeTracker("duration-estimator","off"),m3bTracker=createModelRuntimeTracker("pace-reminder-bandit","off"),m4Tracker=createModelRuntimeTracker("course-ranker","off");
  const liveModels:LiveCatalogModels={m2Tracker,m2Score,m3aTracker,m3bTracker,m4Tracker,crmUrl:"https://consent.example.test",mlConsentSecret:"synthetic",statusSnapshots:()=>[]};
  const originalFetch=globalThis.fetch;
  vi.stubGlobal("fetch", ((input, init) => String(input).startsWith("https://consent.example.test/")
    ? Promise.resolve(Response.json({data:{allowed:true}})) : originalFetch(input, init)) as typeof fetch);
  await start(undefined,liveModels);
  expect((await view()).guidance).toEqual(base);
  expect(m2Score).not.toHaveBeenCalled();
  expect(m2Tracker.snapshot()).toMatchObject({lastFallbackReason:"M2_RUN_OR_QUESTION_MAPPING_UNVERIFIED"});
  expect(s.calls.some(sql=>sql.includes("m2Evidence"))).toBe(false);
});
