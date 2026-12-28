"""So sánh M2 cũ và mới trên cùng dữ liệu EdNet KT1. Chạy bằng python benchmark_ednet.py."""
import csv
import io
import itertools
import json
import os
import subprocess
import sys
import zipfile
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

RUN = Path(__file__).resolve().parent
ML = RUN.parent.parent
RESEARCH = ML / "SpaceX-ML-Research-20261226-2252"
PYTHON = RESEARCH / ".venv/Scripts/python.exe"
SCORER = ML.parent / ".worktrees/ml-quality-shadow-20261226/packages/ml-runtime/dist/knowledge-tracing.js"

# Dùng môi trường đã cài trong dự án, kể cả khi bấm Run từ VS Code.
if Path(sys.executable).resolve() != PYTHON.resolve():
    sys.exit(subprocess.call([PYTHON, "-B", "-X", "utf8", __file__]))

sys.path.insert(0, str(RESEARCH))
os.chdir(RESEARCH)
import numpy as np
import pyarrow.parquet as pq
from common import part, sha, verify, clf

for version in ["old", "models"]:
    folder = RUN / "quality" / version / "m2"
    manifest = json.loads((folder / "manifest.json").read_text())
    assert sha(folder / "weights.json") == manifest["sha256"]
    print(version, manifest["version"], flush=True)

# Giữ cách chia và lọc trong ednet.py. Mỗi câu chỉ dùng thẻ kỹ năng đầu tiên.
source = verify("ednet.parquet")
assert sha(source) == "7908e8d37925de5321877a7a62bfe082aa7cda38b415923e2b28e350fe61fdd9"
with zipfile.ZipFile(verify("contents.zip")) as z:
    items = list(csv.DictReader(io.TextIOWrapper(z.open("contents/questions.csv"))))
sizes = Counter(x["bundle_id"] for x in items)
questions = {x["question_id"]: (x["correct_answer"], x["tags"].split(";")[0])
             for x in items if sizes[x["bundle_id"]] == 1 and x["tags"].split(";")[0] not in ("", "-1")}
cutoff = int(datetime(2019, 8, 1, tzinfo=timezone.utc).timestamp() * 1000)


def records():
    cols = ["subject_id", "timestamp", "question_id", "user_answer"]
    for batch in pq.ParquetFile(source).iter_batches(columns=cols, batch_size=65536):
        yield from zip(*(col.to_pylist() for col in batch.columns))


sequences, seen = [], set()
for i, (uid, group) in enumerate(itertools.groupby(records(), key=lambda row: row[0])):
    if i >= 32000:
        break
    assert uid not in seen
    seen.add(uid)
    if part(uid) < 82:
        continue
    rows = list(group)
    times = Counter(r[1] for r in rows)
    history = sorted((t, questions[k][1], int(a == questions[k][0]))
                     for _, t, k, a in rows if k in questions and times[t] == 1 and a in ("a", "b", "c", "d"))
    if len(history) > 1 and history[-1][0] >= cutoff:
        sequences.append(history)

assert len(sequences) == 1092
print("EdNet KT1 | 1.092 người học | Tối đa 64 câu trước mỗi dự đoán", flush=True)
# Dùng đúng hai hàm dự đoán của dự án. Chỉ thêm đáp án sau khi cả hai đã chấm.
js = """
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
const [file, root] = process.argv.slice(1);
const kt = await import(pathToFileURL(file).href);
const read = d => JSON.parse(fs.readFileSync(root+'/'+d+'/m2/weights.json','utf8'));
const before = kt.compileKnowledgeTracingRaschV2(read('old'));
const after = kt.compileSkillPfa(read('models'));
const [cutoff, sequences] = JSON.parse(fs.readFileSync(0, 'utf8'));
const scores = [];
for (const [i, sequence] of sequences.entries()) {
    const history = [];
    for (const [time, skill, correct] of sequence) {
        const at = new Date(time).toISOString();
        if (history.length && time >= cutoff) {
            const input = {targetSkill: skill, at, history};
            scores.push([i, correct, before(input).mastery, after(input).mastery]);
        }
        history.push({skill, at, correct: Boolean(correct)});
        if (history.length > 64) history.shift();
    }
}
process.stdout.write(JSON.stringify(scores));
"""
result = subprocess.run(["node", "--input-type=module", "-e", js, SCORER, RUN / "quality"],
                        input=json.dumps([cutoff, sequences]), text=True, stdout=subprocess.PIPE, check=True)
idx, y, old, new = np.asarray(json.loads(result.stdout)).T
idx = idx.astype(int)
assert len(y) == 99896 and len(set(idx)) == 1092 and np.isfinite([old, new]).all()
a, b = clf(y, old), clf(y, new)
print(f"{len(y)} lượt dự đoán | Tỷ lệ trả lời đúng {y.mean():.2%}")
print("M2            AUC       Brier      Xác suất trung bình")
for name, m, p in [("Rasch cũ", a, old), ("PFA mới", b, new)]:
    print(f"{name:<13} {m['auc']:.4f}    {m['brier']:.4f}     {p.mean():.2%}")
print(f"AUC thay đổi {b['auc']-a['auc']:+.4f} | Brier giảm {1-b['brier']/a['brier']:.2%}")

# Lấy mẫu lại theo người học vì một người có thể trả lời nhiều lần.
diff = (y - new)**2 - (y - old)**2
sums, counts = np.bincount(idx, weights=diff), np.bincount(idx)
sample = np.random.default_rng(125).integers(len(counts), size=(4000, len(counts)))
lo, hi = np.quantile(sums[sample].sum(axis=1) / counts[sample].sum(axis=1), [.025, .975])
print(f"Brier mới trừ cũ {diff.mean():+.5f} | Khoảng tin cậy bootstrap 95% [{lo:.5f}, {hi:.5f}]")
print("Đây là phép thử chuyển sang EdNet, dùng quy tắc ánh xạ kỹ năng có sẵn của mỗi model.")
