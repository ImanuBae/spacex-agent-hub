from vietnamese import *
# Additional independent training families. No utterance from evaluation files enters sampling.
alternatives={
'search':'giới thiệu giúp vài chương trình học {g}|có dạy {g} không vậy|liệt kê mấy gói phù hợp cho {p} học {g}|tìm khóa vừa ngân sách cho {p} muốn học {g}|học {g} thì có lớp nào nhận đăng ký|xin tham khảo danh sách những khóa dành cho {v}|chọn cho {p} lớp dạy bằng {l}|bên trường có những lựa chọn gì để học {g}|{p} muốn đăng ký lớp {g} có lớp nào phù hợp không',
'detail':'học có phí phát sinh không|mức học phí gói này thế nào|lớp này yêu cầu đầu vào ra sao|bài giảng có mấy chương|xem đề cương khóa {t}|thi chứng chỉ có tính tiền không|muốn biết về nội dung môn {t}|hỏi cách thanh toán học phí|{p} có được học thử không|hình thức dạy ra sao|có bài tập không|nếu chưa biết {m} có theo kịp không',
'compare':'muốn đối chiếu chi phí từng khóa|vậy giữa hai bên chọn cái nào|về mặt tài liệu có khác gì nhau|cái nào trong hai lớp dễ học hơn|{t} với {u} bên nào ngon hơn|phân tích điểm mạnh yếu mỗi phương án|chênh lệch hai khoản học phí bao nhiêu|nên chọn {t} hay {u}|nói về sự khác nhau giữa 2 gói|tốt hơn lớp kia không',
'roadmap':'từng chặng cần học thế nào để đạt mục tiêu {g}|thứ tự ôn cho người {v}|nên học cái gì đầu tiên|cần học những phần nào để làm được {g}|xếp các môn theo thứ tự cho {p}|sau khi học xong {k} thì làm gì tiếp|học {g} trong ba tháng thì lên kế hoạch ra sao|{p} nên bắt đầu thế nào|học {t} trước hay sau {u}|hướng dẫn cách học từ đầu đến cuối',
'career':'định hướng xem {p} nên theo nghề nào|có dễ tìm việc khi tốt nghiệp không|đầu ra có việc gì|muốn theo nghề {g} có ổn không|tư vấn ngành nghề phù hợp|xem giúp có hợp chuyển sang {g} không|tương lai ngành này có triển vọng chứ|vị trí việc làm sau khóa này|tìm hiểu cơ hội làm việc cho {c}|lao động ngành đó có được tuyển nhiều không',
'adjust':'đổi sang học {o} cho {p}|sửa kế hoạch thành học {o}|rút bớt {r} trong chặng hiện tại|muốn thay đổi lộ trình đang học|giảm nội dung tuần này đi|làm lại kế hoạch học nhẹ hơn|chuyển bài này sang tuần sau|tăng tốc độ lộ trình hiện có|cập nhật giúp khối lượng học|sắp xếp lại các bài theo lịch cũ',
'schedule':'ngày đầu đi học là ngày nào|giờ học các lớp ra sao|cho xin giờ vào lớp|bao giờ mở khóa tiếp theo|đợt khai giảng sắp tới khi nào|lịch có thay đổi gì chứ|{p} học {a} thì có ca nào|xin lịch các ca|hỏi thời gian học của lớp {t}|ngày nào có lớp cho {p} tham dự',
'handoff':'chuyển kết nối qua người khác giúp {p}|cho nhân viên trao đổi trực tiếp với {p}|nhờ giáo viên tư vấn riêng|mời người thật vào tư vấn|chuyển máy cho tư vấn viên|muốn được tư vấn viên liên lạc|có người thật nào hỗ trợ {p} ko|bảo bạn tuyển sinh gọi cho {p} nhé|liên hệ {p} qua điện thoại được chứ|cần một người tư vấn',
'clarify':'nói vậy tức là sao ta|bạn đang muốn nói gì thế|phân tích rõ thêm cho {p} với|còn mơ hồ câu trả lời đó|cho minh họa khác về ý vừa rồi|giải nghĩa đoạn này|chưa rõ phần trước|từ đấy là gì|diễn giải lại đi|nghĩa sao thế',
'social':'hi trung tâm|xin chào mọi người|ok mình hiểu rồi|tạm biệt nha chúc bạn vui|cảm ơn anh chị đã giúp|thôi để suy nghĩ sau|vâng ạ|hello buổi tối|chúc ngày tốt lành|alo ad|dạ được rồi|oke bạn|bai nhé',
'out_of_scope':'mua hộ vé xem ca nhạc|giá xăng tăng hay giảm|tìm phòng trọ giá rẻ|cách làm món phở|nghe nhạc thư giãn|sáng nay có mưa không|viết bài văn giúp mình|tìm vé máy bay|lịch bóng đá hôm nay|phim gì đang hot|viết truyện dài|xem tử vi|công thức nấu ăn'}
clauses=('đã làm {c}|là {c}|{c} như {p}|hiện đang làm {c}|trước giờ là {c}|đang làm nghề {c}|{c} đây|có kinh nghiệm {k}|nắm được {k} rồi|biết chút {k}|đã dùng {k} một thời gian|rành {k}|biết sơ {k}|học xong {k} rồi|chưa biết gì về {m}|không có nền tảng {m}|mù tịt {m}|chưa nắm {m}|thiếu kỹ năng {m}|muốn học theo hình thức {o}|muốn học {o}|thích học {o}|học kiểu {o}|chỉ học được {o}|ưu tiên {o}|chọn học {o}|muốn đến học ở {b}|chỉ học được tại {b}|đăng ký ở {b}|cần học ở {b}|chọn học tại {b}|yêu cầu dạy bằng {l}|thích giáo viên nói {l}|học bằng {l}|muốn nghe giảng {l}|chỉ muốn học bằng {l}|ở mức {v}|muốn học từ {v}|vẫn còn {v}|mới ở mức {v}|trình độ chỉ {v}|bận nên chỉ rảnh {a}|có thể học vào {a}|chỉ tham gia được {a}|có thời gian {a}|lúc {a} là rảnh|chỉ trống {a}|học vào {a}|không muốn học phần {r}|không cần học {r}|muốn bỏ {r}|nhất định không học {r}|trừ {r} ra').split('|')
def extend(fit,dev):
    rng=random.Random(28645)
    seen={key(t) for t,_,_ in fit+dev}
    augmented=[]
    for label,value in alternatives.items():
        for base in value.split('|'):
            for rep in range(17):
                line=base
                if label in ('search','detail','schedule','compare','career','adjust','roadmap'):
                    for _ in range(rng.choice([0,1,1,2])):
                        c=rng.choice(clauses)
                        subj=rng.choice(['{p} ','','mình ','e '])
                        line=rng.choice([line+', '+subj+c,subj+c+'. '+line,line+' '+subj+c])
                if rng.random()<.12 and label!='handoff':line+=', '+rng.choice(neg)
                line=rng.choice(['','', 'chào ad, ','cho em hỏi ','bạn ơi, ','mong bạn giúp ','dạ '])+line+rng.choice(['',' ?',' ạ',' giúp nha',' được chứ',' ko vậy',' với',' nhe'])
                def repl(m):
                    f=m[1];v=rng.choice(pools[f])
                    return '['+fields[f]+':'+v+']' if f in fields else v
                text,ss=tag(re.sub(r'\{(\w)\}',repl,line))
                if rng.random()<.3:text=plain(text)
                if key(text) in seen:continue
                seen.add(key(text))
                augmented.append((text,label,ss))
    return fit+augmented
