"""Build compact, shadow-only weights for the Node scorers. No learner records in fit."""
import os, sys, json, hashlib, random, re, shutil
from pathlib import Path
from datetime import datetime, timezone
import numpy as np
from scipy.special import expit
from sklearn.metrics import f1_score, roc_auc_score, brier_score_loss
from sklearn.linear_model import LogisticRegression
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.svm import LinearSVC
import lightgbm as lgb
import pycrfsuite

root = Path.cwd()
previous = root.parent / 'SpaceX-ML-Research-20261226-2252'
sys.path.insert(0, str(previous))
os.chdir(previous)
import vietnamese as vi
from extension import extend
os.chdir(root)
def read(p):
    return json.loads(Path(p).read_text('utf8'))
def write(p, v):
    Path(p).write_text(json.dumps(v,ensure_ascii=False,allow_nan=False,separators=(',',':'),default=lambda x:x.item()),encoding='utf8')
def digest(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def package(key, weights, metrics, thresholds, schema=None):
    dest = root / 'models' / key
    dest.mkdir(exist_ok=True,parents=True)
    m = read(f'old/{key}/manifest.json')
    assert digest(f'old/{key}/weights.json') == m['sha256']
    if type(weights) == Path: shutil.copyfile(weights,dest/'weights.json')
    else: write(dest/'weights.json',weights)
    m.update(version=key+'-shadow-20261226-v1', trainedAt=datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        sha256=digest(dest/'weights.json'), metrics=metrics, thresholds=thresholds, featureSchemaVersion=schema or m['featureSchemaVersion'])
    write(dest/'manifest.json',m)
    print(key, metrics, (dest/'weights.json').stat().st_size,flush=True)
def tokens(text):
    return list(re.finditer(r'[^\W_]+',text))
def features(text):
    words=vi.key(text).split()
    yield from ('w:'+w for w in words)
    yield from ('w2:'+p+'/'+w for p,w in zip(words,words[1:]))
    s='^'+' '.join(words)+'$'
    for n in (3,4,5):
        for i in range(len(s)-n+1):
            if ' ' not in s[i:i+n]: yield 'c:'+s[i:i+n]
def slot_features(text):
    ts=tokens(text)
    ws=[vi.plain(t[0]) for t in ts]
    seq=[]
    for i,w in enumerate(ws):
        p=ws[i-1] if i else '^'
        n=ws[i+1] if i+1<len(ws) else '$'
        pp=ws[i-2] if i>1 else '^'
        v=['t:'+w,'p:'+p,'n:'+n,'pt:'+p+'/'+w,'tn:'+w+'/'+n,'pre:'+w[:3],'suf:'+w[-3:],'pp:'+pp,'num:'+str(w.isdigit())]
        v+=['ctx'+str(j)+':'+(ws[i+j] if 0<=i+j<len(ws) else '#edge') for j in (-3,-2,2,3)]
        v+=['pair:'+pp+'/'+p,'bias:1']
        if i and text[ts[i-1].end():ts[i].start()].strip():v+=['break:left']
        if i+1<len(ws) and text[ts[i].end():ts[i+1].start()].strip():v+=['break:right']
        seq.append(v)
    return seq
def sample(row):
    text,label,spans=row
    ts=tokens(text)
    slots=[]
    for a,b,k in spans:
        ids=[i for i,t in enumerate(ts) if t.start()>=a and t.end()<=b]
        assert ids
        slots.append(dict(type=k,startToken=ids[0],endToken=ids[-1]+1))
    return dict(text=text,intent=label,slots=slots)
def m1():
    os.chdir(previous)
    fit,dev=vi.fit_data()
    fit=extend(fit,dev)
    os.chdir(root)
    # Compose occupational and multiword targets. Vary the context on each side.
    rng=random.Random(42436)
    patterns={
        'search':'muốn học {g} có gói nào|mình cần {g} thì đăng ký lớp gì|{c} muốn {g} có lớp hợp không|lớp nào dạy {g} cho người {v}|muốn học {g} ở {b}|chỗ mình dạy {g} chứ|cho danh sách khóa về {g} bằng {l}|có chương trình cho {c} học {g} không|khóa cho {v} học {g}|học {g} theo hình thức {o} có lớp nào|mình định học {g}, có lớp {o} chứ',
        'roadmap':'cần học gì để {g}|vẽ lộ trình {g} từ đầu cho em|mình muốn {g} thì đi từ đâu|muốn {g}, nên theo thứ tự gì|để {g} thì phải học gì|chỉ từng chặng học {g} nhé|từ {v} đến {g} học theo thứ tự nào|mình là {c} muốn {g}, cho kế hoạch học|biết {k} rồi học gì để {g}|lên kế hoạch trong vài tháng để {g}|muốn {g} mà chưa rành {m} nên bắt đầu ở đâu|đã học {k} muốn {g}, nên học tiếp gì',
        'career':'em là {c} có thể theo nghề nào|nghề {g} tương lai thế nào|{c} muốn đổi ngành thì làm việc gì|đang làm {c}, chuyển qua công nghệ có khó ko|học xong {t} có dễ kiếm việc ko|theo hướng {g} có kiếm được việc không',
        'adjust':'bỏ qua {r} khỏi kế hoạch|không học {r} nữa đổi lộ trình đi|xếp lại lịch học cho {a}|cắt bớt nội dung chặng này|sửa kế hoạch học vì chỉ rảnh {a}|đổi nhịp học cho nhanh hơn|chuyển lộ trình sang {o}',
        'schedule':'chỉ học được {a}, có lịch chưa|có ca {a} cho người đi làm chứ|đợt nào lớp {t} khai giảng|bao giờ có ca {a}|lúc nào học được lớp {t}',
        'out_of_scope':'kết quả bóng đá|dự báo thời tiết hôm nay|xem vận may|giá vàng sáng nay|tối nay ăn gì|đặt đồ ăn hộ|dò vé số|mua quần áo ở đâu|đường về nhà|đặt phòng khách sạn',
        'detail':'nội dung lớp {t} có gì|có tốn thêm khoản nào không|hết tổng cộng mấy tiền|bài tập lớp {t} thế nào|cho xem học phí với ạ|học xong có giấy chứng nhận gì',
        'compare':'gói này hay gói kia tốt hơn|so với khóa còn lại thì sao|giá hai bên chênh lệch bao nhiêu|khác biệt lớn nhất giữa {t} và {u}|ưu điểm từng khóa là gì',
        'clarify':'bạn nói khó hiểu quá|cho ví dụ về phần vừa nói|giải thích lại câu đó đi|bạn nói gì cơ|nói rõ ra được không',
        'social':'dạ em rõ rồi|cám ơn đã giúp đỡ|chào buổi sáng|ok để em nghĩ|hẹn gặp lại sau',
        'handoff':'nhờ người bên trung tâm trực tiếp gọi cho em|cho mình trao đổi với nhân viên|chuyển qua chuyên viên hỗ trợ|cần nói chuyện với người thật|cho em xin gặp bên tư vấn'}
    goals=[a+' '+b for a in ('xây dựng','phát triển','tự làm','quản lý','thiết kế','lập','phân tích','tạo','kiểm tra') for b in ('báo cáo doanh số','ứng dụng di động','phần mềm bán hàng','web bán hàng','trang tin tức','kho hàng','trò chơi','hệ thống bằng Python','bảng theo dõi chi tiêu bằng Excel','dữ liệu thực tế')]
    jobs=[a+' '+b for a in ('kỹ thuật viên','nhân viên','giáo viên','kỹ sư','chuyên viên','sinh viên ngành') for b in ('tài chính','kế toán','điện','quản trị','kinh doanh','thiết kế','phần mềm','ngân hàng','marketing','bán hàng')]
    pools={**vi.pools,'g':goals+jobs+vi.pools['g'],'c':jobs+vi.pools['c'],'a':vi.pools['a']+[a+' thứ '+b for a in ['sáng','chiều','tối'] for b in ['ba','tư','năm','sáu']]}
    patterns['roadmap']+='|để {g} cần chuẩn bị gì trước|tôi muốn {g} nên học từ phần nào|tư vấn mình học {g} theo từng giai đoạn|hướng dẫn học {g} cho người {v}|lập kế hoạch để {g} trong ba tháng|em muốn {g} thì nên theo lộ trình nào|mục tiêu của mình là {g}, nên bắt đầu học gì|vạch cho mình đường đi để {g}|bắt đầu từ số không thì nên học {g} theo lộ trình nào|học {g} từng phần thế nào|soạn lộ trình {g}, bỏ {r}|lên kế hoạch học {g} nhưng bỏ {r}|học từ {v} lên {g} nên theo thứ tự nào'
    patterns['search']+='|em muốn {g}, cho mình xin tên lớp|giới thiệu chương trình dạy {g} cho em|tôi cần học {g} sau giờ hành chính có khóa không|muốn học {g} mình chỉ rảnh {a} có chỗ chứ|học {g} xong có gói nào nữa không|tìm giúp lớp cho người muốn {g}|tôi muốn học {g}, hiện làm {c}|có khóa nào giúp {g} không|mình muốn học {g} có lớp nào không|bạn gợi ý vài khóa cho {c} học {g} nhé'
    patterns['adjust']+='|đổi mục tiêu sang {g}|chuyển sang {g} trong lộ trình|sửa lại thành học {g}|sắp lại lộ trình do em đã biết {k}|không muốn học {r} thì đổi lộ trình ra sao'
    patterns['social']+='|alo có người ở đó không|bot còn đó chứ|có bạn nào online ko|alo nghe không|chào ad nhé|xin chào bạn'
    patterns['out_of_scope']+='|viết thiệp mời|viết thơ tặng bạn bè|làm thiệp chúc mừng|dịch thư tình|kể chuyện vui|tạo bài hát|mua vé tàu cho mình|giá đô la|tính tiền điện|xổ số hôm nay|viết bài đăng facebook|giúp đặt bánh sinh nhật'
    patterns['career']+='|sau khi ra trường làm nghề nào|chuyển ngành IT từ {c} có phù hợp không|học xong ra ứng tuyển việc nào|học xong muốn đi làm ở đâu thì hợp|mình có thể làm nghề gì khi đã biết {k}'
    pools['g']+=['làm game trên máy tính','dựng phim ngắn','tự viết app','thi chứng chỉ quốc tế','thi lấy bằng','đồ họa','nghề quản trị mạng','quản trị máy chủ','tin học văn phòng','làm báo cáo','tự xây website','kinh doanh trực tuyến','làm nội dung số','tự thiết kế ứng dụng']
    # Add less formal phrases. Some slot values are multiword targets unseen in the basic catalog.
    patterns['roadmap']+='|thứ tự học để {g} như thế nào|mục tiêu là {g} học thế nào đây|giúp sắp kế hoạch học {g} trong nửa năm|lộ trình cho người muốn {g} từ {v}|từ đâu để có thể {g}|em muốn {g} có thể tự học theo các bước nào|nếu muốn {g} thì phải làm gì trước|từ {v} lên {g} có các bước nào|cần lộ trình {g} và không học {r}|muốn {g}, em nên học môn gì để bắt đầu|hướng dẫn kế hoạch để {g} trong 2 tháng|mình muốn theo {g} thì phải chuẩn bị những môn nào'
    patterns['search']+='|chỉ cho mình gói nào dạy {g} với|tìm khóa học {g} cho người {v}|{c} có thể học {g} ở đây được không|muốn học {g} cho công việc thì chọn lớp nào|cho mình xem lớp {o} nhé|xem các lớp về {g}|ở đây có dạy {g} chứ|{p} làm {c} đang cần khóa dạy {g}|học {g} cho {v} có khóa gì|{c} định học {g} có nơi nào dạy không'
    patterns['adjust']+='|giảm bớt bài trong tuần đi|tăng thời gian cho mỗi bài học|bớt số buổi lại được không|giảm một buổi trong lịch tuần tới|cần đổi lịch vì giờ chỉ rảnh {a}|đổi mục tiêu cũ thành {g}|thay {r} bằng {g} trong lịch|không học {r} nữa sắp lại chương trình đi|bỏ hẳn môn {r} ra khỏi chương trình|thay đổi nhịp này cho nhẹ nhàng hơn'
    patterns['detail']+='|một gói có bao gồm tài liệu không|học trực tiếp bao nhiêu tiền|cho xem số bài học trong khóa|lớp học có phần thực hành không|đầu vào của lớp yêu cầu những gì'
    patterns['career']+='|thu nhập của nghề này thế nào|lương khi ra trường khoảng bao nhiêu|ra trường tìm việc ở đâu|chuyển nghề qua IT có được không|làm {c} có phù hợp ngành công nghệ không|muốn định hướng công việc trong tương lai|làm nghề {g} thì cần bằng cấp không|học ngành này xong xin làm gì được|mình là {c} muốn chuyển nghề, hãy tư vấn hướng khác'
    patterns['compare']+='|giữa 2 cái này nên lấy cái nào|so thử 2 chương trình học|giá cả của 2 lớp chênh nhau thế nào|nêu điểm khác nhau của hai lộ trình|đánh giá sự khác nhau trong nội dung hai lớp|ưu nhược của hai bên|so giúp hai gói học online'
    patterns['handoff']+='|nối máy cho tôi với chuyên viên|nhờ nối sang bên tư vấn|nối máy cho {p} gặp người thật|chuyển cho giáo viên hỗ trợ được chứ|báo nhân viên gọi lại giúp nhé|gặp một bạn tuyển sinh được chứ|người trực bên bạn đâu rồi'
    patterns['social']+='|để {p} xem xét đã|ok mình suy nghĩ sau|vâng để cân nhắc|dạ để tham khảo|phải nghĩ kĩ đã|xin phép tạm biệt|chào mọi người buổi sáng'
    patterns['schedule']+='|có dạy {a} được chứ|ở đây có nhận học vào {a} ko|có buổi nào vào {a}|có giờ học nào {a} không|lớp có dạy vào {a} ko|đợt nhập học là bao giờ|xem buổi đầu tiên học lúc nào'
    pools['g']+=[a+' '+b for a in ('làm','trở thành','chuyển sang làm','tự làm','bắt đầu làm','viết','tạo','làm việc với','xây dựng','quản trị') for b in ('kỹ sư hệ thống','chuyên gia phân tích','lập trình viên web','ứng dụng quản lý công việc','phần mềm học tiếng Anh','trang bán hàng online','website giới thiệu sản phẩm','trò chơi cho điện thoại','dữ liệu trong Excel','máy chủ web','cơ sở dữ liệu quan hệ')]
    pools['c']+=['thủ quỹ','người làm tài chính','người bán hàng','chuyên viên tư vấn','sinh viên công nghệ','người làm hành chính','nhân viên thủ tục','thợ điện']
    pools['a'] += [a+' '+b for a in ('sáng','chiều','tối','sau') for b in ('thứ hai','cuối tuần','chủ nhật','9 giờ','8 giờ tối','7 giờ sáng')]
    seen={vi.key(t) for t,_,_ in fit+dev}
    for label,lines in patterns.items():
        for line in lines.split('|'):
            for _ in range(40):
                s=rng.choice(['','cho em hỏi ','dạ ','ad ơi ','bạn ơi ',''])+line+rng.choice(['',' ạ',' vậy',' nhé',' với ad','?'])
                if label in ('search','career','adjust','detail','roadmap') and rng.random()<.13:
                    s=rng.choice(vi.neg)+', '+s
                s,sp=vi.tag(re.sub(r'\{(\w)\}',lambda m:'['+vi.fields[m[1]]+':'+rng.choice(pools[m[1]])+']' if m[1] in vi.fields else rng.choice(pools[m[1]]),s))
                if vi.key(s) not in seen:
                    fit.append((s,label,sp))
                    seen.add(vi.key(s))
    v=TfidfVectorizer(analyzer=features,sublinear_tf=True,min_df=2,max_features=7500)
    x=v.fit_transform([r[0] for r in fit])
    dx=v.transform([r[0] for r in dev])
    models=[LinearSVC(C=c,class_weight='balanced',dual=True,max_iter=2500,random_state=42).fit(x,[r[1] for r in fit]) for c in (.1,.5,2)]
    f1=lambda m:f1_score([r[1] for r in dev],m.predict(dx),average='macro')
    m=max(models,key=f1)
    values=m.decision_function(dx)
    target=[list(m.classes_).index(r[1]) for r in dev]
    from scipy.special import log_softmax
    scale=min(np.arange(1,16,.25),key=lambda k:-np.mean(log_softmax(values*k,axis=1)[np.arange(len(dev)),target]))
    names=v.get_feature_names_out()
    threshold=np.sort(np.abs(m.coef_).ravel())[-24999]
    intent=dict(idf=dict(zip(names,v.idf_.round(6))),classes={label:[float(b*scale),0,{key:round(val*scale,6) for key,val in zip(names,row) if abs(val)>threshold}] for label,b,row in zip(m.classes_,m.intercept_,m.coef_)})
    trainer=pycrfsuite.Trainer(verbose=False)
    for row in fit:
        seq=slot_features(row[0])
        tags=['O']*len(seq)
        for span in sample(row)['slots']:
            for i in range(span['startToken'],span['endToken']):tags[i]=('B-' if i==span['startToken'] else 'I-')+span['type']
        trainer.append(seq,tags)
    trainer.set_params({'c1':.08,'c2':.05,'max_iterations':100,'feature.possible_transitions':True})
    trainer.train('tmp/m1.crf')
    tagger=pycrfsuite.Tagger()
    tagger.open('tmp/m1.crf')
    crf=tagger.info()
    labels=list(read('old/m1/weights.json')['slot']['classes'])
    assert set(tagger.labels())<=set(labels)
    slot=dict(idf={k:1 for k,t in crf.state_features},classes={t:[0,0,{}] for t in labels})
    for (k,t),val in crf.state_features.items():slot['classes'][t][2][k]=val
    transitions={p:{t:crf.transitions.get((p,t),0) for t in labels} for p in ['^']+labels}
    print('features',len(slot['idf']),len(crf.state_features),len(names),scale,flush=True)
    package('m1',dict(intent=intent,slot=slot,transitionWeights=transitions),dict(fit=len(fit),devUnprunedSvmF1=f1(m)),dict(minIntentConfidence=.95),'nlu-svm-crf-v4')
    write('fit-keys.json',sorted(seen))
    for name,rows in [('dev',dev),('second',vi.read_set(previous/'m1-second.tsv'))]:
        assert set(vi.key(r[0]) for r in rows).isdisjoint(vi.key(r[0]) for r in fit)
        write(name+'.json',[sample(row) for row in rows])
    write('parity.json',[tagger.tag(slot_features(row[0])) for row in dev])

def perf(rows, y):
    return {'auc':roc_auc_score(y,rows),'brier':brier_score_loss(y,rows)}
def practice(seed,n):
    r=np.random.default_rng(seed)
    # Correlated global and per-skill abilities with variable practice effects.
    count=r.integers(2,65,n)
    skills=r.integers(0,4,(n,64))
    theta=r.normal(.05,.96,(n,1))+r.normal(0,1.3,(n,4))
    speed=r.uniform(-.03,.53,(n,1))
    noise=r.normal(0,.75,(n,64))
    seen=np.zeros_like(skills)
    for skill in range(4):
        mask=skills==skill
        seen+=mask*(mask.cumsum(axis=1)-mask)
    prob=expit(np.take_along_axis(theta,skills,axis=1)+speed*np.log1p(seen)+noise)
    answers=r.random(prob.shape)<prob
    x=[]
    for i,k in enumerate(count):
        s=skills[i,:k]==0
        a=answers[i,:k]
        x.append([np.log1p((s&a).sum()),np.log1p((s&~a).sum()),np.log1p((~s&a).sum()),np.log1p((~s&~a).sum())])
    p=expit(theta[:,0]+speed[:,0]*np.log1p(((skills==0)&(np.arange(64)<count[:,None])).sum(axis=1))+r.normal(0,.75,n))
    y=(r.random(n)<p).astype(int)
    return np.array(x),y
def m2():
    train,y=practice(26791,45000)
    model=LogisticRegression(C=1).fit(train,y)
    x,truth=practice(26792,12000)
    preds=model.predict_proba(x)[:,1]
    metrics=perf(preds,truth)
    metrics['meanBrier']=brier_score_loss(truth,np.full(len(truth),y.mean()))
    assert metrics['brier']<metrics['meanBrier'] and all(model.coef_[0]*[1,-1,1,-1]>0)
    package('m2',dict(bias=model.intercept_[0],coefficients=model.coef_[0].tolist()),metrics,dict(aucMin=.72),'m2-skill-pfa-v1')
    write('m2-parity.json',[[np.rint(np.expm1(v)).astype(int).tolist(),p] for v,p in zip(x[:100],preds)])
def m3a():
    # Only published lesson metadata, with simulated reading/playback and practice times.
    meta=read('meta.json')
    codes=sorted(set(r[0] for r in meta))
    rng=random.Random(738)
    rng.shuffle(codes)
    held=set(codes[::4])
    def simulate(test):
        r=np.random.default_rng(4291+int(test))
        x=[];y=[];old=[];codes_test=[]
        for code,level,video,words,links,skills,title in meta:
            if (code in held)!=test: continue
            difficulty=['beginner','intermediate','advanced'].index(level)+1
            for _ in range(50):
                # A noisy, unobserved time budget. No actual watch/completion outcome available.
                seconds=video*r.uniform(.6,1.18)+words/r.uniform(1.8,4.1)+links*r.uniform(25,105)
                seconds+=r.lognormal(5.1,.6)*(1+.20*difficulty)+skills*r.uniform(5,50)
                x.append([video,int(video>0),words,links,difficulty,skills,0,0])
                y.append(seconds)
                old.append([video,int(video>0),max(120,title*45),1,2,skills or 1,0,0])
                codes_test.append(code)
        return np.array(x),np.array(y),old,codes_test
    x,y,_,_=simulate(False)
    test,truth,old,course=simulate(True)
    model=lgb.LGBMRegressor(objective='huber',alpha=.9,n_estimators=100,num_leaves=15,max_depth=6,learning_rate=.12,n_jobs=2,random_state=42,verbosity=-1).fit(x,y/600)
    pred=model.booster_.predict(test,num_threads=2)*600
    prior=read('old/m3a/weights.json')
    metrics={'simMaeMinutes':np.abs(truth-pred).mean()/60,'simMeanMaeMinutes':np.abs(truth-y.mean()).mean()/60,'simVideoMaeMinutes':np.abs(truth-test[:,0]).mean()/60,'heldCourses':len(set(course)),'heldLessons':len(test)//50}
    package('m3a',dict(dataset='synthetic',schema=prior['schema'],feature_order=prior['feature_order'],label_unit_seconds=600,model=model.booster_.dump_model()),metrics,dict(minRelativeMaeGain=.2))
    write('m3a-test.json',[[x.tolist(),o,t,p] for x,o,t,p in zip(test,old,truth,pred)])
def m3b():
    receipt=read(previous/'runs/m3b-policy.json')
    weights=previous/'runs/m3b-synthetic-weights.json'
    assert digest(weights)==receipt['artifact']['sha256']
    test=receipt['test']
    assert test['synthetic_only_pass'] and not receipt['actual_causal_gate']
    package('m3b',read(weights),dict(simIpsGain=test['ips']['reward']['delta'],simDrGain=test['dr']['reward']['delta'],simHideDelta=test['dr']['hide_rate']['delta'],simUniqueDelta=test['dr']['distinct_lessons']['delta']),dict(maxHideIncrease=0))
    m=read('models/m3b/manifest.json')
    m['trainedAt']=receipt['utc'][:19]+'Z'
    write('models/m3b/manifest.json',m)

def m4():
    offers=read('offers.json')
    fold=lambda s:re.sub('[^a-z0-9]+',' ',vi.plain(s)).strip()
    words=lambda s:set(fold(s).split())
    def labels(o,k):return o['learning'].get(k,[])
    def attrs(o,q):
        # Lexical fields approximate the catalog SQL. Use the real SQL for verification.
        s=words(q)
        def hits(text):return len(words(text)&s)
        title,goal,desc=o['courseName'],o['goal'],o['description']
        skills=labels(o,'skills')
        aliases=labels(o,'aliases')
        meta=' '.join(aliases+skills)
        allhits=hits(' '.join([title,goal,desc,meta]))
        lexical=allhits+hits(title)*5+hits(goal)*4+hits(desc)*2 if allhits>=len(s)*.65 else 0
        def match(arr):
            names=[words(a) for a in arr if words(a)]
            return max([0]+[len(a&s)/len(a|s) for a in names])
        return [0,lexical,hits(title),o['priceVnd'],0,0,1,0,int(bool(o['branchIds'])),int(len(o['deliveryModes'])==1),match(skills),match(aliases),hits(meta)/max(1,len(s))]
    # Train on short catalog phrases and shuffled topical distractors. Do not read the challenge.
    r=random.Random(14286)
    field_words=['cho','người','cần','tự','học','giúp','em','muốn','trên','phần','với','về','làm','quản','lý','cơ','bản','lập','trình','bài','tập','dự','án','và','mới','môn','ứng','dụng','nào','có','thể','công','việc']
    import functools
    words=functools.lru_cache(None)(words)
    groups=[]; x=[]; y=[];seen=set()
    for o in offers:
        texts=labels(o,'skills')+labels(o,'aliases')+[o['courseName']]
        for t in texts:
            if len(t)<2:continue
            for prefix in ('học về','thực hành','khóa','làm quen với','bài tập','hướng dẫn','áp dụng','ôn tập','tìm lớp','tạo','về','căn bản'):
                q=prefix+' '+t
                if r.random()<.72:
                    q=' '.join(r.sample(field_words,r.randint(1,4))+[t]+r.sample(field_words,r.randint(0,2)))
                if fold(q) in seen:continue
                seen.add(fold(q))
                rows=[]
                for other in offers:
                    same=other==o
                    names=labels(other,'skills')+labels(other,'aliases')+[other['courseName']]
                    rel=3 if same or any(fold(a)==fold(t) for a in names) else 0
                    f=attrs(other,q)
                    if r.random()<.3:f[1]=max(0,f[1]+r.randint(-5,5))
                    if rel or f[1] or f[2] or f[-1]>0 or r.random()<.1:rows.append((f,rel))
                r.shuffle(rows)
                if len(rows)<2:continue
                x.extend(v for v,_ in rows)
                y.extend(k for _,k in rows)
                groups.append(len(rows))
    model=lgb.LGBMRanker(objective='lambdarank',n_jobs=2,num_leaves=9,max_depth=4,n_estimators=42,learning_rate=.08,random_state=50,verbosity=-1)
    model.fit(np.array(x,np.float32),y,group=groups)
    names=read('old/m4/weights.json')['feature_schema']+['skill_jaccard','alias_jaccard','metadata_coverage']
    package('m4',dict(dataset='synthetic',feature_schema=names,model=model.booster_.dump_model()),dict(simTrainingQueries=len(groups),catalogCourses=len(offers)),dict(minRelativeGain=.08),'catalog-overlap-v2')
    write('m4-keys.json',sorted(seen))
    write('m4-parity.json',list(zip(x[:300],model.booster_.predict(np.array(x[:300],np.float32),num_threads=2))))
if __name__=='__main__':
    m1()
    m2()
    m3a()
    m3b()
    m4()
