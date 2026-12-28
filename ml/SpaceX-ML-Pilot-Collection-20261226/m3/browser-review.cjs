const {chromium}=require('D:/Imanu/Study/space-agent-hub/node_modules/playwright-core');
const fs=require('fs'),path=require('path'),url=require('url'),assert=require('assert').strict;
const dir=__dirname, report=path.join(dir,'browser-receipt.json');
const results=[]; const pass=(n)=>results.push(n);
(async()=>{
if(fs.existsSync(report))throw Error('existing receipt');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--no-first-run','--disable-sync']});
try{
const ctx=await browser.newContext({acceptDownloads:true});
const net=[];await ctx.route(/^https?:/i,r=>{net.push(r.request().url());return r.abort()});
const page=await ctx.newPage();const errs=[];page.on('pageerror',e=>errs.push(String(e)));
const dl=[];page.on('download',d=>dl.push(d));
await page.goto(url.pathToFileURL(path.join(dir,'reviewed.html')).href);
const loc=(id)=>page.locator('#'+id), click=(id)=>loc(id).click();
const state=()=>loc('status-bar').getAttribute('data-state');
async function waitState(s){await page.waitForFunction(v=>document.querySelector('#status-bar').dataset.state===v,s)}
async function select(){await loc('select-participant').selectOption('P-M3A-001');await loc('select-group').selectOption('GRP-PILOT-A');await loc('select-task').selectOption('TASK-M3A-01')}
await click('btn-run-tests');let summary=await loc('test-summary').textContent();
console.log('built in',summary);let tests=await loc('test-list').locator('li').count();assert.equal(tests,12);
assert.match(summary,/12\s*\/\s*12/);pass('built-in 12/12');
assert.equal(await loc('checkbox-consent').isChecked(),false);
await select();assert.equal(await loc('btn-start-resume').isDisabled(),true);assert.equal(await loc('btn-open-preview').isDisabled(),true);
pass('consent and zero pre-start blocked');await loc('checkbox-consent').check();assert.equal(await loc('btn-start-resume').isDisabled(),false);
assert.equal(await page.evaluate(()=>document.hasFocus()),true);
await click('btn-start-resume');await waitState('running');assert.equal(await loc('select-task').isDisabled(),true);assert.equal(await loc('checkbox-consent').isDisabled(),true);pass('start locks codes and consent');
await page.waitForTimeout(350);await click('btn-pause');await waitState('paused');let stopped=await loc('timer-sub').textContent();await page.waitForTimeout(420);assert.equal(await loc('timer-sub').textContent(),stopped);pass('manual pause excludes interval');
await click('btn-start-resume');await waitState('running');await page.waitForTimeout(200);await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await waitState('auto_closed_blur');stopped=await loc('timer-sub').textContent();await page.waitForTimeout(350);assert.equal(await loc('timer-sub').textContent(),stopped);pass('synthetic blur event stops and no auto resume');
await click('btn-start-resume');await waitState('running');await page.waitForTimeout(200);
await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});document.dispatchEvent(new Event('visibilitychange'))});
await waitState('auto_closed_hidden');await page.evaluate(()=>{delete document.hidden;delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'))});
await page.waitForTimeout(300);assert.equal(await state(),'auto_closed_hidden');pass('synthetic hidden event stops and visible does not restart');
await click('btn-open-preview');assert.equal(await loc('btn-finalize-download').isDisabled(),true);await loc('checkbox-close-confirm').check();
const pending=page.waitForEvent('download');await click('btn-finalize-download');const download=await pending;
const downloaded=JSON.parse(fs.readFileSync(await download.path(),'utf8'));const preview=JSON.parse(await loc('finalized-json-preview').textContent());assert.deepEqual(downloaded,preview);
assert.equal(downloaded.schema,'pilot_m3a_draft_v1');assert.equal(downloaded.draft_only,true);assert.equal(downloaded.production_close_ack,false);assert.equal(downloaded.training_allowed,false);
assert(downloaded.active_segments.length>=3 && downloaded.total_active_s>0 && downloaded.total_active_s<=7200);
let sum=0,last=-1;for(const seg of downloaded.active_segments){assert(seg.start_mono_s>=last);assert(seg.end_mono_s>seg.start_mono_s);assert.equal(seg.visible,true);assert.equal(seg.idle,false);sum+=seg.end_mono_s-seg.start_mono_s;last=seg.end_mono_s}
assert(Math.abs(sum-downloaded.total_active_s)<0.002);
pass('actual JSON download exact preview and valid local-only segments');
assert.equal(await state(),'finalized');assert.equal(await loc('btn-finalize-download').isDisabled(),true);await loc('btn-finalize-download').evaluate(el=>el.click());await page.waitForTimeout(250);assert.equal(dl.length,1);pass('duplicate export blocked');
await click('btn-reset');assert.equal(await state(),'idle_unstarted');assert.equal(await loc('checkbox-consent').isChecked(),false);assert.equal(await loc('finalized-json-preview').textContent(),'');pass('reset clears memory and consent');
await select();await loc('checkbox-consent').check();await page.evaluate(()=>Object.defineProperty(performance,'now',{configurable:true,value:()=>100}));
await click('btn-start-resume');await waitState('running');await click('btn-open-preview');assert.equal(await page.locator('#preview-panel').isVisible(),false);assert.equal(await loc('btn-finalize-download').isDisabled(),true);pass('zero duration rejects preview');
await click('btn-reset');await select();await loc('checkbox-consent').check();await click('btn-start-resume');await waitState('running');await page.evaluate(()=>Object.defineProperty(performance,'now',{configurable:true,value:()=>8e6}));
await waitState('cap_reached');await click('btn-open-preview');assert((await loc('pv-duration').textContent()).includes('7200.000'));assert.equal(await loc('btn-start-resume').isDisabled(),true);pass('synthetic monotonic clock cap reaches exactly 7200 seconds');
assert.equal(errs.length,0);assert.equal(net.length,0);assert.equal(await page.evaluate(()=>{try{return localStorage.length+sessionStorage.length}catch(e){return 0}}),0);pass('no network or JS errors and no observed storage');
const receipt={scope:'synthetic native Chrome browser: manual clicks/download; visibility/blur/clock explicit injected test events',built_in:12,independent:results.length-1,results,download_count:dl.length,real_data:false,training_allowed:false,network_requests:net.length};
fs.writeFileSync(report,JSON.stringify(receipt,null,2),{flag:'wx'});console.log(JSON.stringify(receipt));
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
