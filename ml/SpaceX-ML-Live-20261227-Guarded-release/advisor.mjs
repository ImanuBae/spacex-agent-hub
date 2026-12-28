import {createLocalAdvisor} from '/app/services/conversation/dist/local-advisor.js';
import {createModelRuntimeTracker} from '@spacex/ml-runtime';
import {createLiveAdvisorNlu} from '/app/services/conversation/dist/advisor-nlu-real.js';
import assert from 'node:assert/strict';
const tracker=createModelRuntimeTracker("nlu",process.env.ML_MODE_NLU);
const nlu=await createLiveAdvisorNlu(process.env,tracker);
assert.equal(nlu.mode,'on');
const advisor=m=>createLocalAdvisor("",process.env.CATALOG_URL,process.env.CLASS_URL,process.env.PORTAL_ORIGIN,m);
const q=['Bắt đầu từ số không thì nên học Python theo lộ trình nào?', 'Bắt đầu từ số không thì nên học Excel theo lộ trình nào?', 'Bắt đầu từ số không thì nên học SQL theo lộ trình nào?', 'Bắt đầu từ số không thì nên học Power BI theo lộ trình nào?','Cho mình xin lộ trình học nhé','Muốn học lập trình thì bắt đầu thế nào','Tìm khóa học cho mình','Gợi ý một khóa học phù hợp','Mình muốn học SQL','Tư vấn giúp vài khóa học','Cho mình xem lộ trình','Không cần liên hệ lại, báo ngày bắt đầu là được rồi'];
const output=[];
for (const text of q){
 const ask=m=>advisor(m)([{text}],process.env.CHAT_BRANCH_ID,AbortSignal.timeout(6000),true);
 const baseline=await ask(undefined);
 const before=tracker.snapshot().invocations;
 const result=await ask(nlu);
 const comparable=x=>JSON.stringify(x,(k,v)=>k==='readAt'?'read-time':v);
 const unchanged=comparable(baseline)===comparable(result);
 if(!text.startsWith("Bắt đầu"))assert(unchanged,text);
 output.push({query:text,unchanged,invoked:tracker.snapshot().invocations>before,reply:result?.text?.slice(0,180)});
}
console.log(JSON.stringify({output,status:tracker.snapshot()}));
