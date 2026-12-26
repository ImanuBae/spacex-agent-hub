import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, HEAD } from "../app/api/student-library/lesson/sql-video/route";
import { POST } from "../app/api/student-library/lesson/route";
import { SQL_VIDEO_PATH, SQL_VIDEO_ASSET, toStudentLessonView } from "@spacex/contracts/dist/lesson-blocks.js";
import { createLessonBase } from "@spacex/contracts/dist/lesson-base.server.js";
import { studentLessons } from "@spacex/contracts/dist/lesson-source.js";
import { authorizedVideoResponse, loadAsset, parseRange } from "./lesson-sql-video.server";

const cookies=vi.hoisted(()=>({get:vi.fn(()=>({value:"synthetic-session"}))}));
vi.mock("next/headers",()=>({cookies:async()=>cookies}));
// Unit tests invoke handlers directly, outside the Next request context.
vi.mock("next/server", async (load) => ({ ...(await load<typeof import("next/server")>()), connection: vi.fn(async () => {}) }));
const origin="https://school.example",courseCode="DEMO-SQL",lessonId="select",size=SQL_VIDEO_ASSET.size;
const account={id:"10000000-0000-4000-8000-000000000001",active:true,role:"student"};
const enrollmentId="20000000-0000-4000-8000-000000000001";
const releaseId="30000000-0000-4000-8000-000000000001";
const input={courseCode,lessonId,selection:{scope:"manual"}};
const source=studentLessons(courseCode)!.lessons.find(l=>l.id===lessonId)!;
const lesson=toStudentLessonView(createLessonBase(courseCode,source,{source:"legacy"},true).baseSnapshot);
const active=()=>({kind:"lesson",selection:input.selection,lesson,validUntil:new Date(Date.now()+30000).toISOString()});
const fetcher=vi.fn();
function respond(...data:unknown[]){for (const item of data)fetcher.mockResolvedValueOnce(Response.json({data:item}));}
const request=(query:string,headers:Record<string,string>={},method="GET")=>
  new Request(origin+SQL_VIDEO_PATH+"?"+query,{method,headers});
const query=(binding="a".repeat(64))=>"scope=manual&binding="+binding;
async function bind(view=active()){
  respond(account,view);
  const r=await POST(new Request(origin+"/api/student-library/lesson",{method:"POST",headers:{origin,"x-lesson-account":account.id,"content-type":"application/json"},body:JSON.stringify(input)}));
  expect(r.status).toBe(200);
  const data=(await r.json()).data;
  expect(data.sqlVideoBinding).toMatch(/^[0-9a-f]{64}$/);
  return data.sqlVideoBinding as string;
}
beforeEach(()=>{
  vi.stubGlobal("fetch",fetcher);
  for(const [k,v] of Object.entries({LESSON_SQL_VIDEO_ENABLED:"true",LESSON_READ_ENABLED:"true",PORTAL_ORIGIN:origin,
    CATALOG_URL:"https://catalog.example",GATEWAY_URL:"https://gateway.example",LESSON_READ_SECRET:"synthetic-lesson-reader-secret-12345678",
    STUDENT_COURSE_GRANTS:JSON.stringify({[account.id]:[courseCode]})}))vi.stubEnv(k,v);
  vi.stubEnv("LESSON_SQL_VIDEO_DIRECTORY",undefined);
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();fetcher.mockReset();});
function protectedError(response:Response,status:number){
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("cross-origin-resource-policy")).toBe("same-origin");
  for(const h of ["content-type","content-length","accept-ranges","content-range","content-disposition"])
    expect(response.headers.get(h)).toBeNull();
}
it("requires the switch, exact selection and same origin before calling any service",async()=>{
  vi.stubEnv("LESSON_SQL_VIDEO_ENABLED",undefined);protectedError(await GET(request(query())),404);
  vi.stubEnv("LESSON_SQL_VIDEO_ENABLED","true");
  protectedError(await GET(request(query(),{origin:"https://elsewhere.example"})),403);
  protectedError(await GET(request(query(),{"sec-fetch-site":"same-site"})),403);
  for(const value of ["",query()+"&scope=manual",query()+"&path=video",query()+"&enrollmentId="+enrollmentId,query("wrong"),query().replace("manual","enrollment")])
    protectedError(await GET(request(value)),400);
  expect(fetcher).not.toHaveBeenCalled();
});
it("uses configured browser origin despite Next internal host canonicalization",async()=>{
  const internal = "http://localhost:31001" + SQL_VIDEO_PATH;
  const invalid = (headers: Record<string,string> = {}) => new Request(internal,{headers});
  protectedError(await GET(invalid({origin, "sec-fetch-site":"same-origin"})),400);
  protectedError(await GET(invalid()),400);
  protectedError(await GET(invalid({origin:"https://evil.example", "sec-fetch-site":"same-origin"})),403);
  protectedError(await GET(invalid({origin,"sec-fetch-site":"same-site"})),403);
  for(const bad of ["not-an-origin","https://school.example/path","http://school.example","https://school.example/"]) {
    vi.stubEnv("PORTAL_ORIGIN",bad);
    protectedError(await GET(invalid()),403);
  }
  expect(fetcher).not.toHaveBeenCalled();
});
it("denies sessions and stale or expired views without range metadata",async()=>{
  const url=query(await bind());
  for(const status of [401,403,409,503]){
    respond(account);fetcher.mockResolvedValueOnce(new Response(null,{status}));
    protectedError(await GET(request(url,{range:"bytes=999999-"})),status);
  }
  respond(account,{...active(),validUntil:new Date(0).toISOString()});
  protectedError(await GET(request(url)),503);
  respond(account,{...active(),lesson:{...lesson,baseRef:{...lesson.baseRef,contentFingerprint:'a'.repeat(64)}}});
  protectedError(await GET(request(url)),503);
  respond(account,{...active(),lesson:{...lesson,releaseId,revision:2}});
  protectedError(await HEAD(request(url,{},"HEAD")),409);
  respond(account,{...active(),selection:{scope:"enrollment",enrollmentId}});
  protectedError(await GET(request(url)),503);
  const other={...account,id:enrollmentId};
  vi.stubEnv("STUDENT_COURSE_GRANTS",JSON.stringify({[other.id]:[courseCode]}));
  respond(other,active());protectedError(await GET(request(url)),409);
});
it("binds a release revision, rechecks the same session and verifies bytes before parsing Range",async()=>{
  const view={...active(),lesson:{...lesson,releaseId,revision:1}};
  const url=query(await bind(view));
  respond(account,{...view,lesson:{...view.lesson,revision:2}});
  protectedError(await GET(request(url)),409);
  respond(account,view);
  protectedError(await GET(request(url,{range:"bytes=999999-", "sec-fetch-site":"same-origin"})),404);
  const [,init]=fetcher.mock.calls.at(-1)!;
  expect(JSON.parse(init.body)).toEqual({...input,accountId:account.id,manualCourseCode:courseCode});
  expect(fetcher).toHaveBeenCalledTimes(6);
});
it("accepts explicit enrollment only under the original binding",async()=>{
  const url=query(await bind()).replace("manual","enrollment")+"&enrollmentId="+enrollmentId;
  respond(account,{...active(),selection:{scope:"enrollment",enrollmentId}});
  protectedError(await GET(request(url)),409);
  expect(JSON.parse(fetcher.mock.calls.at(-1)![1].body)).toEqual({courseCode,lessonId,selection:{scope:"enrollment",enrollmentId},accountId:account.id});
});
it("rejects explicit conflicting referrer and unrecognized query names without owner call",async()=>{
  protectedError(await GET(request(query(), {referer:"https://evil.example/page"})),403);
  protectedError(await GET(request(query(), {referer:"not-a-url"})),403);
  protectedError(await GET(request(query()+"&__proto__=bad")),400);
  protectedError(await GET(request(query()+"&constructor=bad")),400);
  expect(fetcher).not.toHaveBeenCalled();
});
it("rejects an old binding after server-key rotation while preserving the owner check",async()=>{
  const previous=await bind();
  respond(account,active());
  protectedError(await GET(request(query("f".repeat(64)))),409);
  vi.stubEnv("LESSON_READ_SECRET","synthetic-rotated-reader-secret-12345678");
  respond(account,active());
  protectedError(await GET(request(query(previous))),409);
  expect(await bind()).not.toBe(previous);
});
it("fails closed for invalid clock, unsupported method, and non-HTTP range whitespace",()=>{
  const bytes=new Uint8Array(size);
  protectedError(authorizedVideoResponse(bytes,null,"GET",1000,Number.NaN),403);
  protectedError(authorizedVideoResponse(bytes,null,"GET",Number.NaN,2),403);
  protectedError(authorizedVideoResponse(bytes,null,"POST",1000,2),405);
  expect(parseRange("bytes=0-0\n",size)).toEqual({status:416});
  expect(parseRange("\u00a0bytes=0-0",size)).toEqual({status:416});
  expect(parseRange(" \tbytes=0-0\t",size)).toEqual({status:206,start:0,end:0});
});
it("rejects unsafe asset roots and expiry during I/O",async()=>{
 expect(await loadAsset("relative")).toBeNull();
 expect(await loadAsset("//host/share")).toBeNull();
 protectedError(authorizedVideoResponse(null,"bytes=999999-","GET",1,2),403);
 protectedError(authorizedVideoResponse(null,null,"HEAD",60003,2),403);
});
it.each([
 ["bytes=0-0",0,0],["bytes=400000-",400000,size-1],["bytes=-300000",size-300000,size-1],
 ["bytes=-999999999999999999999",0,size-1],["bytes=0-9999999999999999999",0,size-1],
] as const)("accepts single range %s",(range,start,end)=>expect(parseRange(range,size)).toEqual({status:206,start,end}));
it.each(["bytes=-0","bytes=491910-","bytes=999999999999999999-","bytes=10-2","bytes=0-1,4-5","bytes=-","items=0-2","bytes="+"1".repeat(260)+"-"])("rejects bad range %s",range=>expect(parseRange(range,size)).toEqual({status:416}));
it("ignores Range for HEAD and supports a full GET",()=>{
  for(const value of [parseRange(null,size),parseRange("bytes=10-2",size,"HEAD")]) expect(value).toEqual({status:200,start:0,end:size-1});
});
