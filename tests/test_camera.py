"""Demo thực tế: đăng nhập, nhận diện ảnh camera, tính tiền 1 lần, lấy vật ra mới chụp tiếp, quyền xem ảnh."""
import io

import pytest
from PIL import Image

from app.detection import Detection, DetectorUnavailable
from app.models import ActivityLog, BalanceLog, Transaction, User, db
from app.services import camera_service as cam
from app.services import settings_service

from .test_admin import login as admin_login
from .test_user_web import PHONE, signup


class FakeModel:
    """Trả về đúng danh sách nhãn được đặt trong `sees`."""
    device = 0

    def __init__(self):
        self.sees, self.calls = [], 0

    def detect(self, frame, conf_bottle_can=None, one_box=False):
        assert one_box
        self.calls += 1
        return [Detection({"bottle": "plastic", "can": "metal"}.get(g, "other"), g, 0.9, (10 + i * 60, 10, 60 + i * 60, 90)) for i, g in enumerate(self.sees)]


def photo(seed=0, flat=False, size=(640, 480)):
    img = Image.new("RGB", size, (200, 200, 200))
    if not flat:
        img.paste((20 + seed, 60, 90), (0, 0, size[0] // 2, size[1]))
    b = io.BytesIO()
    img.save(b, "JPEG")
    return b.getvalue()


@pytest.fixture
def web(ctx):
    c, r = signup(ctx)
    assert r.status_code == 200
    model = FakeModel()
    with ctx["app"].app_context():
        cam.state().model = model
    send = lambda path, data: c.post(f"/api/camera/{path}", data=data, content_type="image/jpeg")   # noqa: E731
    return c, model, send


def test_must_login_first(ctx):
    c = ctx["client"]
    assert c.get("/demo-thuc-te").headers["Location"].endswith("/dang-nhap?next=demo-thuc-te")
    html = c.get("/dang-nhap?next=demo-thuc-te").get_data(as_text=True)
    assert 'data-next="/demo-thuc-te"' in html
    assert 'data-next="/nguoi-dung"' in c.get("/dang-nhap?next=https://xau.example").get_data(as_text=True)
    for p in ("detect", "shoot", "claim", "clear", "live"):
        r = c.post(f"/api/camera/{p}", data=photo())
        assert r.status_code == 401 and r.get_json()["login"]
    assert c.get("/api/camera/status").status_code == 401


def test_page_and_login_redirect(ctx, web):
    c, _, _ = web
    html = c.get("/demo-thuc-te").get_data(as_text=True)
    assert "Trần Văn Nam" in html and "Realtime" in html and "Thực tế" in html
    assert c.get("/dang-nhap?next=demo-thuc-te").headers["Location"].endswith("/demo-thuc-te")


def test_realtime_saves_nothing(ctx, web):
    c, model, send = web
    model.sees = ["bottle", "can", "other"]
    d = send("detect", photo()).get_json()
    assert (d["bottles"], d["cans"], d["others"]) == (1, 1, 1) and d["width"] == 640 and len(d["boxes"]) == 3
    assert c.post("/api/camera/live", json={"on": True}).status_code == 200
    assert c.post("/api/camera/live", data='{"on": false}', content_type="text/plain").status_code == 200    # sendBeacon lúc đóng trang
    with ctx["app"].app_context():
        assert Transaction.query.count() == 0
        assert [r.detail for r in ActivityLog.query.filter_by(action="camera_live")] == ["Bật", "Tắt"]
        assert not (ctx["app"].config["DATA_DIR"] / "camera").exists()


def test_shoot_claim_once_then_clear(ctx, web):
    c, model, send = web
    with ctx["app"].app_context():
        settings_service.set_setting("price_can", 350)
    model.sees = ["bottle", "bottle", "can"]
    d = send("shoot", photo(1)).get_json()
    assert d["result"] == "ok" and d["amount"] == 750 and d["price_can"] == 350
    with ctx["app"].app_context():
        assert Transaction.query.count() == 0 and User.query.one().balance == 0       # chưa bấm cộng
        settings_service.set_setting("price_can", 300)                                # đổi giá sau khi chụp: giữ giá đã báo
    r = c.post("/api/camera/claim", json={"shot": d["shot"], "amount": 999999, "bottles": 50}).get_json()
    assert r["amount"] == 750 and r["balance"] == 750
    for _ in range(3):
        assert c.post("/api/camera/claim", json={"shot": d["shot"]}).get_json()["again"]
    with ctx["app"].app_context():
        tx = Transaction.query.one()
        assert (tx.source, tx.status, tx.payout, tx.amount, tx.bottles, tx.cans, tx.station_id) == ("camera", "accepted", "held", 750, 2, 1, 0)
        assert (ctx["app"].config["DATA_DIR"] / tx.image_path).is_file()
        assert User.query.one().balance == 750 and BalanceLog.query.one().note == "2 chai, 1 lon tại Demo thực tế"
        assert ActivityLog.query.filter_by(action="deposit", place="camera").one().transaction_id == tx.id

    # còn vật trong khung hình: chưa chụp tiếp được; trống 3 khung liên tiếp mới mở lại
    assert c.get("/api/camera/status").get_json()["must_clear"] is True
    assert "lấy hết" in send("shoot", photo(2)).get_json()["error"]
    model.sees = ["bottle"]
    assert send("clear", photo()).get_json()["clear"] is False
    model.sees = []
    assert [send("clear", photo()).get_json()["clear"] for _ in range(2)] == [False, False]
    assert send("clear", photo(flat=True)).get_json() == {"clear": False, "dark": True, "boxes": []}         # che ống kính: đếm lại
    assert [send("clear", photo()).get_json()["clear"] for _ in range(3)] == [False, False, True]

    # gửi lại đúng ảnh cũ: không cộng lần nữa. Ảnh mới thì được
    model.sees = ["bottle", "bottle", "can"]
    again = send("shoot", photo(1)).get_json()
    assert "đã được cộng tiền" in c.post("/api/camera/claim", json={"shot": again["shot"]}).get_json()["error"]
    new = send("shoot", photo(3)).get_json()
    assert c.post("/api/camera/claim", json={"shot": new["shot"]}).get_json()["balance"] == 1450

    # lịch sử của người dùng
    rows = c.get("/api/me/exchanges").get_json()["items"]
    assert [(x["place"], x["amount"]) for x in rows] == [("Demo thực tế", 700), ("Demo thực tế", 750)]


def test_other_item_is_returned(ctx, web):
    c, model, send = web
    model.sees = ["bottle", "other"]
    d = send("shoot", photo()).get_json()
    assert d["result"] == "rejected" and d["shot"] is None and d["amount"] == 0
    assert c.post("/api/camera/claim", json={"shot": None}).status_code == 400
    model.sees = ["bottle"]
    assert send("shoot", photo()).get_json()["result"] == "ok"          # lấy vật lạ ra là chụp lại được ngay
    with ctx["app"].app_context():
        tx = Transaction.query.one()
        assert tx.status == "rejected" and len(tx.rejected_items) == 1 and tx.amount == 0
        path, crop = tx.image_path, tx.rejected_items[0].crop_path
    # ảnh: chỉ admin xem được
    for p in (path, crop):
        assert c.get(f"/media/{p}").status_code == 404
    a = ctx["client"]
    admin_login(a)
    for p in (path, crop):
        r = a.get(f"/media/{p}")
        assert r.status_code == 200
        r.close()
    row = a.get("/api/admin/transactions?source=camera").get_json()["items"][0]
    assert row["place"] == "Camera" and row["image_url"] == f"/media/{path}"
    assert a.get("/api/admin/transactions?station=1").get_json()["items"] == []


def test_admin_sees_place_of_deposit(ctx, web):
    c, model, send = web
    model.sees = ["can"]
    d = send("shoot", photo()).get_json()
    c.post("/api/camera/claim", json={"shot": d["shot"]})
    a = ctx["client"]
    admin_login(a)
    assert a.get("/api/admin/overview").get_json()["today"]["amount"] == 300
    with ctx["app"].app_context():
        uid = User.query.one().id
    assert a.get(f"/api/admin/users/{uid}").get_json()["by_station"] == [{"station_id": 0, "visits": 1, "bottles": 0, "cans": 1}]
    assert a.get("/api/admin/logs?place=camera").get_json()["items"][0]["action_vi"] == "Cộng vào tài khoản"


def test_empty_expired_and_other_users_shot(ctx, web):
    c, model, send = web
    assert send("shoot", photo()).get_json()["result"] == "empty"
    model.sees = ["bottle"]
    shot = send("shoot", photo()).get_json()["shot"]
    c2, _ = signup(ctx, phone="0987654321", name="Người Khác")
    assert c2.post("/api/camera/claim", json={"shot": shot}).status_code == 400
    with ctx["app"].app_context():
        for s in cam.state().shots.values():
            s["at"] -= cam.SHOT_SEC + 1
    assert "hết hạn" in c.post("/api/camera/claim", json={"shot": shot}).get_json()["error"]
    for body in ([], "x", None):
        assert c.post("/api/camera/claim", json=body).status_code == 400
    with ctx["app"].app_context():
        assert Transaction.query.count() == 0 and sum(u.balance for u in User.query) == 0


def test_suspended_user_cannot_claim(ctx, web):
    c, model, send = web
    model.sees = ["bottle"]
    shot = send("shoot", photo()).get_json()["shot"]
    with ctx["app"].app_context():
        User.query.filter_by(phone=PHONE).one().is_active = False
        db.session.commit()
    assert c.post("/api/camera/claim", json={"shot": shot}).status_code == 401


def test_bad_images_and_missing_model(ctx, web, monkeypatch):
    c, model, send = web
    assert "Không đọc được" in send("shoot", b"khong phai anh").get_json()["error"]
    assert send("detect", b"").status_code == 400 and send("detect", photo(size=(20, 20))).status_code == 400
    assert send("detect", b"0" * (cam.MAX_BYTES + 1)).status_code == 400
    assert send("detect", photo(size=(4000, 3000))).get_json()["width"] == 1920
    with ctx["app"].app_context():
        cam.state().model = None
    ctx["app"].config["CAMERA_MODEL_PATH"] = "khong_co.pt"
    r = send("detect", photo())
    assert r.status_code == 503 and "chưa sẵn sàng" in r.get_json()["error"]
    assert c.get("/api/camera/status").status_code == 503
    assert issubclass(DetectorUnavailable, RuntimeError)
