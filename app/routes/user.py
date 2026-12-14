"""Trang người dùng /nguoi-dung + API của người dùng (/api/auth, /api/me).

Phiên người dùng (session['uid']) độc lập với phiên admin và cửa hàng trên cùng trình duyệt.
Mọi truy vấn lấy id từ phiên đăng nhập, không nhận id từ trình duyệt -> chỉ xem được dữ liệu của chính mình.
"""
from datetime import datetime
from functools import wraps

from flask import Blueprint, current_app, g, jsonify, redirect, render_template, request, session, url_for
from sqlalchemy import func

from app.models import ActivityLog, BalanceLog, Payout, RejectedItem, Station, Transaction, User, Voucher, db
from app.services import (account_service, card_service, log_service, money_service, otp_service, station_service,
                          user_service, voucher_service)

bp = Blueprint("user", __name__)

TABS = {
    "": "Tổng quan", "quy-doi": "Lịch sử quy đổi", "bien-dong": "Biến động số dư", "rut-tien": "Rút tiền",
    "the-voucher": "Thẻ voucher", "tu-thien": "Từ thiện", "tim-atm": "Tìm ATM", "ca-nhan": "Thông tin cá nhân",
}


# ------------------------------------------------------------------ phiên
def _login(u: User) -> None:
    for k in ("uid", "pwv"):
        session.pop(k, None)
    session["uid"] = u.id
    session["pwv"] = (u.password_hash or "")[-12:]      # đổi mật khẩu -> các nơi đăng nhập khác tự thoát


def _logout() -> None:
    for k in ("uid", "pwv"):
        session.pop(k, None)


def current_user() -> User | None:
    uid = session.get("uid")
    u = db.session.get(User, uid) if uid else None
    if u is None or not u.is_active or session.get("pwv") != (u.password_hash or "")[-12:]:
        if uid:
            _logout()
        return None
    return u


def user_required(fn):
    @wraps(fn)
    def wrapper(*a, **kw):
        g.user = current_user()
        if g.user is None:
            return jsonify({"error": "Vui lòng đăng nhập lại", "login": True}), 401
        return fn(*a, **kw)
    return wrapper


def _data() -> dict:
    d = request.get_json(silent=True)
    return d if isinstance(d, dict) else {}


def _error(e, code=400):
    return jsonify({"error": str(e), "locked": bool(getattr(e, "locked", False))}), code


def _money(v) -> int:
    return int(v or 0)


def _iso(d, spec="seconds"):
    return d.isoformat(" ", spec) if d else None


def _log(action, **kw):
    log_service.log(action, "web", user=kw.pop("user", None) or g.get("user"), **kw)


def _verify(phone: str, purpose: str, code, user: User | None = None) -> None:
    """Kiểm tra OTP; sai thì ghi nhật ký (không ghi mã). Đúng thì CHƯA commit."""
    try:
        otp_service.verify(phone, purpose, code)
    except otp_service.OtpError as e:
        log_service.log("otp_wrong", "web", user=user, phone=phone, result="fail",
                        detail="Sai quá 5 lần, tạm khóa 5 phút" if e.locked else None)
        raise


# ------------------------------------------------------------------ trang
@bp.get("/nguoi-dung")
@bp.get("/nguoi-dung/<tab>")
def page(tab=""):
    if tab not in TABS:
        return redirect(url_for("user.page"))
    if current_user() is None:
        return redirect(url_for("user.auth_page", next=tab or None))
    return render_template("web/user.html", tabs=TABS, tab=tab, banks=current_app.config["BANKS"],
                           card_sec=card_service.QR_SEC, demo_otp=current_app.config["DEMO_OTP"])


@bp.get("/dang-nhap")
def auth_page():
    nxt = request.args.get("next")
    if nxt == "demo-thuc-te":
        nxt = url_for("camera.page")
    else:
        nxt = url_for("user.page", tab=nxt if nxt in TABS and nxt else None)
    if current_user():
        return redirect(nxt)
    return render_template("web/auth.html", next_url=nxt, demo_otp=current_app.config["DEMO_OTP"])


# ------------------------------------------------------------------ đăng ký / đăng nhập / quên mật khẩu
@bp.post("/api/auth/signup/send")
def signup_send():
    d = _data()
    try:
        _, phone, _old = account_service.check_signup(d.get("name"), d.get("phone"), d.get("password"), d.get("password2"))
        otp_service.send(phone, "signup")
    except ValueError as e:
        return _error(e)
    log_service.log("otp_send", "web", phone=phone, detail="Đăng ký tài khoản")
    return jsonify({"phone": phone})


@bp.post("/api/auth/signup")
def signup():
    d = _data()
    try:
        name, phone, old = account_service.check_signup(d.get("name"), d.get("phone"), d.get("password"), d.get("password2"))
        _verify(phone, "signup", d.get("code"))
        user = account_service.sign_up(name, phone, str(d["password"]), old)
    except ValueError as e:
        return _error(e)
    _login(user)
    _log("register", user=user, detail="Đặt mật khẩu cho tài khoản đã có ở trạm" if old else None)
    return jsonify({"ok": True})


@bp.post("/api/auth/login")
def login():
    d = _data()
    phone = user_service.normalize_phone(d.get("phone"))
    if not user_service.valid_phone(phone):
        return _error("Số điện thoại không hợp lệ")
    left = account_service.blocked_minutes(phone)
    if left:
        log_service.log("login_blocked", "web", phone=phone, result="fail")
        return _error(f"Đã nhập sai quá {account_service.MAX_WRONG} lần. Vui lòng thử lại sau {left} phút", 429)
    user = user_service.find_by_phone(phone)
    if user and user.is_active and not user.password_hash:
        return _error("Số này chưa đặt mật khẩu. Vui lòng bấm Đăng ký bằng đúng số này, số dư vẫn được giữ nguyên")
    if not account_service.password_ok(user, d.get("password")):
        log_service.log("login", "web", actor="guest", user=user, phone=phone, result="fail", detail="Sai mật khẩu" if user else "Số chưa đăng ký")
        left = account_service.blocked_minutes(phone)
        return _error(f"Đã nhập sai quá {account_service.MAX_WRONG} lần. Vui lòng thử lại sau {left} phút" if left
                      else "Sai số điện thoại hoặc mật khẩu", 429 if left else 401)
    if not user.is_active:
        log_service.log("login_blocked", "web", user=user, result="fail", detail="Tài khoản đang tạm ngưng")
        why = f": {user.suspend_reason}" if user.suspend_reason else ""
        return _error(f"Tài khoản đang tạm ngưng{why}. Vui lòng liên hệ quản lý", 403)
    _login(user)
    _log("login", user=user)
    return jsonify({"ok": True})


@bp.post("/api/auth/logout")
def logout():
    u = current_user()
    if u:
        _log("logout", user=u)
    _logout()
    return jsonify({"ok": True})


def _reset_user(phone) -> User:
    user = user_service.find_by_phone(phone)
    if user is None:
        raise user_service.UserError("Số điện thoại này chưa có tài khoản")
    if not user.is_active:
        raise user_service.UserError("Tài khoản này đang tạm ngưng, vui lòng liên hệ quản lý")
    return user


@bp.post("/api/auth/reset/send")
def reset_send():
    d = _data()
    try:
        user = _reset_user(d.get("phone"))
        otp_service.send(user.phone, "reset")
    except ValueError as e:
        return _error(e)
    log_service.log("otp_send", "web", user=user, detail="Quên mật khẩu")
    return jsonify({"phone": user.phone})


@bp.post("/api/auth/reset")
def reset():
    d = _data()
    try:
        user = _reset_user(d.get("phone"))
        password = account_service.check_new_password(d.get("password"), d.get("password2"))
        _verify(user.phone, "reset", d.get("code"), user)
        account_service.set_password(user, password)
        db.session.commit()
    except ValueError as e:
        return _error(e)
    _login(user)
    _log("password_reset", user=user)
    return jsonify({"ok": True})


# ------------------------------------------------------------------ tổng quan
def _statement_row(r: BalanceLog) -> dict:
    return {"id": r.id, "wallet": r.wallet, "kind": r.kind, "title": money_service.KINDS.get(r.kind, r.kind), "note": r.note,
            "amount": int(r.amount), "balance_after": int(r.balance_after), "created_at": _iso(r.created_at)}


def _wallets(u: User) -> dict:
    return {"balance": _money(u.balance), "card_balance": _money(u.card_balance)}


@bp.get("/api/me")
@user_required
def me():
    u = g.user
    bottles, cans, times = db.session.query(
        func.coalesce(func.sum(Transaction.bottles), 0), func.coalesce(func.sum(Transaction.cans), 0), func.count()
    ).filter(Transaction.user_id == u.id, Transaction.status == "accepted").one()
    recent = BalanceLog.query.filter_by(user_id=u.id).order_by(BalanceLog.id.desc()).limit(5).all()
    return jsonify({
        "name": u.name, "phone": u.phone, "created_at": _iso(u.created_at, "minutes"), **_wallets(u),
        "bottles": int(bottles), "cans": int(cans), "times": times, "total_donated": _money(u.total_donated),
        "recent": [_statement_row(r) for r in recent],
    })


# ------------------------------------------------------------------ lịch sử
def _month(column):
    """?month=YYYY-MM -> điều kiện lọc (trống = tất cả)."""
    v = request.args.get("month", "")
    if not v:
        return True
    start = datetime.strptime(v, "%Y-%m")
    end = start.replace(year=start.year + start.month // 12, month=start.month % 12 + 1)
    return (column >= start) & (column < end)


def _page(query, order) -> tuple[list, bool]:
    """30 dòng mỗi lần, ?offset=…"""
    try:
        offset = max(0, int(request.args.get("offset", 0)))
    except ValueError:
        offset = 0
    rows = query.order_by(order.desc()).offset(offset).limit(31).all()
    return rows[:30], len(rows) > 30


@bp.errorhandler(ValueError)
def _bad_value(_e):
    return jsonify({"error": "Dữ liệu không hợp lệ"}), 400


def _stations() -> dict:
    return {s.id: s.code or s.name for s in Station.query.all()}


PAID = {"held": "Cộng vào tài khoản", "charity": "Góp từ thiện", "voucher": "In voucher", "transfer": "Chuyển vào STK"}


@bp.get("/api/me/exchanges")
@user_required
def exchanges():
    q = Transaction.query.filter(Transaction.user_id == g.user.id, _month(Transaction.created_at))
    rows, more = _page(q, Transaction.id)
    bottles, cans, amount = q.filter(Transaction.status == "accepted").with_entities(
        func.coalesce(func.sum(Transaction.bottles), 0), func.coalesce(func.sum(Transaction.cans), 0),
        func.coalesce(func.sum(Transaction.amount), 0)).one()
    names = _stations()
    bad = dict(db.session.query(RejectedItem.transaction_id, func.count()).filter(
        RejectedItem.transaction_id.in_([t.id for t in rows])).group_by(RejectedItem.transaction_id).all()) if rows else {}

    def result(t):
        if t.status == "accepted":
            return PAID.get(t.payout, "Đang chờ chọn")
        return f"Trả lại: có {bad[t.id]} vật không nhận" if bad.get(t.id) else "Trả lại: không nhìn rõ"

    return jsonify({
        "total": {"bottles": int(bottles), "cans": int(cans), "amount": int(amount)}, "more": more,
        "items": [{"id": t.id, "created_at": _iso(t.created_at), "ok": t.status == "accepted", "bottles": t.bottles,
                   "place": "Demo thực tế" if t.source == "camera" else names.get(t.station_id, "")
                   + (" · Lỗ từ thiện" if t.source == "slot" else ""),
                   "cans": t.cans, "amount": _money(t.amount), "result": result(t)} for t in rows]})


@bp.get("/api/me/statement")
@user_required
def statement():
    q = BalanceLog.query.filter(BalanceLog.user_id == g.user.id, _month(BalanceLog.created_at))
    wallet = request.args.get("wallet", "balance")
    if wallet in ("balance", "card"):
        q = q.filter(BalanceLog.wallet == wallet)
    rows, more = _page(q, BalanceLog.id)
    return jsonify({**_wallets(g.user), "more": more, "items": [_statement_row(r) for r in rows]})


# ------------------------------------------------------------------ rút tiền
@bp.post("/api/me/withdraw/send")
@user_required
def withdraw_send():
    """Bước xem lại: kiểm tra trước rồi mới gửi OTP."""
    d = _data()
    try:
        amount = money_service.parse_amount(d.get("amount"))
        bank, last4 = money_service.clean_account(d.get("bank"), d.get("account"))
        if amount > _money(g.user.balance):
            raise money_service.MoneyError(f"Số dư chỉ còn {money_service.format_vnd(_money(g.user.balance))}")
        otp_service.send(g.user.phone, "withdraw")
    except ValueError as e:
        return _error(e)
    _log("otp_send", detail=f"Rút tiền về {bank} ****{last4}", amount=amount)
    return jsonify({"phone": user_service.mask_phone(g.user.phone), "amount": amount, "bank": bank, "last4": last4})


@bp.post("/api/me/withdraw")
@user_required
def withdraw():
    d = _data()
    try:
        amount = money_service.parse_amount(d.get("amount"))
        _verify(g.user.phone, "withdraw", d.get("code"), g.user)
        user = money_service.lock_user(g.user.id)
        po = money_service.withdraw(user, amount, d.get("bank"), d.get("account"), d.get("ref"))
        _log("withdraw", amount=amount, detail=f"{po.bank} ****{po.account_last4}", commit=False)
        db.session.commit()
    except ValueError as e:
        db.session.rollback()
        return _error(e)
    return jsonify({"ok": True, "amount": amount, "bank": po.bank, "last4": po.account_last4, **_wallets(user)})


@bp.get("/api/me/withdrawals")
@user_required
def withdrawals():
    rows = Payout.query.filter_by(user_id=g.user.id, method="transfer").order_by(Payout.id.desc()).limit(20).all()
    return jsonify([{"id": p.id, "amount": _money(p.amount), "bank": p.bank, "last4": p.account_last4,
                     "created_at": _iso(p.created_at)} for p in rows])


# ------------------------------------------------------------------ thẻ voucher + phiếu giấy
@bp.post("/api/me/card/topup")
@user_required
def card_topup():
    d = _data()
    try:
        amount = money_service.parse_amount(d.get("amount"))
        user = money_service.lock_user(g.user.id)
        money_service.topup_card(user, amount, d.get("ref"))
        _log("card_topup", amount=amount, commit=False)
        db.session.commit()
    except ValueError as e:
        db.session.rollback()
        return _error(e)
    return jsonify({"ok": True, "amount": amount, **_wallets(user)})


@bp.post("/api/me/card/code")
@user_required
def card_code():
    """Mã QR mới cho thẻ voucher (trang tự gọi lại mỗi 60 giây khi đang mở mã)."""
    if not _money(g.user.card_balance):
        return _error("Thẻ voucher chưa có tiền")
    code = card_service.issue(g.user)
    base = current_app.config["PUBLIC_BASE_URL"] or request.host_url
    return jsonify({"code": code, "seconds": card_service.QR_SEC, "card_balance": _money(g.user.card_balance),
                    "qr_svg": voucher_service.qr_svg(voucher_service.voucher_url(code, base))})


@bp.get("/api/me/card")
@user_required
def card():
    """Số dư thẻ + các lần mua (trang hỏi lại vài giây một lần khi đang mở mã để báo ngay lúc bị trừ tiền)."""
    base = current_app.config["PUBLIC_BASE_URL"] or request.host_url
    vs = Voucher.query.filter_by(user_id=g.user.id).order_by(Voucher.id.desc()).limit(20).all()
    return jsonify({**_wallets(g.user), "purchases": card_service.last_purchases(g.user),
                    "vouchers": [] if request.args.get("brief") else [
                        voucher_service.voucher_to_dict(v, qr=voucher_service.effective_status(v) == "active", base_url=base)
                        for v in vs]})


# ------------------------------------------------------------------ từ thiện
@bp.post("/api/me/donate")
@user_required
def donate():
    d = _data()
    try:
        amount = money_service.parse_amount(d.get("amount"))
        user = money_service.lock_user(g.user.id)
        money_service.donate(user, amount, d.get("ref"))
        _log("charity", amount=amount, detail="Từ số dư trên web", commit=False)
        db.session.commit()
    except ValueError as e:
        db.session.rollback()
        return _error(e)
    return jsonify({"ok": True, "amount": amount, **_wallets(user)})


@bp.get("/api/me/donations")
@user_required
def donations():
    q = Payout.query.filter_by(user_id=g.user.id, method="charity")
    rows, more = _page(q, Payout.id)
    names = _stations()
    return jsonify({**_wallets(g.user), "total": _money(q.with_entities(func.sum(Payout.amount)).scalar()), "more": more,
                    "items": [{"id": p.id, "amount": _money(p.amount), "created_at": _iso(p.created_at),
                               "place": "Trên web" if p.source == "web" else f"Tại {names.get(p.station_id, 'trạm')}"}
                              for p in rows]})


# ------------------------------------------------------------------ tìm ATM
@bp.get("/api/stations")
def stations():
    """Các trạm đang hoạt động cho bản đồ (công khai, không có thông tin người dùng)."""
    running = current_app.extensions["stations"]
    out = []
    for s in Station.query.filter_by(is_active=True).order_by(Station.id).all():
        c = running.get(s.id)
        out.append({**station_service.station_info(s), **station_service.fill_level(s),
                    "maintenance": bool(c and c.maintenance)})
    return jsonify(out)


# ------------------------------------------------------------------ thông tin cá nhân
@bp.patch("/api/me")
@user_required
def rename():
    old = g.user.name
    try:
        user_service.update_user(g.user, name=str(_data().get("name") or ""))
    except ValueError as e:
        db.session.rollback()
        return _error(e)
    _log("profile", detail=f"Đổi tên: {old} sang {g.user.name}")
    return jsonify({"ok": True, "name": g.user.name})


@bp.post("/api/me/phone/send")
@user_required
def phone_send():
    """Đổi SĐT: OTP gửi về SỐ MỚI."""
    phone = user_service.normalize_phone(_data().get("phone"))
    try:
        _check_new_phone(phone)
        otp_service.send(phone, "phone")
    except ValueError as e:
        return _error(e)
    _log("otp_send", detail=f"Đổi số điện thoại sang {phone}")
    return jsonify({"phone": phone})


def _check_new_phone(phone: str) -> None:
    if not user_service.valid_phone(phone):
        raise user_service.UserError("Số điện thoại không hợp lệ")
    if phone == g.user.phone:
        raise user_service.UserError("Đây là số bạn đang dùng")
    if user_service.find_by_phone(phone):
        raise user_service.UserError("Số điện thoại này đã có tài khoản khác")


@bp.post("/api/me/phone")
@user_required
def phone_change():
    d = _data()
    phone, old = user_service.normalize_phone(d.get("phone")), g.user.phone
    try:
        _check_new_phone(phone)
        _verify(phone, "phone", d.get("code"), g.user)
        user_service.update_user(g.user, phone=phone)
    except ValueError as e:
        db.session.rollback()
        return _error(e)
    _log("profile", detail=f"Đổi số điện thoại: {old} sang {phone}")
    return jsonify({"ok": True, "phone": phone})


@bp.post("/api/me/password")
@user_required
def password_change():
    d = _data()
    left = account_service.blocked_minutes(g.user.phone)
    if left:
        return _error(f"Đã nhập sai quá nhiều lần. Vui lòng thử lại sau {left} phút", 429)
    if not account_service.password_ok(g.user, d.get("old")):
        _log("login", result="fail", detail="Sai mật khẩu cũ khi đổi mật khẩu")
        return _error("Mật khẩu hiện tại chưa đúng")
    try:
        account_service.set_password(g.user, account_service.check_new_password(d.get("password"), d.get("password2")))
        db.session.commit()
    except ValueError as e:
        return _error(e)
    _login(g.user)
    _log("password_change")
    return jsonify({"ok": True})


@bp.get("/api/me/logins")
@user_required
def logins():
    names = _stations()
    rows = (ActivityLog.query.filter(ActivityLog.user_id == g.user.id, ActivityLog.action.in_(("login", "atm_login", "register")))
            .order_by(ActivityLog.id.desc()).limit(20).all())
    return jsonify([{"id": r.id, "created_at": _iso(r.created_at), "ok": r.result == "ok", "ip": r.ip, "device": r.device,
                     "place": names.get(r.station_id, "Trạm") if r.place == "atm" else "Web",
                     "action": log_service.ACTIONS.get(r.action, r.action), "detail": r.detail} for r in rows])
