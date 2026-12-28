"""Discrimination-aware item selection. Train on shard 0 reference cohort only, audit on shard 1."""
from common import *
import itertools,zipfile,csv,io,pyarrow.parquet as pq,pyarrow.compute as pc
from collections import defaultdict
from scipy.special import expit,logit
import gzip
assert not Path('runs/m2-adaptive-v2.json').exists()
base=verify('ednet.parquet');new=verify('transfer.parquet')
assert sha(new)=='36c5a9d10e0321b7fdd71446204f72ce168088ae542985f03434f3f449109473'
bank=json.load(open('runs/ednet-reference.json'))['items']
items={k:v[0] for k,v in bank.items() if v[1]>=20}
with zipfile.ZipFile(verify('contents.zip')) as z:
    truth={q['question_id']:q['correct_answer'] for q in csv.DictReader(io.TextIOWrapper(z.open('contents/questions.csv'))) if q['question_id'] in items}
def records(source):
    for b in pq.ParquetFile(source).iter_batches(columns=['subject_id','timestamp','question_id','user_answer']):
        yield from zip(*(b.column(i).to_pylist() for i in range(4)))
cutoff=int(datetime(2019,4,1,tzinfo=timezone.utc).timestamp()*1000)
def eligible(rows,after,limit):
    seen=set()
    for _,t,q,a in sorted(rows,key=lambda r:r[1]):
        if (t>=cutoff)!=after or q not in truth or q in seen or a not in ('a','b','c','d'):continue
        seen.add(q)
        yield q,items[q],float(a==truth[q])
        if len(seen)==limit:return
# Fit a shrunk discrimination slope from answered-item residuals. Leave the current item out of ability.
stats=defaultdict(lambda:[0.,0.,0])
users=0
for i,(uid,rows) in enumerate(itertools.groupby(records(base),lambda a:a[0])):
    if i>=32000:break
    if part(uid)>=22:continue
    answers=list(eligible(rows,False,500))
    if len(answers)<20:continue
    users+=1
    total=sum(y-p for q,p,y in answers)
    for q,p,y in answers:
        x=(total-(y-p))/((len(answers)+6)*.16)
        stat=stats[q]
        stat[0]+=x*(y-p);stat[1]+=x*x*p*(1-p);stat[2]+=1
def slope(q):
    a,b,n=stats[q]
    return round(float(np.clip((a+4.2)/(b+7),.12,1.9)),3)
weights={q:[round(p,4),slope(q)] for q,p in items.items()}
path=Path('runs/m2-item-discrimination.json.gz')
path.write_bytes(gzip.compress(json.dumps(weights,separators=(',',':')).encode(),mtime=0))
print('frozen',users,len(weights),path.stat().st_size,flush=True)
old=set(pc.unique(pq.read_table(base,columns=['subject_id']).column(0)).to_pylist())
used=set()
samples=[]
for uid,rows in itertools.groupby(records(new),lambda r:r[0]):
    if uid in old:continue
    assert uid not in used
    used.add(uid)
    answers=list(eligible(rows,True,50))
    if len(answers)==50:samples.append([[*weights[q],y] for q,p,y in answers])
n=len(samples)
print('audit learners',n,flush=True)
assert n>100
data=np.array(samples)
prior=logit(data[:,:20,0]);a=data[:,:20,1];y=data[:,:20,2]
def level(p):return np.digitize(p,[.5,.75])
target=level(data[:,20:,2].mean(axis=1))
def replay(adaptive,seed):
    rng=np.random.default_rng(seed)
    free=np.ones_like(prior,dtype=bool)
    theta=np.zeros(n)
    slopes=[];bs=[];hits=[];loss=[]
    for j in range(7):
        p=expit(prior+a*theta[:,None])
        score=p*(1-p)*a*a if adaptive else rng.random(prior.shape)
        k=np.argmax(np.where(free,score,-np.inf),axis=1)
        pick=np.arange(n),k
        free[pick]=False
        slopes.append(a[pick]);bs.append(prior[pick]);hits.append(y[pick])
        discr,diff,obs=map(np.array,[slopes,bs,hits])
        for _ in range(5):
            est=expit(diff+discr*theta)
            theta+=((discr*(obs-est)).sum(axis=0)-theta)/(1+(discr**2*est*(1-est)).sum(axis=0))
        if j>=4:
            pred=expit(prior+a*theta[:,None]).mean(axis=1)
            loss.append((level(pred)!=target).astype(float))
    return np.stack(loss)
adaptive=replay(True,0)
random=np.mean([replay(False,seed) for seed in range(40)],axis=0)
report={}
for j in range(3):
    diff=adaptive[j]-random[j];half=1.96*diff.std()/np.sqrt(n)
    report[str(j+5)]=dict(adaptive_error=adaptive[j].mean(),random_error=random[j].mean(),diff=diff.mean(),ci95=[diff.mean()-half,diff.mean()+half])
finish('m2-adaptive-v2',dict(source='EdNet KT1 shard 1 after April 1, 2019 excluding all shard 0 learners. Same 20 eligible candidate and 30 later questions as prior protocol per new user, 40 random seeds. Uses the same calibrated scorer for both policies. Research proxy only.',artifact=dict(path=str(path),sha256=sha(path),bytes=path.stat().st_size),fit_learners=users,learners=n,bank_items=len(items),test=report))
