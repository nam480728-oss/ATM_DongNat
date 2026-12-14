"""Chuyển khoản / từ thiện, lỗ từ thiện (vật rơi thẳng xuống băng chuyền), thùng công cộng, cửa sau + xe thùng."""
import time

import re

from app.models import ActivityLog, BalanceLog, Payout, Station, Transaction, User, Voucher, db
from app.services.user_service import create_user
from app.station import controller as C

from .test_admin import login as admin_login
from .test_controller import otp, put


def login(ctx, name="Lan", phone="0905550001"):
    with ctx["app"].app_context():
        uid = create_user(phone, name).id
    assert ctx["ctrl"].select_user(uid)
    return uid


def codes(ctx):
    return [d["code"] for e, d in ctx["events"] if e == "screen:message"]


def get_user(ctx, uid):
    with ctx["app"].app_context():
        u = db.session.get(User, uid)
        return int(u.total_received), int(u.total_donated)


# ------------------------------------------------------------------ 3 cách nhận tiền
def test_transfer_needs_bank_and_account_and_stores_only_last4(ctx):
    ctrl = ctx["ctrl"]
    assert ctrl.login_guest("0905550001")["ok"]
    put(ctx, "bottle_500", "can_tall")
    snap = ctrl.snapshot()
    assert snap["state"] == C.RESULT and snap["pending"]["amount"] == 500
    assert snap["payout_in"] is not None and 28 <= snap["payout_in"] <= 30
    assert ctrl.payout("transfer", bank="BIDV", account="0123456789").get("need_otp")
    otp(ctx)
    assert ctrl.payout("transfer", bank="Ngân hàng X", account="0123456789")["ok"] is False
    assert "6–19" in ctrl.payout("transfer", bank="BIDV", account="12")["error"]
    assert ctrl.payout("transfer", bank="BIDV", account="0123 4567 89")["ok"]
    snap = ctrl.snapshot()
    assert snap["pending"]["amount"] == 0 and snap["last_payout"]["account"] == "****6789"
    assert snap["payout_in"] is None
    assert ctrl.payout("charity")["ok"] is False          # không trả 2 lần
    with ctx["app"].app_context():
        tx = Transaction.query.one()
        po = Payout.query.one()
        assert tx.payout == "transfer" and tx.payout_id == po.id
        assert (po.bank, po.account_last4, po.amount) == ("BIDV", "6789", 500)
        assert po.user_id is None and po.is_guest and po.guest_phone == "0905550001" and po.phone_verified
        assert "0123456789" not in repr(po.__dict__)       # STK đầy đủ không lưu ở đâu


def test_charity_goes_to_fund(ctx):
    uid = login(ctx)
    ctrl = ctx["ctrl"]
    put(ctx, "can_short")
    assert ctrl.payout("charity")["ok"]
    assert get_user(ctx, uid) == (0, 300)
    assert any(e == "payout" and d["method"] == "charity" for e, d in ctx["events"])
    c = ctx["client"]
    admin_login(c)
    ch = c.get("/api/admin/charity").get_json()
    assert ch["amount"] == 300 and ch["total"] == 1 and ch["items"][0]["user"] == "Lan"
    s = c.get("/api/admin/overview").get_json()["total"]["paid"]
    assert (s["transfer"], s["charity"]) == (0, 300)


def test_voucher_qr_then_shop_redeems_once(ctx):
    uid = login(ctx)
    ctrl = ctx["ctrl"]
    put(ctx, "bottle_500", "bottle_500", "can_tall")
    otp(ctx)
    assert ctrl.payout("voucher", base_url="http://192.168.1.5:5000/")["ok"]
    v = ctrl.snapshot()["last_payout"]["voucher"]
    assert v["amount"] == 700 and v["status"] == "active" and re.match(r"^DN-[A-Z2-9]{4}-[A-Z2-9]{4}$", v["code"])
    assert v["url"] == f"http://192.168.1.5:5000/v/{v['code']}" and v["qr_svg"].startswith("<svg")
    with ctx["app"].app_context():
        assert int(db.session.get(User, uid).total_voucher) == 700

    c = ctx["client"]
    admin_login(c)
    r = c.post("/api/admin/merchants", json={"code": "XEBUYT01", "name": "Nhà xe Bến Thành", "kind": "parking", "pin": "1234"})
    assert r.status_code == 201
    shop = ctx["app"].test_client()
    assert shop.post("/api/shop/redeem", json={"code": v["code"]}).status_code == 401
    assert shop.post("/api/shop/login", json={"code": "xebuyt01", "pin": "9999"}).status_code == 401
    assert shop.post("/api/shop/login", json={"code": "xebuyt01", "pin": "1234"}).status_code == 200
    assert shop.get(f"/v/{v['code']}").status_code == 302
    raw = v["code"].replace("DN-", "").replace("-", "").lower()
    assert shop.get(f"/api/shop/voucher/{raw}").get_json()["amount"] == 700      # gõ tay không dấu gạch
    r = shop.post("/api/shop/redeem", json={"code": v["code"]})
    assert r.status_code == 200 and r.get_json()["status"] == "used" and r.get_json()["merchant"] == "Nhà xe Bến Thành"
    r = shop.post("/api/shop/redeem", json={"code": v["code"]})
    assert r.status_code == 400 and "đã được dùng" in r.get_json()["error"]
    vs = c.get("/api/admin/vouchers?status=used").get_json()["items"]
    assert vs[0]["code"] == v["code"] and vs[0]["phone"] == "0905550001"


def test_expired_and_void_voucher_rejected(ctx):
    login(ctx)
    ctrl = ctx["ctrl"]
    put(ctx, "can_short")
    otp(ctx)
    ctrl.payout("voucher")
    code = ctrl.last_payout["voucher"]["code"]
    with ctx["app"].app_context():
        from datetime import datetime, timedelta

        from app.services import voucher_service
        voucher_service.create_merchant("SHOP1", "Tạp hóa", "4321")
        v = Voucher.query.filter_by(code=code).one()
        v.expires_at = datetime.now() - timedelta(minutes=1)
        db.session.commit()
    shop = ctx["app"].test_client()
    shop.post("/api/shop/login", json={"code": "SHOP1", "pin": "4321"})
    assert "hết hạn" in shop.post("/api/shop/redeem", json={"code": code}).get_json()["error"]


def test_second_batch_while_payout_pending_adds_up(ctx):
    uid = login(ctx)
    ctrl = ctx["ctrl"]
    put(ctx, "can_short")
    put(ctx, "bottle_500")                     # bỏ tiếp khi chưa chọn
    assert ctrl.snapshot()["pending"]["amount"] == 500
    ctrl.payout("charity")
    assert get_user(ctx, uid) == (0, 500)


def test_invalid_method_rejected(ctx):
    login(ctx)
    put(ctx, "can_short")
    assert ctx["ctrl"].payout("bitcoin")["ok"] is False
    assert ctx["ctrl"].snapshot()["pending"]["amount"] == 300


def test_timeout_adds_to_account_then_use_at_other_station(ctx):
    uid = login(ctx)
    ctrl = ctx["ctrl"]
    put(ctx, "bottle_500")
    ctrl.payout_deadline = time.monotonic() - 0.1  # giả lập đã hết giờ chọn
    ctrl.tick()
    assert ctrl.state == C.IDLE and "save" in codes(ctx)            # về màn hình chờ, tiền vào tài khoản
    assert ctrl.select_user(uid)
    assert ctrl.snapshot()["user"]["balance"] is None               # chưa OTP: không lộ số dư
    put(ctx, "can_tall")
    ctrl.logout("user")                                  # kết thúc khi chưa chọn -> cũng cộng vào số dư
    with ctx["app"].app_context():
        assert int(db.session.get(User, uid).balance) == 500
        assert {t.payout for t in Transaction.query} == {"held"}
        db.session.add(Station(id=2, name="Trạm 2"))
        db.session.commit()

    # Trạm 2 (cùng hệ sinh thái): in voucher từ số dư, cần OTP
    from .conftest import FakeHardware
    app = ctx["app"]
    c2 = app.extensions["station_factory"](2, FakeHardware())
    c2._emit = lambda e, d: None
    app.extensions["stations"][2] = c2
    assert c2.lookup_phone("+84 905 550 001") == {"ok": True, "found": True, "name": "L**"}
    assert c2.login_phone("0905550001")["ok"]
    assert c2.payout("voucher", amount=300).get("need_otp")
    otp({"ctrl": c2})
    assert c2.snapshot()["user"]["balance"] == 500
    assert "tối đa" in c2.payout("voucher", amount=501)["error"]
    assert c2.payout("voucher", amount="300")["ok"]
    assert c2.snapshot()["user"]["balance"] is None                 # mỗi lần lấy tiền phải OTP lại
    assert c2.payout("voucher", amount=100).get("need_otp")
    with ctx["app"].app_context():
        u = db.session.get(User, uid)
        assert (int(u.balance), int(u.total_voucher), u.last_station_id) == (200, 300, 2)
        po = Payout.query.one()
        assert (po.station_id, po.is_guest, po.source) == (2, False, "tray")


def test_register_new_phone_at_station(ctx):
    ctrl = ctx["ctrl"]
    assert ctrl.lookup_phone("123")["ok"] is False
    assert ctrl.lookup_phone("0938000111") == {"ok": True, "found": False}
    assert ctrl.login_phone("0938000111")["ok"] is False
    assert "họ tên" in ctrl.register("0938000111", "  ", "123456")["error"]
    assert "gửi lại" in ctrl.register("0938000111", "Ngọc", "123456")["error"]      # chưa gửi OTP
    assert ctrl.otp_send("0938000111")["ok"]
    assert "còn 4 lần" in ctrl.register("0938000111", "Ngọc", "000000")["error"]
    assert ctrl.register("0938000111", "Trần Thị Bích Ngọc", "123456")["ok"]
    snap = ctrl.snapshot()
    assert snap["state"] == C.READY and snap["user"]["display_name"] == "Trần T** B*** N***"
    assert snap["user"]["phone"] == "093****111" and "name" not in snap["user"]
    ctrl.logout()
    assert "đã được đăng ký" in ctrl.otp_send("0938000111")["error"]
    with ctx["app"].app_context():
        assert User.query.filter_by(phone="0938000111").one().password_hash is None


def test_suspended_user_cannot_use_station(ctx):
    uid = login(ctx)
    ctx["ctrl"].logout()
    with ctx["app"].app_context():
        db.session.get(User, uid).is_active = False
        db.session.commit()
    ctrl = ctx["ctrl"]
    assert "quản lý" in ctrl.lookup_phone("0905550001")["error"]
    assert ctrl.login_phone("0905550001")["ok"] is False
    assert "tạm ngưng" in ctrl.login_guest("0905550001")["error"]      # không lách bằng vãng lai được


# ------------------------------------------------------------------ khách vãng lai
def guest(ctx, phone="0933444555"):
    assert ctx["ctrl"].login_guest(phone)["ok"]
    return ctx["ctrl"]


def logs(ctx, action=None):
    with ctx["app"].app_context():
        q = ActivityLog.query.order_by(ActivityLog.id)
        return [{c.name: getattr(r, c.name) for c in ActivityLog.__table__.columns}
                for r in (q.filter_by(action=action) if action else q)]


def test_guest_idle_money_goes_to_charity(ctx):
    ctrl = guest(ctx)
    snap = ctrl.snapshot()
    assert snap["user"]["guest"] and snap["user"]["display_name"] == "Khách vãng lai" and snap["user"]["phone"] == "093****555"
    put(ctx, "bottle_500", "can_tall")
    assert ctrl.snapshot()["payout_in"] >= 28
    ctrl.payout_deadline = time.monotonic() - 0.1
    ctrl.tick()
    assert ctrl.state == C.IDLE and ctrl.snapshot()["user"] is None
    with ctx["app"].app_context():
        po = Payout.query.one()
        assert (po.method, po.amount, po.is_auto, po.is_guest, po.guest_phone, po.phone_verified) == \
            ("charity", 500, True, True, "0933444555", False)
        assert User.query.count() == 0
    assert logs(ctx, "charity")[0]["result"] == "auto"


def test_guest_clock_stops_while_door_open(ctx):
    ctrl = guest(ctx)
    put(ctx, "bottle_500")
    ctrl.on_sensor("door_closed", False)
    assert ctrl.snapshot()["payout_in"] is None
    ctrl.tick()
    assert ctrl.state == C.RESULT and ctrl.pending_ids
    ctx["hal"].intake += ["can_tall"]
    ctrl.on_sensor("door_closed", True)
    assert ctrl.snapshot()["pending"]["amount"] == 500 and ctrl.snapshot()["payout_in"] >= 28


def test_guest_otp_screen_has_longer_clock(ctx):
    ctrl = guest(ctx)
    put(ctx, "bottle_500")
    ctrl.otp_send()
    assert ctrl.snapshot()["payout_in"] >= 58 and ctrl.snapshot()["otp"]["stage"]
    ctrl.otp_close()
    assert ctrl.snapshot()["payout_in"] <= 30


def test_guest_adds_money_to_account_by_registering(ctx):
    ctrl = guest(ctx)
    put(ctx, "can_tall")
    assert ctrl.payout("save").get("need_register")
    assert "OTP" in ctrl.register("", "Hoa")["error"]
    assert otp(ctx) == {"ok": True, "account": False}
    assert ctrl.register("", "Hoa")["ok"]
    assert ctrl.payout("save")["ok"]
    with ctx["app"].app_context():
        u = User.query.one()
        assert (u.phone, int(u.balance)) == ("0933444555", 300)
        tx = Transaction.query.one()
        assert (tx.user_id, tx.is_guest, tx.payout) == (u.id, False, "held")


def test_guest_fixes_phone_to_existing_account(ctx):
    with ctx["app"].app_context():
        uid = create_user("0905550001", "Lan").id
    ctrl = guest(ctx, "0905550009")                      # gõ nhầm số cuối
    put(ctx, "can_tall")
    assert ctrl.otp_send("0905550001")["phone"] == "0905550001"
    assert ctrl.otp_verify("123456") == {"ok": True, "account": True}
    assert not ctrl.snapshot()["user"]["guest"]
    assert ctrl.payout("save")["ok"]
    with ctx["app"].app_context():
        assert int(db.session.get(User, uid).balance) == 300
    assert logs(ctx, "phone_change")[0]["detail"] == "0905550009 sang 0905550001"


def test_guest_five_wrong_otp_only_charity_left(ctx):
    ctrl = guest(ctx)
    put(ctx, "bottle_500")
    ctrl.otp_send()
    for _ in range(4):
        assert not ctrl.otp_verify("111111")["locked"]
    assert ctrl.otp_verify("111111")["locked"]
    assert ctrl.snapshot()["otp"]["locked"]
    assert ctrl.otp_send()["locked"] and ctrl.otp_send("0933444556")["locked"]     # đổi số cũng không lách được
    assert ctrl.payout("voucher")["locked"] and ctrl.payout("transfer", bank="BIDV", account="0123456789")["locked"]
    assert ctrl.payout("charity")["ok"]
    assert len(logs(ctx, "otp_wrong")) == 5


def test_account_cannot_transfer_at_station(ctx):
    login(ctx)
    put(ctx, "bottle_500")
    assert "trang web" in ctx["ctrl"].payout("transfer", bank="BIDV", account="0123456789")["error"]


def test_statement_matches_balance(ctx):
    uid = login(ctx)
    ctrl = ctx["ctrl"]
    put(ctx, "bottle_500", "can_tall")
    otp(ctx)
    assert ctrl.payout("voucher", amount=200)["ok"]                 # 500đ: in 200đ, còn 300đ vào số dư
    assert ctrl.last_payout["rest"] == 300
    ctrl.continue_session()
    put(ctx, "can_tall")
    assert ctrl.payout("charity")["ok"]                             # chỉ góp tiền mẻ này, không đụng số dư
    with ctx["app"].app_context():
        rows = BalanceLog.query.filter_by(user_id=uid).order_by(BalanceLog.id).all()
        assert [int(r.amount) for r in rows] == [500, -200, 300, -300]
        assert int(rows[-1].balance_after) == int(db.session.get(User, uid).balance) == 300


def test_log_never_contains_secrets(ctx):
    ctrl = guest(ctx)
    put(ctx, "bottle_500")
    otp(ctx)
    ctrl.payout("transfer", bank="BIDV", account="0123987654")
    text = repr(logs(ctx))
    assert "123456" not in text and "0123987654" not in text and "****7654" in text
    assert [r["action"] for r in logs(ctx)][:2] == ["guest_start", "door"]
    assert len({r["session_key"] for r in logs(ctx)}) == 1                  # cả phiên gom chung 1 mã


def test_no_payout_choice_when_rejected(ctx):
    login(ctx)
    ctrl = ctx["ctrl"]
    put(ctx, "bottle_500", "foam_box")
    snap = ctrl.snapshot()
    assert snap["state"] == C.ALARM and snap["last_result"]["status"] == "rejected"
    assert snap["pending"]["amount"] == 0 and snap["payout_in"] is None


# ------------------------------------------------------------------ lỗ từ thiện
def slot(ctx, label):
    ctx["hal"].funnel.append({"label": label})
    return ctx["ctrl"].on_slot_item()


def test_slot_asks_voucher_or_charity(ctx):
    ctrl, hal = ctx["ctrl"], ctx["hal"]
    assert ctrl.snapshot()["slot_open"]
    assert slot(ctx, "bottle_1500")
    snap = ctrl.snapshot()
    assert ctrl.state == C.SLOT and snap["user"] is None and snap["pending"]["amount"] == 200 and snap["payout_in"] >= 28
    assert hal.bins["bottle"] == ["bottle_1500"]
    assert "lock_door" not in hal.names() and "gripper_push" not in hal.names()
    sort = [c for c in hal.calls if c[0] == "belt_sort"][-1]
    assert sort[1] == "bottle" and abs(sort[2] - 1.0) < 1e-6      # (0.0 - -0.30) / 0.30 m/s
    assert slot(ctx, "can_tall")                                  # bỏ thêm -> cộng dồn
    assert ctrl.snapshot()["pending"]["amount"] == 500
    with ctx["app"].app_context():
        assert db.session.get(Station, 1).storage_count == 2
        uid = create_user("0905550003", "Ba").id
    assert ctrl.select_user(uid) is False                         # chưa xử lý xong tiền ở lỗ từ thiện
    ctrl.logout()
    assert ctrl.state == C.SLOT
    assert ctrl.payout("save")["ok"] is False and ctrl.payout("transfer")["ok"] is False
    assert ctrl.payout("charity")["ok"]
    assert ctrl.select_user(uid)                                  # xong rồi thì người khác dùng được ngay
    with ctx["app"].app_context():
        po = Payout.query.one()
        assert (po.method, po.amount, po.source, po.is_guest, po.guest_phone, po.is_auto) == ("charity", 500, "slot", True, None, False)


def test_slot_money_shows_before_sorting(ctx):
    """Màn hình báo tiền ngay khi camera nhận ra món, không đợi thanh gạt."""
    hal, seen = ctx["hal"], []
    orig = hal.belt_sort
    hal.belt_sort = lambda kind, delay: (seen.append([d["amount"] for e, d in ctx["events"] if e == "slot:result"]), orig(kind, delay))
    assert slot(ctx, "can_tall")
    assert seen == [[300]] and hal.bins["can"] == ["can_tall"]


def test_slot_idle_goes_to_charity(ctx):
    ctrl = ctx["ctrl"]
    slot(ctx, "can_tall")
    ctrl.payout_deadline = time.monotonic() - 0.1
    ctrl.tick()
    assert ctrl.state == C.IDLE
    with ctx["app"].app_context():
        assert (Payout.query.one().is_auto, Payout.query.one().source) == (True, "slot")


def test_slot_voucher_needs_phone_and_otp(ctx):
    ctrl = ctx["ctrl"]
    printed = []
    ctx["hal"].print_voucher = lambda v: printed.append(v)
    slot(ctx, "can_tall")
    assert ctrl.payout("voucher").get("need_otp")
    assert "không hợp lệ" in ctrl.otp_send()["error"]
    otp(ctx, "0944555666")
    slot(ctx, "can_tall")                                         # bỏ thêm trong lúc đang nhập OTP
    assert ctrl.payout("voucher")["ok"]
    assert printed[0]["amount"] == 600
    assert ctrl.state == C.SLOT and ctrl.snapshot()["last_payout"]["voucher"]["code"] == printed[0]["code"]
    ctrl.slot_done_at = time.monotonic() - 1
    ctrl.tick()
    assert ctrl.state == C.IDLE
    with ctx["app"].app_context():
        v = Voucher.query.one()
        assert v.user_id is None and v.guest_phone == "0944555666"


def test_slot_voucher_attached_to_account(ctx):
    with ctx["app"].app_context():
        uid = create_user("0905550001", "Lan").id
    slot(ctx, "can_tall")
    assert otp(ctx, "0905550001")["account"]
    assert ctx["ctrl"].payout("voucher")["ok"]
    with ctx["app"].app_context():
        assert Voucher.query.one().user_id == uid and int(db.session.get(User, uid).balance) == 0


def test_slot_can_goes_to_later_pusher(ctx):
    slot(ctx, "can_tall")
    sort = [c for c in ctx["hal"].calls if c[0] == "belt_sort"][-1]
    assert sort[1] == "can" and abs(sort[2] - (0.32 + 0.30) / 0.30) < 1e-3
    assert ctx["ctrl"].snapshot()["bins"]["can"] == 1


def test_slot_other_runs_to_end_bin_with_crop(ctx, tmp_path):
    ctrl = ctx["ctrl"]
    slot(ctx, "glass_bottle")
    r = ctrl.last_slot
    assert r["status"] == "rejected" and r["kind"] == "other"
    assert ctx["hal"].bins["other"] == ["glass_bottle"]
    assert (tmp_path / r["rejected"][0]["crop_url"].removeprefix("/media/")).is_file()


def test_slot_while_tray_in_use_goes_straight_to_charity(ctx):
    uid = login(ctx)
    put(ctx, "can_tall")
    slot(ctx, "bottle_500")
    ctrl = ctx["ctrl"]
    assert ctrl.state == C.RESULT and ctrl.snapshot()["pending"]["amount"] == 300      # tiền 2 bên không lẫn nhau
    assert get_user(ctx, uid) == (0, 0)
    with ctx["app"].app_context():
        po = Payout.query.one()
        assert (po.method, po.amount, po.source, po.user_id, po.is_guest) == ("charity", 200, "slot", None, True)
    row = logs(ctx, "charity")[0]
    assert row["user_id"] is None and row["actor"] == "guest"           # nhật ký không gán cho người đang dùng khay


def test_slot_gate_closes_while_belt_busy_and_maintenance(ctx):
    ctrl = ctx["ctrl"]
    ctrl.broadcast()
    assert ("slot_gate", True) in ctx["hal"].calls
    ctx["hal"].calls.clear()
    ctrl.on_sensor("rear_door_closed", False)
    assert ctx["hal"].calls.count(("slot_gate", False)) == 1
    assert ctrl.snapshot()["slot_open"] is False and ctrl.snapshot()["maintenance"]
    ctrl.on_sensor("rear_door_closed", True)
    assert ("slot_gate", True) in ctx["hal"].calls
    ctrl._sorter_running = True
    assert ctrl.snapshot()["slot_open"] is False
    assert ctrl.on_slot_item() is False


# ------------------------------------------------------------------ thùng rác công cộng 2 bên
def test_public_bins_count_and_full(ctx):
    ctrl = ctx["ctrl"]
    assert ctrl.public_drop("left") and ctrl.public_drop("left") and ctrl.public_drop("right")
    assert ctrl.public_drop("middle") is False
    pb = ctrl.snapshot()["public_bins"]
    assert (pb["left"], pb["right"], pb["capacity"]) == (2, 1, 30)
    with ctx["app"].app_context():
        from app.services import settings_service as settings
        settings.set_setting("public_capacity", 2)
    assert ctrl.public_drop("left") is False and "public_full" in codes(ctx)
    c = ctx["client"]
    admin_login(c)
    assert c.get("/api/admin/stations").get_json()[0]["public"]["left"] == 2
    assert c.post("/api/admin/stations/1/empty-public", json={"side": "left"}).get_json()["ok"]
    assert ctrl.snapshot()["public_bins"]["left"] == 0
    assert c.post("/api/admin/stations/1/empty-public", json={"side": "x"}).status_code == 400


# ------------------------------------------------------------------ cửa sau + xe thùng
def test_rear_door_blocks_use(ctx):
    with ctx["app"].app_context():
        uid = create_user("0905550002", "Ba").id
    ctrl = ctx["ctrl"]
    ctrl.on_sensor("rear_door_closed", False)
    assert ctrl.select_user(uid) is False and "maintenance" in codes(ctx)
    ctrl.on_sensor("rear_door_closed", True)
    assert ctrl.select_user(uid)
    ctrl.on_sensor("rear_door_closed", False)
    put(ctx, "bottle_500")
    assert "capture" not in ctx["hal"].names() and "maintenance" in codes(ctx)


def test_bin_removed_and_reinserted_empties_storage(ctx):
    ctrl = ctx["ctrl"]
    slot(ctx, "bottle_500")
    with ctx["app"].app_context():
        st = db.session.get(Station, 1)
        st.storage_count, st.is_full = 300, True
        db.session.commit()
    ctrl.on_sensor("rear_door_closed", False)
    ctrl.on_sensor("storage_bin_in", True)  # chưa rút ra -> không reset
    with ctx["app"].app_context():
        assert db.session.get(Station, 1).storage_count == 300
    ctrl.on_sensor("storage_bin_in", False)
    ctrl.on_sensor("storage_bin_in", True)
    with ctx["app"].app_context():
        st = db.session.get(Station, 1)
        assert st.storage_count == 0 and not st.is_full and st.last_emptied_at
    assert ctrl.snapshot()["bins"] == {"bottle": 0, "can": 0, "other": 0}


def test_save_to_account_accumulates(ctx):
    uid = login(ctx)
    ctrl = ctx["ctrl"]
    put(ctx, "bottle_500", "can_tall")                  # 500đ
    assert ctrl.payout("save")["ok"]                    # không cần OTP
    snap = ctrl.snapshot()
    assert snap["last_payout"]["method"] == "save" and snap["last_payout"]["amount"] == 500
    assert snap["payout_in"] is None and "balance" not in snap["last_payout"]
    assert not ctrl.payout("save")["ok"]                # không có tiền mới
    ctrl.continue_session()
    put(ctx, "bottle_500")                              # mẻ 2: 200đ
    assert ctrl.payout("save")["ok"]
    with ctx["app"].app_context():
        assert db.session.get(User, uid).balance == 700
        assert {t.payout for t in Transaction.query.filter_by(user_id=uid)} == {"held"}


def test_voucher_prints_itself_and_reprints_up_to_three(ctx):
    login(ctx)
    ctrl = ctx["ctrl"]
    printed = []
    ctx["hal"].print_voucher = lambda v: printed.append(v)
    assert not ctrl.print_voucher()["ok"]               # chưa có voucher
    put(ctx, "bottle_500")
    otp(ctx)
    assert ctrl.payout("voucher")["ok"]                 # tự in luôn
    assert len(printed) == 1
    assert ctrl.print_voucher()["ok"] and ctrl.print_voucher()["ok"]
    assert not ctrl.print_voucher()["ok"]
    assert printed[0]["amount"] == 200 and printed[0]["code"].startswith("DN-") and printed[0]["qr_svg"]
    assert "print" in codes(ctx) and len(logs(ctx, "voucher_reprint")) == 2


def test_leaving_otp_page_tells_screen_the_shorter_clock(ctx):
    """Rời trang OTP ngay sau 1 lần chạm: màn hình phải nhận lại đồng hồ 30 giây, không giữ 60."""
    ctrl = ctx["ctrl"]
    assert ctrl.login_guest("0905550077")["ok"]
    put(ctx, "bottle_500")
    assert ctrl.otp_send()["ok"]
    assert ctrl.snapshot()["payout_in"] > 30
    ctx["events"].clear()
    ctrl.otp_close()
    states = [d for e, d in ctx["events"] if e == "state"]
    assert states and states[-1]["payout_in"] <= 30
