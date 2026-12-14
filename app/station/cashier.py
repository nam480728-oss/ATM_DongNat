"""Phiên người dùng và tiền ở trạm (phần "thu ngân" của StationController).

Ai đang dùng trạm:
  * tài khoản   – self.user_id (nhập SĐT đã có tài khoản là vào luôn; số dư ẨN tới khi nhập đúng OTP)
  * vãng lai    – self.guest_phone (giữ SĐT, "chưa xác minh" tới khi nhập đúng OTP)
  * lỗ từ thiện – state SLOT, không cần SĐT trừ khi lấy voucher

Nhận tiền của mẻ vừa bỏ:
  save      cộng vào tài khoản      tài khoản: không cần OTP      vãng lai: phải đăng ký (tên + OTP)
  voucher   in voucher              OTP (tài khoản có thể in thêm từ số dư)
  transfer  chuyển vào STK          chỉ vãng lai, OTP
  charity   góp từ thiện            không cần OTP
Một lần nhập đúng OTP chỉ dùng cho một lần nhận tiền. Sai 5 lần -> mẻ này không lấy voucher / chuyển STK được nữa.

Không thao tác (payout_timeout_sec, màn hình OTP: otp_timeout_sec): tài khoản -> tự cộng số dư; vãng lai và lỗ
từ thiện -> tự góp từ thiện. Đồng hồ chỉ chạy khi máy đang chờ người chọn (không chạy lúc cửa mở / quét / băng chuyền).
"""
import logging
import secrets
import time
from datetime import datetime

from app.models import PAYOUTS, Payout, Transaction, User, db
from app.services import log_service, money_service, otp_service, user_service, voucher_service
from app.services import settings_service as settings
from app.services.pricing import format_vnd

from .states import IDLE, PROCESSING_STATES, READY, RESULT, SESSION_STATES, SLOT, count_text

log = logging.getLogger(__name__)

OTP_PURPOSE = "atm"
SUSPENDED = "Tài khoản này đang tạm ngưng, vui lòng liên hệ quản lý"
BAD_PHONE = "Số điện thoại không hợp lệ (10 số, bắt đầu bằng 03, 05, 07, 08, 09)"
SLOT_DONE_SEC = {"voucher": 20, "charity": 8}     # giữ thẻ kết quả của lỗ từ thiện bao lâu rồi về màn hình chờ


class CashierMixin:
    # ------------------------------------------------------------------ dữ liệu phiên
    def _clear_session(self):
        self.user_id: int | None = None
        self.guest_phone: str | None = None
        self.phone_verified = False            # SĐT vãng lai đã qua OTP
        self.otp_phone: str | None = None      # số đang chờ nhập OTP
        self.otp_ok = False                    # vừa nhập đúng OTP, được lấy tiền 1 lần
        self.otp_stage = False                 # màn hình đang ở bước nhập OTP
        self.otp_locked = False
        self.pending_ids: list[int] = []       # giao dịch đã nhận, chưa chọn cách lấy tiền
        self.payout_deadline: float | None = None
        self.countdown: int | None = None
        self.last_result: dict | None = None
        self.last_payout: dict | None = None
        self.last_scan: dict | None = None
        self.session_key: str | None = None
        self.slot_done_at: float | None = None
        self._door_opened = False
        self._session_rejects = 0

    @property
    def in_session(self) -> bool:
        """Có người đang dùng khay (tài khoản hoặc vãng lai)."""
        return self.state not in (IDLE, SLOT) and bool(self.user_id or self.guest_phone)

    def _log(self, action: str, *, user: User | None = None, phone: str | None = None, anon: bool = False, **kw):
        """Ghi nhật ký (gọi trong app context). Mặc định là người đang dùng trạm; anon = người khác, không rõ là ai."""
        if not anon:
            user = user or (db.session.get(User, self.user_id) if self.user_id else None)
            phone = phone or self.guest_phone
        verified = None if user or not phone else self.phone_verified
        log_service.log(action, "atm", user=user, phone=phone, verified=verified, station_id=self.station_id,
                        session_key=None if anon else self.session_key, **kw)

    def log_event(self, action: str, **kw):
        """Như _log nhưng tự mở app context; nhật ký lỗi không được làm hỏng quy trình."""
        try:
            with self.app.app_context():
                self._log(action, **kw)
        except Exception:
            log.exception("activity log")

    def _person(self) -> dict | None:
        """Người đang dùng khay, cho màn hình trạm (tên + SĐT đã che; số dư chỉ hiện sau khi nhập đúng OTP)."""
        if not self.in_session:
            return None
        user = db.session.get(User, self.user_id) if self.user_id else None
        if user:
            return user_service.user_to_dict(user, balance=self.otp_ok) | {"guest": False}
        return {"id": None, "guest": True, "display_name": "Khách vãng lai", "initial": "K",
                "phone": user_service.mask_phone(self.guest_phone or ""), "verified": self.phone_verified, "balance": None}

    def _pending_summary(self) -> dict | None:
        """Tiền chờ chọn (gọi trong app context). None = không có phiên nào."""
        if not self.in_session and self.state != SLOT:
            return None
        txs = Transaction.query.filter(Transaction.id.in_(self.pending_ids)).all() if self.pending_ids else []
        return {"amount": sum(t.amount for t in txs), "bottles": sum(t.bottles for t in txs),
                "cans": sum(t.cans for t in txs), "count": len(txs)}

    # ------------------------------------------------------------------ đồng hồ treo máy
    def _waiting_choice(self) -> bool:
        if not self.pending_ids:
            return False
        if self.state == SLOT:
            return not self._belt_busy
        return self.state in (RESULT, READY) and bool(self.hal.sensors["door_closed"])

    def _sync_clock(self, restart: bool = False) -> bool:
        """Bật / dừng đồng hồ theo tình trạng máy. Trả về True nếu đồng hồ vừa bật hoặc vừa dừng."""
        before = self.payout_deadline is not None
        if not self._waiting_choice():
            self.payout_deadline = None
        elif restart or not before:
            with self.app.app_context():
                sec = settings.get_int("otp_timeout_sec" if self.otp_stage else "payout_timeout_sec")
            self.payout_deadline = time.monotonic() + sec
        return before != (self.payout_deadline is not None)

    def touch(self):
        """Có thao tác của người dùng: đếm lại từ đầu."""
        with self._lock:
            now = time.monotonic()
            stale = self.payout_deadline is not None and now - self.last_activity >= 1
            self.last_activity = now
            changed = self._sync_clock(restart=True) or stale
            if self.countdown is not None:
                self.countdown = None
                changed = True
        if changed:
            self.broadcast()

    def tick(self):
        """Gọi mỗi giây: hết giờ chọn -> tự cộng số dư / tự góp từ thiện; không có tiền thì tự đăng xuất."""
        with self._lock:
            if self.state == SLOT and not self.pending_ids:
                if not self._belt_busy and time.monotonic() >= (self.slot_done_at or 0):
                    self._clear_session()          # đã xem xong thẻ kết quả
                    self.state = IDLE
                    self.broadcast()
                return
            if self.state not in SESSION_STATES and self.state != SLOT:
                return
            changed = self._sync_clock()
            if self.payout_deadline is not None and time.monotonic() >= self.payout_deadline:
                return self._expire()
            if changed:
                self.broadcast()
            if self.state == SLOT or self.payout_deadline is not None:
                return
            remaining = self.idle_timeout - (time.monotonic() - self.last_activity)
            if remaining <= 0:
                self.logout("timeout")
            elif remaining <= self.app.config["LOGOUT_WARNING_SEC"]:
                sec = int(remaining + 0.999)
                if sec != self.countdown:
                    self.countdown = sec
                    self._emit("session:countdown", {"seconds": sec})

    def _expire(self):
        """Hết giờ không ai chọn: vãng lai / lỗ từ thiện -> từ thiện, tài khoản -> cộng số dư; về màn hình chờ."""
        if self.state != SLOT:
            return self.logout("timeout")
        info = self._settle("charity", auto=True)
        self._clear_session()
        self.state = IDLE
        self._after_settle(info, auto=True)
        self.broadcast()

    # ------------------------------------------------------------------ vào máy bằng số điện thoại
    def _find_phone(self, phone: str) -> tuple[str, User | None]:
        """SĐT hợp lệ + tài khoản của số đó (nếu có). Sai định dạng / tài khoản tạm ngưng -> ValueError."""
        phone = user_service.normalize_phone(phone)
        if not user_service.valid_phone(phone):
            raise ValueError(BAD_PHONE)
        user = user_service.find_by_phone(phone)
        if user and not user.is_active:
            raise ValueError(SUSPENDED)
        return phone, user

    def lookup_phone(self, phone: str) -> dict:
        """Nhập SĐT: đã có tài khoản chưa (chỉ trả tên đã che, KHÔNG trả số dư)."""
        with self.app.app_context():
            if self.state == IDLE:
                self.session_key = secrets.token_hex(5)
            try:
                phone, user = self._find_phone(phone)
            except ValueError as e:
                if str(e) == SUSPENDED:
                    self._log("phone_enter", user=user_service.find_by_phone(phone), result="fail", detail="Tài khoản đang tạm ngưng")
                return {"ok": False, "error": str(e)}
            self._log("phone_enter", user=user, phone=phone, detail=None if user else "Số chưa có tài khoản")
            if user is None:
                return {"ok": True, "found": False}
            return {"ok": True, "found": True, "name": user_service.mask_name(user.name)}

    def login_phone(self, phone: str) -> dict:
        with self.app.app_context():
            user = user_service.find_by_phone(phone)
            uid = user.id if user and user.is_active else None
        if uid is None:
            return {"ok": False, "error": "Không tìm thấy tài khoản"}
        return {"ok": self.select_user(uid)}

    def login_guest(self, phone: str) -> dict:
        """Dùng kiểu vãng lai. Số đã có tài khoản thì phải vào tài khoản đó."""
        with self.app.app_context():
            try:
                phone, user = self._find_phone(phone)
            except ValueError as e:
                return {"ok": False, "error": str(e)}
        if user:
            return {"ok": False, "error": "Số này đã có tài khoản"}
        return {"ok": self._begin(guest_phone=phone)}

    def select_user(self, user_id: int) -> bool:
        return self._begin(user_id=user_id)

    def _begin(self, user_id: int | None = None, guest_phone: str | None = None) -> bool:
        with self._lock:
            if self.state in PROCESSING_STATES:
                self._message("Máy đang xử lý, vui lòng chờ trong giây lát", "warning", "busy")
                return False
            if self.state != IDLE and not (self.state == SLOT and not self.pending_ids and not self._belt_busy):
                self._message("Trạm đang có người sử dụng", "warning", "busy")
                return False
            if self.maintenance:
                self._message("Trạm đang được bảo trì / thu gom, vui lòng chờ", "warning", "maintenance")
                return False
            if self._station_full():
                self._message("Trạm đã đầy, vui lòng quay lại sau", "error", "full")
                return False
            name = "bạn"
            with self.app.app_context():
                if user_id:
                    user = db.session.get(User, user_id)
                    if not user or not user.is_active:
                        self._message("Không tìm thấy người dùng", "error", "no_user")
                        return False
                    user.last_used_at = datetime.now()
                    user.last_station_id = self.station_id
                    db.session.commit()
                    name = user_service.mask_name(user.name)
                self.idle_timeout = settings.get_int("idle_timeout_sec")
            key = self.session_key if self.state == IDLE else None
            self._clear_session()
            self.session_key = key or secrets.token_hex(5)
            self.user_id, self.guest_phone = user_id, guest_phone
            self.state = READY
            self.touch()
            waiting = self._sorter_running
            if not waiting:
                self._set_lock(False)
            self.log_event("atm_login" if user_id else "guest_start")
        self.broadcast()
        self._message(f"Xin chào {name}. Chờ chút, máy đang xử lý rác của lượt trước" if waiting else
                      f"Xin chào {name}. Mời mở cửa, rút khay, bỏ chai nhựa / lon rồi đẩy khay vào và đóng cửa",
                      "info", "welcome")
        return True

    def logout(self, reason: str = "user") -> None:
        """Kết thúc phiên. Còn tiền chưa chọn: tài khoản -> cộng số dư, vãng lai -> góp từ thiện."""
        info = None
        with self._lock:
            if self.state in PROCESSING_STATES or self.state == IDLE:
                return
            if self.state == SLOT:
                if self.pending_ids or self._belt_busy:
                    return                       # lỗ từ thiện còn tiền: phải chọn hoặc chờ hết giờ
            else:
                if self.pending_ids:
                    info = self._settle("save" if self.user_id else "charity", auto=reason == "timeout")
                self.log_event("session_end", result="auto" if reason == "timeout" else "ok")
            self._clear_session()
            self.state = IDLE
            self._set_alarm(False)
            # Cửa đang mở thì chưa khóa được – sẽ khóa khi cửa đóng (xem on_sensor)
            if self.hal.sensors["door_closed"] and not self.door_locked:
                self._set_lock(True)
        self.broadcast()
        if info:
            self._after_settle(info, auto=reason == "timeout")
        elif reason == "timeout":
            self._message("Đã tự đăng xuất do không có thao tác", "info", "timeout")
        if not self.hal.sensors["door_closed"]:
            self._message("Vui lòng đóng cửa khoang nạp", "warning", "close_door")

    def continue_session(self) -> bool:
        with self._lock:
            if self.state == RESULT:
                if self.pending_ids:
                    self._message("Vui lòng chọn cách nhận tiền trước", "warning", "choose_payout")
                    return False
                self.state = READY
                self.last_result = None
            self.last_payout = None
        self.touch()
        self.broadcast()
        return True

    # ------------------------------------------------------------------ OTP
    def otp_send(self, phone: str | None = None) -> dict:
        """Gửi OTP: đăng ký (trạm rảnh), tài khoản (số của chính họ), vãng lai / lỗ từ thiện (sửa số được)."""
        with self._lock, self.app.app_context():
            if self.otp_locked:
                return {"ok": False, "locked": True, "error": "Đã nhập sai quá nhiều lần, mẻ này chỉ còn chọn Từ thiện"
                        if not self.user_id else "Đã nhập sai quá nhiều lần"}
            try:
                if self.state == SLOT and not self.pending_ids:
                    raise ValueError("Không còn tiền chờ nhận")
                if self.user_id:
                    phone = db.session.get(User, self.user_id).phone
                else:
                    phone, user = self._find_phone(phone or self.guest_phone or "")
                    if self.state == IDLE and user:
                        raise ValueError("Số điện thoại này đã được đăng ký")
                otp_service.send(phone, OTP_PURPOSE)
            except ValueError as e:
                return self._otp_failed(e)
            if self.guest_phone and phone != self.guest_phone:
                self.phone_verified = False
                self._log("phone_change", phone=phone, detail=f"{self.guest_phone} sang {phone}")
            if self.in_session and not self.user_id:
                self.guest_phone = phone
                self._tag_pending()
            self.otp_phone, self.otp_stage, self.otp_ok = phone, self.state != IDLE, False
            self._log("otp_send", phone=phone)
            self.touch()
        self.broadcast()
        return {"ok": True, "phone": phone}          # chỉ trả cho màn hình vừa bấm, không phát cho mọi nơi

    def _otp_failed(self, e: ValueError, phone: str | None = None) -> dict:
        locked = bool(getattr(e, "locked", False))
        if isinstance(e, otp_service.OtpError) and phone:
            self._log("otp_wrong", phone=phone, result="fail", detail="Sai quá 5 lần, tạm khóa 5 phút" if locked else None)
        if locked and self.state != IDLE:
            self.otp_locked, self.otp_stage = True, False
            self.touch()
            self.broadcast()
        return {"ok": False, "locked": locked, "error": str(e)}

    def otp_close(self) -> None:
        """Rời màn hình OTP (quay lại): đồng hồ về mức thường."""
        with self._lock:
            self.otp_stage = False
        self.touch()
        self.broadcast()                       # luôn báo: touch() bỏ qua nếu vừa chạm dưới 1 giây

    def otp_verify(self, code: str) -> dict:
        """Nhập OTP để lấy tiền. Số vãng lai đã có tài khoản -> chuyển phiên sang tài khoản đó."""
        with self._lock, self.app.app_context():
            phone = self.otp_phone
            if self.state == IDLE or not phone or self.otp_locked:
                return {"ok": False, "locked": self.otp_locked, "error": "Vui lòng bấm gửi mã OTP trước"}
            try:
                _, user = self._find_phone(phone)
                otp_service.verify(phone, OTP_PURPOSE, code)
            except ValueError as e:
                return self._otp_failed(e, phone)
            if not self.user_id:
                if user:
                    self._attach_user(user)
                else:
                    self.guest_phone, self.phone_verified = phone, True
                self._tag_pending()
            db.session.commit()
            self.otp_ok, self.otp_stage, self.otp_phone = True, False, None
            self._log("otp_ok")
            self.touch()
        self.broadcast()
        return {"ok": True, "account": bool(self.user_id)}

    def _attach_user(self, user: User):
        """Phiên vãng lai trở thành phiên của tài khoản (chưa commit)."""
        self.user_id, self.guest_phone, self.phone_verified = user.id, None, False
        user.last_used_at = datetime.now()
        user.last_station_id = self.station_id

    def _tag_pending(self):
        """Giao dịch đang chờ mang đúng người đang dùng (chưa commit)."""
        if self.pending_ids:
            Transaction.query.filter(Transaction.id.in_(self.pending_ids)).update(
                {"user_id": self.user_id, "is_guest": self.user_id is None, "guest_phone": self.guest_phone,
                 "phone_verified": self.phone_verified}, synchronize_session=False)
            db.session.commit()

    def register(self, phone: str, name: str, code: str = "") -> dict:
        """Tạo tài khoản tại trạm (mật khẩu đặt sau trên web).
        Trạm rảnh: cần SĐT + tên + OTP. Đang là vãng lai đã nhập đúng OTP: chỉ cần tên."""
        with self._lock, self.app.app_context():
            guest = self.in_session and not self.user_id
            try:
                if guest:
                    if not self.phone_verified:
                        raise ValueError("Vui lòng nhập mã OTP trước")
                    phone = self.guest_phone
                elif self.state != IDLE:
                    raise ValueError("Trạm đang có người sử dụng")
                else:
                    phone, user = self._find_phone(phone)
                    if user:
                        raise ValueError("Số điện thoại này đã được đăng ký")
                    if not user_service.clean_name(name):
                        raise ValueError("Vui lòng nhập họ tên")
                    otp_service.verify(phone, OTP_PURPOSE, code)
                user = user_service.create_user(phone, name, self.station_id)
            except ValueError as e:
                db.session.rollback()
                return self._otp_failed(e, user_service.normalize_phone(phone))
            uid = user.id
            if guest:
                self._attach_user(user)
                self._tag_pending()
            self._log("register", user=user)
            db.session.commit()
        if guest:
            self.touch()
            self.broadcast()
            return {"ok": True}
        return {"ok": self.select_user(uid)}

    # ------------------------------------------------------------------ nhận tiền
    def payout(self, method: str, bank: str | None = None, account: str | None = None, base_url: str = "",
               amount=None) -> dict:
        fail = lambda msg, **kw: {"ok": False, "error": msg, **kw}   # noqa: E731
        if method not in (*PAYOUTS, "save"):
            return fail("Cách nhận không hợp lệ")
        with self._lock:
            slot = self.state == SLOT
            if not slot and (self.state not in SESSION_STATES or not self.in_session):
                return fail("Không có phiên người dùng")
            if slot and self._belt_busy:
                return fail("Máy đang nhận vật vừa bỏ, vui lòng chờ chút")
            if slot and method not in ("voucher", "charity"):
                return fail("Lỗ từ thiện chỉ có Lấy voucher hoặc Từ thiện")
            if method == "transfer" and self.user_id:
                return fail("Rút về ngân hàng thực hiện trên trang web, mục Rút tiền")
            if method == "save" and not self.user_id:
                return fail("Cần đăng ký tài khoản để cộng tiền", need_register=True)
            if method in ("voucher", "transfer"):
                if self.otp_locked:
                    return fail("Đã nhập sai OTP quá nhiều lần, mẻ này không dùng cách này được nữa", locked=True)
                if not self.otp_ok:
                    return fail("Vui lòng nhập mã OTP", need_otp=True)
            try:
                info = self._settle(method, amount=amount, bank=bank, account=account, base_url=base_url)
            except ValueError as e:
                return fail(str(e))
            self.slot_done_at = time.monotonic() + SLOT_DONE_SEC[method] if slot else None
            self.touch()
        self._after_settle(info)
        if method == "voucher":
            self.print_voucher()
        self.broadcast()
        return {"ok": True}

    def _settle(self, method: str, *, auto: bool = False, amount=None, bank=None, account=None, base_url: str = "") -> dict:
        """Chuyển tiền chờ đi theo `method` trong 1 giao dịch CSDL. Gọi khi đang giữ _lock. Lỗi nhập -> ValueError."""
        slot = self.state == SLOT
        with self.app.app_context():
            txs = Transaction.query.filter(Transaction.id.in_(self.pending_ids)).all() if self.pending_ids else []
            user = None
            if self.user_id:
                # tài khoản vừa bị tạm ngưng giữa chừng: tiền mẻ này vẫn được cộng cho họ
                user = money_service.lock_user(self.user_id, allow_inactive=auto or method == "save")
            info = self._settle_txs(method, txs, user, slot=slot, auto=auto, amount=amount, bank=bank, account=account,
                                    base_url=base_url)
            db.session.commit()
        self.pending_ids = []
        self.payout_deadline = None
        self.otp_ok = self.otp_stage = self.otp_locked = False
        self.last_payout = info
        return info

    def _settle_txs(self, method, txs, user, *, slot, auto, amount=None, bank=None, account=None, base_url="",
                    anon: bool = False) -> dict:
        batch = sum(t.amount for t in txs)
        bottles, cans = sum(t.bottles for t in txs), sum(t.cans for t in txs)
        what = count_text(bottles, cans)
        place = self._station().code or f"Trạm {self.station_id}"
        phone = None if anon else self.guest_phone
        verified = bool(phone and self.phone_verified)
        now = datetime.now()
        info = {"method": method, "auto": auto, "guest": user is None, "slot": slot, "bottles": bottles, "cans": cans,
                "bank": None, "account": None, "voucher": None, "rest": 0}

        if method == "save":
            if batch <= 0:
                raise ValueError("Không có tiền mới để cộng")
            money_service.change(user, batch, "deposit", f"{what} tại {place}")
            for t in txs:
                t.payout, t.paid_at = "held", now
            self._log("deposit", amount=batch, detail=what, result="auto" if auto else "ok", commit=False)
            return info | {"amount": batch, "amount_text": format_vnd(batch)}

        total = batch
        if user and method == "voucher" and not slot:
            total += int(user.balance or 0)                       # có tài khoản: in thêm được từ số dư
            amount = money_service.parse_amount(amount) if amount is not None else batch
        else:
            amount = batch
        if amount <= 0:
            raise ValueError("Không có tiền để nhận")
        if amount > total:
            raise ValueError(f"Chỉ in được tối đa {format_vnd(total)}")
        last4 = voucher = None
        if method == "transfer":
            bank, last4 = money_service.clean_account(bank, account)
        po = Payout(user_id=user.id if user else None, station_id=self.station_id, method=method, amount=amount,
                    source="slot" if slot else "tray", is_guest=user is None, guest_phone=None if user else phone,
                    phone_verified=verified, is_auto=auto, bank=bank if last4 else None, account_last4=last4, created_at=now)
        if method == "voucher":
            voucher = voucher_service.create_voucher(user.id if user else None, self.station_id, amount,
                                                     guest_phone=None if user else phone)
            po.voucher_id = voucher.id
        db.session.add(po)
        db.session.flush()
        for t in txs:
            t.payout, t.paid_at, t.payout_id = method, now, po.id
        if user:      # sao kê luôn khớp: tiền mẻ vào số dư rồi mới trừ phần lấy ra
            if batch:
                money_service.change(user, batch, "deposit", f"{what} tại {place}")
            money_service.change(user, -amount, method, f"Voucher {voucher.code}" if voucher else f"Góp tại {place}", payout_id=po.id)
            col = "total_donated" if method == "charity" else "total_voucher"
            setattr(user, col, int(getattr(user, col) or 0) + amount)
        detail = ("Lỗ từ thiện · " if slot else "") + (f"{bank} ****{last4}" if last4 else voucher.code if voucher else what)
        self._log(method, anon=anon, amount=amount, detail=detail, result="auto" if auto else "ok", commit=False)
        return info | {
            "amount": amount, "amount_text": format_vnd(amount), "bank": po.bank, "payout_id": po.id,
            "account": f"****{last4}" if last4 else None, "rest": max(0, batch - amount) if user else 0,
            "voucher": voucher_service.voucher_to_dict(voucher, qr=True, base_url=base_url or self.app.config["PUBLIC_BASE_URL"])
            if voucher else None}

    def _after_settle(self, info: dict, auto: bool = False):
        m, money = info["method"], info["amount_text"]
        text, code = {
            "save": (f"Đã {'tự ' if auto else ''}cộng {money} vào tài khoản", "save"),
            "charity": (f"Đã tự góp {money} vào quỹ từ thiện do không có thao tác" if auto
                        else f"Cảm ơn bạn đã góp {money} vào quỹ từ thiện", "charity"),
            "transfer": (f"Đã chuyển {money} vào {info['bank']} {info['account']}", "transfer"),
            "voucher": (f"Đã tạo voucher {money}", "voucher"),
        }[m]
        self._message(text, "info" if auto else "success", code)
        self._emit("payout", {k: v for k, v in info.items() if k != "voucher"} | {"station_id": self.station_id})

    def print_voucher(self) -> dict:
        """Máy in nhiệt in phiếu voucher vừa tạo (in lại được, tối đa 3 lần / voucher)."""
        with self._lock:
            lp = self.last_payout
            if self.state == IDLE or not lp or lp.get("method") != "voucher" or not lp.get("voucher"):
                return {"ok": False, "error": "Không có voucher để in"}
            if lp.get("printed", 0) >= 3:
                return {"ok": False, "error": "Voucher này đã in 3 lần"}
            lp["printed"] = lp.get("printed", 0) + 1
            v = lp["voucher"]
            with self.app.app_context():
                data = {"code": v["code"], "amount": v["amount"], "expires_at": v["expires_at"], "url": v.get("url"),
                        "qr_svg": v.get("qr_svg"), "station": self._station().code}
                if lp["printed"] > 1:
                    self._log("voucher_reprint", detail=v["code"])
            if self.state == SLOT:
                self.slot_done_at = time.monotonic() + SLOT_DONE_SEC["voucher"]
            self.touch()
        self._hw(self.hal.print_voucher, data)
        self._message("Đang in voucher, mời lấy phiếu ở khe in dưới màn hình", "info", "print")
        self.broadcast()
        return {"ok": True}

    # ------------------------------------------------------------------ tiền từ lỗ từ thiện
    def _slot_begin(self):
        """Vật vừa rơi vào lỗ (đang giữ _lock): trạm rảnh -> mở màn hình lỗ từ thiện; có sẵn thì cộng dồn tiếp."""
        if self.state == IDLE or (self.state == SLOT and not self.pending_ids):
            self._clear_session()
            self.session_key = secrets.token_hex(5)
            self.state = SLOT
        self.payout_deadline = None          # băng chuyền đang chạy: đồng hồ dừng

    def _slot_money(self, tx: Transaction, name: str) -> dict:
        """Món hợp lệ vừa vào thùng (tx đã commit). Đang có người dùng khay -> góp thẳng vào từ thiện."""
        with self._lock:
            if self.state == SLOT:
                self.pending_ids.append(tx.id)
                total = int(self._pending_summary()["amount"])
                self._log("slot_item", amount=int(tx.amount), detail=f"{name} · cộng dồn {format_vnd(total)}", tx_id=tx.id)
                return {"direct": False, "total": total}
            info = self._settle_txs("charity", [tx], None, slot=True, auto=True, anon=True)
            db.session.commit()
        self._emit("payout", {k: v for k, v in info.items() if k != "voucher"} | {"station_id": self.station_id})
        return {"direct": True, "total": int(tx.amount)}

