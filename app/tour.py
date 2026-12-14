"""Xem tự động (Demo 3D): một ATM tạm chạy đúng quy trình thật nhưng tách hẳn khỏi hệ thống.

Mỗi lượt xem có CSDL SQLite và thư mục ảnh riêng trong data/tours/<mã>, chép giá + thông tin trạm từ CSDL thật.
Controller, màn hình ATM và cơ cấu 3D dùng chung code với trạm thật; chỉ khác nơi ghi dữ liệu. Nhờ vậy số điện thoại,
tiền và voucher của lượt xem KHÔNG lẫn vào trang Admin. Xem xong hoặc đóng trang thì xóa hết.
"""
import logging
import re
import secrets
import shutil
import threading
import time
from pathlib import Path

from flask import Flask

from app.models import Setting, Station, db

log = logging.getLogger(__name__)

PREFIX = "tour-"
MAX_TOURS = 6            # số lượt xem cùng lúc
IDLE_SEC = 30            # không còn trang nào kết nối bấy lâu thì xóa
MAX_SEC = 900            # dù thế nào cũng xóa sau 15 phút
KEY_RE = re.compile(r"^tour-[0-9a-f]{12}$")
_lock = threading.Lock()


def is_tour(key) -> bool:
    return isinstance(key, str) and key.startswith(PREFIX)


class Tour:
    def __init__(self, main, station_id: int):
        from app.station.controller import StationController
        from app.station.hal import SimulatedHardware

        from app import socketio
        self.key = PREFIX + secrets.token_hex(6)
        self.folder = Path(main.config["DATA_DIR"]) / "tours" / self.key
        self.folder.mkdir(parents=True)
        self.clients: set[str] = set()
        self.made = self.seen = time.monotonic()

        self.app = Flask(self.key)
        self.app.config.update(main.config)
        self.app.config.update(
            SQLALCHEMY_DATABASE_URI="sqlite:///" + (self.folder / "tour.db").as_posix(),
            SQLALCHEMY_ENGINE_OPTIONS={"connect_args": {"timeout": 30}}, SQLALCHEMY_BINDS={},
            DATA_DIR=self.folder, SCAN_DIR=self.folder / "scans", CROP_DIR=self.folder / "crops",
            MEDIA_URL=f"/media/{self.key}", PUBLIC_BASE_URL="")
        db.init_app(self.app)
        with main.app_context():
            st = db.session.get(Station, station_id)
            station = {c: getattr(st, c) for c in ("id", "code", "name", "address", "ward", "province", "lat", "lng")}
            rows = [(s.key, s.value) for s in Setting.query]
        with self.app.app_context():
            db.create_all()
            db.session.add(Station(**station))
            db.session.add_all(Setting(key=k, value=v) for k, v in rows)
            db.session.commit()
        self.ctrl = StationController(
            self.app, SimulatedHardware(socketio, timeout=main.config["ACTUATOR_TIMEOUT_SEC"], room=f"sim:{self.key}"),
            main.extensions["station"].detector, lambda event, data: socketio.emit(event, data, to=f"st:{self.key}"),
            spawn=lambda fn: socketio.start_background_task(fn), station_id=station_id, key=self.key)

    def expired(self) -> bool:
        now = time.monotonic()
        if self.clients:
            self.seen = now
        return now - self.made > MAX_SEC or (now - self.seen > IDLE_SEC and not self.ctrl.busy)

    def close(self):
        with self.app.app_context():
            db.session.remove()
            db.engine.dispose()
        shutil.rmtree(self.folder, ignore_errors=True)


def _tours(app) -> dict[str, Tour]:
    return app.extensions.setdefault("tours", {})


def start(app, station_id: int) -> Tour | None:
    """Mở một lượt xem. None = đang có quá nhiều lượt."""
    with _lock:
        sweep(app)
        if len(_tours(app)) >= MAX_TOURS:
            return None
        tour = Tour(app, station_id)
        _tours(app)[tour.key] = tour
        return tour


def get(app, key) -> Tour | None:
    return _tours(app).get(key) if KEY_RE.match(str(key)) else None


def stop(app, key) -> None:
    tour = _tours(app).pop(key, None)
    if tour:
        tour.close()


def sweep(app) -> None:
    """Xóa các lượt đã bỏ dở (gọi mỗi giây từ luồng nền)."""
    for key, tour in list(_tours(app).items()):
        if tour.expired():
            stop(app, key)


def wipe(app) -> None:
    """Dọn thư mục còn sót của lần chạy trước (gọi khi mở server)."""
    shutil.rmtree(Path(app.config["DATA_DIR"]) / "tours", ignore_errors=True)
