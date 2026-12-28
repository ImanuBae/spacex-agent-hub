const {chromium}=require('D:/Imanu/Study/space-agent-hub/.worktrees/public-ui-consolidated-20261226/node_modules/playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-first-run','--disable-background-networking']});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});
  await context.route('**/*',r=>{const u=new URL(r.request().url());return (u.hostname==='spacex.ap.vn' && ['GET','HEAD'].includes(r.request().method()))||['data:','blob:'].includes(u.protocol)?r.continue():r.abort()});
  const page=await context.newPage();
  await page.goto('https://spacex.ap.vn/',{waitUntil:'domcontentloaded'});
  await page.locator('.chat-messenger-launcher').waitFor({state:'visible'});
  await page.locator('.relay-hero .relay-actions button').click();
  await page.locator('#consultation-chat').waitFor({state:'visible'});
  await page.keyboard.press('Escape');
  await page.locator('#consultation-chat').waitFor({state:'hidden'});
  await page.goto('https://spacex.ap.vn/khoa-hoc',{waitUntil:'domcontentloaded'});
  const input=page.locator('.course-toolbar input[type="search"]');
  await input.waitFor({state:'visible',timeout:25000});
  const results=[];
  for(const query of ['Python','SQL']){
   const response=page.waitForResponse(r=>r.url().includes('/api/v1/public-offers?')&&new URL(r.url()).searchParams.get('q')===query&&r.request().method()==='GET',{timeout:25000});
   await input.fill(query);
   const r=await response;assert.equal(r.status(),200);
   const entries=(await r.json()).data;
   assert(Array.isArray(entries)&&entries.length>0);
   await page.waitForFunction(q=>Array.from(document.querySelectorAll('.course-card h3')).some(x=>x.textContent.toLowerCase().includes(q.toLowerCase())),query);
   const visible=await page.locator('.course-card h3').allTextContents();
   results.push({query,http:r.status(),apiResults:entries.length,visible:visible.slice(0,5)});
  }
  console.log(JSON.stringify({result:'pass',landingMessenger:true,chatOpens:true,queries:results,readOnly:true}));
  await context.close();
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1});