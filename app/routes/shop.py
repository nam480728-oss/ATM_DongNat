"""Trang cửa hàng / nhà xe: đăng nhập bằng mã + PIN, quét QR (điện thoại mở link /v/<mã>) hoặc gõ mã voucher,
xác nhận dùng -> voucher hết hiệu lực.

Mô phỏng 3D: cửa hàng demo đối diện trạm (merchants.is_demo = 1) – quầy thu ngân mở /shop?demo=1 vào thẳng tài khoản
demo không cần PIN (admin tắt được ở trang Voucher – cửa hàng). Ví voucher của người chơi hỏi trạng thái qua /api/wallet/status.

Thẻ voucher trên web (mã TV-…, đổi mỗi 60 giây): quét 1 lần -> quầy giữ lượt quét trong phiên 5 phút để nhập
số tiền hóa đơn -> trừ đúng số tiền đó.
"""
import time
from functools import wraps

from flask import Blueprint, jsonify, redirect, render_template, request, session, url_for

from app.models import Merchant, Order, User, Voucher, db
from app.services import account_service, card_service, log_service, order_service, user_service, voucher_service

bp = Blueprint("shop", __name__)


def _merchant() -> Merchant | None:
    mid = session.get("merchant_id")
    m = db.session.get(Merchant, mid) if mid else None
    return m if m and m.is_active else None


def _log(action, **kw):
    log_service.log(action, "shop", merchant=kw.pop("merchant", None) or _merchant(), **kw)


def merchant_required(fn):
    @wraps(fn)
    def wrapper(*a, **kw):
        if _merchant() is None:
            return jsonify({"error": "Chưa đăng nhập cửa hàng"}), 401
        return fn(*a, **kw)
    return wrapper


@bp.get("/v/<code>")
def voucher_link(code):
    """Link trong mã QR: người bán quét bằng camera điện thoại -> mở trang cửa hàng với sẵn mã."""
    return redirect(url_for("shop.page", code=code))


@bp.get("/shop")
def page():
    return render_template("shop.html")


@bp.get("/api/shop/me")
def me():
    m = _merchant()
    return jsonify({"merchant": voucher_service.merchant_to_dict(m) if m else None})


@bp.post("/api/shop/login")
def login():
    d = request.get_json(silent=True) or {}
    code = str(d.get("code", "")).strip().upper()
    detail = f"Mã cửa hàng {code[:20]}"
    if blocked := account_service.blocked_login("shop", request.remote_addr, detail):
        log_service.log("login_blocked", "shop", actor="merchant", result="fail", detail=detail)
        return jsonify({"error": blocked}), 429
    m = voucher_service.check_merchant(code, str(d.get("pin", "")))
    if m is None:
        log_service.log("login", "shop", actor="merchant", result="fail", detail=detail)
        return jsonify({"error": "Sai mã cửa hàng hoặc PIN"}), 401
    session["merchant_id"] = m.id
    _log("login", merchant=m)
    return jsonify({"merchant": voucher_service.merchant_to_dict(m)})


@bp.post("/api/shop/demo-login")
def demo_login():
    m = Merchant.query.filter_by(is_demo=True, is_active=True).order_by(Merchant.id).first()
    if m is None:
        return jsonify({"error": "Chưa có cửa hàng demo (admin bật ở trang Voucher – cửa hàng)"}), 404
    session["merchant_id"] = m.id
    _log("login", merchant=m, detail="Quầy demo trong bản 3D")
    return jsonify({"merchant": voucher_service.merchant_to_dict(m)})


@bp.post("/api/wallet/status")
def wallet_status():
    """Ví voucher (mô phỏng): trạng thái các mã người chơi đang giữ. Người giữ mã mới biết mã -> chỉ trả
    mệnh giá / hạn / trạng thái, không kèm thông tin người nhận."""
    codes = (request.get_json(silent=True) or {}).get("codes") or []
    out = []
    for c in list(codes)[:50]:
        v = voucher_service.find_voucher(str(c))
        if v is None:
            out.append({"code": str(c)[:20], "status": "missing"})
            continue
        d = voucher_service.voucher_to_dict(v)
        out.append({k: d.get(k) for k in ("code", "amount", "status", "expires_at", "used_at", "merchant")})
    return jsonify(out)


@bp.get("/api/store/<code>/products")
def store_products(code):
    """Danh mục công khai (kệ hàng trong mô phỏng 3D hiện giá, khách chọn vào giỏ)."""
    m = Merchant.query.filter_by(code=str(code).upper(), is_active=True).first()
    if m is None:
        return jsonify({"error": "Không tìm thấy cửa hàng"}), 404
    return jsonify({"merchant": {"code": m.code, "name": m.name},
                    "categories": order_service.CATEGORIES,
                    "products": [order_service.product_to_dict(p) for p in order_service.products(m)]})


@bp.get("/api/shop/products")
@merchant_required
def shop_products():
    return jsonify([order_service.product_to_dict(p) for p in order_service.products(_merchant())])


@bp.post("/api/shop/checkout")
@merchant_required
def checkout():
    """Thanh toán hóa đơn {items: [{product_id, qty}], voucher?: mã} – voucher trừ trước, thiếu thì tiền mặt.
    Mã thẻ voucher (TV-…) đã quét: trừ đúng số tiền; cửa hàng không có danh mục gửi {amount} thay cho items."""
    d = request.get_json(silent=True) or {}
    code = str(d.get("voucher") or "").strip() or None
    card = None
    try:
        if code and card_service.is_card_code(code):
            card = _claimed(code)
            o = order_service.pay_by_card(_merchant(), card.id, card_service.normalize(code), d.get("items"), d.get("amount"))
            log_service.log("card_pay", "shop", user=card, amount=int(o.card_amount), detail=f"Mua hàng tại {_merchant().name}", commit=False)
            _log("shop_pay", amount=int(o.total), commit=False,
                 detail=f"Thẻ voucher trừ {int(o.card_amount)}đ, tiền mặt {int(o.cash_amount)}đ")
            db.session.commit()
            session.pop("card_claim", None)
        else:
            o = order_service.checkout(_merchant(), d.get("items"), code)
            _log("shop_pay", amount=int(o.total),
                 detail=f"Phiếu {o.voucher.code} trừ {int(o.voucher_amount)}đ" if o.voucher else "Tiền mặt")
    except (order_service.OrderError, voucher_service.VoucherError) as e:
        db.session.rollback()
        _log("shop_pay", result="fail", detail=str(e))
        return jsonify({"error": str(e)}), 400
    return jsonify(order_service.order_to_dict(o) | ({"card_left": int(card.card_balance)} if card else {}))


def _claimed(code: str) -> User:
    """Thẻ voucher quầy này vừa quét (còn trong 5 phút)."""
    c = session.get("card_claim") or {}
    if c.get("code") != card_service.normalize(code) or c.get("merchant") != session.get("merchant_id"):
        raise voucher_service.VoucherError("Vui lòng quét lại thẻ voucher của khách")
    if time.time() - c["at"] > card_service.CLAIM_SEC:
        raise voucher_service.VoucherError("Lượt quét đã quá 5 phút. Nhờ khách mở mã mới")
    user = db.session.get(User, c["uid"])
    if user is None:
        raise voucher_service.VoucherError("Không tìm thấy thẻ voucher")
    return user


def _scan_card(code: str) -> dict:
    """Quét mã thẻ -> giữ lượt quét cho quầy này. Tải lại trang trong 5 phút vẫn dùng tiếp được lượt đã quét."""
    try:
        user = _claimed(code)
    except voucher_service.VoucherError:
        user = card_service.scan(code)
        session["card_claim"] = {"code": card_service.normalize(code), "uid": user.id, "at": int(time.time()),
                                 "merchant": session.get("merchant_id")}
    return {"kind": "card", "code": card_service.normalize(code), "amount": int(user.card_balance or 0),
            "status": "active", "owner": user_service.mask_name(user.name)}


@bp.get("/api/shop/orders")
@merchant_required
def orders():
    rows = Order.query.filter_by(merchant_id=_merchant().id).order_by(Order.id.desc()).limit(30).all()
    return jsonify([order_service.order_to_dict(o) for o in rows])


@bp.post("/api/shop/logout")
def logout():
    if _merchant():
        _log("logout")
    session.pop("merchant_id", None)
    session.pop("card_claim", None)
    return jsonify({"ok": True})


@bp.get("/api/shop/voucher/<code>")
@merchant_required
def check(code):
    if card_service.is_card_code(code):
        try:
            d = _scan_card(code)
        except voucher_service.VoucherError as e:
            _log("shop_scan", result="fail", detail=f"Thẻ voucher: {e}")
            return jsonify({"error": str(e)}), 400
        _log("shop_scan", detail=f"Thẻ voucher của {d['owner']}")
        return jsonify(d)
    v = voucher_service.find_voucher(code)
    if v is None:
        _log("shop_scan", result="fail", detail=f"Không tìm thấy mã {str(code)[:20]}")
        return jsonify({"error": "Không tìm thấy voucher"}), 404
    _log("shop_scan", detail=f"{v.code} · {int(v.amount)}đ")
    return jsonify(voucher_service.voucher_to_dict(v))


@bp.post("/api/shop/redeem")
@merchant_required
def redeem():
    code = str((request.get_json(silent=True) or {}).get("code", ""))
    try:
        v = voucher_service.redeem(code, _merchant())
        _log("shop_pay", amount=int(v.amount), detail=f"Dùng cả phiếu {v.code}")
    except voucher_service.VoucherError as e:
        db.session.rollback()
        _log("shop_pay", result="fail", detail=str(e))
        return jsonify({"error": str(e)}), 400
    return jsonify(voucher_service.voucher_to_dict(v))


@bp.get("/api/shop/history")
@merchant_required
def history():
    rows = Voucher.query.filter_by(merchant_id=_merchant().id).order_by(Voucher.used_at.desc()).limit(50).all()
    cards = Order.query.filter(Order.merchant_id == _merchant().id, Order.card_amount > 0).order_by(Order.id.desc()).limit(50)
    out = [voucher_service.voucher_to_dict(v) for v in rows]
    out += [{"code": "Thẻ voucher", "amount": int(o.card_amount), "used_at": o.created_at.isoformat(" ", "minutes")} for o in cards]
    return jsonify(sorted(out, key=lambda x: x["used_at"] or "", reverse=True)[:50])
