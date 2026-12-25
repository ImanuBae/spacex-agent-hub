import { afterEach, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { createPublicCatalogNluBeta } from "./advisor-nlu.js";
import { createPinnedPublicCatalogNluBeta } from "./advisor-nlu-real.js";
import { createLocalAdvisor } from "./local-advisor.js";
import { createConversationApp } from "./app.js";
import type { Pool } from "pg";

const question = "Bắt đầu từ số không thì nên học Python theo lộ trình nào?";
const path = process.env.M1_SYNTHETIC_ARTIFACT_DIR;
const branch = randomUUID();
const signal = new AbortController().signal;
const baseline = createLocalAdvisor("", "http://catalog.local", "", "");
const offer = { courseId: randomUUID(), courseName: "Python A", packageId: randomUUID(), packageName: "Basic",
  sessionCount: 5, priceVnd: 350000, reason: "Synthetic only", sellable: true, learning: { skills: ["Python"] } };
const rejected = [question + " Tên tôi là An", question + " 0901234567", "email@example.test " + question,
  "không " + question, question.replace("Python", "Python hoặc SQL"), question.replace("Python", "tên riêng bất kỳ"),
  question.replace("Python", "Python @demo"), question.replace("?", "")];
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("runs a canonical public constant only, rejects arbitrary text before the scorer", () => {
  const predict = vi.fn(() => null);
  const beta = createPublicCatalogNluBeta(predict);
  for (const text of rejected) expect(beta.suggest(text)).toBeUndefined();
  expect(predict).not.toHaveBeenCalled();
  beta.suggest(question.toUpperCase().normalize("NFD"));
  expect(predict).toHaveBeenCalledExactlyOnceWith(question);
});

it("explicit server flag and exact artifact path are mandatory", async () => {
  vi.stubEnv("NODE_ENV", "production");
  expect(await createPinnedPublicCatalogNluBeta(false, path)).toBeUndefined();
  expect(await createPinnedPublicCatalogNluBeta(true)).toBeUndefined();
  expect(await createPinnedPublicCatalogNluBeta(true, "missing-artifact")).toBeUndefined();
});

it.skipIf(!path)("actual pinned production-mode scorer asks an owner-verified first-turn confirmation, never selects an offer", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const beta = await createPinnedPublicCatalogNluBeta(true, path);
  expect(beta).toBeDefined();
  expect(beta?.suggest(question)).toBe("Python");
  const advisor = createLocalAdvisor("", "http://catalog.local", "", "", undefined, beta);
  const post = vi.fn().mockResolvedValueOnce(Response.json({data:[offer]}));
  vi.stubGlobal("fetch", post);
  const actual = await advisor([{text:question}],branch,signal,true);
  expect(actual).toEqual({text:"Bạn muốn học Python? Hãy nhắn “Mình muốn học Python” để xác nhận.",sources:[]});
  expect(post).toHaveBeenCalledTimes(1);
  expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({branchId:branch,query:"python",candidates:48});
});

it.skipIf(!path)("unknown owner evidence, outage, further turns, refusals and handoff retain baseline", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const beta = await createPinnedPublicCatalogNluBeta(true, path);
  expect(beta).toBeDefined();
  const advisor = createLocalAdvisor("", "http://catalog.local", "", "", undefined, beta);
  const ordinary = await baseline([{text:question}],branch,signal);
  const post = vi.fn().mockResolvedValueOnce(Response.json({data:[{...offer,learning:{skills:["Other"]}}]}))
    .mockResolvedValueOnce(Response.json({data:[{...offer,sellable:false}]})).mockRejectedValueOnce(Error("unavailable"));
  vi.stubGlobal("fetch", post);
  for (let i=0;i<3;i++) expect(await advisor([{text:question}],branch,signal,true)).toEqual(ordinary);
  expect(post).toHaveBeenCalledTimes(3);
  for (const text of ["xin gap nhan vien", "toi muon hoan tien", "khong muon gap nhan vien"])
    expect(await advisor([{text}],branch,signal)).toEqual(await baseline([{text}],branch,signal));
  // A multi-turn thread may contain prior personal data; beta is not invoked.
  const watch = vi.fn(beta!.suggest);
  const multi = createLocalAdvisor("", "http://catalog.local", "", "", undefined, {suggest:watch});
    await multi([{text:"xin chao"},{text:question}],branch,signal,true);
  expect(watch).not.toHaveBeenCalled();
  // A truncated/expired read may show one turn. Only the persisted owner bit
  // establishes that it is *really* the first inbound, not the visible length.
  expect(await multi([{text:question}],branch,signal)).toEqual(ordinary);
  expect(await multi([{text:question}],branch,signal,false)).toEqual(ordinary);
  expect(watch).not.toHaveBeenCalled();
});
it.each([
  { name:"first", enabled:true, first:true, fenced:"none", allow:true, write:true },
  { name:"historical", enabled:true, first:false, fenced:"none", allow:false, write:true },
  { name:"session and conversation branch mismatch", enabled:true, first:false, fenced:"none", allow:false, write:true },
  { name:"flag off", enabled:false, first:true, fenced:"none", allow:false, write:true },
  { name:"new inbound before commit", enabled:true, first:true, fenced:"version", allow:true, write:false },
  { name:"session revoked before commit", enabled:true, first:true, fenced:"session", allow:true, write:false },
])("worker uses a persisted-first owner bit and existing transaction fence: $name", async ({enabled,first,fenced,allow,write}) => {
  // This exercises the actual worker with a fixture DB contract, not a real PG execution.
  const abort = new AbortController(), id=randomUUID(), sid=randomUUID();
  const select = vi.fn().mockResolvedValueOnce({rows:[{id,version:2,branch_id:branch,session_id:sid,first_public_inbound:first}]})
    .mockResolvedValueOnce({rows:[{direction:"IN",text:question}]});
  const clientQuery = vi.fn(async (sql:string) => {
    if (sql.startsWith("SELECT id FROM chat_sessions")) return {rowCount:fenced === "session" ? 0 : 1};
    if (sql.startsWith("SELECT * FROM conversations")) return {rows:[{id,version:fenced === "version" ? 3 : 2,
      local_reply_pending:true,mode:"AI",owner_id:null,erased_at:null}]};
    return {rowCount:1};
  });
  const pool={query:select,connect:vi.fn(async()=>({query:clientQuery,release:vi.fn()}))} as unknown as Pool;
  const reply=vi.fn(async()=>({text:"Confirmation only",sources:[]}));
  vi.useFakeTimers();
  try {
    createConversationApp(pool,{secret:"test-only-secret-32-bytes-abcdefgh",issuer:"test",audience:"test",identityUrl:"http://unused.invalid"},{
      branchId:branch,bridgeUrl:"http://unused.invalid",sourceClientId:"fixture",sourceClientSecret:"fixture",
      localAI:{model:"catalog",signal:abort.signal,reply,publicCatalogBeta:enabled},
    });
    await vi.advanceTimersByTimeAsync(500);
    const ownerSql=select.mock.calls[0][0] as string;
    expect(ownerSql).toContain("$2::boolean AND v.watermark=1 AND s.branch_id=v.branch_id");
    expect(ownerSql).toContain("count(*)=1 AND bool_and(m.sender='GUEST' AND m.conversation_version=v.version)");
    expect(ownerSql).toContain("FROM chat_messages m WHERE m.conversation_id=v.id AND m.direction='IN'");
    expect(ownerSql).not.toContain("created_at");
    expect(ownerSql).toContain("JOIN chat_sessions s ON s.id=v.session_id");
    expect(select.mock.calls[0][1]).toEqual([[],enabled]);
    expect(reply).toHaveBeenCalledExactlyOnceWith([{text:question,previous:undefined}],branch,abort.signal,allow);
    const sqls=clientQuery.mock.calls.map(c=>c[0]);
    expect(sqls.some(s=>s.startsWith("INSERT INTO chat_messages"))).toBe(write);
    expect(sqls.some(s=>s.startsWith("SELECT id FROM chat_sessions") && s.includes("FOR UPDATE"))).toBe(true);
    if(fenced!=="session") expect(sqls.some(s=>s.startsWith("SELECT * FROM conversations") && s.includes("FOR UPDATE"))).toBe(true);
  } finally { abort.abort();vi.useRealTimers(); }
});