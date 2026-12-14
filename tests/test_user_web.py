"""Trang người dùng: đăng ký, đăng nhập, OTP, rút tiền, thẻ voucher, từ thiện, quyền xem dữ liệu, nhật ký."""
from datetime import datetime, timedelta

from app.models import ActivityLog, BalanceLog, CardCode, Merchant, Order, OtpCode, Payout, User, db
from app.services import money_service, voucher_service
from app.services.user_service import create_user

from .test_admin import login as admin_login
from .test_controller import put

PHONE, PW = "0912345678", "matkhau1"


def signup(ctx, phone=PHONE, name="Trần Văn Nam", pw=PW, code="123456", client=None):
    c = client or ctx["app"].test_client()
    form = {"name": name, "phone": phone, "password": pw, "password2": pw}
    r = c.post("/api/auth/signup/send", json=form)
    assert r.status_code == 200, r.get_json()
    r = c.post("/api/auth/signup", json=form | {"code": code})
    return c, r


def give(ctx, phone, amount):
    with ctx["app"].app_context():
        u = User.query.filter_by(phone=phone).one()
        money_service.change(money_service.lock_user(u.id), amount, "deposit", "Nạp để thử")
        db.session.commit()
        return u.id


def shop(ctx, code="SHOP1"):
    with ctx["app"].app_context():
        voucher_service.create_merchant(code, "Tạp hóa", "4321")
    c = ctx["app"].test_client()
    assert c.post("/api/shop/login", json={"code": code, "pin": "4321"}).status_code == 200
    return c


# ------------------------------------------------------------------ tài khoản
def test_signup_login_logout(ctx):
    c = ctx["app"].test_client()
    assert c.get("/nguoi-dung").status_code == 302 and c.get("/api/me").status_code == 401
    bad = {"name": "Nam", "phone": PHONE, "password": "123", "password2": "123"}
    assert "6 ký tự" in c.post("/api/auth/signup/send", json=bad).get_json()["error"]
    assert "giống nhau" in c.post("/api/auth/signup/send", json=bad | {"password": "1234567"}).get_json()["error"]
    c, r = signup(ctx, code="000000")
    assert r.status_code == 400 and "còn 4 lần" in r.get_json()["error"]
    c, r = signup(ctx)
    assert r.status_code == 200
    assert c.get("/nguoi-dung").status_code == 200 and c.get("/nguoi-dung/rut-tien").status_code == 200
    assert c.get("/nguoi-dung/khong-co").status_code == 302
    me = c.get("/api/me").get_json()
    assert (me["name"], me["phone"], me["balance"]) == ("Trần Văn Nam", PHONE, 0)
    assert "đã có tài khoản" in c.post("/api/auth/signup/send", json={"name": "X", "phone": PHONE, "password": PW, "password2": PW}).get_json()["error"]
    c.post("/api/auth/logout", json={})
    assert c.get("/api/me").status_code == 401
    assert c.post("/api/auth/login", json={"phone": PHONE, "password": "sai"}).status_code == 401
    assert c.post("/api/auth/login", json={"phone": "+84 912 345 678", "password": PW}).status_code == 200
    with ctx["app"].app_context():
        u = User.query.one()
        assert PW not in u.password_hash
        logs = repr([(r.action, r.detail, r.result, r.device, r.ip) for r in ActivityLog.query])
        assert PW not in logs and "123456" not in logs and "'sai'" not in logs
        assert [r.result for r in ActivityLog.query.filter_by(action="login").order_by(ActivityLog.id)] == ["fail", "ok"]


def test_old_station_user_sets_password_and_keeps_balance(ctx):
    with ctx["app"].app_context():
        create_user(PHONE, "Nam")
    give(ctx, PHONE, 700)
    c = ctx["app"].test_client()
    assert "Đăng ký" in c.post("/api/auth/login", json={"phone": PHONE, "password": PW}).get_json()["error"]
    c, r = signup(ctx)
    assert r.status_code == 200 and c.get("/api/me").get_json()["balance"] == 700
    with ctx["app"].app_context():
        assert User.query.count() == 1


def test_five_wrong_passwords_block_then_expire(ctx):
    signup(ctx)
    c = ctx["app"].test_client()
    for _ in range(4):
        assert c.post("/api/auth/login", json={"phone": PHONE, "password": "x"}).status_code == 401
    assert c.post("/api/auth/login", json={"phone": PHONE, "password": "x"}).status_code == 429
    assert c.post("/api/auth/login", json={"phone": PHONE, "password": PW}).status_code == 429      # đúng cũng phải chờ
    with ctx["app"].app_context():
        for r in ActivityLog.query.filter_by(action="login", result="fail"):
            r.created_at -= timedelta(minutes=6)
        db.session.commit()
    assert c.post("/api/auth/login", json={"phone": PHONE, "password": PW}).status_code == 200


def test_reset_password_kicks_other_devices(ctx):
    c1, _ = signup(ctx)
    c2 = ctx["app"].test_client()
    assert c2.post("/api/auth/reset/send", json={"phone": "0999999999"}).status_code == 400
    assert c2.post("/api/auth/reset/send", json={"phone": PHONE}).status_code == 200
    form = {"phone": PHONE, "password": "moi12345", "password2": "moi12345", "code": "123456"}
    assert c2.post("/api/auth/reset", json=form).status_code == 200
    assert c2.get("/api/me").status_code == 200 and c1.get("/api/me").status_code == 401
    assert c1.post("/api/auth/reset", json=form).status_code == 400            # mã chỉ dùng 1 lần


def test_suspended_user_is_logged_out(ctx):
    c, _ = signup(ctx)
    with ctx["app"].app_context():
        u = User.query.one()
        u.is_active, u.suspend_reason = False, "Nghi gian lận"
        db.session.commit()
    assert c.get("/api/me").status_code == 401
    r = c.post("/api/auth/login", json={"phone": PHONE, "password": PW})
    assert r.status_code == 403 and "Nghi gian lận" in r.get_json()["error"]


def test_three_roles_share_one_browser(ctx):
    c, _ = signup(ctx)
    admin_login(c)
    assert c.get("/api/me").status_code == 200 and c.get("/api/admin/users").status_code == 200
    c.post("/admin/logout")
    assert c.get("/api/me").status_code == 200 and c.get("/api/admin/users").status_code == 401


def test_profile_changes(ctx):
    c, _ = signup(ctx)
    signup(ctx, phone="0987654321", name="Hoa")
    assert c.patch("/api/me", json={"name": "  Nam   Trần "}).get_json()["name"] == "Nam Trần"
    assert "tài khoản khác" in c.post("/api/me/phone/send", json={"phone": "0987654321"}).get_json()["error"]
    assert c.post("/api/me/phone/send", json={"phone": "0912000000"}).status_code == 200
    assert c.post("/api/me/phone", json={"phone": "0912000001", "code": "123456"}).status_code == 400   # OTP của số khác
    assert c.post("/api/me/phone", json={"phone": "0912000000", "code": "123456"}).status_code == 200
    assert "chưa đúng" in c.post("/api/me/password", json={"old": "sai", "password": "abc12345", "password2": "abc12345"}).get_json()["error"]
    assert c.post("/api/me/password", json={"old": PW, "password": "abc12345", "password2": "abc12345"}).status_code == 200
    assert c.get("/api/me").get_json()["phone"] == "0912000000"
    assert {r["action"] for r in c.get("/api/me/logins").get_json()} == {"Đăng ký tài khoản", "Đăng nhập"}


# ------------------------------------------------------------------ tiền
def test_withdraw_needs_otp_and_never_twice(ctx):
    c, _ = signup(ctx)
    give(ctx, PHONE, 50000)
    p = {"amount": 30000, "bank": "BIDV", "account": "0123 456 789", "ref": "r1"}
    assert "chỉ còn" in c.post("/api/me/withdraw/send", json=p | {"amount": 60000}).get_json()["error"]
    assert "hết hạn" in c.post("/api/me/withdraw", json=p | {"code": "123456"}).get_json()["error"]     # chưa bấm gửi OTP
    assert c.post("/api/me/withdraw/send", json=p).get_json()["last4"] == "6789"
    assert c.post("/api/me/withdraw", json=p | {"code": "111111"}).status_code == 400
    assert c.get("/api/me").get_json()["balance"] == 50000
    assert c.post("/api/me/withdraw", json=p | {"code": "123456"}).get_json()["balance"] == 20000
    c.post("/api/me/withdraw/send", json=p | {"amount": 10000})
    r = c.post("/api/me/withdraw", json=p | {"amount": 10000, "code": "123456"})                        # gửi trùng mã lần bấm
    assert r.status_code == 400 and c.get("/api/me").get_json()["balance"] == 20000
    with ctx["app"].app_context():
        po = Payout.query.one()
        assert (po.source, po.station_id, po.bank, po.account_last4) == ("web", None, "BIDV", "6789")
        assert "0123456789" not in repr([r.detail for r in ActivityLog.query]) + repr([r.note for r in BalanceLog.query])
    admin_login(c)
    row = c.get("/api/admin/money?kind=withdraw").get_json()["items"][0]
    assert (row["place"], row["amount"], row["balance_after"]) == ("Web", -30000, 20000)


def test_bad_amounts_rejected(ctx):
    c, _ = signup(ctx)
    give(ctx, PHONE, 1000)
    for v in (0, -5, "abc", None, True, 10 ** 12, 1001):
        assert c.post("/api/me/donate", json={"amount": v}).status_code == 400
        assert c.post("/api/me/card/topup", json={"amount": v}).status_code == 400
    assert c.get("/api/me").get_json()["balance"] == 1000


def test_donate_and_history(ctx):
    c, _ = signup(ctx)
    give(ctx, PHONE, 1000)
    assert c.post("/api/me/donate", json={"amount": "400", "ref": "a"}).get_json()["balance"] == 600
    d = c.get("/api/me/donations").get_json()
    assert d["total"] == 400 and d["items"][0]["place"] == "Trên web"
    st = c.get("/api/me/statement").get_json()
    assert [(r["title"], r["amount"], r["balance_after"]) for r in st["items"]] == [("Góp từ thiện", -400, 600), ("Đổi chai, lon", 1000, 1000)]
    this = datetime.now().strftime("%Y-%m")
    assert len(c.get(f"/api/me/statement?month={this}").get_json()["items"]) == 2
    assert c.get("/api/me/statement?month=2020-01").get_json()["items"] == []
    assert c.get("/api/me/statement?month=xx").status_code == 400


def test_station_exchange_shows_on_web_and_only_for_owner(ctx):
    c, _ = signup(ctx)
    other, _ = signup(ctx, phone="0987654321", name="Hoa")
    ctx["ctrl"].login_phone(PHONE)
    put(ctx, "bottle_500", "can_tall")
    ctx["ctrl"].payout("save")
    ctx["ctrl"].logout()
    d = c.get("/api/me/exchanges").get_json()
    assert d["total"] == {"bottles": 1, "cans": 1, "amount": 500} and d["items"][0]["result"] == "Cộng vào tài khoản"
    assert c.get("/api/me").get_json()["balance"] == 500
    assert other.get("/api/me/exchanges").get_json()["items"] == [] and other.get("/api/me").get_json()["balance"] == 0


# ------------------------------------------------------------------ thẻ voucher
def card(ctx, amount=20000):
    c, _ = signup(ctx)
    give(ctx, PHONE, 50000)
    assert c.post("/api/me/card/code", json={}).status_code == 400          # thẻ chưa có tiền
    r = c.post("/api/me/card/topup", json={"amount": amount, "ref": "t1"}).get_json()
    assert (r["balance"], r["card_balance"]) == (50000 - amount, amount)
    return c


def test_card_pays_exact_amount_many_times(ctx):
    c, s = card(ctx), shop(ctx)
    code = c.post("/api/me/card/code", json={}).get_json()["code"]
    v = s.get(f"/api/shop/voucher/{code.lower().replace('-', '')}").get_json()        # gõ tay không dấu gạch
    assert v["kind"] == "card" and v["amount"] == 20000 and v["owner"] == "Trần V** N**"
    o = s.post("/api/shop/checkout", json={"voucher": code, "amount": 12000}).get_json()
    assert (o["card_amount"], o["cash_amount"], o["card_left"]) == (12000, 0, 8000)
    assert s.post("/api/shop/checkout", json={"voucher": code, "amount": 1000}).status_code == 400   # phải quét lại
    code = c.post("/api/me/card/code", json={}).get_json()["code"]
    s.get(f"/api/shop/voucher/{code}")
    o = s.post("/api/shop/checkout", json={"voucher": code, "amount": 15000}).get_json()             # thẻ không đủ
    assert (o["card_amount"], o["cash_amount"], o["card_left"]) == (8000, 7000, 0)
    d = c.get("/api/me/card").get_json()
    assert d["card_balance"] == 0 and d["balance"] == 30000
    assert [p["card_amount"] for p in d["purchases"]] == [8000, 12000]
    assert len(s.get("/api/shop/history").get_json()) == 2
    st = c.get("/api/me/statement?wallet=card").get_json()["items"]
    assert [r["amount"] for r in st] == [-8000, -12000, 20000]
    with ctx["app"].app_context():
        assert Order.query.count() == 2


def test_card_code_single_scan_and_expiry(ctx):
    c, s, s2 = card(ctx), shop(ctx), shop(ctx, "SHOP2")
    code = c.post("/api/me/card/code", json={}).get_json()["code"]
    assert s.get(f"/api/shop/voucher/{code}").status_code == 200
    assert s.get(f"/api/shop/voucher/{code}").status_code == 200                # quầy đó tải lại trang vẫn dùng tiếp
    assert "đã được quét" in s2.get(f"/api/shop/voucher/{code}").get_json()["error"]
    assert s2.post("/api/shop/checkout", json={"voucher": code, "amount": 1000}).status_code == 400
    code = c.post("/api/me/card/code", json={}).get_json()["code"]
    with ctx["app"].app_context():
        db.session.get(CardCode, code).created_at -= timedelta(seconds=90)
        db.session.commit()
    assert "hết hạn" in s2.get(f"/api/shop/voucher/{code}").get_json()["error"]
    assert "Không tìm thấy" in s2.get("/api/shop/voucher/TV-AAAA-AAAA").get_json()["error"]


# ------------------------------------------------------------------ bản đồ, admin
def test_stations_public_and_safe(ctx):
    rows = ctx["client"].get("/api/stations").get_json()
    assert rows[0]["percent"] == 0 and rows[0]["level"] == "ok" and "user" not in rows[0]


def test_admin_delete_user_anonymises_log(ctx):
    c = card(ctx)
    with ctx["app"].app_context():
        uid = User.query.one().id
        n = ActivityLog.query.count()
    a = ctx["app"].test_client()
    admin_login(a)
    assert "thẻ voucher" in a.delete(f"/api/admin/users/{uid}", json={"phone": PHONE}).get_json()["error"]
    c.post("/api/me/donate", json={"amount": 30000})
    with ctx["app"].app_context():
        db.session.get(User, uid).card_balance = 0
        db.session.commit()
    assert a.delete(f"/api/admin/users/{uid}", json={"phone": PHONE}).status_code == 200
    with ctx["app"].app_context():
        rows = ActivityLog.query.all()
        assert len(rows) > n and all(PHONE not in f"{r.phone} {r.detail}" and r.name != "Trần Văn Nam" for r in rows)
        assert BalanceLog.query.count() > 0 and OtpCode.query.count() == 0 and Merchant.query.count() == 0
