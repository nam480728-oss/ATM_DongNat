"""Đường dẫn và hàm dùng chung khi tạo bộ dữ liệu models/data_final (quy ước nhãn mới).

Nhãn: 0 plastic = CHỈ chai PET đựng nước uống; 1 metal = CHỈ lon nước ngọt/bia/nước tăng lực; 2 other = mọi vật còn lại.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

sys.stdout.reconfigure(encoding="utf-8")
HERE = Path(__file__).resolve().parent
MODELS = HERE.parents[1]
RAW = MODELS / "data"
OLD = MODELS / "data_da_xu_ly"
CHUP = MODELS / "data_tu_chup"
OUT = MODELS / "data_final"
TAM = MODELS / "_tam_data_final"          # file trung gian, xóa khi xong
TOOLS = MODELS / "tools"
CLASSES = ["plastic", "metal", "other"]
P, M, O = 0, 1, 2


def doc(p):
    return cv2.imdecode(np.fromfile(str(p), np.uint8), cv2.IMREAD_COLOR)


def ghi(p, im, q=92):
    p = Path(p)
    p.parent.mkdir(parents=True, exist_ok=True)
    cv2.imencode(p.suffix, im, [cv2.IMWRITE_JPEG_QUALITY, q] if p.suffix == ".jpg" else [])[1].tofile(str(p))


def doc_jsonl(p):
    return [json.loads(l) for l in open(p, encoding="utf-8")]


def ghi_jsonl(p, rows):
    Path(p).parent.mkdir(parents=True, exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")


def yolo2xyxy(v):
    x, y, w, h = v
    return [max(0., x - w / 2), max(0., y - h / 2), min(1., x + w / 2), min(1., y + h / 2)]


def iou(a, b):
    w = min(a[2], b[2]) - max(a[0], b[0]); h = min(a[3], b[3]) - max(a[1], b[1])
    if w <= 0 or h <= 0:
        return 0.
    i = w * h
    return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i)
