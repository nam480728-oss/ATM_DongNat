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
        return redirect(url_for("main.scene", slug=FIRST, station=request.args["station"]))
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


def _active():
    return Station.query.filter_by(is_active=True).order_by(Station.id).all()


@bp.get("/demo-3d")
def areas():
    """Chọn khu trên bản đồ Đà Nẵng. Link cũ /demo-3d?station=<id> vào thẳng cảnh 3D của trạm đó."""
    if request.args.get("station"):
        return redirect(url_for("main.scene", slug=FIRST, station=request.args["station"]))
    stations = [{"code": s.code or f"Trạm {s.id}", **station_service.fill_level(s)} for s in _active()[:3]]
    return render_template("web/areas.html", areas=AREAS, stations=stations)


@bp.get("/demo-3d/<slug>")
def scene(slug):
    """Cảnh 3D của một khu: 3 trạm đầu tiên đang hoạt động đứng thẳng hàng trên vỉa hè ven biển + cửa hàng demo đối diện.
    ?station=<id> chọn trạm đang dùng (trạm ngoài 3 trạm đầu thì thay vào vị trí giữa). ?xem=1 mở sẵn Xem tự động."""
    area = BY_SLUG.get(slug) or abort(404)
    active = _active()
    if not area["ready"] or not active:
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
