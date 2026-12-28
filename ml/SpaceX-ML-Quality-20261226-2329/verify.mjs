import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const repo=process.argv[2];
const load=file=>import(pathToFileURL(path.join(repo,file)));
const runtime=await load('packages/ml-runtime/dist/index.js');
const {loadLiveCatalogModels}=await load('services/catalog/dist/live-ml.js');
const {createLiveAdvisorNlu}=await load('services/conversation/dist/advisor-nlu-real.js');
const {catalogOverlapFeatures}=await load('services/catalog/dist/offer-ranker.js');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const write=(file,v)=>fs.writeFileSync(file,JSON.stringify(v,null,2));
const folder=(key)=>path.resolve('models',key);
const env=mode=>Object.fromEntries(['NLU','KNOWLEDGE_TRACING','DURATION_ESTIMATOR','PACE_REMINDER_BANDIT','OFFER_RANKER'].flatMap((k,i)=>[['ML_MODE_'+k,mode],['ML_ARTIFACT_DIR_'+['M1','M2','M3A','M3B','M4'][i],folder(['m1','m2','m3a','m3b','m4'][i])]]));
for (const mode of ['off','shadow','on']){
  const models=await loadLiveCatalogModels(env(mode));
  const tracker=runtime.createModelRuntimeTracker('nlu',mode);
  const nlu=await createLiveAdvisorNlu({...env(mode),WEB_CHAT_PUBLIC_NLU_BETA:'true'},tracker);
  const status=[tracker.snapshot(),...models.statusSnapshots()];
  assert(status.every(s=>s.configuredMode===mode&&s.artifactLoaded===(mode==='shadow')),JSON.stringify(status));
  if(mode==='shadow')assert(nlu?.mode==='shadow'&&models.m4Ranker.mode==='shadow');
}
const {m2Score,m3aScore,m3bScore,m4Ranker}=await loadLiveCatalogModels(env('shadow'));
const rasch=runtime.compileKnowledgeTracingRaschV2(read('old/m2/weights.json'));
for (const [counts,p] of read('m2-parity.json')){
 let history=counts.flatMap((n,k)=>Array.from({length:n},()=>({at:'2026-01-01T00:00:00Z',skill:k<2?'excel':'powerbi',correct:k%2===0})));
 const out=m2Score({targetSkill:'excel',history,at:'2026-01-02T00:00:00Z'});
 assert(Math.abs(p-out.mastery)<1e-10);
}
const oldDuration=runtime.compileSyntheticDurationSecondsArtifact(read('old/m3a/weights.json'));
let sum=[0,0,0],samples=read('m3a-test.json');
for (const [x,old,target,p] of samples){
 let val=m3aScore(x);
 assert(Math.abs(val-p)<.00001,JSON.stringify([val,p,x]));
 for (let [i,s] of [oldDuration(old),oldDuration(x),val].entries())sum[i]+=Math.abs(target-s);
}
const duration=sum.map(v=>v/samples.length/60);
console.log('MAE old/metadata/new',duration);
for (const [f,p] of read('m4-parity.json')) assert(Math.abs(m4Ranker.score(f)-p)<1e-10);
const offers=read('offers.json');
const fold=s=>s.toLowerCase().normalize('NFD').replaceAll('đ','d').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,' ').trim();
const previous=runtime.compileSyntheticScalarTreeArtifact(read('old/m4/weights.json'),'lambdarank');
const fit=new Set(read('m4-keys.json'));
function evalQueries(file){
const tests=read(file);
const outputs=[];
for(const [target,query,rows] of tests){
  if (fit.has(fold(query))) {console.log("Excluded training overlap",query);continue;}
  const q=new Set(fold(query).split(' '));
  const scored=rows.map(([code,lex,title,protectedRow,direct,count],i)=>{
     const o=offers.find(o=>o.courseCode===code);
     const f=[0,+lex,+title,o.priceVnd,0,0,1,0,direct,+(count===1)];
     return {code:code.replace(/^OER-[A-Z]+-/,''),protectedRow,prior:previous(f),updated:.25*lex+(i===0?2:0)+m4Ranker.score([...f,...catalogOverlapFeatures(q,o.learning)])};
  });
  const order=key=>[...scored.filter(x=>x.protectedRow),...scored.filter(x=>!x.protectedRow).sort((a,b)=>b[key]-a[key])];
  const ranks=[scored,order('prior'),order('updated')].map(a=>a.findIndex(x=>x.code===target)+1);
  outputs.push({query,target,ranks,n:rows.length});
}
const results=['SQL','previous','model'].map((label,i)=>{
  const avg=fn=>outputs.reduce((a,r)=>a+fn(r.ranks[i]),0)/outputs.length;
  return {label,ndcg3:avg(rank=>rank&&rank<=3?1/Math.log2(1+rank):0),mrr:avg(rank=>rank?1/rank:0),hit:outputs.filter(o=>o.ranks[i]===1).length,found:outputs.filter(o=>o.ranks[i]).length};
});
console.log(file,results);
console.log('misses',outputs.filter(o=>!o.ranks[0]).map(x=>x.query));
console.log('changed',outputs.filter(x=>x.ranks[2]!==x.ranks[0]).map(x=>[x.query,...x.ranks]));
write('result-'+file,{results,outputs});
}
const all=read('all-cases.json');
for (const [start,end,name] of [[0,50,'dev50'],[50,84,'dev34'],[84,108,'blind24']]) {
  for(const k of [0,1]){
    const rows=all.slice(start*2,end*2).filter((r,i)=>i%2===k);
    const f=name+(k?'-expanded':'')+'.json';
    write(f,rows);evalQueries(f);
  }
}
evalQueries('slates.json');
if(fs.existsSync('expanded.json'))evalQueries('expanded.json');
if(fs.existsSync('holdout.json')){evalQueries('holdout.json');evalQueries('holdout-expanded.json');}
write('parity-result.json',{duration,counts:[100,samples.length,300],modes:['off','shadow','on']});
