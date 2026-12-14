"""Đổi Việt / Anh: mọi chữ tiếng Việt trong mã nguồn đều có bản tiếng Anh, luật dịch ở trình duyệt và server giống nhau."""
import csv
import io
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from app import i18n

from .test_admin import login as admin_login
from .test_controller import put
from .test_payout_slot import login

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import i18n_scan  # noqa: E402

SAMPLES = {
    "Bắt đầu": "Start",
    "Đã nhận 1 chai: +200đ": "Accepted 1 bottle: +200 VND",
    "DNG-001: 11 chai, 2 lon": "DNG-001: 11 bottles, 2 cans",
    "Số dư 1.250.000đ": "Balance 1,250,000 VND",
    "Hạn tới 13/1/2027": "Valid until 13 Jan 2027",
    "Xem Va đập mạnh, 14/12/2026 06:16:11": "View Strong impact, 14 Dec 2026 06:16:11",
    "DNG-001 Trạm Mỹ Khê 1": "DNG-001 Station My Khe 1",
    "Mua hàng tại PEACE Mart": "Purchase at PEACE Mart",
    "Trần Quốc Bảo": "Trần Quốc Bảo",            # tên người giữ nguyên
    "DN-9V68-JMP7": "DN-9V68-JMP7",
}


def test_every_vietnamese_text_has_english():
    """Thêm chữ mới mà quên dịch thì test này báo: chạy `python tools/i18n_scan.py` để xem danh sách."""
    assert not i18n_scan.missing()


def test_dictionary_is_well_formed():
    for vi, en in i18n.load().items():
        slots = len(re.findall(r"\{#?\}", vi))
        used = {int(n) for n in re.findall(r"\{(\d+)~?\}", en)}
        assert en.strip(), vi
        assert all(1 <= n <= slots for n in used), (vi, en)
        assert "Telex" in en or not i18n.VI.search(en), (vi, en)      # dòng chỉ cách gõ dấu cần có chữ Việt


@pytest.mark.parametrize("vi,en", SAMPLES.items())
def test_server_rules(vi, en):
    assert i18n.to_english(vi) == en


@pytest.mark.skipif(not shutil.which("node"), reason="cần Node để chạy luật dịch của trình duyệt")
def test_browser_rules_match_server():
    js = """
const fs = require('fs'), vm = require('vm');
const noop = () => {};
const doc = { documentElement: {}, cookie: 'peace_lang=en', addEventListener: noop, querySelectorAll: () => [], readyState: 'loading',
  createElement: () => ({ style: {} }), head: { append: noop, appendChild: noop }, createTreeWalker: () => ({ nextNode: () => null }) };
const win = { document: doc, localStorage: { getItem: () => 'en', setItem: noop }, addEventListener: noop, dispatchEvent: noop,
  MutationObserver: class { observe() {} disconnect() {} }, NodeFilter: {}, Node: {}, CustomEvent: class {}, console, WeakMap, Set, Map };
win.window = win; vm.createContext(win);
for (const f of ['en.js', 'i18n.js']) vm.runInContext(fs.readFileSync('app/static/i18n/' + f, 'utf8'), win);
const list = JSON.parse(fs.readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(list.map((s) => win.PEACE_I18N.t(s))));
"""
    r = subprocess.run(["node", "-e", js], input=json.dumps(list(SAMPLES)), capture_output=True, text=True, encoding="utf8", cwd=ROOT)
    assert r.returncode == 0, r.stderr[-800:]
    assert json.loads(r.stdout) == list(SAMPLES.values())


def test_every_page_has_the_switch(ctx):
    c = ctx["client"]
    for path in ("/", "/demo-3d", "/dang-nhap", "/shop", "/screen?station=1", "/demo-3d/my-khe", "/khong-co-trang-nay"):
        html = c.get(path).get_data(as_text=True)
        assert "data-lang-pick" in html and "i18n/en.js" in html and "i18n/i18n.js" in html, path


def test_csv_follows_the_chosen_language(ctx):
    login(ctx)
    put(ctx, "bottle_500", "can_tall")
    ctx["ctrl"].payout("charity")
    c = ctx["client"]
    admin_login(c)

    def head():
        text = c.get("/api/admin/charity?csv=1").get_data(as_text=True)[1:]
        return list(csv.reader(io.StringIO(text)))

    vi = head()
    assert any(i18n.VI.search(x) for x in vi[0])
    c.set_cookie("peace_lang", "en")
    en = head()
    assert len(en) == len(vi) and not any(i18n.VI.search(x) for x in en[0])
