import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {POST} from "../app/api/lesson-editions/route";
const jar=vi.hoisted(()=>({get:vi.fn(),delete:vi.fn(),set:vi.fn()}));
vi.mock("next/headers",()=>({cookies:async()=>jar}));
const origin="https://portal.example",cid="00000000-0000-4000-8000-000000000001",rid="00000000-0000-4000-8000-000000000002",account={id:cid,role:"center_director",active:true};
const fetchMock=vi.fn();
beforeEach(()=>{vi.stubEnv("LESSON_ADMIN_CLASS_RELEASE_ENABLED",undefined);vi.stubEnv("LESSON_ADMIN_CLASS_RELEASE_COURSES",undefined);vi.stubEnv("LESSON_ADMIN_ENABLED","true");vi.stubEnv("LESSON_ADMIN_PILOT_COURSES",'["DEMO-PYTHON"]');vi.stubEnv("PORTAL_ORIGIN",origin);vi.stubEnv("CATALOG_URL","https://catalog.example");vi.stubEnv("GATEWAY_URL","https://gateway.example");jar.get.mockImplementation((name:string)=>name==="hub_access"?{value:"session-only"}:undefined);vi.stubGlobal("fetch",fetchMock);});
afterEach(()=>{vi.resetAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();});
const read={action:"read",courseId:cid,lessonKey:"lists"};
async function submit(body:unknown=read,source=origin){const r=await POST(new Request(origin+"/api/lesson-editions",{method:"POST",headers:{"content-type":"application/json",origin:source,authorization:"Bearer rogue","x-role":"director"},body:JSON.stringify(body)}));expect(r.headers.get("cache-control")).toBe("no-store");return r;}
it("default off and exact origin gate before any request",async()=>{expect((await submit(read,origin+"/bad")).status).toBe(403);vi.stubEnv("LESSON_ADMIN_ENABLED","false");expect((await submit()).status).toBe(404);expect(fetchMock).not.toHaveBeenCalled();});
it("strict actions reject asserted authorization or class release before I/O",async()=>{for(const input of [{...read,role:"center_director"},{...read,accountId:cid},{...read,lessonKey:"../bad"},{action:"release",courseId:cid,lessonKey:"lists",body:{revision:2,expectedReleaseId:null,target:{scope:"class",classId:cid},reason:"x"}}])expect((await submit(input)).status).toBe(400);expect(fetchMock).not.toHaveBeenCalled();});
it("authenticates active director only",async()=>{fetchMock.mockResolvedValueOnce(Response.json({data:{...account,role:"teacher"}}));expect((await submit()).status).toBe(403);fetchMock.mockResolvedValueOnce(Response.json({data:{...account,active:false}}));expect((await submit()).status).toBe(403);expect(fetchMock).toHaveBeenCalledTimes(2);});
it("reads exact Catalog path, only session token and validated Origin",async()=>{fetchMock.mockResolvedValueOnce(Response.json({data:account})).mockResolvedValueOnce(Response.json({data:{}}));expect((await submit()).status).toBe(200);const [url,init]=fetchMock.mock.calls[1];expect(String(url)).toBe("https://catalog.example/api/v1/courses/"+cid+"/lessons/lists/editions?limit=20&includeWithdrawn=true");expect(init.headers).toEqual({authorization:"Bearer session-only","content-type":"application/json",origin});expect(init).toMatchObject({method:"GET",redirect:"error",cache:"no-store"});expect(init.body).toBeUndefined();});
it("manual revoke exact release path and preserves actual conflict status",async()=>{fetchMock.mockResolvedValueOnce(Response.json({data:account})).mockResolvedValueOnce(Response.json({error:{code:"RELEASE_CONFLICT"}},{status:409}));const r=await submit({...read,action:"revoke",releaseId:rid,body:{reason:"test"}});expect(r.status).toBe(409);const [url,init]=fetchMock.mock.calls[1];expect(String(url)).toContain("/releases/"+rid+"/revoke");expect(JSON.parse(init.body)).toEqual({reason:"test"});});
it("capabilities are server pilot codes and never send token to Catalog",async()=>{fetchMock.mockResolvedValueOnce(Response.json({data:account}));const r=await submit({action:"capabilities"});expect(await r.json()).toEqual({data:{codes:["DEMO-PYTHON"]}});expect(fetchMock).toHaveBeenCalledTimes(1);});
const list={...read,action:"classOptions",page:1};
const selected={...read,action:"classTarget",classId:rid,expectedClassVersion:3};
const options={courseId:cid,courseCode:"DEMO-PYTHON",lessons:[{id:"lists",title:"Lists"}],
 renderers:{simulation:true,questions:true,flashcards:true,practice:true},manualReleaseAuthorized:false,classReleaseAuthorized:true};
const current={classId:rid,code:"A",name:"Alpha",status:"OPEN",version:3,activeReleaseId:null,activeRevision:null};
const write={...read,action:"release",body:{revision:2,expectedReleaseId:null,target:{scope:"class",classId:rid,expectedClassVersion:3},reason:"Pilot"}};
function enable(){vi.stubEnv("LESSON_ADMIN_CLASS_RELEASE_ENABLED","true");vi.stubEnv("LESSON_ADMIN_CLASS_RELEASE_COURSES",'["DEMO-PYTHON"]');}
function respond(...records:unknown[]){for(const data of records)fetchMock.mockResolvedValueOnce(Response.json({data}));}
it("keeps class disabled with missing, malformed or non-subset allowlist and denies delegated",async()=>{
 respond(account);expect((await submit(write)).status).toBe(403);
 enable();for(const raw of ["bad",'["DEMO-SQL"]']){vi.stubEnv("LESSON_ADMIN_CLASS_RELEASE_COURSES",raw);respond(account);expect((await submit(list)).status).toBe(403);}
 enable();respond({...account,delegation:{source:"service"}});expect((await submit(write)).status).toBe(403);
 respond(account,{...options,classReleaseAuthorized:false});expect((await submit(write)).status).toBe(403);
 expect(fetchMock).toHaveBeenCalledTimes(6);
});
it("rejects scope injection and invalid options before auth",async()=>{
 for(const x of [{...list,page:0},{...list,page:1.1},{...selected,runKey:rid},{...selected,expectedClassVersion:0},
  ...["branchId","teacherId","runKey","classRunId","courseId","packageId"].map(k=>({...write,body:{...write.body,target:{...write.body.target,[k]:rid}}}))])
   expect((await submit(x)).status).toBe(400);
 expect(fetchMock).not.toHaveBeenCalled();
});
it("validates exact class path and redacts private fields and downstream errors",async()=>{
 enable();respond(account,options,current);
 const r=await submit(selected);expect(await r.json()).toEqual({data:current});
 const [url,init]=fetchMock.mock.calls[2];expect(String(url)).toContain("/editions/class-target?classId="+rid+"&expectedClassVersion=3");
 expect(init.headers.authorization).toBe("Bearer session-only");expect(init.method).toBe("GET");
 respond(account,options,{...current,runKey:"private"});expect((await submit(selected)).status).toBe(503);
 respond(account,options,{...current,version:4});expect((await submit(selected)).status).toBe(409);
 respond(account,options);fetchMock.mockResolvedValueOnce(Response.json({error:{message:"private"}},{status:409}));
 const stale=await submit(write);expect(stale.status).toBe(409);expect(await stale.text()).not.toContain("private");
 expect(JSON.parse(fetchMock.mock.calls.at(-1)![1].body)).toEqual(write.body);
});
it("revoke by release id still works with class flag off",async()=>{
 respond(account,{id:rid,courseId:cid,lessonKey:"lists",scope:"class",classId:cid,revision:3,startsAt:new Date().toISOString(),endsAt:null,revokedAt:new Date().toISOString(),runKey:"secret"});
 const r=await submit({...read,action:"revoke",releaseId:rid,body:{reason:"Stop"}});expect(r.status).toBe(200);
 expect(await r.text()).not.toMatch(/runKey|secret/);
});
