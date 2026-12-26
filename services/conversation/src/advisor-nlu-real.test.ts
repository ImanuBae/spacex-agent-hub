import {afterEach,expect,it,vi} from "vitest";
import {randomUUID} from "node:crypto";
import {mkdtemp,readFile,rmdir,unlink,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createModelRuntimeTracker} from "@spacex/ml-runtime";
import {createLiveAdvisorNlu,createSyntheticAdvisorNlu} from "./advisor-nlu-real.js";
import {missingGoal} from "./advisor-nlu.js";
import {createLocalAdvisor} from "./local-advisor.js";
const path=process.env.M1_SYNTHETIC_ARTIFACT_DIR;
const candidate=process.env.ML_QUALITY_ARTIFACT_DIR;
const pilot=process.env.ML_PILOT_ARTIFACT_DIR;
it.skipIf(!pilot)("uses the promoted CRF for one missing topic and rejects ambiguous goals",async()=>{
 const tracker=createModelRuntimeTracker("nlu","on");
 const model=await createLiveAdvisorNlu({ML_ARTIFACT_DIR_M1:join(pilot!,"m1")},tracker);
 expect(missingGoal(model,"Bắt đầu từ số không thì nên học Python theo lộ trình nào?","roadmap")).toBe("python");
 expect(missingGoal(model,"Tôi muốn học Excel để lập báo cáo","search")).toBeUndefined();
 expect(missingGoal(model,"Không cần gọi lại cho tôi","search")).toBeUndefined();
 expect(tracker.snapshot()).toMatchObject({effectiveStatus:"on",modelApplied:1,errors:0});
});
it.skipIf(!candidate)("rejects negated callbacks in the shadow CRF and cannot activate it via beta",async()=>{
 const env={ML_ARTIFACT_DIR_M1:join(candidate!,"m1"),WEB_CHAT_PUBLIC_NLU_BETA:"true"};
 const tracker=createModelRuntimeTracker("nlu","shadow");
 const model=await createLiveAdvisorNlu(env,tracker);
 expect(model?.mode).toBe("shadow");
 for(const text of ["Không cần liên hệ lại, báo ngày bắt đầu là được rồi","Đừng gọi lại cho chị","ko muon noi may","k can ket noi nhan vien"]){
   expect(model?.predict(text)).toMatchObject({handoffGuard:"negated",intent:expect.not.stringMatching(/^handoff$/)});
 }
 expect(await createLiveAdvisorNlu(env,createModelRuntimeTracker("nlu","on"))).toBeUndefined();
 expect(await createLiveAdvisorNlu(env,createModelRuntimeTracker("nlu","off"))).toBeUndefined();
});
const opt=(mode:"on"|"shadow"="on")=>({enabled:true as const,dataset:"synthetic" as const,mode,artifactDir:path!});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks()});
it("cannot load without explicit isolated context or on production",async()=>{
 expect(await createSyntheticAdvisorNlu()).toBeUndefined();
 vi.stubEnv("NODE_ENV","production");
 expect(await createSyntheticAdvisorNlu(opt())).toBeUndefined();
});
it.skipIf(!path)("runs the exact native synthetic v0.3 scores, all business guards remain authoritative",async()=>{
 const model=await createSyntheticAdvisorNlu(opt());
 expect(model).toBeDefined();
 expect(model?.predict("minh muon tim khoa hoc excel co ban")).toMatchObject({
   intent:"search",rawIntent:"search",handoffGuard:"none",rawIntentConfidence:1,
   slots:[{type:"GOAL",startToken:5,endToken:8}],
 });
 expect(missingGoal(model,"minh muon tim khoa hoc excel co ban","search")).toBe("excel co ban");
 for(const line of ["khong chon excel","xin gap nhan vien","excel hoac python","khong phai excel","a@example.test"])
   expect(missingGoal(model,line,"search")).toBeUndefined();
 const shadow=await createSyntheticAdvisorNlu(opt("shadow"));
 expect(shadow?.predict("minh muon tim khoa hoc excel co ban")).toBeDefined();
 expect(missingGoal(shadow,"minh muon tim khoa hoc excel co ban","search")).toBeUndefined();
 expect(await createSyntheticAdvisorNlu({...opt(),artifactDir:path+"-missing"})).toBeUndefined();
 vi.stubEnv("NODE_ENV","production");
 expect(model?.predict("minh muon tim khoa hoc excel co ban")).toBeNull();
 expect(missingGoal(model,"minh muon tim khoa hoc excel co ban","search")).toBeUndefined();
});
it.skipIf(!path)("actual advisor remains deterministic on high-risk authority paths with real scorer injected",async()=>{
 const model=await createSyntheticAdvisorNlu(opt());
 expect(model).toBeDefined();
 const predict=vi.fn(model!.predict);const stage={...model!,predict};
 const branch=randomUUID(),signal=new AbortController().signal;
 const baseline=createLocalAdvisor("","http://catalog.local","","");
 const advisor=createLocalAdvisor("","http://catalog.local","","",stage);
 const post=vi.fn(async()=>Response.json({data:[]}));vi.stubGlobal("fetch",post);
 for(const text of ["xin gap nhan vien","toi muon hoan tien","khong muon gap nhan vien"])
   expect(await advisor([{text}],branch,signal)).toEqual(await baseline([{text}],branch,signal));
 expect(predict).not.toHaveBeenCalled();
});
it.skipIf(!path)("real artifact recovers one missing rule goal only after exact Catalog-owner match",async()=>{
 const real=await createSyntheticAdvisorNlu(opt());
 expect(real).toBeDefined();
 const predict=vi.fn(real!.predict), stage={...real!,predict};
 const text="B\u1eaft \u0111\u1ea7u t\u1eeb s\u1ed1 kh\u00f4ng th\u00ec n\u00ean h\u1ecdc Python theo l\u1ed9 tr\u00ecnh n\u00e0o?";
 const branch=randomUUID(),signal=new AbortController().signal;
 const baseline=createLocalAdvisor("","http://catalog.local","","");
 const advisor=createLocalAdvisor("","http://catalog.local","","",stage);
 const offer={courseId:randomUUID(),courseName:"Python A",packageId:randomUUID(),packageName:"Basic",
   sessionCount:5,priceVnd:350000,reason:"Synthetic only",sellable:true};
 const post=vi.fn().mockResolvedValueOnce(Response.json({data:[offer]}))
   .mockRejectedValueOnce(Error("isolated owner unavailable"))
   .mockResolvedValueOnce(Response.json({data:[{...offer,learning:{skills:["Python"]}}]}));
 vi.stubGlobal("fetch",post);
 const fallback=await baseline([{text}],branch,signal);
 expect(await advisor([{text}],branch,signal)).toEqual(fallback);
 expect(await advisor([{text}],branch,signal)).toEqual(fallback);
 const selected=await advisor([{text}],branch,signal);
 expect(selected).toMatchObject({text:expect.stringContaining("Python A")});
 expect(predict).toHaveBeenCalledTimes(3);
 expect(post).toHaveBeenCalledTimes(3);
 expect(JSON.parse(post.mock.calls[2][1].body)).toEqual({branchId:branch,query:"python",candidates:48});
});

it.skipIf(!path)("rejects any altered manifest or weights with pinned integrity checks",async()=>{
 const scratch=await mkdtemp(join(tmpdir(),"nlu-artifact-pin-test-"));
 const manifest=join(scratch,"manifest.json"),weights=join(scratch,"weights.json");
 try{
   const m=await readFile(join(path!,"manifest.json")), w=await readFile(join(path!,"weights.json"));
   const altered=Buffer.from(m);altered[0]^=1;
   await writeFile(manifest,altered);
   await writeFile(weights,w);
   expect(await createSyntheticAdvisorNlu({...opt(),artifactDir:scratch})).toBeUndefined();
   await writeFile(manifest,m);
   const changed=Buffer.from(w);changed[0]^=1;
   await writeFile(weights,changed);
   expect(await createSyntheticAdvisorNlu({...opt(),artifactDir:scratch})).toBeUndefined();
 }finally{
   await unlink(manifest).catch(()=>undefined);
   await unlink(weights).catch(()=>undefined);
   await rmdir(scratch);
 }
});
