import {afterEach, beforeEach, expect, it, vi} from "vitest";
import type {AddressInfo} from "node:net";
import {randomUUID} from "node:crypto";
import {createApp} from "./app.js";
import {registerCatalogRoutes} from "./routes.js";
import type {OfferRanker} from "./offer-ranker.js";

const {query}=vi.hoisted(()=>({query:vi.fn()}));
vi.mock("./db/client.js",()=>({db:{},pool:{query}}));
const branchId=randomUUID();
const offers=[350000,650000,900000].map((priceVnd,i)=>({
  packageId:randomUUID(),courseId:randomUUID(),courseCode:"FAKE-"+i,
  courseName:"Fixture "+i,packageName:"Fixture",priceVnd,sessionCount:5,
  sellable:true,deliveryModes:["online"],reason:"Synthetic only",
}));
const rankedFields=offers.map((o,i)=>({...o,priceVnd:String(o.priceVnd),
  exact_title:i===0,exact_label:false,exact_meta:false,exact_field:false,exact_title_length:i===0?7:0,keyword_score:"18",title_hits:"1",branch_ids:[branchId]}));
const fallbackFields=offers.map(o=>({...o,priceVnd:String(o.priceVnd)}));
const config={secret:"synthetic-catalog-test-secret-at-least-32-bytes",issuer:"catalog-test",audience:"catalog-test"};
beforeEach(()=>{vi.spyOn(performance,"now").mockReturnValue(0)});
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();query.mockReset()});
async function request(ranker?:OfferRanker){
  const app=createApp("catalog-test",app=>registerCatalogRoutes(app,config,undefined,undefined,ranker));
  const server=app.listen(0,"127.0.0.1");
  try{
    await new Promise<void>((resolve,reject)=>{server.once("listening",resolve);server.once("error",reject)});
    const result=await fetch("http://127.0.0.1:"+(server.address() as AddressInfo).port+"/internal/catalog/offer-search",{
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({branchId,query:"python",candidates:48,mode:"online"})
    });
    expect(result.status).toBe(200);
    return (await result.json()).data;
  }finally{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()))}
}
it("uses synthetic server injection in existing real HTTP route; hides private scores and retains baseline across modes",async()=>{
  const ready={available:true,scheduleFits:true,funnelReady:true};
  const score=vi.fn((f:readonly number[])=>f[3]);
  const stage:OfferRanker={dataset:"synthetic",mode:"on",eligibility:scope=>({...scope,...ready}),score};
  query.mockResolvedValue({rows:rankedFields});
  expect(await request(stage)).toEqual([offers[0],offers[2],offers[1]]);
  expect(await request({...stage,mode:"shadow"})).toEqual(offers);
  expect(await request({...stage,eligibility:()=>undefined})).toEqual(offers);
  expect(await request({...stage,eligibility:scope=>({...scope,...ready,available:scope.packageId!==offers[0].packageId})})).toEqual(offers);
  expect(await request({...stage,eligibility:scope=>({...scope,...ready,branchId:randomUUID()})})).toEqual(offers);
  expect(score).toHaveBeenCalledTimes(4);
  query.mockResolvedValue({rows:fallbackFields});
  expect(await request()).toEqual(offers);
  vi.stubEnv("NODE_ENV","production");
  expect(await request(stage)).toEqual(offers);
  expect(score).toHaveBeenCalledTimes(4);
});
