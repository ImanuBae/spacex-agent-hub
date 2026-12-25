import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Pool } from "pg";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { signAccessToken } from "@spacex/auth";
import { createApp } from "@spacex/http";
import { registerAdjustments } from "./adjustments.js";

const account=randomUUID(),sid=randomUUID(),learner=randomUUID(),branch=randomUUID(),enrollment=randomUUID(),classId=randomUUID(),pkg=randomUUID(),course=randomUUID(),requestId=randomUUID();
const auth={secret:"synthetic-enrollment-ml-owner-test-only-secret",issuer:"fixture",audience:"fixture",identityUrl:"http://identity.test"};
const now=new Date("2026-12-25T00:00:00Z"), expiry=new Date(+now+10_000);
const base={enrollmentId:enrollment,learnerId:learner,branchId:branch,classId,packageId:pkg,enrollmentVersion:2,entitlementVersion:3,observedAt:now,expiresAt:expiry};
let rows: (typeof base|null)[], own=true, offer:Record<string,unknown>, reads:number, ownerCalls:number, catalogCalls:number, token:string,url:string;
let server:ReturnType<ReturnType<typeof createApp>["listen"]>;
const realFetch=globalThis.fetch;
beforeEach(async()=>{
 rows=[base,base]; own=true; offer={packageId:pkg,courseId:course,branchIds:[branch],selfStudy:false,sellable:true};reads=ownerCalls=catalogCalls=0;
 const pool={query:vi.fn(async(sql:string,args:unknown[])=>{
   expect(sql).toContain("JOIN enrollment_entitlements t ON t.enrollment_id=e.id");expect(sql).toContain("t.state='ACTIVE'");
   expect(sql).toContain("e.status='CONFIRMED'");expect(args).toEqual([enrollment]);const row=rows[reads++]??null;return {rows:row?[row]:[]};
 })} as unknown as Pool;
 token=await signAccessToken({id:account,role:"student",branchIds:[branch]},sid,auth);
 vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const path=String(input);
   if(path===auth.identityUrl+"/api/v1/auth/introspect")return Response.json({data:{sub:account,sid}});
   if(path===auth.identityUrl+"/api/v1/auth/learner"){ownerCalls++;return Response.json({data:{accountId:account,learnerId:learner,branchId:branch,
     memberships:[{learnerId:own?learner:randomUUID(),branchId:branch}]}});}
   if(path==="http://catalog.test/api/v1/public-offers/"+pkg){catalogCalls++;expect(new Headers(init?.headers).has("authorization")).toBe(false);
     return Response.json({data:offer});}
   throw Error("unexpected source");
 }));
 server=createApp("enrollment-fixture",app=>registerAdjustments(app,pool,auth,{
   catalogUrl:"http://catalog.test",classUrl:"http://class.test",crmUrl:"http://crm.test",paymentUrl:"http://payment.test",sourceClientId:"fixture",sourceClientSecret:"fixture",
 })).listen(0,"127.0.0.1");
 await new Promise<void>(resolve=>server.once("listening",resolve));url="http://127.0.0.1:"+(server.address() as AddressInfo).port;
});
afterEach(async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));vi.unstubAllGlobals();});
const get=()=>realFetch(url+"/api/v1/student/enrollments/"+enrollment+"/ml-owner-witness?requestId="+requestId,{headers:{authorization:"Bearer "+token}});
it("binds only persisted entitlement and current Catalog package mapping, rechecking owner and durable version",async()=>{
 const r=await get();expect(r.status).toBe(200);expect(r.headers.get("cache-control")).toBe("no-store");
 expect((await r.json()).data).toEqual({requestId,accountId:account,enrollmentId:enrollment,learnerId:learner,branchId:branch,classId,packageId:pkg,courseId:course,
   enrollmentVersion:2,entitlementVersion:3,observedAt:now.toISOString(),expiresAt:expiry.toISOString()});
 expect([reads,ownerCalls,catalogCalls]).toEqual([2,2,1]);
});
it("denies legacy synthesized entitlement and non-owned learner before Catalog lookup",async()=>{
 rows=[null];expect((await get()).status).toBe(403);expect(catalogCalls).toBe(0);
 reads=0;rows=[base];own=false;expect((await get()).status).toBe(403);expect(catalogCalls).toBe(0);
});
it("denies changed entitlement version, expired window, and missing second owner row",async()=>{
 rows=[base,{...base,entitlementVersion:4}];expect((await get()).status).toBe(403);
 reads=0;rows=[base,{...base,observedAt:expiry,expiresAt:new Date(+expiry+10000)}];expect((await get()).status).toBe(403);
 reads=0;rows=[base,null];expect((await get()).status).toBe(403);
});
it("denies foreign Catalog package, branch, self-study and unsupported non-sellable offer",async()=>{
 for(const changed of [{packageId:randomUUID()},{branchIds:[randomUUID()]},{selfStudy:true},{sellable:false}]){
   reads=0;rows=[base,base];offer={packageId:pkg,courseId:course,branchIds:[branch],selfStudy:false,sellable:true,...changed};
   expect((await get()).status).toBe(403);expect(reads).toBe(1);
 }
});
