"""Nhật ký hoạt động: ai, ở đâu, làm gì, kết quả. Chỉ thêm dòng, không có hàm sửa / xóa từng dòng.

KHÔNG ghi mật khẩu, mã OTP, số tài khoản đầy đủ (chỉ 4 số cuối).
"""
from datetime import datetime

from flask import has_request_context, request

from app.models import ActivityLog, Merchant, User, db

ACTIONS = {
    # trạm
    "phone_enter": "Nhập số điện thoại", "atm_login": "Vào tài khoản", "guest_start": "Dùng kiểu vãng lai",
    "door": "Cửa khoang nạp", "scan": "Quét khay", "scan_reject": "Trả lại vì có vật lạ", "otp_send": "Gửi mã OTP",
    "otp_ok": "Nhập đúng OTP", "otp_wrong": "Nhập sai OTP", "phone_change": "Sửa số điện thoại",
    "deposit": "Cộng vào tài khoản", "transfer": "Chuyển vào STK", "voucher": "In voucher",
    "voucher_reprint": "In lại voucher", "charity": "Góp từ thiện", "session_end": "Kết thúc phiên",
    "slot_item": "Bỏ vào lỗ từ thiện",
    # web người dùng
    "register": "Đăng ký tài khoản", "login": "Đăng nhập", "login_blocked": "Đăng nhập khi đang bị chặn",
    "logout": "Đăng xuất", "password_reset": "Quên mật khẩu",
    "password_change": "Đổi mật khẩu", "profile": "Đổi thông tin", "withdraw": "Rút tiền",
    "card_topup": "Nạp thẻ voucher", "card_pay": "Mua hàng bằng thẻ voucher",
    # demo thực tế
    "camera_live": "Chế độ Realtime", "camera_scan": "Chụp nhận diện",
    # cửa hàng
    "shop_scan": "Quét voucher", "shop_pay": "Thanh toán",
    # admin
    "admin": "Thao tác quản trị",
}


def device_name(ua: str) -> str:
    """'Mozilla/5.0 (Linux; Android 14...) Chrome/…' -> 'Android · Chrome'."""
    ua = ua or ""

    def pick(pairs, default=""):
        return next((name for key, name in pairs if key in ua), default)

    system = pick((("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android"), ("Windows", "Windows"),
                   ("Mac OS", "macOS"), ("Linux", "Linux")), "Thiết bị khác")
    browser = pick((("Edg/", "Edge"), ("OPR/", "Opera"), ("CocCoc", "Cốc Cốc"), ("coc_coc", "Cốc Cốc"),
                    ("Firefox/", "Firefox"), ("Chrome/", "Chrome"), ("CriOS", "Chrome"), ("Safari/", "Safari")))
    return f"{system} · {browser}" if browser else system


def log(action: str, place: str, *, actor: str | None = None, user: User | None = None,
        merchant: Merchant | None = None, phone: str | None = None, verified: bool | None = None,
        station_id: int | None = None, detail: str | None = None, amount: int | None = None, result: str = "ok",
        session_key: str | None = None, tx_id: int | None = None, commit: bool = True) -> ActivityLog:
    """Ghi 1 dòng. commit=False khi gọi trong cùng giao dịch tiền (dòng nhật ký và tiền cùng ghi / cùng hủy)."""
    web = has_request_context() and place != "atm"      # ở trạm: IP là của chính máy trạm, không có ý nghĩa
    who = user or merchant
    row = ActivityLog(
        created_at=datetime.now(), action=action, place=place, result=result, station_id=station_id,
        actor=actor or ("merchant" if merchant else "user" if user else "guest"),
        user_id=user.id if user else None, merchant_id=merchant.id if merchant else None,
        name=who.name if who else None, phone=user.phone if user else phone, phone_verified=verified,
        ip=((request.remote_addr or "")[:45] or None) if web else None,
        device=device_name(request.headers.get("User-Agent", "")) if web else None,
        detail=detail[:500] if detail else None, amount=amount, session_key=session_key, transaction_id=tx_id)
    db.session.add(row)
    if commit:
        db.session.commit()
    return row


def anonymize_user(user: User) -> None:
    """Xóa tài khoản: dòng nhật ký còn nguyên, tên và SĐT được che (chưa commit)."""
    hidden = "*" * (len(user.phone) - 3) + user.phone[-3:]
    ActivityLog.query.filter((ActivityLog.user_id == user.id) | (ActivityLog.phone == user.phone)).update(
        {"name": "Đã xóa", "phone": hidden, "user_id": None}, synchronize_session=False)
    for row in ActivityLog.query.filter(ActivityLog.detail.contains(user.phone)):       # vd "Đổi số điện thoại: A sang B"
        row.detail = row.detail.replace(user.phone, hidden).replace(user.name, "Đã xóa")
