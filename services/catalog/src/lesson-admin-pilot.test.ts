import {describe,it,expect,vi} from "vitest";
import type {PoolClient} from "pg";
import {parseAdminPilot,canPublishBlocks,pilotLessonOptions,manualReleaseAllowed} from "./lesson-admin-pilot.js";
const env={LESSON_ADMIN_ENABLED:"true",LESSON_ADMIN_PILOT_COURSES:'["DEMO-PYTHON","DEMO-SQL"]',LESSON_ADMIN_MANUAL_RELEASE_COURSES:'["DEMO-PYTHON"]',LESSON_ADMIN_AVAILABLE_RENDERERS:'["flashcards"]'};
const cid="00000000-0000-4000-8000-000000000001";
const block={schemaVersion:1 as const,id:cid,kind:"flashcards" as const,published:true,cards:[{id:"00000000-0000-4000-8000-000000000002",front:"A",back:"B"}]};
describe("lesson admin pilot configuration",()=>{
 it("defaults off; rejects unsupported/duplicate course or renderer and unauthorized manual scope",()=>{
  expect(parseAdminPilot({})).toBeNull();
  for(const patch of [{LESSON_ADMIN_PILOT_COURSES:'["OTHER"]'},{LESSON_ADMIN_PILOT_COURSES:'["DEMO-PYTHON","DEMO-PYTHON"]'},{LESSON_ADMIN_MANUAL_RELEASE_COURSES:'["OER-OTHER"]'},{LESSON_ADMIN_AVAILABLE_RENDERERS:'["unknown"]'},{LESSON_ADMIN_AVAILABLE_RENDERERS:'["practice","practice"]'}])expect(parseAdminPilot({...env,...patch})).toBeNull();
 });
 it("requires confirmed published renderer and never enables others by default",()=>{
  const pilot=parseAdminPilot(env)!;
  expect(canPublishBlocks(pilot,[block])).toBe(true);
  expect(canPublishBlocks(pilot,[{...block,published:false}])).toBe(false);
  expect(canPublishBlocks(pilot,[])).toBe(false);
  expect(canPublishBlocks(parseAdminPilot({...env,LESSON_ADMIN_AVAILABLE_RENDERERS:undefined})!,[block])).toBe(false);
 });
 it("manual policy requires explicit scope and current eligible package",async()=>{
  const query=vi.fn(async()=>({rows:[]})); const pool={query} as unknown as PoolClient;
  expect(await manualReleaseAllowed(pool,parseAdminPilot(env)!,cid,"DEMO-SQL")).toBe(false);expect(query).not.toHaveBeenCalled();
  expect(await manualReleaseAllowed(pool,parseAdminPilot(env)!,cid,"DEMO-PYTHON")).toBe(false);
  expect(query.mock.calls[0]).toEqual([expect.stringContaining("FOR SHARE OF p"),[cid,"DEMO-PYTHON",false]]);
 });
 it("options originate in published source and keep old lesson keys available for revoke",async()=>{
  const old="00000000-0000-4000-8000-000000000003";
  const query=vi.fn(async(sql:string)=>({rows:sql.includes("SELECT code")?[{code:"DEMO-PYTHON"}]:sql.includes("course_curricula")?[]:sql.includes("lesson_editions")?[{lesson_key:old}]:[{id:cid}]}));
  const data=await pilotLessonOptions({query} as unknown as PoolClient,parseAdminPilot(env)!,cid);
  expect(data?.lessons.map(l=>l.id)).toEqual(["lists","loops","csv",old]);expect(data?.manualReleaseAuthorized).toBe(true);
 });
 it("does not read curriculum or edition history for unauthorized pilot",async()=>{
  const query=vi.fn(async()=>({rows:[{code:"OTHER"}]}));expect(await pilotLessonOptions({query} as unknown as PoolClient,parseAdminPilot(env)!,cid)).toBeNull();expect(query).toHaveBeenCalledTimes(1);
 });
});

it("managed lesson selector uses published_modules only and excludes unpublished rows",async()=>{
 const published="00000000-0000-4000-8000-000000000004",draft="00000000-0000-4000-8000-000000000005";
 const module={id:"00000000-0000-4000-8000-000000000006",title:"Module",published:true,lessons:[{id:published,title:"Live",body:"Body",published:true,materials:[]},{id:draft,title:"Draft",body:"Body",published:false,materials:[]}]};
 const query=vi.fn(async(sql:string)=>({rows:sql.includes("SELECT code")?[{code:"DEMO-PYTHON"}]:sql.includes("course_curricula")?[{published_version:2,published_modules:[module]}]:[]}));
 const data=await pilotLessonOptions({query} as unknown as PoolClient,parseAdminPilot(env)!,cid);
 expect(data?.lessons.map(l=>l.id)).toEqual(["lists","loops","csv",published]);
 expect(query.mock.calls.find(([sql])=>sql.includes("course_curricula"))?.[0]).not.toContain("SELECT modules");
});
