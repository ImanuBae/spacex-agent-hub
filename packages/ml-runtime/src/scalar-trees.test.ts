import { describe, expect, it } from "vitest";
import { compileScalarTreeEnsemble, compileSyntheticScalarTreeArtifact } from "./scalar-trees.js";

const rankFeatures=["exact_title","lexical_score","title_hits","price_vnd","has_budget","price_fraction","available","full","direct_branch","single_mode"];
const durationFeatures=["video_seconds","video_available","text_words","attachments","difficulty","skill_count","past_active_seconds","past_available"];
const threshold=.449999995;
function model(objective:"huber"|"lambdarank", featureCount:number){
  return {objective, num_class:1, num_tree_per_iteration:1, average_output:false,
    feature_names:Array.from({length:featureCount},(_,i)=>"Column_"+i),
    max_feature_idx:featureCount-1,
    tree_info:[{tree_index:0,num_cat:0,tree_structure:{
      split_feature:5,threshold,decision_type:"<=",missing_type:"None",
      left_child:{leaf_value:1},right_child:{leaf_value:2}
    }}]};
}
function ranker(){
  return compileSyntheticScalarTreeArtifact({dataset:"synthetic",feature_schema:rankFeatures,model:model("lambdarank",10)},"lambdarank");
}
const rankInput=[0,21,2,450000,1,.45,1,0,1,0];
describe("synthetic M4 float32 feature boundary",()=>{
  it("matches a float32-trained tree near a split while preserving the caller vector",()=>{
    const input=Object.freeze([...rankInput]);
    const generic=compileScalarTreeEnsemble(model("lambdarank",10),"lambdarank",10);
    expect(Math.fround(input[5])).toBeLessThan(threshold);
    expect(generic(input)).toBe(2);
    expect(ranker()(input)).toBe(1);
    expect(ranker()(input)).toBe(generic(input.map(Math.fround)));
    expect(input).toEqual(rankInput);
  });
  it("fails closed on missing, nonnumeric, nonfinite or overflowing float32 features",()=>{
    const score=ranker();
    const hole=[...rankInput];delete hole[5];
    for(const input of [rankInput.slice(1),hole,[...rankInput.slice(0,5),NaN,...rankInput.slice(6)],
      [...rankInput.slice(0,5),Number.MAX_VALUE,...rankInput.slice(6)],
      [...rankInput.slice(0,5),".45",...rankInput.slice(6)]])
      expect(()=>score(input as number[])).toThrow();
  });
  it("does not change the Huber synthetic or generic double feature semantics",()=>{
    const input=[0,0,0,0,0,.45,0,0];
    const score=compileSyntheticScalarTreeArtifact({dataset:"synthetic",schema:"m3a-offline-duration-v1",
      feature_order:durationFeatures,model:model("huber",8)},"huber");
    expect(score(input)).toBe(2);
  });
});
