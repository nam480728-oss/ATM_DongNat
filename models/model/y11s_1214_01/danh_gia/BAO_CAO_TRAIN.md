# Báo cáo train — y11s_1214_01

## 1. Quá trình train

- Trạng thái: **xong**, 80/80 epoch, tổng 28m56s (bắt đầu 2026-12-14 18:41:02).
- Epoch tốt nhất: **62** (val mAP50 0.904, mAP50-95 0.831).
- Biểu đồ: `../results.png` (loss, mAP theo epoch), `../confusion_matrix*.png`, `../BoxPR_curve.png`.

## 2. Tiêu chí đạt

| Chỉ số | Mục tiêu | val | test |
|---|---|---|---|
| mAP50 (3 lớp) | ≥ 0.850 | 0.904 ✅ | 0.909 ✅ |
| Precision nhựa (ngưỡng vận hành) | ≥ 0.950 | 0.964 ✅ | 0.955 ✅ |
| Recall nhựa (ngưỡng vận hành) | ≥ 0.930 | 0.903 ❌ | 0.915 ❌ |
| Precision kim loại (ngưỡng vận hành) | ≥ 0.950 | 0.954 ✅ | 0.971 ✅ |
| Recall kim loại (ngưỡng vận hành) | ≥ 0.930 | 0.928 ❌ | 0.958 ✅ |
| Từ chối đúng vật lạ (unseen_test) | ≥ 90.0% | 95.0% ✅ | 95.0% ✅ |
| Tốc độ GPU (khung hình/giây) | ≥ 20 | 84 ✅ | 87 ✅ |

Ngưỡng conf vận hành: **0.50** — ngưỡng thấp nhất đạt precision nhựa/kim loại và từ chối vật lạ. Tốc độ CPU tham khảo: 11.6 khung hình/giây.

## 3. Chi tiết tập val (1551 ảnh, trọng số best.pt)

**mAP chính thức (Ultralytics):** mAP50 0.904, mAP50-95 0.831. AP50 nhựa 0.965, AP50 kim loại 0.951, AP50 other 0.797. Biểu đồ PR / ma trận nhầm lẫn: `val/`.

**Ở ngưỡng 0.50:**

| Nhãn | Precision | Recall | Đúng | Báo nhầm | Bỏ sót |
|---|---|---|---|---|---|
| nhựa | 0.964 | 0.903 | 894 | 33 | 96 |
| kim loại | 0.954 | 0.928 | 1076 | 52 | 84 |
| other | 0.837 | 0.703 | 744 | 145 | 314 |

**Ma trận nhầm lẫn** (hàng = nhãn đúng, cột = model đoán):

| Đúng \ Đoán | nhựa | kim loại | other | bỏ sót |
|---|---|---|---|---|
| nhựa | 888 | 5 | 37 | 60 |
| kim loại | 2 | 1073 | 14 | 71 |
| other | 23 | 34 | 737 | 264 |
| nền (không có vật) | 14 | 16 | 101 | — |

**Theo nguồn dữ liệu:**

| Nguồn | P nhựa | R nhựa | P kim loại | R kim loại | R other |
|---|---|---|---|---|---|
| coco | 0.00 | — | 0.20 | 0.50 | 0.17 |
| dw | 0.99 | 1.00 | 0.99 | 1.00 | 1.00 |
| g12 | 0.94 | 0.95 | 0.75 | 0.46 | 0.82 |
| ghep | 0.98 | 0.96 | 0.96 | 0.99 | 0.92 |
| oi | 0.93 | 0.58 | 0.96 | 0.94 | 0.35 |
| rf | 0.99 | 0.83 | 0.98 | 0.95 | 0.31 |
| taco | 0.67 | 0.67 | 0.85 | 0.63 | 0.31 |
| yw | 0.89 | 0.47 | 0.82 | 0.43 | 0.68 |

**Recall theo kích thước vật** (cạnh quy về ảnh 640):

| Nhãn | Kích thước | Số vật | Recall |
|---|---|---|---|
| kim loại | lớn (>96²) | 915 | 0.93 |
| kim loại | nhỏ (<32²) | 7 | 0.14 |
| kim loại | vừa | 238 | 0.93 |
| nhựa | lớn (>96²) | 901 | 0.91 |
| nhựa | nhỏ (<32²) | 4 | 0.50 |
| nhựa | vừa | 85 | 0.86 |

**Từ chối đúng vật lạ:** 95.0% — Clock 85%, Light bulb 90%, Candle 93%, Bread 95%, Croissant 95%, Pillow 95%, Towel 97%, Flower 100%, Picture frame 100%, Tomato 100%

**Quét ngưỡng:** biểu đồ `quet_nguong_val.png`

| conf | P nhựa | R nhựa | P kim loại | R kim loại | Từ chối vật lạ |
|---|---|---|---|---|---|
| 0.30 | 0.946 | 0.924 | 0.944 | 0.933 | 90.2% |
| 0.35 | 0.954 | 0.921 | 0.944 | 0.930 | 91.7% |
| 0.40 | 0.957 | 0.919 | 0.946 | 0.930 | 92.7% |
| 0.45 | 0.961 | 0.911 | 0.948 | 0.928 | 93.7% |
| 0.50 ◀ | 0.964 | 0.903 | 0.954 | 0.928 | 95.0% |
| 0.55 | 0.969 | 0.901 | 0.961 | 0.923 | 95.3% |
| 0.60 | 0.974 | 0.898 | 0.961 | 0.921 | 96.0% |
| 0.65 | 0.978 | 0.894 | 0.964 | 0.915 | 96.5% |
| 0.70 | 0.979 | 0.886 | 0.965 | 0.909 | 96.8% |
| 0.75 | 0.982 | 0.872 | 0.967 | 0.902 | 97.3% |
| 0.80 | 0.983 | 0.856 | 0.971 | 0.885 | 98.0% |
| 0.85 | 0.987 | 0.819 | 0.975 | 0.844 | 99.0% |
| 0.90 | 0.992 | 0.734 | 0.979 | 0.721 | 99.7% |

**Ảnh lỗi:** 100 ảnh sai nhiều nhất trong `loi_val/` (khung vàng = nhãn đúng, khung màu = model đoán: xanh lá nhựa, xanh dương kim loại, đỏ other).
**Tốc độ:** GPU 12.0 ms/ảnh (84 FPS), CPU 86 ms/ảnh.

## 5. Chấm theo trạm (val)

Mô phỏng `controller._process`: ảnh có box other ≥ ngưỡng other → **trả cả mẻ**; không có → nhận cả mẻ, trả tiền theo box nhựa/kim loại ≥ 0.50. Mẻ 12 vật là **ước tính**: (1 − other giả trên từng chai/lon)^12 × (1 − other giả trên nền), coi các vật độc lập.

Ngưỡng other: **0.80** (thấp nhất mà mẻ sạch 12 vật được nhận ≥ 90%; không ngưỡng nào đạt thì lấy ngưỡng có tỉ lệ nhận cao nhất).

| Chỉ số | Mục tiêu | Kết quả |
|---|---|---|
| Bắt được rác (từng vật other, 1058 vật) | ≥ 95% | 60.9% |
| Rác bị gọi nhầm là nhựa/kim loại | — | 5.6% |
| Chai/lon bị box other giả đè lên (2150 vật) | — | 1.5% |
| Ảnh sạch có box other giả trên nền (803 ảnh) | — | 0.6% |
| Ảnh có rác bị trả đúng (748 ảnh) | — | 72.2% |
| Ảnh sạch được nhận (803 ảnh) | — | 98.0% |
| Ảnh sạch được nhận **và đếm đúng hết** chai/lon | — | 91.5% |
| Vật lạ (unseen) bị bắt thành other | — | 29.3% |
| Ước tính: mẻ sạch 12 vật được nhận | ≥ 90% | 82.5% |
| Ước tính: mẻ 12 vật lẫn 1 rác bị trả | ≥ 95% | 67.2% |

**Quét ngưỡng other:**

| conf other | Bắt rác | Chai/lon bị other đè | Other giả trên nền | Mẻ sạch 12 vật nhận | Mẻ lẫn 1 rác bị trả | Vật lạ bắt thành other |
|---|---|---|---|---|---|---|
| 0.05 | 82.2% | 5.2% | 12.8% | 46.1% | 91.4% | 90.5% |
| 0.10 | 80.2% | 4.7% | 8.2% | 51.8% | 89.3% | 83.0% |
| 0.15 | 78.4% | 4.6% | 6.0% | 53.7% | 87.9% | 77.8% |
| 0.20 | 77.0% | 4.3% | 5.1% | 56.1% | 86.5% | 73.8% |
| 0.25 | 75.6% | 4.1% | 4.1% | 57.7% | 85.3% | 69.5% |
| 0.30 | 74.8% | 4.0% | 3.4% | 59.2% | 84.4% | 65.5% |
| 0.40 | 72.8% | 3.5% | 1.6% | 64.2% | 81.9% | 57.2% |
| 0.50 | 70.4% | 2.8% | 1.2% | 70.3% | 78.6% | 51.7% |
| 0.60 | 68.3% | 2.5% | 1.1% | 73.3% | 76.2% | 44.5% |
| 0.70 | 64.7% | 1.9% | 0.7% | 79.2% | 71.5% | 38.5% |
| 0.80 ◀ | 60.9% | 1.5% | 0.6% | 82.5% | 67.2% | 29.3% |

## 4. Chi tiết tập test (739 ảnh, trọng số best.pt)

**mAP chính thức (Ultralytics):** mAP50 0.909, mAP50-95 0.839. AP50 nhựa 0.965, AP50 kim loại 0.986, AP50 other 0.775. Biểu đồ PR / ma trận nhầm lẫn: `test/`.

**Ở ngưỡng 0.50:**

| Nhãn | Precision | Recall | Đúng | Báo nhầm | Bỏ sót |
|---|---|---|---|---|---|
| nhựa | 0.955 | 0.915 | 463 | 22 | 43 |
| kim loại | 0.971 | 0.958 | 567 | 17 | 25 |
| other | 0.855 | 0.680 | 367 | 62 | 173 |

**Ma trận nhầm lẫn** (hàng = nhãn đúng, cột = model đoán):

| Đúng \ Đoán | nhựa | kim loại | other | bỏ sót |
|---|---|---|---|---|
| nhựa | 461 | 1 | 16 | 28 |
| kim loại | 1 | 566 | 6 | 19 |
| other | 12 | 10 | 364 | 154 |
| nền (không có vật) | 11 | 7 | 43 | — |

**Theo nguồn dữ liệu:**

| Nguồn | P nhựa | R nhựa | P kim loại | R kim loại | R other |
|---|---|---|---|---|---|
| coco | — | — | — | — | 0.29 |
| dw | 0.98 | 0.98 | 1.00 | 0.99 | 0.95 |
| g12 | 0.94 | 0.97 | 1.00 | 0.86 | 0.76 |
| ghep | 0.96 | 0.96 | 0.96 | 0.99 | 0.93 |
| oi | 1.00 | 0.76 | 0.99 | 0.90 | 0.36 |
| rf | 0.97 | 0.75 | 1.00 | 1.00 | 0.28 |
| taco | 0.67 | 0.50 | 0.95 | 0.72 | 0.14 |
| yw | 0.50 | 0.33 | 0.82 | 0.93 | 0.78 |

**Recall theo kích thước vật** (cạnh quy về ảnh 640):

| Nhãn | Kích thước | Số vật | Recall |
|---|---|---|---|
| kim loại | lớn (>96²) | 447 | 0.96 |
| kim loại | nhỏ (<32²) | 3 | 0.00 |
| kim loại | vừa | 142 | 0.96 |
| nhựa | lớn (>96²) | 465 | 0.93 |
| nhựa | nhỏ (<32²) | 5 | 0.00 |
| nhựa | vừa | 36 | 0.86 |

**Từ chối đúng vật lạ:** 95.0% — Clock 85%, Light bulb 90%, Candle 93%, Bread 95%, Croissant 95%, Pillow 95%, Towel 97%, Flower 100%, Picture frame 100%, Tomato 100%

**Quét ngưỡng:** biểu đồ `quet_nguong_test.png`

| conf | P nhựa | R nhựa | P kim loại | R kim loại | Từ chối vật lạ |
|---|---|---|---|---|---|
| 0.30 | 0.943 | 0.921 | 0.953 | 0.966 | 90.2% |
| 0.35 | 0.945 | 0.921 | 0.956 | 0.963 | 91.7% |
| 0.40 | 0.949 | 0.919 | 0.963 | 0.961 | 92.7% |
| 0.45 | 0.951 | 0.917 | 0.968 | 0.959 | 93.7% |
| 0.50 ◀ | 0.955 | 0.915 | 0.971 | 0.958 | 95.0% |
| 0.55 | 0.960 | 0.913 | 0.978 | 0.954 | 95.3% |
| 0.60 | 0.962 | 0.909 | 0.977 | 0.953 | 96.0% |
| 0.65 | 0.966 | 0.905 | 0.977 | 0.949 | 96.5% |
| 0.70 | 0.970 | 0.903 | 0.979 | 0.948 | 96.8% |
| 0.75 | 0.976 | 0.895 | 0.979 | 0.939 | 97.3% |
| 0.80 | 0.982 | 0.883 | 0.980 | 0.926 | 98.0% |
| 0.85 | 0.986 | 0.864 | 0.985 | 0.900 | 99.0% |
| 0.90 | 0.990 | 0.761 | 0.987 | 0.782 | 99.7% |

**Ảnh lỗi:** 100 ảnh sai nhiều nhất trong `loi_test/` (khung vàng = nhãn đúng, khung màu = model đoán: xanh lá nhựa, xanh dương kim loại, đỏ other).
**Tốc độ:** GPU 11.5 ms/ảnh (87 FPS), CPU 80 ms/ảnh.

## 6. Chấm theo trạm (test)

Mô phỏng `controller._process`: ảnh có box other ≥ ngưỡng other → **trả cả mẻ**; không có → nhận cả mẻ, trả tiền theo box nhựa/kim loại ≥ 0.50. Mẻ 12 vật là **ước tính**: (1 − other giả trên từng chai/lon)^12 × (1 − other giả trên nền), coi các vật độc lập.

Ngưỡng other: **0.80** (thấp nhất mà mẻ sạch 12 vật được nhận ≥ 90%; không ngưỡng nào đạt thì lấy ngưỡng có tỉ lệ nhận cao nhất).

| Chỉ số | Mục tiêu | Kết quả |
|---|---|---|
| Bắt được rác (từng vật other, 540 vật) | ≥ 95% | 56.5% |
| Rác bị gọi nhầm là nhựa/kim loại | — | 4.6% |
| Chai/lon bị box other giả đè lên (1098 vật) | — | 1.4% |
| Ảnh sạch có box other giả trên nền (389 ảnh) | — | 0.0% |
| Ảnh có rác bị trả đúng (350 ảnh) | — | 66.6% |
| Ảnh sạch được nhận (389 ảnh) | — | 99.0% |
| Ảnh sạch được nhận **và đếm đúng hết** chai/lon | — | 92.3% |
| Vật lạ (unseen) bị bắt thành other | — | 29.3% |
| Ước tính: mẻ sạch 12 vật được nhận | ≥ 90% | 84.8% |
| Ước tính: mẻ 12 vật lẫn 1 rác bị trả | ≥ 95% | 62.6% |

**Quét ngưỡng other:**

| conf other | Bắt rác | Chai/lon bị other đè | Other giả trên nền | Mẻ sạch 12 vật nhận | Mẻ lẫn 1 rác bị trả | Vật lạ bắt thành other |
|---|---|---|---|---|---|---|
| 0.05 | 80.9% | 4.0% | 11.8% | 54.0% | 89.3% | 90.5% |
| 0.10 | 76.9% | 3.7% | 8.0% | 58.3% | 86.0% | 83.0% |
| 0.15 | 75.0% | 3.6% | 5.7% | 61.1% | 84.2% | 77.8% |
| 0.20 | 73.5% | 3.4% | 4.4% | 63.4% | 82.6% | 73.8% |
| 0.25 | 71.9% | 3.1% | 3.1% | 66.4% | 80.7% | 69.5% |
| 0.30 | 71.5% | 3.1% | 2.6% | 66.8% | 80.3% | 65.5% |
| 0.40 | 70.2% | 2.8% | 1.3% | 70.0% | 78.5% | 57.2% |
| 0.50 | 68.1% | 2.2% | 1.0% | 75.9% | 75.3% | 51.7% |
| 0.60 | 65.0% | 1.9% | 0.8% | 78.7% | 71.9% | 44.5% |
| 0.70 | 61.3% | 1.8% | 0.0% | 80.2% | 68.4% | 38.5% |
| 0.80 ◀ | 56.5% | 1.4% | 0.0% | 84.8% | 62.6% | 29.3% |
