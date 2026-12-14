"""Trang chủ và các lối vào."""
import re

from app.models import Setting, Transaction, db


def test_home_has_four_doors_in_order(ctx):
    html = ctx["client"].get("/").get_data(as_text=True)
    assert re.findall(r'class="door" href="([^"]+)"', html) == ["/nguoi-dung", "/admin", "/demo-3d", "/demo-thuc-te"]
    assert re.findall(r'class="door-name">([^<]+)<', html) == ["Người dùng", "Admin", "Demo 3D", "Demo thực tế"]


def test_home_prices_come_from_settings(ctx):
    with ctx["app"].app_context():
        db.session.merge(Setting(key="price_bottle", value="1250"))
        db.session.commit()
    assert "1.250đ" in ctx["client"].get("/").get_data(as_text=True)


def test_home_counts_only_items_the_stations_took(ctx):
    with ctx["app"].app_context():
        for n, status, source in ((1234, "accepted", "tray"), (50, "rejected", "tray"), (70, "accepted", "camera")):
            db.session.add(Transaction(bottles=n, cans=0, price_bottle=200, price_can=300, status=status, source=source))
        db.session.commit()
    html = ctx["client"].get("/").get_data(as_text=True)
    assert re.search(r">1\.234</b><span>Chai nhựa đã thu gom", html)


def test_doors_open(ctx):
    c = ctx["client"]
    r = c.get("/nguoi-dung")
    assert r.status_code == 302 and "/dang-nhap" in r.headers["Location"] and c.get("/dang-nhap").status_code == 200
    assert c.get("/demo-thuc-te").headers["Location"].endswith("/dang-nhap?next=demo-thuc-te")
    assert "window.STREET" in c.get("/demo-3d/my-khe").get_data(as_text=True)
    r = c.get("/admin")
    assert r.status_code == 302 and r.headers["Location"].endswith("/admin/login")


def test_old_station_link_redirects_to_3d(ctx):
    r = ctx["client"].get("/?station=2")
    assert r.status_code == 302 and r.headers["Location"].endswith("/demo-3d/my-khe?station=2")


def test_pages_do_not_load_fonts_from_internet(ctx):
    for url in ("/", "/dang-nhap", "/demo-3d", "/demo-3d/my-khe", "/screen", "/shop", "/admin/login"):
        html = ctx["client"].get(url, follow_redirects=True).get_data(as_text=True)
        assert "googleapis" not in html and "ui/fonts.css" in html, url
