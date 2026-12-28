# No fit or threshold selection. ProgFeed dev is an external diagnostic only.
from train import *
import csv, itertools, subprocess
source=root.parent/'SpaceX-ML-M2-ProgFeed-Data-20261226'
w=read('models/m2/weights.json')
rows=list(csv.DictReader((source/'dev.csv').open()))
records=[]
for uid,events in itertools.groupby(rows,lambda x:x['learner_id']):
    prev=[]
    for i,g in itertools.groupby(events,lambda x:int(x['event_index'])):
        group=list(g)
        for row in group:
            if len(prev)<2:continue
            same=lambda r:r['item_id']==row['item_id']
            counts=[sum(same(r)==s and int(r['correct'])==c for r in prev) for s in [True,False] for c in [1,0]]
            if counts[0]+counts[1]==0: continue
            records.append((int(row['correct']),expit(w['bias']+np.dot(w['coefficients'],np.log1p(counts))),(counts[0]+1)/(counts[0]+counts[1]+2)))
        prev=(prev+group)[-64:]
y,score,base=np.array(records).T
results={'external_dev':dict(n=len(y),task='prior same ProgFeed item, answered in an earlier event',new=perf(score,y),smoothed=perf(base,y))}
os.chdir(previous)
from nlu import replay
v2=replay('m1-v2',vi.read_set(root/'fresh.tsv'))
results['fresh_v2']=dict(intent=v2[0],slots=v2[2])
os.chdir(root)
print(results)
write('diagnostic.json',results)
