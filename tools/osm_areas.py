"""Chuyển dữ liệu OpenStreetMap của 4 khu Demo 3D (Cầu Rồng, Linh Ứng, Ngũ Hành Sơn, Cầu Vàng) sang hệ tọa độ cảnh 3D.

Cách dùng:
    python tools/osm_areas.py --fetch          # tải lại dữ liệu thô từ Overpass API vào data/osm_raw/ (không đưa lên git)
    python tools/osm_areas.py                  # đọc data/osm_raw/<khu>.json -> app/static/osm/<khu>.json

Hệ tọa độ "phố" của cảnh 3D (giống khu Mỹ Khê): trạm giữa ở gốc, 3 trạm thẳng hàng theo trục x,
+z là phía đường / cửa hàng trước mặt trạm, -z là phía sau lưng trạm (sông, núi, tượng, cầu). Đơn vị mét.
`bearing`: hướng của trục +x (độ, theo chiều kim đồng hồ từ hướng Bắc). Trục +z nằm bên phải trục +x.

Dữ liệu © OpenStreetMap contributors, giấy phép ODbL. Cảnh 3D ghi nguồn ở góc màn hình.
Vị trí là thật nhưng ngoài đời chưa có trạm nào ở đó (web ghi "vị trí mô phỏng").
"""
import argparse
import json
import math
import sys
import time
import urllib.parse
import urllib.request
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "osm_raw"
OUT = ROOT / "app" / "static" / "osm"
OVERPASS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]

# at: trạm giữa, tính bằng mét (đông, bắc) từ tâm vùng tải. exclude: vùng dựng tay (không lấy nhà / đường OSM đè lên), theo tọa độ phố x1, z1, x2, z2.
AREAS = {
    "cau-rong": {
        "fetch": (16.0612, 108.2290, 700),
        "at": (128.0, 50.0), "bearing": 354.1, "radius": 520,
        "exclude": [(-64, -34, 64, 21.5)],
        "street": "Đường Trần Hưng Đạo (công viên bờ Đông sông Hàn)", "ward": "Phường An Hải",
        "poi": {"dragon_head": "Dragon's Head", "dragon_tail": "Dragon's Tail", "carp": "Ca Chep Hoa Rong"},
        "ways": {"bridge": [199383481, 295386151]},
    },
    "linh-ung": {
        "fetch": (16.1002, 108.2784, 600),
        "at": (-148.0, -91.0), "bearing": 90.0, "radius": 420,
        "exclude": [(-62, -56, 62, 26)],
        "street": "Chùa Linh Ứng, bán đảo Sơn Trà", "ward": "Phường Thọ Quang",
        "ways": {"statue": [420947244]},
    },
    "ngu-hanh-son": {
        "fetch": (16.0040, 108.2628, 600),
        "at": (-31.8, -179.1), "bearing": 107.0, "radius": 420,
        "exclude": [(-64, -48, 64, 22)],
        "street": "Đường Huyền Trân Công Chúa (chân núi Thủy Sơn)", "ward": "Phường Hòa Hải",
        "poi": {"peak": "Thuỷ Sơn", "peak_moc": "Mộc Sơn"},
        "ways": {"steps": [164205831]},
    },
    "cau-vang": {
        "fetch": (15.9951, 107.9964, 600),
        "at": (-78.4, 18.6), "bearing": 183.0, "radius": 360,
        "exclude": [(-62, -20, 62, 24)],
        "street": "Cầu Vàng, Sun World Bà Nà Hills", "ward": "Xã Bà Nà",
        "ways": {"golden_bridge": [683416736]},
    },
}
SLOT_X = (-7, 0, 7)
WATER = {"water", "bay", "strait"}
GREEN = {"grass", "park", "garden", "wood", "forest", "grassland", "scrub", "meadow", "village_green", "recreation_ground"}
ROAD_W = {"trunk": 14, "primary": 12, "secondary": 10, "tertiary": 8, "residential": 6, "unclassified": 6,
          "service": 4.5, "pedestrian": 5, "living_street": 5, "footway": 2, "path": 1.6, "steps": 2.2, "track": 3,
          "primary_link": 7, "secondary_link": 6, "trunk_link": 7, "tertiary_link": 6, "cycleway": 2}


def fetch(slug: str) -> None:
    lat, lng, r = AREAS[slug]["fetch"]
    a = f"(around:{r},{lat},{lng})"
    q = (f"[out:json][timeout:120];(way{a}[building];relation{a}[building];way{a}[highway];way{a}[natural];"
         f"relation{a}[natural];way{a}[waterway];way{a}[water];relation{a}[water];way{a}[landuse];way{a}[leisure];"
         f"way{a}[man_made];way{a}[amenity];way{a}[tourism];node{a}[natural];node{a}[tourism];"
         f"node{a}[amenity=place_of_worship];);out geom;")
    body = urllib.parse.urlencode({"data": q}).encode()
    for url in OVERPASS:
        for wait in (5, 20, 60):
            try:
                req = urllib.request.Request(url, body, {"User-Agent": "peace-atm-osm/1.0"})
                data = urllib.request.urlopen(req, timeout=180).read()
                json.loads(data)
                RAW.mkdir(parents=True, exist_ok=True)
                (RAW / f"{slug}.json").write_bytes(data)
                print(f"{slug}: {len(data) // 1024} KB từ {url}")
                return
            except Exception as e:          # máy chủ bận: chờ rồi thử lại, hết lượt thì đổi máy chủ
                print(f"{slug}: {url} lỗi ({e}), thử lại sau {wait} giây")
                time.sleep(wait)
    sys.exit(f"Không tải được {slug}")


class Frame:
    """Kinh độ / vĩ độ <-> tọa độ phố (x, z) quanh trạm giữa."""

    def __init__(self, lat0, lng0, bearing):
        self.lat0, self.lng0 = lat0, lng0
        self.k, self.kx = 111320.0, 111320.0 * math.cos(math.radians(lat0))
        b = math.radians(bearing)
        self.ux, self.uz = (math.sin(b), math.cos(b)), (math.cos(b), -math.sin(b))     # (đông, bắc)

    def to_local(self, lat, lng):
        e, n = (lng - self.lng0) * self.kx, (lat - self.lat0) * self.k
        return e * self.ux[0] + n * self.ux[1], e * self.uz[0] + n * self.uz[1]

    def to_latlng(self, x, z):
        e = x * self.ux[0] + z * self.uz[0]
        n = x * self.ux[1] + z * self.uz[1]
        return round(self.lat0 + n / self.k, 6), round(self.lng0 + e / self.kx, 6)


def inside(p, box):
    return box[0] <= p[0] <= box[2] and box[1] <= p[1] <= box[3]


def ring_area(r):
    return sum(r[i][0] * r[i - 1][1] - r[i - 1][0] * r[i][1] for i in range(len(r))) / 2


def height_of(e, tags):
    """Chiều cao nhà: lấy theo thẻ height / building:levels, không có thì ước lượng (cố định theo id)."""
    try:
        if "height" in tags:
            return float(str(tags["height"]).split()[0])
        if "building:levels" in tags:
            return float(tags["building:levels"]) * 3.3 + 0.6
    except ValueError:
        pass
    b = tags.get("building")
    if b in ("temple", "shrine", "church", "pagoda"):
        return 9.0
    if b in ("roof", "kiosk", "hut", "shed", "garage"):
        return 3.2
    if b == "hotel" or tags.get("tourism") == "hotel":
        return 18 + zlib.crc32(str(e["id"]).encode()) % 30
    return 6.5 + (zlib.crc32(str(e["id"]).encode()) % 5) * 3.3     # nhà phố 2-6 tầng


def flat(pts):
    return [round(v, 1) for p in pts for v in p]


def clip_line(pts, boxes):
    """Cắt đường thành các đoạn nằm ngoài vùng dựng tay."""
    out, cur = [], []
    for p in pts:
        if any(inside(p, b) for b in boxes):
            if len(cur) > 1:
                out.append(cur)
            cur = []
        else:
            cur.append(p)
    if len(cur) > 1:
        out.append(cur)
    return out


def convert(slug: str) -> dict:
    cfg = AREAS[slug]
    raw = json.loads((RAW / f"{slug}.json").read_text(encoding="utf-8"))
    lat, lng, _ = cfg["fetch"]
    e, n = cfg["at"]
    origin = (round(lat + n / 111320.0, 6), round(lng + e / (111320.0 * math.cos(math.radians(lat))), 6))
    f = Frame(*origin, cfg["bearing"])
    R, boxes = cfg["radius"], cfg["exclude"]
    res = {"slug": slug, "origin": origin, "bearing": cfg["bearing"], "attribution": "© OpenStreetMap contributors",
           "stations": [dict(zip(("lat", "lng"), f.to_latlng(x, 0)), x=x) for x in SLOT_X],
           "buildings": [], "roads": [], "water": [], "green": [], "coast": [], "poi": {}, "ways": {}}
    want_poi = {v: k for k, v in cfg.get("poi", {}).items()}
    want_way = {i: k for k, ids in cfg.get("ways", {}).items() for i in ids}
    seen_b = set()
    for e in raw["elements"]:
        t = e.get("tags", {})
        if e["type"] == "node":
            if t.get("name") in want_poi:
                x, z = f.to_local(e["lat"], e["lon"])
                res["poi"][want_poi[t["name"]]] = [round(x, 1), round(z, 1), t.get("ele")]
            continue
        geo = e.get("geometry")
        if not geo:
            continue
        pts = [f.to_local(p["lat"], p["lon"]) for p in geo]
        if e["id"] in want_way:
            res["ways"].setdefault(want_way[e["id"]], []).append(flat(pts))
            if "building" not in t:
                continue
        near = [p for p in pts if math.hypot(*p) < R]
        if not near:
            continue
        closed = len(pts) > 3 and pts[0] == pts[-1]
        if "building" in t and closed and e["id"] not in seen_b:
            seen_b.add(e["id"])
            ring = pts[:-1]
            if any(inside(p, b) for p in ring for b in boxes) or abs(ring_area(ring)) < 6:
                continue
            if ring_area(ring) < 0:
                ring.reverse()
            kind = 1 if t.get("building") in ("temple", "shrine", "pagoda") or t.get("amenity") == "place_of_worship" else 0
            res["buildings"].append([round(height_of(e, t), 1), kind, flat(ring)])
        elif t.get("natural") == "coastline":
            res["coast"].append(flat(pts))
        elif closed and (t.get("natural") in WATER or "water" in t) and t.get("water") not in ("fountain",):
            res["water"].append(flat(pts[:-1]))
        elif closed and (t.get("landuse") in GREEN or t.get("leisure") in GREEN or t.get("natural") in GREEN):
            if not any(inside(p, b) for p in pts for b in boxes):
                res["green"].append(flat(pts[:-1]))
        elif "highway" in t and t["highway"] in ROAD_W and t.get("area") != "yes":
            w = ROAD_W[t["highway"]]
            try:
                w = max(w, float(t.get("lanes", 0)) * 3.3)
            except ValueError:
                pass
            for seg in clip_line(pts, boxes):
                if any(math.hypot(*p) < R for p in seg):
                    res["roads"].append([round(w, 1), t["highway"], 1 if t.get("bridge") else 0, flat(seg)])
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fetch", action="store_true", help="tải lại dữ liệu thô từ Overpass API")
    ap.add_argument("areas", nargs="*", default=list(AREAS))
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    for slug in a.areas:
        if a.fetch or not (RAW / f"{slug}.json").exists():
            fetch(slug)
        d = convert(slug)
        (OUT / f"{slug}.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"{slug}: {len(d['buildings'])} nhà, {len(d['roads'])} đường, {len(d['water'])} mặt nước, "
              f"{len(d['green'])} mảng xanh, poi {sorted(d['poi'])}, ways {sorted(d['ways'])}")
        for s in d["stations"]:
            print(f"    trạm x={s['x']:+d}: {s['lat']}, {s['lng']}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
