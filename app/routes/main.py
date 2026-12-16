from flask import (Blueprint, abort, current_app, jsonify, redirect, render_template, request, send_from_directory,
                   url_for)
from sqlalchemy import func

from app import tour
from app.areas import AREAS, BY_SLUG, FIRST
from app.models import Merchant, Station, Transaction, db
from app.services import settings_service, station_service

bp = Blueprint("main", __name__)


def _station(default=None):
    """Trạm theo ?station=<id> (mặc định STATION_ID). Trạm không tồn tại / đã tắt -> 404."""
    try:
        sid = int(request.args.get("station") or default or current_app.config["STATION_ID"])
    except ValueError:
        abort(404)
    st = db.session.get(Station, sid)
    if st is None or not st.is_active:
        abort(404, description=f"Không có trạm số {sid}")
    return st


@bp.get("/")
def home():
    """Trang chủ: 4 lối vào. Link cũ /?station=<id> chuyển sang bản 3D của trạm đó."""
    if request.args.get("station"):
        return _to_station_area()
    price_bottle, price_can = settings_service.get_prices()
    doors = [
        {"name": "Người dùng", "icon": "user", "url": url_for("user.page"), "note": "Số dư, lịch sử đổi và voucher"},
        {"name": "Admin", "icon": "admin", "url": url_for("admin.dashboard"), "note": "Quản lý trạm, người dùng, tiền"},
        {"name": "Demo 3D", "icon": "cube", "url": url_for("main.areas"), "note": "Chọn khu ở Đà Nẵng, dùng thử trạm"},
        {"name": "Demo thực tế", "icon": "camera", "url": url_for("camera.page"), "note": "Nhận diện chai, lon qua camera"},
    ]
    # chỉ tính chai, lon thật sự vào trạm (bỏ lượt thử bằng camera)
    bottles, cans = db.session.query(
        func.coalesce(func.sum(Transaction.bottles), 0), func.coalesce(func.sum(Transaction.cans), 0)
    ).filter(Transaction.status == "accepted", Transaction.source != "camera").one()
    return render_template("web/home.html", doors=doors, price_bottle=price_bottle, price_can=price_can, tour_slug=FIRST,
                           bottles=int(bottles), cans=int(cans), stations=Station.query.filter_by(is_active=True).count())


def _active(area=None):
    q = Station.query.filter_by(is_active=True)
    if area:
        q = q.filter_by(area=area)
    return q.order_by(Station.id).all()


def _area_of(st):
    a = BY_SLUG.get(st.area or "")
    return a["slug"] if a and a["ready"] else FIRST


def _to_station_area():
    """Link cũ ?station=<id> (trang chủ, /demo-3d): vào cảnh 3D của khu có trạm đó."""
    try:
        st = db.session.get(Station, int(request.args["station"]))
    except ValueError:
        st = None
    slug = _area_of(st) if st else FIRST       # trạm không có: cảnh 3D tự báo lỗi 404 như cũ
    return redirect(url_for("main.scene", slug=slug, station=request.args["station"]))


@bp.get("/demo-3d")
def areas():
    """Chọn khu trên bản đồ Đà Nẵng. Link cũ /demo-3d?station=<id> vào thẳng cảnh 3D của trạm đó."""
    if request.args.get("station"):
        return _to_station_area()
    by_area = {}
    for s in _active():
        by_area.setdefault(_area_of(s), []).append({"code": s.code or f"Trạm {s.id}", **station_service.fill_level(s)})
    return render_template("web/areas.html", areas=AREAS, stations=by_area)


@bp.get("/demo-3d/<slug>")
def scene(slug):
    """Cảnh 3D của một khu: 3 trạm đầu tiên đang hoạt động của khu đứng thẳng hàng + cửa hàng / ki-ốt demo đối diện.
    ?station=<id> chọn trạm đang dùng (trạm ngoài 3 trạm đầu thì thay vào vị trí giữa; trạm của khu khác thì chuyển sang
    khu đó). ?xem=1 mở sẵn Xem tự động."""
    area = BY_SLUG.get(slug) or abort(404)
    if not area["ready"]:
        return redirect(url_for("main.areas"))
    if request.args.get("station"):
        st = _station()
        if _area_of(st) != slug:
            return redirect(url_for("main.scene", slug=_area_of(st), **request.args))
    active = [s for s in _active() if _area_of(s) == slug]
    if not active:
        return redirect(url_for("main.areas"))
    st = _station(default=active[0].id)
    street = active[:3]
    if st not in street:
        street[min(1, len(street) - 1)] = st
    demo = Merchant.query.filter_by(is_demo=True, is_active=True).first()
    return render_template("index.html", area=area, station=st, stations=active, dev=current_app.config["SIM_DEV_TOOLS"],
                           street=[station_service.station_info(s) for s in street],
                           demo_shop={"code": demo.code, "name": demo.name} if demo else None)


@bp.get("/screen")
def screen():
    if tour.is_tour(key := request.args.get("station")):
        t = tour.get(current_app._get_current_object(), key) or abort(404)
        with t.app.app_context():
            station = station_service.station_info(db.session.get(Station, t.ctrl.station_id))
    else:
        station = _station()
    return render_template("screen.html", station=station, demo_otp=current_app.config["DEMO_OTP"])


@bp.post("/api/tour")
def tour_start():
    """Mở một lượt Xem tự động {"station": id}: ATM tạm, không ghi vào CSDL thật (app/tour.py)."""
    sid = (request.get_json(silent=True) or {}).get("station")
    st = db.session.get(Station, sid) if isinstance(sid, int) else None
    if st is None or not st.is_active:
        return jsonify({"error": "Trạm không tồn tại hoặc đang tắt"}), 404
    t = tour.start(current_app._get_current_object(), st.id)
    if t is None:
        return jsonify({"error": "Đang có nhiều người xem, vui lòng thử lại sau ít phút"}), 503
    return jsonify({"key": t.key})


@bp.post("/api/tour/<key>/stop")
def tour_stop(key):
    tour.stop(current_app._get_current_object(), key)
    return jsonify({"ok": True})


@bp.get("/media/<path:filename>")
def media(filename):
    """Ảnh quét (scans/...) và ảnh cắt (crops/...). Ảnh camera giám sát (security/...) chỉ xem qua API admin."""
    if not filename.startswith(("scans/", "crops/")):
        abort(404)
    return send_from_directory(current_app.config["DATA_DIR"], filename)


@bp.get("/media/<key>/crops/<path:filename>")
def tour_media(key, filename):
    t = tour.get(current_app._get_current_object(), key) or abort(404)
    return send_from_directory(t.app.config["CROP_DIR"], filename)
