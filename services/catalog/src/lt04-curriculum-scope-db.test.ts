import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CurriculumModule, StudyDay, StudyGrant, StudyView } from "@spacex/contracts";
import { createApp } from "./app.js";
import { registerLearningRoutes } from "./learning.js";
import { localTime, shift } from "./study-schedule.js";

const database=process.env.LT04_TEST_DATABASE_URL;
if(database){
  const url=new URL(database);
  if(process.env.LT04_PRIVATE_FIXTURE!=="approved-local-only" || url.protocol!=="postgresql:" ||
     url.hostname!=="lt04-pg" || url.pathname!=="/lt04_scope_test" || url.port!=="5432")
    throw Error("LT04 requires the dedicated private test database.");
}

describe.skipIf(!database)("LT04 real Catalog on isolated PostgreSQL: source changes and authorization",()=>{
  const pool=new pg.Pool({connectionString:database});
  const account=randomUUID(), A=randomUUID(), B=randomUUID(), secret=randomUUID();
  const mapped=randomUUID(), removed=randomUUID(), newlyPublished=randomUUID(), revokedLesson=randomUUID();
  const codeA="DEMO-PYTHON", codeB="OER-"+B;
  const skill="python.lt04.fixture";
  const mark="SYNTHETIC_CONTENT_NEVER_IN_STUDY_HISTORY";
  const moduleA=randomUUID(), moduleB=randomUUID();
  const d1=localTime().slice(0,10), d0=shift(d1,-1);
  const grants=[{courseId:A},{courseId:B}];
  const allWeekdays=[0,1,2,3,4,5,6];
  const settings={start:d0,deadline:d0,goal:codeA,known:[],limit:3,weekdays:allWeekdays,
    reminder:null,courseIds:[A,B]};
  let server:Server,base:string;

  const lesson=(id:string,title:string,skills?:string[])=>({id,title,skills,body:mark,published:true,materials:[]});
  const modules=(id:string,lessons:CurriculumModule["lessons"]):CurriculumModule[]=>
    [{id,title:"Synthetic module",published:true,lessons}];
  const clock=(day:string,time:string)=>vi.spyOn(Date,"now").mockReturnValue(Date.parse(day+"T"+time+":00+07:00"));
  const request=(path:string,body:unknown,method="POST")=>fetch(base+"/internal/"+path,{
    method,headers:{"x-catalog-learning-secret":secret,"content-type":"application/json"},body:JSON.stringify(body),
  });
  const study=(command:object={kind:"view"},permissions:StudyGrant[]=grants,who=account)=>request("study/"+who,{command,grants:permissions});
  async function data<T>(response:Promise<Response>):Promise<T>{
    const r=await response, json=await r.json();
    expect(r.status,JSON.stringify(json.error)).toBe(200);
    return json.data as T;
  }
  const view=(command:object={kind:"view"},permissions:StudyGrant[]=grants,who=account)=>data<StudyView>(study(command,permissions,who));
  const progress=(id:string,version:number,who=account)=>request("learning/"+A+"/"+who,{
    operationId:randomUUID(),version,change:{kind:"complete",lessonId:id,completed:true},
  },"PUT");
  const quiz=(who=account)=>request("learning/"+A+"/"+who+"/quiz",{attempt:randomUUID(),quizId:"python-practice",version:1,
    questions:[{id:"first-index",skill,correct:false}]});
  const closed = async (who=account) => (await pool.query<{document:string}>(
    "SELECT result::text AS document FROM study_days WHERE account_id=$1 AND day=$2",[who,d0])).rows[0].document;

  async function publish(courseId:string,version:number,content:CurriculumModule[],at:string){
    await pool.query(`INSERT INTO course_curricula(course_id,version,modules,published_version,published_modules)
      VALUES($1,$2,$3,$2,$3) ON CONFLICT(course_id) DO UPDATE SET version=$2,modules=$3,published_version=$2,published_modules=$3`,
    [courseId,version,JSON.stringify(content)]);
    // Keep the database publication clock aligned to the app clock in this isolated fixture only.
    await pool.query("UPDATE study_curricula SET published_at=$3 WHERE course_id=$1 AND version=$2",[courseId,version,at]);
  }

  beforeAll(async()=>{
    const journal=JSON.parse(readFileSync(new URL("../drizzle/meta/_journal.json",import.meta.url),"utf8")) as {entries:{tag:string}[]};
    expect(journal.entries).toHaveLength(16);
    for(const {tag:name} of journal.entries){
      const sql=readFileSync(new URL("../drizzle/"+name+".sql",import.meta.url),"utf8");
      for(const s of sql.split("--> statement-breakpoint")) await pool.query(s);
    }
    vi.stubEnv("INSIGHTS_DATASET","synthetic");
    await pool.query(`INSERT INTO courses(id,code,name,goal,level,delivery_modes,price_vnd,status,learning)
      VALUES ($1,$2,'Python LT04','Synthetic','beginner','{online}',0,'active',$3),
             ($4,$5,'Revocable LT04','Synthetic','beginner','{online}',0,'active',$6)`,
      [A,codeA,JSON.stringify({skills:[skill]}),B,codeB,JSON.stringify({hours:3})]);
    await publish(A,1,modules(moduleA,[lesson(mapped,"Completed mapped", [skill]),lesson(removed,"Will withdraw")]),d0+"T00:00:00+07:00");
    await publish(B,1,modules(moduleB,[lesson(revokedLesson,"Grant will end")]),d0+"T00:00:00+07:00");
    server=createApp("lt04-catalog-fixture",app=>registerLearningRoutes(app,pool,secret)).listen(0,"127.0.0.1");
    await new Promise<void>((resolve,reject)=>{server.once("listening",resolve);server.once("error",reject);});
    base="http://127.0.0.1:"+(server.address() as AddressInfo).port;
  },60000);

  afterAll(async()=>{
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    if(server) await new Promise<void>(resolve=>server.close(()=>resolve()));
    await pool.end();
  });

  it("keeps real saved/closed history while changing curriculum version, skill mapping and an active grant",async()=>{
    clock(d0,"20:00");
    const preview=await view({kind:"preview",settings,version:0});
    expect.soft(preview.draft?.warnings.join(" "), "LT04_RED_PREVIEW_WARNING").toContain("Lịch vẫn tính theo số bài/ngày.");
    expect(JSON.stringify(preview.draft)).not.toMatch(/estimatedMinutes|estimated_minutes|durationSeconds/);
    const initial=await view({kind:"save",settings,version:0,preview:preview.draft!.preview});
    expect(initial.days[0].items.map(i=>i.lessonId)).toEqual(["lists","loops","csv"]);
    expect(initial.settings?.limit).toBe(3);
    await data(progress("loops",0));
    await data(progress("csv",1));
    await data(progress(mapped,2)); // Completed early; eligible as mapped review only while the skill persists.
    await data(quiz());await data(quiz());
    const proposed=await view();
    expect(proposed.suggestion).toMatchObject({kind:"review",review:{courseId:A,lessonId:mapped,skill}});
    const priorSuggestion=proposed.suggestion!;
    const before=await pool.query("SELECT dataset FROM study_plans WHERE account_id=$1",[account]);
    expect(before.rows).toEqual([{dataset:"synthetic"}]);

    // Another learner accepts the exact same, currently valid review in a separate account.
    // Its accepted row should later be preserved without remaining schedulable on a removed mapping.
    const acceptedAccount=randomUUID();
    const otherPreview=await view({kind:"preview",settings,version:0},grants,acceptedAccount);
    await view({kind:"save",settings,version:0,preview:otherPreview.draft!.preview},grants,acceptedAccount);
    await data(progress("lists",0,acceptedAccount));
    await data(progress("loops",1,acceptedAccount));
    await data(progress("csv",2,acceptedAccount));
    await data(progress(mapped,3,acceptedAccount));
    await data(quiz(acceptedAccount));await data(quiz(acceptedAccount));
    const validSuggestion=await view({kind:"view"},grants,acceptedAccount);
    expect(validSuggestion.suggestion?.review).toEqual({courseId:A,lessonId:mapped,skill});
    const accepted=await view({kind:"decide",id:validSuggestion.suggestion!.id,version:1,accept:true},grants,acceptedAccount);
    expect(accepted.version).toBe(2);
    expect(accepted.forecast?.days.flatMap(d=>d.items)).toContainEqual(expect.objectContaining(
      {courseId:A,lessonId:mapped,kind:"review"}));
    const queueReceipt=(await pool.query("SELECT id,completed,suggestion_id FROM study_reviews WHERE account_id=$1",
      [acceptedAccount])).rows;
    expect(queueReceipt).toHaveLength(1);

    clock(d1,"00:10");
    const rolled=await view();
    const otherRolled=await view({kind:"view"},grants,acceptedAccount);
    const openReview=otherRolled.days.at(-1)?.items.find(i=>i.kind==="review"&&i.lessonId===mapped);
    expect(openReview).toBeDefined();
    const otherClosed=await closed(acceptedAccount);
    const closedBefore=await closed();
    const savedDay=JSON.parse(closedBefore) as StudyDay;
    expect(savedDay.closed).toBe(true);
    expect(savedDay.items.map(i=>i.done)).toEqual([false,true,true]);
    expect(rolled.days.at(-1)?.items.map(i=>i.lessonId)).toEqual(["lists",removed,revokedLesson]);

    await publish(A,2,modules(moduleA,[lesson(mapped,"Mapping removed",["python.condition"]),lesson(newlyPublished,"New version only")]),
      d1+"T00:15:00+07:00");
    clock(d1,"00:17");
    const revised=await view();
    expect(revised.days.at(-1)?.items.find(i=>i.lessonId===removed)?.exempt).toBe("removed");
    expect(revised.forecast?.days.flatMap(d=>d.items).filter(i=>i.lessonId===newlyPublished)).toEqual(
      [expect.objectContaining({courseId:A,curriculum:2,lessonId:newlyPublished})]);
    expect(revised.forecast?.days.flatMap(d=>d.items).some(i=>i.lessonId===removed)).toBe(false);
    expect.soft(revised.forecast?.warnings.join(" "), "LT04_RED_FORECAST_WARNING").toContain("Lịch vẫn tính theo số bài/ngày.");
    expect(JSON.stringify(revised.forecast)).not.toMatch(/estimatedMinutes|estimated_minutes|durationSeconds/);
    expect.soft(revised.suggestion?.kind, "LT04_RED_PENDING").not.toBe("review");
    expect(await closed()).toBe(closedBefore);
    const acceptedAfter=await view({kind:"view"},grants,acceptedAccount);
    const activeOrUpcoming=[...(acceptedAfter.days.at(-1)?.items??[]),...(acceptedAfter.forecast?.days.flatMap(d=>d.items)??[])];
    expect.soft(activeOrUpcoming.some(i=>i.kind==="review"&&i.lessonId===mapped&&!i.exempt), "LT04_RED_OPEN_QUEUE").toBe(false);
    expect.soft(acceptedAfter.days.at(-1)?.items.find(i=>i.id===openReview!.id)?.exempt, "LT04_RED_EXEMPT").toBe("removed");
    const invalidCompletion=await study({kind:"review",itemId:openReview!.id,completed:true,operationId:randomUUID(),version:acceptedAfter.version},grants,acceptedAccount);
    expect.soft([403,409], "LT04_RED_COMPLETION").toContain(invalidCompletion.status);
    expect.soft((await pool.query("SELECT id,completed,suggestion_id FROM study_reviews WHERE account_id=$1", [acceptedAccount])).rows, "LT04_RED_RECEIPT")
      .toEqual(queueReceipt);
    expect(await closed(acceptedAccount)).toBe(otherClosed);

    const onlyA=await view({kind:"view"},[{courseId:A}]);
    expect(onlyA.courses.map(c=>c.id)).toEqual([A]);
    expect(onlyA.days.at(-1)?.items.find(i=>i.lessonId===revokedLesson)?.exempt).toBe("access");
    expect(onlyA.forecast?.days.flatMap(d=>d.items).every(i=>i.courseId===A)).toBe(true);
    expect(onlyA.settings?.limit).toBe(3);
    expect(await closed()).toBe(closedBefore);

    const accept={kind:"decide",id:priorSuggestion.id,version:proposed.version,accept:true};
    const noGrant=await study(accept,[]);
    expect([403,409]).toContain(noGrant.status);
    const noMappedSkill=await study(accept,[{courseId:A}]);
    expect.soft([403,409], "LT04_RED_ACCEPT").toContain(noMappedSkill.status);
    expect.soft((await pool.query("SELECT 1 FROM study_reviews WHERE account_id=$1",[account])).rowCount, "LT04_RED_INSERT").toBe(0);
    expect(await closed()).toBe(closedBefore);
    const outlines=await pool.query("SELECT version,outline FROM study_curricula WHERE course_id=$1 ORDER BY version",[A]);
    expect(outlines.rows.map(r=>r.version)).toEqual([1,2]);
    expect(JSON.stringify(outlines.rows)).not.toContain(mark);
    expect(closedBefore).not.toContain(mark);

  },20000);
});
