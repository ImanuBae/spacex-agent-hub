"""Chạy bằng python benchmark_public.py. Chỉ đọc dữ liệu và trọng số đã lưu."""
import ast
import csv
import hashlib
import json
import re
import subprocess
import sys
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

RUN = Path(__file__).resolve().parent
ML = RUN.parent.parent
DATA = RUN / "public"
QUALITY = RUN / "quality"
RESEARCH = ML / "SpaceX-ML-Research-20261226-2252"
REPO = ML.parent / ".worktrees/ml-quality-shadow-20261226"
PYTHON = RESEARCH / ".venv/Scripts/python.exe"
if Path(sys.executable).resolve() != PYTHON.resolve():
    sys.exit(subprocess.call([PYTHON, "-B", "-u", "-X", "utf8", __file__]))

sys.path.insert(0, str(RESEARCH))
import numpy as np
import pyarrow.csv as ac
import pyarrow.parquet as pq
from sklearn.metrics import f1_score
from common import sha, part


def read(path):
    return json.loads(path.read_text(encoding="utf8"))


def predict(key, inputs):
    args = ["node", DATA / "score.mjs", key, QUALITY, REPO]
    run = subprocess.run(args, input=json.dumps(inputs), text=True, encoding="utf8",
                         stdout=subprocess.PIPE, check=True)
    return json.loads(run.stdout)


def normalize(s):
    text = unicodedata.normalize("NFD", s.lower().replace("đ", "d"))
    return " ".join(re.findall(r"\w+", "".join(c for c in text if unicodedata.category(c) != "Mn")))


def comparison(old, new, ref=None):
    out = dict(old=float(old), new=float(new), delta=float(new-old))
    if ref is not None:
        out["reference"] = float(ref)
    return out


def m1():
    # Nhãn gốc là chủ đề tuyển sinh. Chỉ ánh xạ các chủ đề có ý định tương ứng.
    mapping = {"Học phí": "detail", "Thời gian, lịch trình": "schedule",
               "Lịch nhập học & lịch thi": "schedule", "Hướng nghiệp & cơ hội việc làm": "career",
               "Cơ hội việc làm": "career"}
    table = pq.read_table(DATA / "admissions.parquet", columns=["instruction", "input"])
    samples = [(r["input"].strip(), mapping[label]) for r in table.to_pylist()
               if (label := r["instruction"].removeprefix("Câu hỏi về ")) in mapping]
    # MASSIVE chỉ đánh giá nhận diện yêu cầu ngoài phạm vi tư vấn khóa học.
    test = pq.read_table(DATA / "vi-test.parquet", columns=["intent", "utt"])
    intents = json.loads(test.schema.metadata[b"huggingface"])["info"]["features"]["intent"]["names"]
    outside = {"qa_stock", "qa_currency", "weather_query", "cooking_recipe", "iot_hue_lightoff",
               "iot_hue_lighton", "play_music", "transport_taxi", "play_game", "takeaway_order"}
    negatives = [(r["utt"].strip(), "out_of_scope") for r in test.to_pylist() if intents[r["intent"]] in outside]
    fit = set(read(QUALITY / "fit-keys.json"))
    selected = {}
    for text, label in samples + negatives:
        key = normalize(text)
        if key and key not in fit:
            if key in selected:
                assert selected[key][1] == label
            else:
                selected[key] = (text, label)
    texts, labels = zip(*selected.values())
    pred = np.array(predict("m1", texts)).T
    truth = np.array(labels)
    inside = truth != "out_of_scope"
    classes = sorted(set(mapping.values()))
    def f1(p):
        return f1_score(truth[inside], p[inside], average="macro", labels=classes, zero_division=0)
    assert set(truth[inside]) == set(classes)
    return dict(n=int(inside.sum()), all_admissions=len(table), original_mapped=len(samples),
                original_outside=len(negatives), class_counts=dict(Counter(labels)), mapping=mapping,
                outside_topics=sorted(outside), macro_f1=comparison(*map(f1,pred)),
                correct=[int((p[inside] == truth[inside]).sum()) for p in pred],
                abstain=[int((p == "abstain").sum()) for p in pred],
                recall={label:comparison(*[(p[truth == label] == label).mean() for p in pred])
                        for label in sorted(set(labels))})


def video_data():
    path = RESEARCH / "data/video-days.csv"
    assert sha(path) == read(path.with_suffix(".source.json"))["local_sha256"]
    tab = ac.read_csv(path)
    u, v, t, seconds, reached = (tab[k].to_numpy() for k in ["seq","video","start","seconds","reached"])
    fold = np.array([part(i) for i in range(120000)])[u]
    return u, v, t, seconds, reached, fold


def m3a(video):
    u, v, t, seconds, reached, fold = video
    # Cùng tập kiểm tra với video.py. Ước tính độ dài từ người xem khác trong quá khứ.
    a,b,c = [int(datetime(2020, month, 1, tzinfo=timezone.utc).timestamp()) for month in (3,4,6)]
    history = defaultdict(list)
    for i in np.flatnonzero((fold < 30) & (t+86400 < a)):
        history[v[i]].append((seconds[i], reached[i]))
    bank = {}
    for vid, obs in history.items():
        if len(obs) >= 8:
            watched, end = np.asarray(obs).T
            length = np.quantile(end,.95)
            if 60 <= length <= 7200:
                bank[vid] = (length, np.median(watched))
    test = np.flatnonzero((fold >= 82) & (t >= b) & (t+86400 < c) & np.isin(v,list(bank)))
    assert len(test) == 14693 and len(np.unique(u[test])) == 1603
    lengths, median = np.array([bank[k] for k in v[test]]).T
    old, new = np.array(predict("m3a", lengths.tolist())).T
    def mae(p):
        return float(np.abs(seconds[test]-p).mean())
    assert np.isfinite([old,new]).all()
    return dict(n=len(test), viewers=len(np.unique(u[test])), videos=len(np.unique(v[test])),
                mae_seconds=comparison(mae(old),mae(new),mae(median)),
                reduction_pct=100*(1-mae(new)/mae(old)), length_mae=mae(lengths))


def m3b(video):
    # Chỉ đo khung giờ hoạt động. Không có log gửi nhắc hay phản hồi.
    u, _, t, _, _, fold = video
    # Giả định UTC+8. Một ngày có lượt bắt đầu video được tính là một ngày hoạt động.
    # Chỉ lấy tuần đầu mỗi người và khung giờ đầu tiên họ quay lại trong tuần tiếp theo.
    grouped = defaultdict(list)
    for uid, ts in zip(u[fold >= 82], t[fold >= 82]):
        grouped[uid].append(int(ts) + 8*3600)
    inputs, truth, mode = [], [], []
    returned = 0
    for times in grouped.values():
        start = min(times)//86400
        prior = defaultdict(set)
        future = []
        for ts in times:
            d = ts//86400-start
            h = ts//3600%24
            slot = 8 if h < 11 else 14 if h < 17 else 20
            if d < 7:
                prior[slot].add(d)
            elif d < 14:
                future.append((ts,slot))
        if not future:
            continue
        returned += 1
        counts = sorted([(len(prior[h]),h) for h in (8,14,20)],reverse=True)
        if counts[0][0] < 2 or counts[0][0] == counts[1][0]:
            continue
        active = set.union(*prior.values())
        hour = counts[0][1]
        inputs.append(dict(prior_valid_days=7, prior_rate=len(active)/7,
                           consecutive_under_target=6-max(active), outstanding_last_week=7-len(active),
                           most_active_hour=hour, prior_hide_rate=None, prior_later_rate=None))
        truth.append(min(future)[1])
        mode.append(hour)
    old,new = np.array(predict("m3b",inputs)).T
    assert len(old)==len(new)==len(truth)>0
    def hit(hours):
        return (np.asarray(hours)==truth).mean()
    return dict(n=len(truth), audit_users=len(grouped), returned=returned,
                same_slot=comparison(hit(old),hit(new),hit(mode)), fixed20=hit(20),
                changed=int((old!=new).sum()), hits=[int((x==truth).sum()) for x in (old,new)],
                correct_only_old=int(((old==truth)&(new!=truth)).sum()),
                correct_only_new=int(((new==truth)&(old!=truth)).sum()), causal_effect=None)


def m4():
    # Tên học phần là truy vấn. Đích là khóa chứa học phần, ghép theo tên duy nhất.
    # Không đưa danh sách học phần hoặc ID khóa đích vào tìm kiếm hay chấm điểm.
    with (DATA / "courses.csv").open(encoding="utf8",newline="") as f:
        rows = list(csv.DictReader(f))
    names = Counter(normalize(r["title"]) for r in rows)
    catalog = {normalize(r["title"]):r for r in rows if names[normalize(r["title"])]==1}
    ids = sorted(catalog)
    stop = set("a an and for from in of on the to with your introduction module course week part overview".split())
    def words(s):
        return {w for w in normalize(s).split() if len(w)>1 and not w.isnumeric()} - stop
    # Cả hai bộ trọng số đều nhận cùng 20 ứng viên, kể cả khi thiếu đáp án.
    postings = defaultdict(list)
    skills = []
    for i, name in enumerate(ids):
        row = catalog[name]
        labels = ast.literal_eval(row["Skills"]) if row["Skills"].startswith("[") else []
        assert isinstance(labels,list) and all(isinstance(s,str) for s in labels)
        skills.append(labels)
        title, desc, tags = words(name), words(row["Description"]), words(" ".join(labels))
        for term in title | desc | tags:
            postings[term].append((i, 1+5*int(term in title)+2*int(term in desc),int(term in title)))
    by_title = defaultdict(set)
    for item in read(DATA / "modules.json"):
        text = item["text"]
        title = normalize(text.split(" | ")[0].removeprefix("Course Title: "))
        for module in re.findall(r"Module Title: (.+?) \| Description:",text):
            by_title[normalize(module)].add(title)
    # Mỗi khóa lấy một truy vấn duy nhất. Bỏ truy vấn chứa nguyên tên khóa.
    fit = set(read(QUALITY / "m4-keys.json"))
    prompts = defaultdict(list)
    for module, parents in by_title.items():
        if len(parents)!=1 or module in fit:
            continue
        title = next(iter(parents))
        if title in catalog and title not in module and 2 <= len(words(module)) <= 10:
            prompts[title].append(module)
    queries, targets, initial = [], [], []
    for target,title in enumerate(ids):
        if title not in prompts:
            continue
        module = min(prompts[title], key=lambda s: hashlib.sha256(s.encode()).digest())
        tokens = sorted(words(module))
        scores = defaultdict(int)
        hits = Counter()
        for term in tokens:
            for i,weight,in_title in postings[term]:
                scores[i] += weight
                hits[i] += in_title
        ranked = sorted(scores,key=lambda i:(-scores[i],-hits[i],i))[:20]
        queries.append([tokens, [[i,scores[i],hits[i]] for i in ranked]])
        targets.append(target)
        initial.append(ranked)
    out = predict("m4",dict(queries=queries,skills=skills))
    assert len(out) == len(targets) > 0
    assert all(set(order).issubset(initial[i]) for i,orders in enumerate(out) for order in orders)
    def ndcg(order,target):
        return 1/np.log2(order.index(target)+2) if target in order[:3] else 0.
    ref = np.array([ndcg(order,t) for order,t in zip(initial,targets)])
    old,new,blend = np.array([[ndcg(order,t) for order in orders] for orders,t in zip(out,targets)]).T
    covered = np.array([t in order for order,t in zip(initial,targets)])
    return dict(n=len(targets),catalog=len(ids),found=int(covered.sum()),
                ndcg3=comparison(old.mean(),new.mean(),ref.mean()), blend_ndcg3=float(blend.mean()),
                covered_ndcg3=comparison(old[covered].mean(),new[covered].mean(),ref[covered].mean()),
                better=int((new>old).sum()),worse=int((new<old).sum()),equal=int((new==old).sum()))


def main():
    sources = read(DATA / "sources.json")
    for name, info in sources.items():
        assert sha(DATA / name) == info["sha256"]
    print("So sánh 4 model trên dữ liệu công khai | Giữ nguyên trọng số")
    print("[1/4] M1   Tuyển sinh tiếng Việt và MASSIVE vi-VN")
    nlu = m1()
    print("[2/4] M3A  MOOCCubeX | Thời gian xem trong 24 giờ đầu")
    video = video_data()
    duration = m3a(video)
    print("[3/4] M3B  MOOCCubeX | Giờ quay lại xem video")
    timing = m3b(video)
    print("[4/4] M4   Coursera | Tìm khóa học từ tên học phần")
    rank = m4()
    result = dict(m1=nlu,m3a=duration,m3b=timing,m4=rank)
    result["video_source"] = read(RESEARCH / "data/video-days.source.json")
    result["sources"] = sources
    result["weights"] = {k:{d:sha(QUALITY/d/k/"weights.json") for d in ["old","models"]}
                         for k in ["m1","m3a","m3b","m4"]}
    result["scripts"] = {p.name:sha(p) for p in [Path(__file__),DATA/"score.mjs"]}
    dest = DATA / datetime.now().strftime("scores-%Y%m%d-%H%M%S-%f.json")
    with dest.open("x",encoding="utf8") as f:
        json.dump(result,f,indent=2,ensure_ascii=False,allow_nan=False)
    print("\nTác vụ                     Số mẫu       Bản cũ     Bản mới   Mới trừ cũ")
    def row(name,n,m):
        print(f"{name:<26}{n:>7}{m['old']:12.4f}{m['new']:12.4f}{m['delta']:+12.4f}")
    row("M1   Macro F1 (3 nhóm) ↑",nlu["n"],nlu["macro_f1"])
    row("M1   Recall ngoài đề ↑",nlu["class_counts"]["out_of_scope"],nlu["recall"]["out_of_scope"])
    row("M3A  MAE giây xem ↓",duration["n"],duration["mae_seconds"])
    row("M3B  Trùng khung giờ ↑",timing["n"],timing["same_slot"])
    row("M4   NDCG@3 ↑",rank["n"],rank["ndcg3"])
    print(f"M3A đo thời gian xem video. Mốc trung vị từng video {duration['mae_seconds']['reference']:.2f} giây MAE.")
    print("M3B chỉ đo giờ học quan sát được. Dữ liệu thiếu thông tin gửi nhắc.")
    print(f"M4 tìm thấy {rank['found']}/{rank['n']} khóa đích trong top 20. NDCG@3 từ khóa {rank['ndcg3']['reference']:.4f}.")
    print("Chi tiết trong public/" + dest.name)


if __name__ == "__main__":
    main()
