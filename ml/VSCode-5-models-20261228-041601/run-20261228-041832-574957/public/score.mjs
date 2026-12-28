// Chạy hai bộ trọng số qua chính các hàm dự đoán của dự án.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const [key, folder, repo] = process.argv.slice(2);
const load = file => import(pathToFileURL(join(repo, file)));
const runtime = await load('packages/ml-runtime/dist/index.js');
const data = JSON.parse(readFileSync(0, 'utf8'));
function artifact(version) {
    const dir = join(folder, version, key);
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json')));
    const bytes = readFileSync(join(dir, 'weights.json'));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.sha256);
    return { manifest, weights: JSON.parse(bytes) };
}
const old = artifact('old'), current = artifact('models');
let scores;
if (key === 'm1') {
    const before = runtime.compileNluV03Scorer(old.manifest, old.weights);
    const after = runtime.compileNluV04Scorer(current.manifest, current.weights);
    scores = data.map(text => [before(text)?.intent ?? 'abstain', after(text)?.intent ?? 'abstain']);
} else if (key === 'm3a') {
    const models = [old, current].map(x => runtime.compileSyntheticDurationSecondsArtifact(x.weights));
    // Các trường ngoài độ dài video và cờ có video đều thiếu.
    scores = data.map(seconds => models.map(score => score([seconds, 1, 0, 0, 0, 0, 0, 0])));
} else if (key === 'm3b') {
    const models = [old, current].map(x => runtime.compileSyntheticPaceScorer(x.weights));
    // study-guidance.ts giữ nhịp học cố định. Mốc ban đầu là 20h.
    scores = data.map(context => models.map(score => {
        const base = score(context, [0, 20]);
        assert(base);
        let best = base, chosen = 20;
        for (const h of [8, 14, 20]) {
            const test = score(context, [0, h]);
            if (test.reward > best.reward && test.hideRate <= base.hideRate &&
                test.uniqueLessons >= base.uniqueLessons) {
                best = test;
                chosen = h;
            }
        }
        return chosen;
    }));
} else if (key === 'm4') {
    const before = runtime.compileSyntheticScalarTreeArtifact(old.weights, 'lambdarank');
    const after = runtime.compileSyntheticScalarTreeArtifact(current.weights, 'lambdarank', true);
    const {catalogOverlapFeatures} = await load('services/catalog/dist/offer-ranker.js');
    scores = data.queries.map(([tokens, rows]) => {
        const q = new Set(tokens);
        const items = rows.map(([id, lexical, hits], i) => {
            const f = [0, lexical, hits, 0, 0, 0, 1, 0, 0, 1];
            const extra = catalogOverlapFeatures(q, {skills: data.skills[id]});
            const newScore = after([...f, ...extra]);
            return {id, old: before(f), current: newScore, blend: newScore + .25 * lexical + (i === 0 ? 2 : 0)};
        });
        // So riêng hai model và phiên bản cộng điểm từ khóa của verify.mjs.
        return ['old', 'current', 'blend'].map(field =>
            [...items].sort((a,b) => b[field] - a[field]).slice(0, 3).map(x => x.id));
    });
} else throw new Error('Unknown model');
process.stdout.write(JSON.stringify(scores));
