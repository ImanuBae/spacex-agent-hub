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
    text = text.replace("─æ", "d").replace("─É", "D")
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
            "lß║¡p tr├¼nh backend",
            "ph├ón t├¡ch dß╗» liß╗çu",
            "kß╗╣ s╞░ AI",
            "thiß║┐t kß║┐ UI/UX",
            "l├ám web fullstack",
            "kiß╗âm thß╗¡ tß╗▒ ─æß╗Öng",
            "quß║ún trß╗ï hß╗ç thß╗æng",
            "ph├ít triß╗ân mobile",
            "kß╗╣ s╞░ dß╗» liß╗çu",
            "an to├án th├┤ng tin",
            "kß╗╣ s╞░ ─æ├ím m├óy",
            "ph├ít triß╗ân game",
        ],
        "KNOWN_SKILL": [
            "HTML/CSS",
            "Excel c╞í bß║ún",
            "Python nß╗ün tß║úng",
            "SQL c─ân bß║ún",
            "JavaScript c╞í bß║ún",
            "Git c─ân bß║ún",
            "C++ nhß║¡p m├┤n",
            "Figma c╞í bß║ún",
            "Linux c╞í bß║ún",
            "Java core",
            "Pandas c─ân bß║ún",
            "CSS Flexbox",
        ],
        "MISSING_SKILL": [
            "Docker",
            "SQL n├óng cao",
            "React",
            "thuß║¡t to├ín",
            "machine learning",
            "Kubernetes",
            "TypeScript",
            "REST API",
            "thß╗æng k├¬ ß╗⌐ng dß╗Ñng",
            "kiß╗âm thß╗¡ API",
            "CI/CD",
            "GraphQL",
        ],
        "REFUSED": [
            "to├ín cao cß║Ñp",
            "hß╗ìc trß╗▒c tiß║┐p",
            "lß║¡p tr├¼nh nh├║ng",
            "viß║┐t b├ío c├ío d├ái",
            "hß╗ìc ban ng├áy",
            "thi chß╗⌐ng chß╗ë ─æß║»t tiß╗ün",
            "code assembly",
            "hß╗ìc video qu├í d├ái",
            "ca s├íng sß╗¢m",
            "l├ám b├ái tß║¡p nh├│m",
            "l├╜ thuyß║┐t kh├┤ khan",
            "di chuyß╗ân xa",
        ],
        "MODE": [
            "online buß╗òi tß╗æi",
            "tß╗▒ hß╗ìc c├│ mentor",
            "hß╗ìc trß╗▒c tuyß║┐n",
            "k├¿m 1-1",
            "hß╗ìc qua dß╗▒ ├ín",
            "video quay sß║╡n",
            "lß╗¢p t╞░╞íng t├íc trß╗▒c tiß║┐p",
            "hß╗ìc b├ín thß╗¥i gian",
            "trß╗▒c tuyß║┐n linh hoß║ít",
            "bootcamp cuß╗æi tuß║ºn",
            "hß╗ìc theo nh├│m nhß╗Å",
            "trß╗▒c tuyß║┐n c├│ chß║Ñm b├ái",
        ],
        "AVAILABILITY": [
            "2 tiß║┐ng mß╗ùi tß╗æi",
            "10 giß╗¥ mß╗ùi tuß║ºn",
            "tß╗æi thß╗⌐ 3 v├á thß╗⌐ 5",
            "cuß╗æi tuß║ºn thß╗⌐ 7 chß╗º nhß║¡t",
            "1 tiß║┐ng r╞░ß╗íi mß╗ùi ng├áy",
            "sau 20h hß║▒ng ng├áy",
            "3 buß╗òi mß╗ùi tuß║ºn",
            "6 tiß║┐ng cuß╗æi tuß║ºn",
            "s├íng chß╗º nhß║¡t",
            "45 ph├║t mß╗ùi tß╗æi",
            "tß╗æi thß╗⌐ 2 thß╗⌐ 4 thß╗⌐ 6",
            "8 giß╗¥ mß╗ùi tuß║ºn",
        ],
        "BRANCH": [
            "khoa hß╗ìc dß╗» liß╗çu",
            "ph├ít triß╗ân phß║ºn mß╗üm",
            "an ninh mß║íng",
            "tr├¡ tuß╗ç nh├ón tß║ío",
            "─æiß╗çn to├ín ─æ├ím m├óy",
            "thiß║┐t kß║┐ sß║ún phß║⌐m",
            "kiß╗âm thß╗¡ phß║ºn mß╗üm",
            "kß╗╣ thuß║¡t dß╗» liß╗çu",
            "ph├ít triß╗ân web",
            "hß╗ç thß╗æng nh├║ng",
            "ß╗⌐ng dß╗Ñng di ─æß╗Öng",
            "tß╗▒ ─æß╗Öng h├│a quy tr├¼nh",
        ],
        "LANGUAGE": [
            "Python",
            "JavaScript",
            "Java",
            "tiß║┐ng Anh",
            "TypeScript",
            "Go",
            "C#",
            "tiß║┐ng Viß╗çt",
            "SQL",
            "Kotlin",
            "Swift",
            "PHP",
        ],
        "BACKGROUND": [
            "sinh vi├¬n n─âm 3 kinh tß║┐",
            "ng╞░ß╗¥i tr├íi ng├ánh kß║┐ to├ín",
            "kß╗╣ s╞░ c╞í kh├¡",
            "nh├ón vi├¬n v─ân ph├▓ng",
            "sinh vi├¬n CNTT n─âm 2",
            "gi├ío vi├¬n to├ín",
            "nh├ón sß╗▒ marketing",
            "chuy├¬n vi├¬n vß║¡n h├ánh",
            "cß╗¡ nh├ón t├ái ch├¡nh",
            "sinh vi├¬n mß╗¢i ra tr╞░ß╗¥ng",
            "nh├ón vi├¬n kinh doanh",
            "ng╞░ß╗¥i tr├íi ng├ánh ng├ón h├áng",
        ],
        "LEVEL": [
            "ng╞░ß╗¥i mß╗¢i bß║»t ─æß║ºu",
            "c╞í bß║ún",
            "trung cß║Ñp",
            "n├óng cao",
            "mß╗¢i nhß║¡p m├┤n",
            "tß╗½ con sß╗æ 0",
            "─æ├ú c├│ nß╗ün tß║úng",
            "s╞í cß║Ñp",
            "chuy├¬n s├óu",
            "kh├í vß╗»ng",
            "bß║»t ─æß║ºu tß╗½ ─æß║ºu",
            "mß╗⌐c trung b├¼nh",
        ],
    },
    "dev": {
        "GOAL": [
            "chuy├¬n vi├¬n BI",
            "kß╗╣ s╞░ MLOps",
            "lß║¡p tr├¼nh frontend",
            "quß║ún trß╗ï c╞í sß╗ƒ dß╗» liß╗çu",
            "ph├ón t├¡ch dß╗» liß╗çu",
            "kß╗╣ s╞░ bß║úo mß║¡t",
        ],
        "KNOWN_SKILL": [
            "SQL c─ân bß║ún",
            "PowerPoint dß╗» liß╗çu",
            "Python c╞í bß║ún",
            "Bash script",
            "Vue c╞í bß║ún",
            "Postman c╞í bß║ún",
        ],
        "MISSING_SKILL": [
            "Airflow",
            "SQL n├óng cao",
            "Next.js",
            "xß╗¡ l├╜ ng├┤n ngß╗» tß╗▒ nhi├¬n",
            "Terraform",
            "kiß╗âm thß╗¡ hiß╗çu n─âng",
        ],
        "REFUSED": [
            "hß╗ìc s├íng sß╗¢m",
            "to├ín cao cß║Ñp",
            "thß╗▒c h├ánh phß║ºn cß╗⌐ng",
            "b├ái giß║úng to├án chß╗»",
            "hß╗ìc trß╗▒c tiß║┐p tß║íi lß╗¢p",
            "thi vß║Ñn ─æ├íp",
        ],
        "MODE": [
            "tß╗▒ hß╗ìc linh hoß║ít",
            "online buß╗òi tß╗æi",
            "hß╗ìc thß╗▒c chiß║┐n dß╗▒ ├ín",
            "k├¿m 1-1 trß╗▒c tuyß║┐n",
            "lß╗¢p livestream tß╗æi",
            "hß╗ìc theo lß╗Ö tr├¼nh video",
        ],
        "AVAILABILITY": [
            "90 ph├║t mß╗ùi tß╗æi",
            "12 giß╗¥ mß╗ùi tuß║ºn",
            "tß╗æi thß╗⌐ 4 v├á thß╗⌐ 6",
            "chiß╗üu thß╗⌐ 7 h├áng tuß║ºn",
            "sau 21h mß╗ùi ng├áy",
            "2 buß╗òi cuß╗æi tuß║ºn",
        ],
        "BRANCH": [
            "khoa hß╗ìc dß╗» liß╗çu",
            "ph├ón t├¡ch kinh doanh",
            "bß║úo mß║¡t hß╗ç thß╗æng",
            "tr├¡ tuß╗ç nh├ón tß║ío tß║ío sinh",
            "ph├ít triß╗ân ß╗⌐ng dß╗Ñng di ─æß╗Öng",
            "hß║í tß║ºng ─æ├ím m├óy",
        ],
        "LANGUAGE": [
            "Python",
            "Rust",
            "tiß║┐ng Nhß║¡t",
            "TypeScript",
            "Dart",
            "tiß║┐ng Anh",
        ],
        "BACKGROUND": [
            "cß╗¡ nh├ón quß║ún trß╗ï",
            "nh├ón vi├¬n ng├ón h├áng",
            "sinh vi├¬n n─âm 4 vß║¡t l├╜",
            "ng╞░ß╗¥i tr├íi ng├ánh nh├ón sß╗▒",
            "kß╗╣ s╞░ x├óy dß╗▒ng",
            "sinh vi├¬n CNTT n─âm 1",
        ],
        "LEVEL": [
            "ng╞░ß╗¥i mß╗¢i ho├án to├án",
            "c╞í bß║ún",
            "tiß╗ün trung cß║Ñp",
            "n├óng cao",
            "ch╞░a biß║┐t g├¼",
            "─æ├ú c├│ nß╗ün tß║úng",
        ],
    },
    "test": {
        "GOAL": [
            "kß╗╣ s╞░ dß╗» liß╗çu",
            "lß║¡p tr├¼nh nh├║ng IoT",
            "chuy├¬n vi├¬n ph├ón t├¡ch nghiß╗çp vß╗Ñ",
            "kß╗╣ s╞░ DevOps",
            "ph├ít triß╗ân ß╗⌐ng dß╗Ñng web",
            "thiß║┐t kß║┐ sß║ún phß║⌐m sß╗æ",
        ],
        "KNOWN_SKILL": [
            "Excel n├óng cao",
            "HTML/CSS",
            "JavaScript nß╗ün tß║úng",
            "Git c╞í bß║ún",
            "MySQL c─ân bß║ún",
            "Canva thiß║┐t kß║┐",
        ],
        "MISSING_SKILL": [
            "Power BI n├óng cao",
            "Docker",
            "hß╗ìc s├óu",
            "thiß║┐t kß║┐ hß╗ç thß╗æng",
            "PostgreSQL tß╗æi ╞░u",
            "Playwright tß╗▒ ─æß╗Öng",
        ],
        "REFUSED": [
            "lß║¡p tr├¼nh phß║ºn cß╗⌐ng",
            "hß╗ìc giß╗¥ h├ánh ch├¡nh",
            "l├╜ thuyß║┐t h├án l├óm",
            "hß╗ìc trß╗▒c tiß║┐p",
            "b├ái tß║¡p to├ín nß║╖ng",
            "video d├ái 3 tiß║┐ng",
        ],
        "MODE": [
            "trß╗▒c tuyß║┐n c├│ mentor",
            "hß╗ìc qua dß╗▒ ├ín",
            "lß╗¢p online t╞░╞íng t├íc",
            "tß╗▒ hß╗ìc theo video",
            "k├¿m ri├¬ng 1-1",
            "b├ín thß╗¥i gian online",
        ],
        "AVAILABILITY": [
            "tß╗æi thß╗⌐ 2 thß╗⌐ 4",
            "7 tiß║┐ng mß╗ùi tuß║ºn",
            "1 tiß║┐ng mß╗ùi tß╗æi",
            "sau 19h30 hß║▒ng ng├áy",
            "4 buß╗òi mß╗ùi tuß║ºn",
            "cß║ú ng├áy chß╗º nhß║¡t",
        ],
        "BRANCH": [
            "kß╗╣ thuß║¡t phß║ºn mß╗üm",
            "an ninh mß║íng",
            "kß╗╣ thuß║¡t dß╗» liß╗çu",
            "thiß║┐t kß║┐ giao diß╗çn",
            "─æiß╗çn to├ín ─æ├ím m├óy",
            "kiß╗âm thß╗¡ tß╗▒ ─æß╗Öng h├│a",
        ],
        "LANGUAGE": [
            "Golang",
            "JavaScript",
            "Scala",
            "tiß║┐ng Viß╗çt",
            "C#",
            "tiß║┐ng Anh chuy├¬n ng├ánh",
        ],
        "BACKGROUND": [
            "cß╗¡ nh├ón luß║¡t",
            "nh├ón vi├¬n xuß║Ñt nhß║¡p khß║⌐u",
            "sinh vi├¬n n─âm 2 ngoß║íi th╞░╞íng",
            "ng╞░ß╗¥i tr├íi ng├ánh du lß╗ïch",
            "kß╗╣ s╞░ h├│a hß╗ìc",
            "chuy├¬n vi├¬n h├ánh ch├¡nh",
        ],
        "LEVEL": [
            "mß╗¢i l├ám quen",
            "trung cß║Ñp",
            "tß╗½ con sß╗æ 0",
            "s╞í cß║Ñp",
            "chuy├¬n s├óu",
            "c╞í bß║ún",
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
                "Bß║ín gß╗úi ├╜ gi├║p m├¼nh danh s├ích c├íc kh├│a hß╗ìc phß╗ò biß║┐n nhß║Ñt hiß╗çn tß║íi ─æß╗â t├¼m hiß╗âu nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "search", fid, segs, acc))
        elif i == 5:
            segs = [
                "─Éang l├á ", ("BACKGROUND", pick("fit", "BACKGROUND", i)),
                ", t├┤i muß╗æn t├¼m kh├│a hß╗ìc h╞░ß╗¢ng tß╗¢i ", ("GOAL", pick("fit", "GOAL", i)),
                " ß╗ƒ mß╗⌐c ", ("LEVEL", pick("fit", "LEVEL", i)),
                " theo dß║íng ", ("MODE", pick("fit", "MODE", i)),
                ", kh├┤ng cß║ºn gß║╖p t╞░ vß║Ñn vi├¬n nh├⌐.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "search", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            lead = [
                "Hiß╗çn l├á ", "Xuß║Ñt th├ón ", "─Éang l├á ", "Nß╗ün tß║úng l├á ",
                "Xuß║Ñt th├ón ", "─Éang l├á ", "Hiß╗çn l├á ",
            ][i]
            segs = [
                lead, ("BACKGROUND", pick("fit", "BACKGROUND", i)),
                ", m├¼nh ─æang t├¼m kh├│a hß╗ìc phß╗Ñc vß╗Ñ mß╗Ñc ti├¬u ", ("GOAL", pick("fit", "GOAL", i)),
                " cho tr├¼nh ─æß╗Ö ", ("LEVEL", pick("fit", "LEVEL", i)),
                " vß╗¢i h├¼nh thß╗⌐c ", ("MODE", pick("fit", "MODE", i)), ".",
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
                "Cho hß╗Åi b├¬n hß╗ç thß╗æng c├│ nguß╗ôn t├ái liß╗çu hß╗ìc n├áo chß║Ñt l╞░ß╗úng ─æß╗â m├¼nh tß╗▒ tra cß╗⌐u th├¬m kh├┤ng?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "search", fid, segs, acc))
        elif i == 4:
            segs = [
                "Kiß║┐m gi├║p t├┤i lß╗¢p hß╗ìc mß║úng ", ("BRANCH", pick("fit", "BRANCH", i + 2)),
                " dß║íy bß║▒ng ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 2)),
                " v├á tr├ính ", ("REFUSED", pick("fit", "REFUSED", i)),
                ", ─æß╗½ng chuyß╗ân nh├ón vi├¬n hß╗ù trß╗ú nh├⌐.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "search", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        elif i == 2:
            segs = [
                "M├¼nh cß║ºn t├¼m t├ái liß╗çu v├á kh├│a hß╗ìc ngß║»n vß╗ü l─⌐nh vß╗▒c ", ("BRANCH", pick("fit", "BRANCH", i + 3)),
                " d├╣ng ng├┤n ngß╗» ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 3)),
                " khi chß╗ë rß║únh ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 1)),
                " thay v├¼ xem cß║ú lß╗Ö tr├¼nh d├ái.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "search", fid, segs, acc,
                    is_ambiguity_control=True,
                )
            )
        else:
            segs = [
                "Cho m├¼nh tra cß╗⌐u lß╗¢p hß╗ìc thuß╗Öc ng├ánh ", ("BRANCH", pick("fit", "BRANCH", i + 1)),
                " hß╗ìc bß║▒ng ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 1)),
                ", cß║ºn bß╗ò sung ", ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i)),
                " nh╞░ng bß╗Å qua ", ("REFUSED", pick("fit", "REFUSED", i + 2)), ".",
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
                "Nhß╗¥ liß╗çt k├¬ gi├║p v├ái nguß╗ôn t├ái liß╗çu tß╗▒ hß╗ìc ─æ├íng xem nhß║Ñt ─æß╗â m├¼nh t├¼m hiß╗âu th├¬m nha."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "search", fid, segs, acc))
        elif i == 3:
            segs = [
                "Em ─æ├ú biß║┐t ", ("KNOWN_SKILL", pick("dev", "KNOWN_SKILL", i)),
                " n├¬n muß╗æn kiß║┐m kh├│a hß╗ìc bß╗ò trß╗ú v├¼ c├▓n thiß║┐u ", ("MISSING_SKILL", pick("dev", "MISSING_SKILL", i)),
                " theo dß║íng ", ("MODE", pick("dev", "MODE", i)),
                ", m├¼nh ch╞░a cß║ºn gß║╖p t╞░ vß║Ñn vi├¬n ─æ├óu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "search", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "V├¼ ─æ├ú nß║»m ", ("KNOWN_SKILL", pick("dev", "KNOWN_SKILL", i)),
                ", nhß╗¥ t├¼m t├ái liß╗çu kh├│a hß╗ìc vß╗ü mß║úng ", ("BRANCH", pick("dev", "BRANCH", i)),
                " bß║▒ng ", ("LANGUAGE", pick("dev", "LANGUAGE", i)),
                " ß╗ƒ mß╗⌐c ", ("LEVEL", pick("dev", "LEVEL", i)),
                " khi m├¼nh rß║únh ", ("AVAILABILITY", pick("dev", "AVAILABILITY", i)), ".",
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
                "Phiß╗ün gß╗¡i gi├║p danh mß╗Ñc lß╗¢p hß╗ìc ─æang mß╗ƒ ─æß╗â t├┤i tß╗▒ tra cß╗⌐u chß╗ìn lß╗ìc dß║ºn nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "search", fid, segs, acc))
        elif i == 2:
            segs = [
                "Cß║ºn tra cß╗⌐u lß╗¢p ─æ├áo tß║ío cho vß╗ï tr├¡ ", ("GOAL", pick("test", "GOAL", i)),
                " d├╣ng ng├┤n ngß╗» ", ("LANGUAGE", pick("test", "LANGUAGE", i)),
                " vß╗¢i h├¼nh thß╗⌐c ", ("MODE", pick("test", "MODE", i)),
                ", khß╗Åi chuyß╗ân sang nh├ón vi├¬n hß╗ù trß╗ú nh├⌐.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "search", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        elif i == 4:
            segs = [
                "M├¼nh ─æang kiß║┐m nguß╗ôn hß╗ìc tß║¡p vß╗ü l─⌐nh vß╗▒c ", ("BRANCH", pick("test", "BRANCH", i)),
                " ß╗ƒ mß╗⌐c ", ("LEVEL", pick("test", "LEVEL", i)),
                ", ─æ├ú biß║┐t ", ("KNOWN_SKILL", pick("test", "KNOWN_SKILL", i)),
                " nh╞░ng cß║ºn bß╗ò sung ", ("MISSING_SKILL", pick("test", "MISSING_SKILL", i)),
                " v├á tr├ính ", ("REFUSED", pick("test", "REFUSED", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "search", fid, segs, acc))
        else:
            segs = [
                "Xin gß╗úi ├╜ kh├│a hß╗ìc tß║¡p trung mß╗Ñc ti├¬u ", ("GOAL", pick("test", "GOAL", i)),
                " bß║▒ng ", ("LANGUAGE", pick("test", "LANGUAGE", i)),
                " theo dß║íng ", ("MODE", pick("test", "MODE", i)),
                ", bß╗Å qua ", ("REFUSED", pick("test", "REFUSED", i)),
                " cho tr├¼nh ─æß╗Ö ", ("LEVEL", pick("test", "LEVEL", i)), ".",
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
                "Nhß╗¥ bß║ín vß║ích gi├║p mß╗Öt lß╗Ö tr├¼nh hß╗ìc tß╗òng qu├ít theo tß╗½ng b╞░ß╗¢c dß╗à theo d├╡i nhß║Ñt nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "roadmap", fid, segs, acc))
        elif i == 3:
            segs = [
                "Vß╗¢i nß╗ün tß║úng l├á ", ("BACKGROUND", pick("fit", "BACKGROUND", i + 2)),
                ", t├┤i muß╗æn lß║¡p lß╗Ö tr├¼nh tß╗½ng b╞░ß╗¢c h╞░ß╗¢ng tß╗¢i ", ("GOAL", pick("fit", "GOAL", i + 1)),
                ", hiß╗çn ─æ├ú biß║┐t ", ("KNOWN_SKILL", pick("fit", "KNOWN_SKILL", i + 1)),
                " nh╞░ng c├▓n thiß║┐u ", ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i + 1)),
                ", ch╞░a cß║ºn n├│i chuyß╗çn ng╞░ß╗¥i thß║¡t ─æ├óu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "roadmap", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Xuß║Ñt th├ón ", ("BACKGROUND", pick("fit", "BACKGROUND", i + 1)),
                ", nhß╗¥ x├óy dß╗▒ng lß╗Ö tr├¼nh hß╗ìc ─æß║ít mß╗Ñc ti├¬u ", ("GOAL", pick("fit", "GOAL", i + 2)),
                " khi ─æ├ú nß║»m ", ("KNOWN_SKILL", pick("fit", "KNOWN_SKILL", i + 2)),
                " v├á cß║ºn bß╗ò sung ", ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i + 2)), ".",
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
                "Kh├┤ng biß║┐t ng╞░ß╗¥i mß╗¢i n├¬n bß║»t ─æß║ºu hß╗ìc tß╗½ ─æ├óu v├á ─æi theo thß╗⌐ tß╗▒ n├áo cho hß╗úp l├╜ nhß╗ë?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "roadmap", fid, segs, acc))
        elif i == 2:
            segs = [
                "─Éß╗â ─æi theo ng├ánh ", ("BRANCH", pick("fit", "BRANCH", i + 4)),
                " tß╗½ tr├¼nh ─æß╗Ö ", ("LEVEL", pick("fit", "LEVEL", i + 1)),
                " bß║▒ng ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 4)),
                " vß╗¢i quß╗╣ thß╗¥i gian ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 2)),
                ", n├¬n hß╗ìc theo thß╗⌐ tß╗▒ chß║╖ng n├áo tr╞░ß╗¢c?",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "roadmap", fid, segs, acc,
                    is_ambiguity_control=True,
                )
            )
        elif i == 5:
            segs = [
                "Cho em hß╗Åi thß╗⌐ tß╗▒ hß╗ìc tß╗½ng giai ─æoß║ín mß║úng ", ("BRANCH", pick("fit", "BRANCH", i + 2)),
                " ß╗ƒ mß╗⌐c ", ("LEVEL", pick("fit", "LEVEL", i + 2)),
                " d├╣ng ng├┤n ngß╗» ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 2)),
                ", khß╗Åi gß╗ìi t╞░ vß║Ñn vi├¬n lß║íi cho m├¼nh nh├⌐.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "roadmap", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Muß╗æn theo ─æuß╗òi ng├ánh ", ("BRANCH", pick("fit", "BRANCH", i + 3)),
                " tß╗½ cß║Ñp ─æß╗Ö ", ("LEVEL", pick("fit", "LEVEL", i + 3)),
                ", chß╗ë c├│ khoß║úng ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 3)),
                " th├¼ n├¬n bß║»t ─æß║ºu hß╗ìc tß╗½ ─æ├óu bß║▒ng ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 3)), "?",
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
                "Bß║ín ph├íc thß║úo gi├║p khung thß╗⌐ tß╗▒ c├íc b╞░ß╗¢c hß╗ìc tß╗½ c╞í bß║ún l├¬n n├óng cao ─æ╞░ß╗úc kh├┤ng?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "roadmap", fid, segs, acc))
        elif i == 2:
            segs = [
                "─Éß╗â tiß║┐n tß╗¢i vß╗ï tr├¡ ", ("GOAL", pick("dev", "GOAL", i)),
                ", m├¼nh n├¬n ─æi theo lß╗Ö tr├¼nh c├íc b╞░ß╗¢c ra sao khi ─æ├ú biß║┐t ", ("KNOWN_SKILL", pick("dev", "KNOWN_SKILL", i)),
                " nh╞░ng yß║┐u phß║ºn ", ("MISSING_SKILL", pick("dev", "MISSING_SKILL", i)),
                ", ─æß╗½ng kß║┐t nß╗æi ng╞░ß╗¥i thß║¡t vß╗Öi nh├⌐.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "roadmap", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Mß╗Ñc ti├¬u ", ("GOAL", pick("dev", "GOAL", i)),
                " ─æ├▓i hß╗Åi kß║┐ hoß║ích hß╗ìc tß╗½ng chß║╖ng thß║┐ n├áo nß║┐u ─æang ß╗ƒ mß╗⌐c ", ("LEVEL", pick("dev", "LEVEL", i)),
                ", ─æ├ú nß║»m ", ("KNOWN_SKILL", pick("dev", "KNOWN_SKILL", i)),
                " v├á muß╗æn theo dß║íng ", ("MODE", pick("dev", "MODE", i)), "?",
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
                "Xin h╞░ß╗¢ng dß║½n thß╗⌐ tß╗▒ tß╗½ng b╞░ß╗¢c hß╗ìc b├ái bß║ún tß╗½ ─æß║ºu ─æß╗â m├¼nh kh├┤ng bß╗ï mß║Ñt ph╞░╞íng h╞░ß╗¢ng."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "roadmap", fid, segs, acc))
        elif i == 3:
            segs = [
                "Hß╗ìc tß╗½ ─æ├óu ─æß╗â ─æi v├áo mß║úng ", ("BRANCH", pick("test", "BRANCH", i)),
                " khi hiß╗çn l├á ", ("BACKGROUND", pick("test", "BACKGROUND", i)),
                " v├á c├▓n thiß║┐u ", ("MISSING_SKILL", pick("test", "MISSING_SKILL", i)),
                ", m├¼nh tß╗▒ t├¼m hiß╗âu tr╞░ß╗¢c, kh├┤ng cß║ºn gß║╖p chuy├¬n vi├¬n.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "roadmap", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Nhß╗¥ ─æß╗ïnh h╞░ß╗¢ng lß╗Ö tr├¼nh tß╗½ng giai ─æoß║ín cho mß╗Ñc ti├¬u ", ("GOAL", pick("test", "GOAL", i)),
                " thuß╗Öc l─⌐nh vß╗▒c ", ("BRANCH", pick("test", "BRANCH", i)),
                " bß║▒ng ", ("LANGUAGE", pick("test", "LANGUAGE", i)),
                " khi tr├¼nh ─æß╗Ö ", ("LEVEL", pick("test", "LEVEL", i)),
                " v├á quß╗╣ thß╗¥i gian ", ("AVAILABILITY", pick("test", "AVAILABILITY", i)), ".",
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
                "Xu h╞░ß╗¢ng viß╗çc l├ám v├á c╞í hß╗Öi chuyß╗ân ng├ánh c├┤ng nghß╗ç n─âm nay c├│ rß╗Öng mß╗ƒ kh├┤ng bß║ín?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "career", fid, segs, acc))
        elif i == 4:
            segs = [
                "─Éang l├á ", ("BACKGROUND", pick("fit", "BACKGROUND", i + 3)),
                ", liß╗çu chuyß╗ân ng├ánh sang vß╗ï tr├¡ ", ("GOAL", pick("fit", "GOAL", i + 3)),
                " c├│ khß║ú thi kh├┤ng khi ─æ├ú biß║┐t ", ("KNOWN_SKILL", pick("fit", "KNOWN_SKILL", i + 3)),
                ", kh├┤ng cß║ºn kß║┐t nß╗æi chuy├¬n vi├¬n ─æ├óu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "career", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Hiß╗çn l├á ", ("BACKGROUND", pick("fit", "BACKGROUND", i)),
                " v├á c├│ sß║╡n ", ("KNOWN_SKILL", pick("fit", "KNOWN_SKILL", i + 4)),
                ", c╞í hß╗Öi chuyß╗ân nghß╗ü sang l─⌐nh vß╗▒c ", ("BRANCH", pick("fit", "BRANCH", i + 4)),
                " l├ám vß╗ï tr├¡ ", ("GOAL", pick("fit", "GOAL", i + 4)), " c├│ s├íng kh├┤ng?",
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
                "Nh├á tuyß╗ân dß╗Ñng c├┤ng nghß╗ç hiß╗çn nay th╞░ß╗¥ng ─æ├ính gi├í cao tß╗æ chß║Ñt nghß╗ü nghiß╗çp n├áo ß╗ƒ ß╗⌐ng vi├¬n?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "career", fid, segs, acc))
        elif i == 2:
            segs = [
                "Triß╗ân vß╗ìng nghß╗ü nghiß╗çp v├á mß╗⌐c tuyß╗ân dß╗Ñng cho vß╗ï tr├¡ ", ("GOAL", pick("fit", "GOAL", i + 5)),
                " d├╣ng ng├┤n ngß╗» ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 5)),
                " ß╗ƒ mß╗⌐c ", ("LEVEL", pick("fit", "LEVEL", i + 4)),
                " hiß╗çn nay cß║ính tranh ra sao?",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "career", fid, segs, acc,
                    is_ambiguity_control=True,
                )
            )
        else:
            segs = [
                "Thß╗ï tr╞░ß╗¥ng viß╗çc l├ám mß║úng ", ("BRANCH", pick("fit", "BRANCH", i + 5)),
                " y├¬u cß║ºu tuyß╗ân dß╗Ñng g├¼ cho mß╗Ñc ti├¬u ", ("GOAL", pick("fit", "GOAL", i + 5)),
                " nß║┐u ß╗⌐ng vi├¬n c├▓n thiß║┐u ", ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i + 5)), "?",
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
                "Theo bß║ín ─æ├ính gi├í th├¼ c╞í hß╗Öi ph├ít triß╗ân sß╗▒ nghiß╗çp d├ái hß║ín trong khß╗æi kß╗╣ thuß║¡t thß║┐ n├áo?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "career", fid, segs, acc))
        elif i == 3:
            segs = [
                "Vß╗¢i xuß║Ñt th├ón ", ("BACKGROUND", pick("dev", "BACKGROUND", i)),
                ", xin viß╗çc l├ám nghß╗ü ", ("GOAL", pick("dev", "GOAL", i)),
                " trong ng├ánh ", ("BRANCH", pick("dev", "BRANCH", i)),
                " c├│ kh├│ kh├┤ng, kh├┤ng cß║ºn chuy├¬n vi├¬n gß╗ìi ─æiß╗çn nh├⌐.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "career", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Nß║┐u nß╗ün tß║úng l├á ", ("BACKGROUND", pick("dev", "BACKGROUND", i)),
                " v├á ─æ├ú nß║»m ", ("KNOWN_SKILL", pick("dev", "KNOWN_SKILL", i)),
                " nh╞░ng yß║┐u phß║ºn ", ("MISSING_SKILL", pick("dev", "MISSING_SKILL", i)),
                ", triß╗ân vß╗ìng sß╗▒ nghiß╗çp vß╗ï tr├¡ ", ("GOAL", pick("dev", "GOAL", i)),
                " c├│ dß╗à tr├║ng tuyß╗ân kh├┤ng?",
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
                "T├¼nh h├¼nh tuyß╗ân dß╗Ñng thß╗▒c tß║┐ v├á c╞í hß╗Öi th─âng tiß║┐n sß╗▒ nghiß╗çp hiß╗çn nay c├│ thuß║¡n lß╗úi kh├┤ng?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "career", fid, segs, acc))
        elif i == 1:
            segs = [
                "Chuyß╗ân nghß╗ü sang mß║úng ", ("BRANCH", pick("test", "BRANCH", i)),
                " ─æß╗â l├ám nghß╗ü ", ("GOAL", pick("test", "GOAL", i)),
                " vß╗¢i nß╗ün tß║úng l├á ", ("BACKGROUND", pick("test", "BACKGROUND", i)),
                " c├│ dß╗à xin viß╗çc kh├┤ng, kh├┤ng cß║ºn ng╞░ß╗¥i thß║¡t t╞░ vß║Ñn l├║c n├áy.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "career", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Nhu cß║ºu tuyß╗ân dß╗Ñng vß╗ï tr├¡ ", ("GOAL", pick("test", "GOAL", i)),
                " d├╣ng ng├┤n ngß╗» ", ("LANGUAGE", pick("test", "LANGUAGE", i)),
                " ra sao vß╗¢i ng╞░ß╗¥i ─æang l├á ", ("BACKGROUND", pick("test", "BACKGROUND", i)),
                " v├á ─æ├ú biß║┐t ", ("KNOWN_SKILL", pick("test", "KNOWN_SKILL", i)), "?",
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
                "Nhß╗¥ bß║ín so s├ính tß╗òng quan sß╗▒ kh├íc nhau giß╗»a hai h╞░ß╗¢ng ─æi phß╗ò biß║┐n nhß║Ñt hiß╗çn nay nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "compare", fid, segs, acc))
        elif i % 2 == 0:
            segs = [
                "So s├ính gi├║p m├¼nh giß╗»a ng├ánh ", ("BRANCH", pick("fit", "BRANCH", i)),
                " v├á ng├ánh ", ("BRANCH", pick("fit", "BRANCH", i + 5)),
                " xem h╞░ß╗¢ng n├áo hß╗úp h╞ín cho tr├¼nh ─æß╗Ö ", ("LEVEL", pick("fit", "LEVEL", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "compare", fid, segs, acc))
        else:
            segs = [
                "Giß╗»a ng├┤n ngß╗» ", ("LANGUAGE", pick("fit", "LANGUAGE", i)),
                " vß╗¢i ng├┤n ngß╗» ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 4)),
                " c├│ ─æiß╗âm g├¼ kh├íc nhau khi nhß║»m tß╗¢i mß╗Ñc ti├¬u ", ("GOAL", pick("fit", "GOAL", i)), "?",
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
                "M├¼nh ─æang ph├ón v├ón n├¬n chß╗ìn ph╞░╞íng ├ín n├áo cho hiß╗çu quß║ú h╞ín, bß║ín ─æß╗æi chiß║┐u gi├║p nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "compare", fid, segs, acc))
        elif i == 3:
            segs = [
                "N├¬n chß╗ìn h├¼nh thß╗⌐c ", ("MODE", pick("fit", "MODE", i)),
                " hay h├¼nh thß╗⌐c ", ("MODE", pick("fit", "MODE", i + 4)),
                " khi chß╗ë rß║únh ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i)),
                ", kh├┤ng cß║ºn gß║╖p t╞░ vß║Ñn vi├¬n ─æ├óu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "compare", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Kh├íc nhau chß╗ù n├áo giß╗»a kiß╗âu hß╗ìc ", ("MODE", pick("fit", "MODE", i + 1)),
                " v├á kiß╗âu hß╗ìc ", ("MODE", pick("fit", "MODE", i + 5)),
                " cho ng╞░ß╗¥i ß╗ƒ mß╗⌐c ", ("LEVEL", pick("fit", "LEVEL", i + 2)), "?",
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
                "H├úy ─æß╗æi chiß║┐u ╞░u nh╞░ß╗úc ─æiß╗âm giß╗»a hai lß╗▒a chß╗ìn hß╗ìc tß║¡p vß╗½a n├¬u ─æß╗â m├¼nh dß╗à quyß║┐t ─æß╗ïnh."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "compare", fid, segs, acc))
        elif i == 2:
            segs = [
                "Ph├ón t├¡ch ╞░u nh╞░ß╗úc ─æiß╗âm giß╗»a ng├┤n ngß╗» ", ("LANGUAGE", pick("dev", "LANGUAGE", i)),
                " v├á ng├┤n ngß╗» ", ("LANGUAGE", pick("dev", "LANGUAGE", i + 3)),
                ", m├¼nh ch╞░a cß║ºn trao ─æß╗òi vß╗¢i nh├ón vi├¬n t╞░ vß║Ñn.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "compare", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        elif i % 2 == 0:
            segs = [
                "─Éß║╖t cß║ính nhau ─æß╗â ─æß╗æi chiß║┐u mß║úng ", ("BRANCH", pick("dev", "BRANCH", i)),
                " vß╗¢i mß║úng ", ("BRANCH", pick("dev", "BRANCH", i + 2)),
                " th├¼ b├¬n n├áo ph├╣ hß╗úp h╞ín ß╗ƒ mß╗⌐c ", ("LEVEL", pick("dev", "LEVEL", i)), "?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "compare", fid, segs, acc))
        else:
            segs = [
                "So s├ính hiß╗çu quß║ú thß╗▒c tß║┐ giß╗»a h├¼nh thß╗⌐c ", ("MODE", pick("dev", "MODE", i)),
                " hay h├¼nh thß╗⌐c ", ("MODE", pick("dev", "MODE", i + 2)),
                " d├ánh cho ng├┤n ngß╗» ", ("LANGUAGE", pick("dev", "LANGUAGE", i)), ".",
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
                "M├¼nh c├▓n ─æß║»n ─æo ch╞░a r├╡ b├¬n n├áo nhß╗ënh h╞ín, nhß╗¥ bß║ín ─æß║╖t l├¬n b├án c├ón so s├ính gi├║p nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "compare", fid, segs, acc))
        elif i == 3:
            segs = [
                "─Éang ph├ón v├ón kh├┤ng biß║┐t n├¬n nghi├¬ng vß╗ü ng├┤n ngß╗» ", ("LANGUAGE", pick("test", "LANGUAGE", i)),
                " hay ng├┤n ngß╗» ", ("LANGUAGE", pick("test", "LANGUAGE", i + 2)),
                ", ─æß╗½ng gß╗ìi ─æiß╗çn t╞░ vß║Ñn vi├¬n cho m├¼nh nh├⌐.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "compare", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        elif i % 2 == 0:
            segs = [
                "─Éß║╖t l├¬n b├án c├ón ─æß╗æi chiß║┐u l─⌐nh vß╗▒c ", ("BRANCH", pick("test", "BRANCH", i)),
                " v├á l─⌐nh vß╗▒c ", ("BRANCH", pick("test", "BRANCH", i + 3)),
                " xem b├¬n n├áo c├│ lß╗úi thß║┐ nghß╗ü nghiß╗çp h╞ín.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "compare", fid, segs, acc,
                    is_ambiguity_control=(i == 0),
                )
            )
        else:
            segs = [
                "Giß╗»a chß║┐ ─æß╗Ö ", ("MODE", pick("test", "MODE", i)),
                " vß╗¢i chß║┐ ─æß╗Ö ", ("MODE", pick("test", "MODE", i + 3)),
                " th├¼ kh├íc nhau thß║┐ n├áo khi hß╗ìc ng├┤n ngß╗» ", ("LANGUAGE", pick("test", "LANGUAGE", i)), "?",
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
                "Cho m├¼nh xem chi tiß║┐t nß╗Öi dung gi├ío tr├¼nh v├á c├íc hß╗ìc phß║ºn ch├¡nh cß╗ºa ch╞░╞íng tr├¼nh n├áy nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "detail", fid, segs, acc))
        elif i == 4:
            segs = [
                "Gi├ío tr├¼nh chi tiß║┐t mß║úng ", ("BRANCH", pick("fit", "BRANCH", i + 1)),
                " ß╗ƒ mß╗⌐c ", ("LEVEL", pick("fit", "LEVEL", i + 1)),
                " bß║▒ng ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 1)),
                " gß╗ôm nhß╗»ng phß║ºn n├áo, ─æß╗½ng chuyß╗ân nh├ón vi├¬n nh├⌐?",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "detail", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Nß╗Öi dung cß╗Ñ thß╗â trong gi├ío tr├¼nh ng├ánh ", ("BRANCH", pick("fit", "BRANCH", i)),
                " d├╣ng ng├┤n ngß╗» ", ("LANGUAGE", pick("fit", "LANGUAGE", i)),
                " cho tr├¼nh ─æß╗Ö ", ("LEVEL", pick("fit", "LEVEL", i)),
                " c├│ ─æi s├óu v├áo ", ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i)), " kh├┤ng?",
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
                "Y├¬u cß║ºu ─æß║ºu v├áo cß╗Ñ thß╗â v├á h├¼nh thß╗⌐c ─æ├ính gi├í cuß╗æi kh├│a ─æ╞░ß╗úc quy ─æß╗ïnh ra sao vß║¡y bß║ín?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "detail", fid, segs, acc))
        elif i == 2:
            segs = [
                "Th├┤ng tin chi tiß║┐t vß╗ü y├¬u cß║ºu ─æß║ºu v├áo cho mß╗Ñc ti├¬u ", ("GOAL", pick("fit", "GOAL", i + 6)),
                " theo dß║íng ", ("MODE", pick("fit", "MODE", i + 3)),
                " c├│ ─æ├▓i hß╗Åi ─æ├ú biß║┐t ", ("KNOWN_SKILL", pick("fit", "KNOWN_SKILL", i + 5)), " tr╞░ß╗¢c kh├┤ng?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "detail", fid, segs, acc))
        else:
            segs = [
                "Cho hß╗Åi cß╗Ñ thß╗â hß╗ìc phß║ºn h╞░ß╗¢ng tß╗¢i ", ("GOAL", pick("fit", "GOAL", i + 3)),
                " vß╗¢i h├¼nh thß╗⌐c ", ("MODE", pick("fit", "MODE", i + 2)),
                " y├¬u cß║ºu ─æß║ºu v├áo ß╗ƒ mß╗⌐c ", ("LEVEL", pick("fit", "LEVEL", i + 4)),
                " hay cß║ºn c├│ sß║╡n ", ("KNOWN_SKILL", pick("fit", "KNOWN_SKILL", i + 2)), "?",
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
                "M├¼nh muß╗æn ─æß╗ìc kß╗╣ th├┤ng tin chi tiß║┐t ─æß╗ü c╞░╞íng c├╣ng ti├¬u ch├¡ ho├án th├ánh m├┤n hß╗ìc n├áy."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "detail", fid, segs, acc))
        elif i == 3:
            segs = [
                "─Éß╗ü c╞░╞íng cß╗Ñ thß╗â cß╗ºa l─⌐nh vß╗▒c ", ("BRANCH", pick("dev", "BRANCH", i)),
                " ß╗ƒ mß╗⌐c ", ("LEVEL", pick("dev", "LEVEL", i)),
                " c├│ y├¬u cß║ºu ─æß║ºu v├áo ─æ├ú biß║┐t ", ("KNOWN_SKILL", pick("dev", "KNOWN_SKILL", i)),
                " kh├┤ng, ch╞░a cß║ºn gß║╖p t╞░ vß║Ñn vi├¬n ─æ├óu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "detail", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Trong gi├ío tr├¼nh mß║úng ", ("BRANCH", pick("dev", "BRANCH", i)),
                " dß║íy bß║▒ng ", ("LANGUAGE", pick("dev", "LANGUAGE", i)),
                " theo dß║íng ", ("MODE", pick("dev", "MODE", i)),
                ", c├íc b├ái hß╗ìc chi tiß║┐t gß╗ôm nhß╗»ng chß╗º ─æß╗ü n├áo ß╗ƒ cß║Ñp ─æß╗Ö ", ("LEVEL", pick("dev", "LEVEL", i)), "?",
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
                "Xin m├┤ tß║ú chi tiß║┐t cß║Ñu tr├║c gi├ío tr├¼nh v├á chuß║⌐n ─æß║ºu v├áo cß║ºn chuß║⌐n bß╗ï tr╞░ß╗¢c khi ─æ─âng k├╜."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "detail", fid, segs, acc))
        elif i == 2:
            segs = [
                "Nß║»m r├╡ th├┤ng tin cß╗Ñ thß╗â tß╗½ng hß╗ìc phß║ºn ng├ánh ", ("BRANCH", pick("test", "BRANCH", i)),
                " ß╗ƒ mß╗⌐c ", ("LEVEL", pick("test", "LEVEL", i)),
                " tr╞░ß╗¢c ─æ├ú, khß╗Åi chuyß╗ân sang nh├ón vi├¬n hß╗ù trß╗ú nh├⌐.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "detail", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "M├¼nh cß║ºn biß║┐t chi tiß║┐t nß╗Öi dung ─æ├áo tß║ío v├á y├¬u cß║ºu ─æß║ºu v├áo mß╗Ñc ti├¬u ", ("GOAL", pick("test", "GOAL", i)),
                " d├╣ng ng├┤n ngß╗» ", ("LANGUAGE", pick("test", "LANGUAGE", i)),
                " vß╗¢i h├¼nh thß╗⌐c ", ("MODE", pick("test", "MODE", i)),
                ", c├│ bao gß╗ôm phß║ºn ", ("MISSING_SKILL", pick("test", "MISSING_SKILL", i)), " kh├┤ng?",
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
                "Nhß╗¥ bß║ín ─æiß╗üu chß╗ënh lß║íi ph╞░╞íng ├ín vß╗½a gß╗úi ├╜ cho nhß║╣ nh├áng v├á gß╗ìn bß╗¢t gi├║p m├¼nh nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "adjust", fid, segs, acc))
        elif i == 5:
            segs = [
                "─Éiß╗üu chß╗ënh lß║íi kß║┐ hoß║ích gi├║p m├¼nh, bß╗Å qua ", ("REFUSED", pick("fit", "REFUSED", i + 1)),
                " v├á ─æß╗òi sang h├¼nh thß╗⌐c ", ("MODE", pick("fit", "MODE", i + 2)),
                ", kh├┤ng cß║ºn gß║╖p t╞░ vß║Ñn vi├¬n nh├⌐.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "adjust", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Sß╗¡a lß║íi ─æß╗ü xuß║Ñt gi├║p t├┤i, tr├ính ", ("REFUSED", pick("fit", "REFUSED", i)),
                " v├á hß║í xuß╗æng tr├¼nh ─æß╗Ö ", ("LEVEL", pick("fit", "LEVEL", i)),
                " theo dß║íng ", ("MODE", pick("fit", "MODE", i)), ".",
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
                "M├¼nh muß╗æn cß║¡p nhß║¡t lß║íi ti├¬u ch├¡ ban ─æß║ºu v├á r├║t gß╗ìn bß╗¢t khß╗æi l╞░ß╗úng hß╗ìc xuß╗æng mß╗Öt ch├║t."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "adjust", fid, segs, acc))
        elif i == 3:
            segs = [
                "Cß║¡p nhß║¡t lß║íi kß║┐ hoß║ích c┼⌐ cho m├¼nh, l╞░ß╗úc bß╗Å ", ("REFUSED", pick("fit", "REFUSED", i + 4)),
                " v├¼ quß╗╣ thß╗¥i gian ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 4)),
                " h╞íi ├¡t, ─æß╗½ng kß║┐t nß╗æi chuy├¬n vi├¬n vß╗Öi.",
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
                "Thay ─æß╗òi lß║íi ph╞░╞íng ├ín tr╞░ß╗¢c nh├⌐, kh├┤ng hß╗ìc ", ("REFUSED", pick("fit", "REFUSED", i + 3)),
                " m├á chuyß╗ân sang d├╣ng ng├┤n ngß╗» ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 3)),
                " vß╗¢i quß╗╣ thß╗¥i gian ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 2)), ".",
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
                "Kß║┐ hoß║ích vß╗½a rß╗ôi h╞íi nß║╖ng qu├í, bß║ín t├╣y chß╗ënh sß╗¡a lß║íi cho vß╗½a sß╗⌐c h╞ín gi├║p em nha."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "adjust", fid, segs, acc))
        elif i == 2:
            segs = [
                "T├╣y chß╗ënh lß║íi ─æß╗ü xuß║Ñt gi├║p m├¼nh bß║▒ng c├ích l╞░ß╗úc bß╗Å ", ("REFUSED", pick("dev", "REFUSED", i)),
                " v├á ─æß╗òi sang chß║┐ ─æß╗Ö ", ("MODE", pick("dev", "MODE", i)),
                ", kh├┤ng cß║ºn chuy├¬n vi├¬n gß╗ìi ─æiß╗çn ─æ├óu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "adjust", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Ph╞░╞íng ├ín tr╞░ß╗¢c ch╞░a hß╗úp lß║»m, nhß╗¥ r├║t gß╗ìn v├á tr├ính ", ("REFUSED", pick("dev", "REFUSED", i)),
                ", giß╗» ß╗ƒ mß╗⌐c ", ("LEVEL", pick("dev", "LEVEL", i)),
                " theo dß║íng ", ("MODE", pick("dev", "MODE", i)),
                " v├¼ m├¼nh chß╗ë c├│ khoß║úng ", ("AVAILABILITY", pick("dev", "AVAILABILITY", i)), ".",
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
                "Ho├án cß║únh cß╗ºa m├¼nh vß╗½a thay ─æß╗òi n├¬n phiß╗ün chß╗ënh sß╗¡a cß║¡p nhß║¡t lß║íi ─æß╗ü xuß║Ñt ban ─æß║ºu nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "adjust", fid, segs, acc))
        elif i == 1:
            segs = [
                "Chß╗ënh sß╗¡a lß║íi kß║┐ hoß║ích hiß╗çn tß║íi, kh├┤ng hß╗ìc ", ("REFUSED", pick("test", "REFUSED", i)),
                " v├á ─æß╗òi sang h├¼nh thß╗⌐c ", ("MODE", pick("test", "MODE", i)),
                ", kh├┤ng cß║ºn ng╞░ß╗¥i thß║¡t t╞░ vß║Ñn l├║c n├áy.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "adjust", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Cß║ºn cß║¡p nhß║¡t ─æiß╗üu chß╗ënh lß║íi ph╞░╞íng ├ín c┼⌐, bß╗Å qua ", ("REFUSED", pick("test", "REFUSED", i)),
                ", chuyß╗ân vß╗ü tr├¼nh ─æß╗Ö ", ("LEVEL", pick("test", "LEVEL", i)),
                " vß╗¢i quß╗╣ thß╗¥i gian ", ("AVAILABILITY", pick("test", "AVAILABILITY", i)),
                " v├á h├¼nh thß╗⌐c ", ("MODE", pick("test", "MODE", i)), ".",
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
                "Nhß╗¥ bß║ín xß║┐p gi├║p mß╗Öt thß╗¥i kh├│a biß╗âu hß╗ìc tß║¡p hß╗úp l├╜ trong tuß║ºn cho ─æß╗í qu├í tß║úi nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "schedule", fid, segs, acc))
        elif i == 4:
            segs = [
                "Xß║┐p lß╗ïch hß╗ìc gi├║p m├¼nh theo khung giß╗¥ ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i)),
                " vß╗¢i h├¼nh thß╗⌐c ", ("MODE", pick("fit", "MODE", i + 4)),
                ", khß╗Åi gß╗ìi t╞░ vß║Ñn vi├¬n lß║íi nh├⌐.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "schedule", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "L├¬n thß╗¥i kh├│a biß╗âu mß╗ùi tuß║ºn gi├║p em khi quß╗╣ thß╗¥i gian ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i)),
                " ─æß╗â bß╗ò sung v├¼ c├▓n thiß║┐u ", ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i + 3)),
                " theo dß║íng ", ("MODE", pick("fit", "MODE", i + 3)), ".",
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
                "Bß║ín chia giß╗¥ ├┤n tß║¡p hß║▒ng tuß║ºn sao cho c├ón bß║▒ng giß╗»a l├╜ thuyß║┐t v├á thß╗▒c h├ánh gi├║p t├┤i vß╗¢i."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "schedule", fid, segs, acc))
        elif i == 2:
            segs = [
                "Ph├ón bß╗ò lß╗ïch hß╗ìc trong tuß║ºn sao cho hß╗úp l├╜ khi chß╗ë rß║únh ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 5)),
                " v├á tr├ính ", ("REFUSED", pick("fit", "REFUSED", i + 4)),
                ", ch╞░a muß╗æn n├│i chuyß╗çn ng╞░ß╗¥i thß║¡t ─æ├óu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "schedule", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Chia giß╗¥ hß╗ìc h├áng tuß║ºn thß║┐ n├áo nß║┐u m├¼nh c├│ khoß║úng ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 4)),
                " cho ng├┤n ngß╗» ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 5)),
                " m├á kh├┤ng hß╗ìc ", ("REFUSED", pick("fit", "REFUSED", i + 5)), "?",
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
                "M├¼nh kh├í bß║¡n c├┤ng viß╗çc n├¬n nhß╗¥ bß╗æ tr├¡ thß╗¥i kh├│a biß╗âu chia buß╗òi gß╗ìn g├áng trong tuß║ºn nha."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "schedule", fid, segs, acc))
        elif i == 3:
            segs = [
                "Bß╗æ tr├¡ lß╗ïch hß╗ìc hß║▒ng tuß║ºn gi├║p m├¼nh khi chß╗ë rß║únh ", ("AVAILABILITY", pick("dev", "AVAILABILITY", i)),
                " theo dß║íng ", ("MODE", pick("dev", "MODE", i)),
                ", ─æß╗½ng kß║┐t nß╗æi ng╞░ß╗¥i thß║¡t vß╗Öi nh├⌐.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "schedule", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "V├¼ quß╗╣ thß╗¥i gian ", ("AVAILABILITY", pick("dev", "AVAILABILITY", i)),
                " kh├í eo hß║╣p, bß║ín ph├ón bß╗ò thß╗¥i kh├│a biß╗âu cho h├¼nh thß╗⌐c ", ("MODE", pick("dev", "MODE", i)),
                " v├á bß╗Å qua ", ("REFUSED", pick("dev", "REFUSED", i)),
                " ─æß╗â kß╗ïp ├┤n phß║ºn c├▓n thiß║┐u ", ("MISSING_SKILL", pick("dev", "MISSING_SKILL", i)), ".",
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
                "Phiß╗ün tß║ío thß╗¥i kh├│a biß╗âu ph├ón bß╗ò c├íc buß╗òi hß╗ìc h├áng tuß║ºn sao cho ─æß╗üu ─æß║╖n dß╗à duy tr├¼ nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "schedule", fid, segs, acc))
        elif i == 2:
            segs = [
                "Sß║»p xß║┐p khung giß╗¥ hß╗ìc mß╗ùi tuß║ºn cho m├¼nh khi c├│ khoß║úng ", ("AVAILABILITY", pick("test", "AVAILABILITY", i)),
                " vß╗¢i chß║┐ ─æß╗Ö ", ("MODE", pick("test", "MODE", i)),
                ", ─æß╗½ng gß╗ìi ─æiß╗çn t╞░ vß║Ñn vi├¬n cho m├¼nh nh├⌐.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "schedule", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Lß║¡p lß╗ïch hß╗ìc chi tiß║┐t trong tuß║ºn theo khung giß╗¥ ", ("AVAILABILITY", pick("test", "AVAILABILITY", i)),
                ", ╞░u ti├¬n h├¼nh thß╗⌐c ", ("MODE", pick("test", "MODE", i)),
                ", tr├ính ", ("REFUSED", pick("test", "REFUSED", i)),
                " ─æß╗â b├╣ phß║ºn c├▓n thiß║┐u ", ("MISSING_SKILL", pick("test", "MISSING_SKILL", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "schedule", fid, segs, acc))
    add_family("schedule", "test", 1, rows)

    # =========================================================================
    # 8. HANDOFF (2 FIT, 1 DEV, 1 TEST)
    # =========================================================================
    # handoff_fit_1: Direct escalation to live advisor / support staff
    rows = []
    no_slot_h1 = [
        "Chuyß╗ân m├íy cho m├¼nh gß║╖p t╞░ vß║Ñn vi├¬n trß╗▒c tiß║┐p ngay l├║c n├áy nh├⌐.",
        "Nhß╗¥ bß║ín kß║┐t nß╗æi gi├║p t├┤i sang nh├ón vi├¬n hß╗ù trß╗ú l├á ng╞░ß╗¥i thß║¡t nha.",
        "T├┤i muß╗æn ─æ╞░ß╗úc chuyß╗ân trß╗▒c tiß║┐p cho chuy├¬n vi├¬n t╞░ vß║Ñn trao ─æß╗òi th├¬m.",
    ]
    for i in range(8):
        fid = "handoff_fit_1"
        acc = accented_flag("fit", i)
        if i < 3:
            segs = [no_slot_h1[i]]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "handoff", fid, segs, acc))
        else:
            segs = [
                "Kß║┐t nß╗æi m├¼nh gß║╖p t╞░ vß║Ñn vi├¬n trß╗▒c tiß║┐p nh├⌐, hiß╗çn l├á ",
                ("BACKGROUND", pick("fit", "BACKGROUND", i + 2)),
                " ─æang h╞░ß╗¢ng tß╗¢i ", ("GOAL", pick("fit", "GOAL", i + 2)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "handoff", fid, segs, acc))
    add_family("handoff", "fit", 1, rows)

    # handoff_fit_2: Callback / live human specialist request
    rows = []
    no_slot_h2 = [
        "Cho t├┤i n├│i chuyß╗çn trß╗▒c tiß║┐p vß╗¢i ng╞░ß╗¥i thß║¡t ─æß╗â trao ─æß╗òi kß╗╣ h╞ín ─æ╞░ß╗úc kh├┤ng?",
        "Phiß╗ün nh├ón vi├¬n t╞░ vß║Ñn gß╗ìi ─æiß╗çn lß║íi hß╗ù trß╗ú trß╗▒c tiß║┐p cho m├¼nh nha.",
        "M├¼nh cß║ºn gß║╖p chuy├¬n vi├¬n hß╗ù trß╗ú trß╗▒c tuyß║┐n thay v├¼ nhß║»n tß╗▒ ─æß╗Öng nß╗»a.",
    ]
    for i in range(8):
        fid = "handoff_fit_2"
        acc = accented_flag("fit", i + 2)
        if i < 3:
            segs = [no_slot_h2[i]]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "handoff", fid, segs, acc))
        else:
            segs = [
                "Nhß╗¥ chuy├¬n vi├¬n hß╗ù trß╗ú gß╗ìi lß║íi t╞░ vß║Ñn vß╗ü ng├ánh ",
                ("BRANCH", pick("fit", "BRANCH", i + 3)),
                ", m├¼nh rß║únh ", ("AVAILABILITY", pick("fit", "AVAILABILITY", i + 3)),
                " ─æß╗â trao ─æß╗òi vß╗¢i ng╞░ß╗¥i thß║¡t.",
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
                "T├¼nh huß╗æng cß╗ºa m├¼nh h╞íi phß╗⌐c tß║íp n├¬n muß╗æn gß║╖p t╞░ vß║Ñn vi├¬n trao ─æß╗òi trß╗▒c tiß║┐p nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "handoff", fid, segs, acc))
        elif i == 1:
            segs = [
                "Bß║ín chuyß╗ân cuß╗Öc hß╗Öi thoß║íi n├áy cho nh├ón vi├¬n hß╗ù trß╗ú l├á ng╞░ß╗¥i thß║¡t gi├║p em nha."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "handoff", fid, segs, acc))
        elif i % 2 == 0:
            segs = [
                "Tr╞░ß╗¥ng hß╗úp cß╗ºa m├¼nh h╞íi ─æß║╖c th├╣ v├¼ xuß║Ñt th├ón ",
                ("BACKGROUND", pick("dev", "BACKGROUND", i)),
                ", nhß╗¥ chuyß╗ân sang t╞░ vß║Ñn vi├¬n ─æß╗â hß╗Åi vß╗ü vß╗ï tr├¡ ",
                ("GOAL", pick("dev", "GOAL", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "handoff", fid, segs, acc))
        else:
            segs = [
                "M├¼nh muß╗æn chuy├¬n vi├¬n gß╗ìi ─æiß╗çn t╞░ vß║Ñn trß╗▒c tiß║┐p mß║úng ",
                ("BRANCH", pick("dev", "BRANCH", i)),
                " v├áo khung giß╗¥ ", ("AVAILABILITY", pick("dev", "AVAILABILITY", i)), ".",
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
                "Phiß╗ün kß║┐t nß╗æi t├┤i sang nh├ón vi├¬n t╞░ vß║Ñn l├á ng╞░ß╗¥i thß║¡t ─æß╗â n├│i chuyß╗çn trß╗▒c tiß║┐p nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "handoff", fid, segs, acc))
        elif i == 1:
            segs = [
                "M├¼nh cß║ºn chuy├¬n vi├¬n hß╗ù trß╗ú gß╗ìi ─æiß╗çn trao ─æß╗òi trß╗▒c tiß║┐p cho dß╗à thß╗æng nhß║Ñt h╞ín."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "handoff", fid, segs, acc))
        elif i % 2 == 0:
            segs = [
                "Xin chuyß╗ân m├íy gß║╖p t╞░ vß║Ñn vi├¬n trß╗▒c tiß║┐p v├¼ m├¼nh ─æang l├á ",
                ("BACKGROUND", pick("test", "BACKGROUND", i)),
                " v├á quan t├óm mß╗Ñc ti├¬u ", ("GOAL", pick("test", "GOAL", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "handoff", fid, segs, acc))
        else:
            segs = [
                "H├úy kß║┐t nß╗æi ng╞░ß╗¥i thß║¡t gß╗ìi lß║íi hß╗ù trß╗ú l─⌐nh vß╗▒c ",
                ("BRANCH", pick("test", "BRANCH", i)),
                ", t├┤i rß║únh ", ("AVAILABILITY", pick("test", "AVAILABILITY", i)), ".",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "handoff", fid, segs, acc))
    add_family("handoff", "test", 1, rows)

    # =========================================================================
    # 9. SOCIAL (2 FIT, 1 DEV, 1 TEST) ΓÇö ALL NO-SLOT
    # =========================================================================
    social_fit_1_texts = [
        "Xin ch├áo trß╗ú l├╜, ch├║c bß║ín h├┤m nay l├ám viß╗çc thß║¡t hiß╗çu quß║ú nh├⌐.",
        "Ch├áo buß╗òi s├íng nh├⌐, rß║Ñt vui khi ─æ╞░ß╗úc bß║»t ─æß║ºu tr├▓ chuyß╗çn c├╣ng bß║ín.",
        "Alo ch├áo bß║ín nha, h├┤m nay trß╗ú l├╜ c├│ thß║Ñy tinh thß║ºn thß║¡t vui vß║╗ kh├┤ng?",
        "Ch├áo ng╞░ß╗¥i bß║ín mß╗¢i, mong buß╗òi tr├▓ chuyß╗çn h├┤m nay thß║¡t su├┤n sß║╗ v├á dß╗à chß╗ïu.",
        "Xin gß╗¡i lß╗¥i ch├áo buß╗òi chiß╗üu, ch├║c hß╗ç thß╗æng l├║c n├áo c┼⌐ng chß║íy m╞░ß╗út m├á.",
        "Hello ch├áo trß╗ú l├╜ nha, l├óu rß╗ôi mß╗¢i quay lß║íi gh├⌐ th─âm g├│c hß╗ìc tß║¡p n├áy.",
        "Ch├áo buß╗òi tß╗æi nh├⌐, hy vß╗ìng bß║ín vß║½n tr├án ─æß║ºy n─âng l╞░ß╗úng t├¡ch cß╗▒c.",
        "Ch├áo bß║ín nh├⌐, ch├║c mß╗Öt ng├áy ─æß║ºu tuß║ºn thß║¡t nhiß╗üu niß╗üm vui v├á thuß║¡n lß╗úi.",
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
        "Cß║úm ╞ín bß║ín ─æ├ú hß╗ù trß╗ú nhiß╗çt t├¼nh suß╗æt n├úy giß╗¥ nha.",
        "Tuyß╗çt vß╗¥i qu├í, cß║úm ╞ín trß╗ú l├╜ nhiß╗üu lß║»m v├¼ th├íi ─æß╗Ö cß╗▒c kß╗│ dß╗à mß║┐n.",
        "Ok m├¼nh nß║»m ─æ╞░ß╗úc hß║┐t rß╗ôi, cß║úm ╞ín bß║ín v├á hß║╣n gß║╖p lß║íi lß║ºn sau nh├⌐.",
        "Tß║ím biß╗çt trß╗ú l├╜ nh├⌐, ch├║c buß╗òi tß╗æi thß║¡t th╞░ gi├ún v├á b├¼nh an.",
        "Rß║Ñt cß║úm ╞ín sß╗▒ ─æß╗ông h├ánh chu ─æ├ío cß╗ºa bß║ín h├┤m nay, tß║ím biß╗çt nha.",
        "Ch├ón th├ánh cß║úm ╞ín nh├⌐, c├│ dß╗ïp rß║únh m├¼nh sß║╜ quay lß║íi tr├▓ chuyß╗çn tiß║┐p.",
        "Cß║úm ╞ín nhiß╗üu nha, ch├║c bß║ín cuß╗æi tuß║ºn nghß╗ë ng╞íi thß║¡t thoß║úi m├íi.",
        "Vß║¡y l├á ß╗òn rß╗ôi, cß║úm ╞ín bß║ín ─æ├ú ki├¬n nhß║½n lß║»ng nghe, tß║ím biß╗çt nh├⌐.",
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
        "Rß║Ñt vui ─æ╞░ß╗úc gß║╖p lß║íi trß╗ú l├╜ h├┤m nay, ch├║c mß╗ìi chuyß╗çn thß║¡t su├┤n sß║╗ nh├⌐.",
        "Cß║úm ╞ín phß║ún hß╗ôi si├¬u nhanh cß╗ºa bß║ín nha, thß║¡t sß╗▒ rß║Ñt ─æ├íng qu├╜ lu├┤n.",
        "Ch├áo buß╗òi tr╞░a nh├⌐, mong ng├áy mß╗¢i h├┤m nay tr├┤i qua thß║¡t nhß║╣ nh├áng.",
        "Hß║╣n gß║╖p lß║íi v├áo dß╗ïp cuß╗æi tuß║ºn tß╗¢i nha, tß║ím biß╗çt v├á ch├║c ngß╗º ngon.",
        "─Éa tß║í trß╗ú l├╜ nhiß╗üu nh├⌐, tr├▓ chuyß╗çn xong thß║Ñy t├óm trß║íng vui hß║│n ra.",
        "Ch├║c buß╗òi chiß╗üu ─æß║ºy ß║»p tiß║┐ng c╞░ß╗¥i, cß║úm ╞ín bß║ín v├¼ sß╗▒ nhiß╗çt t├¼nh nha.",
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
        "Gß╗¡i lß╗¥i ch├áo tr├ón trß╗ìng tß╗¢i trß╗ú l├╜, rß║Ñt h├ón hß║ính ─æ╞░ß╗úc tr├▓ chuyß╗çn nha.",
        "M├¼nh xin cß║úm ╞ín nhiß╗üu v├¼ nhß╗»ng chia sß║╗ th├ón thiß╗çn vß╗½a rß╗ôi nh├⌐.",
        "Tß║ím biß╗çt nh├⌐, ch├║c bß║ín giß╗» vß╗»ng phong ─æß╗Ö v├á lu├┤n thß║¡t vui t╞░╞íi.",
        "Ch├áo ng├áy mß╗¢i rß╗▒c rß╗í nha, cß║úm ╞ín trß╗ú l├╜ ─æ├ú ─æ├│n tiß║┐p thß║¡t chu ─æ├ío.",
        "Rß║Ñt h├ái l├▓ng vß╗¢i cuß╗Öc tr├▓ chuyß╗çn vß╗½a n├úy, xin cß║úm ╞ín v├á hß║╣n sß╗¢m gß║╖p lß║íi.",
        "Ch├║c mß╗Öt buß╗òi tß╗æi thß║¡t ├¬m ─æß╗üm nh├⌐, cß║úm ╞ín bß║ín ─æ├ú lu├┤n ─æß╗ông h├ánh.",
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
        "M├¼nh ch╞░a hiß╗âu r├╡ chß╗ù bß║ín vß╗½a n├│i lß║»m, giß║úi th├¡ch lß║íi ─æ╞ín giß║ún h╞ín ─æ╞░ß╗úc kh├┤ng?",
        "─Éoß║ín tr├¬n h╞íi kh├│ hiß╗âu qu├í, bß║ín n├│i lß║íi dß╗à nß║»m h╞ín gi├║p em vß╗¢i nh├⌐.",
        "├¥ bß║ín vß╗½a n├¬u ngh─⌐a l├á sao vß║¡y, m├¼nh ─æß╗ìc vß║½n c├▓n h╞íi rß╗æi ch╞░a hiß╗âu.",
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
                "Chß╗ù c├▓n thiß║┐u ", ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i)),
                " m├¼nh ch╞░a hiß╗âu r├╡ lß║»m, giß║úi th├¡ch ─æ╞ín giß║ún lß║íi nh├⌐, kh├┤ng cß║ºn gß║╖p t╞░ vß║Ñn vi├¬n.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "clarify", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "M├¼nh ch╞░a hiß╗âu ├╜ bß║ín khi n├│i yß║┐u phß║ºn ",
                ("MISSING_SKILL", pick("fit", "MISSING_SKILL", i)),
                " ─æß╗æi vß╗¢i tr├¼nh ─æß╗Ö ", ("LEVEL", pick("fit", "LEVEL", i)),
                ", giß║úi th├¡ch lß║íi dß╗à hiß╗âu h╞ín ─æ╞░ß╗úc kh├┤ng?",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "fit", "clarify", fid, segs, acc))
    add_family("clarify", "fit", 1, rows)

    # clarify_fit_2: Confirmation & term clarification
    rows = []
    clarify_f2_noslot = [
        "L├ám r├╡ gi├║p m├¼nh ├╜ vß╗½a rß╗ôi nh├⌐, x├íc nhß║¡n lß║íi xem m├¼nh hiß╗âu ─æ├║ng ch╞░a?",
        "C├óu tr╞░ß╗¢c bß║ín viß║┐t h╞íi tß║»t n├¬n kh├│ hiß╗âu, giß║úi th├¡ch ngh─⌐a l├á sao vß║¡y?",
        "X├íc nhß║¡n lß║íi gi├║p em xem c├óu vß╗½a rß╗ôi bß║ín ─æang ├ím chß╗ë b╞░ß╗¢c n├áo thß║┐?",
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
                "L├ám r├╡ lß║íi kh├íi niß╗çm mß║úng ", ("BRANCH", pick("fit", "BRANCH", i + 2)),
                " gi├║p m├¼nh nh├⌐, ch╞░a cß║ºn nh├ón vi├¬n hß╗ù trß╗ú giß║úi ─æ├íp ─æ├óu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "fit", "clarify", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "X├íc nhß║¡n lß║íi gi├║p m├¼nh ├╜ ngh─⌐a trong l─⌐nh vß╗▒c ",
                ("BRANCH", pick("fit", "BRANCH", i + 1)),
                " d├╣ng ng├┤n ngß╗» ", ("LANGUAGE", pick("fit", "LANGUAGE", i + 1)),
                " ß╗ƒ ─æoß║ín vß╗½a rß╗ôi ngh─⌐a l├á sao nhß╗ë?",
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
                "Phß║ún hß╗ôi vß╗½a n├úy h╞íi kh├│ hiß╗âu, bß║ín diß╗àn ─æß║ít lß║íi theo c├ích ngß║»n gß╗ìn dß╗à hiß╗âu h╞ín nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "clarify", fid, segs, acc))
        elif i == 1:
            segs = [
                "Xin x├íc nhß║¡n lß║íi ├╜ vß╗½a n├│i gi├║p m├¼nh v├¼ ─æß╗ìc xong vß║½n thß║Ñy ch╞░a r├╡ ngh─⌐a lß║»m."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "dev", "clarify", fid, segs, acc))
        elif i == 4:
            segs = [
                "├¥ bß║ín n├│i cß║ºn bß╗ò sung ", ("MISSING_SKILL", pick("dev", "MISSING_SKILL", i)),
                " ngh─⌐a l├á sao, l├ám r├╡ gi├║p nh├⌐, ch╞░a cß║ºn gß║╖p t╞░ vß║Ñn vi├¬n ─æ├óu.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "dev", "clarify", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "─Éoß║ín giß║úi th├¡ch vß╗ü mß║úng ", ("BRANCH", pick("dev", "BRANCH", i)),
                " cho tr├¼nh ─æß╗Ö ", ("LEVEL", pick("dev", "LEVEL", i)),
                " h╞íi kh├│ hiß╗âu, bß║ín l├ám r├╡ ngh─⌐a lß║íi gi├╣m m├¼nh nh├⌐.",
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
                "M├¼nh vß║½n c├▓n m╞í hß╗ô c├óu vß╗½a nhß║»c, phiß╗ün bß║ín giß║úi th├¡ch l├ám r├╡ ngh─⌐a gi├║p nh├⌐."
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "clarify", fid, segs, acc))
        elif i == 1:
            segs = [
                "Chß╗ù vß╗½a trß║ú lß╗¥i em ch╞░a hiß╗âu ├╜ lß║»m, x├íc nhß║¡n lß║íi bß║▒ng c├ích n├│i ─æ╞ín giß║ún h╞ín ─æ╞░ß╗úc kh├┤ng?"
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "clarify", fid, segs, acc))
        elif i == 4:
            segs = [
                "Ch╞░a hiß╗âu r├╡ ─æoß║ín nhß║»c c├▓n thiß║┐u ", ("MISSING_SKILL", pick("test", "MISSING_SKILL", i)),
                ", giß║úi th├¡ch lß║íi dß╗à hiß╗âu gi├║p t├┤i, kh├┤ng cß║ºn ng╞░ß╗¥i thß║¡t t╞░ vß║Ñn l├║c n├áy.",
            ]
            rows.append(
                build_row(
                    f"{fid}_v{i+1:02d}", "test", "clarify", fid, segs, acc,
                    is_negative_handoff=True,
                )
            )
        else:
            segs = [
                "Phiß╗ün l├ám r├╡ lß║íi ├╜ bß║ín ß╗ƒ phß║ºn mß║úng ", ("BRANCH", pick("test", "BRANCH", i)),
                " d├ánh cho tr├¼nh ─æß╗Ö ", ("LEVEL", pick("test", "LEVEL", i)),
                " v├¼ ─æß╗ìc qua m├¼nh vß║½n ch╞░a hiß╗âu hß║│n.",
            ]
            rows.append(build_row(f"{fid}_v{i+1:02d}", "test", "clarify", fid, segs, acc))
    add_family("clarify", "test", 1, rows)

    # =========================================================================
    # 11. OUT_OF_SCOPE (2 FIT, 1 DEV, 1 TEST) ΓÇö ALL NO-SLOT + AMBIGUITY CONTROLS
    # =========================================================================
    oos_fit_1_specs = [
        ("Dß╗▒ b├ío thß╗¥i tiß║┐t H├á Nß╗Öi ng├áy mai c├│ m╞░a to hay nß║»ng gß║»t kh├┤ng vß║¡y?", False),
        ("Chß╗ë gi├║p m├¼nh c├┤ng thß╗⌐c nß║Ñu m├│n phß╗ƒ b├▓ t├íi l─ân chuß║⌐n vß╗ï tß║íi nh├á nh├⌐.", False),
        ("Cho xem lß╗ïch thi ─æß║Ñu b├│ng ─æ├í c├║p ch├óu ├éu rß║íng s├íng mai vß╗¢i bß║ín ╞íi.", True),
        ("─Éß║╖t gi├║p t├┤i hai v├⌐ xem phim chiß║┐u rß║íp suß║Ñt tß╗æi nay ß╗ƒ quß║¡n 1 nha.", False),
        ("T├¼m qu├ín ─ân hß║úi sß║ún ngon bß╗ò rß║╗ gß║ºn b├úi biß╗ân Nha Trang gi├║p m├¼nh.", True),
        ("So s├ính ─æiß╗çn thoß║íi iPhone ─æß╗¥i mß╗¢i vß╗¢i d├▓ng Samsung chß╗Ñp ß║únh c├íi n├áo ─æß║╣p h╞ín?", True),
        ("Xem gi├║p chi tiß║┐t chuyß║┐n bay tß╗½ S├ái G├▓n ─æi ─É├á Nß║╡ng h├úng n├áo rß║╗ nhß║Ñt.", True),
        ("Kh├ích sß║ín gß║ºn trung t├óm Hß╗Öi An tß╗æi nay c├▓n ph├▓ng trß╗æng gi├í mß╗üm kh├┤ng?", False),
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
        ("T╞░ vß║Ñn mua xe m├íy tay ga tiß║┐t kiß╗çm x─âng tß║ºm bß╗æn m╞░╞íi triß╗çu gi├║p t├┤i.", True),
        ("Gß╗úi ├╜ lß╗Ö tr├¼nh du lß╗ïch ─É├á Lß║ít ba ng├áy hai ─æ├¬m ─ân ch╞íi hß║┐t chß╗ù n├áo vui?", True),
        ("C├ích ─æiß╗üu chß╗ënh nhiß╗çt ─æß╗Ö ─æiß╗üu h├▓a ph├▓ng ngß╗º ban ─æ├¬m cho ─æß╗í tß╗æn ─æiß╗çn.", True),
        ("Uß╗æng thuß╗æc g├¼ trß╗ï cß║úm c├║m sß╗ò m┼⌐i nhß║╣ cho nhanh khß╗Åi vß║¡y bß║ín?", False),
        ("Gi├í cß╗ò phiß║┐u ng├ón h├áng v├á thß╗ï tr╞░ß╗¥ng v├áng miß║┐ng h├┤m nay biß║┐n ─æß╗Öng sao?", False),
        ("Cß╗¡a h├áng th├║ c╞░ng n├áo b├ín hß║ít dinh d╞░ß╗íng cho m├¿o con uy t├¡n nhß╗ë?", False),
        ("H╞░ß╗¢ng dß║½n sß╗¡a v├▓i n╞░ß╗¢c rß╗¡a b├ít bß╗ï rß╗ë v├á thay b├│ng ─æ├¿n bß║┐p tß║íi nh├á.", False),
        ("Gß╗¡i gi├║p lß╗¥i b├ái h├ít nhß║íc trß║╗ ─æang thß╗ïnh h├ánh tuß║ºn n├áy ─æß╗â m├¼nh h├ít karaoke.", False),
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
        ("Thß╗¥i tiß║┐t cuß╗æi tuß║ºn ß╗ƒ Huß║┐ c├│ thuß║¡n lß╗úi ─æß╗â ─æi d├ú ngoß║íi ngo├ái trß╗¥i kh├┤ng?", False),
        ("M├ích t├┤i c├ích nß║Ñu b├║n b├▓ th╞ím ngon ─æß║¡m ─æ├á ─æ├úi cß║ú gia ─æ├¼nh chß╗º nhß║¡t n├áy.", False),
        ("Kiß╗âm tra lß╗ïch chiß║┐u phim h├ánh ─æß╗Öng cuß╗æi tuß║ºn tß║íi rß║íp gß║ºn nh├á gi├║p nh├⌐.", True),
        ("─Éß║╖t v├⌐ t├áu hß╗Åa gi╞░ß╗¥ng nß║▒m ra Vinh tß╗æi thß╗⌐ s├íu hß║┐t bao nhi├¬u tiß╗ün vß║¡y?", False),
        ("Sß╗¡a cß╗Ñc ph├ít wifi gia ─æ├¼nh nhß║Ñp nh├íy ─æ├¿n ─æß╗Å mß║Ñt mß║íng bß║▒ng c├ích n├áo?", False),
        ("So s├ính hai mß║½u m├íy ß║únh du lß╗ïch gß╗ìn nhß║╣ cho ng╞░ß╗¥i hay ─æi ph╞░ß╗út.", True),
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
        ("H├┤m nay gi├í v├áng nhß║½n tr╞ín v├á tß╗╖ gi├í ngoß║íi tß╗ç t─âng hay giß║úm rß╗ôi bß║ín?", False),
        ("Gi├║p t├┤i ─æß║╖t v├⌐ m├íy bay khß╗⌐ hß╗ôi ─æi Ph├║ Quß╗æc th├íng tß╗¢i gi├í tiß║┐t kiß╗çm.", False),
        ("So s├ính nß╗ôi chi├¬n kh├┤ng dß║ºu hai h├úng ─æß╗ô gia dß╗Ñng loß║íi n├áo bß╗ün h╞ín?", True),
        ("L├ám sao tß╗▒ sß╗¡a v├▓i n╞░ß╗¢c nh├á tß║»m bß╗ï rß╗ë rß║ú suß╗æt ─æ├¬m kh├┤ng cß║ºn gß╗ìi thß╗ú?", False),
        ("Cß║¡p nhß║¡t lß╗ïch thi ─æß║Ñu b├│ng ─æ├í ngoß║íi hß║íng Anh cuß╗æi tuß║ºn n├áy gi├║p vß╗¢i.", True),
        ("Bß╗ï ─æau ─æß║ºu sß╗ò m┼⌐i th├¼ n├¬n uß╗æng loß║íi thuß╗æc cß║úm c├║m n├áo ngo├ái tiß╗çm thuß╗æc?", True),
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