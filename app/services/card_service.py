"""Thẻ voucher trên web: 1 thẻ / người dùng, cộng dồn, mua bao nhiêu trừ bấy nhiêu.

Mã QR đổi mỗi 60 giây và chỉ quét được 1 lần (ảnh chụp màn hình không dùng lại được). Sau khi cửa hàng quét,
quầy có 5 phút để nhập số tiền hóa đơn và trừ thẻ.
"""
import secrets
from datetime import datetime, timedelta

from app.models import CardCode, Merchant, Order, User, db
from app.services.voucher_service import ALPHABET, VoucherError

PREFIX = "TV"                # phiếu giấy là DN-, thẻ voucher là TV-
QR_SEC = 60                  # màn hình khách đổi mã mỗi 60 giây
GRACE_SEC = 10               # mã cũ còn nhận thêm vài giây (khách vừa đưa máy thì mã đổi)
CLAIM_SEC = 300


def is_card_code(code) -> bool:
    return str(code or "").strip().upper().startswith(PREFIX)


def normalize(code) -> str:
    raw = "".join(c for c in str(code or "").upper() if c.isalnum())[len(PREFIX):]
    return f"{PREFIX}-{raw[:4]}-{raw[4:8]}"


def issue(user: User) -> str:
    """Mã mới cho thẻ; dọn các mã cũ không ai quét."""
    now = datetime.now()
    CardCode.query.filter(CardCode.user_id == user.id, CardCode.used_at.is_(None),
                          CardCode.created_at < now - timedelta(seconds=QR_SEC + GRACE_SEC)).delete()
    raw = "".join(secrets.choice(ALPHABET) for _ in range(8))
    code = f"{PREFIX}-{raw[:4]}-{raw[4:]}"
    db.session.add(CardCode(code=code, user_id=user.id, created_at=now))
    db.session.commit()
    return code


def scan(code) -> User:
    """Cửa hàng quét mã: mỗi mã 1 lần (commit luôn để mã hết dùng được ngay)."""
    row = CardCode.query.filter_by(code=normalize(code)).populate_existing().with_for_update().first()
    if row is None:
        raise VoucherError("Không tìm thấy thẻ voucher. Nhờ khách mở lại mã trên điện thoại")
    if row.used_at:
        raise VoucherError("Mã này đã được quét rồi. Nhờ khách mở mã mới")
    if datetime.now() - row.created_at > timedelta(seconds=QR_SEC + GRACE_SEC):
        raise VoucherError("Mã đã hết hạn 60 giây. Nhờ khách đưa mã mới trên điện thoại")
    user = db.session.get(User, row.user_id)
    if not user.is_active:
        raise VoucherError("Thẻ voucher đang tạm ngưng")
    row.used_at = datetime.now()
    db.session.commit()
    return user


def last_purchases(user: User, limit: int = 20) -> list[dict]:
    rows = (db.session.query(Order, Merchant.name).join(Merchant, Merchant.id == Order.merchant_id)
            .filter(Order.card_user_id == user.id).order_by(Order.id.desc()).limit(limit).all())
    return [{"id": o.id, "merchant": name, "total": int(o.total), "card_amount": int(o.card_amount),
             "cash_amount": int(o.cash_amount), "created_at": o.created_at.isoformat(" ", "seconds")} for o, name in rows]
