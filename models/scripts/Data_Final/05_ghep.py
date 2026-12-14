"""Bước 5: ghép vật đã cắt lên ảnh khay trống. python 05_ghep.py <tập> <số ảnh> [thư mục ra]

Mỗi ảnh 2-10 vật, không đè nhau (box có thể chạm nhau như ngoài thật), xoay 0-360 độ rồi mới tính box,
có bóng đổ, sáng/tối, hơi mờ, nhiễu hạt. Chai trong suốt được ghép để vân khay bên dưới lộ qua thân chai.
"""
import collections
import random

from chung import *

W, H = 1280, 720
CM = 47 / 1920 * W            # 1 cm thật trên khay = bao nhiêu pixel (đo từ chai Dasani 510 ml trong ảnh bạn chụp)
TRONG_SO = {"train": .78, "val": .85, "test": .85}   # phần ảnh dùng nền khay của bạn, còn lại là mặt bàn/sàn khác
TI_LE = (.36, .38, .26)       # chai, lon, khác


def xoa_logo(im):
    """Xóa dấu Iriun mờ ở góc dưới trái (ảnh 1920x1080) để model không học nhầm thành vật."""
    s = im.shape[1] / 1920; r, x, y = int(86 * s), int(108 * s), int(930 * s); im = im.copy()
    y0, y1, x0, x1 = y - r, min(im.shape[0], y + r), max(0, x - r), x + r; dx = int(2.3 * r)
    Y, X = np.mgrid[y0:y1, x0:x1]; a = np.clip((r - np.hypot(X - x, Y - y)) / (14 * s), 0, 1)[:, :, None]
    im[y0:y1, x0:x1] = im[y0:y1, x0:x1] * (1 - a) + im[y0:y1, x0 + dx:x1 + dx] * a      # chép vân gỗ ngay bên cạnh sang
    return im


def nen_khay():
    out = []
    for p in sorted((CHUP / "khay_trong").rglob("*.jpg")):
        if p.name.startswith(("K4_03", "T2_01")): continue     # có người/đồ khác trong khung
        im = doc(p)
        if p.name[:5] in ("K1_03", "K4_02"): im = xoa_logo(im)
        out.append((p.name[:5], cv2.resize(im, (W, H), interpolation=cv2.INTER_AREA)))
    return out


def nen_khac(split, n=260):
    """Mặt bàn, mặt sàn khác: lấy phần nền không có vật trong ảnh một-vật của cùng tập."""
    R = [r for r in doc_jsonl(TAM / "b3.jsonl") if r["split"] == split and r["src"] in ("dw", "c7") and len(r["box"]) == 1 and not r.get("bo")]
    random.Random(5).shuffle(R); R.sort(key=lambda r: r["src"] == "c7"); out = []; n7 = 0      # c7 chỉ có vài phông nền giấy -> lấy ít
    for r in R:
        if len(out) >= n: break
        if r["src"] == "dw" and len(out) >= n * .8: continue
        im = doc(r["file"]); h, w = im.shape[:2]; x0, y0, x1, y1 = r["box"][0]["b"]; d = .04
        o = [(0, 0, x0 - d, 1), (x1 + d, 0, 1, 1), (0, 0, 1, y0 - d), (0, y1 + d, 1, 1)]
        a = max(o, key=lambda q: max(0, q[2] - q[0]) * max(0, q[3] - q[1]))
        c = im[int(a[1] * h):int(a[3] * h), int(a[0] * w):int(a[2] * w)]
        if c.size == 0 or min(c.shape[:2]) < 200: continue
        if cv2.Canny(cv2.GaussianBlur(c, (5, 5), 0), 60, 140).mean() > 14: continue   # nền rối: có thể lẫn vật khác
        if c.shape[0] > c.shape[1]: c = cv2.rotate(c, cv2.ROTATE_90_CLOCKWISE)
        while c.shape[1] / c.shape[0] > 2.4: c = np.vstack([c, c[::-1]])
        while c.shape[1] / c.shape[0] < 1.2: c = np.hstack([c, c[:, ::-1]])
        s = max(W / c.shape[1], H / c.shape[0]); c = cv2.resize(c, None, fx=s + 1e-3, fy=s + 1e-3, interpolation=cv2.INTER_CUBIC)
        out.append((r["id"], c[:H, :W]))
    return out


def dai_cm(v, rng):
    """Chiều dài thật (cm) ước lượng cho vật, theo loại và tỉ lệ dài/rộng."""
    t = max(v["w"], v["h"]) / max(1, min(v["w"], v["h"]))
    if v["goc"].startswith("khay:"): return max(v["w"], v["h"]) / 47 * rng.uniform(.94, 1.06)
    if v["nhan"] == M: return rng.uniform(11, 15) if t > 1.45 else rng.uniform(7, 11)
    if v["nhan"] == P: return rng.uniform(18, 26) if t > 2.2 else rng.uniform(12, 20)
    if any(s in v["goc"] for s in ("battery", "cap", "Cigarette", "lid", "Pop tab")): return rng.uniform(4, 8)
    return rng.uniform(9, 24)


def xoay(q, g):
    h, w = q.shape[:2]; A = cv2.getRotationMatrix2D((w / 2, h / 2), g, 1); c, s = abs(A[0, 0]), abs(A[0, 1])
    nw, nh = int(h * s + w * c) + 4, int(h * c + w * s) + 4; A[0, 2] += nw / 2 - w / 2; A[1, 2] += nh / 2 - h / 2
    return cv2.warpAffine(q, A, (nw, nh), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))


def dan(nen, v, q, x, y, rng, bong):
    """Dán RGBA q vào nền tại (x, y); trả về mặt nạ đã dán."""
    h, w = q.shape[:2]; X0, Y0, X1, Y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
    q = q[Y0 - y:Y1 - y, X0 - x:X1 - x]; al = q[:, :, 3].astype(np.float32) / 255
    # bóng: 1 lớp sát chân + 1 lớp loang theo hướng đèn
    dx, dy, do = bong; S = np.zeros((H, W), np.float32); S[Y0:Y1, X0:X1] = al
    k = max(w, h)
    s1 = cv2.GaussianBlur(S, (0, 0), max(1.5, k * .012)); s2 = cv2.GaussianBlur(cv2.warpAffine(S, np.float32([[1, 0, dx * k], [0, 1, dy * k]]), (W, H)), (0, 0), k * .035)
    toi = 1 - np.clip(.45 * do * s1 + do * s2, 0, .6)
    nen *= toi[:, :, None]
    r = nen[Y0:Y1, X0:X1]; a = cv2.GaussianBlur(al, (0, 0), .8); a = np.minimum(a, cv2.GaussianBlur(al, (0, 0), 1.2) * 1.15)[:, :, None]
    o = q[:, :, :3].astype(np.float32)
    if v["nhan"] == P or "glass" in v["goc"].lower() or "Cup" in v["goc"] or "cup" in v["goc"]:
        # vùng nhạt màu của vật trong suốt: nhân độ sáng của vật (so với nền cũ) với nền mới
        n0 = np.array(v["nen"], np.float32)
        if n0.mean() > 60 and v["loang"] < 32:
            bh = o.max(2) - o.min(2); lech = np.abs((o - o.mean(2, keepdims=True)) - (n0 - n0.mean())).max(2)
            t = np.clip(1 - np.maximum(lech - 8, 0) / 22, 0, 1) * np.clip(1 - np.maximum(bh - abs(n0.max() - n0.min()) - 12, 0) / 30, 0, 1)
            t = cv2.GaussianBlur(t, (0, 0), 1.5)[:, :, None] * .85
            ti = o / n0.clip(40); z = t[:, :, 0] > .5
            if z.sum() > 50: ti *= np.clip(.95 / max(.1, float(np.median(ti[z]))), .8, 2.2)      # thân chai trong không được tối hơn khay nhiều
            o = (1 - t) * o + t * np.clip(ti * r, 0, 255)
    nen[Y0:Y1, X0:X1] = r * (1 - a) + o * a
    return (X0, Y0, X1, Y1), al


def cuoi(im, rng):
    """Sáng/tối, ám màu, mờ, nhiễu, nén như webcam."""
    f = im * rng.uniform(.72, 1.18) + rng.uniform(-8, 10); f *= np.array([rng.uniform(.95, 1.05) for _ in range(3)], np.float32)
    f = np.clip(f, 0, 255) / 255; f = f ** rng.uniform(.88, 1.15) * 255
    if rng.random() < .35: f = cv2.GaussianBlur(f.astype(np.float32), (0, 0), rng.uniform(.5, 1.6))
    if rng.random() < .10:
        k = rng.choice([5, 7, 9]); K = np.zeros((k, k), np.float32); K[k // 2] = 1 / k; f = cv2.filter2D(f, -1, cv2.warpAffine(K, cv2.getRotationMatrix2D((k / 2 - .5, k / 2 - .5), rng.uniform(0, 180), 1), (k, k)))
    if rng.random() < .6: f = f + np.random.normal(0, rng.uniform(1, 6), f.shape)
    return np.clip(f, 0, 255).astype(np.uint8)


def ghep(split, n, ra, seed=1):
    rng = random.Random(seed * 1000 + {"train": 0, "val": 1, "test": 2}[split]); np.random.seed(seed)
    V = [v for v in doc_jsonl(TAM / "vat.jsonl") if v["split"] == split and not v.get("bo")]
    kho = {c: [v for v in V if v["nhan"] == c] for c in range(3)}; dung = collections.Counter()
    khay, khac = nen_khay(), nen_khac(split, 260 if split == "train" else 60); R = []
    print(split, "vật:", {CLASSES[c]: len(k) for c, k in kho.items()}, "nền khay", len(khay), "nền khác", len(khac), flush=True)

    def lay(c):
        # ưu tiên vật ít dùng; vật cắt từ khay thật được dùng nhiều hơn (nền đúng, ánh sáng đúng)
        u = rng.sample(kho[c], min(12, len(kho[c]))); v = min(u, key=lambda v: dung[v["file"]] * (.35 if v["src"] == "khay" else 1) + rng.random()); dung[v["file"]] += 1
        return v
    for t in range(n):
        la_khay = rng.random() < TRONG_SO[split]; ten, nen = rng.choice(khay if la_khay else khac); nen = nen.copy()
        if la_khay:
            if rng.random() < .5: nen = nen[::-1, ::-1]
            if rng.random() < .25: nen = nen[:, ::-1]
            A = cv2.getRotationMatrix2D((W / 2, H / 2), rng.uniform(-4, 4), rng.uniform(1.0, 1.22)); A[:, 2] += [rng.uniform(-30, 30), rng.uniform(-20, 20)]
            nen = cv2.warpAffine(nen, A, (W, H), borderMode=cv2.BORDER_REFLECT)
        else:
            if rng.random() < .5: nen = nen[:, ::-1]
            if rng.random() < .5: nen = nen[::-1]
        sang_nen = float(nen.mean()); nen = nen.astype(np.float32).copy()
        so = rng.choices(range(1, 11), (4, 14, 18, 18, 14, 11, 8, 6, 4, 3))[0]
        co = rng.uniform(.8, 1.05) if so <= 3 else rng.uniform(.62, .92) if so <= 6 else rng.uniform(.46, .68)
        g = rng.uniform(0, 2 * np.pi); bong = (np.cos(g) * rng.uniform(.01, .05), np.sin(g) * rng.uniform(.01, .05), rng.uniform(.12, .42))
        ban, box, ds = np.zeros((H, W), np.uint8), [], []
        for c in rng.choices(range(3), TI_LE, k=so):
            v = lay(c); q = cv2.imdecode(np.fromfile(v["file"], np.uint8), cv2.IMREAD_UNCHANGED)
            s = min(dai_cm(v, rng) * CM * co, H * .95) / max(v["w"], v["h"])
            if s > 2.2: s = 2.2
            q = cv2.resize(q, None, fx=s, fy=s, interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
            if rng.random() < .5 and v["src"] != "khay": q = q[:, ::-1]
            if v["goc"].startswith("khay:") is False:      # đưa độ sáng vật về gần độ sáng khay
                k = np.clip((.5 + .5 * sang_nen / max(60., float(np.mean(v["nen"])))), .7, 1.15) * rng.uniform(.88, 1.12)
                k = min(k, 238 / max(1., float(np.percentile(q[:, :, :3][q[:, :, 3] > 127], 92)))) if (q[:, :, 3] > 127).any() else k    # không để cháy trắng
                q = np.dstack([np.clip(q[:, :, :3] * k, 0, 255).astype(np.uint8), q[:, :, 3]])
            q = xoay(q, rng.uniform(0, 360)); ys, xs = np.where(q[:, :, 3] > 127)
            if len(ys) < 80: continue
            q = q[ys.min():ys.max() + 1, xs.min():xs.max() + 1]; h, w = q.shape[:2]
            if h >= H or w >= W: continue
            m = (q[:, :, 3] > 127).astype(np.uint8); kc = rng.choice([0, 2, 6, 14]); md = cv2.dilate(m, np.ones((2 * kc + 1,) * 2, np.uint8)) if kc else m
            for _ in range(40):
                x, y = rng.randint(0, W - w), rng.randint(0, H - h)
                if not (ban[y:y + h, x:x + w] & md).any(): break
            else: continue
            (X0, Y0, X1, Y1), _ = dan(nen, v, q, x, y, rng, bong); ban[y:y + h, x:x + w] |= m
            box.append([v["nhan"], x / W, y / H, (x + w) / W, (y + h) / H]); ds.append(Path(v["file"]).name)
        if not box: continue
        i = f"ghep_{split}_{seed}{t:04d}"; im = cuoi(nen, rng); ghi(Path(ra) / (i + ".jpg"), cv2.resize(im, (640, 360), interpolation=cv2.INTER_AREA), rng.randint(80, 95))
        R.append(dict(id=i, src="ghep", split=split, nhom=i, file=str(Path(ra) / (i + ".jpg")), nen=ten, khay=la_khay, vat=ds, box=[dict(b=b[1:], nhan=b[0]) for b in box]))
        if t % 500 == 0: print(t, flush=True)
    print("box:", collections.Counter(CLASSES[b["nhan"]] for r in R for b in r["box"]), "dùng nhiều nhất", dung.most_common(3), "số vật đã dùng", len(dung))
    return R


if __name__ == "__main__":
    from concurrent.futures import ProcessPoolExecutor
    cv2.setNumThreads(1); s, n = sys.argv[1], int(sys.argv[2]); ra = Path(sys.argv[3]) if len(sys.argv) > 3 else TAM / "ghep" / s
    import shutil
    shutil.rmtree(ra, ignore_errors=True); k = max(1, n // 500)
    with ProcessPoolExecutor(min(6, k)) as ex: R = [r for q in ex.map(ghep, [s] * k, [n // k] * k, [ra] * k, range(1, k + 1)) for r in q]
    ghi_jsonl(ra / "ds.jsonl", R); print(s, len(R), "ảnh", collections.Counter(CLASSES[b["nhan"]] for r in R for b in r["box"]))
