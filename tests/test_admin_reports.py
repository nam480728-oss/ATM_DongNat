"""Admin giai đoạn 3: tổng quan, rút – nạp, từ thiện, nhật ký, hồ sơ người dùng (tạm ngưng, điều chỉnh), file CSV."""
import csv
import io
import time

from app.models import ActivityLog, Station, User, db
from app.station import controller as C

from .test_admin import login as admin_login
from .test_controller import otp, put
from .test_payout_slot import guest, login, slot
from .test_user_web import PHONE, card, give, signup


def get(c, path):
    r = c.get("/api/admin/" + path)
    assert r.status_code == 200, r.get_json()
    return r.get_json()


def rows_csv(c, path):
    r = c.get("/api/admin/" + path)
    assert r.status_code == 200 and r.mimetype == "text/csv"
    text = r.get_data().decode("utf-8")
    assert text.startswith("﻿")
    return list(csv.reader(io.StringIO(text[1:])))


def timeout(ctrl):
    ctrl.payout_deadline = time.monotonic() - 0.1
    ctrl.tick()


def test_everything_needs_admin(ctx):
    c = ctx["client"]
    for p in ("overview", "pulse", "money", "charity", "charity/summary", "logs", "logs/actions", "logs/1/session", "cards", "settings",
              "payouts/1", "transactions/1", "transactions", "vouchers", "security", "orders"):
        assert c.get("/api/admin/" + p).status_code == 401, p
    for p in ("users/1/suspend", "users/1/resume", "users/1/adjust"):
        assert c.post("/api/admin/" + p, json={}).status_code == 401, p


def test_charity_groups_filters_detail_and_csv(ctx):
    ctrl, c = ctx["ctrl"], ctx["client"]
    uid = login(ctx)                                       # tài khoản, tự chọn: 300
    put(ctx, "can_tall")
    assert ctrl.payout("charity")["ok"]
    ctrl.logout()
    guest(ctx)                                             # vãng lai để máy tự góp: 200 + 300
    put(ctx, "bottle_500", "can_tall")
    timeout(ctrl)
    assert slot(ctx, "bottle_500") and ctrl.payout("charity")["ok"]      # lỗ từ thiện, tự chọn: 200
    admin_login(c)
    s = get(c, "charity/summary")
    assert (s["total"], s["month"], s["count"]) == (1000, 1000, 3)
    assert {g["key"]: (g["amount"], g["self"], g["auto"]) for g in s["groups"]} == {
        "account": (300, 300, 0), "guest": (500, 0, 500), "slot": (200, 200, 0)}
    assert len(s["months"]) == 12 and s["months"][-1]["amount"] == 1000
    assert [x["amount"] for x in get(c, "charity")["items"]] == [200, 500, 300]            # mới nhất trước
    assert [x["amount"] for x in get(c, "charity?who=slot")["items"]] == [200]
    assert [x["amount"] for x in get(c, "charity?how=auto")["items"]] == [500]
    assert [x["user_id"] for x in get(c, "charity?who=account")["items"]] == [uid]
    g = get(c, "charity?q=0933")["items"][0]
    assert (g["user"], g["phone"], g["phone_verified"], g["is_auto"], g["place"]) == ("Khách vãng lai", "0933444555", False, True, "Trạm 1")
    assert get(c, "charity?station=2")["total"] == 0 and get(c, "charity?date_to=2020-01-01")["total"] == 0
    d = get(c, f"payouts/{g['id']}")
    assert (d["bottles"], d["cans"]) == (1, 1) and d["transactions"][0]["image_url"]
    rows = rows_csv(c, "charity?csv=1")
    assert len(rows) == 4 and rows[2][1:4] == ["Khách vãng lai", "0933 444 555 (chưa xác minh)", "Trạm 1"] and rows[2][5:] == ["Tự động (hết giờ)", "500"]
    assert get(c, "charity?who=old")["total"] == 0
    assert c.get("/api/admin/charity?date_from=hom-qua").status_code == 400
    assert c.get("/api/admin/charity?station=abc").status_code == 400


def test_money_has_accounts_and_guests_once(ctx):
    ctrl, c = ctx["ctrl"], ctx["client"]
    uid = login(ctx)
    put(ctx, "bottle_500", "can_tall")
    assert ctrl.payout("charity")["ok"]                    # sao kê: +500 đổi chai, −500 từ thiện (không lặp ở payouts)
    ctrl.logout()
    guest(ctx)
    put(ctx, "can_tall")
    otp(ctx)
    assert ctrl.payout("transfer", bank="ACB", account="99887766")["ok"]
    ctrl.logout()
    admin_login(c)
    m = get(c, "money")
    assert sorted((x["kind"], x["amount"]) for x in m["items"]) == [("charity", -500), ("deposit", 500), ("transfer", -300)]
    assert {s["kind"]: s["amount"] for s in m["sums"]} == {"deposit": 500, "charity": -500, "transfer": -300}
    assert {x["kind"]: x["place"] for x in m["items"]} == dict.fromkeys(("deposit", "charity", "transfer"), "Trạm 1")
    assert [x["kind"] for x in get(c, "money?who=guest")["items"]] == ["transfer"]
    assert len(get(c, "money?who=account")["items"]) == 2 and len(get(c, f"money?user_id={uid}")["items"]) == 2
    assert [x["kind"] for x in get(c, "money?kind=transfer")["items"]] == ["transfer"]
    assert get(c, "money?station=1")["total"] == 3 and get(c, "money?station=2")["total"] == 0
    assert [x["phone"] for x in get(c, "money?q=0933444555")["items"]] == ["0933444555"]
    page = get(c, "money?limit=2&page=2")
    assert (page["pages"], page["page"], len(page["items"])) == (2, 2, 1)
    assert "99887766" not in c.get("/api/admin/money").get_data(as_text=True)


def test_card_topup_counted_once(ctx):
    card(ctx)
    c = ctx["client"]
    admin_login(c)
    with ctx["app"].app_context():
        held = User.query.one().card_balance
    sums = {s["kind"]: s["amount"] for s in get(c, "money")["sums"]}
    assert sums["card_topup"] == held > 0
    d = get(c, "cards")
    assert d["held"] == held and (d["items"][0]["balance"], d["items"][0]["topup"], d["items"][0]["spent"]) == (held, held, 0)


def test_suspend_logs_out_web_and_atm_then_resume(ctx):
    web, _ = signup(ctx)
    ctrl, a = ctx["ctrl"], ctx["client"]
    admin_login(a)
    with ctx["app"].app_context():
        uid = User.query.one().id
    assert ctrl.select_user(uid)
    put(ctx, "bottle_500")                                 # đang có tiền chờ chọn
    url = f"/api/admin/users/{uid}"
    assert a.post(url + "/suspend", json={"reason": "  "}).status_code == 400
    r = a.post(url + "/suspend", json={"reason": "Nghi gian lận"})
    assert r.status_code == 200 and (r.get_json()["is_active"], r.get_json()["balance"]) == (False, 200)       # tiền vẫn được cộng
    assert ctrl.state == C.IDLE and web.get("/api/me").status_code == 401
    assert ctrl.lookup_phone(PHONE)["ok"] is False
    d = a.get(url).get_json()
    assert d["suspend_reason"] == "Nghi gian lận" and d["earned"] == 200
    assert "Nghi gian lận" in get(a, "logs?action=admin")["items"][0]["detail"]
    assert a.post(url + "/resume").get_json()["suspend_reason"] is None
    assert ctrl.lookup_phone(PHONE)["ok"]


def test_adjust_needs_reason_and_is_recorded(ctx):
    signup(ctx)
    uid = give(ctx, PHONE, 5000)
    a = ctx["client"]
    admin_login(a)
    url, body = f"/api/admin/users/{uid}/adjust", {"wallet": "balance", "sign": "-", "amount": 2000, "reason": "Quét nhầm 10 chai"}
    for bad in ({"reason": ""}, {"amount": 0}, {"amount": -5}, {"amount": 9000}, {"sign": "x"}, {"wallet": "khac"}, {"amount": "1e5"}):
        assert a.post(url, json=body | bad).status_code == 400, bad
    assert a.post(url, json=body).get_json()["balance"] == 3000
    row = get(a, "money?kind=adjust")["items"][0]
    assert (row["amount"], row["balance_after"], row["note"], row["place"]) == (-2000, 3000, "Quét nhầm 10 chai", "Admin")
    log = get(a, "logs?q=Quét nhầm")["items"][0]
    assert (log["user"], log["amount"], log["place"]) == ("Admin", -2000, "admin")


def test_logs_filters_session_and_csv(ctx):
    ctrl, c = ctx["ctrl"], ctx["client"]
    guest(ctx)
    put(ctx, "bottle_500")
    assert ctrl.otp_send()["ok"] and not ctrl.otp_verify("111111")["ok"]
    otp(ctx)
    assert ctrl.payout("voucher")["ok"] and ctrl.continue_session()
    put(ctx, "foam_box")                                   # bị trả lại, có ảnh
    ctrl.logout()
    signup(ctx)
    admin_login(c)
    assert get(c, "pulse")["log"] > 0
    items = get(c, "logs")["items"]
    assert [x["id"] for x in items] == sorted((x["id"] for x in items), reverse=True)
    bad = get(c, "logs?result=fail&action=scan_reject")["items"][0]
    assert (bad["user"], bad["phone"], bad["is_guest"], bad["place_vi"]) == ("Khách vãng lai", "0933444555", True, "Trạm 1")
    s = get(c, f"logs/{bad['id']}/session")
    acts = [x["action"] for x in s["items"]]
    assert s["by"] == "session" and acts[0] in ("phone_enter", "guest_start") and acts[-1] == "session_end" and "voucher" in acts
    assert next(x for x in s["items"] if x["action"] == "scan_reject")["tx"]["rejected"][0]["crop_url"]
    assert get(c, "logs?place=web&action=register")["items"][0]["ip"]
    assert get(c, "logs?q=0933444555")["total"] == len(s["items"])
    assert get(c, "logs?station=2")["total"] == 0
    reg = get(c, "logs?action=register")["items"][0]
    assert get(c, f"logs/{reg['id']}/session")["by"] == "time"
    text = c.get("/api/admin/logs?csv=1").get_data(as_text=True)
    assert "123456" not in text and "111111" not in text
    assert get(c, "logs?q=nhat-ky.csv")["total"] == 1      # tải file cũng được ghi lại
    for method in ("post", "patch", "delete", "put"):      # nhật ký chỉ để xem
        assert getattr(c, method)("/api/admin/logs").status_code == 405
        assert getattr(c, method)("/api/admin/logs/1/session").status_code == 405


def test_csv_cannot_run_as_formula(ctx):
    signup(ctx, name="=HYPERLINK(1)")
    c = ctx["client"]
    admin_login(c)
    assert all(not cell.startswith("=") for row in rows_csv(c, "logs?csv=1") for cell in row)


def test_security_guest_tag_and_filters(ctx):
    ctrl, c = ctx["ctrl"], ctx["client"]
    ctrl.on_security("impact", 3.4)
    guest(ctx)
    ctrl.on_security("tamper", 1), ctrl.on_security("tamper", 1), ctrl.on_security("tamper", 1)
    admin_login(c)
    g = get(c, "security?who=guest")["items"]
    assert len(g) == 1 and g[0]["guest"] == {"phone": "0933444555", "phone_verified": False} and "Khách" not in g[0]["detail"]
    assert [x["kind"] for x in get(c, "security?who=none")["items"]] == ["impact"]
    assert get(c, "security?q=0933444555")["total"] == 1


def test_phone_search_finds_guest_uses_and_later_account(ctx):
    guest(ctx, PHONE)
    put(ctx, "bottle_500")
    timeout(ctx["ctrl"])
    signup(ctx)
    c = ctx["client"]
    admin_login(c)
    with ctx["app"].app_context():
        uid = User.query.one().id
    ctx["ctrl"].select_user(uid)
    put(ctx, "can_tall")
    ctx["ctrl"].logout()
    assert [x["is_guest"] for x in get(c, f"transactions?q={PHONE}")["items"]] == [False, True]
    assert get(c, f"users/{uid}")["guest_uses"] == 1


def test_todo_lists_full_station(ctx):
    c = ctx["client"]
    admin_login(c)
    assert get(c, "overview")["todo"] == []
    with ctx["app"].app_context():
        st = db.session.get(Station, 1)
        st.storage_count = round(st.storage_capacity * .8)
        db.session.commit()
    t = get(c, "overview")["todo"]
    assert len(t) == 1 and "sắp đầy" in t[0]["text"] and not t[0]["urgent"]
    with ctx["app"].app_context():
        db.session.get(Station, 1).storage_count = round(db.session.get(Station, 1).storage_capacity * .95)
        db.session.commit()
    assert get(c, "overview")["todo"][0]["urgent"] and get(c, "overview")["todo"][0]["page"] == "atm"
    with ctx["app"].app_context():
        assert ActivityLog.query.filter_by(action="login").count() == 1
