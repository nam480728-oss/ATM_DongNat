"""Các khu của Demo 3D ở Đà Nẵng. Tọa độ lấy từ OpenStreetMap ngày 13/12/2026.

ready=True: đã có cảnh 3D. Khu chưa làm chỉ hiện trên bản đồ với chữ "Sắp có".
`side`: nhãn nằm bên nào của ghim; up / down: trên điện thoại nhãn lệch lên / xuống để không đè nhau.
"""
AREAS = [
    {"slug": "my-khe", "name": "Biển Mỹ Khê", "lat": 16.0612, "lng": 108.2476, "ready": True, "side": "right",
     "note": "Vỉa hè ven biển, bãi cát, hàng dừa và cửa hàng PEACE Mart bên kia đường."},
    {"slug": "cau-rong", "name": "Cầu Rồng", "lat": 16.0611, "lng": 108.2279, "ready": False, "side": "left up",
     "note": "Cầu thép hình rồng bắc qua sông Hàn"},
    {"slug": "linh-ung", "name": "Chùa Linh Ứng", "lat": 16.1002, "lng": 108.2784, "ready": False, "side": "right up",
     "note": "Tượng Quan Âm trên bán đảo Sơn Trà"},
    {"slug": "ngu-hanh-son", "name": "Ngũ Hành Sơn", "lat": 16.0040, "lng": 108.2628, "ready": False, "side": "right down",
     "note": "Núi đá Thủy Sơn và bậc đá lên chùa"},
    {"slug": "cau-vang", "name": "Cầu Vàng", "lat": 15.9951, "lng": 107.9964, "ready": False, "side": "right down",
     "note": "Cầu trên hai bàn tay đá ở Bà Nà"},
]
BY_SLUG = {a["slug"]: a for a in AREAS}
FIRST = next(a["slug"] for a in AREAS if a["ready"])
