"""Mọi thay đổi số dư / thẻ voucher đi qua đây: khóa dòng người dùng, kiểm tra đủ tiền, ghi sao kê (balance_log).

Các hàm KHÔNG commit – nơi gọi commit 1 lần cho cả thao tác (lỗi giữa chừng thì hủy hết).
"""
from datetime import datetime

from flask import current_app

from app.models import BalanceLog, Payout, User, db
from app.services.pricing import format_vnd

KINDS = {
    "opening": "Số dư ban đầu", "deposit": "Đổi chai, lon", "withdraw": "Rút về ngân hàng",
    "voucher": "In voucher tại trạm", "charity": "Góp từ thiện", "card_topup": "Nạp thẻ voucher",
    "purchase": "Mua hàng", "adjust": "Quản trị viên điều chỉnh",
}


class MoneyError(ValueError):
    """Lỗi nghiệp vụ, hiện thẳng cho người dùng."""


def lock_user(user_id: int, allow_inactive: bool = False) -> User:
    """Khóa dòng người dùng tới hết giao dịch: 2 thao tác cùng lúc phải xếp hàng, không trừ tiền 2 lần."""
    u = User.query.filter_by(id=user_id).populate_existing().with_for_update().first()
    if u is None:
        raise MoneyError("Không tìm thấy tài khoản")
    if not u.is_active and not allow_inactive:
        raise MoneyError("Tài khoản đang tạm ngưng")
    return u


def parse_amount(v) -> int:
    try:
        if isinstance(v, (bool, float)):         # 1.5 mà bỏ dấu chấm thì thành 15
            raise ValueError
        n = int(str(v).replace(".", "").replace(",", "").strip()) if not isinstance(v, int) else v
    except (TypeError, ValueError):
        raise MoneyError("Số tiền không hợp lệ")
    if n <= 0:
        raise MoneyError("Số tiền phải lớn hơn 0")
    if n > 1_000_000_000:
        raise MoneyError("Số tiền quá lớn")
    return n


def change(user: User, delta: int, kind: str, note: str | None = None, *, wallet: str = "balance",
           payout_id: int | None = None) -> int:
    """Cộng / trừ tiền (user phải được lock_user trước). Trả về số dư sau đó."""
    col = "balance" if wallet == "balance" else "card_balance"
    after = int(getattr(user, col) or 0) + int(delta)
    if after < 0:
        raise MoneyError("Số dư không đủ" if wallet == "balance" else "Thẻ voucher không đủ tiền")
    setattr(user, col, after)
    if delta:
        db.session.add(BalanceLog(user_id=user.id, wallet=wallet, kind=kind, amount=int(delta), balance_after=after,
                                  note=note, payout_id=payout_id, created_at=datetime.now()))
    return after


def clean_account(bank, account) -> tuple[str, str]:
    """Kiểm tra ngân hàng + STK -> (ngân hàng, 4 số cuối). STK đầy đủ không được lưu hay ghi nhật ký."""
    account = "".join(c for c in str(account or "") if c.isdigit())
    if bank not in current_app.config["BANKS"]:
        raise MoneyError("Vui lòng chọn ngân hàng")
    if not 6 <= len(account) <= 19:
        raise MoneyError("Số tài khoản gồm 6–19 chữ số")
    return bank, account[-4:]


def _web_payout(user: User, method: str, amount: int, ref, **kw) -> Payout:
    if amount > int(user.balance):
        raise MoneyError(f"Số dư chỉ còn {format_vnd(int(user.balance))}")
    ref = str(ref or "").strip()[:40] or None
    if ref and Payout.query.filter_by(ref=ref).first():
        raise MoneyError("Yêu cầu này đã được thực hiện rồi")
    po = Payout(user_id=user.id, method=method, amount=amount, source="web", ref=ref, created_at=datetime.now(), **kw)
    db.session.add(po)
    db.session.flush()
    return po


def withdraw(user: User, amount: int, bank, account, ref=None) -> Payout:
    """Rút về ngân hàng (mô phỏng: trừ số dư trong hệ thống, không chuyển tiền thật)."""
    bank, last4 = clean_account(bank, account)
    po = _web_payout(user, "transfer", amount, ref, bank=bank, account_last4=last4)
    change(user, -amount, "withdraw", f"{bank} ****{last4}", payout_id=po.id)
    user.total_received = int(user.total_received or 0) + amount
    return po


def donate(user: User, amount: int, ref=None) -> Payout:
    po = _web_payout(user, "charity", amount, ref)
    change(user, -amount, "charity", "Góp quỹ từ thiện trên web", payout_id=po.id)
    user.total_donated = int(user.total_donated or 0) + amount
    return po


def topup_card(user: User, amount: int, ref=None) -> Payout:
    """Nạp thẻ voucher từ số dư – một chiều, không đổi ngược lại được."""
    po = _web_payout(user, "card", amount, ref)
    change(user, -amount, "card_topup", "Chuyển sang thẻ voucher", payout_id=po.id)
    change(user, amount, "card_topup", "Nạp từ số dư", wallet="card", payout_id=po.id)
    user.total_voucher = int(user.total_voucher or 0) + amount
    return po
