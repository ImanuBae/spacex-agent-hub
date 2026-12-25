import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("./server-session", () => ({
  authenticatedFetch: vi.fn(), gatewayFetch: vi.fn(),
  checkOrigin: (r: Request) => r.headers.get("origin") === new URL(r.url).origin,
  apiError: (status: number, code: string) => Response.json({ error: { code } }, { status }),
}));
vi.mock("./student-lessons", async original => ({
  ...(await original<typeof import("./student-lessons")>()), studentQuiz: vi.fn(),
}));

import { GET, POST } from "../app/api/student-library/route";
import { authenticatedFetch, gatewayFetch } from "./server-session";
import { studentQuiz } from "./student-lessons";

const courseId = "938b5055-126b-4474-a824-ba7bfc96e714";
const packageId = "a38b5055-126b-4474-a824-ba7bfc96e714";
const accountId = "838b5055-126b-4474-a824-ba7bfc96e714";
const attempt = "138b5055-126b-4474-a824-ba7bfc96e714";
const origin = "https://portal.test", url = origin + "/api/student-library?course=DEMO-PYTHON";
const initial = [{ id: "fiction-item", skill: "fiction.skill", prompt: "Fiction question?",
  choices: ["A", "B"], answer: 1, explanation: "Fiction explanation." }];
type Grade = { attempt: string; quizId: string; version: number; renderRevision?: string; questions: { id: string; skill: string; correct: boolean }[] };
type CommittedGrade = Grade & { score: number; total: number };
let mutateReceipt: (grade: CommittedGrade) => unknown;
let bank: typeof initial, writes: Grade[], responseMode: "ok" | "conflict" | "wrongRevision";

beforeEach(() => {
  bank = structuredClone(initial); writes = []; responseMode = "ok"; mutateReceipt = grade => grade;
  vi.stubEnv("CATALOG_LEARNING_SECRET", "synthetic-test-only-secret");
  vi.stubEnv("CATALOG_URL", "http://catalog.test");
  vi.stubEnv("STUDENT_COURSE_GRANTS", "{}");
  vi.mocked(studentQuiz).mockImplementation(() => bank);
  vi.mocked(authenticatedFetch).mockImplementation(async path => {
    if (path === "/api/v1/auth/me") return Response.json({data:{id:accountId,role:"student",active:true}});
    if (path === "/api/v1/auth/learner") return new Response(null,{status:404});
    if (path === "/api/v1/student/enrollments") return Response.json({data:[{
      id:"fiction-enrollment", branchId:"fiction-branch", snapshot:{}, currentEntitlement:{packageId,state:"ACTIVE"},
    }]});
    throw Error("unexpected endpoint");
  });
  // Give each request its own response stream.
  vi.mocked(gatewayFetch).mockImplementation(async () => Response.json({data:[{courseId,packageId,courseCode:"DEMO-PYTHON"}]}));
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    if (input === `http://catalog.test/internal/learning/${courseId}/${accountId}` && init?.method === "GET")
      return Response.json({data:{modules:[],progress:{version:1,lessons:{}}}});
    if (input === `http://catalog.test/internal/learning/${courseId}/${accountId}/quiz` && init?.method === "POST") {
      const grade: Grade = JSON.parse(String(init.body));
      writes.push(grade);
      if (responseMode === "conflict") return new Response(null,{status:409});
      return Response.json({data:mutateReceipt({...grade,score:grade.questions.filter(q=>q.correct).length,total:grade.questions.length,
        ...(responseMode === "wrongRevision" ? {renderRevision:"0".repeat(64)} : {})})});
    }
    throw Error("unexpected catalog call");
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetAllMocks(); });

async function render() {
  const response = await GET(new Request(url));
  expect(response.status).toBe(200);
  const {data} = await response.json();
  expect(data.quiz).toEqual(bank.map(({prompt,choices})=>({prompt,choices})));
  expect(data.quizRevision).toMatch(/^[a-f0-9]{64}$/);
  return data.quizRevision as string;
}
const submit = (revision?: string, answers=[1]) => POST(new Request(url, {method:"POST",headers:{
  origin,"content-type":"application/json","idempotency-key":attempt,
  ...(revision === undefined ? {} : {"x-quiz-revision":revision}),
},body:JSON.stringify(answers)}));

it("binds the exact rendered bank to the attempt without exposing the answer key or raw choice", async () => {
  const revision = await render();
  expect(await render()).toBe(revision);
  const response = await submit(revision);
  expect(response.status).toBe(200);
  expect((await response.json()).data.score).toBe(1);
  expect(writes).toEqual([{attempt,quizId:"python-practice",version:1,renderRevision:revision,
    questions:[{id:"fiction-item",skill:"fiction.skill",correct:true}]}]);
});

it("rejects A-render/B-submit before writing a current-bank grade even when version number is unchanged", async () => {
  const a = await render();
  bank[0] = {...bank[0],choices:["B","A"],answer:0};
  const b = await render();
  expect(b).not.toBe(a);
  const stale = await submit(a);
  expect(stale.status).toBe(409);
  expect((await stale.json()).error.code).toBe("QUIZ_CHANGED");
  expect(writes).toHaveLength(0);
  expect((await submit(b,[0])).status).toBe(200);
  expect(writes[0].renderRevision).toBe(b);
});

it("rejects a changed answer key even when the public presentation is identical", async () => {
  const a = await render();
  bank[0] = {...bank[0],answer:0};
  expect(await render()).not.toBe(a);
  expect((await submit(a)).status).toBe(409);
  expect(writes).toHaveLength(0);
});

it("preserves legacy practice grading but never invents a render witness", async () => {
  expect((await submit()).status).toBe(200);
  expect(writes[0]).not.toHaveProperty("renderRevision");
  expect((await submit("garbage")).status).toBe(409);
  expect(writes).toHaveLength(1);
});

it("propagates the owner conflict and requires the returned revision to bind again", async () => {
  const revision = await render();
  responseMode = "conflict";
  const conflict = await submit(revision);
  expect(conflict.status).toBe(409);
  expect((await conflict.json()).error.code).toBe("QUIZ_ATTEMPT_CONFLICT");
  responseMode = "wrongRevision";
  expect((await submit(revision)).status).toBe(409);
});

it("still provides local practice feedback without a persistence service", async () => {
  vi.stubEnv("CATALOG_LEARNING_SECRET", "");
  const revision = await render();
  expect((await submit(revision)).status).toBe(200);
  expect(writes).toHaveLength(0);
  bank[0] = {...bank[0],choices:["B","A"],answer:0};
  expect((await submit(revision)).status).toBe(409);
});

it("returns feedback only for the exact committed server grade and rejects altered owner echoes", async () => {
  bank.push({ ...bank[0], id: "fiction-item-two", skill: "fiction.other", prompt: "Other fictional question?", answer: 0 });
  const revision = await render();
  const valid = await submit(revision, [1, 1]);
  expect(valid.status).toBe(200);
  expect((await valid.json()).data).toEqual({score:1,feedback:[
    {correct:true,explanation:"Fiction explanation."},{correct:false,explanation:"Fiction explanation."},
  ]});
  const changes: Array<[string,(grade:CommittedGrade)=>unknown]> = [
    ["foreign attempt",g=>({...g,attempt:"238b5055-126b-4474-a824-ba7bfc96e714"})],
    ["foreign quiz",g=>({...g,quizId:"other-quiz"})],
    ["reordered items",g=>({...g,questions:[...g.questions].reverse()})],
    ["duplicate item",g=>({...g,questions:[g.questions[0],g.questions[0]]})],
    ["foreign skill",g=>({...g,questions:[{...g.questions[0],skill:"fiction.wrong"},g.questions[1]]})],
    ["incorrectly recoded grade",g=>({...g,questions:[{...g.questions[0],correct:false},{...g.questions[1],correct:true}]})],
    ["missing item",g=>({...g,questions:g.questions.slice(0,1)})],
    ["wrong score",g=>({...g,score:2})],
    ["wrong total",g=>({...g,total:3})],
    ["nonboolean correctness",g=>({...g,questions:[{...g.questions[0],correct:1},g.questions[1]]})],
    ["extra item data",g=>({...g,questions:[{...g.questions[0],rawAnswer:"forbidden fixture"},g.questions[1]]})],
    ["missing receipt",()=>null],
  ];
  for (const [name,change] of changes) {
    mutateReceipt = change;
    const denied = await submit(revision,[1,1]);
    expect(denied.status,name).toBe(409);
    expect((await denied.json()).error.code,name).toBe("QUIZ_COMMIT_MISMATCH");
  }
  expect(writes.every(g=>g.renderRevision===revision && g.questions.length===2)).toBe(true);
});

it("does not accept a fabricated revision echo for an otherwise valid legacy submission", async () => {
  mutateReceipt = g => ({...g,renderRevision:"a".repeat(64)});
  const denied = await submit();
  expect(denied.status).toBe(409);
  expect((await denied.json()).error.code).toBe("QUIZ_CHANGED");
  expect(writes[0]).not.toHaveProperty("renderRevision");
});
