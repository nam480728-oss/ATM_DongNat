"""Chặn dò mật khẩu, trang báo lỗi, đường dẫn thử nghiệm, thông tin riêng không lọt ra màn hình chung."""
from datetime import datetime, timedelta

import pytest

from app.models import ActivityLog, SecurityEvent, db
from app.services import money_service, voucher_service

from .test_security import events


def forget(ctx):
    """Cho thời gian trôi qua 5 phút chặn."""
    with ctx["app"].app_context():
        for r in ActivityLog.query:
            r.created_at = datetime.now() - timedelta(minutes=6)
        db.session.commit()


def test_admin_password_guessing_is_blocked(ctx):
    c, pw = ctx["client"], ctx["app"].config["ADMIN_PASSWORD"]
    for _ in range(5):
        assert "Sai mật khẩu" in c.post("/admin/login", data={"password": "doan"}).get_data(as_text=True)
    r = c.post("/admin/login", data={"password": pw})                # đúng mật khẩu cũng phải chờ
    assert r.status_code == 429 and "thử lại sau 5 phút" in r.get_data(as_text=True)
    assert c.get("/api/admin/overview").status_code == 401
    forget(ctx)
    assert c.post("/admin/login", data={"password": pw}).status_code == 302
    assert c.get("/api/admin/overview").status_code == 200


def test_shop_pin_guessing_is_blocked(ctx):
    c = ctx["client"]
    with ctx["app"].app_context():
        voucher_service.create_merchant("TIEMA", "Tiệm A", "4321")
        voucher_service.create_merchant("TIEMB", "Tiệm B", "8765")
    for i in range(5):
        assert c.post("/api/shop/login", json={"code": "tiema", "pin": f"000{i}"}).status_code == 401
    assert c.post("/api/shop/login", json={"code": "TIEMA", "pin": "4321"}).status_code == 429
    assert c.post("/api/shop/login", json={"code": "TIEMB", "pin": "8765"}).status_code == 200      # cửa hàng khác không bị ảnh hưởng
    forget(ctx)
    assert c.post("/api/shop/login", json={"code": "TIEMA", "pin": "4321"}).status_code == 200


def test_error_pages(ctx, monkeypatch):
    c = ctx["client"]
    r = c.get("/khong-co-trang-nay")
    assert r.status_code == 404 and "Không tìm thấy trang này" in r.get_data(as_text=True) and "PEACE" in r.get_data(as_text=True)
    r = c.get("/api/khong-co")
    assert r.status_code == 404 and r.get_json() == {"error": "Không tìm thấy trang này"}
    monkeypatch.setattr("app.routes.user.station_service.fill_level", lambda *_: 1 / 0)
    r = c.get("/api/stations")
    assert r.status_code == 500 and r.get_json() == {"error": "Máy chủ gặp lỗi"}


def test_scan_tool_off_on_real_machine(ctx):
    ctx["app"].config["SIM_DEV_TOOLS"] = False
    try:
        assert ctx["client"].post("/api/scan", json={}).status_code == 403
        assert ctx["client"].post("/api/dev/fill-storage", json={"station": 1}).status_code in (401, 403, 404)
    finally:
        ctx["app"].config["SIM_DEV_TOOLS"] = True


def test_guest_phone_only_in_admin_record(ctx):
    assert ctx["ctrl"].login_guest("0911222333")["ok"]
    assert ctx["ctrl"].on_security("impact", 4)
    with ctx["app"].app_context():
        assert "0911222333" in SecurityEvent.query.one().detail
    assert "0911222333" not in str(events(ctx, "security")) and "Va đập" in events(ctx, "security")[0]["detail"]


@pytest.mark.parametrize("bad", [1.5, 200.0, True, None, "", "abc", 0, -5, "-5", 2 * 10 ** 9, [], {}])
def test_bad_amounts(bad):
    with pytest.raises(money_service.MoneyError):
        money_service.parse_amount(bad)


def test_amount_with_separators():
    assert money_service.parse_amount("10.000") == money_service.parse_amount("10,000") == money_service.parse_amount(10000) == 10000
