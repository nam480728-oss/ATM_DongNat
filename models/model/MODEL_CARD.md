# MODEL CARD — ATM Đồng Nát: nhận diện nhựa / kim loại / rác khác

- **File:** `best.pt` + `best.onnx` (chép từ `y11s_1214_01/weights/best.pt`, ngày 14/12/2026)
- **Kiến trúc:** YOLO11s, học tiếp từ model trước (gốc là trọng số COCO), 3 lớp: `0=plastic`, `1=metal`, `2=other`
- **Ảnh vào:** 640 px. **Ngưỡng nhựa/kim loại: 0.50** (chọn trên val: ngưỡng thấp nhất đạt precision nhựa/kim loại và từ chối vật lạ). **Ngưỡng other: 0.50** (người dùng chọn, bảng quét ngưỡng ở mục 5 `BAO_CAO_TRAIN.md`).
- **Luật dùng ở trạm (`app/station/controller.py`, plan_train.md mục 11.7):** mỗi mẻ 10–15 vật đổ lên khay, rung đến khi không chồng nhau rồi chụp. Có khung other ≥ 0.50 -> **TRẢ cả mẻ**; không có -> NHẬN, đếm chai/lon theo khung plastic/metal ≥ 0.50. So nền khay (`app/detection/background.py`) so với ảnh khay trống để trả cả vật model không khoanh được.

## Dữ liệu

`models/data_final/` (xem `BAO_CAO.md` ở đó): train 11,304 / val 1,551 / test 739 ảnh; box plastic 10,881, metal 11,363, other 9,426. Nguồn: Kaggle Drinking Waste + Garbage 12, Roboflow, TACO, COCO, Open Images, WaRP, ảnh khay tự chụp và khoảng 4.500 ảnh ghép. Tập vật lạ `unseen_test/` (600 ảnh, 10 loại) không dùng để train.

## Train

- 80 epoch (tốt nhất: epoch 62), 4h16m trên RTX 4060 Laptop.
- batch 16, optimizer auto, cos_lr True, mosaic 1.0, mixup 0.0, degrees 5, flipud 0.5, scale 0.5, seed 42.
- Cấu hình đầy đủ: `y11s_1214_01/args.yaml`; biểu đồ: `y11s_1214_01/results.png`; báo cáo: `y11s_1214_01/danh_gia/BAO_CAO_TRAIN.md`.

## Kết quả

| Tập | mAP50 | mAP50-95 | P / R nhựa (ngưỡng 0.50) | P / R kim loại | Từ chối vật lạ |
|---|---|---|---|---|---|
| val | 0.904 | 0.831 | 0.964 / 0.903 | 0.954 / 0.928 | 95.0% |
| test | 0.909 | 0.839 | 0.955 / 0.915 | 0.971 / 0.958 | 95.0% |

Tốc độ: GPU 84 khung hình/giây, CPU 11.6 khung hình/giây (ảnh 640).

## Cách dùng

```python
from ultralytics import YOLO
model = YOLO(r"D:\ATM_Dong_Nat\models\model\best.pt")
r = model.predict(frame, imgsz=640, conf=0.50)[0]   # r.boxes.cls: 0 plastic, 1 metal, 2 other
co_rac = any(c == 2 and s >= 0.50 for c, s in zip(r.boxes.cls.tolist(), r.boxes.conf.tolist()))
```

## Giới hạn đã biết

- `plastic` chỉ là chai nước PET, `metal` chỉ là lon nước; mọi thứ khác là `other`.
- Lon trong ảnh khay là ảnh ghép, chưa được chấm bằng lon thật trên khay.
- Vật khác (`other`) còn bị bỏ sót nhiều nhất, xem bảng recall trong báo cáo.
- Vật hoàn toàn lạ vẫn có thể không bị phát hiện -> so nền khay (`app/detection/background.py`) để chặn thêm.
