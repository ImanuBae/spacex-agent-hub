const {chromium}=require('D:/Imanu/Study/space-agent-hub/node_modules/playwright-core');
const fs=require('fs'),path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
const root=__dirname,fix=JSON.parse(fs.readFileSync(path.join(root,'browser-fixture','fixtures.json'),'utf8'));
const checks=[];
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--no-first-run']});
 try {
 async function create(){
  const ctx=await browser.newContext({acceptDownloads:true,offline:true});
  const p=await ctx.newPage();
  p.on('request',r=>{if(!r.url().startsWith('file:')&&!r.url().startsWith('blob:'))throw Error('external request');});
  await p.goto(pathToFileURL(path.join(root,'reviewed_final.html')).href);
  return [ctx,p];
 }
 async function load(p,f,reviewer='rev_alpha_01',over={}){
   await p.locator('#input-reviewer-id').fill(reviewer);
   await p.locator('#input-canonical-sha256').fill(over.canonical??f.canonical);
   await p.locator('#input-expected-raw-slate-sha256').fill(over.rawSlate??f.rawSlate);
   await p.locator('#input-expected-raw-metadata-sha256').fill(over.rawMeta??f.rawMeta);
   await p.locator('#input-slate-file').setInputFiles(f.slate);
   await p.locator('#input-metadata-file').setInputFiles(f.meta);
   await p.locator('#btn-verify-load').click();
   await p.waitForFunction(()=>!document.querySelector('#review-section').classList.contains('hidden')||!document.querySelector('#intake-errors').classList.contains('hidden'));
   return await p.locator('#review-section').isVisible();
 }
 const [c0,p0]=await create();
 await p0.locator('#btn-run-selftests').click();
 assert((await p0.locator('#selftest-summary').textContent()).includes('1 / 1'));checks.push('sha256_known_vector');
 await c0.close();
 for(const [name,f,over] of [
  ['wrong_raw',fix.good,{rawSlate:'a'.repeat(64)}],['wrong_canonical',fix.good,{canonical:'a'.repeat(64)}],
  ['missing_metadata_pin',fix.good,{rawMeta:''}],['wrong_metadata_pin',fix.good,{rawMeta:'b'.repeat(64)}],
  ['contradictory_eligibility',fix.badEligibility,{}],['duplicate_candidate',fix.dup,{}],
  ['unknown_metadata_id',fix.badMeta,{}],['pii',fix.pii,{}],['injection',fix.injection,{}],['model_score',fix.unknownKey,{}]
 ]){
  const [ctx,p]=await create();assert(!(await load(p,f,'rev_alpha_01',over)),name);
  assert(await p.locator('#intake-errors').isVisible(),name);checks.push(name);await ctx.close();
 }
 for(const [reviewer,filename] of [['rev_alpha_01','review-final-a.jsonl'],['rev_beta_02','review-final-b.jsonl']]){
  const [ctx,p]=await create();
  const ok=await load(p,fix.good,reviewer);
  if(!ok)throw Error(await p.locator('#intake-error-list').innerText());
  assert(await p.locator('#btn-download-jsonl').isDisabled(),'blank cannot export');
  assert.equal(await p.locator('input[name=m4-rubric-choice]:checked').count(),0,'blank fresh reviewer');
  checks.push('initial_blank_'+reviewer);
  let selected=0,excluded=0;
  for(let i=0;i<fix.expected.eligible+fix.expected.ineligible;i++){
   if(await p.locator('#ineligible-panel').isVisible()){
     assert(!(await p.locator('#rating-panel').isVisible()));excluded++;
   } else {
     await p.locator('input[name=m4-rubric-choice][value="'+(selected===0?'uncertain':'2')+'"]').check();selected++;
   }
   if(i<fix.expected.eligible+fix.expected.ineligible-1)await p.locator('#btn-next-item').click();
  }
  assert.equal(selected,fix.expected.eligible);assert.equal(excluded,fix.expected.ineligible);
  assert(await p.locator('#btn-download-jsonl').isEnabled());
  const download=await Promise.all([p.waitForEvent('download'),p.locator('#btn-download-jsonl').click()]).then(x=>x[0]);
  await download.saveAs(path.join(root,'browser-fixture',filename));
  const rows=fs.readFileSync(path.join(root,'browser-fixture',filename),'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(rows.length,selected);assert(rows.every(r=>r.reviewer_id===reviewer&&r.slate_sha256===fix.good.canonical&&['number','string'].includes(typeof r.judgment)));
  assert.equal(rows[0].judgment,'uncertain');assert.strictEqual(rows[1].judgment,2);
  checks.push('coverage_numeric_export_'+reviewer);
  await p.locator('#btn-request-close-session').click();await p.locator('#btn-confirm-close-session').click();
  assert(!(await p.locator('#review-section').isVisible()));checks.push('close_clears_'+reviewer);
  await ctx.close();
 }
 fs.writeFileSync(path.join(root,'browser-fixture','browser-final-receipt.json'),JSON.stringify({passed:checks.length,checks,syntheticOnly:true,trainingAllowed:false},null,2),{flag:'wx'});
 console.log('PASS',checks.length,checks);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1;});

