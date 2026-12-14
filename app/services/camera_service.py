"""Demo thực tế: nhận diện chai, lon trên ảnh camera thật rồi cộng tiền cho người đang đăng nhập.

- Số lượng và tiền do server tính từ ảnh, không nhận con số nào từ trình duyệt.
- Mỗi lần chụp chỉ cộng tiền 1 lần. Cộng xong phải lấy hết vật ra (model xác nhận) mới chụp tiếp được.
- Ảnh của lần chụp được cộng tiền hoặc bị trả lại nằm ở data/camera/, chỉ admin xem được. Ảnh Realtime, ảnh tải lên
  để thử và ảnh chụp mà không cộng tiền thì không lưu.
"""
import hashlib
import io
import secrets
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from flask import current_app
from PIL import Image, ImageOps, ImageStat, UnidentifiedImageError

from app.detection import GROUP_BOTTLE, GROUP_CAN, Detection, DetectorUnavailable, Frame, YoloDetector
from app.detection.cropper import save_crop
from app.models import RejectedItem, Transaction, User, db
from app.services import log_service, money_service, settings_service
from app.services.pricing import calc_amount

STATION = 0                 # transactions.station_id của Demo thực tế: không thuộc trạm nào
PLACE = "Demo thực tế"
MAX_BYTES = 15_000_000
MAX_SIDE = 1920             # ảnh lớn hơn thì thu nhỏ trước khi nhận diện
SHOT_SEC = 600              # chụp xong để quá 10 phút thì phải chụp lại
CLEAR_CONF = 0.4            # lúc kiểm tra đã lấy vật ra: chỉ hơi giống chai, lon cũng tính là còn
CLEAR_HITS = 3              # số khung hình trống liên tiếp để coi là đã lấy hết vật ra


class CameraError(ValueError):
    """Lỗi hiện thẳng cho người dùng."""


class _State:
    def __init__(self):
        # Model chạy từng ảnh một trên 1 luồng cố định. Để mỗi yêu cầu tự chạy ở luồng mới thì torch khởi động lại, chậm gấp 6 lần
        self.worker = ThreadPoolExecutor(1, thread_name_prefix="camera-model")
        self.lock = threading.Lock()            # bảo vệ shots / clearing
        self.model = None
        self.shots: dict[int, dict] = {}        # user_id -> lần chụp gần nhất
        self.clearing: dict[int, int] = {}      # user_id -> số khung hình trống liên tiếp (có khóa = chưa lấy vật ra)


def state() -> _State:
    return current_app.extensions.setdefault("camera", _State())


# ------------------------------------------------------------------ ảnh + model
def load_model():
    """Nạp model ở lần dùng đầu (vài giây). Không dùng được -> DetectorUnavailable."""
    st, c = state(), current_app.config

    def load():
        if st.model is None:
            m = YoloDetector(c["CAMERA_MODEL_PATH"], c["CLASS_MAP"], c["CAMERA_CONF_BOTTLE_CAN"],
                             c["CAMERA_CONF_OTHER"], c["CAMERA_IMGSZ"])
            m.detect(Frame(Image.new("RGB", (640, 480))))       # lần chạy đầu luôn chậm, làm trước cho người dùng
            st.model = m
        return st.model
    return st.model or st.worker.submit(load).result()


def read_image(data: bytes) -> Image.Image:
    if not data:
        raise CameraError("Chưa có ảnh")
    if len(data) > MAX_BYTES:
        raise CameraError("Ảnh quá lớn, tối đa 15 MB")
    try:
        img = Image.open(io.BytesIO(data))
        if img.width * img.height > 60_000_000:
            raise CameraError("Ảnh quá lớn")
        img = ImageOps.exif_transpose(img).convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise CameraError("Không đọc được ảnh này. Dùng ảnh JPG, PNG hoặc WebP")
    if min(img.size) < 32:
        raise CameraError("Ảnh quá nhỏ")
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    return img


def detect(img: Image.Image, conf_bottle_can: float | None = None) -> list[Detection]:
    model = load_model()
    return state().worker.submit(model.detect, Frame(img), conf_bottle_can, one_box=True).result()


def summary(img: Image.Image, dets: list[Detection]) -> dict:
    n = {"bottle": 0, "can": 0, "other": 0}
    for d in dets:
        n[d.group] += 1
    return {"width": img.width, "height": img.height, "bottles": n["bottle"], "cans": n["can"], "others": n["other"],
            "boxes": [{"group": d.group, "conf": round(d.confidence, 2), "box": list(d.bbox)} for d in dets]}


def count_text(bottles: int, cans: int) -> str:
    return ", ".join(x for x in (f"{bottles} chai" if bottles else "", f"{cans} lon" if cans else "") if x)


# ------------------------------------------------------------------ chụp -> cộng tiền -> lấy vật ra
def must_clear(user: User) -> bool:
    return user.id in state().clearing


def shoot(user: User, data: bytes) -> dict:
    """Nhận diện 1 ảnh và ra hóa đơn. Có vật khác -> trả lại, chưa tính tiền."""
    if must_clear(user):
        raise CameraError("Hãy lấy hết chai, lon lần trước ra khỏi khung hình rồi chụp tiếp")
    img = read_image(data)
    dets = detect(img)
    s = summary(img, dets)
    pb, pc = settings_service.get_prices()
    out = {**s, "price_bottle": pb, "price_can": pc, "amount": 0, "shot": None}
    st = state()
    with st.lock:
        st.shots.pop(user.id, None)
    if s["others"]:
        tx = _save_rejected(user, data, img, dets, pb, pc)
        log_service.log("scan_reject", "camera", user=user, result="fail", tx_id=tx.id,
                        detail=f"Có {s['others']} vật không phải chai, lon")
        return {**out, "result": "rejected"}
    if not dets:
        log_service.log("camera_scan", "camera", user=user, result="fail", detail="Không thấy chai, lon nào")
        return {**out, "result": "empty"}
    amount = calc_amount(s["bottles"], s["cans"], pb, pc)
    shot = {"id": secrets.token_hex(8), "at": time.monotonic(), "data": data, "img": img, "bottles": s["bottles"],
            "cans": s["cans"], "pb": pb, "pc": pc, "amount": amount, "paid": None}
    with st.lock:
        now = time.monotonic()
        for uid in [u for u, x in st.shots.items() if now - x["at"] > SHOT_SEC]:
            del st.shots[uid]
        st.shots[user.id] = shot
    log_service.log("camera_scan", "camera", user=user, amount=amount, detail=count_text(s["bottles"], s["cans"]))
    return {**out, "result": "ok", "amount": amount, "shot": shot["id"]}


def claim(user: User, shot_id) -> dict:
    """Cộng tiền của lần chụp vừa rồi vào số dư. Gọi lại nhiều lần vẫn chỉ cộng 1 lần."""
    st = state()
    with st.lock:
        shot = st.shots.get(user.id)
        if shot is None or shot["id"] != shot_id or (not shot["paid"] and time.monotonic() - shot["at"] > SHOT_SEC):
            raise CameraError("Ảnh này đã hết hạn, vui lòng chụp lại")
        if shot["paid"]:
            return {**shot["paid"], "again": True}
        name = _image_name(shot["data"])
        if Transaction.query.filter_by(image_path=name, status="accepted").first():
            raise CameraError("Ảnh này đã được cộng tiền rồi, vui lòng chụp lại")
        what = count_text(shot["bottles"], shot["cans"])
        path = current_app.config["DATA_DIR"] / name
        try:
            u = money_service.lock_user(user.id)
            now = datetime.now()
            tx = Transaction(station_id=STATION, user_id=u.id, source="camera", bottles=shot["bottles"], cans=shot["cans"],
                             price_bottle=shot["pb"], price_can=shot["pc"], amount=shot["amount"], status="accepted",
                             payout="held", paid_at=now, image_path=name, created_at=now)
            db.session.add(tx)
            db.session.flush()
            balance = money_service.change(u, shot["amount"], "deposit", f"{what} tại {PLACE}")
            log_service.log("deposit", "camera", user=u, amount=shot["amount"], detail=what, tx_id=tx.id, commit=False)
            _save_image(shot["img"], path)
            db.session.commit()
        except Exception:
            db.session.rollback()
            raise
        shot["paid"] = {"amount": shot["amount"], "balance": balance}
        shot["data"] = shot["img"] = None
        st.clearing[user.id] = 0
        return dict(shot["paid"])


def check_clear(user: User, data: bytes) -> dict:
    """Sau khi cộng tiền: xem khung hình đã trống chưa. Trống CLEAR_HITS khung liên tiếp -> mở lại nút Chụp."""
    st = state()
    if not must_clear(user):
        return {"clear": True, "boxes": []}
    img = read_image(data)
    if max(ImageStat.Stat(img.convert("L").resize((64, 48))).stddev) < 6:      # che ống kính thì không tính là đã lấy ra
        with st.lock:
            st.clearing[user.id] = 0
        return {"clear": False, "dark": True, "boxes": []}
    dets = detect(img, min(CLEAR_CONF, current_app.config["CAMERA_CONF_BOTTLE_CAN"]))
    with st.lock:
        hits = st.clearing.get(user.id)
        if hits is not None:
            hits = 0 if dets else hits + 1
            if hits >= CLEAR_HITS:
                st.clearing.pop(user.id, None)
            else:
                st.clearing[user.id] = hits
    return {"clear": not must_clear(user), **summary(img, dets)}


# ------------------------------------------------------------------ lưu ảnh
def _image_name(data: bytes) -> str:
    """Tên theo nội dung ảnh: gửi lại đúng ảnh cũ thì nhận ra ngay."""
    return f"camera/{hashlib.sha256(data).hexdigest()[:32]}.jpg"


def _save_image(img: Image.Image, path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, quality=88)


def _save_rejected(user, data, img, dets, pb, pc) -> Transaction:
    name, data_dir = _image_name(data), current_app.config["DATA_DIR"]
    _save_image(img, data_dir / name)
    tx = Transaction(station_id=STATION, user_id=user.id, source="camera", price_bottle=pb, price_can=pc, amount=0,
                     status="rejected", image_path=name)
    db.session.add(tx)
    db.session.flush()
    for i, d in enumerate(x for x in dets if x.group not in (GROUP_BOTTLE, GROUP_CAN)):
        crop = save_crop(img, d.bbox, data_dir / "camera", f"tx{tx.id}_{i}", current_app.config["CROP_MARGIN"])
        db.session.add(RejectedItem(transaction_id=tx.id, label=d.label, confidence=round(d.confidence, 4),
                                    bbox_x1=d.bbox[0], bbox_y1=d.bbox[1], bbox_x2=d.bbox[2], bbox_y2=d.bbox[3],
                                    crop_path=f"camera/{crop.name}"))
    db.session.commit()
    return tx


__all__ = ["CameraError", "DetectorUnavailable", "check_clear", "claim", "detect", "load_model", "must_clear", "read_image",
           "shoot", "summary"]
