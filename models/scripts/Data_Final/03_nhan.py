"""Bước 3: gán lại nhãn theo quy ước mới. Kết quả _tam/b3.jsonl: mỗi box có nhan (0/1/2), chac (0..1), nghi (True = cần xem bằng mắt).

Cách làm: tên lớp gốc nào nói rõ thì dùng luôn (Drinking Waste, 7-classes, TACO...). Nguồn mơ hồ thì hỏi 2 "giám khảo" độc lập:
(a) CLIP so với câu mô tả, (b) bộ phân loại nhỏ học trên đặc trưng CLIP của các nguồn có tên lớp rõ. Hai bên đồng ý và chắc thì nhận, còn lại là "nghi".
"""
import collections
import zlib

import torch

from chung import *

torch.manual_seed(0)
R = doc_jsonl(TAM / "b1.jsonl"); Z = np.load(TAM / "clip.npz"); F = Z["box"].astype(np.float32); T = Z["chu"]; nhom = Z["nhom"]
B = [(i, j) for i, r in enumerate(R) for j in range(len(r["box"]))]
assert len(B) == len(F)
goc = [R[i]["box"][j]["goc"] for i, j in B]
cu = np.array([R[i]["box"][j]["cu"] for i, j in B])

CHAI = {"dw:PET", "c7:Large Plastic Bottle", "c7:Medium Plastic Bottle", "c7:Small Plastic Bottle", "taco:Clear plastic bottle", "yw:Plastic bottle"}
LON = {"dw:AluCan", "c7:Large Can", "c7:Medium Can", "c7:Small Can", "taco:Drink can", "yw:Aluminum can"}
MO_HO = {"g12:plastic", "g12:metal", "oi:metal_candidate", "oi:plastic_candidate", "rf:bottle-can-detector", "taco:?", "taco:Other plastic bottle",
         "dw:mix", "oi:other", "oi:hand", "coco:other", "coco:person_bg", "yw:Plastic shaker", "yw:Plastic can", "yw:Plastic canister",
         "warp:cans", "warp:bottle-yogurt", "yw:Unknown plastic", "yw:Liquid", "yw:Combined plastic", "yw:Scrap metal", "yw:Aluminum caps",
         "taco:Unlabeled litter", "rf:tin-and-aluminum-cans", "taco:Scrap metal"}
WARP_CHAI = ("warp:bottle-blue", "warp:bottle-transp", "warp:bottle-green", "warp:bottle-dark", "warp:bottle-multicolor")


def ro(g):
    if g in CHAI or g.startswith(WARP_CHAI) and "5l" not in g: return P
    if g in LON: return M
    return None if g in MO_HO else O


y = np.array([-1 if ro(g) is None else ro(g) for g in goc])
y[[g == "rf:bottle-can-detector" and c == P for g, c in zip(goc, cu)]] = P      # đã xem bằng mắt: "plastic bottle" của bộ này là chai nước
la_warp = np.array([g.startswith("warp") for g in goc])
# (a) CLIP với câu mô tả
s = 100 * F @ T.T; s = np.exp(s - s.max(1, keepdims=True)); s /= s.sum(1, keepdims=True)
za = np.stack([s[:, nhom == "pet"].sum(1), s[:, nhom == "lon"].sum(1), s[:, ~np.isin(nhom, ["pet", "lon"])].sum(1)], 1)
# (b) bộ phân loại tuyến tính, 5 phần: mỗi box được chấm bởi bộ học trên ảnh KHÁC
kh = np.array([zlib.crc32(R[i]["nhom"].encode()) % 5 for i, _ in B]); X = torch.tensor(F).cuda(); zb = np.zeros_like(za); Y = torch.tensor(y).cuda()
for k in range(5):
    tr = torch.tensor(np.where((y >= 0) & (kh != k) & ((~la_warp) | (np.arange(len(y)) % 5 == 0)))[0]).cuda(); w = torch.bincount(Y[tr], minlength=3).float(); w = w.sum() / w / 3
    L = torch.nn.Linear(X.shape[1], 3).cuda(); op = torch.optim.AdamW(L.parameters(), 1e-2, weight_decay=1e-3)
    for e in range(400):
        l = torch.nn.functional.cross_entropy(L(X[tr] * 10), Y[tr], weight=w); op.zero_grad(); l.backward(); op.step()
    te = np.where(kh == k)[0]
    with torch.no_grad(): zb[te] = L(X[te] * 10).softmax(1).cpu().numpy()
import clip
m, _ = clip.load("ViT-L/14", device="cuda", download_root=str(TOOLS / "clip"))
with torch.no_grad():
    q = m.encode_text(clip.tokenize(["a photo of one single bottle", "a photo of one crushed bottle", "a photo of one can", "a photo of a single object",
                                     "a huge pile of many plastic bottles", "a row of several bottles side by side", "a heap of garbage", "many cans stacked together", "a group of bottles"]).cuda()).float().cpu().numpy()
q /= np.linalg.norm(q, axis=1, keepdims=True); e = 100 * F @ q.T; e = np.exp(e - e.max(1, keepdims=True)); e /= e.sum(1, keepdims=True); chum = e[:, 4:].sum(1)
d = y >= 0
print("trên nhãn rõ: CLIP đúng", round((za.argmax(1) == y)[d].mean(), 3), "| bộ phân loại đúng", round((zb.argmax(1) == y)[d].mean(), 3))
tb = (za + zb) / 2; a, b = za.argmax(1), zb.argmax(1); chac = tb.max(1)
out = tb.argmax(1); out[d] = y[d]
nghi = np.where(d, (zb[np.arange(len(y)), out] < .10) & (za[np.arange(len(y)), out] < .10), (a != b) | (chac < .80))
c = collections.Counter()
for k, (i, j) in enumerate(B):
    R[i]["box"][j].update(nhan=int(out[k]), chac=round(float(tb[k, out[k]]), 3), nghi=bool(nghi[k]), k=k, chum=round(float(chum[k]), 2))
    c[(R[i]["src"], "nghi" if nghi[k] else CLASSES[out[k]])] += 1
ghi_jsonl(TAM / "b3.jsonl", R)
for q in sorted(c): print(q, c[q])
cc = collections.Counter(goc[k] for k in np.where(nghi)[0]); print(cc.most_common(60))
cc = collections.Counter((goc[k], CLASSES[cu[k]], CLASSES[out[k]]) for k in range(len(y)) if cu[k] >= 0 and out[k] != cu[k] and not nghi[k]); print("đổi nhãn:", cc.most_common(40))

# ---- áp kết quả xem bằng mắt, đánh dấu ảnh phải bỏ ----
J = json.load(open(HERE / "xem_tay.json", encoding="utf-8")); tay = {int(k): l for l in "PMOX" for k in J[l].split()}
dem = collections.Counter()
for r in R:
    for b in r["box"]:
        t = tay.get(b["k"])
        if t == "X": r["bo"] = "xem tay: không rõ"
        elif t: b["nhan"] = "PMO".index(t)
        if b["nghi"] or t: b["nghi"], b["tay"] = False, True
        if r["src"] in ("yw", "rf") and b["nhan"] != O and b["chum"] > .6: r["bo"] = "một box chứa cả chùm chai/lon"
    dem[(r["src"], r.get("bo", "giữ"))] += 1
ghi_jsonl(TAM / "b3.jsonl", R); print(dem)
