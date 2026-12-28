import re,random,unicodedata,collections,json,hashlib
from pathlib import Path
import pyarrow.parquet as pq
from common import sha,verify
def plain(s):
    return ''.join(c for c in unicodedata.normalize('NFD',s.lower().replace('đ','d').replace('Đ','D')) if unicodedata.category(c)!='Mn')
def tokens(s):return list(re.finditer(r'[\w]+|[^\s\w]',s))
def key(s):return ' '.join(re.findall(r'\w+',plain(s)))
def tag(s):
    parts=[]; spans=[];offset=0
    for m in re.finditer(r'\[([A-Z_]+):([^\[\]]+)\]',s):
        parts.append(s[offset:m.start()])
        start=len(''.join(parts))
        parts.append(m[2]);offset=m.end()
        spans.append((start,start+len(m[2]),m[1]))
    parts.append(s[offset:])
    return ''.join(parts),spans
def read_set(file):
    data=[]
    for line in Path(file).read_text('utf8').splitlines():
        label,content=line.split('|',1)
        text,spans=tag(content)
        data.append((text,label,spans))
    return data
def external():
    rows=pq.read_table(verify('vi.parquet'),columns=['annot_utt'])
    stats=collections.Counter()
    for line in rows['annot_utt'].to_pylist():
        for typ,value in re.findall(r'\[([^:\]]+):([^\]]+)\]',line):
            t=typ.strip()
            if t in ('time','date','timeofday','place_name'):
                val=key(value)
                if val and len(val.split())<=6:stats['LOC' if t=='place_name' else 'TIME',val]+=1
    terms={k:v for k,v in stats.items() if v>=4}
    return {'LOC':sorted(x for t,x in terms if t=='LOC'),'TIME':sorted(x for t,x in terms if t=='TIME')}
names=json.loads(Path('data/catalog-20261226.json').read_text('utf8'))
fields={'g':'GOAL','k':'KNOWN_SKILL','m':'MISSING_SKILL','r':'REFUSED','o':'MODE','a':'AVAILABILITY','b':'BRANCH','l':'LANGUAGE','c':'BACKGROUND','v':'LEVEL'}
skills='Python|SQL|lập trình web|thiết kế giao diện|JavaScript|học máy|Excel|Power BI|vẽ kỹ thuật|phân tích dữ liệu|HTML và CSS|công thức Excel|Docker|Git|lập trình hướng đối tượng|khoa học dữ liệu|Java|kế toán|toán cao cấp|xây dựng API|đọc báo cáo|tạo dashboard|thống kê|xử lý ảnh|quản lý dự án|ngôn ngữ C|kỹ năng thuyết trình|thiết kế đồ họa|kinh tế học|bảo mật mạng|React|phân tích tài chính|vận hành hệ thống|viết phần mềm|kiểm thử phần mềm|làm website'.split('|')
pools={
'g':skills+names+['làm lập trình viên','làm việc với dữ liệu','đi làm IT','chuyển sang phát triển web','làm ứng dụng','lấy chứng chỉ tin học'],
'k':skills,'m':skills,'r':skills,
'o':'trực tuyến|online|học từ xa|tự học|tại lớp|trực tiếp|offline|từ xa|học qua mạng|học cùng giáo viên'.split('|'),
'a':'tối thứ ba|sáng thứ bảy|hai tối mỗi tuần|sau 19 giờ|cuối tuần|chủ nhật|buổi chiều|buổi tối|tối mai|thứ tư hàng tuần|sau giờ làm|sáng mai|thứ bảy và chủ nhật|từ 18h tới 21h|tối thứ năm|sáng cuối tuần|từ 8 giờ sáng'.split('|'),
'b':'Hà Nội|Hồ Chí Minh|Huế|Thủ Đức|Quận 1|Cần Thơ|Hải Phòng|Đà Nẵng|Bình Thạnh|Quận 7'.split('|'),
'l':'tiếng Việt|tiếng Anh|tiếng Pháp|tiếng Nhật|tiếng Hàn|tiếng Trung'.split('|'),
'c':'nhân viên ngân hàng|sinh viên năm cuối|sinh viên|người đi làm|giáo viên|kỹ sư công trình|nhân viên bán hàng|kế toán viên|dân văn phòng|sinh viên ngành luật|dân kinh tế|nhân viên marketing|nhân viên kỹ thuật|học sinh lớp 12|dân trái ngành|sinh viên năm nhất'.split('|'),
'v':'mới bắt đầu|cơ bản|nâng cao|trung cấp|sơ cấp|mới học|nhập môn|mất gốc|chưa có nền tảng|người mới|chuyên sâu|vỡ lòng'.split('|'),
't':skills+names,'u':skills,'p':['em','tôi','mình','tớ','chị','anh','tui','bạn mình']}
frames={
'search':'tìm cho {p} khoá {g}|bên bạn có lớp dạy {g} nào|gợi ý vài khóa học {g} giúp {p}|đang cần tìm khóa để học {g} bằng {l}|{p} là {c} muốn học {g} thì nên chọn khóa nào|có khóa nào phù hợp với {c} không|cần tìm lớp {g} trình độ {v}|giới thiệu một gói học {o} cho {p}|tìm xem có khóa nào về {g} ở {b}|có lớp nào không {p} muốn học {o}|chọn giúp {p} khóa phù hợp|muốn học {g} chỉ rảnh {a} có lớp nào',
'detail':'học phí lớp {t} bao nhiêu|{t} cần điều kiện đầu vào gì|hỏi chút về giáo trình khóa này|gói đó có chứng chỉ không|chi tiết học phí và số buổi lớp {t}|học phí có đóng theo tháng được không|nội dung khóa học này gồm những gì|một khóa {t} học mấy buổi|xin thông tin chi tiết lớp vừa nói|khóa {t} có hỗ trợ trả góp không|khóa đó có yêu cầu biết trước gì không|phí trọn gói là bao nhiêu tiền',
'compare':'so sánh giúp {p} hai khóa này|{t} và {u} khác nhau thế nào|{t} với {u} nên chọn bên nào|giữa hai lớp thì lớp nào hay hơn|nêu sự khác biệt của gói A và B|phân biệt hai chương trình này hộ {p}|so về giá hai khóa vừa gửi|ưu và nhược điểm của từng lựa chọn là gì|so sánh học ở lớp và từ xa|phân vân {t} hay {u} cái nào phù hợp hơn|chọn cái nào giữa hai gói trên|đối chiếu hai khóa giúp {p}',
'roadmap':'lên lộ trình học {g} cho {p}|nên học gì trước để {g}|xây dựng kế hoạch học {g} từ {v}|{p} đã biết {k} nên học gì tiếp theo|muốn {g} thì bắt đầu từ đâu|xin lộ trình từ {v} đến {g}|học {g} theo trình tự nào|chỉ giúp các bước để {g}|{p} là {c} cần lộ trình học {g}|cho thứ tự các môn để {g}|cách học {g} từng bước cho {p}|chưa biết {m} nên bắt đầu thế nào',
'career':'nghề nào phù hợp với {c}|học xong {t} có thể xin việc gì|tư vấn chọn nghề trong ngành công nghệ|muốn làm {g} có dễ xin việc không|{p} đang là {c} tính chuyển nghề thì chọn ngành nào|định hướng việc làm cho {p}|cơ hội nghề nghiệp của lĩnh vực này thế nào|{p} giỏi {k} phù hợp với công việc nào|nên chuyển sang nghề gì từ {c}|học {t} rồi làm được những vị trí nào|tư vấn hướng phát triển sự nghiệp|ra trường làm gì nếu theo ngành này',
'adjust':'chỉnh lại lộ trình để học {o}|đổi kế hoạch cũ thành học {g}|bỏ {r} trong lộ trình vừa rồi|giảm số bài mỗi ngày trong kế hoạch đi|{p} đổi ý rồi sửa lộ trình giúp|kế hoạch trước quá khó hạ xuống {v}|tăng nhịp học trong lộ trình hiện tại|cập nhật kế hoạch vì {p} chỉ rảnh {a}|loại {r} khỏi phần sau|muốn sửa lại chặng đầu tiên|rút ngắn kế hoạch vì đã biết {k}|đổi nội dung học sang {g} nhé',
'schedule':'khi nào lớp {t} khai giảng|xin lịch học lớp đó|{p} rảnh {a} có ca phù hợp không|có lớp vào {a} cho {p} học chứ|cho {p} xem thời khóa biểu|đợt mở lớp tiếp theo là ngày nào|hôm nay học mấy giờ|lớp này có buổi học nào vào thứ tư không|{p} chỉ có thể học {a} sắp xếp được không|gửi lịch khai giảng khóa {t}|lớp {t} học vào những ngày nào|bao giờ bắt đầu buổi học đầu tiên',
'handoff':'cho {p} gặp nhân viên tư vấn|kết nối {p} với người thật|nhờ anh chị tư vấn viên gọi lại|chuyển cho người phụ trách đi|cần gặp quản lý|gọi lại cho {p} ngay được không|yêu cầu liên hệ trực tiếp với tư vấn viên|cho nói chuyện với người của trung tâm|nhờ bộ phận tuyển sinh liên lạc giúp {p}|muốn gặp người thật không chat với máy|mời nhân viên vào trao đổi|không muốn hỏi bot nữa cho gặp tư vấn viên',
'clarify':'ý bạn là gì|giải thích rõ hơn chút|{p} chưa hiểu đoạn này|nói lại giúp {p}|cái này có nghĩa gì vậy|cụ thể là thế nào|giải thích cho dễ hiểu với|nói kỹ hơn đi|phần trên {p} không hiểu|cho {p} ví dụ minh họa|làm rõ câu trả lời|ý là gì nhỉ',
'social':'chào bạn|cảm ơn nhiều|hello bạn ơi|xin chào trung tâm|ok cảm ơn nha|hẹn gặp lại|tạm biệt bạn|cám ơn ạ|ok để {p} xem lại|chào buổi sáng|alo có ai không|chúc bạn ngày mới vui vẻ',
'out_of_scope':'ngày mai thời tiết thế nào|đặt bàn nhà hàng giúp {p}|làm thơ tặng bạn thân|hướng dẫn nấu bún bò|kết quả bóng đá hôm nay|mua vé máy bay đi du lịch|dự báo mưa tuần sau|kể một truyện vui|dịch vụ thuê xe máy|giá vàng hôm nay|đặt vé đi xem phim|viết lời chúc sinh nhật'
}
extra=['{p} là {c}','đã biết {k}','chưa học {m}','không muốn học {r}','chỉ học {o}','rảnh {a}','chọn cơ sở {b}','cần giảng bằng {l}','trình độ {v}','đang yếu {m}','đã thành thạo {k}','ưu tiên học tại {b}','bỏ qua phần {r}','chỉ muốn nghe giảng bằng {l}']
neg=['không cần tư vấn viên','đừng gọi điện','chưa muốn gặp nhân viên','không cần người thật','đừng kết nối tư vấn viên','khỏi gọi cho em','không chuyển sang nhân viên']
def fit_data():
    path=Path('../SpaceX-ML-M1-Fit-Expansion-20261225-2334/expanded_fit_utf8.jsonl')
    assert sha(path)=='dba00d56e24a76b6c9f3507ce2d4655ae0c392b268d7db5a2f5dc7ad5e2fd590'
    base=[json.loads(line) for line in path.read_text('utf8').splitlines()]
    fit=[(a['text'],a['intent'],[(x['start'],x['end'],x['label']) for x in a['spans']]) for a in base]
    dev=[]
    rng=random.Random(17309)
    seen={key(s) for s,_,_ in fit}
    for label,templates in frames.items():
        for idx,template in enumerate(templates.split('|')):
            for rep in range(23):
                line=template
                if label in ('search','roadmap','career','adjust','schedule','detail','compare') and rng.random()<.65:
                    phrase=rng.choice(extra)
                    line=rng.choice([phrase+', '+line,line+', '+phrase])
                if label!='handoff' and rng.random()<.18:
                    phrase=rng.choice(neg)
                    line=rng.choice([phrase+', '+line,line+', '+phrase])
                line=rng.choice(['','', 'dạ ','ad ơi ','bạn ơi ','cho mình hỏi ','alo ','trung tâm ơi '])+line+rng.choice(['','?',' ạ',' với nha',' được ko',' nhé',' giúp em',' nha',' ạ?'])
                def sub(m):
                    f=m[1]; val=rng.choice(pools[f])
                    return '['+fields[f]+':'+val+']' if f in fields else val
                line=re.sub(r'\{(\w)\}',sub,line)
                if rng.random()<.27:line=re.sub(r'\bkhông\b',rng.choice(['ko','k','hong','khum']),line)
                text,spans=tag(line)
                if rng.random()<.28:text=plain(text)
                if key(text) in seen:continue
                seen.add(key(text))
                (fit if idx<10 else dev).append((text,label,spans))
    return fit,dev
