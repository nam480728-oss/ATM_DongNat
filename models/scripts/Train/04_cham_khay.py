"""Chấm model trên ảnh khay: ảnh khay thật bạn chụp (data_final/khay_that) và ảnh ghép của tập test; so model mới với model cũ.

  python models/scripts/Train/04_cham_khay.py <tên lần train>            so <tên>/weights/best.pt với models/model/best.pt
  python models/scripts/Train/04_cham_khay.py <tên> --conf 0.6 --conf-other 0.3
Kết quả: in bảng + models/model/<tên>/danh_gia/KHAY.md và ảnh vẽ khung ở danh_gia/khay/.
"""
import argparse

import cv2
import numpy as np

from _chung import CLASSES, DATA_DIR, MODEL_DIR, run_dir

VI = ["chai", "lon", "vật khác"]
MAU = [(230, 120, 0), (0, 190, 0), (0, 0, 230)]


def iou(a, b):
    w, h = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
    if w <= 0 or h <= 0:
        return 0.0
    i = w * h
    return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i)


def tap():
    """Các nhóm ảnh: tên -> [(ảnh, nhãn)]."""
    def cap(I, T, mau):
        out = []
        for p in sorted(I.glob(mau)):
            bx = []
            for l in (T / (p.stem + ".txt")).read_text().splitlines():
                c, x, y, w, h = map(float, l.split())
                bx.append((int(c), [x - w / 2, y - h / 2, x + w / 2, y + h / 2]))
            out.append((p, bx))
        return out
    return {"Khay thật bạn chụp": cap(DATA_DIR / "khay_that/images", DATA_DIR / "khay_that/labels", "*.jpg"),
            "Khay trống thật": cap(DATA_DIR / "images/train", DATA_DIR / "labels/train", "khay_trong_*_0.jpg"),
            "Ảnh ghép (tập test)": cap(DATA_DIR / "images/test", DATA_DIR / "labels/test", "ghep_*.jpg")}


def cham(model, ds, conf, conf_o, ve=None):
    cm = np.zeros((4, 4), int)  # hàng: đúng là gì (3 = nền) ; cột: model nói gì (3 = bỏ sót)
    for p, gt in ds:
        im = cv2.imdecode(np.fromfile(str(p), np.uint8), 1); H, W = im.shape[:2]
        r = model.predict(im, imgsz=640, conf=min(conf, conf_o), device=0, verbose=False)[0].boxes
        ps = sorted([(int(c), float(s), [b[0] / W, b[1] / H, b[2] / W, b[3] / H]) for c, s, b in zip(r.cls.tolist(), r.conf.tolist(), r.xyxy.tolist())
                     if s >= (conf_o if int(c) == 2 else conf)], key=lambda t: -t[1])
        con = list(range(len(gt)))
        for c, s, b in ps:
            k = max(con, key=lambda i: iou(gt[i][1], b), default=None)
            if k is not None and iou(gt[k][1], b) >= .5:
                cm[gt[k][0], c] += 1; con.remove(k)
            else:
                cm[3, c] += 1
            if ve:
                q = [int(b[0] * W), int(b[1] * H), int(b[2] * W), int(b[3] * H)]
                cv2.rectangle(im, q[:2], q[2:], MAU[c], 2)
                cv2.putText(im, f"{CLASSES[c]} {s:.2f}", (q[0] + 2, max(14, q[1] - 4)), 0, .5, MAU[c], 2)
        for k in con:
            cm[gt[k][0], 3] += 1
        if ve:
            ve.mkdir(parents=True, exist_ok=True); cv2.imencode(".jpg", im)[1].tofile(str(ve / p.name))
    return cm


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ten"); ap.add_argument("--conf", type=float, default=.6); ap.add_argument("--conf-other", type=float, default=.3)
    a = ap.parse_args()
    from ultralytics import YOLO
    out = run_dir(a.ten) / "danh_gia"; out.mkdir(parents=True, exist_ok=True)
    M = {"Model cũ": MODEL_DIR / "best.pt", f"Model mới ({a.ten})": run_dir(a.ten) / "weights/best.pt"}
    L = [f"# Chấm trên khay - {a.ten}", "", f"Ngưỡng: chai/lon {a.conf}, vật khác {a.conf_other}. Đúng = khung trùng ≥ 50% và đúng nhãn.", ""]
    ds = tap()
    for ten, w in M.items():
        m = YOLO(str(w)); L += [f"## {ten}", "", "| Nhóm ảnh | Số ảnh | Chai đúng | Lon đúng | Vật khác đúng | Vật khác bị gọi là chai/lon | Khung thừa trên nền |", "|---|---|---|---|---|---|---|"]
        for g, d in ds.items():
            cm = cham(m, d, a.conf, a.conf_other, out / "khay" if "mới" in ten and g.startswith("Khay thật") else None)
            o = [f"{cm[c, c]}/{cm[c].sum()} ({100 * cm[c, c] / cm[c].sum():.0f}%)" if cm[c].sum() else "không có" for c in range(3)]
            nham = cm[2, 0] + cm[2, 1]
            L.append(f"| {g} | {len(d)} | {o[0]} | {o[1]} | {o[2]} | {nham}" + (f" ({100 * nham / cm[2].sum():.1f}%)" if cm[2].sum() else "") + f" | {cm[3].sum()} |")
        L.append("")
    L += ["Lưu ý: khay thật không có lon nào, và các món trong đó cũng có mặt trong tập train; chỉ ảnh chụp món mới mới cho kết quả trung thực."]
    (out / "KHAY.md").write_text("\n".join(L) + "\n", encoding="utf-8"); print("\n".join(L))


if __name__ == "__main__":
    main()
