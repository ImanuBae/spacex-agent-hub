from common import *
from vietnamese import *
import pycrfsuite, gzip
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.svm import LinearSVC
from sklearn.metrics import f1_score
from scipy.sparse import hstack
second='--v2' in sys.argv
name='m1-v2' if second else 'm1'
assert not Path('runs',name+'.json').exists()
fit,dev=fit_data()
audit_name='m1-second.tsv' if second else 'm1-audit.tsv'
audit=read_set(audit_name)
if second:
    from extension import extend
    fit=extend(fit,dev)
    assert set(key(x[0]) for x in read_set('m1-audit.tsv')).isdisjoint(key(y[0]) for y in audit)
assert all(set(key(x[0]) for x in a).isdisjoint(key(y[0]) for y in b) for a,b in ((fit,dev),(fit,audit),(dev,audit)))
# Use official train only, no labeled intent or utterances imported from other domains.
terms=external()
dictionary=collections.defaultdict(set)
for group,values in terms.items():
    for val in values:dictionary[val].add(group)
for f,values in pools.items():
    if f not in fields:continue
    for val in values: dictionary[key(val)].add('SKILL' if f in 'gkmr' else fields[f])
gaz={k:sorted(v) for k,v in dictionary.items()}
def sequence(s,multi=second):
    tok=tokens(s)
    w=[plain(m[0]) for m in tok]
    seq=[{} for a in w]
    for i in range(len(w)):
        for j in range(min(i+12,len(w)),i,-1):
            found=gaz.get(' '.join(w[i:j]))
            if found:
                for g in found:
                    for h in range(i,j):
                        seq[h]['gaz:'+g]=True
                        seq[h][g+(':head' if h==i else ':tail')]=True
                        if h==j-1:seq[h]['end:'+g]=True
                        if i:seq[h][g+'-after:'+w[i-1]]=True
                break
    pre=['<']*3+w+['>']*3
    for k,a in enumerate(seq):
        i=k+3
        a.update({'bias':True,'w':pre[i],'prev':pre[i-1],'next':pre[i+1],'prev2':pre[i-2],'after2':pre[i+2],'prior2':' '.join(pre[i-2:i]),'prior3':' '.join(pre[i-3:i]),'post2':' '.join(pre[i+1:i+3]),'prew':' '.join(pre[i-1:i+1]),'postw':' '.join(pre[i:i+2]),'digit':pre[i].isdigit()})
    if multi:
        # Share cues between infrequent entity phrases and neighbouring tokens.
        types=[sorted(k[4:] for k in attrs if k.startswith('gaz:')) for attrs in seq]
        for i,a in enumerate(seq):
            if i:
                for g in types[i-1]:a['before:'+g]=True
            if i+1<len(seq):
                for g in types[i+1]:a['after:'+g]=True
            for g in types[i]:
                for j in range(1,min(i,5)+1):
                    a[g+'<-'+w[i-j]]=True
                a['anchor:'+g]=any('head' in k for k in a)
    return seq
def tags(s,spans):
    tok=tokens(s)
    tags=['O']*len(tok)
    for a,b,k in spans:
        idx=[j for j,t in enumerate(tok) if t.start()>=a and t.end()<=b]
        assert idx and tok[idx[0]].start()==a and tok[idx[-1]].end()==b
        for j in idx:
            assert tags[j]=='O'
            tags[j]=('B-' if j==idx[0] else 'I-')+k
    return tags
def decode(s,labels):
    spans=[]
    for m,t in zip(tokens(s),labels):
        if t=='O':continue
        if t.startswith('B-') or not spans or spans[-1][2]!=t[2:]:spans.append([m.start(),m.end(),t[2:]])
        else:spans[-1][1]=m.end()
    return set(map(tuple,spans))
def eval_slot(taggr,d,seq):
    hits=ng=npred=0
    for (s,_,gold),f in zip(d,seq):
        predicted=decode(s,taggr.tag(f))
        hits+=len(predicted.intersection(gold));ng+=len(gold);npred+=len(predicted)
    return dict(f1=2*hits/(ng+npred),tp=hits,gold=ng,predicted=npred)
def utterance(s):
    return re.sub(r'\b(ko|khum|k|hong|hok)\b','khong',key(s))
def output(scores,texts,classes):
    # Keep negated requests from automatically selecting handoff, never use gold flags.
    pred=[]
    for score,t in zip(scores,texts):
        order=np.argsort(-score)
        label=classes[order[0]]
        if label=='handoff' and re.search(r'\b(dung|khoi|chua|khong)\s+(can|muon|lien|gap|goi|noi|chuyen|ket|nho)',t):
            if not re.search(r'(bot|may).{0,30}(gap|cho|noi|chuyen)',t): label=classes[order[1]]
        pred.append(str(label))
    return pred
def intent_metrics(d,scores,classes):
    pred=output(scores,[utterance(x[0]) for x in d],classes)
    gold=[x[1] for x in d]
    return dict(macro_f1=f1_score(gold,pred,labels=list(frames),average='macro'),correct=sum(g==p for g,p in zip(gold,pred)),fp_handoff=sum(p=='handoff' and g!='handoff' for p,g in zip(pred,gold)))
vectors=[TfidfVectorizer(analyzer=k,ngram_range=ng,sublinear_tf=True,min_df=2) for k,ng in [('word',(1,2)),('char_wb',(3,5))]]
texts=[utterance(row[0]) for row in fit]
x=hstack([v.fit_transform(texts) for v in vectors],format='csr')
def transform(d):return hstack([v.transform([utterance(row[0]) for row in d]) for v in vectors],format='csr')
def train_intent():
    scores=[];models=[];xx=transform(dev)
    for c in [.05,.3,2.0]:
        m=LinearSVC(C=c,class_weight='balanced',dual=True,max_iter=2500,random_state=42)
        m.fit(x,[a[1] for a in fit])
        scores.append(intent_metrics(dev,m.decision_function(xx),m.classes_))
        models.append(m)
    return scores,models[max(range(len(scores)),key=lambda i:scores[i]['macro_f1'])]
scores,m=train_intent()
print('dev intent',scores,flush=True)
s_train=[sequence(x[0]) for x in fit]
s_dev=[sequence(x[0]) for x in dev]
train_y=[tags(s,spans) for s,_,spans in fit]
slots=[];paths=[]
for k,c in enumerate([.04,.35]):
    train=pycrfsuite.Trainer(verbose=False)
    for a,b in zip(s_train,train_y):train.append(a,b)
    train.set_params({'c1':c,'c2':.05,'max_iterations':90,'feature.possible_transitions':True})
    p='tmp/'+name+'-'+str(k)+'.crfsuite'
    train.train(p)
    t=pycrfsuite.Tagger();t.open(p)
    slots.append(eval_slot(t,dev,s_dev));paths.append(p)
    print('dev slots',slots[-1],flush=True)
chosen=max(range(len(slots)),key=lambda i:slots[i]['f1'])
artifact=Path('runs',name+'-slots.crfsuite');artifact.write_bytes(Path(paths[chosen]).read_bytes())
taggr=pycrfsuite.Tagger();taggr.open(str(artifact))
intent=Path('runs',name+'-intent.json.gz')
package=dict(classes=m.classes_.tolist(),weights=m.coef_.round(9).tolist(),bias=m.intercept_.tolist(),vocabulary=[v.get_feature_names_out().tolist() for v in vectors],idf=[v.idf_.tolist() for v in vectors],gazetteer=gaz)
intent.write_bytes(gzip.compress(json.dumps(package,ensure_ascii=False).encode('utf8'),mtime=0))
# Freeze model before a single diagnostic on new, hand-authored-by-AI sentences.
ts=[utterance(r[0]) for r in audit]
raw=m.decision_function(transform(audit))
res=intent_metrics(audit,raw,m.classes_)
neg=[i for i,t in enumerate(ts) if audit[i][1]!='handoff' and re.search(r'\b(khoan|chua|khong|dung)\b.{0,33}(nhan vien|goi|noi chuyen|tu van vien)',t)]
pred=output(raw,ts,m.classes_)
res['negative_cases']=len(neg);res['negative_handoff_fp']=sum(pred[i]=='handoff' for i in neg)
res['slot']=eval_slot(taggr,audit,[sequence(x[0]) for x in audit])
res['synthetic_threshold']=bool(res['macro_f1']>=.92 and res['slot']['f1']>=.88 and not res['negative_handoff_fp'] and neg)
times=[]
for item in dev:
    start=time.perf_counter_ns()
    output(m.decision_function(transform([item])),[utterance(item[0])],m.classes_)
    decode(item[0],taggr.tag(sequence(item[0])))
    times.append((time.perf_counter_ns()-start)/1.e6)
comparison={}
if second:
    saved=json.loads(gzip.decompress(Path('runs/m1-intent.json.gz').read_bytes()))
    old_tagger=pycrfsuite.Tagger();old_tagger.open('runs/m1-slots.crfsuite')
    old_vectors=[]
    for k,ng,vocab,idf in zip(['word','char_wb'],[(1,2),(3,5)],saved['vocabulary'],saved['idf']):
        v=TfidfVectorizer(analyzer=k,ngram_range=ng,sublinear_tf=True,vocabulary=vocab)
        v.idf_=np.array(idf)
        old_vectors.append(v.transform(ts))
    z=hstack(old_vectors)@np.array(saved['weights']).T+np.array(saved['bias'])
    comparison=intent_metrics(audit,z,saved['classes'])
    comparison['slot']=eval_slot(old_tagger,audit,[sequence(x[0],False) for x in audit])
finish(name,dict(prior_on_same_sample=comparison,extension_sha=sha('extension.py') if second else None,source='synthetic, 157 approved fit rows plus generated frames, 34 public titles, Vietnamese MASSIVE train aggregate lexicon, independent AI-authored challenge without human signoff',audit_sha=sha(audit_name),generator_sha=sha('vietnamese.py'),titles_sha=sha('data/catalog-20261226.json'),terms={k:len(v) for k,v in terms.items()},n=[len(fit),len(dev),len(audit)],dev=dict(intent=scores,slot=slots),test=res,artifacts={str(p):dict(bytes=p.stat().st_size,sha256=sha(p)) for p in [intent,artifact]},p95_local_ms=np.percentile(times[20:],95)))
