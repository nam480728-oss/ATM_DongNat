# Dữ liệu train mới: models/data_final

Quy ước nhãn: `0 plastic` = chỉ chai PET đựng nước uống; `1 metal` = chỉ lon nước ngọt/bia/nước tăng lực; `2 other` = mọi vật còn lại.

## Số lượng

| Tập | Ảnh | Chai | Lon | Vật khác | Ảnh không vật | Ảnh ≥ 2 vật |
|---|---|---|---|---|---|---|
| Train | 11,304 | 9,370 | 9,611 | 7,819 | 187 | 4,879 |
| Val | 1,551 | 990 | 1,160 | 1,058 | 12 | 525 |
| Test | 739 | 506 | 592 | 540 | 7 | 285 |
| Khay thật (ảnh CHẤM của bạn) | 19 | 15 | 0 | 9 | 0 | 5 |

Tỉ lệ box train: chai 35.0%, lon 35.9%, vật khác 29.2%.

## Theo nguồn

| Nguồn | Train | Val | Test | Box chai | Box lon | Box khác |
|---|---|---|---|---|---|---|
| Ảnh ghép vật lên khay | 3,977 | 320 | 180 | 7,047 | 7,685 | 4,863 |
| Drinking Waste (Kaggle) | 2,133 | 367 | 172 | 1,337 | 1,038 | 361 |
| YOLO Waste Detection (Roboflow) | 1,439 | 168 | 65 | 675 | 526 | 1,301 |
| 7-classes bottles (Roboflow) | 891 | 0 | 0 | 454 | 437 | 0 |
| Garbage 12 (Kaggle) | 862 | 254 | 101 | 228 | 45 | 1,002 |
| Open Images | 719 | 218 | 119 | 331 | 1,039 | 848 |
| bottle-can-detector (Roboflow) | 444 | 129 | 57 | 381 | 356 | 189 |
| TACO | 428 | 71 | 36 | 313 | 230 | 473 |
| Ảnh khay bạn chụp | 245 | 0 | 0 | 115 | 0 | 144 |
| Mặt bàn/sàn không có vật | 100 | 0 | 0 | 0 | 0 | 0 |
| COCO | 66 | 24 | 9 | 0 | 7 | 245 |

## Kiểm tra

| Việc | Kết quả | Chi tiết |
|---|---|---|
| Mọi ảnh mở được, cạnh dài 640 px | ĐẠT | lỗi 0 [] |
| Mỗi ảnh có đúng 1 file nhãn, nhãn đúng định dạng, box nằm trong ảnh, khớp catalog | ĐẠT | lỗi 0 [] |
| Chai và lon mỗi loại khoảng 35-37% (cho phép 33-39) | ĐẠT | chai 35.0%, lon 35.9% |
| Chai và lon lệch nhau ≤ 10% | ĐẠT | 9,370 và 9,611 |
| Vật khác 26-30%, ít hơn chai và ít hơn lon | ĐẠT | 29.2% (7,819) |
| ≥ 40% ảnh train có từ 2 vật | ĐẠT | 43.2% |
| Không loại nào quá 15% nhãn other (train) | ĐẠT | thủy tinh 15%; đồ vật (Open Images) 13%; khác 10%; giấy bìa 8%; can sữa HDPE 5%; thực phẩm 5%; chai gia dụng 5%; túi nhựa 5%; ly cốc 5%; hộp thiếc 4%; kim loại khác 4%; quần áo 4%; đồ nhựa khác 4%; pin 3%; giày 3%; đồ vật bàn/bếp 3%; đồ vật (COCO) 2%; đồ bạn chụp 1% |
| Ảnh khay thật ×5 khoảng 3%, có khay trống | ĐẠT | 245 ảnh = 2.2%, ảnh không vật 187 |
| Không nhóm ảnh nào nằm ở 2 tập | ĐẠT |  |
| Không ảnh nào trùng giữa train, val, test | ĐẠT | 0 cặp [] |
| Vật ghép của val/test không có trong train | ĐẠT | 3,554 vật cắt |
| Mỗi vật cắt dùng trung bình ≤ 15 lần | ĐẠT | trung bình 6.0, nhiều nhất 10; món chụp trên khay của bạn nhiều nhất 14 |

## Cần nhớ

- Không có lon thật nào được chụp trên khay: lon trên khay đều là ảnh ghép. Cần chụp lon thật để chấm lon trước khi tin kết quả.
- `khay_that/` dùng lại đúng các món đã có trong train (chai Coca, Dasani, gói khăn giấy, chai xịt) nên điểm ở đây cao hơn thực tế.
- `unseen_test/`: 600 ảnh vật lạ để kiểm tra model không gọi nhầm thành chai/lon.
- Tạo lại bằng các script trong `models/scripts/Data_Final/` (cần dữ liệu gốc).
