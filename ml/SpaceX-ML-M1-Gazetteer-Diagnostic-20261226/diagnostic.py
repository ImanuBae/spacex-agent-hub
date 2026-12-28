import sys, pathlib, hashlib, json, collections
ROOT=pathlib.Path(__file__).resolve().parent
ORIG=ROOT.parent
BIO=ORIG/'SpaceX-ML-M1-BIO-Diagnostic-20261226'
DIRECT=ORIG/'SpaceX-ML-M1-Fit-Expansion-20261225-2334'
pins={BIO/'fit.jsonl':'dba00d56e24a76b6c9f3507ce2d4655ae0c392b268d7db5a2f5dc7ad5e2fd590',BIO/'reviewed.py':'ec767bf843cb66727954871b1272750b263a83471e4a785bd8709811c041a380',DIRECT/'slot_trainer_fixed.py':'41f95a4104078a2d74f21f3dc27a95dd7c5eb0e9c8383a4b4d7523c1cd6bdb6c'}
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
assert all(sha(p)==h for p,h in pins.items())
sys.path[:0]=[str(BIO),str(DIRECT)]
import reviewed as bio
import slot_trainer_fixed as direct
def word_key(s): return s.casefold()
def candidates(row, lengths):
    tokens=direct.tokenize(row['text'])
    for i in range(len(tokens)):
        for size in lengths:
            j=i+size-1
            if j<len(tokens):
                yield tuple(word_key(t[2]) for t in tokens[i:j+1]),tokens[i][0],tokens[j][1]
def build(rows):
    support=collections.defaultdict(lambda:collections.defaultdict(set))
    lengths=set()
    for r in rows:
        tok=direct.tokenize(r['text'])
        for g in r['spans']:
            match=[t for t in tok if g['start']<=t[0] and t[1]<=g['end']]
            assert match and match[0][0]==g['start'] and match[-1][1]==g['end']
            k=tuple(word_key(t[2]) for t in match)
            support[k][g['label']].add(r['family_id'])
            lengths.add(len(k))
    eligible={k:next(iter(v)) for k,v in support.items() if len(v)==1 and len(next(iter(v.values())))>=2}
    for r in rows:
        gold={(s['start'],s['end'],s['label']) for s in r['spans']}
        for k,s,e in candidates(r, lengths):
            if k in eligible and (s,e,eligible[k]) not in gold: del eligible[k]
    return eligible
def overlap(a,b):return a[0]<b[1] and b[0]<a[1]
def predict(text, base, lex):
    r={'text':text}
    more=[(s,e,lex[k]) for k,s,e in candidates(r,sorted({len(k) for k in lex})) if k in lex]
    extra=[a for a in more if not any(overlap(a,b) for b in base) and not any(a!=b and overlap(a,b) for b in more)]
    return sorted(set(base)|set(extra))
def toy(txt,fam,label=None):
    return {'text':txt,'family_id':fam,'spans':[] if label is None else [{'start':0,'end':3,'label':label}]}
def selftest():
    q=[toy('SQL','A','GOAL'),toy('SQL','B','GOAL')]
    assert build(q)=={('sql',):'GOAL'}
    assert not build(q[:1])
    assert not build(q+[toy('SQL','C')])
    assert not build(q+[toy('SQL','C','KNOWN_SKILL')])
    assert predict('SQL!',[],{('sql',):'GOAL'})==[(0,3,'GOAL')]
    assert predict('SQL!',[(0,4,'MODE')],{('sql',):'GOAL'})==[(0,4,'MODE')]
    assert predict('SQLA',[],{('sql',):'GOAL'})==[]
    assert predict('SQL key',[],{('sql',):'GOAL',('sql','key'):'MODE'})==[]
    print('selftest 8/8')
def main():
    assert not (ROOT/'report.json').exists()
    rows=bio.parse_and_validate_jsonl_bytes((BIO/'fit.jsonl').read_bytes(),157)
    f,binfo=bio.assign_group_disjoint_folds(rows,5)
    assert len(f)==29
    base={}; new={}; per=[]
    for fold in range(5):
        tr=[r for r in rows if f[r['family_id']]!=fold]
        va=[r for r in rows if f[r['family_id']]==fold]
        assert {r['family_id'] for r in tr}.isdisjoint(r['family_id'] for r in va)
        prep=bio.prepare_rows(tr)
        assert all(not p['unaligned_spans'] for p in prep)
        model=bio.train_averaged_structured_perceptron([(r['candidate_feats'],r['gold_bio']) for r in prep],epochs=6,seed=20261226)
        lex=build(tr)
        # blank labels during validation inference
        test=bio.prepare_rows([{**r,'spans':[],'is_no_slot':True} for r in va])
        for r,p in zip(va,test):
            baseline=bio.decode_bio_to_spans(p['tokens'],bio.viterbi_decode(p['candidate_feats'],*model))
            base[r['id']]=baseline; new[r['id']]=predict(r['text'],baseline,lex)
        per.append({'fold':fold,'dictionary_size':len(lex),'added':sum(len(new[r['id']])-len(base[r['id']]) for r in va)})
        print('fold', fold,per[-1],flush=True)
    a=bio.evaluate_exact_spans(rows,[base[r['id']] for r in rows]); b=bio.evaluate_exact_spans(rows,[new[r['id']] for r in rows])
    report={'scope':'FIT-only synthetic whole-family CV; prior holdouts not opened; no target evidence','pins':{p.name:h for p,h in pins.items()},'folds':binfo,'baseline_contextual_bio':a,'candidate_additive_gazetteer':b,'per_fold':per,'gate':bio.assess_diagnostic_improvement(a,b),'weights_exported':False,'selftests':8}
    with (ROOT/'report.json').open('x',encoding='utf-8') as out:json.dump(report,out,ensure_ascii=False,indent=2)
    print(json.dumps({k:v['micro'] for k,v in [('baseline',a),('candidate',b)]}))
    print(report['gate'])
if __name__=='__main__':
    selftest()
    if '--self-test' not in sys.argv:main()
