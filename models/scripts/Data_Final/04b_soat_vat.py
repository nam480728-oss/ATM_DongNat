"""Bước 4b: cho CLIP xem lại từng vật ĐÃ CẮT (trên nền gỗ sáng); miếng cắt nham nhở, không còn nhận ra thì bỏ."""
import collections
import importlib

import clip
import torch
from PIL import Image

from chung import *

V = doc_jsonl(TAM / "vat.jsonl"); Z = np.load(TAM / "clip.npz"); nhom, T = Z["nhom"], Z["chu"]
m, pre = clip.load("ViT-L/14", device="cuda", download_root=str(TOOLS / "clip"))


def anh(v):
    q = cv2.imdecode(np.fromfile(v["file"], np.uint8), -1); a = q[:, :, 3:] / 255.; h, w = q.shape[:2]; s = max(h, w)
    n = np.full((s, s, 3), (165, 180, 182), np.float32); y, x = (s - h) // 2, (s - w) // 2; n[y:y + h, x:x + w] = n[y:y + h, x:x + w] * (1 - a) + q[:, :, :3] * a
    return pre(Image.fromarray(n[:, :, ::-1].astype(np.uint8)))


F = []
with torch.no_grad(), torch.autocast("cuda"):
    for i in range(0, len(V), 64):
        f = m.encode_image(torch.stack([anh(v) for v in V[i:i + 64]]).cuda()).float(); F.append((f / f.norm(dim=1, keepdim=True)).cpu().numpy())
F = np.concatenate(F); s = 100 * F @ T.T; s = np.exp(s - s.max(1, keepdims=True)); s /= s.sum(1, keepdims=True)
p = np.stack([s[:, nhom == "pet"].sum(1), s[:, nhom == "lon"].sum(1), s[:, ~np.isin(nhom, ["pet", "lon"])].sum(1)], 1)
d = collections.Counter(); R3 = {b["k"]: (b, r) for r in doc_jsonl(TAM / "b3.jsonl") for b in r["box"]}
for v, q in zip(V, p):
    v["diem"] = round(float(q[v["nhan"]]), 2); v.pop("bo", None); c = v["nhan"]
    if v["src"] == "khay": continue
    b, r = R3[v["k"]]
    if b["nhan"] != c or r.get("bo"): v["bo"] = "nhãn đã sửa"
    elif c != O and v["diem"] < (.12 if v["src"] in ("c7", "dw") else .3): v["bo"] = "không còn nhận ra"
    elif c == O and (v["diem"] < .45 or v["goc"] == "warp:cans" or v["goc"].startswith("warp:bottle") and not any(k in v["goc"] for k in ("milk", "oil"))): v["bo"] = "dễ nhầm chai/lon"
    elif c == O and v["w"] * v["h"] < 9000: v["bo"] = "quá nhỏ"
    d[(v["split"], CLASSES[c], v.get("bo", "giữ"))] += 1
ghi_jsonl(TAM / "vat.jsonl", V)
for k in sorted(d): print(k, d[k])
