"""Bước 3b: tìm chai/lon có trong ảnh nhưng KHÔNG được khoanh (nhãn gốc thiếu). Ghi _tam/thieu.jsonl; ảnh đó sẽ bị bỏ ở bước 6."""
from ultralytics import YOLO, YOLOWorld

from chung import *

R = [r for r in doc_jsonl(TAM / "b3.jsonl") if r["src"] not in ("warp", "c7") and not r.get("bo")]
wd = YOLOWorld(str(TOOLS / "yolov8x-worldv2.pt")); wd.set_classes(["plastic bottle", "bottle", "soda can", "beer can"])
cu = YOLO(str(MODELS / "model/best.pt")); out = []


def chua(b, B):
    """Box b đã được giải thích bởi một box nhãn nào đó chưa (trùng, nằm trong, hoặc trùm)."""
    s = (b[2] - b[0]) * (b[3] - b[1])
    for q in B:
        w = min(b[2], q[2]) - max(b[0], q[0]); h = min(b[3], q[3]) - max(b[1], q[1])
        if w > 0 and h > 0 and (iou(b, q) > .3 or w * h / s > .55): return False
    return s > .0015


for a in range(0, len(R), 16):
    L = R[a:a + 16]; ims = [doc(r["file"]) for r in L]
    kw = dict(imgsz=640, conf=.25, device=0, verbose=False, half=True, agnostic_nms=True)
    for r, p, q in zip(L, wd.predict(ims, **kw), cu.predict(ims, **kw)):
        B = [b["b"] for b in r["box"]]; th = []
        for k, (pp, ng) in enumerate(((p, .3), (q, .5))):
            for c, s, b in zip(pp.boxes.cls.tolist(), pp.boxes.conf.tolist(), pp.boxes.xyxyn.tolist()):
                if (k == 0 or int(c) < 2) and s >= ng and chua(b, B): th.append([["world", "cu"][k], int(c), round(s, 2), [round(v, 4) for v in b]])
        if th: out.append(dict(id=r["id"], src=r["src"], split=r["split"], file=r["file"], thieu=th))
    if a % 3200 == 0: print(a, len(R), len(out), flush=True)
ghi_jsonl(TAM / "thieu.jsonl", out)
import collections
print(len(out), collections.Counter(r["src"] for r in out), collections.Counter(len(r["thieu"]) for r in out))
