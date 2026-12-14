"""So nền khoang nạp (vật model không khoanh được)."""
from PIL import Image, ImageDraw

from app.detection import Detection
from app.detection.background import BackgroundCheck


def _scene(rects):
    img = Image.new("RGB", (640, 480), (43, 47, 51))
    g = ImageDraw.Draw(img)
    for r, color in rects:
        g.rectangle(r, fill=color)
    return img


def test_background_finds_object_model_missed():
    bg = BackgroundCheck()
    bg.learn([_scene([])])
    img = _scene([((100, 100, 220, 160), (200, 30, 30)), ((400, 250, 470, 330), (230, 220, 200))])
    seen = Detection("metal", "can", 0.95, (95, 95, 225, 165))
    unk = bg.unknown_objects(img, [seen])
    assert len(unk) == 1
    x1, y1, x2, y2 = unk[0].bbox
    assert abs(x1 - 400) < 12 and abs(y2 - 330) < 12
    assert unk[0].source == "background" and not unk[0].is_valid
    assert bg.unknown_objects(img, [seen, Detection("other", "other", 0.9, (395, 245, 475, 335))]) == []
    assert bg.unknown_objects(_scene([]), []) == []
