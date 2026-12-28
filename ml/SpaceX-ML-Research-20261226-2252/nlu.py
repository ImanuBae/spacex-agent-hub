from common import *
from vietnamese import *
import pycrfsuite, gzip
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.svm import LinearSVC
from sklearn.metrics import f1_score
from scipy.sparse import hstack
second='--v2' in sys.argv
name='m1-v2' if second else 'm1'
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

def replay(version,data):
    s=json.loads(gzip.decompress(Path('runs',version+'-intent.json.gz').read_bytes()))
    t=pycrfsuite.Tagger();t.open('runs/'+version+'-slots.crfsuite')
    texts=[utterance(row[0]) for row in data]
    views=[]
    for kind,ng,words,idf in zip(['word','char_wb'],[(1,2),(3,5)],s['vocabulary'],s['idf']):
        v=TfidfVectorizer(analyzer=kind,ngram_range=ng,sublinear_tf=True,vocabulary=words)
        v.idf_=np.asarray(idf)
        views.append(v.transform(texts))
    z=hstack(views)@np.array(s['weights']).T+np.array(s['bias'])
    return intent_metrics(data,z,s['classes']),output(z,texts,s['classes']),eval_slot(t,data,[sequence(row[0],version=='m1-v2') for row in data])
