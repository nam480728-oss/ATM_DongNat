"""Tài khoản web của người dùng: mật khẩu, đăng ký, đăng nhập. Chặn khi nhập sai nhiều lần (cả admin và cửa hàng)."""
from datetime import datetime, timedelta

from werkzeug.security import check_password_hash, generate_password_hash

from app.models import ActivityLog, User, db
from app.services import user_service
from app.services.user_service import UserError

MAX_WRONG = 5
BLOCK_MIN = 5
MIN_PASSWORD = 6


def check_new_password(password, password2) -> str:
    password = str(password or "")
    if len(password) < MIN_PASSWORD:
        raise UserError(f"Mật khẩu cần ít nhất {MIN_PASSWORD} ký tự")
    if len(password) > 128:
        raise UserError("Mật khẩu quá dài")
    if password != str(password2 or ""):
        raise UserError("Hai lần nhập mật khẩu chưa giống nhau")
    return password


def set_password(user: User, password: str) -> None:
    """Đặt mật khẩu (chưa commit)."""
    user.password_hash = generate_password_hash(password)


def check_signup(name, phone, password, password2) -> tuple[str, str, User | None]:
    """Kiểm tra form đăng ký -> (tên, SĐT, tài khoản cũ chưa có mật khẩu hoặc None)."""
    name, phone = user_service.clean_name(str(name or "")), user_service.normalize_phone(phone)
    if not name or len(name) > 100:
        raise UserError("Vui lòng nhập họ tên")
    if not user_service.valid_phone(phone):
        raise UserError("Số điện thoại không hợp lệ (10 số, bắt đầu bằng 03, 05, 07, 08, 09)")
    check_new_password(password, password2)
    old = user_service.find_by_phone(phone)
    if old and not old.is_active:
        raise UserError("Tài khoản này đang tạm ngưng, vui lòng liên hệ quản lý")
    if old and old.password_hash:
        raise UserError("Số điện thoại này đã có tài khoản. Vui lòng đăng nhập")
    return name, phone, old


def sign_up(name: str, phone: str, password: str, old: User | None) -> User:
    """Tạo tài khoản mới, hoặc đặt mật khẩu cho người đã dùng trạm trước đó (giữ nguyên số dư, lịch sử)."""
    user = old or user_service.create_user(phone, name)
    user.name = name
    set_password(user, password)
    db.session.commit()
    return user


def blocked_minutes(phone: str) -> int:
    """Số phút còn bị chặn do sai mật khẩu quá nhiều (0 = không chặn), tính từ nhật ký đăng nhập."""
    now = datetime.now()
    rows = (ActivityLog.query.filter(ActivityLog.phone == phone, ActivityLog.action == "login",
                                     ActivityLog.created_at > now - timedelta(hours=1))
            .order_by(ActivityLog.id).with_entities(ActivityLog.result, ActivityLog.created_at).all())
    wrong, until = 0, None
    for result, at in rows:
        wrong = 0 if result == "ok" else wrong + 1
        if wrong >= MAX_WRONG:
            wrong, until = 0, at + timedelta(minutes=BLOCK_MIN)
    if until is None or until <= now:
        return 0
    return max(1, -(-int((until - now).total_seconds()) // 60))


def blocked_login(place: str, ip: str, detail: str | None = None) -> str | None:
    """Đăng nhập admin / cửa hàng: cùng một máy nhập sai 5 lần trong 5 phút -> câu báo chặn, chưa tới mức đó -> None."""
    q = ActivityLog.query.filter(ActivityLog.action == "login", ActivityLog.place == place, ActivityLog.ip == ip,
                                 ActivityLog.result == "fail", ActivityLog.created_at > datetime.now() - timedelta(minutes=BLOCK_MIN))
    if detail:
        q = q.filter(ActivityLog.detail == detail)
    return f"Đã nhập sai {MAX_WRONG} lần. Vui lòng thử lại sau {BLOCK_MIN} phút" if q.count() >= MAX_WRONG else None


def password_ok(user: User | None, password) -> bool:
    if user is None or not user.password_hash:
        return False
    return check_password_hash(user.password_hash, str(password or ""))
