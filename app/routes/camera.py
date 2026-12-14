"""Trang Demo thực tế /demo-thuc-te + API /api/camera. Phải đăng nhập tài khoản người dùng trước."""
from functools import wraps

from flask import (Blueprint, abort, current_app, g, jsonify, redirect, render_template, request, send_from_directory,
                   session, url_for)

from app.routes.user import current_user, user_required
from app.services import camera_service as cam
from app.services import log_service, settings_service

bp = Blueprint("camera", __name__)


def _guard(fn):
    """Đăng nhập + đổi lỗi nghiệp vụ / lỗi model thành thông báo."""
    @user_required
    @wraps(fn)
    def wrapper(*a, **kw):
        try:
            return jsonify(fn(*a, **kw))
        except cam.DetectorUnavailable as e:
            current_app.logger.error("Model Demo thực tế: %s", e)
            return jsonify({"error": f"Bộ nhận diện chưa sẵn sàng. {e}"}), 503
        except ValueError as e:
            return jsonify({"error": str(e)}), 400
    return wrapper


def _body() -> bytes:
    """Ảnh gửi thẳng trong thân yêu cầu (image/jpeg)."""
    if (request.content_length or 0) > cam.MAX_BYTES:
        raise cam.CameraError("Ảnh quá lớn, tối đa 15 MB")
    return request.get_data(cache=False)


@bp.get("/demo-thuc-te")
def page():
    u = current_user()
    if u is None:
        return redirect(url_for("user.auth_page", next="demo-thuc-te"))
    price_bottle, price_can = settings_service.get_prices()
    return render_template("web/camera.html", user=u, price_bottle=price_bottle, price_can=price_can,
                           port=request.host.rpartition(":")[2] if ":" in request.host else "")


@bp.get("/api/camera/status")
@_guard
def status():
    """Nạp sẵn model (lần đầu mất vài giây) + còn phải lấy vật lần trước ra không."""
    m = cam.load_model()
    return {"ok": True, "gpu": getattr(m, "device", 0) != "cpu", "must_clear": cam.must_clear(g.user)}


@bp.post("/api/camera/detect")
@_guard
def detect():
    """1 khung hình của chế độ Realtime, hoặc 1 ảnh tải lên để thử: chỉ trả khung, không lưu, không tính tiền."""
    img = cam.read_image(_body())
    return cam.summary(img, cam.detect(img))


@bp.post("/api/camera/shoot")
@_guard
def shoot():
    return cam.shoot(g.user, _body())


@bp.post("/api/camera/claim")
@_guard
def claim():
    d = request.get_json(silent=True)
    return {"ok": True, **cam.claim(g.user, d.get("shot") if isinstance(d, dict) else None)}


@bp.post("/api/camera/clear")
@_guard
def clear():
    return cam.check_clear(g.user, _body())


@bp.post("/api/camera/live")
@_guard
def live():
    """Nhật ký: chỉ ghi lúc bật và tắt Realtime."""
    d = request.get_json(silent=True, force=True)
    on = bool(isinstance(d, dict) and d.get("on"))
    log_service.log("camera_live", "camera", user=g.user, detail="Bật" if on else "Tắt")
    return {"ok": True}


@bp.get("/media/camera/<path:filename>")
def media(filename):
    """Ảnh chụp ở Demo thực tế có thể thấy người, đồ trong nhà: chỉ admin xem được."""
    if not session.get("admin"):
        abort(404)
    return send_from_directory(current_app.config["DATA_DIR"] / "camera", filename)
