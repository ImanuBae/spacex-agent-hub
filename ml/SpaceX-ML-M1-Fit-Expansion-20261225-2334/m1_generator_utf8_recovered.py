"""
Fresh synthetic Vietnamese NLU M1 stress experiment (v2).

Explicitly synthetic stress harness (NOT real user data, NOT product quality).
Python 3.11 standard library only; writes exclusively to ./outputs-m1-v2/.
Run with: python -I <script.py>
"""

import collections
import hashlib
import json
import math
import pathlib
import random
import re
import unicodedata

SEED = 20261225
JACCARD_THRESHOLD = 0.8
MIN_VARIANTS_PER_FAMILY = 4
MAX_VARIANTS_PER_FAMILY = 8
DIAGNOSTIC_INTENT_MACRO_F1 = 0.92
DIAGNOSTIC_SLOT_MICRO_F1 = 0.88

INTENT_LABELS = [
    "search",
    "roadmap",
    "career",
    "compare",
    "detail",
    "adjust",
    "schedule",
    "handoff",
    "social",
    "clarify",
    "out_of_scope",
]

SLOT_LABELS = [
    "GOAL",
    "KNOWN_SKILL",
    "MISSING_SKILL",
    "REFUSED",
    "MODE",
    "AVAILABILITY",
    "BRANCH",
    "LANGUAGE",
    "BACKGROUND",
    "LEVEL",
]

WS_RE = re.compile(r"\s+")
TOKEN_RE = re.compile(r"(?:[^\W_]+(?:[/-][^\W_]+)*)|[^\s]")
WORD_ONLY_RE = re.compile(r"[^\W_]+")
PUNCT_RE = re.compile(r"^[\W_]+$")
TIME_RE = re.compile(r"^\d+h(?:\d+)?$")

LEX_STOPWORDS = {
    "va", "cua", "cho", "voi", "co", "tu", "o", "la", "de", "khi",
    "nhung", "ma", "hay", "hoac", "tai", "trong", "theo", "ve", "qua",
    "mot", "cac", "nhung", "duoc", "khong", "chua", "da", "se", "dang",
}

CLAUSE_BREAK_TOKENS = {",", ".", "?", "!", ";", ":"}


def strip_accents(text):
    text = text.replace("đ", "d").replace("Đ", "D")
    decomposed = unicodedata.normalize("NFD", text)
    stripped = "".join(
        ch for ch in decomposed if unicodedata.category(ch) != "Mn"
    )
    return unicodedata.normalize("NFC", stripped)


def norm_unicode(text):
    return WS_RE.sub(" ", unicodedata.normalize("NFKC", text).strip().lower())


def norm_folded(text):
    return WS_RE.sub(
        " ", strip_accents(unicodedata.normalize("NFKC", text)).strip().lower()
    )


def char_ngrams(text, n=3):
    if len(text) < n:
        return {text}
    return {text[i : i + n] for i in range(len(text) - n + 1)}


def jaccard(set_a, set_b):
    if not set_a and not set_b:
        return 1.0
    union = len(set_a | set_b)
    if union == 0:
        return 0.0
    return len(set_a & set_b) / union


def tokenize_with_offsets(text):
    tokens = []
    for match in TOKEN_RE.finditer(text):
        raw = match.group(0)
        tokens.append((raw, strip_accents(raw).lower(), match.start(), match.end()))
    return tokens


def build_row(
    row_id,
    split,
    intent,
    family_id,
    segments,
    accented=True,
    is_negative_handoff=False,
    is_ambiguity_control=False,
):
    parts = []
    spans = []
    cursor = 0
    for seg in segments:
        if isinstance(seg, tuple):
            label, raw_val = seg
            val = raw_val if accented else strip_accents(raw_val)
            val = unicodedata.normalize("NFC", val)
            start = cursor
            end = cursor + len(val)
            parts.append(val)
            spans.append({"start": start, "end": end, "label": label, "text": val})
            cursor = end
        else:
            chunk = seg if accented else strip_accents(seg)
            chunk = unicodedata.normalize("NFC", chunk)
            parts.append(chunk)
            cursor += len(chunk)
    text = unicodedata.normalize("NFC", "".join(parts))
    return {
        "id": row_id,
        "split": split,
        "intent": intent,
        "family_id": family_id,
        "accented": accented,
        "is_no_slot": len(spans) == 0,
        "is_negative_handoff": is_negative_handoff,
        "is_ambiguity_control": is_ambiguity_control,
        "text": text,
        "spans": spans,
    }


POOLS = {
    "fit": {
        "GOAL": [
            "lập trình backend",
            "phân tích dữ liệu",
            "kỹ sư AI",
            "thiết kế UI/UX",
            "làm web fullstack",
            "kiểm thử tự động",
            "quản trị hệ thống",
            "phát triển mobile",
            "kỹ sư dữ liệu",
            "an toàn thông tin",
            "kỹ sư đám mây",
            "phát triển game",
        ],
        "KNOWN_SKILL": [
            "HTML/CSS",
            "Excel cơ bản",
            "Python nền tảng",
            "SQL căn bản",
            "JavaScript cơ bản",
            "Git căn bản",
            "C++ nhập môn",
            "Figma cơ bản",
            "Linux cơ bản",
            "Java core",
            "Pandas căn bản",
            "CSS Flexbox",
        ],
        "MISSING_SKILL": [
            "Docker",
            "SQL nâng cao",
            "React",
            "thuật toán",
            "machine learning",
            "Kubernetes",
            "TypeScript",
            "REST API",
            "thống kê ứng dụng",
            "kiểm thử API",
            "CI/CD",
            "GraphQL",
        ],
        "REFUSED": [
            "toán cao cấp",
            "học trực tiếp",
            "lập trình nhúng",
            "viết báo cáo dài",
            "học ban ngày",
            "thi chứng chỉ đắt tiền",
            "code assembly",
            "học video quá dài",
            "ca sáng sớm",
            "làm bài tập nhóm",
            "lý thuyết khô khan",
            "di chuyển xa",
        ],
        "MODE": [
            "online buổi tối",
            "tự học có mentor",
            "học trực tuyến",
            "kèm 1-1",
            "học qua dự án",
            "video quay sẵn",
            "lớp tương tác trực tiếp",
            "học bán thời gian",
            "trực tuyến linh hoạt",
            "bootcamp cuối tuần",
            "học theo nhóm nhỏ",
            "trực tuyến có chấm bài",
        ],
        "AVAILABILITY": [
            "2 tiếng mỗi tối",
            "10 giờ mỗi tuần",
            "tối thứ 3 và thứ 5",
            "cuối tuần thứ 7 chủ nhật",
            "1 tiếng rưỡi mỗi ngày",
            "sau 20h hằng ngày",
            "3 buổi mỗi tuần",
            "6 tiếng cuối tuần",
            "sáng chủ nhật",
            "45 phút mỗi tối",
            "tối thứ 2 thứ 4 thứ 6",
            "8 giờ mỗi tuần",
        ],
        "BRANCH": [
            "khoa học dữ liệu",
            "phát triển phần mềm",
            "an ninh mạng",
            "trí tuệ nhân tạo",
            "điện toán đám mây",
            "thiết kế sản phẩm",
            "kiểm thử phần mềm",
            "kỹ thuật dữ liệu",
            "phát triển web",
            "hệ thống nhúng",
            "ứng dụng di động",
            "tự động hóa quy trình",
        ],
        "LANGUAGE": [
            "Python",
            "JavaScript",
            "Java",
            "tiếng Anh",
            "TypeScript",
            "Go",
            "C#",
            "tiếng Việt",
            "SQL",
            "Kotlin",
            "Swift",
            "PHP",
        ],
        "BACKGROUND": [
            "sinh viên năm 3 kinh tế",
            "người trái ngành kế toán",
            "kỹ sư cơ khí",
            "nhân viên văn phòng",
            "sinh viên CNTT năm 2",
            "giáo viên toán",
            "nhân sự marketing",
            "chuyên viên vận hành",
            "cử nhân tài chính",
            "sinh viên mới ra trường",
            "nhân viên kinh doanh",
            "người trái ngành ngân hàng",
        ],
        "LEVEL": [
            "người mới bắt đầu",
            "cơ bản",
            "trung cấp",
            "nâng cao",
            "mới nhập môn",
            "từ con số 0",
            "đã có nền tảng",
            "sơ cấp",
            "chuyên sâu",
            "khá vững",
            "bắt đầu từ đầu",
            "mức trung bình",
        ],
    },
    "dev": {
        "GOAL": [
            "chuyên viên BI",
            "kỹ sư MLOps",
            "lập trình frontend",
            "quản trị cơ sở dữ liệu",
            "phân tích dữ liệu",
            "kỹ sư bảo mật",
        ],
        "KNOWN_SKILL": [
            "SQL căn bản",
            "PowerPoint dữ liệu",
            "Python cơ bản",
            "Bash script",
            "Vue cơ bản",
            "Postman cơ bản",
        ],
        "MISSING_SKILL": [
            "Airflow",
            "SQL nâng cao",
            "Next.js",
            "xử lý ngôn ngữ tự nhiên",
            "Terraform",
            "kiểm thử hiệu năng",
        ],
        "REFUSED": [
            "học sáng sớm",
            "toán cao cấp",
            "thực hành phần cứng",
            "bài giảng toàn chữ",
            "học trực tiếp tại lớp",
            "thi vấn đáp",
        ],
        "MODE": [
            "tự học linh hoạt",
            "online buổi tối",
            "học thực chiến dự án",
            "kèm 1-1 trực tuyến",
            "lớp livestream tối",
            "học theo lộ trình video",
        ],
        "AVAILABILITY": [
            "90 phút mỗi tối",
            "12 giờ mỗi tuần",
            "tối thứ 4 và thứ 6",
            "chiều thứ 7 hàng tuần",
            "sau 21h mỗi ngày",
            "2 buổi cuối tuần",
        ],
        "BRANCH": [
            "khoa học dữ liệu",
            "phân tích kinh doanh",
            "bảo mật hệ thống",
            "trí tuệ nhân tạo tạo sinh",
            "phát triển ứng dụng di động",
            "hạ tầng đám mây",
        ],
        "LANGUAGE": [
            "Python",
            "Rust",
            "tiếng Nhật",
            "TypeScript",
            "Dart",
            "tiếng Anh",
        ],
        "BACKGROUND": [
            "cử nhân quản trị",
            "nhân viên ngân hàng",
            "sinh viên năm 4 vật lý",
            "người trái ngành nhân sự",
            "kỹ sư xây dựng",
            "sinh viên CNTT năm 1",
        ],
        "LEVEL": [
            "người mới hoàn toàn",
            "cơ bản",
            "tiền trung cấp",
            "nâng cao",
            "chưa biết gì",
            "đã có nền tảng",
        ],
    },
    "test": {
        "GOAL": [
            "kỹ sư dữ liệu",
            "lập trình nhúng IoT",
            "chuyên viên phân tích nghiệp vụ",
            "kỹ sư DevOps",
            "phát triển ứng dụng web",
            "thiết kế sản phẩm số",
        ],
        "KNOWN_SKILL": [
            "Excel nâng cao",
            "HTML/CSS",
            "JavaScript nền tảng",
            "Git cơ bản",
            "MySQL căn bản",
            "Canva thiết kế",
        ],
        "MISSING_SKILL": [
            "Power BI nâng cao",
            "Docker",
            "học sâu",
            "thiết kế hệ thống",
            "PostgreSQL tối ưu",
            "Playwright tự động",
        ],
        "REFUSED": [
            "lập trình phần cứng",
            "học giờ hành chính",
            "lý thuyết hàn lâm",
            "học trực tiếp",
            "bài tập toán nặng",
            "video dài 3 tiếng",
        ],
        "MODE": [
            "trực tuyến có mentor",
            "học qua dự án",
            "lớp online tương tác",
            "tự học theo video",
            "kèm riêng 1-1",
            "bán thời gian online",
        ],
        "AVAILABILITY": [
            "tối thứ 2 thứ 4",
            "7 tiếng mỗi tuần",
            "1 tiếng mỗi tối",
            "sau 19h30 hằng ngày",
            "4 buổi mỗi tuần",
            "cả ngày chủ nhật",
        ],
        "BRANCH": [
            "kỹ thuật phần mềm",
            "an ninh mạng",
            "kỹ thuật dữ liệu",
            "thiết kế giao diện",
            "điện toán đám mây",
            "kiểm thử tự động hóa",
        ],
        "LANGUAGE": [
            "Golang",
            "JavaScript",
            "Scala",
            "tiếng Việt",
            "C#",
            "tiếng Anh chuyên ngành",
        ],
        "BACKGROUND": [
            "cử nhân luật",
            "nhân viên xuất nhập khẩu",
            "sinh viên năm 2 ngoại thương",
            "người trái ngành du lịch",
            "kỹ sư hóa học",
            "chuyên viên hành chính",
        ],
        "LEVEL": [
            "mới làm quen",
            "trung cấp",
            "từ con số 0",
            "sơ cấp",
            "chuyên sâu",
            "cơ bản",
        ],
    },
}


def pick(split, slot_name, idx):
    arr = POOLS[split][slot_name]
    return arr[idx % len(arr)]


def accented_flag(split, idx):
    if split == "fit":
        return (idx % 5) not in (1, 4)
    return (idx % 3) != 1


def generate_all_families():
    """
    Build 44 explicitly distinct scenario template families:
    11 intents x (2 FIT + 1 DEV + 1 TEST).
    Returns dict[family_id] = {"intent": str, "split": str, "rows": list[dict]}.
    """
    families = {}

    def add_family(intent, split, fam_num, rows):
        fam_id = f"{intent}_{split}_{fam_num}"
        families[fam_id] = {"intent": intent, "split": split, "rows": rows}

    # =========================================================================
    # 1. SEARCH (2 FIT, 1 DEV, 1 TEST)
    # =========================================================================
    # search_fit_1: Background + goal/level/mode course discovery
    rows = []
    for i in range(8):
        fid = "search_fit_1"
        acc = accented_flag("fit", i)
        if i == 7:
            segs = [
                "Bạn gợi ý giúp mình danh sách các khóa học phổ biến nhất hiện tại để tìm hiểu nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "search", fid, segs, acc))
        elif i == 5:
            segs = [
                "Đang là ", ("BACKGROUND", pick("fit", "BACKGROUND", i)),
                ", tôi muốn tìm khóa học hướng tới ", ("GOAL", pick("fit", "GOAL", i)),
                " ở mức ", ("LEVEL", pick("fit", "LEVEL", i)),
                " theo dạng ", ("MODE", pick("fit", "MODE", i)),
                ", không cần gặp tư vấn viên nhé.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "search", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            lead = [
                "Hiện là ", "Xuất thân ", "Đang là ", "Nền tảng là ",
                "Xuất thân ", "Đang là ", "Hiện là ",
            ][i]
            segs = [
                lead, ("BACKGROUND", pick("fit", "BACKGROUND", i)),
                ", mình đang tìm khóa học phục vụ mục tiêu ", ("GOAL", pick("fit", "GOAL", i)),
                " cho trình độ ", ("LEVEL", pick("fit", "LEVEL", i)),
                " với hình thức ", ("MODE", pick("fit", "MODE", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "search", fid, segs, acc))
    add_family("search", "fit", 1, rows)

    # search_fit_2: Class / resource lookup by branch, language, refusal/availability
    rows = []
    for i in range(8):
        fid = "search_fit_2"
        acc = accented_flag("fit", i + 1)
        if i == 6:
            segs = [
                "Cho hỏi bên hệ thống có nguồn tài liệu học nào chất lượng để mình tự tra cứu thêm không?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "search", fid, segs, acc))
        elif i == 4:
            segs = [
                "Kiếm giúp tôi lớp học mảng ", ("BRANCH", pick("fit", "BRANCH", i + 2)),
                " dạy bằng ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 2)),
                " và tránh ", ("REFUSED", pick("fit", "REFUSED", i)),
                ", đừng chuyển nhân viên hỗ trợ nhé.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "search", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        elif i == 2:
            segs = [
                "Mình cần tìm tài liệu và khóa học ngắn về lĩnh vực ", ("BRANCH", pick("fit", "BRANCH", i + 3)),
                " dùng ngôn ngữ ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 3)),
                " khi chỉ rảnh ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 1)),
                " thay vì xem cả lộ trình dài.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "search", fid, segs, acc,
                    is_ambiguity_control=True,
                )
            )
        else:
            segs = [
                "Cho mình tra cứu lớp học thuộc ngành ", ("BRANCH", pick("fit", "BRANCH", i + 1)),
                " học bằng ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 1)),
                ", cần bổ sung ", ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i)),
                " nhưng bỏ qua ", ("REFUSED", pick("fit", "REFUSED", i + 2)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "search", fid, segs, acc))
    add_family("search", "fit", 2, rows)

    # search_dev_1: Known skill + missing skill + mode + level resource search
    rows = []
    for i in range(6):
        fid = "search_dev_1"
        acc = accented_flag("dev", i)
        if i == 5:
            segs = [
                "Nhờ liệt kê giúp vài nguồn tài liệu tự học đáng xem nhất để mình tìm hiểu thêm nha."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "search", fid, segs, acc))
        elif i == 3:
            segs = [
                "Em đã biết ", ("KNOWN_SKILL", pick("dev", "KNOWN_SKILL", i)),
                " nên muốn kiếm khóa học bổ trợ vì còn thiếu ", ("MISSING_SKILL", pick("dev", "MISSING_SKILL", i)),
                " theo dạng ", ("MODE", pick("dev", "MODE", i)),
                ", mình chưa cần gặp tư vấn viên đâu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "search", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Vì đã nắm ", ("KNOWN_SKILL", pick("dev", "KNOWN_SKILL", i)),
                ", nhờ tìm tài liệu khóa học về mảng ", ("BRANCH", pick("dev", "BRANCH", i)),
                " bằng ", ("LANGUAGE", pick("dev", "LANGUAGE", i)),
                " ở mức ", ("LEVEL", pick("dev", "LEVEL", i)),
                " khi mình rảnh ", ("AVAILABILITY", pick("dev", "AVAILABILITY", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "search", fid, segs, acc))
    add_family("search", "dev", 1, rows)

    # search_test_1: Goal/language/mode/refused lookup
    rows = []
    for i in range(6):
        fid = "search_test_1"
        acc = accented_flag("test", i)
        if i == 5:
            segs = [
                "Phiền gửi giúp danh mục lớp học đang mở để tôi tự tra cứu chọn lọc dần nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "search", fid, segs, acc))
        elif i == 2:
            segs = [
                "Cần tra cứu lớp đào tạo cho vị trí ", ("GOAL", pick("test", "GOAL", i)),
                " dùng ngôn ngữ ", ("LANGUAGE", pick("test", "LANGUAGE", i)),
                " với hình thức ", ("MODE", pick("test", "MODE", i)),
                ", khỏi chuyển sang nhân viên hỗ trợ nhé.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "search", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        elif i == 4:
            segs = [
                "Mình đang kiếm nguồn học tập về lĩnh vực ", ("BRANCH", pick("test", "BRANCH", i)),
                " ở mức ", ("LEVEL", pick("test", "LEVEL", i)),
                ", đã biết ", ("KNOWN_SKILL", pick("test", "KNOWN_SKILL", i)),
                " nhưng cần bổ sung ", ("MISSING_SKILL", pick("test", "MISSING_SKILL", i)),
                " và tránh ", ("REFUSED", pick("test", "REFUSED", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "search", fid, segs, acc))
        else:
            segs = [
                "Xin gợi ý khóa học tập trung mục tiêu ", ("GOAL", pick("test", "GOAL", i)),
                " bằng ", ("LANGUAGE", pick("test", "LANGUAGE", i)),
                " theo dạng ", ("MODE", pick("test", "MODE", i)),
                ", bỏ qua ", ("REFUSED", pick("test", "REFUSED", i)),
                " cho trình độ ", ("LEVEL", pick("test", "LEVEL", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "search", fid, segs, acc))
    add_family("search", "test", 1, rows)

    # =========================================================================
    # 2. ROADMAP (2 FIT, 1 DEV, 1 TEST)
    # =========================================================================
    # roadmap_fit_1: Background + known + missing -> stepwise roadmap to goal
    rows = []
    for i in range(8):
        fid = "roadmap_fit_1"
        acc = accented_flag("fit", i)
        if i == 7:
            segs = [
                "Nhờ bạn vạch giúp một lộ trình học tổng quát theo từng bước dễ theo dõi nhất nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "roadmap", fid, segs, acc))
        elif i == 3:
            segs = [
                "Với nền tảng là ", ("BACKGROUND", pick("fit", "BACKGROUND", i + 2)),
                ", tôi muốn lập lộ trình từng bước hướng tới ", ("GOAL", pick("fit", "GOAL", i + 1)),
                ", hiện đã biết ", ("KNOWN_SKILL", pick("fit", "KNOWN_SKILL", i + 1)),
                " nhưng còn thiếu ", ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i + 1)),
                ", chưa cần nói chuyện người thật đâu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "roadmap", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Xuất thân ", ("BACKGROUND", pick("fit", "BACKGROUND", i + 1)),
                ", nhờ xây dựng lộ trình học đạt mục tiêu ", ("GOAL", pick("fit", "GOAL", i + 2)),
                " khi đã nắm ", ("KNOWN_SKILL", pick("fit", "KNOWN_SKILL", i + 2)),
                " và cần bổ sung ", ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i + 2)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "roadmap", fid, segs, acc))
    add_family("roadmap", "fit", 1, rows)

    # roadmap_fit_2: Where to start / learning sequence for branch, level, language, availability
    rows = []
    for i in range(8):
        fid = "roadmap_fit_2"
        acc = accented_flag("fit", i + 2)
        if i == 6:
            segs = [
                "Không biết người mới nên bắt đầu học từ đâu và đi theo thứ tự nào cho hợp lý nhỉ?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "roadmap", fid, segs, acc))
        elif i == 2:
            segs = [
                "Để đi theo ngành ", ("BRANCH", pick("fit", "BRANCH", i + 4)),
                " từ trình độ ", ("LEVEL", pick("fit", "LEVEL", i + 1)),
                " bằng ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 4)),
                " với quỹ thời gian ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 2)),
                ", nên học theo thứ tự chặng nào trước?",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "roadmap", fid, segs, acc,
                    is_ambiguity_control=True,
                )
            )
        elif i == 5:
            segs = [
                "Cho em hỏi thứ tự học từng giai đoạn mảng ", ("BRANCH", pick("fit", "BRANCH", i + 2)),
                " ở mức ", ("LEVEL", pick("fit", "LEVEL", i + 2)),
                " dùng ngôn ngữ ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 2)),
                ", khỏi gọi tư vấn viên lại cho mình nhé.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "roadmap", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Muốn theo đuổi ngành ", ("BRANCH", pick("fit", "BRANCH", i + 3)),
                " từ cấp độ ", ("LEVEL", pick("fit", "LEVEL", i + 3)),
                ", chỉ có khoảng ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 3)),
                " thì nên bắt đầu học từ đâu bằng ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 3)), "?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "roadmap", fid, segs, acc))
    add_family("roadmap", "fit", 2, rows)

    # roadmap_dev_1: Goal-first staged plan with known/missing/mode
    rows = []
    for i in range(6):
        fid = "roadmap_dev_1"
        acc = accented_flag("dev", i + 1)
        if i == 5:
            segs = [
                "Bạn phác thảo giúp khung thứ tự các bước học từ cơ bản lên nâng cao được không?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "roadmap", fid, segs, acc))
        elif i == 2:
            segs = [
                "Để tiến tới vị trí ", ("GOAL", pick("dev", "GOAL", i)),
                ", mình nên đi theo lộ trình các bước ra sao khi đã biết ", ("KNOWN_SKILL", pick("dev", "KNOWN_SKILL", i)),
                " nhưng yếu phần ", ("MISSING_SKILL", pick("dev", "MISSING_SKILL", i)),
                ", đừng kết nối người thật vội nhé.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "roadmap", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Mục tiêu ", ("GOAL", pick("dev", "GOAL", i)),
                " đòi hỏi kế hoạch học từng chặng thế nào nếu đang ở mức ", ("LEVEL", pick("dev", "LEVEL", i)),
                ", đã nắm ", ("KNOWN_SKILL", pick("dev", "KNOWN_SKILL", i)),
                " và muốn theo dạng ", ("MODE", pick("dev", "MODE", i)), "?",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "roadmap", fid, segs, acc,
                    is_ambiguity_control=(i == 1),
                )
            )
    add_family("roadmap", "dev", 1, rows)

    # roadmap_test_1: Phased learning path with background, branch, missing skill, availability
    rows = []
    for i in range(6):
        fid = "roadmap_test_1"
        acc = accented_flag("test", i + 1)
        if i == 5:
            segs = [
                "Xin hướng dẫn thứ tự từng bước học bài bản từ đầu để mình không bị mất phương hướng."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "roadmap", fid, segs, acc))
        elif i == 3:
            segs = [
                "Học từ đâu để đi vào mảng ", ("BRANCH", pick("test", "BRANCH", i)),
                " khi hiện là ", ("BACKGROUND", pick("test", "BACKGROUND", i)),
                " và còn thiếu ", ("MISSING_SKILL", pick("test", "MISSING_SKILL", i)),
                ", mình tự tìm hiểu trước, không cần gặp chuyên viên.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "roadmap", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Nhờ định hướng lộ trình từng giai đoạn cho mục tiêu ", ("GOAL", pick("test", "GOAL", i)),
                " thuộc lĩnh vực ", ("BRANCH", pick("test", "BRANCH", i)),
                " bằng ", ("LANGUAGE", pick("test", "LANGUAGE", i)),
                " khi trình độ ", ("LEVEL", pick("test", "LEVEL", i)),
                " và quỹ thời gian ", ("AVAILABILITY", pick("test", "AVAILABILITY", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "roadmap", fid, segs, acc))
    add_family("roadmap", "test", 1, rows)

    # =========================================================================
    # 3. CAREER (2 FIT, 1 DEV, 1 TEST)
    # =========================================================================
    # career_fit_1: Career transition feasibility from background to goal/branch
    rows = []
    for i in range(8):
        fid = "career_fit_1"
        acc = accented_flag("fit", i)
        if i == 7:
            segs = [
                "Xu hướng việc làm và cơ hội chuyển ngành công nghệ năm nay có rộng mở không bạn?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "career", fid, segs, acc))
        elif i == 4:
            segs = [
                "Đang là ", ("BACKGROUND", pick("fit", "BACKGROUND", i + 3)),
                ", liệu chuyển ngành sang vị trí ", ("GOAL", pick("fit", "GOAL", i + 3)),
                " có khả thi không khi đã biết ", ("KNOWN_SKILL", pick("fit", "KNOWN_SKILL", i + 3)),
                ", không cần kết nối chuyên viên đâu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "career", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Hiện là ", ("BACKGROUND", pick("fit", "BACKGROUND", i)),
                " và có sẵn ", ("KNOWN_SKILL", pick("fit", "KNOWN_SKILL", i + 4)),
                ", cơ hội chuyển nghề sang lĩnh vực ", ("BRANCH", pick("fit", "BRANCH", i + 4)),
                " làm vị trí ", ("GOAL", pick("fit", "GOAL", i + 4)), " có sáng không?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "career", fid, segs, acc))
    add_family("career", "fit", 1, rows)

    # career_fit_2: Hiring market & job expectations for goal/branch/language
    rows = []
    for i in range(8):
        fid = "career_fit_2"
        acc = accented_flag("fit", i + 1)
        if i == 6:
            segs = [
                "Nhà tuyển dụng công nghệ hiện nay thường đánh giá cao tố chất nghề nghiệp nào ở ứng viên?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "career", fid, segs, acc))
        elif i == 2:
            segs = [
                "Triển vọng nghề nghiệp và mức tuyển dụng cho vị trí ", ("GOAL", pick("fit", "GOAL", i + 5)),
                " dùng ngôn ngữ ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 5)),
                " ở mức ", ("LEVEL", pick("fit", "LEVEL", i + 4)),
                " hiện nay cạnh tranh ra sao?",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "career", fid, segs, acc,
                    is_ambiguity_control=True,
                )
            )
        else:
            segs = [
                "Thị trường việc làm mảng ", ("BRANCH", pick("fit", "BRANCH", i + 5)),
                " yêu cầu tuyển dụng gì cho mục tiêu ", ("GOAL", pick("fit", "GOAL", i + 5)),
                " nếu ứng viên còn thiếu ", ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i + 5)), "?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "career", fid, segs, acc))
    add_family("career", "fit", 2, rows)

    # career_dev_1: Background role-fit & job prospects
    rows = []
    for i in range(6):
        fid = "career_dev_1"
        acc = accented_flag("dev", i + 2)
        if i == 5:
            segs = [
                "Theo bạn đánh giá thì cơ hội phát triển sự nghiệp dài hạn trong khối kỹ thuật thế nào?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "career", fid, segs, acc))
        elif i == 3:
            segs = [
                "Với xuất thân ", ("BACKGROUND", pick("dev", "BACKGROUND", i)),
                ", xin việc làm nghề ", ("GOAL", pick("dev", "GOAL", i)),
                " trong ngành ", ("BRANCH", pick("dev", "BRANCH", i)),
                " có khó không, không cần chuyên viên gọi điện nhé.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "career", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Nếu nền tảng là ", ("BACKGROUND", pick("dev", "BACKGROUND", i)),
                " và đã nắm ", ("KNOWN_SKILL", pick("dev", "KNOWN_SKILL", i)),
                " nhưng yếu phần ", ("MISSING_SKILL", pick("dev", "MISSING_SKILL", i)),
                ", triển vọng sự nghiệp vị trí ", ("GOAL", pick("dev", "GOAL", i)),
                " có dễ trúng tuyển không?",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "career", fid, segs, acc,
                    is_ambiguity_control=(i == 0),
                )
            )
    add_family("career", "dev", 1, rows)

    # career_test_1: Hiring demand & career-switch evaluation
    rows = []
    for i in range(6):
        fid = "career_test_1"
        acc = accented_flag("test", i + 2)
        if i == 5:
            segs = [
                "Tình hình tuyển dụng thực tế và cơ hội thăng tiến sự nghiệp hiện nay có thuận lợi không?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "career", fid, segs, acc))
        elif i == 1:
            segs = [
                "Chuyển nghề sang mảng ", ("BRANCH", pick("test", "BRANCH", i)),
                " để làm nghề ", ("GOAL", pick("test", "GOAL", i)),
                " với nền tảng là ", ("BACKGROUND", pick("test", "BACKGROUND", i)),
                " có dễ xin việc không, không cần người thật tư vấn lúc này.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "career", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Nhu cầu tuyển dụng vị trí ", ("GOAL", pick("test", "GOAL", i)),
                " dùng ngôn ngữ ", ("LANGUAGE", pick("test", "LANGUAGE", i)),
                " ra sao với người đang là ", ("BACKGROUND", pick("test", "BACKGROUND", i)),
                " và đã biết ", ("KNOWN_SKILL", pick("test", "KNOWN_SKILL", i)), "?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "career", fid, segs, acc))
    add_family("career", "test", 1, rows)

    # =========================================================================
    # 4. COMPARE (2 FIT, 1 DEV, 1 TEST)
    # =========================================================================
    # compare_fit_1: Side-by-side branch or language comparison
    rows = []
    for i in range(8):
        fid = "compare_fit_1"
        acc = accented_flag("fit", i)
        if i == 7:
            segs = [
                "Nhờ bạn so sánh tổng quan sự khác nhau giữa hai hướng đi phổ biến nhất hiện nay nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "compare", fid, segs, acc))
        elif i % 2 == 0:
            segs = [
                "So sánh giúp mình giữa ngành ", ("BRANCH", pick("fit", "BRANCH", i)),
                " và ngành ", ("BRANCH", pick("fit", "BRANCH", i + 5)),
                " xem hướng nào hợp hơn cho trình độ ", ("LEVEL", pick("fit", "LEVEL", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "compare", fid, segs, acc))
        else:
            segs = [
                "Giữa ngôn ngữ ", ("LANGUAGE", pick("fit", "LANGUAGE", i)),
                " với ngôn ngữ ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 4)),
                " có điểm gì khác nhau khi nhắm tới mục tiêu ", ("GOAL", pick("fit", "GOAL", i)), "?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "compare", fid, segs, acc))
    add_family("compare", "fit", 1, rows)

    # compare_fit_2: Mode trade-off & choice framing
    rows = []
    for i in range(8):
        fid = "compare_fit_2"
        acc = accented_flag("fit", i + 2)
        if i == 6:
            segs = [
                "Mình đang phân vân nên chọn phương án nào cho hiệu quả hơn, bạn đối chiếu giúp nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "compare", fid, segs, acc))
        elif i == 3:
            segs = [
                "Nên chọn hình thức ", ("MODE", pick("fit", "MODE", i)),
                " hay hình thức ", ("MODE", pick("fit", "MODE", i + 4)),
                " khi chỉ rảnh ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i)),
                ", không cần gặp tư vấn viên đâu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "compare", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Khác nhau chỗ nào giữa kiểu học ", ("MODE", pick("fit", "MODE", i + 1)),
                " và kiểu học ", ("MODE", pick("fit", "MODE", i + 5)),
                " cho người ở mức ", ("LEVEL", pick("fit", "LEVEL", i + 2)), "?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "compare", fid, segs, acc))
    add_family("compare", "fit", 2, rows)

    # compare_dev_1: Pros/cons analysis between two languages or branches
    rows = []
    for i in range(6):
        fid = "compare_dev_1"
        acc = accented_flag("dev", i)
        if i == 5:
            segs = [
                "Hãy đối chiếu ưu nhược điểm giữa hai lựa chọn học tập vừa nêu để mình dễ quyết định."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "compare", fid, segs, acc))
        elif i == 2:
            segs = [
                "Phân tích ưu nhược điểm giữa ngôn ngữ ", ("LANGUAGE", pick("dev", "LANGUAGE", i)),
                " và ngôn ngữ ", ("LANGUAGE", pick("dev", "LANGUAGE", i + 3)),
                ", mình chưa cần trao đổi với nhân viên tư vấn.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "compare", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        elif i % 2 == 0:
            segs = [
                "Đặt cạnh nhau để đối chiếu mảng ", ("BRANCH", pick("dev", "BRANCH", i)),
                " với mảng ", ("BRANCH", pick("dev", "BRANCH", i + 2)),
                " thì bên nào phù hợp hơn ở mức ", ("LEVEL", pick("dev", "LEVEL", i)), "?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "compare", fid, segs, acc))
        else:
            segs = [
                "So sánh hiệu quả thực tế giữa hình thức ", ("MODE", pick("dev", "MODE", i)),
                " hay hình thức ", ("MODE", pick("dev", "MODE", i + 2)),
                " dành cho ngôn ngữ ", ("LANGUAGE", pick("dev", "LANGUAGE", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "compare", fid, segs, acc))
    add_family("compare", "dev", 1, rows)

    # compare_test_1: Decision dilemma comparing two options
    rows = []
    for i in range(6):
        fid = "compare_test_1"
        acc = accented_flag("test", i)
        if i == 5:
            segs = [
                "Mình còn đắn đo chưa rõ bên nào nhỉnh hơn, nhờ bạn đặt lên bàn cân so sánh giúp nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "compare", fid, segs, acc))
        elif i == 3:
            segs = [
                "Đang phân vân không biết nên nghiêng về ngôn ngữ ", ("LANGUAGE", pick("test", "LANGUAGE", i)),
                " hay ngôn ngữ ", ("LANGUAGE", pick("test", "LANGUAGE", i + 2)),
                ", đừng gọi điện tư vấn viên cho mình nhé.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "compare", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        elif i % 2 == 0:
            segs = [
                "Đặt lên bàn cân đối chiếu lĩnh vực ", ("BRANCH", pick("test", "BRANCH", i)),
                " và lĩnh vực ", ("BRANCH", pick("test", "BRANCH", i + 3)),
                " xem bên nào có lợi thế nghề nghiệp hơn.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "compare", fid, segs, acc,
                    is_ambiguity_control=(i == 0),
                )
            )
        else:
            segs = [
                "Giữa chế độ ", ("MODE", pick("test", "MODE", i)),
                " với chế độ ", ("MODE", pick("test", "MODE", i + 3)),
                " thì khác nhau thế nào khi học ngôn ngữ ", ("LANGUAGE", pick("test", "LANGUAGE", i)), "?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "compare", fid, segs, acc))
    add_family("compare", "test", 1, rows)

    # =========================================================================
    # 5. DETAIL (2 FIT, 1 DEV, 1 TEST)
    # =========================================================================
    # detail_fit_1: Syllabus & curriculum contents
    rows = []
    for i in range(8):
        fid = "detail_fit_1"
        acc = accented_flag("fit", i)
        if i == 7:
            segs = [
                "Cho mình xem chi tiết nội dung giáo trình và các học phần chính của chương trình này nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "detail", fid, segs, acc))
        elif i == 4:
            segs = [
                "Giáo trình chi tiết mảng ", ("BRANCH", pick("fit", "BRANCH", i + 1)),
                " ở mức ", ("LEVEL", pick("fit", "LEVEL", i + 1)),
                " bằng ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 1)),
                " gồm những phần nào, đừng chuyển nhân viên nhé?",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "detail", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Nội dung cụ thể trong giáo trình ngành ", ("BRANCH", pick("fit", "BRANCH", i)),
                " dùng ngôn ngữ ", ("LANGUAGE", pick("fit", "LANGUAGE", i)),
                " cho trình độ ", ("LEVEL", pick("fit", "LEVEL", i)),
                " có đi sâu vào ", ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i)), " không?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "detail", fid, segs, acc))
    add_family("detail", "fit", 1, rows)

    # detail_fit_2: Prerequisites & delivery specifics
    rows = []
    for i in range(8):
        fid = "detail_fit_2"
        acc = accented_flag("fit", i + 1)
        if i == 6:
            segs = [
                "Yêu cầu đầu vào cụ thể và hình thức đánh giá cuối khóa được quy định ra sao vậy bạn?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "detail", fid, segs, acc))
        elif i == 2:
            segs = [
                "Thông tin chi tiết về yêu cầu đầu vào cho mục tiêu ", ("GOAL", pick("fit", "GOAL", i + 6)),
                " theo dạng ", ("MODE", pick("fit", "MODE", i + 3)),
                " có đòi hỏi đã biết ", ("KNOWN_SKILL", pick("fit", "KNOWN_SKILL", i + 5)), " trước không?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "detail", fid, segs, acc))
        else:
            segs = [
                "Cho hỏi cụ thể học phần hướng tới ", ("GOAL", pick("fit", "GOAL", i + 3)),
                " với hình thức ", ("MODE", pick("fit", "MODE", i + 2)),
                " yêu cầu đầu vào ở mức ", ("LEVEL", pick("fit", "LEVEL", i + 4)),
                " hay cần có sẵn ", ("KNOWN_SKILL", pick("fit", "KNOWN_SKILL", i + 2)), "?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "detail", fid, segs, acc))
    add_family("detail", "fit", 2, rows)

    # detail_dev_1: Deep-dive curriculum breakdown
    rows = []
    for i in range(6):
        fid = "detail_dev_1"
        acc = accented_flag("dev", i + 1)
        if i == 5:
            segs = [
                "Mình muốn đọc kỹ thông tin chi tiết đề cương cùng tiêu chí hoàn thành môn học này."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "detail", fid, segs, acc))
        elif i == 3:
            segs = [
                "Đề cương cụ thể của lĩnh vực ", ("BRANCH", pick("dev", "BRANCH", i)),
                " ở mức ", ("LEVEL", pick("dev", "LEVEL", i)),
                " có yêu cầu đầu vào đã biết ", ("KNOWN_SKILL", pick("dev", "KNOWN_SKILL", i)),
                " không, chưa cần gặp tư vấn viên đâu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "detail", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Trong giáo trình mảng ", ("BRANCH", pick("dev", "BRANCH", i)),
                " dạy bằng ", ("LANGUAGE", pick("dev", "LANGUAGE", i)),
                " theo dạng ", ("MODE", pick("dev", "MODE", i)),
                ", các bài học chi tiết gồm những chủ đề nào ở cấp độ ", ("LEVEL", pick("dev", "LEVEL", i)), "?",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "detail", fid, segs, acc,
                    is_ambiguity_control=(i == 1),
                )
            )
    add_family("detail", "dev", 1, rows)

    # detail_test_1: Entry requirements & module specifics
    rows = []
    for i in range(6):
        fid = "detail_test_1"
        acc = accented_flag("test", i + 1)
        if i == 5:
            segs = [
                "Xin mô tả chi tiết cấu trúc giáo trình và chuẩn đầu vào cần chuẩn bị trước khi đăng ký."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "detail", fid, segs, acc))
        elif i == 2:
            segs = [
                "Nắm rõ thông tin cụ thể từng học phần ngành ", ("BRANCH", pick("test", "BRANCH", i)),
                " ở mức ", ("LEVEL", pick("test", "LEVEL", i)),
                " trước đã, khỏi chuyển sang nhân viên hỗ trợ nhé.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "detail", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Mình cần biết chi tiết nội dung đào tạo và yêu cầu đầu vào mục tiêu ", ("GOAL", pick("test", "GOAL", i)),
                " dùng ngôn ngữ ", ("LANGUAGE", pick("test", "LANGUAGE", i)),
                " với hình thức ", ("MODE", pick("test", "MODE", i)),
                ", có bao gồm phần ", ("MISSING_SKILL", pick("test", "MISSING_SKILL", i)), " không?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "detail", fid, segs, acc))
    add_family("detail", "test", 1, rows)

    # =========================================================================
    # 6. ADJUST (2 FIT, 1 DEV, 1 TEST)
    # =========================================================================
    # adjust_fit_1: Refusal-driven plan modification
    rows = []
    for i in range(8):
        fid = "adjust_fit_1"
        acc = accented_flag("fit", i)
        if i == 7:
            segs = [
                "Nhờ bạn điều chỉnh lại phương án vừa gợi ý cho nhẹ nhàng và gọn bớt giúp mình nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "adjust", fid, segs, acc))
        elif i == 5:
            segs = [
                "Điều chỉnh lại kế hoạch giúp mình, bỏ qua ", ("REFUSED", pick("fit", "REFUSED", i + 1)),
                " và đổi sang hình thức ", ("MODE", pick("fit", "MODE", i + 2)),
                ", không cần gặp tư vấn viên nhé.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "adjust", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Sửa lại đề xuất giúp tôi, tránh ", ("REFUSED", pick("fit", "REFUSED", i)),
                " và hạ xuống trình độ ", ("LEVEL", pick("fit", "LEVEL", i)),
                " theo dạng ", ("MODE", pick("fit", "MODE", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "adjust", fid, segs, acc))
    add_family("adjust", "fit", 1, rows)

    # adjust_fit_2: Updating pace, constraints, language/availability
    rows = []
    for i in range(8):
        fid = "adjust_fit_2"
        acc = accented_flag("fit", i + 2)
        if i == 6:
            segs = [
                "Mình muốn cập nhật lại tiêu chí ban đầu và rút gọn bớt khối lượng học xuống một chút."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "adjust", fid, segs, acc))
        elif i == 3:
            segs = [
                "Cập nhật lại kế hoạch cũ cho mình, lược bỏ ", ("REFUSED", pick("fit", "REFUSED", i + 4)),
                " vì quỹ thời gian ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 4)),
                " hơi ít, đừng kết nối chuyên viên vội.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "adjust", fid, segs, acc,
                    is_negative_handoff=True,
                    is_ambiguity_control=True,
                )
            )
        else:
            segs = [
                "Thay đổi lại phương án trước nhé, không học ", ("REFUSED", pick("fit", "REFUSED", i + 3)),
                " mà chuyển sang dùng ngôn ngữ ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 3)),
                " với quỹ thời gian ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 2)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "adjust", fid, segs, acc))
    add_family("adjust", "fit", 2, rows)

    # adjust_dev_1: Feedback-driven trimming & revision
    rows = []
    for i in range(6):
        fid = "adjust_dev_1"
        acc = accented_flag("dev", i + 2)
        if i == 5:
            segs = [
                "Kế hoạch vừa rồi hơi nặng quá, bạn tùy chỉnh sửa lại cho vừa sức hơn giúp em nha."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "adjust", fid, segs, acc))
        elif i == 2:
            segs = [
                "Tùy chỉnh lại đề xuất giúp mình bằng cách lược bỏ ", ("REFUSED", pick("dev", "REFUSED", i)),
                " và đổi sang chế độ ", ("MODE", pick("dev", "MODE", i)),
                ", không cần chuyên viên gọi điện đâu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "adjust", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Phương án trước chưa hợp lắm, nhờ rút gọn và tránh ", ("REFUSED", pick("dev", "REFUSED", i)),
                ", giữ ở mức ", ("LEVEL", pick("dev", "LEVEL", i)),
                " theo dạng ", ("MODE", pick("dev", "MODE", i)),
                " vì mình chỉ có khoảng ", ("AVAILABILITY", pick("dev", "AVAILABILITY", i)), ".",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "adjust", fid, segs, acc,
                    is_ambiguity_control=(i == 0),
                )
            )
    add_family("adjust", "dev", 1, rows)

    # adjust_test_1: Constraint update & plan edit
    rows = []
    for i in range(6):
        fid = "adjust_test_1"
        acc = accented_flag("test", i + 2)
        if i == 5:
            segs = [
                "Hoàn cảnh của mình vừa thay đổi nên phiền chỉnh sửa cập nhật lại đề xuất ban đầu nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "adjust", fid, segs, acc))
        elif i == 1:
            segs = [
                "Chỉnh sửa lại kế hoạch hiện tại, không học ", ("REFUSED", pick("test", "REFUSED", i)),
                " và đổi sang hình thức ", ("MODE", pick("test", "MODE", i)),
                ", không cần người thật tư vấn lúc này.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "adjust", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Cần cập nhật điều chỉnh lại phương án cũ, bỏ qua ", ("REFUSED", pick("test", "REFUSED", i)),
                ", chuyển về trình độ ", ("LEVEL", pick("test", "LEVEL", i)),
                " với quỹ thời gian ", ("AVAILABILITY", pick("test", "AVAILABILITY", i)),
                " và hình thức ", ("MODE", pick("test", "MODE", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "adjust", fid, segs, acc))
    add_family("adjust", "test", 1, rows)

    # =========================================================================
    # 7. SCHEDULE (2 FIT, 1 DEV, 1 TEST)
    # =========================================================================
    # schedule_fit_1: Weekly timetable from availability + mode + branch/missing_skill
    rows = []
    for i in range(8):
        fid = "schedule_fit_1"
        acc = accented_flag("fit", i)
        if i == 7:
            segs = [
                "Nhờ bạn xếp giúp một thời khóa biểu học tập hợp lý trong tuần cho đỡ quá tải nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "schedule", fid, segs, acc))
        elif i == 4:
            segs = [
                "Xếp lịch học giúp mình theo khung giờ ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i)),
                " với hình thức ", ("MODE", pick("fit", "MODE", i + 4)),
                ", khỏi gọi tư vấn viên lại nhé.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "schedule", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Lên thời khóa biểu mỗi tuần giúp em khi quỹ thời gian ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i)),
                " để bổ sung vì còn thiếu ", ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i + 3)),
                " theo dạng ", ("MODE", pick("fit", "MODE", i + 3)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "schedule", fid, segs, acc))
    add_family("schedule", "fit", 1, rows)

    # schedule_fit_2: Dividing study slots with availability + refused time/mode
    rows = []
    for i in range(8):
        fid = "schedule_fit_2"
        acc = accented_flag("fit", i + 1)
        if i == 6:
            segs = [
                "Bạn chia giờ ôn tập hằng tuần sao cho cân bằng giữa lý thuyết và thực hành giúp tôi với."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "schedule", fid, segs, acc))
        elif i == 2:
            segs = [
                "Phân bổ lịch học trong tuần sao cho hợp lý khi chỉ rảnh ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 5)),
                " và tránh ", ("REFUSED", pick("fit", "REFUSED", i + 4)),
                ", chưa muốn nói chuyện người thật đâu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "schedule", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Chia giờ học hàng tuần thế nào nếu mình có khoảng ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 4)),
                " cho ngôn ngữ ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 5)),
                " mà không học ", ("REFUSED", pick("fit", "REFUSED", i + 5)), "?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "schedule", fid, segs, acc))
    add_family("schedule", "fit", 2, rows)

    # schedule_dev_1: Busy learner routine & weekly calendar allocation
    rows = []
    for i in range(6):
        fid = "schedule_dev_1"
        acc = accented_flag("dev", i)
        if i == 5:
            segs = [
                "Mình khá bận công việc nên nhờ bố trí thời khóa biểu chia buổi gọn gàng trong tuần nha."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "schedule", fid, segs, acc))
        elif i == 3:
            segs = [
                "Bố trí lịch học hằng tuần giúp mình khi chỉ rảnh ", ("AVAILABILITY", pick("dev", "AVAILABILITY", i)),
                " theo dạng ", ("MODE", pick("dev", "MODE", i)),
                ", đừng kết nối người thật vội nhé.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "schedule", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Vì quỹ thời gian ", ("AVAILABILITY", pick("dev", "AVAILABILITY", i)),
                " khá eo hẹp, bạn phân bổ thời khóa biểu cho hình thức ", ("MODE", pick("dev", "MODE", i)),
                " và bỏ qua ", ("REFUSED", pick("dev", "REFUSED", i)),
                " để kịp ôn phần còn thiếu ", ("MISSING_SKILL", pick("dev", "MISSING_SKILL", i)), ".",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "schedule", fid, segs, acc,
                    is_ambiguity_control=(i == 1),
                )
            )
    add_family("schedule", "dev", 1, rows)

    # schedule_test_1: Weekly study-block planner
    rows = []
    for i in range(6):
        fid = "schedule_test_1"
        acc = accented_flag("test", i)
        if i == 5:
            segs = [
                "Phiền tạo thời khóa biểu phân bổ các buổi học hàng tuần sao cho đều đặn dễ duy trì nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "schedule", fid, segs, acc))
        elif i == 2:
            segs = [
                "Sắp xếp khung giờ học mỗi tuần cho mình khi có khoảng ", ("AVAILABILITY", pick("test", "AVAILABILITY", i)),
                " với chế độ ", ("MODE", pick("test", "MODE", i)),
                ", đừng gọi điện tư vấn viên cho mình nhé.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "schedule", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Lập lịch học chi tiết trong tuần theo khung giờ ", ("AVAILABILITY", pick("test", "AVAILABILITY", i)),
                ", ưu tiên hình thức ", ("MODE", pick("test", "MODE", i)),
                ", tránh ", ("REFUSED", pick("test", "REFUSED", i)),
                " để bù phần còn thiếu ", ("MISSING_SKILL", pick("test", "MISSING_SKILL", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "schedule", fid, segs, acc))
    add_family("schedule", "test", 1, rows)

    # =========================================================================
    # 8. HANDOFF (2 FIT, 1 DEV, 1 TEST)
    # =========================================================================
    # handoff_fit_1: Direct escalation to live advisor / support staff
    rows = []
    no_slot_h1 = [
        "Chuyển máy cho mình gặp tư vấn viên trực tiếp ngay lúc này nhé.",
        "Nhờ bạn kết nối giúp tôi sang nhân viên hỗ trợ là người thật nha.",
        "Tôi muốn được chuyển trực tiếp cho chuyên viên tư vấn trao đổi thêm.",
    ]
    for i in range(8):
        fid = "handoff_fit_1"
        acc = accented_flag("fit", i)
        if i < 3:
            segs = [no_slot_h1[i]]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "handoff", fid, segs, acc))
        else:
            segs = [
                "Kết nối mình gặp tư vấn viên trực tiếp nhé, hiện là ",
                ("BACKGROUND", pick("fit", "BACKGROUND", i + 2)),
                " đang hướng tới ", ("GOAL", pick("fit", "GOAL", i + 2)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "handoff", fid, segs, acc))
    add_family("handoff", "fit", 1, rows)

    # handoff_fit_2: Callback / live human specialist request
    rows = []
    no_slot_h2 = [
        "Cho tôi nói chuyện trực tiếp với người thật để trao đổi kỹ hơn được không?",
        "Phiền nhân viên tư vấn gọi điện lại hỗ trợ trực tiếp cho mình nha.",
        "Mình cần gặp chuyên viên hỗ trợ trực tuyến thay vì nhắn tự động nữa.",
    ]
    for i in range(8):
        fid = "handoff_fit_2"
        acc = accented_flag("fit", i + 2)
        if i < 3:
            segs = [no_slot_h2[i]]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "handoff", fid, segs, acc))
        else:
            segs = [
                "Nhờ chuyên viên hỗ trợ gọi lại tư vấn về ngành ",
                ("BRANCH", pick("fit", "BRANCH", i + 3)),
                ", mình rảnh ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 3)),
                " để trao đổi với người thật.",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "handoff", fid, segs, acc))
    add_family("handoff", "fit", 2, rows)

    # handoff_dev_1: Complex case human escalation
    rows = []
    for i in range(6):
        fid = "handoff_dev_1"
        acc = accented_flag("dev", i + 1)
        if i == 0:
            segs = [
                "Tình huống của mình hơi phức tạp nên muốn gặp tư vấn viên trao đổi trực tiếp nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "handoff", fid, segs, acc))
        elif i == 1:
            segs = [
                "Bạn chuyển cuộc hội thoại này cho nhân viên hỗ trợ là người thật giúp em nha."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "handoff", fid, segs, acc))
        elif i % 2 == 0:
            segs = [
                "Trường hợp của mình hơi đặc thù vì xuất thân ",
                ("BACKGROUND", pick("dev", "BACKGROUND", i)),
                ", nhờ chuyển sang tư vấn viên để hỏi về vị trí ",
                ("GOAL", pick("dev", "GOAL", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "handoff", fid, segs, acc))
        else:
            segs = [
                "Mình muốn chuyên viên gọi điện tư vấn trực tiếp mảng ",
                ("BRANCH", pick("dev", "BRANCH", i)),
                " vào khung giờ ", ("AVAILABILITY", pick("dev", "AVAILABILITY", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "handoff", fid, segs, acc))
    add_family("handoff", "dev", 1, rows)

    # handoff_test_1: Direct human specialist handoff
    rows = []
    for i in range(6):
        fid = "handoff_test_1"
        acc = accented_flag("test", i + 1)
        if i == 0:
            segs = [
                "Phiền kết nối tôi sang nhân viên tư vấn là người thật để nói chuyện trực tiếp nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "handoff", fid, segs, acc))
        elif i == 1:
            segs = [
                "Mình cần chuyên viên hỗ trợ gọi điện trao đổi trực tiếp cho dễ thống nhất hơn."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "handoff", fid, segs, acc))
        elif i % 2 == 0:
            segs = [
                "Xin chuyển máy gặp tư vấn viên trực tiếp vì mình đang là ",
                ("BACKGROUND", pick("test", "BACKGROUND", i)),
                " và quan tâm mục tiêu ", ("GOAL", pick("test", "GOAL", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "handoff", fid, segs, acc))
        else:
            segs = [
                "Hãy kết nối người thật gọi lại hỗ trợ lĩnh vực ",
                ("BRANCH", pick("test", "BRANCH", i)),
                ", tôi rảnh ", ("AVAILABILITY", pick("test", "AVAILABILITY", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "handoff", fid, segs, acc))
    add_family("handoff", "test", 1, rows)

    # =========================================================================
    # 9. SOCIAL (2 FIT, 1 DEV, 1 TEST) — ALL NO-SLOT
    # =========================================================================
    social_fit_1_texts = [
        "Xin chào trợ lý, chúc bạn hôm nay làm việc thật hiệu quả nhé.",
        "Chào buổi sáng nhé, rất vui khi được bắt đầu trò chuyện cùng bạn.",
        "Alo chào bạn nha, hôm nay trợ lý có thấy tinh thần thật vui vẻ không?",
        "Chào người bạn mới, mong buổi trò chuyện hôm nay thật suôn sẻ và dễ chịu.",
        "Xin gửi lời chào buổi chiều, chúc hệ thống lúc nào cũng chạy mượt mà.",
        "Hello chào trợ lý nha, lâu rồi mới quay lại ghé thăm góc học tập này.",
        "Chào buổi tối nhé, hy vọng bạn vẫn tràn đầy năng lượng tích cực.",
        "Chào bạn nhé, chúc một ngày đầu tuần thật nhiều niềm vui và thuận lợi.",
    ]
    add_family(
        "social", "fit", 1,
        [
            build_row(
                f"social_fit_1_v{i+1:02d}", "fit", "social", "social_fit_1",
                [txt], accented_flag("fit", i),
            )
            for i, txt in enumerate(social_fit_1_texts)
        ],
    )

    social_fit_2_texts = [
        "Cảm ơn bạn đã hỗ trợ nhiệt tình suốt nãy giờ nha.",
        "Tuyệt vời quá, cảm ơn trợ lý nhiều lắm vì thái độ cực kỳ dễ mến.",
        "Ok mình nắm được hết rồi, cảm ơn bạn và hẹn gặp lại lần sau nhé.",
        "Tạm biệt trợ lý nhé, chúc buổi tối thật thư giãn và bình an.",
        "Rất cảm ơn sự đồng hành chu đáo của bạn hôm nay, tạm biệt nha.",
        "Chân thành cảm ơn nhé, có dịp rảnh mình sẽ quay lại trò chuyện tiếp.",
        "Cảm ơn nhiều nha, chúc bạn cuối tuần nghỉ ngơi thật thoải mái.",
        "Vậy là ổn rồi, cảm ơn bạn đã kiên nhẫn lắng nghe, tạm biệt nhé.",
    ]
    add_family(
        "social", "fit", 2,
        [
            build_row(
                f"social_fit_2_v{i+1:02d}", "fit", "social", "social_fit_2",
                [txt], accented_flag("fit", i + 1),
            )
            for i, txt in enumerate(social_fit_2_texts)
        ],
    )

    social_dev_1_texts = [
        "Rất vui được gặp lại trợ lý hôm nay, chúc mọi chuyện thật suôn sẻ nhé.",
        "Cảm ơn phản hồi siêu nhanh của bạn nha, thật sự rất đáng quý luôn.",
        "Chào buổi trưa nhé, mong ngày mới hôm nay trôi qua thật nhẹ nhàng.",
        "Hẹn gặp lại vào dịp cuối tuần tới nha, tạm biệt và chúc ngủ ngon.",
        "Đa tạ trợ lý nhiều nhé, trò chuyện xong thấy tâm trạng vui hẳn ra.",
        "Chúc buổi chiều đầy ắp tiếng cười, cảm ơn bạn vì sự nhiệt tình nha.",
    ]
    add_family(
        "social", "dev", 1,
        [
            build_row(
                f"social_dev_1_v{i+1:02d}", "dev", "social", "social_dev_1",
                [txt], accented_flag("dev", i),
            )
            for i, txt in enumerate(social_dev_1_texts)
        ],
    )

    social_test_1_texts = [
        "Gửi lời chào trân trọng tới trợ lý, rất hân hạnh được trò chuyện nha.",
        "Mình xin cảm ơn nhiều vì những chia sẻ thân thiện vừa rồi nhé.",
        "Tạm biệt nhé, chúc bạn giữ vững phong độ và luôn thật vui tươi.",
        "Chào ngày mới rực rỡ nha, cảm ơn trợ lý đã đón tiếp thật chu đáo.",
        "Rất hài lòng với cuộc trò chuyện vừa nãy, xin cảm ơn và hẹn sớm gặp lại.",
        "Chúc một buổi tối thật êm đềm nhé, cảm ơn bạn đã luôn đồng hành.",
    ]
    add_family(
        "social", "test", 1,
        [
            build_row(
                f"social_test_1_v{i+1:02d}", "test", "social", "social_test_1",
                [txt], accented_flag("test", i),
            )
            for i, txt in enumerate(social_test_1_texts)
        ],
    )

    # =========================================================================
    # 10. CLARIFY (2 FIT, 1 DEV, 1 TEST)
    # =========================================================================
    # clarify_fit_1: Confusion & simpler re-explanation
    rows = []
    clarify_f1_noslot = [
        "Mình chưa hiểu rõ chỗ bạn vừa nói lắm, giải thích lại đơn giản hơn được không?",
        "Đoạn trên hơi khó hiểu quá, bạn nói lại dễ nắm hơn giúp em với nhé.",
        "Ý bạn vừa nêu nghĩa là sao vậy, mình đọc vẫn còn hơi rối chưa hiểu.",
    ]
    for i in range(8):
        fid = "clarify_fit_1"
        acc = accented_flag("fit", i)
        if i < 3:
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "clarify", fid,
                    [clarify_f1_noslot[i]], acc,
                )
            )
        elif i == 7:
            segs = [
                "Chỗ còn thiếu ", ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i)),
                " mình chưa hiểu rõ lắm, giải thích đơn giản lại nhé, không cần gặp tư vấn viên.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "clarify", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Mình chưa hiểu ý bạn khi nói yếu phần ",
                ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i)),
                " đối với trình độ ", ("LEVEL", pick("fit", "LEVEL", i)),
                ", giải thích lại dễ hiểu hơn được không?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "clarify", fid, segs, acc))
    add_family("clarify", "fit", 1, rows)

    # clarify_fit_2: Confirmation & term clarification
    rows = []
    clarify_f2_noslot = [
        "Làm rõ giúp mình ý vừa rồi nhé, xác nhận lại xem mình hiểu đúng chưa?",
        "Câu trước bạn viết hơi tắt nên khó hiểu, giải thích nghĩa là sao vậy?",
        "Xác nhận lại giúp em xem câu vừa rồi bạn đang ám chỉ bước nào thế?",
    ]
    for i in range(8):
        fid = "clarify_fit_2"
        acc = accented_flag("fit", i + 1)
        if i < 3:
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "clarify", fid,
                    [clarify_f2_noslot[i]], acc,
                )
            )
        elif i == 6:
            segs = [
                "Làm rõ lại khái niệm mảng ", ("BRANCH", pick("fit", "BRANCH", i + 2)),
                " giúp mình nhé, chưa cần nhân viên hỗ trợ giải đáp đâu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "clarify", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Xác nhận lại giúp mình ý nghĩa trong lĩnh vực ",
                ("BRANCH", pick("fit", "BRANCH", i + 1)),
                " dùng ngôn ngữ ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 1)),
                " ở đoạn vừa rồi nghĩa là sao nhỉ?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "clarify", fid, segs, acc))
    add_family("clarify", "fit", 2, rows)

    # clarify_dev_1: Paraphrase comprehension check
    rows = []
    for i in range(6):
        fid = "clarify_dev_1"
        acc = accented_flag("dev", i + 2)
        if i == 0:
            segs = [
                "Phản hồi vừa nãy hơi khó hiểu, bạn diễn đạt lại theo cách ngắn gọn dễ hiểu hơn nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "clarify", fid, segs, acc))
        elif i == 1:
            segs = [
                "Xin xác nhận lại ý vừa nói giúp mình vì đọc xong vẫn thấy chưa rõ nghĩa lắm."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "clarify", fid, segs, acc))
        elif i == 4:
            segs = [
                "Ý bạn nói cần bổ sung ", ("MISSING_SKILL", pick("dev", "MISSING_SKILL", i)),
                " nghĩa là sao, làm rõ giúp nhé, chưa cần gặp tư vấn viên đâu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "clarify", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Đoạn giải thích về mảng ", ("BRANCH", pick("dev", "BRANCH", i)),
                " cho trình độ ", ("LEVEL", pick("dev", "LEVEL", i)),
                " hơi khó hiểu, bạn làm rõ nghĩa lại giùm mình nhé.",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "clarify", fid, segs, acc))
    add_family("clarify", "dev", 1, rows)

    # clarify_test_1: Ambiguity & meaning verification
    rows = []
    for i in range(6):
        fid = "clarify_test_1"
        acc = accented_flag("test", i + 2)
        if i == 0:
            segs = [
                "Mình vẫn còn mơ hồ câu vừa nhắc, phiền bạn giải thích làm rõ nghĩa giúp nhé."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "clarify", fid, segs, acc))
        elif i == 1:
            segs = [
                "Chỗ vừa trả lời em chưa hiểu ý lắm, xác nhận lại bằng cách nói đơn giản hơn được không?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "clarify", fid, segs, acc))
        elif i == 4:
            segs = [
                "Chưa hiểu rõ đoạn nhắc còn thiếu ", ("MISSING_SKILL", pick("test", "MISSING_SKILL", i)),
                ", giải thích lại dễ hiểu giúp tôi, không cần người thật tư vấn lúc này.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "clarify", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Phiền làm rõ lại ý bạn ở phần mảng ", ("BRANCH", pick("test", "BRANCH", i)),
                " dành cho trình độ ", ("LEVEL", pick("test", "LEVEL", i)),
                " vì đọc qua mình vẫn chưa hiểu hẳn.",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "clarify", fid, segs, acc))
    add_family("clarify", "test", 1, rows)

    # =========================================================================
    # 11. OUT_OF_SCOPE (2 FIT, 1 DEV, 1 TEST) — ALL NO-SLOT + AMBIGUITY CONTROLS
    # =========================================================================
    oos_fit_1_specs = [
        ("Dự báo thời tiết Hà Nội ngày mai có mưa to hay nắng gắt không vậy?", False),
        ("Chỉ giúp mình công thức nấu món phở bò tái lăn chuẩn vị tại nhà nhé.", False),
        ("Cho xem lịch thi đấu bóng đá cúp châu Âu rạng sáng mai với bạn ơi.", True),
        ("Đặt giúp tôi hai vé xem phim chiếu rạp suất tối nay ở quận 1 nha.", False),
        ("Tìm quán ăn hải sản ngon bổ rẻ gần bãi biển Nha Trang giúp mình.", True),
        ("So sánh điện thoại iPhone đời mới với dòng Samsung chụp ảnh cái nào đẹp hơn?", True),
        ("Xem giúp chi tiết chuyến bay từ Sài Gòn đi Đà Nẵng hãng nào rẻ nhất.", True),
        ("Khách sạn gần trung tâm Hội An tối nay còn phòng trống giá mềm không?", False),
    ]
    add_family(
        "out_of_scope", "fit", 1,
        [
            build_row(
                f"out_of_scope_fit_1_v{i+1:02d}", "fit", "out_of_scope",
                "out_of_scope_fit_1", [txt], accented_flag("fit", i),
                is_ambiguity_control=amb,
            )
            for i, (txt, amb) in enumerate(oos_fit_1_specs)
        ],
    )

    oos_fit_2_specs = [
        ("Tư vấn mua xe máy tay ga tiết kiệm xăng tầm bốn mươi triệu giúp tôi.", True),
        ("Gợi ý lộ trình du lịch Đà Lạt ba ngày hai đêm ăn chơi hết chỗ nào vui?", True),
        ("Cách điều chỉnh nhiệt độ điều hòa phòng ngủ ban đêm cho đỡ tốn điện.", True),
        ("Uống thuốc gì trị cảm cúm sổ mũi nhẹ cho nhanh khỏi vậy bạn?", False),
        ("Giá cổ phiếu ngân hàng và thị trường vàng miếng hôm nay biến động sao?", False),
        ("Cửa hàng thú cưng nào bán hạt dinh dưỡng cho mèo con uy tín nhỉ?", False),
        ("Hướng dẫn sửa vòi nước rửa bát bị rỉ và thay bóng đèn bếp tại nhà.", False),
        ("Gửi giúp lời bài hát nhạc trẻ đang thịnh hành tuần này để mình hát karaoke.", False),
    ]
    add_family(
        "out_of_scope", "fit", 2,
        [
            build_row(
                f"out_of_scope_fit_2_v{i+1:02d}", "fit", "out_of_scope",
                "out_of_scope_fit_2", [txt], accented_flag("fit", i + 2),
                is_ambiguity_control=amb,
            )
            for i, (txt, amb) in enumerate(oos_fit_2_specs)
        ],
    )

    oos_dev_1_specs = [
        ("Thời tiết cuối tuần ở Huế có thuận lợi để đi dã ngoại ngoài trời không?", False),
        ("Mách tôi cách nấu bún bò thơm ngon đậm đà đãi cả gia đình chủ nhật này.", False),
        ("Kiểm tra lịch chiếu phim hành động cuối tuần tại rạp gần nhà giúp nhé.", True),
        ("Đặt vé tàu hỏa giường nằm ra Vinh tối thứ sáu hết bao nhiêu tiền vậy?", False),
        ("Sửa cục phát wifi gia đình nhấp nháy đèn đỏ mất mạng bằng cách nào?", False),
        ("So sánh hai mẫu máy ảnh du lịch gọn nhẹ cho người hay đi phượt.", True),
    ]
    add_family(
        "out_of_scope", "dev", 1,
        [
            build_row(
                f"out_of_scope_dev_1_v{i+1:02d}", "dev", "out_of_scope",
                "out_of_scope_dev_1", [txt], accented_flag("dev", i),
                is_ambiguity_control=amb,
            )
            for i, (txt, amb) in enumerate(oos_dev_1_specs)
        ],
    )

    oos_test_1_specs = [
        ("Hôm nay giá vàng nhẫn trơn và tỷ giá ngoại tệ tăng hay giảm rồi bạn?", False),
        ("Giúp tôi đặt vé máy bay khứ hồi đi Phú Quốc tháng tới giá tiết kiệm.", False),
        ("So sánh nồi chiên không dầu hai hãng đồ gia dụng loại nào bền hơn?", True),
        ("Làm sao tự sửa vòi nước nhà tắm bị rỉ rả suốt đêm không cần gọi thợ?", False),
        ("Cập nhật lịch thi đấu bóng đá ngoại hạng Anh cuối tuần này giúp với.", True),
        ("Bị đau đầu sổ mũi thì nên uống loại thuốc cảm cúm nào ngoài tiệm thuốc?", True),
    ]
    add_family(
        "out_of_scope", "test", 1,
        [
            build_row(
                f"out_of_scope_test_1_v{i+1:02d}", "test", "out_of_scope",
                "out_of_scope_test_1", [txt], accented_flag("test", i),
                is_ambiguity_control=amb,
            )
            for i, (txt, amb) in enumerate(oos_test_1_specs)
        ],
    )

    return families


def split_whole_families(families):
    splits = {"fit": [], "dev": [], "test": []}
    for fam_id in sorted(families):
        fam = families[fam_id]
        splits[fam["split"]].extend(fam["rows"])
    return splits["fit"], splits["dev"], splits["test"]


def run_preflight(families, fit_rows, dev_rows, test_rows):
    violations = []

    # 1. Family counts, disjointness, and variant bounds
    by_intent_split = collections.defaultdict(lambda: collections.defaultdict(list))
    seen_family_splits = {}
    for fam_id, fam in families.items():
        intent = fam["intent"]
        split = fam["split"]
        rows = fam["rows"]
        if fam_id in seen_family_splits and seen_family_splits[fam_id] != split:
            violations.append(f"cross_split_family:{fam_id}")
        seen_family_splits[fam_id] = split
        by_intent_split[intent][split].append(fam_id)
        if not (MIN_VARIANTS_PER_FAMILY <= len(rows) <= MAX_VARIANTS_PER_FAMILY):
            violations.append(
                f"family_variant_count_out_of_range:{fam_id}:{len(rows)}"
            )
        for row in rows:
            if row["family_id"] != fam_id or row["split"] != split or row["intent"] != intent:
                violations.append(f"row_family_mismatch:{row['id']}")

    for intent in INTENT_LABELS:
        n_fit = len(by_intent_split[intent]["fit"])
        n_dev = len(by_intent_split[intent]["dev"])
        n_test = len(by_intent_split[intent]["test"])
        if n_fit < 2 or n_dev < 1 or n_test < 1:
            violations.append(
                f"insufficient_families:{intent}:fit={n_fit},dev={n_dev},test={n_test}"
            )

    all_rows = fit_rows + dev_rows + test_rows
    slot_set = set(SLOT_LABELS)
    intent_set = set(INTENT_LABELS)

    # 2. Intent & slot coverage per split + span integrity
    invalid_spans = []
    for split_name, s_rows in [("fit", fit_rows), ("dev", dev_rows), ("test", test_rows)]:
        intents_present = {r["intent"] for r in s_rows}
        slots_present = {s["label"] for r in s_rows for s in r["spans"]}
        if intents_present != intent_set:
            missing = sorted(intent_set - intents_present)
            violations.append(f"missing_intents:{split_name}:{missing}")
        if slots_present != slot_set:
            missing = sorted(slot_set - slots_present)
            violations.append(f"missing_slots:{split_name}:{missing}")

    for row in all_rows:
        if row["intent"] not in intent_set:
            violations.append(f"unknown_intent:{row['id']}:{row['intent']}")
        text = row["text"]
        tokens = tokenize_with_offsets(text)
        tok_starts = {t[2] for t in tokens}
        tok_ends = {t[3] for t in tokens}
        prev_end = -1
        for sp in row["spans"]:
            st, en, lab, s_txt = sp["start"], sp["end"], sp["label"], sp["text"]
            bad = None
            if lab not in slot_set:
                bad = f"bad_label:{lab}"
            elif not (0 <= st < en <= len(text)):
                bad = f"bad_bounds:{st}:{en}:{len(text)}"
            elif text[st:en] != s_txt:
                bad = f"text_mismatch:{text[st:en]!r}!={s_txt!r}"
            elif s_txt != s_txt.strip() or not s_txt:
                bad = "whitespace_or_empty_span"
            elif st < prev_end:
                bad = f"overlapping_span:{st}<{prev_end}"
            elif st not in tok_starts or en not in tok_ends:
                bad = f"token_boundary_mismatch:{st}:{en}"
            if bad:
                invalid_spans.append({"row_id": row["id"], "reason": bad})
            prev_end = en

    if invalid_spans:
        violations.append(f"invalid_spans_count:{len(invalid_spans)}")

    # 3. Exact normalized Unicode & accent-folded duplicates
    seen_unicode = collections.defaultdict(list)
    seen_folded = collections.defaultdict(list)
    for row in all_rows:
        seen_unicode[norm_unicode(row["text"])].append((row["split"], row["id"], row["family_id"]))
        seen_folded[norm_folded(row["text"])].append((row["split"], row["id"], row["family_id"]))

    exact_unicode_dups = [
        {"norm_text": k, "occurrences": v}
        for k, v in seen_unicode.items()
        if len(v) > 1
    ]
    exact_folded_dups = [
        {"folded_text": k, "occurrences": v}
        for k, v in seen_folded.items()
        if len(v) > 1
    ]
    if exact_unicode_dups:
        violations.append(f"exact_unicode_duplicates:{len(exact_unicode_dups)}")
    if exact_folded_dups:
        violations.append(f"exact_folded_duplicates:{len(exact_folded_dups)}")

    # 4. Cross-split near-duplicate character 3-gram Jaccard check (threshold 0.8)
    grams_u = {r["id"]: char_ngrams(norm_unicode(r["text"]), 3) for r in all_rows}
    grams_f = {r["id"]: char_ngrams(norm_folded(r["text"]), 3) for r in all_rows}

    split_pairs = [
        ("fit", "dev", fit_rows, dev_rows),
        ("fit", "test", fit_rows, test_rows),
        ("dev", "test", dev_rows, test_rows),
    ]
    near_dups = []
    max_j_u = 0.0
    max_j_f = 0.0
    top_pairs = []

    for s_a, s_b, rows_a, rows_b in split_pairs:
        for ra in rows_a:
            ga_u = grams_u[ra["id"]]
            ga_f = grams_f[ra["id"]]
            for rb in rows_b:
                ju = jaccard(ga_u, grams_u[rb["id"]])
                jf = jaccard(ga_f, grams_f[rb["id"]])
                if ju > max_j_u:
                    max_j_u = ju
                if jf > max_j_f:
                    max_j_f = jf
                best_j = max(ju, jf)
                if len(top_pairs) < 5 or best_j > top_pairs[-1]["max_jaccard"]:
                    top_pairs.append(
                        {
                            "pair": f"{s_a}_vs_{s_b}",
                            "id_a": ra["id"],
                            "id_b": rb["id"],
                            "jaccard_unicode": round(ju, 4),
                            "jaccard_folded": round(jf, 4),
                            "max_jaccard": round(best_j, 4),
                        }
                    )
                    top_pairs.sort(key=lambda x: x["max_jaccard"], reverse=True)
                    top_pairs = top_pairs[:5]
                if ju >= JACCARD_THRESHOLD or jf >= JACCARD_THRESHOLD:
                    near_dups.append(
                        {
                            "pair": f"{s_a}_vs_{s_b}",
                            "id_a": ra["id"],
                            "id_b": rb["id"],
                            "jaccard_unicode": round(ju, 4),
                            "jaccard_folded": round(jf, 4),
                        }
                    )

    if near_dups:
        violations.append(f"cross_split_near_duplicates:{len(near_dups)}")

    return {
        "passed": len(violations) == 0,
        "violations": violations,
        "invalid_spans_count": len(invalid_spans),
        "invalid_spans_sample": invalid_spans[:10],
        "exact_unicode_duplicate_count": len(exact_unicode_dups),
        "exact_folded_duplicate_count": len(exact_folded_dups),
        "cross_split_near_duplicate_count": len(near_dups),
        "near_duplicates_sample": near_dups[:10],
        "jaccard_threshold": JACCARD_THRESHOLD,
        "max_cross_split_jaccard_unicode": round(max_j_u, 4),
        "max_cross_split_jaccard_folded": round(max_j_f, 4),
        "closest_cross_split_pairs": top_pairs,
    }


# =============================================================================
# INTENT CLASSIFICATION: BASELINE (WORD UNIGRAM NB) + MAIN (NGRAM LINEAR)
# =============================================================================


class WordUnigramNB:
    """FIT-only baseline: raw lowercase word unigram Multinomial Naive Bayes."""

    def __init__(self, alpha=1.0):
        self.alpha = alpha
        self.labels = list(INTENT_LABELS)
        self.class_log_prior = {}
        self.word_counts = {}
        self.total_words = {}
        self.vocab = set()

    def _tokens(self, text):
        return WORD_ONLY_RE.findall(unicodedata.normalize("NFKC", text).lower())

    def fit(self, fit_rows):
        n_docs = len(fit_rows)
        n_cls = len(self.labels)
        doc_counts = collections.Counter()
        self.word_counts = {lab: collections.Counter() for lab in self.labels}
        self.total_words = {lab: 0 for lab in self.labels}
        self.vocab = set()

        for row in fit_rows:
            lab = row["intent"]
            doc_counts[lab] += 1
            toks = self._tokens(row["text"])
            self.word_counts[lab].update(toks)
            self.total_words[lab] += len(toks)
            self.vocab.update(toks)

        for lab in self.labels:
            self.class_log_prior[lab] = math.log((doc_counts[lab] + 1.0) / (n_docs + n_cls))
        return self

    def predict_one(self, text):
        toks = self._tokens(text)
        v_size = max(1, len(self.vocab))
        best_lab = self.labels[0]
        best_score = -1e18
        for lab in self.labels:
            denom = self.total_words[lab] + self.alpha * v_size
            wc = self.word_counts[lab]
            score = self.class_log_prior[lab]
            for tok in toks:
                if tok in self.vocab:
                    score += math.log((wc.get(tok, 0) + self.alpha) / denom)
            if score > best_score:
                best_score = score
                best_lab = lab
        return best_lab

    def predict(self, rows):
        return [self.predict_one(r["text"]) for r in rows]


class NgramLinearIntentClassifier:
    """
    FIT-only L2-regularized Multinomial Logistic Regression over
    word n-grams (raw + accent-folded), skip-bigrams, character n-grams,
    and FIT-only OOV density bucket.
    """

    def __init__(
        self,
        l2=0.003,
        char_ns=(3, 4),
        char_weight=0.55,
        bigram_weight=1.35,
        use_trigrams=False,
        epochs=110,
        lr=1.1,
        momentum=0.7,
    ):
        self.l2 = l2
        self.char_ns = tuple(char_ns)
        self.char_weight = char_weight
        self.bigram_weight = bigram_weight
        self.use_trigrams = use_trigrams
        self.epochs = epochs
        self.lr = lr
        self.momentum = momentum
        self.labels = list(INTENT_LABELS)
        self.label_to_id = {lab: idx for idx, lab in enumerate(self.labels)}
        self.fit_word_vocab = set()
        self.feat_to_id = {}
        self.id_to_feat = []
        self.idf = []
        self.bias_id = 0
        self.weights = []

    def _raw_features(self, text, include_oov=True):
        feats = collections.defaultdict(float)
        toks = tokenize_with_offsets(text)
        raw_words = [t[0].lower() for t in toks if not PUNCT_RE.match(t[0])]
        fold_words = [t[1] for t in toks if not PUNCT_RE.match(t[0])]

        for w in fold_words:
            feats[f"fw1:{w}"] += 1.0
        for w in raw_words:
            feats[f"rw1:{w}"] += 0.45

        n_w = len(fold_words)
        for i in range(n_w - 1):
            feats[f"fw2:{fold_words[i]}|{fold_words[i+1]}"] += self.bigram_weight
        if self.use_trigrams:
            for i in range(n_w - 2):
                feats[
                    f"fw3:{fold_words[i]}|{fold_words[i+1]}|{fold_words[i+2]}"
                ] += 1.0
        for i in range(n_w - 2):
            feats[f"fskip:{fold_words[i]}|{fold_words[i+2]}"] += 0.55

        folded_str = f"^{norm_folded(text)}$"
        s_len = len(folded_str)
        for cn in self.char_ns:
            if s_len >= cn:
                for i in range(s_len - cn + 1):
                    feats[f"c{cn}:{folded_str[i:i+cn]}"] += self.char_weight

        if include_oov and self.fit_word_vocab:
            oov = sum(1 for w in fold_words if w not in self.fit_word_vocab)
            bucket = min(5, int((oov / max(1, n_w)) * 5.0))
            feats[f"oov_b:{bucket}"] = 0.9

        return feats

    def _vectorize(self, feats):
        vec = []
        norm_sq = 0.0
        for fname, val in feats.items():
            fid = self.feat_to_id.get(fname)
            if fid is not None and fid != self.bias_id:
                weighted = (1.0 + math.log(val)) * self.idf[fid] if val > 0.0 else 0.0
                vec.append((fid, weighted))
                norm_sq += weighted * weighted
        if norm_sq > 0.0:
            inv_norm = 1.0 / math.sqrt(norm_sq)
            vec = [(fid, w * inv_norm) for fid, w in vec]
        vec.append((self.bias_id, 1.0))
        return vec

    def fit(self, fit_rows):
        n_docs = len(fit_rows)
        self.fit_word_vocab = set()
        for row in fit_rows:
            for t in tokenize_with_offsets(row["text"]):
                if not PUNCT_RE.match(t[0]):
                    self.fit_word_vocab.add(t[1])

        raw_list = [self._raw_features(r["text"], include_oov=False) for r in fit_rows]
        # Leave-one-row-out OOV bucket estimation strictly within FIT
        word_df = collections.Counter()
        row_word_sets = []
        for row in fit_rows:
            ws = {t[1] for t in tokenize_with_offsets(row["text"]) if not PUNCT_RE.match(t[0])}
            row_word_sets.append(ws)
            word_df.update(ws)
        for idx, row in enumerate(fit_rows):
            toks = [t[1] for t in tokenize_with_offsets(row["text"]) if not PUNCT_RE.match(t[0])]
            oov = sum(1 for w in toks if word_df[w] <= 1)
            bucket = min(5, int((oov / max(1, len(toks))) * 5.0))
            raw_list[idx][f"oov_b:{bucket}"] = 0.9

        df = collections.Counter()
        for feats in raw_list:
            df.update(feats.keys())

        self.id_to_feat = ["__BIAS__"] + sorted(df.keys())
        self.feat_to_id = {f: i for i, f in enumerate(self.id_to_feat)}
        self.bias_id = 0
        self.idf = [1.0] + [
            math.log((1.0 + n_docs) / (1.0 + df[f])) + 1.0
            for f in self.id_to_feat[1:]
        ]

        x_fit = [self._vectorize(feats) for feats in raw_list]
        y_fit = [self.label_to_id[r["intent"]] for r in fit_rows]

        n_cls = len(self.labels)
        n_feat = len(self.id_to_feat)
        weights = [[0.0] * n_feat for _ in range(n_cls)]
        velocity = [[0.0] * n_feat for _ in range(n_cls)]
        inv_n = 1.0 / max(1, n_docs)

        for _ in range(self.epochs):
            grad = [[0.0] * n_feat for _ in range(n_cls)]
            for x_vec, y_true in zip(x_fit, y_fit):
                logits = []
                for c in range(n_cls):
                    wc = weights[c]
                    s = 0.0
                    for fid, val in x_vec:
                        s += wc[fid] * val
                    logits.append(s)
                m = max(logits)
                exps = [math.exp(z - m) for z in logits]
                z_sum = sum(exps)
                for c in range(n_cls):
                    diff = (exps[c] / z_sum - (1.0 if c == y_true else 0.0)) * inv_n
                    gc = grad[c]
                    for fid, val in x_vec:
                        gc[fid] += diff * val

            for c in range(n_cls):
                wc = weights[c]
                vc = velocity[c]
                gc = grad[c]
                # Bias update without L2
                vc[0] = self.momentum * vc[0] + gc[0]
                wc[0] -= self.lr * vc[0]
                for fid in range(1, n_feat):
                    g_reg = gc[fid] + self.l2 * wc[fid]
                    v_new = self.momentum * vc[fid] + g_reg
                    vc[fid] = v_new
                    wc[fid] -= self.lr * v_new

        self.weights = weights
        return self

    def predict_one(self, text):
        x_vec = self._vectorize(self._raw_features(text, include_oov=True))
        best_c = 0
        best_score = -1e18
        for c, wc in enumerate(self.weights):
            s = 0.0
            for fid, val in x_vec:
                s += wc[fid] * val
            if s > best_score:
                best_score = s
                best_c = c
        return self.labels[best_c]

    def predict(self, rows):
        return [self.predict_one(r["text"]) for r in rows]

    def export_top_weights(self, top_k=12):
        summary = {}
        for c, lab in enumerate(self.labels):
            wc = self.weights[c]
            scored = [
                (self.id_to_feat[fid], round(wc[fid], 4))
                for fid in range(1, len(wc))
                if abs(wc[fid]) >= 1e-4
            ]
            scored.sort(key=lambda item: item[1], reverse=True)
            summary[lab] = {
                "bias": round(wc[0], 4),
                "top_positive": scored[:top_k],
                "top_negative": list(reversed(scored[-top_k:])),
            }
        return summary


# =============================================================================
# SLOT SPAN RECOGNITION: BASELINE (LEXICON ONLY) + MAIN (BIO PERCEPTRON)
# =============================================================================


class LexiconOnlySlotRecognizer:
    """FIT-only exact-match lexicon baseline (zero context, zero test lexicon)."""

    def __init__(self):
        self.phrase_to_label = {}
        self.max_len = 1

    def fit(self, fit_rows):
        counts = collections.defaultdict(collections.Counter)
        for row in fit_rows:
            for sp in row["spans"]:
                toks = tuple(t[1] for t in tokenize_with_offsets(sp["text"]))
                if toks:
                    counts[toks][sp["label"]] += 1
                    if len(toks) > self.max_len:
                        self.max_len = len(toks)
        self.phrase_to_label = {}
        for key, ctr in counts.items():
            best_lab = max(
                SLOT_LABELS,
                key=lambda lab: (ctr.get(lab, 0), -SLOT_LABELS.index(lab)),
            )
            self.phrase_to_label[key] = best_lab
        return self

    def predict_one(self, text):
        tokens = tokenize_with_offsets(text)
        folded = [t[1] for t in tokens]
        n = len(tokens)
        spans = []
        i = 0
        while i < n:
            matched = False
            upper = min(self.max_len, n - i)
            for length in range(upper, 0, -1):
                key = tuple(folded[i : i + length])
                lab = self.phrase_to_label.get(key)
                if lab is not None:
                    spans.append((tokens[i][2], tokens[i + length - 1][3], lab))
                    i += length
                    matched = True
                    break
            if not matched:
                i += 1
        return spans

    def predict(self, rows):
        return [self.predict_one(r["text"]) for r in rows]


BIO_TAGS = (
    ["O"]
    + [f"B-{lab}" for lab in SLOT_LABELS]
    + [f"I-{lab}" for lab in SLOT_LABELS]
)
BIO_TAG_TO_ID = {tag: i for i, tag in enumerate(BIO_TAGS)}
NUM_BIO_TAGS = len(BIO_TAGS)
START_TAG_ID = NUM_BIO_TAGS

LEGAL_PREVS = []
for _tid, _tname in enumerate(BIO_TAGS):
    if _tname == "O" or _tname.startswith("B-"):
        LEGAL_PREVS.append(list(range(NUM_BIO_TAGS)))
    else:
        _slot = _tname[2:]
        LEGAL_PREVS.append([BIO_TAG_TO_ID[f"B-{_slot}"], BIO_TAG_TO_ID[f"I-{_slot}"]])

LEGAL_START_TAGS = [
    tid for tid, tname in enumerate(BIO_TAGS) if tname == "O" or tname.startswith("B-")
]


def gold_bio_tags(tokens, spans):
    tags = [0] * len(tokens)
    for sp in spans:
        st, en, lab = sp["start"], sp["end"], sp["label"]
        first = True
        for idx, (_, _, tst, ten) in enumerate(tokens):
            if tst >= st and ten <= en:
                tags[idx] = BIO_TAG_TO_ID[f"B-{lab}" if first else f"I-{lab}"]
                first = False
    return tags


def decode_bio_to_spans(tokens, tag_ids):
    spans = []
    cur_lab = None
    cur_start = None
    cur_end = None
    for idx, tid in enumerate(tag_ids):
        tname = BIO_TAGS[tid]
        if tname.startswith("B-"):
            if cur_lab is not None:
                spans.append((cur_start, cur_end, cur_lab))
            cur_lab = tname[2:]
            cur_start = tokens[idx][2]
            cur_end = tokens[idx][3]
        elif tname.startswith("I-") and cur_lab == tname[2:]:
            cur_end = tokens[idx][3]
        else:
            if cur_lab is not None:
                spans.append((cur_start, cur_end, cur_lab))
                cur_lab = None
                cur_start = None
                cur_end = None
    if cur_lab is not None:
        spans.append((cur_start, cur_end, cur_lab))
    return spans


def build_fit_lexicon(rows):
    phrase_lex = collections.defaultdict(set)
    tok_lex = collections.defaultdict(set)
    max_len = 1
    for row in rows:
        for sp in row["spans"]:
            lab = sp["label"]
            toks = tuple(t[1] for t in tokenize_with_offsets(sp["text"]))
            if not toks:
                continue
            phrase_lex[toks].add(lab)
            if len(toks) > max_len:
                max_len = len(toks)
            for tk in toks:
                if (len(tk) >= 2 or tk.isdigit()) and tk not in LEX_STOPWORDS and not PUNCT_RE.match(tk):
                    tok_lex[tk].add(lab)
    return dict(phrase_lex), dict(tok_lex), max_len


class BioPerceptronSlotRecognizer:
    """
    FIT-only BIO Averaged Structured Perceptron with legal-transition Viterbi.
    Uses contextual cues, clause-local lookback triggers, token shapes,
    and leave-one-family-out FIT lexicon features (zero test lexicon).
    """

    def __init__(self, epochs=18, o_bonus=0.0, seed=SEED):
        self.epochs = epochs
        self.o_bonus = o_bonus
        self.seed = seed
        self.phrase_lex = {}
        self.tok_lex = {}
        self.max_lex_len = 1
        self.emit_w = {}
        self.trans_w = [[0.0] * NUM_BIO_TAGS for _ in range(NUM_BIO_TAGS + 1)]

    def _extract_sequence_features(self, tokens, phrase_lex, tok_lex, max_lex_len):
        n = len(tokens)
        folded = [t[1] for t in tokens]
        raws = [t[0] for t in tokens]

        # Precompute FIT-only phrase lexicon hits across token positions
        lex_hits = [set() for _ in range(n)]
        for i in range(n):
            upper = min(max_lex_len, n - i)
            for length in range(1, upper + 1):
                labs = phrase_lex.get(tuple(folded[i : i + length]))
                if labs:
                    for lab in labs:
                        if length == 1:
                            lex_hits[i].add(f"lxu:{lab}")
                        else:
                            lex_hits[i].add(f"lxb:{lab}")
                            for k in range(i + 1, i + length):
                                lex_hits[k].add(f"lxi:{lab}")
                            lex_hits[i + length - 1].add(f"lxe:{lab}")

        sent_s = f"{folded[0]}|{folded[1]}" if n >= 2 else (folded[0] if n == 1 else "<EMPTY>")
        sent_e = f"{folded[n-2]}|{folded[n-1]}" if n >= 2 else sent_s

        seq_feats = []
        for i in range(n):
            w0 = folded[i]
            r0 = raws[i]
            p1 = folded[i - 1] if i >= 1 else "<BOS>"
            p2 = folded[i - 2] if i >= 2 else "<BOS>"
            p3 = folded[i - 3] if i >= 3 else "<BOS>"
            n1 = folded[i + 1] if i + 1 < n else "<EOS>"
            n2 = folded[i + 2] if i + 2 < n else "<EOS>"
            n3 = folded[i + 3] if i + 3 < n else "<EOS>"

            feats = [
                "BIAS",
                f"w0:{w0}",
                f"r0:{r0.lower()}",
                f"p1:{p1}",
                f"p2:{p2}",
                f"p3:{p3}",
                f"n1:{n1}",
                f"n2:{n2}",
                f"n3:{n3}",
                f"p21:{p2}|{p1}",
                f"p32:{p3}|{p2}",
                f"p1w:{p1}|{w0}",
                f"wn1:{w0}|{n1}",
                f"n12:{n1}|{n2}",
                f"pn1:{p1}|{n1}",
                f"ss:{sent_s}",
                f"se:{sent_e}",
            ]

            if len(w0) >= 3 and not PUNCT_RE.match(r0):
                feats.append(f"pr2:{w0[:2]}")
                feats.append(f"pr3:{w0[:3]}")
                feats.append(f"sf2:{w0[-2:]}")
                feats.append(f"sf3:{w0[-3:]}")

            if PUNCT_RE.match(r0):
                feats.append("sh:punct")
            if any(ch.isdigit() for ch in w0):
                feats.append("sh:has_dig")
            if w0.isdigit():
                feats.append("sh:all_dig")
            if r0.isupper() and len(r0) >= 2:
                feats.append("sh:upper")
            if "/" in w0:
                feats.append("sh:slash")
            if "-" in w0:
                feats.append("sh:hyphen")
            if TIME_RE.match(w0):
                feats.append("sh:time")
            if p1 in CLAUSE_BREAK_TOKENS:
                feats.append("sh:p1_brk")
            if n1 in CLAUSE_BREAK_TOKENS:
                feats.append("sh:n1_brk")
            if p1.isdigit():
                feats.append("sh:p1_dig")
            if n1.isdigit():
                feats.append("sh:n1_dig")

            # Clause-local lookback triggers (never crossing sentence punctuation)
            for d in range(1, 6):
                j = i - d
                if j < 0 or folded[j] in CLAUSE_BREAK_TOKENS:
                    break
                dist_tag = "nr" if d <= 2 else "md"
                feats.append(f"lb_{dist_tag}:{folded[j]}")
                if j - 1 >= 0 and folded[j - 1] not in CLAUSE_BREAK_TOKENS:
                    feats.append(f"lbb_{dist_tag}:{folded[j-1]}|{folded[j]}")

            # FIT-only lexicon indicator features
            for hit in lex_hits[i]:
                feats.append(hit)
            for lab in tok_lex.get(w0, ()):
                feats.append(f"lxt:{lab}")

            seq_feats.append(feats)
        return seq_feats

    def _viterbi(self, seq_feats, emit_w, trans_w, o_bonus=0.0):
        n = len(seq_feats)
        if n == 0:
            return []

        emit_scores = []
        for feats in seq_feats:
            scores = [0.0] * NUM_BIO_TAGS
            for fname in feats:
                fw = emit_w.get(fname)
                if fw is not None:
                    for t in range(NUM_BIO_TAGS):
                        scores[t] += fw[t]
            if o_bonus != 0.0:
                scores[0] += o_bonus
            emit_scores.append(scores)

        neg_inf = -1e18
        dp_prev = [neg_inf] * NUM_BIO_TAGS
        backpointers = []

        start_tr = trans_w[START_TAG_ID]
        e0 = emit_scores[0]
        for t in LEGAL_START_TAGS:
            dp_prev[t] = start_tr[t] + e0[t]

        for pos in range(1, n):
            dp_cur = [neg_inf] * NUM_BIO_TAGS
            bp_cur = [0] * NUM_BIO_TAGS
            ep = emit_scores[pos]
            for t in range(NUM_BIO_TAGS):
                best_s = neg_inf
                best_p = 0
                et = ep[t]
                for pt in LEGAL_PREVS[t]:
                    cand = dp_prev[pt] + trans_w[pt][t] + et
                    if cand > best_s:
                        best_s = cand
                        best_p = pt
                dp_cur[t] = best_s
                bp_cur[t] = best_p
            dp_prev = dp_cur
            backpointers.append(bp_cur)

        best_last = 0
        best_val = dp_prev[0]
        for t in range(1, NUM_BIO_TAGS):
            if dp_prev[t] > best_val:
                best_val = dp_prev[t]
                best_last = t

        path = [best_last]
        for pos in range(n - 2, -1, -1):
            best_last = backpointers[pos][best_last]
            path.append(best_last)
        path.reverse()
        return path

    def fit(self, fit_rows):
        # Full FIT lexicon stored for inference on DEV/TEST
        self.phrase_lex, self.tok_lex, self.max_lex_len = build_fit_lexicon(fit_rows)

        # Leave-one-family-out FIT lexicons during training to force context learning
        fam_ids = sorted({r["family_id"] for r in fit_rows})
        lofo_lex = {}
        for fid in fam_ids:
            other_rows = [r for r in fit_rows if r["family_id"] != fid]
            lofo_lex[fid] = build_fit_lexicon(other_rows)

        cached = []
        for row in fit_rows:
            tokens = tokenize_with_offsets(row["text"])
            g_tags = gold_bio_tags(tokens, row["spans"])
            pl, tl, ml = lofo_lex[row["family_id"]]
            seq_f = self._extract_sequence_features(tokens, pl, tl, ml)
            cached.append((seq_f, g_tags))

        emit_w = {}
        emit_acc = {}
        emit_last = {}
        trans_w = [[0.0] * NUM_BIO_TAGS for _ in range(NUM_BIO_TAGS + 1)]
        trans_acc = [[0.0] * NUM_BIO_TAGS for _ in range(NUM_BIO_TAGS + 1)]
        trans_last = [[0] * NUM_BIO_TAGS for _ in range(NUM_BIO_TAGS + 1)]

        step = 0
        rng = random.Random(self.seed)
        indices = list(range(len(cached)))

        def update_emit(fname, tag_id, delta, cur_step):
            w_arr = emit_w.get(fname)
            if w_arr is None:
                w_arr = [0.0] * NUM_BIO_TAGS
                emit_w[fname] = w_arr
                emit_acc[fname] = [0.0] * NUM_BIO_TAGS
                emit_last[fname] = [cur_step] * NUM_BIO_TAGS
            acc_arr = emit_acc[fname]
            last_arr = emit_last[fname]
            acc_arr[tag_id] += (cur_step - last_arr[tag_id]) * w_arr[tag_id]
            w_arr[tag_id] += delta
            last_arr[tag_id] = cur_step

        def update_trans(prev_t, cur_t, delta, cur_step):
            trans_acc[prev_t][cur_t] += (cur_step - trans_last[prev_t][cur_t]) * trans_w[prev_t][cur_t]
            trans_w[prev_t][cur_t] += delta
            trans_last[prev_t][cur_t] = cur_step

        for _ in range(self.epochs):
            rng.shuffle(indices)
            for idx in indices:
                step += 1
                seq_f, g_tags = cached[idx]
                p_tags = self._viterbi(seq_f, emit_w, trans_w, o_bonus=0.0)
                if p_tags != g_tags:
                    g_prev = START_TAG_ID
                    p_prev = START_TAG_ID
                    for pos, feats in enumerate(seq_f):
                        gt = g_tags[pos]
                        pt = p_tags[pos]
                        if gt != pt:
                            for fname in feats:
                                update_emit(fname, gt, 1.0, step)
                                update_emit(fname, pt, -1.0, step)
                        if g_prev != p_prev or gt != pt:
                            update_trans(g_prev, gt, 1.0, step)
                            update_trans(p_prev, pt, -1.0, step)
                        g_prev = gt
                        p_prev = pt

        # Finalize exact parameter averaging
        inv_steps = 1.0 / max(1, step)
        avg_emit = {}
        for fname, w_arr in emit_w.items():
            acc_arr = emit_acc[fname]
            last_arr = emit_last[fname]
            avg_arr = [
                (acc_arr[t] + (step - last_arr[t]) * w_arr[t]) * inv_steps
                for t in range(NUM_BIO_TAGS)
            ]
            if any(abs(v) > 1e-9 for v in avg_arr):
                avg_emit[fname] = avg_arr

        avg_trans = [[0.0] * NUM_BIO_TAGS for _ in range(NUM_BIO_TAGS + 1)]
        for pt in range(NUM_BIO_TAGS + 1):
            for ct in range(NUM_BIO_TAGS):
                total = trans_acc[pt][ct] + (step - trans_last[pt][ct]) * trans_w[pt][ct]
                avg_trans[pt][ct] = total * inv_steps

        self.emit_w = avg_emit
        self.trans_w = avg_trans
        return self

    def predict_one(self, text, o_bonus=None):
        tokens = tokenize_with_offsets(text)
        seq_f = self._extract_sequence_features(
            tokens, self.phrase_lex, self.tok_lex, self.max_lex_len
        )
        bonus = self.o_bonus if o_bonus is None else o_bonus
        tag_ids = self._viterbi(seq_f, self.emit_w, self.trans_w, o_bonus=bonus)
        return decode_bio_to_spans(tokens, tag_ids)

    def predict(self, rows, o_bonus=None):
        return [self.predict_one(r["text"], o_bonus=o_bonus) for r in rows]

    def export_summary_weights(self, top_k=10):
        top_by_tag = {}
        for tid, tname in enumerate(BIO_TAGS):
            if tname == "O":
                continue
            scored = [
                (fname, round(arr[tid], 4))
                for fname, arr in self.emit_w.items()
                if abs(arr[tid]) >= 0.05
            ]
            scored.sort(key=lambda item: item[1], reverse=True)
            top_by_tag[tname] = scored[:top_k]
        return {
            "num_active_features": len(self.emit_w),
            "o_bonus": self.o_bonus,
            "epochs": self.epochs,
            "top_tag_features": top_by_tag,
        }


# =============================================================================
# EVALUATION METRICS (INTENT + EXACT TYPED SLOTS + DIAGNOSTIC CONTROLS)
# =============================================================================


def safe_div(num, den):
    return (num / den) if den > 0 else 0.0


def evaluate_intent(rows, preds):
    per_label = {}
    confusion = collections.defaultdict(lambda: collections.Counter())
    correct = 0
    for row, pred in zip(rows, preds):
        gold = row["intent"]
        confusion[gold][pred] += 1
        if gold == pred:
            correct += 1

    f1_sum = 0.0
    for lab in INTENT_LABELS:
        tp = confusion[lab][lab]
        fn = sum(confusion[lab].values()) - tp
        fp = sum(confusion[g][lab] for g in INTENT_LABELS if g != lab)
        support = tp + fn
        prec = safe_div(tp, tp + fp)
        rec = safe_div(tp, tp + fn)
        f1 = safe_div(2.0 * prec * rec, prec + rec)
        f1_sum += f1
        per_label[lab] = {
            "support": support,
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1": round(f1, 4),
        }

    n_total = len(rows)
    accuracy = safe_div(correct, n_total)
    macro_f1 = f1_sum / len(INTENT_LABELS)

    # Explicit requested-handoff false positives
    non_handoff_total = 0
    non_handoff_fp = 0
    neg_handoff_total = 0
    neg_handoff_fp = 0
    neg_handoff_fp_ids = []
    for row, pred in zip(rows, preds):
        if row["intent"] != "handoff":
            non_handoff_total += 1
            if pred == "handoff":
                non_handoff_fp += 1
        if row["is_negative_handoff"]:
            neg_handoff_total += 1
            if pred == "handoff":
                neg_handoff_fp += 1
                neg_handoff_fp_ids.append(row["id"])

    return {
        "total_rows": n_total,
        "correct": correct,
        "accuracy": round(accuracy, 4),
        "macro_f1_11_labels": round(macro_f1, 4),
        "micro_f1": round(accuracy, 4),
        "diagnostic_threshold_0_92_met": macro_f1 >= DIAGNOSTIC_INTENT_MACRO_F1,
        "diagnostic_threshold_note": "mechanics diagnostic only, never product gate",
        "explicit_requested_handoff_fp": {
            "all_non_handoff_total": non_handoff_total,
            "all_non_handoff_predicted_handoff_fp": non_handoff_fp,
            "all_non_handoff_fp_rate": round(safe_div(non_handoff_fp, non_handoff_total), 4),
            "negative_handoff_control_total": neg_handoff_total,
            "negative_handoff_control_fp": neg_handoff_fp,
            "negative_handoff_control_fp_rate": round(
                safe_div(neg_handoff_fp, neg_handoff_total), 4
            ),
            "negative_handoff_fp_row_ids": neg_handoff_fp_ids,
        },
        "per_label": per_label,
        "confusion_nonzero": {
            g: dict(c) for g, c in sorted(confusion.items())
        },
    }


def evaluate_slots(rows, pred_spans_list):
    tp_by_slot = collections.Counter()
    fp_by_slot = collections.Counter()
    fn_by_slot = collections.Counter()
    support_by_slot = collections.Counter()

    no_slot_rows = 0
    no_slot_rows_with_fp = 0
    no_slot_spurious_spans = 0
    no_slot_fp_row_ids = []

    for row, pred_spans in zip(rows, pred_spans_list):
        gold_set = {(s["start"], s["end"], s["label"]) for s in row["spans"]}
        pred_set = set(pred_spans)

        for _, _, lab in gold_set:
            support_by_slot[lab] += 1
        for item in gold_set & pred_set:
            tp_by_slot[item[2]] += 1
        for item in pred_set - gold_set:
            fp_by_slot[item[2]] += 1
        for item in gold_set - pred_set:
            fn_by_slot[item[2]] += 1

        if row["is_no_slot"]:
            no_slot_rows += 1
            if pred_set:
                no_slot_rows_with_fp += 1
                no_slot_spurious_spans += len(pred_set)
                no_slot_fp_row_ids.append(row["id"])

    total_tp = sum(tp_by_slot.values())
    total_fp = sum(fp_by_slot.values())
    total_fn = sum(fn_by_slot.values())
    micro_p = safe_div(total_tp, total_tp + total_fp)
    micro_r = safe_div(total_tp, total_tp + total_fn)
    micro_f1 = safe_div(2.0 * micro_p * micro_r, micro_p + micro_r)

    per_slot = {}
    for lab in SLOT_LABELS:
        tp = tp_by_slot[lab]
        fp = fp_by_slot[lab]
        fn = fn_by_slot[lab]
        prec = safe_div(tp, tp + fp)
        rec = safe_div(tp, tp + fn)
        f1 = safe_div(2.0 * prec * rec, prec + rec)
        per_slot[lab] = {
            "support": support_by_slot[lab],
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1": round(f1, 4),
        }

    return {
        "total_gold_spans": total_tp + total_fn,
        "total_pred_spans": total_tp + total_fp,
        "tp": total_tp,
        "fp": total_fp,
        "fn": total_fn,
        "exact_typed_micro_precision": round(micro_p, 4),
        "exact_typed_micro_recall": round(micro_r, 4),
        "exact_typed_micro_f1": round(micro_f1, 4),
        "diagnostic_threshold_0_88_met": micro_f1 >= DIAGNOSTIC_SLOT_MICRO_F1,
        "diagnostic_threshold_note": "mechanics diagnostic only, never product gate",
        "no_slot_false_positive": {
            "no_slot_rows_total": no_slot_rows,
            "no_slot_rows_with_fp": no_slot_rows_with_fp,
            "no_slot_row_fp_rate": round(safe_div(no_slot_rows_with_fp, no_slot_rows), 4),
            "no_slot_total_spurious_spans": no_slot_spurious_spans,
            "no_slot_fp_row_ids": no_slot_fp_row_ids,
        },
        "per_slot": per_slot,
    }


# =============================================================================
# DEV-ONLY HYPERPARAMETER SELECTION (TEST SPLIT NEVER PASSED)
# =============================================================================


def select_intent_model(fit_rows, dev_rows):
    grid = [
        {"l2": 0.0005, "char_ns": (3, 4), "char_weight": 0.50, "bigram_weight": 1.35, "use_trigrams": False},
        {"l2": 0.0025, "char_ns": (3, 4), "char_weight": 0.50, "bigram_weight": 1.35, "use_trigrams": False},
        {"l2": 0.0100, "char_ns": (3, 4), "char_weight": 0.50, "bigram_weight": 1.35, "use_trigrams": False},
        {"l2": 0.0005, "char_ns": (3, 4, 5), "char_weight": 0.45, "bigram_weight": 1.45, "use_trigrams": True},
        {"l2": 0.0025, "char_ns": (3, 4, 5), "char_weight": 0.45, "bigram_weight": 1.45, "use_trigrams": True},
        {"l2": 0.0100, "char_ns": (3, 4, 5), "char_weight": 0.45, "bigram_weight": 1.45, "use_trigrams": True},
    ]
    trials = []
    best_model = None
    best_cfg = None
    best_key = None

    for cfg in grid:
        model = NgramLinearIntentClassifier(**cfg).fit(fit_rows)
        dev_preds = model.predict(dev_rows)
        metrics = evaluate_intent(dev_rows, dev_preds)
        neg_fp = metrics["explicit_requested_handoff_fp"]["negative_handoff_control_fp"]
        all_h_fp = metrics["explicit_requested_handoff_fp"]["all_non_handoff_predicted_handoff_fp"]
        key = (
            metrics["macro_f1_11_labels"],
            -neg_fp,
            -all_h_fp,
            metrics["accuracy"],
            -cfg["l2"],
        )
        trials.append(
            {
                "config": {k: list(v) if isinstance(v, tuple) else v for k, v in cfg.items()},
                "dev_macro_f1": metrics["macro_f1_11_labels"],
                "dev_accuracy": metrics["accuracy"],
                "dev_neg_handoff_fp": neg_fp,
                "dev_all_handoff_fp": all_h_fp,
            }
        )
        if best_key is None or key > best_key:
            best_key = key
            best_model = model
            best_cfg = cfg

    return best_model, best_cfg, trials


def select_slot_model(fit_rows, dev_rows):
    epoch_grid = [12, 20, 30]
    o_bonus_grid = [-0.25, 0.0, 0.35, 0.75]
    trials = []
    best_model = None
    best_cfg = None
    best_key = None

    for epochs in epoch_grid:
        model = BioPerceptronSlotRecognizer(epochs=epochs, o_bonus=0.0, seed=SEED).fit(fit_rows)
        for o_bonus in o_bonus_grid:
            dev_preds = model.predict(dev_rows, o_bonus=o_bonus)
            metrics = evaluate_slots(dev_rows, dev_preds)
            no_slot_fp = metrics["no_slot_false_positive"]["no_slot_rows_with_fp"]
            spurious = metrics["no_slot_false_positive"]["no_slot_total_spurious_spans"]
            key = (
                metrics["exact_typed_micro_f1"],
                -no_slot_fp,
                -spurious,
                metrics["exact_typed_micro_precision"],
            )
            trials.append(
                {
                    "config": {"epochs": epochs, "o_bonus": o_bonus},
                    "dev_exact_micro_f1": metrics["exact_typed_micro_f1"],
                    "dev_micro_precision": metrics["exact_typed_micro_precision"],
                    "dev_micro_recall": metrics["exact_typed_micro_recall"],
                    "dev_no_slot_rows_with_fp": no_slot_fp,
                }
            )
            if best_key is None or key > best_key:
                best_key = key
                best_model = model
                best_cfg = {"epochs": epochs, "o_bonus": o_bonus}

    best_model.o_bonus = best_cfg["o_bonus"]
    return best_model, best_cfg, trials


# =============================================================================
# SPLIT RECEIPT & SAFE OUTPUT WRITERS (ONLY ./outputs-m1-v2/ IN CWD)
# =============================================================================


def safe_output_dir():
    cwd = pathlib.Path.cwd().resolve()
    out_dir = (cwd / "outputs-m1-v2").resolve()
    if out_dir.parent != cwd or out_dir.name != "outputs-m1-v2":
        raise RuntimeError("Output path escaped CWD/outputs-m1-v2")
    out_dir.mkdir(parents=True, exist_ok=True)
    return out_dir


def write_utf8_file(out_dir, filename, content):
    target = (out_dir / filename).resolve()
    if target.parent != out_dir:
        raise RuntimeError(f"Refusing to write outside {out_dir}: {target}")
    target.write_text(content, encoding="utf-8")
    return hashlib.sha256(content.encode("utf-8")).hexdigest()


def serialize_jsonl(rows):
    return "\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n"


def summarize_split_counts(rows):
    return {
        "rows": len(rows),
        "no_slot_rows": sum(1 for r in rows if r["is_no_slot"]),
        "slot_bearing_rows": sum(1 for r in rows if not r["is_no_slot"]),
        "total_spans": sum(len(r["spans"]) for r in rows),
        "accented_rows": sum(1 for r in rows if r["accented"]),
        "unaccented_rows": sum(1 for r in rows if not r["accented"]),
        "negative_handoff_controls": sum(1 for r in rows if r["is_negative_handoff"]),
        "ambiguity_controls": sum(1 for r in rows if r["is_ambiguity_control"]),
        "by_intent": {
            lab: sum(1 for r in rows if r["intent"] == lab)
            for lab in INTENT_LABELS
        },
        "by_slot": {
            lab: sum(1 for r in rows for s in r["spans"] if s["label"] == lab)
            for lab in SLOT_LABELS
        },
    }


def main():
    out_dir = safe_output_dir()

    # 1. Deterministic generation & whole-family collection before training
    families = generate_all_families()
    fit_rows, dev_rows, test_rows = split_whole_families(families)

    # 2. Preflight leakage, duplicate, near-duplicate, and span validity gate
    preflight = run_preflight(families, fit_rows, dev_rows, test_rows)
    if not preflight["passed"]:
        failure_payload = {
            "status": "PREFLIGHT_FAILED_CLOSED",
            "source": "synthetic",
            "preflight": preflight,
        }
        write_utf8_file(
            out_dir,
            "preflight_failure_report.json",
            json.dumps(failure_payload, ensure_ascii=False, indent=2) + "\n",
        )
        print("PREFLIGHT FAILED CLOSED:", json.dumps(preflight["violations"]))
        raise SystemExit(1)

    # 3. Export separate JSONL splits with exact span annotations & SHA-256 receipts
    fit_sha = write_utf8_file(out_dir, "fit.jsonl", serialize_jsonl(fit_rows))
    dev_sha = write_utf8_file(out_dir, "dev.jsonl", serialize_jsonl(dev_rows))
    test_sha = write_utf8_file(out_dir, "test.jsonl", serialize_jsonl(test_rows))

    # 4. Train & tune strictly on FIT + DEV (test_rows never passed)
    intent_main, intent_best_cfg, intent_dev_trials = select_intent_model(fit_rows, dev_rows)
    slot_main, slot_best_cfg, slot_dev_trials = select_slot_model(fit_rows, dev_rows)

    # 5. Fit baselines strictly on FIT
    intent_base = WordUnigramNB(alpha=1.0).fit(fit_rows)
    slot_base = LexiconOnlySlotRecognizer().fit(fit_rows)

    # 6. Evaluate DEV (reference) and frozen TEST (exact same test_rows)
    dev_intent_main_metrics = evaluate_intent(dev_rows, intent_main.predict(dev_rows))
    dev_slot_main_metrics = evaluate_slots(dev_rows, slot_main.predict(dev_rows))

    test_intent_main_metrics = evaluate_intent(test_rows, intent_main.predict(test_rows))
    test_intent_base_metrics = evaluate_intent(test_rows, intent_base.predict(test_rows))
    test_slot_main_metrics = evaluate_slots(test_rows, slot_main.predict(test_rows))
    test_slot_base_metrics = evaluate_slots(test_rows, slot_base.predict(test_rows))

    # 7. Export candidate weights only if meaningful (beats baselines on TEST); never deployable
    intent_meaningful = (
        test_intent_main_metrics["macro_f1_11_labels"]
        > test_intent_base_metrics["macro_f1_11_labels"]
    )
    slot_meaningful = (
        test_slot_main_metrics["exact_typed_micro_f1"]
        > test_slot_base_metrics["exact_typed_micro_f1"]
    )
    weights_exported = False
    weights_sha = None
    if intent_meaningful or slot_meaningful:
        weights_payload = {
            "source": "synthetic",
            "deployable": False,
            "warning": "Synthetic stress-experiment candidate weights only; NOT deployable.",
            "intent_weights_exported": intent_meaningful,
            "slot_weights_exported": slot_meaningful,
            "intent_model": (
                {
                    "type": "NgramLinearIntentClassifier",
                    "hyperparameters": {
                        k: list(v) if isinstance(v, tuple) else v
                        for k, v in intent_best_cfg.items()
                    },
                    "top_weights_by_label": intent_main.export_top_weights(top_k=12),
                }
                if intent_meaningful
                else None
            ),
            "slot_model": (
                {
                    "type": "BioPerceptronSlotRecognizer",
                    "hyperparameters": slot_best_cfg,
                    "summary": slot_main.export_summary_weights(top_k=10),
                }
                if slot_meaningful
                else None
            ),
        }
        weights_sha = write_utf8_file(
            out_dir,
            "candidate_weights.json",
            json.dumps(weights_payload, ensure_ascii=False, indent=2) + "\n",
        )
        weights_exported = True

    # 8. Build full JSON report with split receipt
    family_manifest = {}
    for intent in INTENT_LABELS:
        family_manifest[intent] = {
            split: [
                {"family_id": fid, "variants": len(fam["rows"])}
                for fid, fam in sorted(families.items())
                if fam["intent"] == intent and fam["split"] == split
            ]
            for split in ("fit", "dev", "test")
        }

    report = {
        "experiment_meta": {
            "name": "vietnamese_nlu_m1_synthetic_stress_v2",
            "source": "synthetic",
            "synthetic_only": True,
            "product_quality_claim": False,
            "deployable": False,
            "prior_v1_status": "invalid_71_of_96_exact_test_duplicates_excluded",
            "seed": SEED,
            "intent_labels": INTENT_LABELS,
            "slot_labels": SLOT_LABELS,
            "diagnostic_thresholds": {
                "intent_macro_f1_11_labels": DIAGNOSTIC_INTENT_MACRO_F1,
                "slot_exact_typed_micro_f1": DIAGNOSTIC_SLOT_MICRO_F1,
                "policy": "mechanics diagnostic only, never product gate",
            },
        },
        "split_receipt": {
            "total_families": len(families),
            "total_rows": len(fit_rows) + len(dev_rows) + len(test_rows),
            "counts": {
                "fit": summarize_split_counts(fit_rows),
                "dev": summarize_split_counts(dev_rows),
                "test": summarize_split_counts(test_rows),
            },
            "family_manifest": family_manifest,
            "jsonl_sha256": {
                "fit.jsonl": fit_sha,
                "dev.jsonl": dev_sha,
                "test.jsonl": test_sha,
            },
            "preflight": preflight,
            "leakage_guards": {
                "whole_family_split_before_training": True,
                "test_rows_seen_during_fit": False,
                "test_rows_seen_during_dev_selection": False,
                "test_lexicon_used": False,
                "post_hoc_test_row_deletion": False,
            },
        },
        "dev_model_selection": {
            "intent": {
                "selected_config": {
                    k: list(v) if isinstance(v, tuple) else v
                    for k, v in intent_best_cfg.items()
                },
                "trials": intent_dev_trials,
                "selected_dev_metrics": dev_intent_main_metrics,
            },
            "slot": {
                "selected_config": slot_best_cfg,
                "trials": slot_dev_trials,
                "selected_dev_metrics": dev_slot_main_metrics,
            },
        },
        "test_evaluation": {
            "intent_main_ngram_linear": test_intent_main_metrics,
            "intent_baseline_word_unigram_nb": test_intent_base_metrics,
            "slot_main_bio_perceptron": test_slot_main_metrics,
            "slot_baseline_lexicon_only": test_slot_base_metrics,
        },
        "candidate_weights_export": {
            "exported": weights_exported,
            "deployable": False,
            "file": "candidate_weights.json" if weights_exported else None,
            "sha256": weights_sha,
            "reason": (
                "main model(s) outperformed fit-only baseline(s) on frozen test split"
                if weights_exported
                else "omitted because candidate models did not exceed baselines"
            ),
        },
    }

    write_utf8_file(
        out_dir,
        "report.json",
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
    )

    # ASCII-only stdout summary for safe execution under python -I on any locale
    summary = {
        "source": "synthetic",
        "deployable": False,
        "output_dir": "./outputs-m1-v2/",
        "preflight_passed": preflight["passed"],
        "rows": {"fit": len(fit_rows), "dev": len(dev_rows), "test": len(test_rows)},
        "max_cross_split_jaccard": {
            "unicode": preflight["max_cross_split_jaccard_unicode"],
            "folded": preflight["max_cross_split_jaccard_folded"],
        },
        "test_intent_main_macro_f1": test_intent_main_metrics["macro_f1_11_labels"],
        "test_intent_base_macro_f1": test_intent_base_metrics["macro_f1_11_labels"],
        "test_intent_main_neg_handoff_fp": test_intent_main_metrics[
            "explicit_requested_handoff_fp"
        ]["negative_handoff_control_fp"],
        "test_intent_base_neg_handoff_fp": test_intent_base_metrics[
            "explicit_requested_handoff_fp"
        ]["negative_handoff_control_fp"],
        "test_slot_main_micro_f1": test_slot_main_metrics["exact_typed_micro_f1"],
        "test_slot_base_micro_f1": test_slot_base_metrics["exact_typed_micro_f1"],
        "test_slot_main_no_slot_fp_rows": test_slot_main_metrics[
            "no_slot_false_positive"
        ]["no_slot_rows_with_fp"],
        "test_slot_base_no_slot_fp_rows": test_slot_base_metrics[
            "no_slot_false_positive"
        ]["no_slot_rows_with_fp"],
        "diagnostic_intent_ge_0_92": test_intent_main_metrics[
            "diagnostic_threshold_0_92_met"
        ],
        "diagnostic_slot_ge_0_88": test_slot_main_metrics[
            "diagnostic_threshold_0_88_met"
        ],
        "thresholds_note": "mechanics diagnostic only, never product gate",
    }
    print(json.dumps(summary, ensure_ascii=True, indent=2))


if __name__ == "__main__":
    main()