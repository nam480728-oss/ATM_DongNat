"""Mã OTP. Bản demo: mã cố định (config DEMO_OTP), KHÔNG gửi tin nhắn nào.

Nối dịch vụ SMS thật: viết send_sms() và đặt DEMO_OTP = "" (mã sẽ ngẫu nhiên).
"""
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta

from flask import current_app

from app.models import OtpCode, db

TTL_MIN = 5
MAX_ATTEMPTS = 5
LOCK_MIN = 5


class OtpError(ValueError):
    """Thông báo tiếng Việt hiện thẳng cho người dùng. locked=True khi đã sai quá số lần."""

    def __init__(self, msg: str, locked: bool = False):
        super().__init__(msg)
        self.locked = locked


def send_sms(phone: str, code: str) -> None:
    """Chỗ nối dịch vụ SMS. Bản demo không gửi gì."""
    if not current_app.config["DEMO_OTP"]:
        raise OtpError("Chưa nối dịch vụ gửi tin nhắn")


def _hash(phone: str, code: str) -> str:
    key = str(current_app.config["SECRET_KEY"]).encode()
    return hmac.new(key, f"{phone}:{code}".encode(), hashlib.sha256).hexdigest()


def _check_lock(phone: str) -> None:
    now = datetime.now()
    row = OtpCode.query.filter(OtpCode.phone == phone, OtpCode.locked_until > now).first()
    if row:
        left = max(1, -(-int((row.locked_until - now).total_seconds()) // 60))
        raise OtpError(f"Đã nhập sai quá {MAX_ATTEMPTS} lần. Vui lòng thử lại sau {left} phút", locked=True)


def _open_rows(phone: str):
    return OtpCode.query.filter(OtpCode.phone == phone, OtpCode.used_at.is_(None), OtpCode.expires_at > datetime.now())


def send(phone: str, purpose: str) -> None:
    """Tạo mã mới cho SĐT (gửi lại không xóa số lần đã nhập sai)."""
    _check_lock(phone)
    code = current_app.config["DEMO_OTP"] or f"{secrets.randbelow(10 ** 6):06d}"
    send_sms(phone, code)
    now = datetime.now()
    db.session.add(OtpCode(phone=phone, purpose=purpose, code_hash=_hash(phone, code), created_at=now,
                           expires_at=now + timedelta(minutes=TTL_MIN)))
    db.session.commit()


def verify(phone: str, purpose: str, code: str) -> None:
    """Đúng: đánh dấu đã dùng, CHƯA commit (đi cùng thao tác tiền). Sai: ghi số lần sai rồi ném OtpError."""
    _check_lock(phone)
    row = (_open_rows(phone).filter(OtpCode.purpose == purpose).order_by(OtpCode.id.desc())
           .populate_existing().with_for_update().first())
    if row is None:
        raise OtpError("Mã OTP đã hết hạn, vui lòng bấm gửi lại mã")
    code = "".join(c for c in str(code or "") if c.isdigit())
    if hmac.compare_digest(row.code_hash, _hash(phone, code)):
        _open_rows(phone).update({"used_at": datetime.now()}, synchronize_session=False)
        return
    row_id = row.id
    db.session.rollback()                      # bỏ mọi thay đổi dở dang của thao tác tiền, chỉ ghi số lần sai
    row = db.session.get(OtpCode, row_id)
    row.attempts += 1
    db.session.flush()
    wrong = sum(r.attempts for r in _open_rows(phone))
    if wrong >= MAX_ATTEMPTS:
        row.locked_until = datetime.now() + timedelta(minutes=LOCK_MIN)
        _open_rows(phone).update({"used_at": datetime.now()}, synchronize_session=False)
        db.session.commit()
        raise OtpError(f"Đã nhập sai {MAX_ATTEMPTS} lần. Vui lòng thử lại sau {LOCK_MIN} phút", locked=True)
    db.session.commit()
    raise OtpError(f"Mã OTP chưa đúng, còn {MAX_ATTEMPTS - wrong} lần thử")
