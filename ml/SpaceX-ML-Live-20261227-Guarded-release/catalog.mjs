import pg from 'pg';
import assert from 'node:assert/strict';
import {searchPublicOffers} from '/app/services/catalog/dist/offer-search.js';
import {loadLiveCatalogModels} from '/app/services/catalog/dist/live-ml.js';
import {verifyClassEligibility} from '/app/services/catalog/dist/class-eligibility.js';
const c = new pg.Client({connectionString:process.env.DATABASE_URL});
await c.connect();
await c.query("BEGIN READ ONLY");
await c.query("SET LOCAL statement_timeout='2s'");
const branchId=process.env.CHAT_BRANCH_ID || (await c.query("select distinct unnest(branch_ids) as id from courses where status='active' limit 1")).rows[0]?.id;
assert(branchId);
const {m4Ranker:stage,m4Tracker:t}=await loadLiveCatalogModels();
assert.equal(stage.mode,'on');
const report={output:[],top:0,coverage:0,n:0,unchanged:0,lookups:0,verified:0,scored:0,errors:0,fallbacks:{}};
const ranker={...stage,verifyClassEligibility:async (input,offers,fields)=>{
 report.lookups++;
 const facts=await verifyClassEligibility(process.env.CLASS_URL,input,offers,fields,{secret:process.env.CLASS_ELIGIBILITY_SECRET});
 if(facts?.size===offers.length)report.verified++;
 return facts
}};
for(const [target,query] of [["CS50SQL","câu lệnh sql cho cơ sở dữ liệu quan hệ"],["CS50P","bắt đầu lập trình bằng ngôn ngữ python"],["CS50P","bài tập python cho người chưa biết gì"],["CS50R","phân tích thống kê với ngôn ngữ r"],["JS","học web xử lý sự kiện javascript"],["POWERBI","trực quan hóa bằng dashboard power bi"],["PANDAS","tổng hợp dữ liệu dùng pandas"],["CS50AI","trí tuệ nhân tạo python và máy học"],["EXCEL","làm báo cáo đơn hàng bằng bảng tính excel"],["CALCULUS","tính tích phân và chuỗi số"],["DOCKER","chạy container với docker"],["CLOUD","điện toán đám mây cho người mới học"],["REST","làm API dùng HTTP và json"],["LINUX","linux và thao tác bằng bash"],["REACT","lớp xây dựng giao diện reactjs"],["SPRING","học java để viết api spring boot"],["CS50CYBER","an ninh mạng để bảo vệ tài khoản"],["HTML","em muốn học tạo biểu mẫu html"],["CICD","tự động kiểm thử với github actions"],["ALGORITHMS","tìm hiểu đồ thị và quy hoạch động"],["STATISTICS","kiểm định và hồi quy trong thống kê"],["CS50WEB","phát triển trang web bằng python django"],["CSS","làm web responsive với flexbox"],["FINANCE","phân tích dòng tiền và định giá đầu tư"]]){
 const input={branchId,query,candidates:48};
 const original=await searchPublicOffers(c,input);
 const n=t.snapshot().invocations;
 const result=await searchPublicOffers(c,input,undefined,ranker);
 if(original.length) { assert.deepEqual(result.map(o=>o.packageId).sort(),original.map(o=>o.packageId).sort()); assert.equal(result[0].packageId,original[0].packageId); }
 else assert.equal(result.length,0);
 const rank=result.findIndex(o=>o.courseCode.split('-').at(-1)===target)+1;
 report.n++; if(rank>0)report.coverage++; if(rank===1)report.top++;
 const unchanged=JSON.stringify(result)===JSON.stringify(original);
 if(unchanged)report.unchanged++;
 const v=t.snapshot();
 assert.equal(v.invocations,n+1);
 if(v.lastOutcome==='applied')report.scored++;
 else report.fallbacks[v.lastFallbackReason]=(report.fallbacks[v.lastFallbackReason]||0)+1;
 report.output.push({target,query,rank,before:original.length,after:result.length,first:result[0]?.courseCode,applied:v.lastOutcome==='applied',unchanged});
}
await c.end();
report.errors=t.snapshot().errors;
report.applied=t.snapshot().modelApplied;
console.log(JSON.stringify(report));
