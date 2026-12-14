"""Bước 4: cắt vật ra khỏi nền bằng SAM 2 để ghép lên khay. Kết quả _tam/vat/<tập>/<nhãn>/*.png (ảnh RGBA) + _tam/vat.jsonl.

Vật của tập nào chỉ ghép cho tập đó (train không bao giờ thấy vật của val/test). Món bạn chụp: T* -> train, C* (phần chấm) không dùng.
"""
import collections
import pickle
import random

from ultralytics import SAM

from chung import *

SO = {"train": (1700, 1900, 1900), "val": (220, 220, 220), "test": (130, 130, 130)}   # số vật thử cắt (chai, lon, khác)


def mau_nen(im, al, d=.12):
    """Màu nền quanh vật (trung vị của vành đai bên ngoài) — dùng để ghép chai trong suốt."""
    k = max(5, int(d * max(al.shape))) | 1
    v = (cv2.dilate(al, np.ones((k, k), np.uint8)) > 0) & (cv2.dilate(al, np.ones((7, 7), np.uint8)) == 0)
    return (np.median(im[v], 0), im[v].std(0).mean()) if v.sum() > 50 else (np.array([128, 128, 128.]), 99.)


def cat(im, mask, ten, **kw):
    ys, xs = np.where(mask); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    p = 12; X0, Y0, X1, Y1 = max(0, x0 - p), max(0, y0 - p), min(im.shape[1], x1 + p), min(im.shape[0], y1 + p)
    al = mask[Y0:Y1, X0:X1].astype(np.uint8) * 255; q = im[Y0:Y1, X0:X1]
    nen, loang = mau_nen(q, al)
    f = TAM / "vat" / ten; ghi(f, np.dstack([q, al]))
    return dict(file=str(f), nen=[round(float(v), 1) for v in nen], loang=round(float(loang), 1), **kw)


def ung_vien():
    """Chọn box to, rõ, không bị mép ảnh cắt, nhãn chắc."""
    ds = collections.defaultdict(list)
    for r in doc_jsonl(TAM / "b3.jsonl"):
        if r["src"] in ("coco",) or r.get("bo"): continue
        for b in r["box"]:
            x0, y0, x1, y1 = b["b"]
            if b["nghi"] or b["chac"] < .6 or min(x0, y0, 1 - x1, 1 - y1) < .004: continue
            if any(o is not b and iou(o["b"], b["b"]) > .02 for o in r["box"]): continue
            ds[(r["split"], b["nhan"])].append((r, b))
    rng = random.Random(7); out = []
    for s, so in SO.items():
        for c in range(3):
            # chia đều theo lớp gốc để vật đa dạng
            g = collections.defaultdict(list)
            for t in ds[(s, c)]: g[t[1]["goc"]].append(t)
            for v in g.values(): rng.shuffle(v)
            lay, i = [], 0
            while len(lay) < so[c] and any(len(v) > i for v in g.values()):
                for v in g.values():
                    if len(v) > i: lay.append(v[i])
                i += 1
            out += [(s, c, *t) for t in lay[:so[c]]]
            print(s, CLASSES[c], "có", len(ds[(s, c)]), "-> thử", min(len(lay), so[c]), flush=True)
    return out


if __name__ == "__main__":
    m = SAM(str(TOOLS / "sam2.1_l.pt")); V = []; bo = collections.Counter()
    by = collections.defaultdict(list)
    for s, c, r, b in ung_vien(): by[r["file"]].append((s, c, r, b))
    for n, (f, ds) in enumerate(by.items()):
        im = doc(f); H, W = im.shape[:2]
        bx = [[b["b"][0] * W, b["b"][1] * H, b["b"][2] * W, b["b"][3] * H] for *_, b in ds]
        giu = [i for i, q in enumerate(bx) if max(q[2] - q[0], q[3] - q[1]) >= 110 and min(q[2] - q[0], q[3] - q[1]) >= 35]
        bo["nhỏ"] += len(bx) - len(giu)
        if not giu: continue
        kq = m(im, bboxes=[bx[i] for i in giu], verbose=False, half=True)[0]
        for i, M in zip(giu, kq.masks.data.cpu().numpy().astype(np.uint8)):
            s, c, r, b = ds[i]; q = bx[i]
            N, lb, st, _ = cv2.connectedComponentsWithStats(M)
            if N < 2: bo["rỗng"] += 1; continue
            k = 1 + int(np.argmax(st[1:, 4])); A = (lb == k).astype(np.uint8)
            kh = max(3, int(.01 * max(q[2] - q[0], q[3] - q[1]))) | 1   # làm mượt mép
            A = cv2.morphologyEx(cv2.morphologyEx(A, cv2.MORPH_CLOSE, np.ones((kh, kh), np.uint8)), cv2.MORPH_OPEN, np.ones((kh, kh), np.uint8))
            if not A.any(): bo["rỗng"] += 1; continue
            x, y, w, h = cv2.boundingRect(A); u = iou([x, y, x + w, y + h], q); day = A.sum() / (w * h); hull = cv2.contourArea(cv2.convexHull(np.argwhere(A)[:, ::-1].astype(np.int32)))
            if st[k, 4] < .9 * st[1:, 4].sum(): bo["vỡ mảnh"] += 1; continue
            if u < .86: bo["lệch box"] += 1; continue
            if c != O and (A.sum() / max(1, hull) < .86 or day < .33): bo["hình lạ"] += 1; continue
            if c == O and A.sum() / max(1, hull) < .6: bo["hình lạ"] += 1; continue
            t = f"{s}/{CLASSES[c]}/{r['id']}__{r['box'].index(b)}.png".replace(":", "_")
            V.append(cat(im, A, t, split=s, nhan=c, goc=b["goc"], src=r["src"], id=r["id"], k=b["k"], w=int(w), h=int(h)))
        if n % 500 == 0: print(n, len(by), len(V), dict(bo), flush=True)
    # món trên khay tự chụp (chỉ phần T = train)
    J = json.load(open(HERE / "khay_nhan.json", encoding="utf-8")); fs = {p.name[:5]: p for d in ("train", "cham") for p in (CHUP / d).rglob("*.jpg")}; BOX = {}
    for k, v in J.items():
        if k not in fs: continue
        im = doc(fs[k]); ms = m(im, bboxes=[[a * 4 for a in o[2:]] for o in v], verbose=False, half=True)[0].masks.data.cpu().numpy().astype(np.uint8)
        for j, (o, M) in enumerate(zip(v, ms)):
            N, lb, st, _ = cv2.connectedComponentsWithStats(M); A = np.isin(lb, [i for i in range(1, N) if st[i, 4] > .05 * st[1:, 4].max()]).astype(np.uint8)
            x, y, w, h = cv2.boundingRect(A); BOX.setdefault(k, []).append((o[0], [x, y, x + w, y + h]))
            if k[0] == "C" or k in ("T8_02", "T8_03"): continue    # phần chấm không dùng để ghép; T8_02/03 hai món đè nhau
            V.append(cat(im, A, f"train/{CLASSES[o[0]]}/khay__{k}_{j}.png", split="train", nhan=o[0], goc="khay:" + o[1], src="khay", id=k, k=-1, w=int(w), h=int(h)))
    pickle.dump(BOX, open(TAM / "khay_box.pkl", "wb")); ghi_jsonl(TAM / "vat.jsonl", V)
    print("xong", len(V), dict(bo), collections.Counter((v["split"], CLASSES[v["nhan"]]) for v in V))
