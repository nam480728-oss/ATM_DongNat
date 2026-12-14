"""Bước 7: tự kiểm tra models/data_final và viết BAO_CAO.md. Thoát mã 1 nếu có lỗi nặng."""
import collections
import csv

import torch

from chung import *

L, loi = [], 0
cat = list(csv.DictReader(open(OUT / "catalog.csv", encoding="utf-8"))); by = {(r["split"], r["id"]): r for r in cat}


def kt(ok, ten, ct=""):
    global loi
    loi += not ok; L.append(f"| {ten} | {'ĐẠT' if ok else 'CHƯA ĐẠT'} | {ct} |"); print("OK " if ok else "LỖI", ten, ct)


D = {}; hong, sai = [], []
for s in ("train", "val", "test", "khay_that"):
    I, T = (OUT / "khay_that/images", OUT / "khay_that/labels") if s == "khay_that" else (OUT / "images" / s, OUT / "labels" / s)
    a, b = {p.stem for p in I.glob("*")}, {p.stem for p in T.glob("*.txt")}
    if a != b: sai.append((s, len(a ^ b)))
    if a != {r["id"] for r in cat if r["split"] == s}: sai.append((s, "catalog lệch"))
    for p in sorted(I.glob("*")):
        im = doc(p)
        if im is None or max(im.shape[:2]) != 640 or min(im.shape[:2]) < 64: hong.append((p.name, None if im is None else im.shape))
        bx = [l.split() for l in open(T / (p.stem + ".txt"), encoding="utf-8")]
        for q in bx:
            x, y, w, h = map(float, q[1:])
            if len(q) != 5 or int(q[0]) not in (0, 1, 2) or w <= 0 or h <= 0 or x - w / 2 < -1e-4 or y - h / 2 < -1e-4 or x + w / 2 > 1.0001 or y + h / 2 > 1.0001: sai.append((p.name, q))
        D[(s, p.stem)] = bx
n = {s: collections.Counter() for s in ("train", "val", "test", "khay_that")}
for (s, i), bx in D.items():
    n[s]["anh"] += 1; n[s]["nen"] += not bx; n[s]["nhieu"] += len(bx) >= 2
    for q in bx: n[s][int(q[0])] += 1
kt(not hong, "Mọi ảnh mở được, cạnh dài 640 px", f"lỗi {len(hong)} {hong[:3]}")
kt(not sai, "Mỗi ảnh có đúng 1 file nhãn, nhãn đúng định dạng, box nằm trong ảnh, khớp catalog", f"lỗi {len(sai)} {sai[:3]}")
t = n["train"]; tong = t[0] + t[1] + t[2]; p, m, o = (100 * t[k] / tong for k in range(3))
kt(33 <= p <= 39 and 33 <= m <= 39, "Chai và lon mỗi loại khoảng 35-37% (cho phép 33-39)", f"chai {p:.1f}%, lon {m:.1f}%")
kt(abs(t[0] - t[1]) / max(t[0], t[1]) <= .10, "Chai và lon lệch nhau ≤ 10%", f"{t[0]:,} và {t[1]:,}")
kt(25 <= o <= 30.5 and t[2] < min(t[0], t[1]), "Vật khác 26-30%, ít hơn chai và ít hơn lon", f"{o:.1f}% ({t[2]:,})")
kt(t["nhieu"] / t["anh"] >= .40, "≥ 40% ảnh train có từ 2 vật", f"{100 * t['nhieu'] / t['anh']:.1f}%")
import pickle
lo = json.load(open(TAM / "loai_other.json", encoding="utf-8")); s0 = sum(lo.values()); k0 = max(lo, key=lo.get)
kt(lo[k0] / s0 <= .15, "Không loại nào quá 15% nhãn other (train)", "; ".join(f"{k} {100 * v / s0:.0f}%" for k, v in sorted(lo.items(), key=lambda x: -x[1])))
kh = sum(1 for r in cat if r["split"] == "train" and r["src"] == "khay")
kt(1.8 <= 100 * kh / t["anh"] <= 4.5, "Ảnh khay thật ×5 khoảng 3%, có khay trống", f"{kh} ảnh = {100 * kh / t['anh']:.1f}%, ảnh không vật {t['nen']}")
g = {s: {r["group"] for r in cat if r["split"] == s} for s in n}
kt(not (g["train"] & g["val"] or g["train"] & g["test"] or g["val"] & g["test"]), "Không nhóm ảnh nào nằm ở 2 tập", "")
# trùng ảnh giữa các tập: so ảnh thu nhỏ 16x16
V = {s: [] for s in ("train", "val", "test")}; ten = {s: [] for s in V}
for (s, i) in D:
    if s in V:
        v = cv2.resize(doc(OUT / "images" / s / (i + ".jpg")), (16, 16), interpolation=cv2.INTER_AREA).astype(np.float32).ravel(); v -= v.mean(); V[s].append(v / (np.linalg.norm(v) + 1e-6)); ten[s].append(i)
V = {s: torch.tensor(np.stack(v)).cuda() for s, v in V.items()}; tr = []
for a, b in (("val", "train"), ("test", "train"), ("test", "val")):
    s = V[a] @ V[b].T; v, k = s.max(1)
    tr += [(a, ten[a][i], b, ten[b][int(k[i])], round(float(v[i]), 4)) for i in torch.where(v > .995)[0].tolist() if not ten[a][i].startswith("ghep")]
ghi_jsonl(TAM / "trung.jsonl", [list(x) for x in tr])
kt(len(tr) == 0, "Không ảnh nào trùng giữa train, val, test", f"{len(tr)} cặp {tr[:2]}")
vt = [json.loads(l) for s in ("train", "val", "test") for l in open(TAM / "ghep" / s / "ds.jsonl", encoding="utf-8")]; vs = collections.defaultdict(set)
for r in vt: [vs[f].add(r["split"]) for f in r["vat"]]
kt(all(len(x) == 1 for x in vs.values()), "Vật ghép của val/test không có trong train", f"{len(vs):,} vật cắt")
dm = collections.Counter(f for r in vt for f in r["vat"] if r["split"] == "train"); thuong = [v for k, v in dm.items() if not k.startswith("khay__")]
kt(np.mean(thuong) <= 15, "Mỗi vật cắt dùng trung bình ≤ 15 lần", f"trung bình {np.mean(thuong):.1f}, nhiều nhất {max(thuong)}; món chụp trên khay của bạn nhiều nhất {max([v for k, v in dm.items() if k.startswith('khay__')] or [0])}")
src = collections.defaultdict(collections.Counter)
for r in cat:
    if r["split"] in n: src[r["src"]][r["split"]] += 1; src[r["src"]]["P"] += int(r["n_plastic"]); src[r["src"]]["M"] += int(r["n_metal"]); src[r["src"]]["O"] += int(r["n_other"])
TEN = dict(ghep="Ảnh ghép vật lên khay", khay="Ảnh khay bạn chụp", nen="Mặt bàn/sàn không có vật", dw="Drinking Waste (Kaggle)", c7="7-classes bottles (Roboflow)", yw="YOLO Waste Detection (Roboflow)", g12="Garbage 12 (Kaggle)", oi="Open Images", taco="TACO", rf="bottle-can-detector (Roboflow)", coco="COCO")
B = ["# Dữ liệu train mới: models/data_final", "", "Quy ước nhãn: `0 plastic` = chỉ chai PET đựng nước uống; `1 metal` = chỉ lon nước ngọt/bia/nước tăng lực; `2 other` = mọi vật còn lại.", "",
     "## Số lượng", "", "| Tập | Ảnh | Chai | Lon | Vật khác | Ảnh không vật | Ảnh ≥ 2 vật |", "|---|---|---|---|---|---|---|"]
for s, ts in (("train", "Train"), ("val", "Val"), ("test", "Test"), ("khay_that", "Khay thật (ảnh CHẤM của bạn)")):
    q = n[s]; B.append(f"| {ts} | {q['anh']:,} | {q[0]:,} | {q[1]:,} | {q[2]:,} | {q['nen']:,} | {q['nhieu']:,} |")
B += ["", f"Tỉ lệ box train: chai {p:.1f}%, lon {m:.1f}%, vật khác {o:.1f}%.", "", "## Theo nguồn", "", "| Nguồn | Train | Val | Test | Box chai | Box lon | Box khác |", "|---|---|---|---|---|---|---|"]
B += [f"| {TEN.get(s, s)} | {c['train']:,} | {c['val']:,} | {c['test']:,} | {c['P']:,} | {c['M']:,} | {c['O']:,} |" for s, c in sorted(src.items(), key=lambda x: -x[1]["train"])]
B += ["", "## Kiểm tra", "", "| Việc | Kết quả | Chi tiết |", "|---|---|---|", *L, "", "## Cần nhớ", "",
      "- Không có lon thật nào được chụp trên khay: lon trên khay đều là ảnh ghép. Cần chụp lon thật để chấm lon trước khi tin kết quả.",
      "- `khay_that/` dùng lại đúng các món đã có trong train (chai Coca, Dasani, gói khăn giấy, chai xịt) nên điểm ở đây cao hơn thực tế.",
      "- `unseen_test/`: 600 ảnh vật lạ để kiểm tra model không gọi nhầm thành chai/lon.", "- Tạo lại bằng các script trong `models/scripts/Data_Final/` (cần dữ liệu gốc)."]
(OUT / "BAO_CAO.md").write_text("\n".join(B) + "\n", encoding="utf-8")
print("\n".join(B[4:30])); print("SỐ LỖI:", loi); sys.exit(loi > 0)
