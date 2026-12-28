import fs from 'node:fs';
import assert from 'node:assert/strict';
import {compileSyntheticPaceScorer} from '../../.worktrees/prod-v5-motion-ml-on-20261226/packages/ml-runtime/dist/pace-score.js';
const weights=JSON.parse(fs.readFileSync('runs/m3b-synthetic-weights.json','utf8'));
const scorer=compileSyntheticPaceScorer(weights);
const ctx={prior_valid_days:21,prior_rate:.8,consecutive_under_target:2,outstanding_last_week:4,most_active_hour:14,prior_hide_rate:.15,prior_later_rate:.2};
assert.equal(scorer({...ctx,prior_valid_days:4},[0,20]),null);
assert.equal(scorer(ctx,[2,20]),null);
const probes=JSON.parse(fs.readFileSync(0,'utf8'));
let maxError=0;
for(const [delta,h,expected] of probes){
 const out=scorer(ctx,[delta,h]);
 const numeric=[out.reward,out.completionRate,out.uniqueLessons,out.hideRate];
 maxError=Math.max(maxError,...numeric.map((a,i)=>Math.abs(a-expected[i])));
}
assert.ok(maxError<1e-10);
console.log(JSON.stringify({arms:probes.length,maxError,invalidInputsRejected:2}));
