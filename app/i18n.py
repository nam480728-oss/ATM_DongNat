"""Dịch chữ ở server (file CSV) theo đúng từ điển và quy tắc của app/static/i18n/i18n.js."""
import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

VI = re.compile(r"[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]", re.I)
WORD = re.compile(r"[a-zà-ỹđ]", re.I)
JOIN = re.compile(r" · | – |\. |: |, ")
SPLITS = (" · ", " – ", " | ", ". ", ": ", ", ", " (")
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()


def load() -> dict:
    """Từ điển trong en.js: phần giữa hai dấu ngoặc nhọn ngoài cùng là JSON hợp lệ."""
    src = (Path(__file__).parent / "static/i18n/en.js").read_text(encoding="utf8")
    return json.loads(src[src.index("{", src.index("I18N_EN")):src.rindex("}") + 1])


@lru_cache(maxsize=1)
def _tables():
    exact, patterns, phrases = {}, [], []
    for vi, en in load().items():
        if re.search(r"\{#?\}", vi):
            rx = re.compile("".join({"{}": r"([\s\S]*?)", "{#}": r"([\d.,]+)"}.get(p) or re.escape(p) for p in re.split(r"(\{#?\})", vi)))
            patterns.append((len(vi.replace("{}", "").strip()), rx, en))
        else:
            exact[vi] = en
            if " " in vi and len(vi) > 6:
                phrases.append((vi, en))
    patterns.sort(key=lambda p: -p[0])
    phrases.sort(key=lambda p: -len(p[0]))
    return exact, patterns, phrases


def _plain(s):
    s = "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c))
    return s.replace("đ", "d").replace("Đ", "D")


def _format(s):
    s = re.sub(r"(^|[^\d.,])(\d{1,3}(?:\.\d{3})+)(?!\d|\.\d)", lambda m: m[0] if m[2][0] == "0" else m[1] + m[2].replace(".", ","), s)
    s = re.sub(r"(^|[^\d,.])(\d+),(\d{1,2})(?![\d,])", r"\1\2.\3", s)
    s = re.sub(r"(\d)\s?đ(?![a-zà-ỹ])", r"\1 VND", s, flags=re.I)
    s = re.sub(r"(^|[^\d.,])1 (bottle|can|item|user|row|time|day|second|minute|donation|incident|visit)s\b", r"\g<1>1 \2", s)
    return re.sub(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b",
                  lambda m: f"{int(m[1])} {MONTHS[int(m[2]) - 1]} {m[3]}" if 0 < int(m[2]) < 13 else m[0], s)


def _lookup(s):
    exact = _tables()[0]
    low, cap = s[:1].lower() + s[1:], s[:1].upper() + s[1:]
    if s in exact:
        return exact[s]
    if s + "." in exact:
        return exact[s + "."].removesuffix(".")
    if low in exact:
        return exact[low][:1].upper() + exact[low][1:]
    if cap in exact:
        return exact[cap][:1].lower() + exact[cap][1:]
    return None


def _full(s, depth, loose=False):
    if not s:
        return s
    hit = _lookup(s)
    if hit is not None:
        return hit
    if not WORD.search(s):
        return s
    if depth > 6:
        return None
    def fill(en, m):
        return re.sub(r"\{(\d)(~?)\}", lambda g: _tr(m[int(g[1])] or "", depth + 1, bool(g[2])), en)
    hits = []
    for _, rx, en in _tables()[1]:                                  # 1. đúng một mẫu câu, giá trị chèn là chữ đơn giản
        m = rx.fullmatch(s)
        if m:
            if not any(x and JOIN.search(x) for x in m.groups()):
                return fill(en, m)
            hits.append((en, m))
    m = re.fullmatch(r"([\s\S]*?)(\s*[.,:;!?…)·]+)", s)               # 2. bỏ dấu câu ở cuối, số ở đầu, hoặc tách thành nhiều câu
    if m and m[1]:
        a = _full(m[1], depth + 1)
        if a is not None:
            return a + m[2]
    m = re.fullmatch(r"([^a-zà-ỹđ]+)([\s\S]+)", s, flags=re.I)
    if m:
        a = _full(m[2], depth + 1)
        if a is not None:
            return m[1] + a
    part = None
    for sep in SPLITS:
        if sep not in s:
            continue
        left, right = s.split(sep, 1)
        colon = _tables()[0].get(left + ":") if sep == ": " else None
        a, b = colon.rstrip(":") if colon else _full(left, depth + 1), _full(right, depth + 1)
        if a is not None and b is not None:
            return a + sep + b
        if part is None and (a is not None or b is not None):
            part = (left if a is None else a) + sep + (_tr(right, depth + 1) if b is None else b)
    if not hits and not VI.search(s):
        return s
    return fill(*hits[0]) if hits else part if loose else None                         # 3. mẫu câu có giá trị chèn dài, hoặc dịch được một phần


def _tr(s, depth=0, name=False):
    core = " ".join(s.split())
    if not core:
        return s
    r = _full(core, depth)
    if r is None:
        r = _full(core, depth, loose=True)
    if r is None:
        r = core
        if name:
            r = _plain(r)
        elif VI.search(r) and len(r) > 12:
            for vi, en in _tables()[2]:
                r = r.replace(vi, en)
    return s[:len(s) - len(s.lstrip())] + r + s[len(s.rstrip()):]


def to_english(value):
    """Chữ tiếng Việt -> tiếng Anh; số và giá trị khác giữ nguyên."""
    return _format(_tr(value)) if isinstance(value, str) else value
