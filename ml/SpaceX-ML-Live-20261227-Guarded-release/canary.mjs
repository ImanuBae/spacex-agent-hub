import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {readFileSync} from 'node:fs';
import {createModelRuntimeTracker} from '@spacex/ml-runtime';
const svc=process.argv[2];
const latency={};
function bench(name,score){
 const times=[];
 for(let i=0;i<130;i++){
   const start=performance.now();score(i);
   if(i>=10)times.push(performance.now()-start)
 }
 times.sort((a,b)=>a-b);
 latency[name]={p95:times[113],p99:times[118]};
 assert(times[113] < (name==='m4'?15:60));
}
let status;
if(svc==='conversation'){
 const {createLiveAdvisorNlu}=await import('/app/services/conversation/dist/advisor-nlu-real.js');
 const {missingGoal}=await import('/app/services/conversation/dist/advisor-nlu.js');
 const t=createModelRuntimeTracker('nlu',process.env.ML_MODE_NLU);
 const nlu=await createLiveAdvisorNlu(process.env,t);
 assert.equal(nlu.mode,'on');
 assert.equal(missingGoal(nlu,'Tôi muốn học Excel để lập báo cáo','search'),undefined);
 assert.equal(missingGoal(nlu,'Bắt đầu từ số không thì nên học Python theo lộ trình nào?', 'roadmap'),'python');
 assert.equal(t.snapshot().modelApplied,1);
 assert.equal(nlu.predict('Không cần gọi cho mình, chỉ cho xem lịch học').handoffGuard,'negated');
 bench('m1',()=>assert(nlu.predict('Em muốn học phân tích dữ liệu bằng Python, cho em hỏi nên học theo lộ trình nào?')));
 status=[t.snapshot()];
}else{
 const {loadLiveCatalogModels,completionHour}=await import('/app/services/catalog/dist/live-ml.js');
 const {rerank}=await import('/app/services/catalog/dist/offer-ranker.js');
 const {studyGuidance}=await import('/app/services/catalog/dist/study-guidance.js');
 const models=await loadLiveCatalogModels();
 const at="2026-12-25T10:00:00Z", history=Array.from({length:64},(_,i)=>({at:"2026-12-12T10:00:00Z",skill:i%2?"sql":"excel",correct:i%4===0}));
 bench('m2',()=>assert(models.m2Score({history,targetSkill:'sql',at}).mastery<.5));
 bench('m3a',()=>assert(models.m3aScore([600,1,220,2,1,3,0,0])>1));
 bench('m3b',()=>{for(const hour of [8,14,20])assert(models.m3bScore({prior_valid_days:7,prior_rate:.8,consecutive_under_target:1,outstanding_last_week:3,most_active_hour:8,prior_hide_rate:null,prior_later_rate:null},[0,hour]))});
 const branchId=crypto.randomUUID();
 const offers=Array.from({length:60},()=>({courseId:crypto.randomUUID(),packageId:crypto.randomUUID(),priceVnd:2000,deliveryModes:['online'],sellable:true,learning:{skills:['Thiết kế','Bảng tính'],aliases:['excel','dữ liệu','quản lý']}}));
 const fields=offers.map(({courseId,packageId},i)=>({courseId,packageId,branch_ids:[],keyword_score:i,title_hits:1,exact_title:false,exact_meta:false,exact_label:false,exact_field:false,exact_title_length:0}));
 const ranker={...models.m4Ranker,eligibility:s=>({...s,available:true,scheduleFits:true,funnelReady:true})};
 bench('m4',()=>assert.equal(rerank(offers,fields,{query:'khóa học excel',branchId,candidates:60},ranker).length,offers.length));
 assert(models.m4Tracker.snapshot().invocations>100); assert.equal(models.m4Tracker.snapshot().errors,0);
 // Read-only synthetic SQL, no references to any person's study rows.
 const {default:pg}=await import('/app/services/catalog/node_modules/pg/lib/index.js').catch(()=>import('/app/node_modules/pg/lib/index.js'));
 const c=new pg.Client({connectionString:process.env.DATABASE_URL});
 await c.connect();
 try{
   await c.query('BEGIN READ ONLY');
   const fake={query:(sql,args)=>c.query(sql.replace("FROM study_events",`FROM (
    SELECT i AS seq, 'a'::text AS account_id,'c'::text AS course_id,1 AS plan_version,'complete' AS kind,'student' AS source,
      date '2026-12-20'+i AS day, timestamptz '2026-12-20 01:30:00+00'+ i*interval '1 day' AS received_at,
      jsonb_build_object('itemId',i::text,'change',jsonb_build_object('completed',true)) AS payload
    FROM generate_series(1,3) i) AS study_events`),args)};
   assert.equal(await completionHour(fake,'a','c',1,'2026-12-25',['1','2','3']),8);
   await c.query('ROLLBACK');
 }finally{await c.end()}
 const id=()=>crypto.randomUUID(), account=id(),courseId=id(),lessonId=id(),enrollmentId=id(),classId=id(),learnerId=id();
 const item={id:id(),courseId,lessonId,enrollmentId,classId,branchId,done:false,curriculum:1,kind:'new'};
 const state={account,today:'2026-12-25',plan:{version:1,settings:{start:'2026-12-15',courseIds:[courseId],limit:2,reminder:'20:00'}},
 courses:[{id:courseId,version:1,lessons:[{id:id(),skills:['sql'],title:'SQL',done:true},{id:lessonId,skills:['sql'],title:'SQL 2',done:false}],grant:{learnerId,branchId,classId,enrollmentId},lessonMeta:new Map([[lessonId,{words:100,links:2,difficulty:1}]]),videoSeconds:new Map([[lessonId,600]])}],
 days:[20,21,22,23,24,25].map(day=>({day:'2026-12-'+day,version:1,closed:day<25,items:[{...item,id:id(),done:day<25}]}))};
 const expected=await studyGuidance(state,undefined,'due');
 const pool={query:async sql=>({rows:sql.includes('WITH completions')?[{hour:8,days:4}]:[{received_at:new Date('2026-10-01T00:00:00Z'),payload:{enrollmentId,classId,branchId,curriculum:1,version:1,renderRevision:"a".repeat(64),questions:[{skill:'sql',correct:true},{skill:'sql',correct:false}]}}]})};
 const original=globalThis.fetch;
 models.crmUrl='http://fixture.invalid';
 models.mlConsentSecret='fixture';
 globalThis.fetch=async()=>Response.json({data:{allowed:true}});
 const view=await studyGuidance(state,undefined,'due',undefined,models,pool);
 assert.equal(view.review?.source,"model");
 assert.equal(view.review.lessonId,state.courses[0].lessons[0].id);
 assert(view.workload.estimatedMinutes>0);
 assert.equal(view.suggestedReminder,"08:00",JSON.stringify(view));
 assert.equal(view.pace.source,"rule");
 assert.equal(state.plan.settings.reminder,"20:00");
 const legacyPool={query:async sql=>({rows:sql.includes("WITH completions")?[{hour:8,days:4}]:[{received_at:new Date("2026-10-01T00:00:00Z"),payload:{questions:[{skill:"sql",correct:true},{skill:"sql",correct:false}]}}]})};
 const legacy=await studyGuidance(state,undefined,"due",undefined,models,legacyPool);
 assert.equal(legacy.review,undefined);
 assert.equal(models.m2Tracker.snapshot().lastFallbackReason,"MISSING_SCOPED_QUIZ_HISTORY");
 status=models.statusSnapshots();
 globalThis.fetch=async()=>Response.json({data:{allowed:false}});
 const denied=await studyGuidance(state,undefined,'due',undefined,models,{query(){throw Error("unconsented query")}});
 assert.deepEqual(denied,expected);
 assert(models.statusSnapshots().slice(0,3).every(s=>s.deniedNoConsent===1&&!s.errors));
 globalThis.fetch=original;
 console.log(JSON.stringify({example:{mastery:view.review.mastery,minutes:view.workload.estimatedMinutes,reminder:view.suggestedReminder},deniedKeptRules:true}));
}
assert(status.every(s=>s.configuredMode==='on'&&s.effectiveStatus==='on'&&s.artifactLoaded&&(s.modelName==="course-ranker"?s.invocations>100:s.modelApplied>0)&&!s.errors),JSON.stringify(status));
console.log(JSON.stringify({svc,passed:true,status:status.map(s=>[s.modelName,s.artifactVersion,s.modelApplied]),latency,rss:process.memoryUsage().rss}));
