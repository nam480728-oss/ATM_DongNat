import io

from flask import Blueprint, current_app, jsonify, request
from PIL import Image, UnidentifiedImageError

from app.detection import DetectorUnavailable, Frame
from app.station.hal import decode_data_url

bp = Blueprint("api", __name__, url_prefix="/api")


@bp.get("/state")
def state():
    from app import get_controller
    c = get_controller(current_app._get_current_object(), request.args.get("station"))
    if c is None:
        return jsonify({"error": "Không có trạm này"}), 404
    return jsonify(c.snapshot())


@bp.post("/scan")
def scan():
    """Chạy bộ nhận diện theo DETECTOR (.env) trên 1 ảnh, không đi qua quy trình máy. Dùng để thử model, tắt khi SIM_DEV_TOOLS=0.

    multipart: file=<ảnh>   hoặc   JSON: {"image": "<data url>", "hints": [...]}
    Tùy chọn (chỉ model YOLO): ?conf=0.3 hạ ngưỡng cả chai/lon lẫn rác cho lần thử này.
    """
    if not current_app.config["SIM_DEV_TOOLS"]:
        return jsonify({"error": "Công cụ thử đang tắt"}), 403
    from app import model_detector
    try:
        detector = model_detector(current_app._get_current_object())
    except DetectorUnavailable as e:
        return jsonify({"error": f"Bộ nhận diện chưa sẵn sàng: {e}"}), 503
    try:
        if "file" in request.files:
            image = Image.open(io.BytesIO(request.files["file"].read())).convert("RGB")
            hints = []
        else:
            data = request.get_json(silent=True) or {}
            image = decode_data_url(data["image"])
            hints = data.get("hints", [])
    except (KeyError, UnidentifiedImageError, ValueError, OSError, Image.DecompressionBombError):
        return jsonify({"error": "Ảnh không hợp lệ"}), 400
    conf = request.args.get("conf", type=float)
    if conf is not None and getattr(detector, "uses_image", False):
        imgsz = request.args.get("imgsz", type=int)
        dets = detector.detect(Frame(image, hints), conf_bottle_can=conf, conf_other=conf,
                               imgsz=imgsz and max(320, min(imgsz, 1920)))
    else:
        dets = detector.detect(Frame(image, hints))
    return jsonify({"width": image.width, "height": image.height, "detections": [d.to_dict() for d in dets]})
