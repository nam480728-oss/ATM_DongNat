"""Các khu của Demo 3D ở Đà Nẵng. Tọa độ lấy từ OpenStreetMap ngày 13/12/2026 (tools/osm_areas.py).

ready=True: đã có cảnh 3D. Khu chưa làm chỉ hiện trên bản đồ với chữ "Sắp có".
`side`: nhãn nằm bên nào của ghim; up / down: trên điện thoại nhãn lệch lên / xuống để không đè nhau.
`street`, `ward`, `spots`: địa chỉ và tọa độ 3 trạm mẫu của khu (trái -> phải khi đứng nhìn máy), dùng khi tạo dữ liệu mẫu
(tools/migrate.py, database/schema.sql). Mỗi trạm có cột `area` = slug của khu nó đứng.
"""
AREAS = [
    {"slug": "my-khe", "name": "Biển Mỹ Khê", "lat": 16.0612, "lng": 108.2476, "ready": True, "side": "right",
     "note": "Vỉa hè ven biển, bãi cát, hàng dừa và cửa hàng PEACE Mart bên kia đường.",
     "street": "Đường Võ Nguyên Giáp", "ward": "Phường An Hải", "first": 1,
     "spots": [(16.061200, 108.247600), (16.059400, 108.247900), (16.057600, 108.248200)]},
    {"slug": "cau-rong", "name": "Cầu Rồng", "lat": 16.0611, "lng": 108.2279, "ready": True, "side": "left up",
     "note": "Công viên bờ Đông sông Hàn, ngay đầu Cầu Rồng. Bấm nút để xem rồng phun lửa, phun nước.",
     "street": "Đường Trần Hưng Đạo (công viên bờ Đông sông Hàn)", "ward": "Phường An Hải", "first": 4,
     "spots": [(16.061586, 108.230204), (16.061649, 108.230197), (16.061712, 108.230190)]},
    {"slug": "linh-ung", "name": "Chùa Linh Ứng", "lat": 16.1002, "lng": 108.2784, "ready": True, "side": "right up",
     "note": "Quảng trường trước tượng Quan Âm cao 67 m trên bán đảo Sơn Trà, nhìn ra vịnh Đà Nẵng.",
     "street": "Chùa Linh Ứng, bán đảo Sơn Trà", "ward": "Phường Sơn Trà", "first": 7,
     "spots": [(16.099383, 108.276951), (16.099383, 108.277016), (16.099383, 108.277081)]},
    {"slug": "ngu-hanh-son", "name": "Ngũ Hành Sơn", "lat": 16.0040, "lng": 108.2628, "ready": True, "side": "right down",
     "note": "Chân núi Thủy Sơn, cạnh cổng và bậc đá lên chùa, bên kia đường là làng đá mỹ nghệ Non Nước.",
     "street": "Đường Huyền Trân Công Chúa (chân núi Thủy Sơn)", "ward": "Phường Ngũ Hành Sơn", "first": 10,
     "spots": [(16.002409, 108.262440), (16.002391, 108.262503), (16.002373, 108.262566)]},
    {"slug": "cau-vang", "name": "Cầu Vàng", "lat": 15.9951, "lng": 107.9964, "ready": True, "side": "right down",
     "note": "Quảng trường ở đầu Cầu Vàng, Bà Nà. Đi bộ lên cầu, ngắm hai bàn tay đá trong sương mù.",
     "street": "Cầu Vàng, Sun World Bà Nà Hills", "ward": "Xã Bà Nà", "first": 13,
     "spots": [(15.995330, 107.995670), (15.995267, 107.995667), (15.995204, 107.995664)]},
]
BY_SLUG = {a["slug"]: a for a in AREAS}
FIRST = next(a["slug"] for a in AREAS if a["ready"])


def sample_stations():
    """15 trạm mẫu (3 trạm mỗi khu): (id, mã, tên, địa chỉ, phường, lat, lng, khu)."""
    out = []
    for a in AREAS:
        for k, (lat, lng) in enumerate(a["spots"]):
            sid = a["first"] + k
            name = f"ATM Đồng Nát – Trạm {sid}" if a["slug"] == "my-khe" else f"ATM Đồng Nát – {a['name']} {k + 1}"
            addr = (f"{a['street']} (cổng bãi tắm số {k + 1})" if a["slug"] == "my-khe"
                    else f"{a['street']} – điểm {k + 1}")
            out.append((sid, f"DNG-{sid:03d}", name, addr, a["ward"], lat, lng, a["slug"]))
    return out
