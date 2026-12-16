"""Trang quản trị trung tâm (mọi trạm) + API admin (đăng nhập bằng mật khẩu trong .env).

File này: hàm dùng chung (lọc, chia trang, CSV), các thao tác làm thay đổi dữ liệu (trạm, người dùng, voucher, cửa hàng,
sự cố an ninh, cài đặt) và danh sách giao dịch. Các trang báo cáo chỉ đọc ở routes/admin_reports.py.
"""
import csv
import hmac
import io
import re
from datetime import datetime, timedelta
from functools import wraps

from flask import (Blueprint, Response, abort, current_app, jsonify, redirect, render_template, request,
                   send_from_directory, session, url_for)
from sqlalchemy import func, or_

from app.areas import AREAS
from app.i18n import to_english
from app.models import (SECURITY_KINDS, SECURITY_STATUSES, BalanceLog, CardCode, Merchant, Order, OtpCode, Payout, Product, RejectedItem,
                        SecurityEvent, Setting, Station, Transaction, User, Voucher, db)
from app.services import settings_service as settings
from app.services import account_service, log_service, money_service, order_service, station_service, user_service, voucher_service

bp = Blueprint("admin", __name__)


def admin_required(fn):
    @wraps(fn)
    def wrapper(*a, **kw):
        if not session.get("admin"):
            if request.path.startswith("/api/"):
                return jsonify({"error": "Chưa đăng nhập admin"}), 401
            return redirect(url_for("admin.login"))
        return fn(*a, **kw)
    return wrapper


def _log(detail: str, **kw):
    """Nhật ký thao tác quản trị."""
    log_service.log(kw.pop("action", "admin"), "admin", actor="admin", detail=detail, **kw)


def _app():
    return current_app._get_current_object()


def _ctrl(sid, create=True):
    from app import get_controller
    return get_controller(_app(), sid, create=create)


def _running():
    return _app().extensions["stations"]


def _broadcast_all():
    for c in list(_running().values()):
        c.broadcast()


class BadFilter(ValueError):
    """Bộ lọc trên đường dẫn không hợp lệ -> 400."""


@bp.errorhandler(BadFilter)
def _bad_filter(e):
    return jsonify({"error": str(e)}), 400


def _station_arg():
    """?station=all | <id> -> None (tất cả) hoặc id trạm."""
    v = request.args.get("station", "all")
    if v not in ("", "all") and not v.isdigit():
        raise BadFilter("Trạm không hợp lệ")
    return None if v in ("", "all") else int(v)


def _iso(d, spec="minutes"):
    return d.isoformat(" ", spec) if d else None


def date_range() -> tuple[datetime | None, datetime | None]:
    """?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD -> [từ 0h ngày đầu, 0h sau ngày cuối)."""
    try:
        lo, hi = (datetime.fromisoformat(v) if (v := request.args.get(k)) else None for k in ("date_from", "date_to"))
    except ValueError:
        raise BadFilter("Ngày không hợp lệ (YYYY-MM-DD)")
    return lo, hi + timedelta(days=1) if hi else None


def page_of(total: int) -> dict:
    """?page=1&limit=50 -> offset, limit cho truy vấn + thông tin trang cho giao diện. Xuất CSV thì lấy hết (tối đa 20.000 dòng)."""
    if request.args.get("csv"):
        return {"offset": 0, "limit": 20_000, "meta": {}}
    limit = max(1, min(request.args.get("limit", 50, type=int), 200))
    pages = max(1, -(-total // limit))
    page = max(1, min(request.args.get("page", 1, type=int), pages))
    return {"offset": (page - 1) * limit, "limit": limit, "meta": {"total": total, "page": page, "pages": pages}}


def search_person(q: str, guest_phone=None, extra=None):
    """Điều kiện tìm theo tên hoặc SĐT: ra cả tài khoản lẫn lượt vãng lai bằng số đó (truy vấn phải nối sẵn bảng users)."""
    q = q.strip()
    digits = user_service.normalize_phone(q)
    conds = [User.name.ilike(f"%{q}%")]
    if len(digits) >= 2:
        conds += [c.like(f"%{digits}%") for c in (User.phone, guest_phone) if c is not None]
    if extra is not None:
        conds.append(extra.ilike(f"%{q}%"))
    return or_(*conds)


def station_codes() -> dict[int, str]:
    return {s.id: s.code or f"Trạm {s.id}" for s in Station.query.all()}


def when_text(iso: str | None) -> str:
    return datetime.fromisoformat(iso).strftime("%d/%m/%Y %H:%M:%S") if iso else ""


def phone_text(row: dict) -> str:
    """SĐT trong file CSV: có khoảng trắng để Excel không bỏ mất số 0 đầu."""
    p = row["phone"]
    if not p:
        return "Không nhập" if row["is_guest"] else ""
    return f"{p[:4]} {p[4:7]} {p[7:]}" + ("" if not row["is_guest"] else " (đã xác minh)" if row["phone_verified"] else " (chưa xác minh)")


def csv_file(name: str, header: list[str], rows: list[list]) -> Response:
    """File CSV mở được bằng Excel (UTF-8 có BOM). Ô chữ bắt đầu bằng = + - @ được thêm dấu ' để Excel không chạy như công thức."""
    def cell(v):
        return f"'{v}" if isinstance(v, str) and v[:1] in ("=", "+", "-", "@", "\t", "\r") else v
    if request.cookies.get("peace_lang") == "en":                  # trang đang xem bằng tiếng Anh (i18n.js ghi cookie)
        header, rows = [to_english(h) for h in header], [[to_english(v) for v in r] for r in rows]
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(header)
    w.writerows([[cell(v) for v in r] for r in rows])
    _log(f"Tải file {name}.csv, {len(rows)} dòng")
    return Response("\ufeff" + out.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": f"attachment; filename={name}-{datetime.now():%Y%m%d-%H%M}.csv"})


def _int(data, key, lo, hi, label):
    try:
        v = int(data[key])
    except (TypeError, ValueError, KeyError):
        raise ValueError(f"{label} phải là số nguyên")
    if not lo <= v <= hi:
        raise ValueError(f"{label} phải trong khoảng {lo:,} – {hi:,}".replace(",", "."))
    return v


# ------------------------------------------------------------------ trang
@bp.route("/admin/login", methods=["GET", "POST"])
def login():
    error = None
    if request.method == "POST":
        pw = request.form.get("password", "")
        if blocked := account_service.blocked_login("admin", request.remote_addr):
            _log("", action="login_blocked", result="fail")
            return render_template("admin/login.html", error=blocked), 429
        if hmac.compare_digest(pw.encode(), current_app.config["ADMIN_PASSWORD"].encode()):
            session["admin"] = True      # không xóa phiên người dùng / cửa hàng đang mở cùng trình duyệt
            _log("", action="login")
            return redirect(url_for("admin.dashboard"))
        error = "Sai mật khẩu"
        _log("Sai mật khẩu", action="login", result="fail")
    return render_template("admin/login.html", error=error)


@bp.post("/admin/logout")
def logout():
    if session.pop("admin", None):
        _log("", action="logout")
    return redirect(url_for("admin.login"))


TABS = {"": "Tổng quan", "atm": "ATM", "nguoi-dung": "Người dùng", "rut-nap": "Rút – nạp", "tu-thien": "Từ thiện", "an-ninh": "An ninh",
        "nhat-ky": "Nhật ký hoạt động", "giao-dich": "Giao dịch", "voucher": "Voucher – cửa hàng", "cai-dat": "Cài đặt"}


@bp.get("/admin")
@bp.get("/admin/<tab>")
@bp.get("/admin/<tab>/<int:item>")
@admin_required
def dashboard(tab="", item=None):
    if tab not in TABS or (item and tab != "nguoi-dung"):
        abort(404)
    return render_template("admin/dashboard.html", tab=tab, tabs=TABS)


# ------------------------------------------------------------------ trạm
def _station_dict(st: Station) -> dict:
    c = _running().get(st.id)
    snap_user = None
    if c and c.user_id:
        u = db.session.get(User, c.user_id)
        snap_user = f"{u.name} ({u.phone})" if u else None
    elif c and c.guest_phone:
        snap_user = f"Khách vãng lai ({c.guest_phone}{'' if c.phone_verified else ', chưa xác minh'})"
    today = Transaction.query.filter(Transaction.station_id == st.id, Transaction.status == "accepted",
                                     Transaction.created_at >= datetime.now().replace(hour=0, minute=0, second=0, microsecond=0))
    bottles, cans, amount = today.with_entities(*(func.coalesce(func.sum(c), 0) for c in (
        Transaction.bottles, Transaction.cans, Transaction.amount))).one()
    return {
        **station_service.station_info(st), **station_service.fill_level(st), "is_active": bool(st.is_active),
        "storage_count": st.storage_count, "storage_capacity": st.storage_capacity, "is_full": bool(st.is_full),
        "bins": {"bottle": st.bin_bottle, "can": st.bin_can, "other": st.bin_other},
        "public": {"left": st.public_left, "right": st.public_right, "capacity": settings.get_int("public_capacity")},
        "last_emptied_at": _iso(st.last_emptied_at),
        "online": c is not None, "state": c.state if c else None, "user": snap_user,
        "sorting": bool(c and c._sorter_running), "funnel_jam": bool(c and c.funnel["jam"]),
        "maintenance": bool(c and c.maintenance),
        "camera_blocked": bool(c and c.camera_blocked),
        "security_new": SecurityEvent.query.filter_by(station_id=st.id, status="new").count(),
        "today": {"bottles": int(bottles), "cans": int(cans), "amount": int(amount)},
    }


@bp.get("/api/admin/stations")
@admin_required
def stations():
    return jsonify([_station_dict(s) for s in Station.query.order_by(Station.id).all()])


@bp.get("/api/admin/provinces")
@admin_required
def provinces():
    return jsonify([{"code": c, "name": n} for c, n in station_service.PROVINCES])


@bp.get("/api/admin/areas")
@admin_required
def demo_areas():
    """Các khu Demo 3D (mỗi trạm đứng ở một khu)."""
    return jsonify([{"slug": a["slug"], "name": a["name"]} for a in AREAS])


@bp.post("/api/admin/stations")
@admin_required
def create_station():
    """Tạo trạm: tên + địa chỉ (số nhà / đường, phường / xã, tỉnh) + tọa độ. Mã trạm cấp tự động theo tỉnh."""
    data = request.get_json(silent=True) or {}
    try:
        cap = _int(data, "storage_capacity", 10, 100_000, "Sức chứa") if "storage_capacity" in data else 300
        st = station_service.create_station(data.get("name"), data)
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400
    st.storage_capacity = cap
    db.session.commit()
    _log(f"Thêm trạm {st.code or st.name}", station_id=st.id)
    return jsonify(_station_dict(st)), 201


@bp.patch("/api/admin/stations/<int:sid>")
@admin_required
def update_station(sid):
    st = db.session.get(Station, sid)
    if st is None:
        return jsonify({"error": "Không tìm thấy trạm"}), 404
    data = request.get_json(silent=True) or {}
    try:
        if "name" in data:
            name = " ".join(str(data["name"]).split())
            if not name:
                raise ValueError("Tên trạm không được trống")
            st.name = name[:100]
        station_service.apply_address(st, data)      # mã trạm không đổi; địa chỉ + tọa độ sửa được
        if "storage_capacity" in data:
            st.storage_capacity = _int(data, "storage_capacity", 10, 100_000, "Sức chứa")
            st.is_full = st.storage_count >= st.storage_capacity
        if "is_active" in data:
            c = _running().get(sid)
            if not data["is_active"] and c and c.state != "IDLE":
                raise ValueError("Trạm đang có người sử dụng")
            st.is_active = bool(data["is_active"])
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400
    db.session.commit()
    what = {"name": "tên", "storage_capacity": "sức chứa", "is_active": "bật lại trạm" if st.is_active else "tắt trạm"}
    _log(f"Sửa trạm {st.code or st.name}: " + ", ".join([what[k] for k in what if k in data] or ["địa chỉ"]), station_id=sid)
    if sid in _running():
        _running()[sid].broadcast()
    return jsonify(_station_dict(st))


@bp.post("/api/admin/stations/<int:sid>/empty-storage")
@admin_required
def empty_storage(sid):
    c = _ctrl(sid)
    if c is None:
        return jsonify({"error": "Không tìm thấy trạm"}), 404
    c.empty_storage()
    _log("Đã đổ thùng chứa", station_id=sid)
    return jsonify({"ok": True})


@bp.post("/api/admin/stations/<int:sid>/empty-public")
@admin_required
def empty_public(sid):
    """Nhân viên đã đổ thùng rác mini {"side": "left" | "right" | "all"}."""
    c = _ctrl(sid)
    side = str((request.get_json(silent=True) or {}).get("side", "all"))
    if c is None or not c.empty_public(side):
        return jsonify({"error": "Thùng không hợp lệ"}), 400
    _log("Đã đổ thùng rác mini " + {"left": "bên trái", "right": "bên phải"}.get(side, "hai bên"), station_id=sid)
    return jsonify({"ok": True})


@bp.post("/api/admin/stations/<int:sid>/clear-jam")
@admin_required
def clear_jam(sid):
    """Nhân viên đã gỡ vật kẹt trong phễu -> máy kiểm tra lại camera băng chuyền, chạy tiếp."""
    c = _running().get(sid)
    if c is None or not c.clear_jam():
        return jsonify({"error": "Phễu không bị kẹt"}), 400
    _log("Đã gỡ kẹt phễu", station_id=sid)
    return jsonify({"ok": True})


# ------------------------------------------------------------------ người dùng (dùng chung mọi trạm)
def _in_use(user_id: int) -> int | None:
    for sid, c in _running().items():
        if c.user_id == user_id:
            return sid
    return None


@bp.get("/api/admin/users")
@admin_required
def users():
    a, q = request.args, User.query
    if a.get("q"):
        q = q.filter(search_person(a["q"]))
    if a.get("status") in ("active", "suspended"):
        q = q.filter(User.is_active.is_(a["status"] == "active"))
    page = page_of(q.count())
    rows = q.order_by(User.last_used_at.is_(None), User.last_used_at.desc(), User.id.desc()).offset(page["offset"]).limit(page["limit"]).all()
    counts = dict(db.session.query(Transaction.user_id, func.count()).filter(
        Transaction.user_id.in_([u.id for u in rows])).group_by(Transaction.user_id).all()) if rows else {}
    return jsonify({**page["meta"], "items": [{**user_service.admin_user_dict(u), "transactions": counts.get(u.id, 0)} for u in rows]})


@bp.post("/api/admin/users")
@admin_required
def create_user():
    data = request.get_json(silent=True) or {}
    try:
        u = user_service.create_user(str(data.get("phone", "")), str(data.get("name", "")))
    except user_service.UserError as e:
        return jsonify({"error": str(e)}), 400
    _log(f"Tạo tài khoản {u.name} ({u.phone})", user=u)
    return jsonify(user_service.admin_user_dict(u)), 201


@bp.get("/api/admin/users/<int:user_id>")
@admin_required
def user_detail(user_id):
    u = db.session.get(User, user_id)
    if u is None:
        return jsonify({"error": "Không tìm thấy người dùng"}), 404
    stats = db.session.query(Transaction.station_id, func.count(), func.sum(Transaction.bottles), func.sum(Transaction.cans),
                             func.sum(Transaction.amount)).filter(
        Transaction.user_id == u.id, Transaction.status == "accepted").group_by(Transaction.station_id).all()
    return jsonify({
        **user_service.admin_user_dict(u), "in_use_at": _in_use(u.id), "earned": sum(int(r[4] or 0) for r in stats),
        "by_station": [{"station_id": s, "visits": n, "bottles": int(b or 0), "cans": int(c or 0)} for s, n, b, c, _a in stats],
        # các lần dùng kiểu vãng lai bằng chính số này (trước khi có tài khoản)
        "guest_uses": Transaction.query.filter(Transaction.is_guest.is_(True), Transaction.guest_phone == u.phone).count(),
        "security": SecurityEvent.query.filter_by(user_id=u.id).count(),
    })


@bp.patch("/api/admin/users/<int:user_id>")
@admin_required
def update_user(user_id):
    u = db.session.get(User, user_id)
    if u is None:
        return jsonify({"error": "Không tìm thấy người dùng"}), 404
    data = request.get_json(silent=True) or {}
    was = f"{u.name} ({u.phone})"
    try:
        user_service.update_user(u, phone=data.get("phone"), name=data.get("name"))
    except user_service.UserError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400
    _log(f"Sửa thông tin tài khoản {was} thành {u.name} ({u.phone})", user=u)
    return jsonify(user_service.admin_user_dict(u))


def _reason(data: dict) -> str:
    reason = " ".join(str(data.get("reason") or "").split())[:200]
    if len(reason) < 3:
        raise ValueError("Vui lòng ghi lý do")
    return reason


@bp.post("/api/admin/users/<int:user_id>/suspend")
@admin_required
def suspend_user(user_id):
    """Tạm ngưng {"reason"}: đăng xuất ngay ở web và ATM, không vào lại được. Số dư giữ nguyên."""
    try:
        reason = _reason(request.get_json(silent=True) or {})
        u = money_service.lock_user(user_id, allow_inactive=True)
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400
    sid = _in_use(u.id)
    c = _running().get(sid)
    if c and c.busy:
        db.session.rollback()
        return jsonify({"error": "ATM đang xử lý khay của người này, vui lòng thử lại sau vài giây"}), 409
    u.is_active, u.suspend_reason = False, reason
    _log(f"Tạm ngưng tài khoản {u.name} ({u.phone}). Lý do: {reason}", user=u, commit=False)
    db.session.commit()
    if c and c.user_id == user_id:
        c.logout()            # tiền mẻ đang chờ vẫn được cộng vào số dư
    db.session.refresh(u)
    return jsonify(user_service.admin_user_dict(u))


@bp.post("/api/admin/users/<int:user_id>/resume")
@admin_required
def resume_user(user_id):
    u = db.session.get(User, user_id)
    if u is None:
        return jsonify({"error": "Không tìm thấy người dùng"}), 404
    u.is_active, u.suspend_reason = True, None
    _log(f"Mở lại tài khoản {u.name} ({u.phone})", user=u, commit=False)
    db.session.commit()
    return jsonify(user_service.admin_user_dict(u))


@bp.post("/api/admin/users/<int:user_id>/adjust")
@admin_required
def adjust_user(user_id):
    """Điều chỉnh tiền {"wallet": "balance" | "card", "sign": "+" | "-", "amount", "reason"}."""
    d = request.get_json(silent=True) or {}
    try:
        reason = _reason(d)
        if d.get("wallet") not in ("balance", "card") or d.get("sign") not in ("+", "-"):
            raise ValueError("Vui lòng chọn cộng hay trừ, ở số dư hay thẻ voucher")
        amount = money_service.parse_amount(d.get("amount"))
        u = money_service.lock_user(user_id, allow_inactive=True)
        delta = amount if d["sign"] == "+" else -amount
        money_service.change(u, delta, "adjust", reason, wallet=d["wallet"])
        _log(f"{'Cộng' if delta > 0 else 'Trừ'} tiền {'số dư' if d['wallet'] == 'balance' else 'thẻ voucher'} của {u.name} ({u.phone}). "
             f"Lý do: {reason}", user=u, amount=delta, commit=False)
        db.session.commit()
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400
    return jsonify(user_service.admin_user_dict(u))


@bp.delete("/api/admin/users/<int:user_id>")
@admin_required
def delete_user(user_id):
    """Xóa hẳn người dùng {"phone": gõ lại SĐT}. Giao dịch, lượt nhận tiền, voucher giữ lại nhưng ẩn danh."""
    u = db.session.get(User, user_id)
    if u is None:
        return jsonify({"error": "Không tìm thấy người dùng"}), 404
    if _in_use(u.id):
        return jsonify({"error": "Người dùng đang sử dụng trạm"}), 409
    if user_service.normalize_phone((request.get_json(silent=True) or {}).get("phone")) != u.phone:
        return jsonify({"error": "Số điện thoại gõ lại chưa khớp"}), 400
    if u.balance or u.card_balance:
        return jsonify({"error": f"Người dùng còn {u.balance:,}đ số dư và {u.card_balance:,}đ trong thẻ voucher".replace(",", ".")}), 409
    Transaction.query.filter_by(user_id=u.id).update({"user_id": None})
    Payout.query.filter_by(user_id=u.id).update({"user_id": None})
    Voucher.query.filter_by(user_id=u.id).update({"user_id": None})
    BalanceLog.query.filter_by(user_id=u.id).update({"user_id": None})
    Order.query.filter_by(card_user_id=u.id).update({"card_user_id": None})
    CardCode.query.filter_by(user_id=u.id).delete()
    OtpCode.query.filter_by(phone=u.phone).delete()
    log_service.anonymize_user(u)
    _log(f"Xóa tài khoản có số cuối {u.phone[-3:]}", commit=False)
    db.session.delete(u)
    db.session.commit()
    return jsonify({"ok": True})


# ------------------------------------------------------------------ giao dịch / lượt nhận tiền
def _tx_dict(t: Transaction) -> dict:
    st = db.session.get(Station, t.station_id)
    return {
        "id": t.id, "station_id": t.station_id, "place": "Camera" if t.source == "camera" else (st and st.code) or f"Trạm {t.station_id}",
        **_who(t.user, t), "user_id": t.user_id,
        "source": t.source, "payout": t.payout, "payout_id": t.payout_id, "paid_at": _iso(t.paid_at, "seconds"),
        "bottles": t.bottles, "cans": t.cans, "amount": t.amount, "status": t.status,
        "scan_attempts": t.scan_attempts, "price_bottle": t.price_bottle, "price_can": t.price_can,
        "image_url": f"/media/{t.image_path}" if t.image_path else None,
        "rejected": [{"label": r.label, "label_vi": current_app.config["LABEL_VI"].get(r.label, r.label),
                      "confidence": float(r.confidence), "crop_url": f"/media/{r.crop_path}"} for r in t.rejected_items],
        "created_at": _iso(t.created_at, "seconds"),
    }


TX_STATUS_VI = {"accepted": "Đã nhận", "rejected": "Trả lại", "scan_failed": "Quét lỗi", "empty": "Khay trống"}
TX_SOURCE_VI = {"tray": "Khay nạp", "slot": "Lỗ từ thiện", "camera": "Demo thực tế"}
TX_PAYOUT_VI = {"transfer": "Chuyển vào STK", "charity": "Từ thiện", "voucher": "Voucher", "held": "Cộng vào tài khoản"}


@bp.get("/api/admin/transactions")
@admin_required
def transactions():
    a, q = request.args, Transaction.query.outerjoin(User)
    sid = _station_arg()
    lo, hi = date_range()
    if sid:
        q = q.filter(Transaction.station_id == sid)
    if a.get("who") in ("guest", "account"):
        q = q.filter(Transaction.is_guest.is_(a["who"] == "guest"))
    if a.get("user_id"):
        q = q.filter(Transaction.user_id == a.get("user_id", type=int))
    if a.get("status"):
        q = q.filter(Transaction.status == a["status"])
    if a.get("source"):
        q = q.filter(Transaction.source == a["source"])
    if a.get("payout") == "none":
        q = q.filter(Transaction.payout.is_(None))
    elif a.get("payout"):
        q = q.filter(Transaction.payout == a["payout"])
    if a.get("q"):
        q = q.filter(search_person(a["q"], Transaction.guest_phone))
    if lo:
        q = q.filter(Transaction.created_at >= lo)
    if hi:
        q = q.filter(Transaction.created_at < hi)
    page = page_of(q.count())
    rows = [_tx_dict(t) for t in q.order_by(Transaction.created_at.desc(), Transaction.id.desc()).offset(page["offset"]).limit(page["limit"])]
    if a.get("csv"):
        return csv_file("giao-dich", ["Số", "Thời gian", "Người", "Số điện thoại", "ATM", "Nguồn", "Trạng thái", "Chai", "Lon", "Tiền", "Cách nhận"],
                        [[r["id"], when_text(r["created_at"]), r["user"], phone_text(r), r["place"], TX_SOURCE_VI.get(r["source"]),
                          TX_STATUS_VI.get(r["status"]), r["bottles"], r["cans"], r["amount"], TX_PAYOUT_VI.get(r["payout"], "")] for r in rows])
    return jsonify({**page["meta"], "items": rows})


def _who(u: User | None, row) -> dict:
    """Người của 1 giao dịch / lượt nhận tiền: tài khoản, khách vãng lai (kèm SĐT đã nhập) hoặc đã xóa."""
    guest = u is None and bool(row.is_guest)
    return {"user": u.name if u else "Khách vãng lai" if guest else "Đã xóa", "is_guest": guest,
            "phone": u.phone if u else row.guest_phone or "", "phone_verified": bool(row.phone_verified) if guest else None}


def _payout_dict(p: Payout) -> dict:
    u = db.session.get(User, p.user_id) if p.user_id else None
    v = db.session.get(Voucher, p.voucher_id) if p.voucher_id else None
    st = db.session.get(Station, p.station_id) if p.station_id else None
    return {"id": p.id, "station_id": p.station_id, "method": p.method, "amount": int(p.amount), "user_id": p.user_id,
            "place": st.code or f"Trạm {st.id}" if st else "Web",
            **_who(u, p), "source": p.source, "is_auto": bool(p.is_auto),
            "bank": p.bank, "account": f"****{p.account_last4}" if p.account_last4 else None,
            "voucher": v.code if v else None, "created_at": _iso(p.created_at, "seconds")}


# ------------------------------------------------------------------ voucher
@bp.get("/api/admin/vouchers")
@admin_required
def vouchers():
    q = db.session.query(Voucher, User, Payout).outerjoin(User, User.id == Voucher.user_id).outerjoin(Payout, Payout.voucher_id == Voucher.id)
    sid = _station_arg()
    if sid:
        q = q.filter(Voucher.station_id == sid)
    st = request.args.get("status")
    now = datetime.now()
    if st == "active":
        q = q.filter(Voucher.status == "active", Voucher.expires_at >= now)
    elif st == "expired":
        q = q.filter(Voucher.status == "active", Voucher.expires_at < now)
    elif st in ("used", "void"):
        q = q.filter(Voucher.status == st)
    if request.args.get("who") in ("guest", "account"):
        q = q.filter(Payout.is_guest.is_(request.args["who"] == "guest"))
    if request.args.get("q"):
        text = request.args["q"].strip()
        code = voucher_service.normalize_code(text)
        q = q.filter(or_(search_person(text, Voucher.guest_phone), Voucher.code.like(f"%{code}%"), Voucher.code.like(f"%{text.upper()}%")))
    page = page_of(q.count())
    codes = station_codes()
    rows = q.order_by(Voucher.created_at.desc(), Voucher.id.desc()).offset(page["offset"]).limit(page["limit"]).all()
    return jsonify({**page["meta"], "items": [{
        **voucher_service.voucher_to_dict(v), "place": codes.get(v.station_id, f"Trạm {v.station_id}"),
        "user": u.name if u else "Khách vãng lai" if v.guest_phone or (p and p.is_guest) else "Đã xóa",
        "phone": u.phone if u else v.guest_phone or "", "is_guest": u is None and bool(v.guest_phone or (p and p.is_guest)),
        "phone_verified": bool(p and p.phone_verified)} for v, u, p in rows]})


@bp.post("/api/admin/vouchers/<int:vid>/void")
@admin_required
def void_voucher(vid):
    v = db.session.get(Voucher, vid)
    if v is None:
        return jsonify({"error": "Không tìm thấy voucher"}), 404
    if v.status != "active":
        return jsonify({"error": "Chỉ hủy được voucher chưa dùng"}), 400
    v.status = "void"
    db.session.commit()
    _log(f"Hủy phiếu voucher {v.code}", amount=int(v.amount))
    return jsonify({"ok": True})


# ------------------------------------------------------------------ cửa hàng / nhà xe
@bp.get("/api/admin/merchants")
@admin_required
def merchants():
    return jsonify([voucher_service.merchant_to_dict(m) for m in Merchant.query.order_by(Merchant.id).all()])


@bp.post("/api/admin/merchants")
@admin_required
def create_merchant():
    d = request.get_json(silent=True) or {}
    try:
        m = voucher_service.create_merchant(str(d.get("code", "")), str(d.get("name", "")), str(d.get("pin", "")),
                                            str(d.get("kind", "shop")), d.get("address"))
    except voucher_service.VoucherError as e:
        return jsonify({"error": str(e)}), 400
    _log(f"Thêm cửa hàng {m.name} ({m.code})")
    return jsonify(voucher_service.merchant_to_dict(m)), 201


@bp.patch("/api/admin/merchants/<int:mid>")
@admin_required
def update_merchant(mid):
    m = db.session.get(Merchant, mid)
    if m is None:
        return jsonify({"error": "Không tìm thấy cửa hàng"}), 404
    d = request.get_json(silent=True) or {}
    try:
        if d.get("pin"):
            voucher_service.set_merchant_pin(m, str(d["pin"]))
        if "name" in d and " ".join(str(d["name"]).split()):
            m.name = " ".join(str(d["name"]).split())[:100]
        if "address" in d:
            m.address = str(d["address"] or "").strip()[:200] or None
        if "kind" in d and d["kind"] in voucher_service.MERCHANT_KINDS:
            m.kind = d["kind"]
        if "is_active" in d:
            m.is_active = bool(d["is_active"])
        if "is_demo" in d:       # quầy thu ngân demo trong mô phỏng 3D vào thẳng tài khoản này (không cần PIN)
            m.is_demo = bool(d["is_demo"])
        db.session.commit()
    except voucher_service.VoucherError as e:
        return jsonify({"error": str(e)}), 400
    _log(f"Sửa cửa hàng {m.name} ({m.code})" + (", đổi PIN" if d.get("pin") else ""))
    return jsonify(voucher_service.merchant_to_dict(m))


# ------------------------------------------------------------------ an ninh (camera giám sát trên màn hình trạm)
SECURITY_STATUS_VI = {"new": "chưa xem", "seen": "đã xem", "resolved": "đã xử lý"}
GUEST_IN_DETAIL = re.compile(r" · Khách vãng lai (\d+)(?: \((đã|chưa) xác minh\))?$")      # ghi bởi controller._security  i18n-ignore


def _security_dict(e: SecurityEvent) -> dict:
    st = db.session.get(Station, e.station_id)
    detail, guest = e.detail or "", GUEST_IN_DETAIL.search(e.detail or "")
    if guest:
        detail = detail[:guest.start()]
    return {
        "id": e.id, "station_id": e.station_id, "station_code": st.code if st else None, "kind": e.kind,
        "detail": detail, "guest": {"phone": guest[1], "phone_verified": guest[2] == "đã"} if guest else None, "status": e.status, "note": e.note,
        "user": {"id": e.user.id, "name": e.user.name, "phone": e.user.phone, "is_active": e.user.is_active}
                if e.user else None,
        "image_url": f"/api/admin/security/{e.id}/image" if e.image_path else None,
        "before_url": f"/api/admin/security/{e.id}/image?before=1" if e.before_path else None,
        "created_at": _iso(e.created_at, "seconds"), "resolved_at": _iso(e.resolved_at),
    }


@bp.get("/api/admin/security")
@admin_required
def security_events():
    q = SecurityEvent.query.outerjoin(User, User.id == SecurityEvent.user_id)
    sid = _station_arg()
    lo, hi = date_range()
    if lo:
        q = q.filter(SecurityEvent.created_at >= lo)
    if hi:
        q = q.filter(SecurityEvent.created_at < hi)
    who = request.args.get("who")
    if who == "guest":
        q = q.filter(SecurityEvent.detail.contains("· Khách vãng lai "))
    elif who == "account":
        q = q.filter(SecurityEvent.user_id.is_not(None))
    elif who == "none":
        q = q.filter(SecurityEvent.user_id.is_(None), ~SecurityEvent.detail.contains("· Khách vãng lai "))
    if request.args.get("q"):
        q = q.filter(search_person(request.args["q"], extra=SecurityEvent.detail))
    if sid:
        q = q.filter(SecurityEvent.station_id == sid)
    if request.args.get("kind") in SECURITY_KINDS:
        q = q.filter(SecurityEvent.kind == request.args["kind"])
    if request.args.get("status") in SECURITY_STATUSES:
        q = q.filter(SecurityEvent.status == request.args["status"])
    if request.args.get("user_id"):
        q = q.filter(SecurityEvent.user_id == request.args.get("user_id", type=int))
    page = page_of(q.count())
    rows = q.order_by(SecurityEvent.created_at.desc(), SecurityEvent.id.desc()).offset(page["offset"]).limit(page["limit"]).all()
    return jsonify({**page["meta"], "items": [_security_dict(e) for e in rows],
                    "new": SecurityEvent.query.filter_by(status="new").count()})


@bp.patch("/api/admin/security/<int:eid>")
@admin_required
def update_security(eid):
    e = db.session.get(SecurityEvent, eid)
    if e is None:
        return jsonify({"error": "Không tìm thấy sự cố"}), 404
    d = request.get_json(silent=True) or {}
    if "status" in d:
        if d["status"] not in SECURITY_STATUSES:
            return jsonify({"error": "Trạng thái không hợp lệ"}), 400
        e.status = d["status"]
        e.resolved_at = datetime.now() if e.status == "resolved" else None
    if "note" in d:
        e.note = " ".join(str(d["note"] or "").split())[:255] or None
    db.session.commit()
    _log(f"Sự cố an ninh số {e.id}: {SECURITY_STATUS_VI[e.status]}" + (f". Ghi chú: {e.note}" if "note" in d and e.note else ""), station_id=e.station_id)
    return jsonify(_security_dict(e))


@bp.get("/api/admin/security/<int:eid>/image")
@admin_required
def security_image(eid):
    """Ảnh camera giám sát (có hình người dùng) – chỉ admin xem được, không để ở /media công khai."""
    e = db.session.get(SecurityEvent, eid)
    path = e and (e.before_path if request.args.get("before") else e.image_path)
    if not path:
        abort(404)
    return send_from_directory(current_app.config["DATA_DIR"], path)


# ------------------------------------------------------------------ sản phẩm + đơn bán ở quầy
@bp.get("/api/admin/merchants/<int:mid>/products")
@admin_required
def merchant_products(mid):
    m = db.session.get(Merchant, mid)
    if m is None:
        return jsonify({"error": "Không tìm thấy cửa hàng"}), 404
    return jsonify([order_service.product_to_dict(p) for p in order_service.products(m, active_only=False)])


@bp.post("/api/admin/merchants/<int:mid>/products")
@admin_required
def create_product(mid):
    if db.session.get(Merchant, mid) is None:
        return jsonify({"error": "Không tìm thấy cửa hàng"}), 404
    d = request.get_json(silent=True) or {}
    p = Product(merchant_id=mid, category="khac")
    try:
        order_service.apply_product(p, {"name": d.get("name"), "price": d.get("price"), **d})
    except order_service.OrderError as e:
        return jsonify({"error": str(e)}), 400
    db.session.add(p)
    db.session.commit()
    _log(f"Thêm sản phẩm {p.name}", amount=int(p.price))
    return jsonify(order_service.product_to_dict(p)), 201


@bp.patch("/api/admin/products/<int:pid>")
@admin_required
def update_product(pid):
    p = db.session.get(Product, pid)
    if p is None:
        return jsonify({"error": "Không tìm thấy sản phẩm"}), 404
    try:
        order_service.apply_product(p, request.get_json(silent=True) or {})
    except order_service.OrderError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400
    db.session.commit()
    _log(f"Sửa sản phẩm {p.name}", amount=int(p.price))
    return jsonify(order_service.product_to_dict(p))


@bp.get("/api/admin/orders")
@admin_required
def admin_orders():
    q = Order.query
    if request.args.get("merchant"):
        q = q.filter(Order.merchant_id == request.args.get("merchant", type=int))
    page = page_of(q.count())
    rows = q.order_by(Order.id.desc()).offset(page["offset"]).limit(page["limit"]).all()
    names = {m.id: m.name for m in Merchant.query.all()}
    return jsonify({**page["meta"], "items": [order_service.order_to_dict(o) | {"merchant": names.get(o.merchant_id)} for o in rows]})


# ------------------------------------------------------------------ cấu hình chung
SETTING_RULES = {
    "price_bottle": (0, 100_000, "Giá chai"), "price_can": (0, 100_000, "Giá lon"),
    "payout_timeout_sec": (15, 600, "Thời gian chọn cách nhận"), "otp_timeout_sec": (30, 600, "Thời gian chờ OTP"),
    "voucher_days": (1, 365, "Hạn voucher"), "public_capacity": (5, 1000, "Sức chứa thùng rác mini"),
    "idle_timeout_sec": (30, 1800, "Tự đăng xuất"), "security_reject_session": (1, 50, "Số lần rác lạ / phiên"),
    "security_reject_day": (1, 200, "Số lần rác lạ / 24 giờ"), "security_cooldown_sec": (0, 3600, "Thời gian chờ báo lại"),
}


@bp.get("/api/admin/settings")
@admin_required
def get_settings():
    return jsonify({k: settings.get_int(k) for k in SETTING_RULES})


@bp.post("/api/admin/settings")
@admin_required
def update_settings():
    data, rules = request.get_json(silent=True) or {}, SETTING_RULES
    try:
        changes = {k: _int(data, k, *rules[k]) for k in rules if k in data}
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    was = {k: settings.get_int(k) for k in changes}
    for k, v in changes.items():
        settings.set_setting(k, v)
    diff = [f"{rules[k][2]} {was[k]} thành {v}" for k, v in changes.items() if was[k] != v]
    if diff:
        _log("Đổi cài đặt: " + "; ".join(diff))
    _broadcast_all()
    return jsonify({"ok": True})


# ------------------------------------------------------------------ công cụ mô phỏng (panel Dev)
@bp.post("/api/dev/fill-storage")
def dev_fill_storage():
    """Chỉ dùng cho bản mô phỏng: ép kho đầy để thử kịch bản 'trạm đầy' {"station": id}."""
    if not current_app.config.get("SIM_DEV_TOOLS"):
        return jsonify({"error": "Đã tắt công cụ dev"}), 403
    sid = int((request.get_json(silent=True) or {}).get("station") or current_app.config["STATION_ID"])
    st = settings.get_station(sid)
    st.storage_count = st.storage_capacity
    st.is_full = True
    db.session.commit()
    if sid in _running():
        _running()[sid].broadcast()
    return jsonify({"ok": True})


_ = (Setting, RejectedItem)  # import để SQLAlchemy biết quan hệ
