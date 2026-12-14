"""Bước 1: gom mọi ảnh có thể dùng thành một danh sách, kèm tên lớp GỐC của từng box (_tam/b1.jsonl).

- cu:    8.359 ảnh đã xử lý trước đây, giữ nguyên cách chia train/val/test (ảnh cỡ gốc trong _ghi_chep)
- dwx:   ảnh Drinking Waste PET + AluCan trước đây chưa dùng
- c7:    7-classes-bottles (Roboflow) — mỗi ảnh gốc lấy 1 bản, cắt bỏ viền đen
- yw:    yolo-waste-detection (Roboflow) — mỗi ảnh gốc lấy 1 bản, bỏ ảnh trùng Drinking Waste
- warp:  chỉ dùng để cắt vật (ảnh băng chuyền còn nhiều rác chưa được đánh nhãn nên không dùng cả ảnh)
"""
import collections
import csv
import json
from concurrent.futures import ThreadPoolExecutor

import yaml

from chung import *

IMG = TAM / "img"


def nhan(p):
    out = []
    for l in open(p, encoding="utf-8"):
        q = l.split()
        if not q:
            continue
        v = list(map(float, q[1:]))
        if len(v) > 4:
            xs, ys = v[0::2], v[1::2]
            b = [max(0., min(xs)), max(0., min(ys)), min(1., max(xs)), min(1., max(ys))]
        else:
            b = yolo2xyxy(v)
        if b[2] - b[0] > .004 and b[3] - b[1] > .004:
            out.append((int(q[0]), b))
    return out


def taco_goc():
    J = json.load(open(RAW / "taco/annotations.json", encoding="utf-8"))
    ten = {c["id"]: c["name"] for c in J["categories"]}
    im = {i["id"]: i for i in J["images"]}
    out = collections.defaultdict(list)
    for a in J["annotations"]:
        i = im[a["image_id"]]; x, y, w, h = a["bbox"]; W, H = i["width"], i["height"]
        out["taco__" + i["file_name"].rsplit(".", 1)[0].replace("/", "_")].append(
            (ten[a["category_id"]], [x / W, y / H, (x + w) / W, (y + h) / H]))
    return out


def cu():
    T, rows = taco_goc(), []
    for r in csv.DictReader(open(OLD / "catalog.csv", encoding="utf-8-sig")):
        lb = OLD / "labels" / r["split"] / (r["id"] + ".txt")
        im = OLD / "_ghi_chep/anh_goc_truoc_resize/images" / r["split"] / (r["id"] + ".jpg")
        if not lb.is_file():
            continue
        bx = []
        for c, b in nhan(lb):
            goc = r["group"]
            if r["src"] == "taco":
                g = max(T.get(r["id"], []), key=lambda t: iou(t[1], b), default=None)
                goc = "taco:" + (g[0] if g and iou(g[1], b) > .6 else "?")
            bx.append(dict(b=b, cu=c, goc=goc))
        rows.append(dict(id=r["id"], src=r["src"], split=r["split"], nhom=r["split_key"], file=str(im), box=bx))
    return rows


def dwx(co):
    D = RAW / "kaggle/drinking_waste/Images_of_Waste/YOLO_imgs"; ten = ["AluCan", "Glass", "HDPEM", "PET"]; rows = []
    for p in sorted([*D.glob("PET*.txt"), *D.glob("AluCan*.txt")]):
        i = "dw__" + p.stem.replace(",", "_")
        f = p.with_suffix(".jpg")
        if i in co or not f.is_file():
            continue
        rows.append(dict(id=i, src="dw", split="train", nhom=i, raw=str(f), file=str(IMG / (i + ".jpg")),
                         box=[dict(b=b, cu=-1, goc="dw:" + ten[c]) for c, b in nhan(p)]))

    def lam(r):
        im = doc(r["raw"])
        if im is None:
            return None
        from PIL import Image
        if Image.open(r["raw"]).getexif().get(274, 1) != 1:
            return None
        s = 1280 / max(im.shape[:2])
        ghi(r["file"], cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else im)
        return r
    with ThreadPoolExecutor(8) as ex:
        return [r for r in ex.map(lam, rows) if r]


def rf(thu_muc, tien_to):
    """Mỗi ảnh gốc có nhiều bản biến đổi: chọn bản ít viền đen nhất, cắt sát phần ảnh thật."""
    D = RAW / "them" / thu_muc; ten = yaml.safe_load(open(D / "data.yaml", encoding="utf-8"))["names"]
    G = collections.defaultdict(list)
    for p in sorted(D.glob("*/labels/*.txt")):
        G[p.name.split(".rf.")[0]].append(p)

    def lam(kv):
        k, ps = kv
        if tien_to == "yw" and any(s in k for s in ("AluCan", "HDPEM", "PET", "Glass")):
            return None
        tot = None
        for p in ps:
            im = doc(p.parents[1] / "images" / (p.stem + ".jpg"))
            nen = (im.max(2) < 46) if tien_to == "c7" else (im.max(2) < 8)
            hs, cs = np.where((~nen).mean(1) > .25)[0], np.where((~nen).mean(0) > .25)[0]
            if not len(hs) or not len(cs):
                continue
            y0, y1, x0, x1 = hs[0], hs[-1] + 1, cs[0], cs[-1] + 1
            # độ nghiêng: tỉ lệ góc đen còn lại trong vùng cắt
            g = nen[y0:y1, x0:x1]; e = max(4, min(g.shape) // 12)
            do = np.mean([g[:e, :e].mean(), g[:e, -e:].mean(), g[-e:, :e].mean(), g[-e:, -e:].mean()])
            if tot is None or do < tot[0]:
                tot = (do, p, im, (x0, y0, x1, y1))
        if tot is None:
            return None
        do, p, im, (x0, y0, x1, y1) = tot
        H, W = im.shape[:2]; bx = []
        for c, b in nhan(p):
            q = [(b[0] * W - x0) / (x1 - x0), (b[1] * H - y0) / (y1 - y0), (b[2] * W - x0) / (x1 - x0), (b[3] * H - y0) / (y1 - y0)]
            q = [min(1., max(0., v)) for v in q]
            if q[2] - q[0] > .01 and q[3] - q[1] > .01:
                bx.append(dict(b=q, cu=-1, goc=f"{tien_to}:{ten[c]}"))
        i = f"{tien_to}__" + k.replace("_jpg", "").replace(" ", "_")
        f = IMG / (i + ".jpg")
        ghi(f, im[y0:y1, x0:x1], 95)
        return dict(id=i, src=tien_to, split="train", nhom=i, file=str(f), box=bx, nghieng=round(float(do), 3))
    with ThreadPoolExecutor(8) as ex:
        return [r for r in ex.map(lam, sorted(G.items())) if r]


def warp():
    D = RAW / "them/warp/Warp-D"; ten = [l.strip() for l in open(D / "classes.txt") if l.strip()]
    return [dict(id="warp__" + p.stem, src="warp", split="train", nhom=p.stem, file=str(p.parents[1] / "images" / (p.stem + ".jpg")),
                 box=[dict(b=b, cu=-1, goc="warp:" + ten[c]) for c, b in nhan(p)]) for p in sorted(D.glob("train/labels/*.txt"))]


if __name__ == "__main__":
    R = cu(); R += dwx({r["id"] for r in R}); R += rf("7_classes_bottles", "c7") + rf("yolo_waste", "yw") + warp()
    R = [r for r in R if Path(r["file"]).is_file()]
    ghi_jsonl(TAM / "b1.jsonl", R)
    print(collections.Counter(r["src"] for r in R))
    print(collections.Counter(b["goc"] for r in R for b in r["box"]).most_common(150))
