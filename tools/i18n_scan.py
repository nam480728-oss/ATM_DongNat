"""Quét mọi chữ tiếng Việt hiện ra cho người dùng trong mã nguồn (HTML, JS, Python).

Dùng bởi tests/test_i18n.py: chữ nào chưa có bản tiếng Anh trong app/static/i18n/en.js thì test báo lỗi kèm chỗ của nó.
Chạy tay:  python tools/i18n_scan.py          -> in các chữ còn thiếu
           python tools/i18n_scan.py --all    -> in tất cả
Chỗ chèn giá trị (${x} của JS, {x} của f-string, {{ x }} của Jinja) được ghi là {}.
"""
import ast
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "app"
VI = re.compile(r"[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]", re.I)
# từ tiếng Việt viết không dấu (chỉ lấy từ không trùng tiếng Anh / mã lệnh)
PLAIN = re.compile(r"\b(an ninh|chia trang|trang (web|admin|sau|shop)|che camera|xem|khay|chai|mua|kho|lon|in voucher)\b", re.I)
ATTR = re.compile(r"""\b(?:title|placeholder|aria-label|alt|data-label|data-empty|content|label)=(?:"([^"]*)"|'([^']*)')""", re.S)
CODE = re.compile(r"^[\w./#:?=&{}-]+$|^[.#\[]|=>|[{;]\s*\w+:")            # tên lớp CSS, khóa, đường dẫn
TAG = re.compile(r"<(?:[^<>\"']|\"[^\"]*\"|'[^']*')*>", re.S)


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def html_parts(s: str):
    """Đoạn HTML (hoặc chữ thường) -> từng đoạn chữ: nội dung giữa các thẻ + thuộc tính người dùng đọc được."""
    if "<" in s and (TAG.search(s) or re.search(r"<\w", s)):
        for m in ATTR.finditer(s):
            yield m.group(1) if m.group(1) is not None else m.group(2)
        yield from TAG.split(s)
    else:
        yield s


def js_strings(src: str):
    """(dòng, chữ) của mọi chuỗi trong mã JS; chuỗi mẫu `..${x}..` -> '..{}..' và quét cả bên trong ${}."""
    i, n, prev = 0, len(src), ""
    stack = []                       # chuỗi mẫu đang mở: [các mảnh, vị trí đầu, độ sâu ngoặc]
    depth = 0

    def template(j, buf, start):
        """đọc tiếp chuỗi mẫu từ j; trả (vị trí, đã đóng?)"""
        while j < n:
            c = src[j]
            if c == "\\":
                buf.append({"n": "\n"}.get(src[j + 1], src[j + 1])); j += 2
            elif c == "`":
                return j + 1, True
            elif src.startswith("${", j):
                buf.append("{}"); return j + 2, False
            else:
                buf.append(c); j += 1
        return j, True

    while i < n:
        c = src[i]
        if src.startswith("//", i):
            i = src.find("\n", i); i = n if i < 0 else i
            continue
        if src.startswith("/*", i):
            i = src.find("*/", i) + 2
            continue
        if c in "'\"":
            j, buf = i + 1, []
            while src[j] != c:
                if src[j] == "\\":
                    buf.append({"n": "\n", "u": "\\u"}.get(src[j + 1], src[j + 1])); j += 2
                else:
                    buf.append(src[j]); j += 1
            yield i, "".join(buf)
            i, prev = j + 1, "'"
            continue
        if c == "`":
            buf = []
            j, closed = template(i + 1, buf, i)
            if closed:
                yield i, "".join(buf)
            else:
                stack.append([buf, i, depth]); depth = 0
            i, prev = j, "`" if closed else "{"
            continue
        if c == "{":
            depth += 1
        elif c == "}":
            if stack and depth == 0:
                buf, start, outer = stack[-1]
                j, closed = template(i + 1, buf, start)
                if closed:
                    stack.pop(); depth = outer
                    yield start, "".join(buf)
                i, prev = j, "`" if closed else "{"
                continue
            depth -= 1
        elif c == "/" and (prev in "(,=:[!&|?{};+\n" or prev == "" or re.search(r"\breturn\s*$", src[max(0, i - 10):i])):
            j, cls = i + 1, False                       # biểu thức chính quy: bỏ qua
            while src[j] != "/" or cls:
                if src[j] == "\\":
                    j += 1
                elif src[j] == "[":
                    cls = True
                elif src[j] == "]":
                    cls = False
                j += 1
            i, prev = j + 1, "/"
            continue
        if not c.isspace():
            prev = c
        i += 1


def py_strings(src: str):
    tree = ast.parse(src)
    skip = set()
    for node in ast.walk(tree):
        if isinstance(node, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and node.body:
            d = node.body[0]
            if isinstance(d, ast.Expr) and isinstance(d.value, ast.Constant):
                skip.add(id(d.value))
        if isinstance(node, ast.Call):                  # nhật ký của lập trình viên, không hiện cho người dùng
            f = node.func
            name = ast.unparse(f)
            if re.match(r"(log|logger|logging|current_app\.logger|app\.logger|print|warnings)\b", name):
                for a in ast.walk(node):
                    skip.add(id(a))
        if isinstance(node, ast.Raise) and "RuntimeError" in ast.unparse(node):
            for a in ast.walk(node):
                skip.add(id(a))
        if isinstance(node, ast.JoinedStr):
            for a in node.values:
                skip.add(id(a))
    for node in ast.walk(tree):
        if id(node) in skip:
            continue
        if isinstance(node, ast.JoinedStr):
            yield node.lineno, "".join(a.value if isinstance(a, ast.Constant) else "{}" for a in node.values)
        elif isinstance(node, ast.Constant) and isinstance(node.value, str):
            yield node.lineno, node.value


def html_strings(src: str):
    src = re.sub(r"<!--.*?-->|\{#.*?#\}", lambda m: "\n" * m.group().count("\n"), src, flags=re.S)
    line = lambda pos: src.count("\n", 0, pos) + 1
    out = []

    def script(m):
        body = re.sub(r"\{%.*?%\}", "", re.sub(r"\{\{.*?\}\}", "0", m.group(2), flags=re.S), flags=re.S)
        if "importmap" not in m.group(1):
            base = line(m.start(2))
            out.extend((base + body.count("\n", 0, p), s) for p, s in js_strings(body))
        return "<br>" + "\n" * m.group().count("\n")
    src = re.sub(r"<script([^>]*)>(.*?)</script>", script, src, flags=re.S)
    src = re.sub(r"<style.*?</style>", "", src, flags=re.S)
    for m in re.finditer(r"\{[{%](.*?)[%}]\}", src, flags=re.S):            # chữ nằm trong biểu thức Jinja
        for s in re.finditer(r"'([^']*)'|\"([^\"]*)\"", m.group(1)):
            out.append((line(m.start()), s.group(1) or s.group(2) or ""))
    body = re.sub(r"\{\{.*?\}\}", "{}", src, flags=re.S)
    body = re.sub(r"\{%.*?%\}", "\0", body, flags=re.S)
    for m in ATTR.finditer(body):
        out.extend((0, p) for p in (m.group(1) or m.group(2) or "").split("\0"))
    for part in TAG.split(body):
        out.extend((0, p) for p in part.split("\0"))
    return out


SKIP_FILES = {"static/i18n", "i18n.py", "static/vendor", "__pycache__", "static/screen/telex.js"}


def scan():
    """{chữ: [tệp:dòng, ...]}"""
    found, lines = {}, {}

    def put(text, where):
        f, ln = where.rsplit(":", 1)
        if ln != "0" and "i18n-ignore" in lines[f][int(ln) - 1]:      # dòng cố ý không dịch
            return
        for part in html_parts(text):
            s = norm(part)
            if VI.search(s) or (PLAIN.search(s) and not CODE.search(s)):
                found.setdefault(s, []).append(where)
    for p in sorted(APP.rglob("*")):
        rel = p.relative_to(APP).as_posix()
        if any(k in rel for k in SKIP_FILES):
            continue
        if p.suffix in (".js", ".py", ".html"):
            lines[rel] = p.read_text(encoding="utf8").split("\n")
        if p.suffix == ".js":
            src = p.read_text(encoding="utf8")
            for pos, s in js_strings(src):
                put(s, f"{rel}:{src.count(chr(10), 0, pos) + 1}")
        elif p.suffix == ".py":
            for ln, s in py_strings(p.read_text(encoding="utf8")):
                put(s, f"{rel}:{ln}")
        elif p.suffix == ".html":
            for ln, s in html_strings(p.read_text(encoding="utf8")):
                put(s, f"{rel}:{ln}")
    return found


def dictionary():
    """Từ điển en.js: phần giữa dấu {{ }} là JSON hợp lệ -> đọc được cả từ Python."""
    p = APP / "static/i18n/en.js"
    if not p.exists():
        return {}
    src = p.read_text(encoding="utf8")
    return json.loads(src[src.index("{", src.index("I18N_EN")):src.rindex("}") + 1])


def bare(s: str) -> str:
    """Bỏ chỗ chèn ở hai đầu: `${icon('back')}Quay lại` trên trang chỉ là chữ "Quay lại"."""
    return norm(re.sub(r"^(\{\}\s*)+|(\s*\{\})+$", "", s))


def missing():
    d = [k.replace("{#}", "{}") for k in dictionary()]
    known = {bare(k) for k in d} | set(d)
    return {t: w for t, w in scan().items() if t not in known and bare(t) not in known}


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    for text, where in (scan() if "--all" in sys.argv else missing()).items():
        print(f"{where[0]}\t{text}")
