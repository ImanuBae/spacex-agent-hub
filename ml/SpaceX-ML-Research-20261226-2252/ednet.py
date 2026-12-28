"""EdNet KT1. Ignore multi-question bundles, tied timestamps and non-answers."""
import csv,io,zipfile,collections as co,itertools,pyarrow.parquet as pq
from common import *
assert not any(Path('runs',n+'.json').exists() for n in ('m2','m3a'))
src=verify('ednet.parquet')
assert sha(src)=='7908e8d37925de5321877a7a62bfe082aa7cda38b415923e2b28e350fe61fdd9'
with zipfile.ZipFile(verify('contents.zip')) as z:
    items=list(csv.DictReader(io.TextIOWrapper(z.open('contents/questions.csv'))))
n=co.Counter(x['bundle_id'] for x in items)
q={x['question_id']:(x['correct_answer'],int(x['part']),x['tags'].split(';')[0]) for x in items if n[x['bundle_id']]==1 and x['tags'] not in ('','-1','-1;') and x['tags'].split(';')[0]!='-1'}
A,B=[int(datetime.fromisoformat(d+'T00:00:00+00:00').timestamp()*1000) for d in ['2019-04-01','2019-08-01']]
def records():
    cols=['subject_id','timestamp','solving_id','question_id','user_answer','elapsed_time']
    p=pq.ParquetFile(src)
    for b in p.iter_batches(columns=cols,batch_size=65536):
        yield from zip(*(b.column(k).to_pylist() for k in cols))
def learners():
    seen=set()
    for i,(uid,g) in enumerate(itertools.groupby(records(),lambda row:row[0])):
        if i>=32000:return
        assert uid not in seen
        seen.add(uid)
        rows=list(g)
        times=co.Counter(r[1] for r in rows)
        eligible=[]
        for _,t,s,k,a,ms in rows:
            if k not in q or times[t]!=1 or a not in ('a','b','c','d'):continue
            correct,section,tag=q[k]
            eligible.append((t,k,section,tag,int(a==correct),ms/1000))
        yield i,part(uid),sorted(eligible)
bank=co.defaultdict(list)
sk=co.defaultdict(list)
tt=co.defaultdict(list)
groups=[set() for _ in range(4)]
for i,h,events in learners():
    if h>=22:continue
    for t,k,s,g,y,d in events:
        if t>=A:break
        bank[k].append(y)
        sk[g].append(y)
        if 1<=d<=300:tt[k].append(d)
        groups[0].add(i)
P=np.mean(list(itertools.chain.from_iterable(bank.values())))
dur=list(itertools.chain.from_iterable(tt.values()))
avg,med=np.mean(dur),np.median(dur)
skill={g:(sum(a)+20*P)/(len(a)+20) for g,a in sk.items()}
stats={k:((sum(a)+12*P)/(len(a)+12),len(a),np.mean(tt[k]) if len(tt[k])>=5 else avg,np.median(tt[k]) if len(tt[k])>=5 else med) for k,a in bank.items()}
print('reference',len(groups[0]),len(stats),P,avg,med,flush=True)
columns=['section','reference_skill','reference_item','reference_n','reference_mean_s','reference_median_s','n_prior','ability','recent10','recent3','section_ability','skill_ability','skill_n','same_item_n','last_item_correct','previous_seconds','recent_speed','mean_seconds','two_wrong_rule','past_residual','last_delta_hours']
# Same chronological history for both tasks. Current duration and correctness are never features.
rows=[[],[],[]]
for i,h,events in learners():
    if h<22:continue
    fold=0 if h<66 else 1 if h<82 else 2
    recent=co.deque(maxlen=10)
    speed=co.deque(maxlen=8)
    skills=co.defaultdict(list)
    parts=co.defaultdict(list)
    attempts=co.defaultdict(list)
    yes=count=ds=dn=res=prev=0
    for t,k,s,g,y,d in events:
        sp=skill.get(g,P)
        ip,ic,dt,dm=stats.get(k,(sp,0,avg,med))
        hist=skills[g]; sub=parts[s]; seen=attempts[k]
        if count and fold==int(t>=A)+int(t>=B):
            two=int(len(hist)>=2 and not sum(hist[-2:]))
            x=[s,sp,ip,ic,dt,dm,count,(yes+6*P)/(count+6),sum(recent)/len(recent),np.mean(list(recent)[-3:]),(sum(sub)+4*P)/(len(sub)+4),(sum(hist)+4*sp)/(len(hist)+4),len(hist),len(seen),seen[-1] if seen else -1,speed[-1][0] if speed else med,sum(z[1] for z in speed)/len(speed) if speed else 1,ds/dn if dn else avg,two,res/count,(t-prev)/3600000]
            rows[fold].append(x+[y,d,i])
            groups[fold+1].add(i)
        if 1<=d<=300:
            ds+=d;dn+=1;speed.append((d,d/dm))
        yes+=y;count+=1;res+=y-ip;prev=t
        recent.append(y);sub.append(y);hist.append(y);seen.append(y)
assert all(g and g.isdisjoint(b) for g,b in itertools.combinations(groups,2))
sets=[np.asarray(r,dtype='float32') for r in rows]
del rows
print('examples',[r.shape for r in sets],flush=True)
for task in ('m2','m3a'):
    is_kt=task=='m2'
    data=[a if is_kt else a[(a[:,-2]>=1)&(a[:,-2]<=300)] for a in sets]
    xs=[np.ascontiguousarray(a[:,:-3]) for a in data]
    ys=[a[:,-3 if is_kt else -2] for a in data]
    assert all(np.isfinite(x).all() for x in xs)
    result=dict(source='EdNet KT1, first 32000 contiguous learner sequences in shard 0. First content tag only. External research.',reference_users=len(groups[0]),n=[len(x) for x in xs],learners=[len(np.unique(a[:,-1])) for a in data],skill_groups=len(skill),time_ordered=True,user_disjoint=True)
    candidates=[]
    for leaves,steps in [(7,60),(15,105),(23,135)]:
        model=(LGBMClassifier(**config(leaves,steps)) if is_kt else LGBMRegressor(objective='regression_l1',**config(leaves,steps)))
        model.fit(xs[0],ys[0])
        pred=model.booster_.predict(xs[1],num_threads=2)
        metric=clf(ys[1],pred) if is_kt else dict(mae_seconds=np.abs(ys[1]-pred).mean())
        candidates.append((metric,model))
    result['dev']=[s for s,m in candidates]
    metric,model=min(candidates,key=lambda m:m[0]['brier' if is_kt else 'mae_seconds'])
    result['chosen_dev']=metric
    result['artifact']=save(model,task,columns)
    x,y=xs[2],ys[2]
    result['local_latency']=latency(model.booster_,x)
    pred=model.booster_.predict(x,num_threads=2)
    if is_kt:
        rates={k:ys[0][xs[0][:,18]==k].mean() for k in (0,1)}
        base={'skill':x[:,1],'two_wrong_calibrated':np.where(x[:,18],rates[1],rates[0]),'item':x[:,2]}
        metrics=clf(y,pred)
        baselines={k:clf(y,p) for k,p in base.items()}
        result['test']=dict(model=metrics,baselines=baselines,source_threshold=bool(metrics['auc']>=.72 and all(metrics['brier']<v['brier'] for v in baselines.values())))
    else:
        mae=np.abs(y-pred).mean()
        baselines={k:np.abs(y-b).mean() for k,b in dict(global_mean=ys[0].mean(),global_median=np.median(ys[0]),item_mean=x[:,4],item_median=x[:,5]).items()}
        result['test']=dict(mae_seconds=mae,baselines_seconds=baselines,reduction_pct={k:100*(1-mae/b) for k,b in baselines.items()},source_mean_threshold=bool(mae<=.8*baselines['global_mean']))
    finish(task,result)
# The lookup is a reference-bank aggregate only. No sequence or person IDs are exported.
dump('runs/ednet-reference.json',dict(skill=skill,items=stats,accuracy=P,mean=avg,median=med))
