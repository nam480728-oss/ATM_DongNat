"""Bước 6: bỏ ảnh trùng, chia tập cho nguồn mới, cân bằng 3 nhãn rồi ghi ra models/data_final (ảnh cạnh dài 640)."""
import collections
import csv
import random
import shutil
import zlib
from concurrent.futures import ThreadPoolExecutor

from chung import *

rng = random.Random(42)
TRAN_O_LOAI = .15            # không loại nào quá 15% nhãn other
O_MUC_TIEU = .29             # other chiếm khoảng 29% số box train
LAP_KHAY = 5                 # ảnh khay thật được lặp 5 lần (mỗi lần đổi sáng/lật/phóng)
LOAI = {"Glass": "thủy tinh", "glass": "thủy tinh", "Organic": "thực phẩm", "biological": "thực phẩm", "Cardboard": "giấy bìa", "cardboard": "giấy bìa",
        "paper": "giấy bìa", "Paper": "giấy bìa", "Printing": "giấy bìa", "carton": "giấy bìa", "bag": "túi nhựa", "film": "túi nhựa", "wrapper": "túi nhựa",
        "Container for": "chai gia dụng", "HDPEM": "can sữa HDPE", "cup": "ly cốc", "Cup": "ly cốc", "Tin": "hộp thiếc", "Food Can": "hộp thiếc", "g12:metal": "kim loại khác",
        "battery": "pin", "clothes": "quần áo", "Textile": "quần áo", "shoes": "giày", "oi:metal_candidate": "đồ vật (Open Images)", "oi:plastic_candidate": "đồ vật (Open Images)",
        "oi:": "đồ vật (Open Images)", "coco": "đồ vật (COCO)", "rf:": "đồ vật bàn/bếp", "g12:plastic": "đồ nhựa khác", "detergent": "chai gia dụng", "milk": "can sữa HDPE",
        "khay:xit": "chai gia dụng", "khay:": "đồ bạn chụp"}


def loai(g): return next((v for k, v in LOAI.items() if k in g), "khác")


# ---------- 1. ảnh thật ----------
R0 = doc_jsonl(TAM / "b3.jsonl"); Z = np.load(TAM / "clip.npz")["anh"].astype(np.float32)
for i, r in enumerate(R0): r["i"] = i
R = [r for r in R0 if r["src"] != "warp" and not r.get("bo")]
bo = collections.Counter()
THIEU = {r["id"] for r in doc_jsonl(TAM / "thieu.jsonl")}
DONG = {18410, 18411, 5846, 6177, 5912, 23289, 6150, 18928, 6106}; LE = {22414, 10750, 10841, 22745, 5963}    # xem bằng mắt


def dong(r):
    """Box chai gần kín ảnh mà thật ra là cả đống chai."""
    return any(b["k"] in DONG or b["nhan"] == P and b["k"] not in LE and (b["chum"] > .3 or b["chum"] > .1 and (b["b"][2] - b["b"][0]) * (b["b"][3] - b["b"][1]) > .5) and r["src"] in ("yw", "rf", "g12") for b in r["box"])


n = len(R); R = [r for r in R if r["id"] not in THIEU]; bo["nhãn gốc thiếu (có chai/lon chưa khoanh)"] = n - len(R)
n = len(R); R = [r for r in R if not dong(r)]; bo["một box chứa cả đống chai"] = n - len(R)
# lon/chai quá nhỏ (<14 px khi ảnh 640) -> bỏ cả ảnh mới; ảnh cũ đã xử lý từ trước


def gan(A, B, nguong):
    """Với mỗi ảnh A: độ giống lớn nhất và ảnh giống nhất trong B."""
    import torch
    a, b = torch.tensor(Z[A]).cuda(), torch.tensor(Z[B]).cuda(); v, k = [], []
    for c in a.split(2000):
        s = (c @ b.T).max(1); v.append(s.values); k.append(s.indices)
    return torch.cat(v).cpu().numpy(), torch.cat(k).cpu().numpy()


cu = [r for r in R if r["src"] not in ("yw", "c7") and not (r["src"] == "dw" and r["box"] and r["box"][0]["cu"] < 0)]
moi = [r for r in R if r["src"] == "yw"] + [r for r in R if r["src"] == "dw" and r["box"] and r["box"][0]["cu"] < 0]
v, _ = gan([r["i"] for r in moi], [r["i"] for r in cu], .95)
giu = [r for r, s in zip(moi, v) if s < (.955 if r["src"] == "yw" else .985)]; bo["trùng ảnh cũ"] += len(moi) - len(giu); moi = giu
# trùng trong chính nhóm mới
import torch
X = torch.tensor(Z[[r["i"] for r in moi]]).cuda(); loai_bo = set(); nhom = list(range(len(moi)))
for a in range(0, len(moi), 1000):
    S = X[a:a + 1000] @ X.T
    for p, q in zip(*[t.tolist() for t in torch.where(S > .90)]):
        p += a
        if q > p:
            if S[p - a, q] > .97: loai_bo.add(q)
            x, y = nhom[p], nhom[q]
            if x != y: nhom = [x if n == y else n for n in nhom] if False else nhom; nhom[q] = min(x, y)
for n, r in enumerate(moi): r["nhom"] = f"moi{nhom[n]}"
bo["trùng trong nguồn mới"] += len(loai_bo); moi = [r for n, r in enumerate(moi) if n not in loai_bo]
# ảnh có vật đã cắt để ghép cho train thì cả nhóm phải nằm ở train (không để val/test lộ vật đã học)
da_cat = {v["id"] for v in doc_jsonl(TAM / "vat.jsonl") if v["split"] == "train" and not v.get("bo")}; nhom_tr = {r["nhom"] for r in moi if r["id"] in da_cat}
for r in moi:
    if r["src"] == "yw" and r["nhom"] not in nhom_tr:
        h = zlib.crc32(r["nhom"].encode()) % 100; r["split"] = "val" if h < 9 else "test" if h < 14 else "train"
# 7-classes: mọi ảnh chụp cùng một góc bàn, cùng ít món -> chỉ dùng cho train, lấy một phần
c7a = sorted([r for r in R if r["src"] == "c7"], key=lambda r: zlib.crc32(r["id"].encode())); c7, dem = [], collections.Counter()
for r in c7a:
    c = r["box"][0]["nhan"] if r["box"] else 9; r["split"] = "train"
    if dem[c] < (540 if c != O else 200): dem[c] += 1; c7.append(r)
# không để ảnh train quá giống ảnh val/test
T = cu + moi + c7; VT = [r["i"] for r in T if r["split"] != "train"]; tr = [r for r in T if r["split"] == "train"]
v, _ = gan([r["i"] for r in tr], VT, .98); xau = {r["i"] for r, s in zip(tr, v) if s > .985}; bo["train giống hệt val/test"] += len(xau); T = [r for r in T if r["i"] not in xau]

# trùng từng điểm ảnh (cùng một ảnh nằm ở 2 nguồn khác tên): giữ bản val/test, bỏ bản train; trong train giữ 1 bản
def nho(r):
    im = doc(r["file"]); v = cv2.resize(im, (16, 16), interpolation=cv2.INTER_AREA).astype(np.float32).ravel(); v -= v.mean()
    return v / (np.linalg.norm(v) + 1e-6), max(im.shape[:2]) / min(im.shape[:2])


T.sort(key=lambda r: {"test": 0, "val": 1, "train": 2}[r["split"]])
with ThreadPoolExecutor(8) as ex: kq = list(ex.map(nho, T))
X = torch.tensor(np.stack([k[0] for k in kq])).cuda(); xau = {n for n, k in enumerate(kq) if k[1] > 5}; bo["ảnh quá dài hẹp"] = len(xau)
for a in range(0, len(T), 1000):
    for p, q in zip(*[t.tolist() for t in torch.where(X[a:a + 1000] @ X.T > .9945)]):
        if q > p + a and p + a not in xau: xau.add(q)
bo["trùng từng điểm ảnh"] = len(xau) - bo["ảnh quá dài hẹp"]; T = [r for n, r in enumerate(T) if n not in xau]

# ---------- 2. ảnh ghép ----------
G = [r for s in ("train", "val", "test") for r in doc_jsonl(TAM / "ghep" / s / "ds.jsonl")]
kho = {Path(v["file"]).name: v["goc"] for v in doc_jsonl(TAM / "vat.jsonl")}

for r in G:
    for b, f in zip(r["box"], r["vat"]): b["goc"] = kho[f]

# ---------- 3. cân bằng train ----------
tr = [r for r in T if r["split"] == "train"]; conlai = [r for r in T if r["split"] != "train"]


def dem_box(L): return collections.Counter(b["nhan"] for r in L for b in r["box"])


def can(L, ghep, o_dich):
    """Bỏ bớt ảnh CHỈ có other (bỏ cả ảnh) theo loại đông nhất trước, tới khi other đạt tỉ lệ."""
    d = dem_box(L + ghep); muc = int(o_dich * (d[P] + d[M]) / (1 - o_dich)); L = list(L)
    lo = collections.defaultdict(list); n = collections.Counter(loai(b["goc"]) for r in L + ghep for b in r["box"] if b["nhan"] == O)
    for r in L:
        if r["box"] and all(b["nhan"] == O for b in r["box"]):
            lo[collections.Counter(loai(b["goc"]) for b in r["box"]).most_common(1)[0][0]].append(r)
    for x in lo.values(): x.sort(key=lambda r: (len(r["box"]) < 4, zlib.crc32(r["id"].encode())), reverse=True)   # ảnh quá đông vật bỏ trước
    o, xoa = d[O], set()
    while o > muc:
        k = max((k for k in lo if lo[k]), key=lambda k: n[k], default=None)
        if k is None: break
        r = lo[k].pop(); xoa.add(r["id"]); o -= len(r["box"]); n[k] -= len(r["box"])
    for k in list(lo):      # loại nào vẫn quá mức trần thì bỏ thêm ảnh chỉ có loại đó
        while lo[k] and n[k] > (TRAN_O_LOAI - .003) * o:
            r = lo[k].pop(); xoa.add(r["id"]); o -= len(r["box"]); n[k] -= len(r["box"])
    return [r for r in L if r["id"] not in xoa], len(xoa)


tr, x = can(tr, [r for r in G if r["split"] == "train"], O_MUC_TIEU); bo["ảnh chỉ có other (cân bằng train)"] = x
# loại other còn quá trần (nằm trong ảnh ghép): bỏ bớt ảnh ghép nhiều vật loại đó nhất
lo = collections.Counter(loai(b["goc"]) for r in tr + [g for g in G if g["split"] == "train"] for b in r["box"] if b["nhan"] == O)
for k, v in list(lo.items()):
    s = sum(lo.values()); cat = set()
    for g in sorted((g for g in G if g["split"] == "train"), key=lambda g: (-sum(loai(b["goc"]) == k and b["nhan"] == O for b in g["box"]), zlib.crc32(g["id"].encode()))):
        if v <= (TRAN_O_LOAI - .003) * s: break
        u = [loai(b["goc"]) for b in g["box"] if b["nhan"] == O]; v -= u.count(k); s -= len(u); cat.add(g["id"])
    if cat: G = [g for g in G if g["id"] not in cat]; bo[f"ảnh ghép bỏ vì quá nhiều {k}"] = len(cat)
for s in ("val", "test"):
    a = [r for r in conlai if r["split"] == s]; a, x = can(a, [r for r in G if r["split"] == s], .33); bo[f"ảnh chỉ có other (cân bằng {s})"] = x
    conlai = [r for r in conlai if r["split"] != s] + a

# ---------- 4. ghi ra ----------
for d in ("images", "labels", "khay_that", "unseen_test"): shutil.rmtree(OUT / d, ignore_errors=True)
CT = []


def luu(r, im=None, i=None, thu=None):
    i = i or r["id"].replace(" ", "_"); s = thu or r["split"]; im = doc(r["file"]) if im is None else im
    k = 640 / max(im.shape[:2]); im = cv2.resize(im, (round(im.shape[1] * k), round(im.shape[0] * k)), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC) if k != 1 else im
    goc = OUT if not thu else OUT / thu
    f = (goc / "images" / s if not thu else goc / "images") / (i + ".jpg"); l = (goc / "labels" / s if not thu else goc / "labels") / (i + ".txt")
    ghi(f, im, 92); l.parent.mkdir(parents=True, exist_ok=True)
    l.write_text("".join(f"{b['nhan']} {(b['b'][0] + b['b'][2]) / 2:.6f} {(b['b'][1] + b['b'][3]) / 2:.6f} {b['b'][2] - b['b'][0]:.6f} {b['b'][3] - b['b'][1]:.6f}\n" for b in r["box"]), encoding="utf-8")
    d = dem_box([r]); return dict(split=s, id=i, src=r["src"], group=r["nhom"], n_plastic=d[P], n_metal=d[M], n_other=d[O], loai_other="|".join(sorted({loai(b.get("goc", "")) for b in r["box"] if b["nhan"] == O})))


with ThreadPoolExecutor(8) as ex: CT += ex.map(luu, tr + conlai + G)

# ảnh khay bạn chụp: T -> train (lặp 5), C -> khay_that (chỉ để chấm), khay trống -> ảnh nền
import pickle
K = pickle.load(open(TAM / "khay_box.pkl", "rb")); fs = {p.name[:5]: p for p in [*(CHUP / "train").rglob("*.jpg"), *(CHUP / "cham").rglob("*.jpg")]}


def bien(im, bx, n):
    """Biến đổi nhẹ để 5 bản không giống hệt nhau."""
    g = random.Random(n)
    if n % 5 == 0: return im, bx
    fx, fy = g.random() < .5, g.random() < .5
    if fx: im = im[:, ::-1]; bx = [(c, [1 - b[2], b[1], 1 - b[0], b[3]]) for c, b in bx]
    if fy: im = im[::-1]; bx = [(c, [b[0], 1 - b[3], b[2], 1 - b[1]]) for c, b in bx]
    return np.clip((im.astype(np.float32) * g.uniform(.75, 1.2) + g.uniform(-8, 8)) * [g.uniform(.96, 1.04) for _ in range(3)], 0, 255).astype(np.uint8), bx


n = 0
for k, bx in sorted(K.items()):
    im = doc(fs[k]); h, w = im.shape[:2]; bx = [(c, [b[0] / w, b[1] / h, b[2] / w, b[3] / h]) for c, b in bx]
    if k[0] == "C":
        if k == "C4_05": continue       # có bàn tay che một phần
        CT.append(luu(dict(id=k, src="khay", nhom=k, box=[dict(nhan=c, b=b, goc="khay:") for c, b in bx]), im, "khay_" + k, "khay_that")); continue
    for j in range(LAP_KHAY):
        q, b2 = bien(im, bx, n); n += 1
        CT.append(luu(dict(id=k, src="khay", split="train", nhom=k, box=[dict(nhan=c, b=b, goc="khay:") for c, b in b2]), q, f"khay_{k}_{j}"))
TR = [p for p in sorted((CHUP / "khay_trong").rglob("*.jpg")) if not p.name.startswith(("K4_03", "T2_01"))]
for m, p in enumerate(TR):
    for j in range(LAP_KHAY):
        q, _ = bien(doc(p), [], n); n += 1
        CT.append(luu(dict(id=p.name[:5], src="khay", split="train", nhom=p.name[:5], box=[]), q, f"khay_trong_{p.name[:5]}_{j}"))
import importlib
for m, (i, im) in enumerate(importlib.import_module("05_ghep").nen_khac("train", 100)):     # mặt bàn/mặt sàn không có vật
    CT.append(luu(dict(id=f"nen_{m:03d}", src="nen", split="train", nhom=f"nen_{m}", box=[]), im))
# vật lạ (giữ để chấm, không thuộc tập nào)
for p in sorted((OLD / "unseen_test/images").rglob("*.jpg")):
    im = doc(p); k = min(1, 640 / max(im.shape[:2])); ghi(OUT / "unseen_test/images" / p.name, cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA))
shutil.copyfile(OLD / "unseen_test/danh_sach.csv", OUT / "unseen_test/danh_sach.csv")
with open(OUT / "catalog.csv", "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, list(CT[0])); w.writeheader(); w.writerows(CT)
(OUT / "data.yaml").write_text("# ATM Đồng Nát - dữ liệu 3 nhãn theo quy ước mới (xem BAO_CAO.md)\npath: D:/ATM_Dong_Nat/models/data_final\ntrain: images/train\nval: images/val\ntest: images/test\nnc: 3\nnames:\n  0: plastic\n  1: metal\n  2: other\n", encoding="utf-8")
lo = collections.Counter(loai(b["goc"]) for r in tr + [g for g in G if g["split"] == "train"] for b in r["box"] if b["nhan"] == O)
json.dump(lo, open(TAM / "loai_other.json", "w", encoding="utf-8"), ensure_ascii=False)
json.dump(bo, open(TAM / "bo.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1); print(dict(bo))
