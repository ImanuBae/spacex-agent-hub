"""OULAD activity forecasting only, not the causal effect of changing a reminder."""
from common import *
from collections import defaultdict
import zipfile, csv, io
import pyarrow.csv as acsv
assert not Path('runs/m3b-activity.json').exists()
with zipfile.ZipFile(verify('oulad.zip')) as z:
    def read(name):return csv.DictReader(io.TextIOWrapper(z.open(name+'.csv')))
    lengths={(r['code_module'],r['code_presentation']):int(r['module_presentation_length']) for r in read('courses')}
    ids=list(lengths)
    enroll={}
    for r in read('studentRegistration'):
        course=(r['code_module'],r['code_presentation'])
        if r['date_registration'] not in ('','?'):
            stop=r['date_unregistration']
            enroll[course+(int(r['id_student']),)]=(int(r['date_registration']),lengths[course] if stop in ('','?') else int(stop))
    activity=defaultdict(lambda:np.zeros(300,np.int32))
    with z.open('studentVle.csv') as f:
        for b in acsv.open_csv(f,convert_options=acsv.ConvertOptions(include_columns=['code_module','code_presentation','id_student','date','sum_click'])):
            for m,p,u,d,c in zip(*(a.to_pylist() for a in b.columns)):
                if 0<=d<300 and c>0:activity[m,p,u][d]+=c
print('active registrations',len(activity),flush=True)
rows=[[],[],[]]
uids=[set() for _ in range(3)]
cols=['elapsed_weeks','days_left','days7','days14','prior_days','prior_ratio','clicks7','clicks14','latest_gap','prior_clicks_per_day','week_change']
for k,a in activity.items():
    if k not in enroll:continue
    start,stop=enroll[k]
    length=lengths[k[:2]]
    uid=k[-1]
    h=part(uid)
    f=0 if h<65 else 1 if h<82 else 2
    active=(a>0).astype(int)
    days=np.r_[0,active.cumsum()]
    clicks=np.r_[0,a.cumsum()]
    last=np.maximum.accumulate(np.where(active,np.arange(len(a)),-1))
    for t in range(14,length-6,7):
        if t>=stop or t<start+14 or days[t]<5:continue
        d7=days[t]-days[t-7];d14=days[t]-days[t-14]
        x=[t//7,length-t,d7,d14,days[t],days[t]/t,clicks[t]-clicks[t-7],clicks[t]-clicks[t-14],t-last[t-1],clicks[t]/days[t],2*d7-d14]
        rows[f].append(x+[days[t+7]-days[t]])
        uids[f].add(uid)
assert len(set.union(*uids))==sum(map(len,uids))
a,b,c=[np.array(r,dtype='float32') for r in rows]
print('split',list(map(len,rows)),flush=True)
models=[]
for l,t in [(7,60),(15,90),(23,120)]:
    m=LGBMRegressor(**config(l,t))
    m.fit(a[:,:-1],a[:,-1])
    models.append((np.abs(m.booster_.predict(b[:,:-1],num_threads=2)-b[:,-1]).mean(),m))
m=min(models,key=lambda x:x[0])[1]
art=save(m,'m3b-activity',cols)
x,y=c[:,:-1],c[:,-1]
mae=np.abs(m.booster_.predict(x,num_threads=2)-y).mean()
baseline=np.abs(x[:,2]-y).mean()
finish('m3b-activity',dict(source='OULAD, seven-day forecasting of observed days with VLE clicks. No reminder treatments, unique completed lessons, propensities or hides.',learners=list(map(len,uids)),counts=list(map(len,rows)),dev=[s for s,_ in models],test=dict(mae_days=mae,repeat_last_week_mae_days=baseline,decrease_pct=100*(1-mae/baseline),reminder_effect_identifiable=False),artifact=art,local_latency=latency(m.booster_,x)))
