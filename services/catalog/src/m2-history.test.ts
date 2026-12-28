import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createModelRuntimeTracker } from "@spacex/ml-runtime";
import { isKnownM2Skill, loadLearnerQuizHistoryForM2, type LiveCatalogModels, type M2HistoryAuthority, type M2QuizProof, type M2RunScope } from "./live-ml.js";
import { studyGuidance } from "./study-guidance.js";
import type { State } from "./study-days.js";

const runB: M2RunScope = { accountId: randomUUID(), courseId: randomUUID(), personId: randomUUID(),
  enrollmentId: randomUUID(), classId: randomUUID(), branchId: randomUUID(), edition: 2, curriculum: 4 };
const runA = { ...runB, enrollmentId: randomUUID(), edition: 1 };
const { edition: _edition, ...request } = runB;
void _edition;
const skill = "python.condition";
const grade = (scope = runB, questions: M2QuizProof["questions"] = [{ id:"q1", skill, correct:true }]) =>
  ({ quizId:"python-practice", version:1, renderRevision:"a".repeat(64), attempt: randomUUID(),
    questions, m2Evidence:{ scope, receipt:"synthetic-only" } });
const when = (i: number) => new Date(Date.UTC(2020,0,1,0,i));
const authority: M2HistoryAuthority = {
  resolve: async () => runB, verify: async g => g.m2Evidence.receipt === "synthetic-only" && g.version === 1 ? g.questions.map((_, i) => i) : undefined,
  targetIndex: s => s === skill ? 0 : undefined,
};
type Row = { payload: unknown; received_at: Date };
const poolWith = (rows: Row[]) => ({ query: vi.fn(async () => ({ rows: [...rows] })) }) as unknown as Pick<Pool,"query">;
afterEach(() => vi.unstubAllGlobals());

it("does not read old data until real run/grade authority is installed", async () => {
  const pool = poolWith([]);
  expect(await loadLearnerQuizHistoryForM2(pool, request)).toEqual([]);
  expect(pool.query).not.toHaveBeenCalled();
  expect(await loadLearnerQuizHistoryForM2(pool, request, { ...authority, resolve:async()=>runA })).toEqual([]);
  expect(pool.query).not.toHaveBeenCalled();
});

it("newest 64 observations, no artificial time increments, rejects legacy/late-old/unknown/invalid-proof", async () => {
  const records = Array.from({length:65}, (_, i) => ({ payload:grade(), received_at:when(i) })).reverse();
  records[0].payload.questions[0].correct = false;
  const pool = poolWith(records);
  const result = await loadLearnerQuizHistoryForM2(pool, request, authority);
  expect(result).toHaveLength(64);
  expect(result[0].at).toBe(when(1).toISOString());
  expect(result.at(-1)).toMatchObject({ at:when(64).toISOString(), correct:false });
  expect(pool.query).toHaveBeenCalledWith(expect.stringMatching(/ORDER BY received_at DESC, seq DESC[\s\S]*LIMIT 65/), [runB.accountId, runB.courseId, JSON.stringify(runB)]);
  const wrong = grade({ ...runB, accountId:randomUUID() });
  const unknown = grade(runB, [{id:"unknown", skill:"rust", correct:true}]);
  const invalid = grade(); invalid.m2Evidence.receipt = "invalid";
  const legacy = { ...grade(), m2Evidence:undefined };
  const valid = grade(runB, [{id:"q1",skill,correct:true},{id:"q2",skill,correct:false}]);
  expect(await loadLearnerQuizHistoryForM2(poolWith([
    { payload:grade(runA), received_at:when(7) },
    { payload:wrong, received_at:when(6) }, { payload:legacy, received_at:when(5) },
    { payload:unknown, received_at:when(4) }, { payload:invalid, received_at:when(3) },
    { payload:valid, received_at:when(2) },
  ]), request, authority)).toEqual([
    {skill,correct:true,at:when(2).toISOString(),questionIndex:0},
    {skill,correct:false,at:when(2).toISOString(),questionIndex:1},
  ]);
});

it("never splits oldest batch at the 64-row/time or 64-observation limit", async () => {
  const rows = Array.from({length:65}, (_, i) => ({payload:grade(), received_at:when(i===0 ? 1 : i)})).reverse();
  expect(await loadLearnerQuizHistoryForM2(poolWith(rows), request, authority)).toHaveLength(63);
  const large = Array.from({length:33},(_, i)=>({payload:grade(runB,[{id:"1",skill,correct:true},{id:"2",skill,correct:false}]),received_at:when(i)})).reverse();
  const result = await loadLearnerQuizHistoryForM2(poolWith(large), request, authority);
  expect(result).toHaveLength(64);
  expect(result[0].at).toBe(when(1).toISOString());
});

function learnerState(): State {
  const today = "2026-01-01", grant = { courseId:runB.courseId, learnerId:runB.personId,
    enrollmentId:runB.enrollmentId, classId:runB.classId, branchId:runB.branchId };
  return { account:runB.accountId, today, plan:{ id:randomUUID(), version:1, paused:false, grants:[grant], targets:{},
    settings:{ courseIds:[runB.courseId], goal:"Python",known:[],start:today,deadline:"2026-01-31",limit:2,weekdays:[0,1,2,3,4,5,6],reminder:null },next:today,dataset:"live" },
    courses:[{ id:runB.courseId, code:"DEMO-PYTHON",name:"Python",version:runB.curriculum, grant,
      lessons:[{id:"loops",title:"Loops",skills:[skill],done:false}] }],
    days:[{day:today, closed:false, paused:false, version:1, extra:[],cumulative:{},items:[{
      ...grant,curriculum:runB.curriculum,id:randomUUID(),lessonId:"loops",done:false,kind:"new"
    }]}] };
}
function live(): LiveCatalogModels {
  const m2Tracker = createModelRuntimeTracker("knowledge-tracing","on");
  // Synthetic tracker spy only: no live artifact loading/permission.
  m2Tracker.setArtifactLoaded({version:"test",sha256:"a".repeat(64),dataset:"synthetic",schemaVersion:"v1"});
  const m2Score = vi.fn(() => ({mastery:.6,ability:0,observations:2}));
  const m3aTracker=createModelRuntimeTracker("duration-estimator","off"),m3bTracker=createModelRuntimeTracker("pace-reminder-bandit","off"),m4Tracker=createModelRuntimeTracker("course-ranker","off");
  return {m2Tracker,m2Score,m3aTracker,m3bTracker,m4Tracker,crmUrl:"https://consent.example.test",mlConsentSecret:"synthetic",statusSnapshots:()=>[]};
}

it.each([true,false])("actual studyGuidance entrypoint retains rules when consent allowed=%s but authority absent", async allowed => {
  const models=live(); const pool=poolWith([]);
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({data:{allowed,reason:"DENIED"}})));
  const baseline=await studyGuidance(learnerState(),undefined,undefined);
  expect(await studyGuidance(learnerState(),undefined,undefined,undefined,models,pool as Pool)).toEqual(baseline);
  expect(pool.query).not.toHaveBeenCalled();
  expect(models.m2Score).not.toHaveBeenCalled();
});

it("missing consent service denies even with synthetic authority configured", async () => {
  const models=live(); models.m2HistoryAuthority=authority; models.crmUrl=undefined;
  const pool=poolWith([]); const fetch=vi.fn();vi.stubGlobal("fetch",fetch);
  const baseline=await studyGuidance(learnerState(),undefined,undefined);
  expect(await studyGuidance(learnerState(),undefined,undefined,undefined,models,pool as Pool)).toEqual(baseline);
  expect(fetch).not.toHaveBeenCalled();expect(pool.query).not.toHaveBeenCalled();expect(models.m2Score).not.toHaveBeenCalled();
});

it("real studyGuidance accepts only test authority and current mapped skill; denied/missing proof never runs score", async () => {
  const models=live(); models.m2HistoryAuthority=authority;
  const pool=poolWith([{payload:grade(),received_at:when(2)},{payload:grade(),received_at:when(1)}]);
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({data:{allowed:true}})));
  const state=learnerState(); state.courses[0].lessons[0].done=true;
  const response=await studyGuidance(state,undefined,undefined,undefined,models,pool as Pool);
  expect(response?.review).toMatchObject({skill,source:"model"});
  expect(models.m2Score).toHaveBeenCalledOnce();
  expect(isKnownM2Skill("python.unknown")).toBe(false);
});

it("keeps the current plan when verified quiz history only maps to an unfinished lesson", async () => {
  const models=live(); models.m2HistoryAuthority=authority;
  const pool=poolWith([{payload:grade(),received_at:when(2)},{payload:grade(),received_at:when(1)}]);
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({data:{allowed:true}})));
  await studyGuidance(learnerState(),undefined,undefined,undefined,models,pool as Pool);
  expect(models.m2Score).not.toHaveBeenCalled();
});

// Optional real-PostgreSQL SQL semantics check: isolated PostgreSQL WASM engine,
// module path is supplied by the developer when available, not a runtime dependency.
const pgliteModule=process.env.M2_TEST_PGLITE_MODULE;
describe.skipIf(!pgliteModule)("M2 scoped history actual PostgreSQL SQL", () => {
  it("excludes A and late A, edition mismatch, foreign account and erased subject; keeps ordinary historical rows", async () => {
    const {PGlite}=await import(/* @vite-ignore */ pgliteModule!);
    const db=new PGlite();
    try {
      await db.exec("CREATE TABLE study_events (account_id UUID,course_id UUID,kind TEXT, payload JSONB,received_at TIMESTAMPTZ,seq BIGINT GENERATED ALWAYS AS IDENTITY); CREATE TABLE study_erased_accounts(account_id UUID PRIMARY KEY);");
      const insert=async(g:ReturnType<typeof grade>, n:number)=>db.query("INSERT INTO study_events(account_id,course_id,kind,payload,received_at) VALUES($1,$2,'quiz',$3::jsonb,$4)",[g.m2Evidence.scope.accountId,g.m2Evidence.scope.courseId,JSON.stringify(g),when(n)]);
      for(let i=0;i<65;i++) await insert(grade(),i);
      await insert(grade(runA),100);await insert(grade({...runB,edition:1}),101);
      await insert(grade({...runB,accountId:randomUUID()}),102);
      await db.query("INSERT INTO study_events(account_id,course_id,kind,payload,received_at) VALUES($1,$2,'quiz',$3::jsonb,$4)",[runB.accountId,runB.courseId,JSON.stringify({questions:[{skill,correct:true}]}),when(103)]);
      const pg=({query: (sql:string, args:unknown[])=>db.query(sql,args)}) as unknown as Pick<Pool,"query">;
      const history=await loadLearnerQuizHistoryForM2(pg,request,authority);
      expect(history).toHaveLength(64);expect(history[0].at).toBe(when(1).toISOString());expect(history.at(-1)?.at).toBe(when(64).toISOString());
      expect((await db.query("SELECT count(*)::int AS n FROM study_events")).rows[0].n).toBe(69);
      await db.query("INSERT INTO study_erased_accounts VALUES($1)",[runB.accountId]);
      expect(await loadLearnerQuizHistoryForM2(pg,request,authority)).toEqual([]);
      expect((await db.query("SELECT count(*)::int AS n FROM study_events")).rows[0].n).toBe(69);
    }finally{await db.close();}
  });
});

