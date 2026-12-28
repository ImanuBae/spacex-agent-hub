"""Offline replay. Use answered questions as a common pool, not a live adaptive test."""
import itertools,collections,csv,io,zipfile,pyarrow.parquet as pq
from scipy.special import expit,logit
from common import *
assert not Path('runs/m2-adaptive.json').exists()
bank=json.load(open('runs/ednet-reference.json'))['items']
items={k:v[0] for k,v in bank.items() if v[1]>=20}
with zipfile.ZipFile(verify('contents.zip')) as z:
    truth={q['question_id']:q['correct_answer'] for q in csv.DictReader(io.TextIOWrapper(z.open('contents/questions.csv'))) if q['question_id'] in items}
def records():
    for b in pq.ParquetFile(verify('ednet.parquet')).iter_batches(columns=['subject_id','timestamp','question_id','user_answer']):
        yield from zip(*(b.column(i).to_pylist() for i in range(4)))
users=set()
cutoff=int(datetime(2019,4,1,tzinfo=timezone.utc).timestamp()*1000)
samples=[]
for i,(uid,rows) in enumerate(itertools.groupby(records(),lambda x:x[0])):
    assert uid not in users
    users.add(uid)
    if i<32000:continue
    seen=set()
    pairs=[]
    for _,t,q,a in sorted(rows,key=lambda r:r[1]):
        if t<cutoff or q not in truth or q in seen or a not in ('a','b','c','d'):continue
        pairs.append((items[q],float(a==truth[q])))
        seen.add(q)
        if len(pairs)==50:break
    if len(pairs)==50:samples.append(pairs)
data=np.array(samples)
n=len(data)
assert n>=100
print('evaluation learners',n,flush=True)
# 1PL prior. Match item response probability to 0.5; no outcome is revealed before selection.
prior=logit(data[:,:20,0]);correct=data[:,:20,1]
def level(p):return np.digitize(p,[.5,.75])
target=level(data[:,20:,1].mean(axis=1))
def replay(seed=None):
    rng=np.random.default_rng(seed)
    free=np.ones_like(prior,dtype=bool)
    theta=np.zeros(n)
    sums=np.zeros(n)
    all_selected=[]
    errors=[]
    for j in range(7):
        utility=-np.abs(prior+theta[:,None]) if seed is None else rng.random(prior.shape)
        k=np.argmax(np.where(free,utility,-np.inf),axis=1)
        free[np.arange(n),k]=False
        all_selected.append(prior[np.arange(n),k])
        sums+=correct[np.arange(n),k]
        for _ in range(5):
            p=expit(np.stack(all_selected,axis=1)+theta[:,None])
            theta+=(sums-p.sum(axis=1)-theta)/((p*(1-p)).sum(axis=1)+1)
        if j>=4:
            est=expit(prior+theta[:,None]).mean(axis=1)
            errors.append((level(est)!=target).astype(float))
    return np.stack(errors)
adaptive=replay()
random=np.stack([replay(seed) for seed in range(40)]).mean(axis=0)
stats={}
for j in range(3):
    d=adaptive[j]-random[j]
    err=1.96*d.std()/np.sqrt(n)
    stats[str(j+5)]=dict(adaptive_error=adaptive[j].mean(),random_error=random[j].mean(),diff=d.mean(),ci95=[d.mean()-err,d.mean()+err])
finish('m2-adaptive',dict(source='Separate EdNet sequences from index 32000, first 20 unique eligible items after April 2019 in pool, later 30 as proficiency proxy <50%, 50 to <75%, >=75%. Same scoring for both arms. 40 random seeds. Retrospective only.',learners=n,bank_items=len(items),test=stats))
