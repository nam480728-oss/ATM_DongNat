"""Demo 3D: trang chọn khu, bộ nhận diện giả lập và lượt Xem tự động tách khỏi CSDL thật."""
import re

from app import create_app, get_controller, tour
from app.areas import AREAS
from app.models import ActivityLog, Payout, Station, Transaction, User, Voucher, db
from app.station.hal import SimulatedHardware
from tests.conftest import FakeHardware, TestCfg

from .test_admin import login as admin_login


def start(ctx):
    r = ctx["client"].post("/api/tour", json={"station": 1})
    assert r.status_code == 200
    return r.get_json()["key"], tour.get(ctx["app"], r.get_json()["key"])


def add_area_stations(app):
    """3 trạm mẫu cho mỗi khu (như database/schema.sql); trạm 1 đã có sẵn trong conftest."""
    from app.areas import sample_stations
    with app.app_context():
        for sid, code, name, addr, ward, lat, lng, area in sample_stations():
            st = db.session.get(Station, sid) or Station(id=sid)
            st.code, st.name, st.address, st.ward, st.province, st.lat, st.lng, st.area = code, name, addr, ward, "DNG", lat, lng, area
            db.session.add(st)
        db.session.commit()


def test_area_page(ctx):
    c = ctx["client"]
    html = c.get("/demo-3d").get_data(as_text=True)
    assert [a["name"] for a in AREAS if a["name"] not in html] == []
    # chỉ trạm 1 (Mỹ Khê): khu chưa có trạm nào đang bật thì không có link
    assert set(re.findall(r'href="(/demo-3d/[^"?]+)', html)) == {"/demo-3d/my-khe"}
    assert "Vị trí mô phỏng" in html and 'class="later"' not in html          # 5 khu đều đã có cảnh 3D
    assert c.get("/demo-3d?station=1").headers["Location"].endswith("/demo-3d/my-khe?station=1")
    assert c.get("/demo-3d/cau-rong").headers["Location"].endswith("/demo-3d")   # khu chưa có trạm
    assert c.get("/demo-3d/khong-co").status_code == 404

    add_area_stations(ctx["app"])
    html = c.get("/demo-3d").get_data(as_text=True)
    assert set(re.findall(r'href="(/demo-3d/[^"?]+)', html)) == {f"/demo-3d/{a['slug']}" for a in AREAS}
    for code in ("DNG-004", "DNG-009", "DNG-015"):
        assert code in html
    page = c.get("/demo-3d/cau-rong").get_data(as_text=True)
    assert 'window.AREA_SLUG = "cau-rong"' in page and "window.STATION_ID = 4" in page
    assert '"code": "DNG-006"' in page and '"code": "DNG-001"' not in page        # chỉ trạm của khu
    # trạm của khu khác: chuyển sang đúng khu, giữ ?station
    r = c.get("/demo-3d/my-khe?station=14&xem=1")
    assert r.status_code == 302 and "/demo-3d/cau-vang?" in r.headers["Location"] and "station=14" in r.headers["Location"]
    assert c.get("/?station=8").headers["Location"].endswith("/demo-3d/linh-ung?station=8")
    assert "window.STATION_ID = 11" in c.get("/demo-3d/ngu-hanh-son?station=11").get_data(as_text=True)


def test_simulation_never_uses_model(ctx):
    class Cfg(TestCfg):
        DETECTOR = "yolo"
        MODEL_PATH = "khong_co.pt"

    assert create_app(Cfg).extensions["station"].detector.uses_image is False
    assert ctx["client"].post("/api/dev/detector", json={"kind": "yolo"}).status_code == 404


def test_tour_does_not_touch_real_data(ctx):
    app, c = ctx["app"], ctx["client"]
    with app.app_context():
        from app.services import settings_service
        settings_service.set_setting("price_bottle", 450)
    key, t = start(ctx)
    assert isinstance(t.ctrl.hal, SimulatedHardware) and t.ctrl.hal.room == f"sim:{key}" and t.ctrl.key == key
    assert get_controller(app, key) is t.ctrl and t.ctrl is not ctx["ctrl"]
    assert c.get(f"/screen?station={key}").status_code == 200
    assert c.get(f"/api/state?station={key}").get_json()["prices"]["bottle"] == 450

    # chạy trọn một lượt: vãng lai, bỏ khay, lấy voucher
    ctrl, hal, sent = t.ctrl, FakeHardware(), []
    ctrl.hal, ctrl._spawn, ctrl._emit = hal, lambda fn: fn(), lambda e, d: sent.append((e, d))
    assert ctrl.lookup_phone("0900000000") == {"ok": True, "found": False} and ctrl.login_guest("0900000000")["ok"]
    ctrl.on_sensor("door_closed", False)
    hal.intake += ["bottle_500", "can_tall"]
    ctrl.on_sensor("door_closed", True)
    assert ctrl.otp_send()["ok"] and ctrl.otp_verify("123456")["ok"] and ctrl.payout("voucher")["ok"]
    assert ctrl.last_payout["amount"] == 750 and hal.bins["bottle"] and hal.bins["can"]
    # vật lạ: ảnh cắt nằm trong thư mục của lượt xem
    ctrl.on_sensor("door_closed", False)
    hal.intake += ["foam_box"]
    ctrl.on_sensor("door_closed", True)
    url = ctrl.last_result["rejected"][0]["crop_url"]
    assert url.startswith(f"/media/{key}/crops/")
    r = c.get(url)
    assert r.status_code == 200
    r.close()
    with t.app.app_context():
        assert Transaction.query.count() == 2 and Voucher.query.count() == 1 and ActivityLog.query.count() > 3
    with app.app_context():
        assert [M.query.count() for M in (Transaction, Payout, Voucher, ActivityLog, User)] == [0] * 5
        assert db.session.get(Station, 1).storage_count == 0

    folder = t.folder
    assert folder.is_dir() and c.post(f"/api/tour/{key}/stop").status_code == 200
    assert not folder.exists() and get_controller(app, key) is None
    assert c.get(f"/screen?station={key}").status_code == 404 and c.get(url).status_code == 404


def test_tour_limits_and_cleanup(ctx, monkeypatch):
    app, c = ctx["app"], ctx["client"]
    assert c.post("/api/tour", json={"station": 9}).status_code == 404
    assert c.post("/api/tour", json={"station": "1"}).status_code == 404 and c.post("/api/tour").status_code == 404
    monkeypatch.setattr(tour, "MAX_TOURS", 1)
    key, t = start(ctx)
    assert c.post("/api/tour", json={"station": 1}).status_code == 503
    t.seen -= tour.IDLE_SEC + 1
    t.clients.add("x")
    tour.sweep(app)
    assert tour.get(app, key)                        # còn trang đang mở thì giữ
    t.clients.clear()
    t.seen -= tour.IDLE_SEC + 1
    tour.sweep(app)
    assert tour.get(app, key) is None and not t.folder.exists()
    assert get_controller(app, "tour-../../x") is None


def test_tour_socket_events_stay_in_their_room(ctx):
    from app import socketio
    key, t = start(ctx)
    assert not socketio.test_client(ctx["app"], query_string="?role=admin").is_connected()      # chưa đăng nhập admin
    admin_login(ctx["client"])
    admin = socketio.test_client(ctx["app"], query_string="?role=admin", flask_test_client=ctx["client"])
    assert admin.is_connected()
    real = socketio.test_client(ctx["app"], query_string="?station=1")
    mine = socketio.test_client(ctx["app"], query_string=f"?station={key}")
    assert len(t.clients) == 1
    for s in (admin, real, mine):
        s.get_received()
    assert mine.emit("ui", {"action": "guest", "phone": "0900000000"}, callback=True)["ok"]
    assert any(e["name"] == "state" for e in mine.get_received())
    assert admin.get_received() == [] and real.get_received() == []
    assert ctx["ctrl"].state == "IDLE" and t.ctrl.state == "READY"
    mine.disconnect()
    assert t.clients == set()
