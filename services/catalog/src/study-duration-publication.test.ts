import { describe, expect, it, vi } from "vitest";
import { CurriculumInput, durationFeatureWordCount } from "@spacex/contracts";
import { readM3aPublishedFeatures, type DurationScope, type VerifyDurationOwner } from "./study-duration-publication.js";
import type { PoolClient } from "pg";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const scope: DurationScope = { accountId:id(1), learnerId:id(2), branchId:id(3), enrollmentId:id(4), classId:id(5), courseId:id(6),
  curriculum:7, accountEpoch:"4", membershipEpoch:"5", entitlementVersion:6, grantEventId:id(7), scopeSeq:8,
  headDigest:"a".repeat(64), purpose:"ML_PERSONALIZED_INFERENCE", modelKey:"duration-estimator" };
const lesson = () => ({id:id(11), title:"Lesson",published:true,body:"Bài học SQL 2",skills:["sql.basics"],
  materials:[{id:id(12),title:"Video",published:true, kind:"video",url:"https://example.invalid/video",durationSeconds:600},
    {id:id(13),title:"Exercise",published:true,kind:"link",url:"https://example.invalid/exercise"}],
  durationFeatureMetadata:{version:"m3a-publication-v1",textWords:4,difficulty:3}});
const module = () => ({id:id(10),title:"Module",published:true,lessons:[lesson()]});
const proof = (s: DurationScope) => ({...s,observedAt:Date.now()-1,expiresAt:Date.now()+5000});
function fixture(modules: unknown = [module()], version=scope.curriculum){
  const query=vi.fn(async()=>({rows:[{published_version:version,published_modules:modules}]}));
  const client={query} as unknown as Pick<PoolClient,"query">;
  const verify=vi.fn(async(s:DurationScope)=>proof(s));
  return {query,client,verify};
}
describe("M3 publication owner feature boundary",()=>{
  it("legacy curriculum unchanged; explicit metadata valid and bound to canonical body",()=>{
    const m=module();const old={...m.lessons[0]};Reflect.deleteProperty(old,"durationFeatureMetadata");
    const legacy={version:7,publish:true,modules:[{...m,lessons:[old]}]};
    expect(CurriculumInput.parse(legacy)).toEqual(legacy);
    expect(durationFeatureWordCount(m.lessons[0].body)).toBe(4);
    expect(CurriculumInput.safeParse({version:7,publish:true,modules:[m]}).success).toBe(true);
    m.lessons[0].durationFeatureMetadata.textWords=2;
    expect(CurriculumInput.safeParse({version:7,publish:true,modules:[m]}).success).toBe(false);
  });
  it("reads actual published columns and locked version after authority, yields exact feature order without raw text",async()=>{
    const f=fixture();expect(await readM3aPublishedFeatures(f.client,scope,[id(11)],f.verify)).toEqual([[600,1,4,1,3,1,0,0]]);
    expect(f.query).toHaveBeenCalledWith(expect.stringContaining("published_version=$2 FOR SHARE"),[scope.courseId,scope.curriculum]);
    expect(f.verify).toHaveBeenCalledTimes(2);
    expect(f.verify.mock.invocationCallOrder[0]).toBeLessThan(f.query.mock.invocationCallOrder[0]);
  });
  it("no verifier, wrong epoch, wrong purpose, expiry, stale consent all deny before reading",async()=>{
    const f=fixture();for(const verify of [undefined,async(s:DurationScope)=>({...proof(s),accountEpoch:"9"}),async(s:DurationScope)=>({...proof(s),expiresAt:0}),async(s:DurationScope)=>({...proof(s),headDigest:"b".repeat(64)})])
      expect(await readM3aPublishedFeatures(f.client,scope,[id(11)],verify)).toBeUndefined();
    expect(await readM3aPublishedFeatures(f.client,{...scope,purpose:"ML_MODEL_TRAINING"} as unknown as DurationScope,[id(11)],f.verify)).toBeUndefined();
    expect(f.query).not.toHaveBeenCalled();
  });
  it("changed consent/entitlement after read denies all features",async()=>{
    const f=fixture();let calls=0;const verify:VerifyDurationOwner=async s=>++calls===1?proof(s):({...proof(s),entitlementVersion:99});
    expect(await readM3aPublishedFeatures(f.client,scope,[id(11)],verify)).toBeUndefined();expect(calls).toBe(2);
  });
  it("missing author metadata, bad word count, unpublished lesson, stale version all deny",async()=>{
    const old=module();const legacy={...old.lessons[0]};Reflect.deleteProperty(legacy,"durationFeatureMetadata");
    const missing=[{...old,lessons:[legacy]}];const invalid=module();invalid.lessons[0].durationFeatureMetadata.textWords=99;
    const hidden=module();hidden.lessons[0].published=false;
    for(const [m,v] of [[missing,7],[[invalid],7],[[hidden],7],[[module()],6]] as const){const f=fixture(m,v);expect(await readM3aPublishedFeatures(f.client,scope,[id(11)],f.verify)).toBeUndefined();}
  });
  it("no video duration or insufficient known coverage is blocked, not zero-filled",async()=>{
    const a=module();delete a.lessons[0].materials[0].durationSeconds;const f=fixture([a]);expect(await readM3aPublishedFeatures(f.client,scope,[id(11)],f.verify)).toBeUndefined();
    const b=module();b.lessons[0].materials=b.lessons[0].materials.slice(1);const g=fixture([b]);expect(await readM3aPublishedFeatures(g.client,scope,[id(11)],g.verify)).toBeUndefined();
  });
  it("missing skill metadata, duplicate target and errors fail closed",async()=>{
    const a=module();a.lessons[0].skills=[];const f=fixture([a]);expect(await readM3aPublishedFeatures(f.client,scope,[id(11)],f.verify)).toBeUndefined();
    const g=fixture();expect(await readM3aPublishedFeatures(g.client,scope,[id(11),id(11)],g.verify)).toBeUndefined();expect(g.query).not.toHaveBeenCalled();
    expect(await readM3aPublishedFeatures(g.client,scope,[id(11)],async()=>{throw Error("unavailable");})).toBeUndefined();
  });
});
