import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Pool } from "pg";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { signAccessToken } from "@spacex/auth";
import { createIdentityApp } from "./app.js";

const account = randomUUID(), sid = randomUUID(), learner = randomUUID(), branch = randomUUID(), requestId = randomUUID();
const auth = {secret:"synthetic-identity-ml-owner-test-only-secret",issuer:"fixture",audience:"fixture",identityUrl:"http://identity.test"};
const now = new Date("2026-12-25T00:00:00Z");
let sessionActive: boolean, ownerRow: Record<string,unknown> | null, calls: string[], server: ReturnType<ReturnType<typeof createIdentityApp>["listen"]>;
let url: string, token: string;
beforeEach(async () => {
  sessionActive=true; ownerRow={accountEpoch:"101",membershipEpoch:"202",observedAt:now,expiresAt:new Date(+now+10_000)};calls=[];
  const pool = {query:vi.fn(async (sql:string,args:unknown[]) => {
    calls.push(sql);
    if(sql.startsWith("SELECT a.* FROM sessions")) {
      expect(args).toEqual([sid,account]);
      return {rows:sessionActive?[{role:"student",branch_ids:[branch],active:true}]:[]};
    }
    if(sql.includes('AS "membershipEpoch"')) {
      expect(args).toEqual([sid,account,learner,branch]);
      expect(sql).toContain("s.revoked_at IS NULL");
      expect(sql).toContain("l.ml_scope_epoch IS NOT NULL");
      return {rows:ownerRow?[ownerRow]:[]};
    }
    throw Error("unexpected query");
  })} as unknown as Pool;
  token=await signAccessToken({id:account,role:"student",branchIds:[branch]},sid,auth);
  server=createIdentityApp(pool,auth,"http://org.test").listen(0,"127.0.0.1");
  await new Promise<void>(resolve=>server.once("listening",resolve));url="http://127.0.0.1:"+(server.address() as AddressInfo).port;
});
afterEach(async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));});
const request=(extra:Record<string,string>={},credential=token)=>fetch(url+"/api/v1/auth/ml-owner-witness?"+new URLSearchParams({requestId,learnerId:learner,branchId:branch,...extra}),
  {headers:{authorization:"Bearer "+credential}});

it("reads exact current session and owner epoch without returning raw session or unrelated identity data",async()=>{
  const res=await request();expect(res.status).toBe(200);expect(res.headers.get("cache-control")).toBe("no-store");
  expect((await res.json()).data).toEqual({requestId,accountId:account,learnerId:learner,branchId:branch,
    accountEpoch:"101",membershipEpoch:"202",observedAt:now.toISOString(),expiresAt:new Date(+now+10_000).toISOString()});
  expect(calls).toHaveLength(2);
});
it("denies unauthenticated, revoked, unknown branch and extra caller fields",async()=>{
  expect((await request({},"invalid")).status).toBe(401);expect(calls).toHaveLength(0);
  sessionActive=false;expect((await request()).status).toBe(401);expect(calls).toHaveLength(1);
  sessionActive=true;expect((await request({branchId:randomUUID()})).status).toBe(403);
  expect((await request({nonce:"bogus"})).status).toBe(400);
  expect(calls.filter(q=>q.includes('AS "membershipEpoch"'))).toHaveLength(0);
});
it("denies missing legacy epoch, missing membership and expired witness",async()=>{
  ownerRow={...ownerRow,membershipEpoch:null};expect((await request()).status).toBe(403);
  ownerRow=null;expect((await request()).status).toBe(403);
  ownerRow={accountEpoch:"101",membershipEpoch:"202",observedAt:now,expiresAt:now};expect((await request()).status).toBe(403);
});
