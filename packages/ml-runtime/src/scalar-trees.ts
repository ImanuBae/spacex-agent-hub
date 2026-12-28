// Numeric scalar LightGBM trees only. Reject unknown formats before they reach any caller.
// A verified artifact and model-specific guardrails are still required to use predictions.
type Obj=Record<string,unknown>;
type Node={value:number}|{feature:number;threshold:number;left:Node;right:Node};
const object=(value:unknown):Obj=>{
  if(!value || typeof value!=="object" || Array.isArray(value)) throw new Error("Invalid tree object");
  return value as Obj;
};
const finite=(input:unknown):number=>{
  if(typeof input!=="number" || !Number.isFinite(input)) throw new Error("Invalid numeric tree value");
  return input;
};
const integer=(input:unknown,min:number,max:number)=>{
  const value=finite(input);
  if(!Number.isSafeInteger(value)||value<min||value>max) throw new Error("Invalid tree index");
  return value;
};

export function compileScalarTreeEnsemble(model:unknown, objective:"huber"|"lambdarank", featureCount:number) {
  integer(featureCount,1,64);
  const raw=object(model);
  if(raw.objective!==objective || raw.num_class!==1 || raw.num_tree_per_iteration!==1 ||
    raw.average_output!==false || !Array.isArray(raw.feature_names) || raw.feature_names.length!==featureCount ||
    !Array.isArray(raw.tree_info) || raw.tree_info.length===0 || raw.tree_info.length>128)
    throw new Error("Unsupported scalar tree ensemble");
  integer(raw.max_feature_idx,0,featureCount-1);
  let nodes=0;
  function compile(source:unknown, depth:number):Node {
    if(++nodes>8192 || depth>12) throw new Error("Tree budget exceeded");
    const value=object(source);
    if("leaf_value" in value) {
      if("left_child" in value || "right_child" in value || "split_feature" in value || "leaf_coeff" in value || "leaf_features" in value)
        throw new Error("Unsupported leaf");
      return {value:finite(value.leaf_value)};
    }
    if(value.decision_type!=="<=" || value.missing_type!=="None") throw new Error("Unsupported split");
    return {feature:integer(value.split_feature,0,featureCount-1),threshold:finite(value.threshold),
      left:compile(value.left_child,depth+1),right:compile(value.right_child,depth+1)};
  }
  const trees=raw.tree_info.map((tree,index)=>{
    const entry=object(tree);
    if(entry.tree_index!==index || entry.num_cat!==0) throw new Error("Unsupported tree metadata");
    return compile(entry.tree_structure,0);
  });
  return (features:readonly number[])=>{
    if(!Array.isArray(features) || features.length!==featureCount)
      throw new Error("Missing or invalid model feature");
    for(let index=0;index<featureCount;index++) if(!Object.hasOwn(features,index) || typeof features[index]!=="number" || !Number.isFinite(features[index]))
      throw new Error("Missing or invalid model feature");
    let prediction=0;
    for(const tree of trees) {
      let branch=tree;
      while(!("value" in branch)) branch=features[branch.feature]<=branch.threshold?branch.left:branch.right;
      prediction+=branch.value; // Dumped leaf values include LightGBM shrinkage.
    }
    return finite(prediction);
  };
}


// Local synthetic artifacts have named feature order. The underlying LightGBM dump uses
// Column_N names, so a count alone cannot protect against swapping equally-sized features.
const featureOrders = {
  huber:["video_seconds","video_available","text_words","attachments","difficulty","skill_count","past_active_seconds","past_available"],
  lambdarank:["exact_title","lexical_score","title_hits","price_vnd","has_budget","price_fraction","available","full","direct_branch","single_mode"],
} as const;
export function compileSyntheticScalarTreeArtifact(input:unknown, objective:"huber"|"lambdarank", catalogOverlap = false) {
  const artifact=object(input);
  const expected=objective==="lambdarank" && catalogOverlap
    ? [...featureOrders.lambdarank,"skill_jaccard","alias_jaccard","metadata_coverage"] : featureOrders[objective];
  if(artifact.dataset!=="synthetic" || (objective==="huber" && artifact.schema!=="m3a-offline-duration-v1"))
    throw new Error("Not an eligible synthetic artifact");
  const names=objective==="huber"?artifact.feature_order:artifact.feature_schema;
  if(!Array.isArray(names) || names.length!==expected.length || expected.some((name,i)=>name!==names[i]))
    throw new Error("Unexpected model feature order");
  const score=compileScalarTreeEnsemble(artifact.model,objective,expected.length);
  if(objective!=="lambdarank") return score;
  // The frozen M4 synthetic feature producer uses float32 before LightGBM.
  // Match its split comparisons without changing Huber or generic tree callers.
  return (features:readonly number[])=>{
    if(!Array.isArray(features) || features.length!==expected.length)
      throw new Error("Missing or invalid model feature");
    const rounded:number[]=[];
    for(let index=0;index<expected.length;index++) {
      if(!Object.hasOwn(features,index)) throw new Error("Missing or invalid model feature");
      rounded.push(finite(Math.fround(finite(features[index]))));
    }
    return score(rounded);
  };
}

// M3A labels are normalized in 600-second units; raw tree scores are not seconds.
// Keep this distinct from the raw scorer used by existing parity callers and LambdaRank.
export function compileSyntheticDurationSecondsArtifact(input:unknown) {
  const artifact=object(input);
  if(artifact.label_unit_seconds!==600) throw new Error("Unexpected duration label unit");
  const raw=compileSyntheticScalarTreeArtifact(artifact,"huber");
  return (features:readonly number[])=>{
    const seconds=finite(raw(features)*600);
    if(seconds<1 || seconds>86400) throw new Error("Invalid estimated duration");
    return seconds;
  };
}
