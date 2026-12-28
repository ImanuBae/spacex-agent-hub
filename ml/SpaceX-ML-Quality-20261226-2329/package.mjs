import fs from "node:fs";
const read=k=>JSON.parse(fs.readFileSync(k,'utf8'));
const s=read('unseen-models-result.json').metrics;
const p=read('completion-policy.json').models;
const base=read('result-blind24.json').results[0];
const m4=read('result-blind24-expanded.json').results[2];
const metrics={
 m1:{fit:10627,simIntentMacroF1:s.macroF1,simSlotF1:s.slotF1,simFalseHandoff:s.handoff,simSample:s.count},
 m3b:{simIpsGain:p.ips.reward[0],simDrGain:p.dr.reward[0],simHideDelta:p.dr.hide[0],simUniqueDelta:p.dr.lessons[0]},
 m4:{simTrainingQueries:4364,simHoldout:24,simCombinedNdcg3:m4.ndcg3,simCombinedMrr:m4.mrr,sqlNdcg3:base.ndcg3,sqlMrr:base.mrr}
};
for (const [key,values] of Object.entries(metrics)){
  const f='models/'+key+'/manifest.json', model=read(f);model.metrics=values;
  fs.writeFileSync(f,JSON.stringify(model,null,2));
}
