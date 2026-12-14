# Báo cáo model AI — ATM Đồng Nát

*Cập nhật 14/12/2026 · model đang dùng: YOLO11s `model/y11s_1214_01`, chép ra `model/best.pt`. Bản báo cáo model cũ (`y11s_1119_02`) nằm trong lịch sử git, nhánh `main`.*

## 1. Nhãn

| Nhãn | Gồm | Xử lý |
|---|---|---|
| `plastic` | chỉ chai nước uống bằng nhựa PET | 200đ/vật |
| `metal` | chỉ lon nước ngọt, bia, nước tăng lực | 300đ/vật |
| `other` | mọi thứ còn lại: thủy tinh, can nhựa, chai gia dụng, hộp thiếc, giấy, đồ ăn... | có 1 vật là trả cả mẻ |

Model cũ gọi mọi đồ nhựa là `plastic` và mọi lon, hộp kim loại là `metal`, nên hay tính tiền cho đồ không thu mua.

## 2. Dữ liệu (`scripts/Data_Final/`)

| Tập | Ảnh | Chai | Lon | Vật khác |
|---|---|---|---|---|
| Train | 11.304 | 9.370 | 9.611 | 7.819 |
| Val | 1.551 | 990 | 1.160 | 1.058 |
| Test | 739 | 506 | 592 | 540 |

- **Nguồn:** Kaggle (Drinking Waste, Garbage 12), Roboflow (3 bộ), TACO, COCO, Open Images, WaRP và ảnh khay tự chụp. Số lượng từng nguồn: [`BAO_CAO_DATA.md`](report_assets/BAO_CAO_DATA.md).
- **Nhãn:** CLIP đề xuất nhãn theo quy ước mới, các box nghi ngờ được xem lại từng hình. Ảnh thiếu nhãn hoặc một box chứa cả đống chai bị bỏ.
- **Ảnh ghép:** khoảng 4.500 ảnh. Vật được cắt bằng SAM 2.1 rồi dán lên ảnh khay thật và vài mặt nền khác. Mẫu: [`XEM_50_ANH_GHEP.jpg`](report_assets/XEM_50_ANH_GHEP.jpg).
- **Kiểm tra tự động (`07_kiem_tra.py`):** 12 mục đều đạt, gồm cân bằng nhãn, không trùng ảnh giữa các tập, vật ghép của val/test không có trong train.

## 3. Train

80 epoch, ảnh 640, batch 16, 4 giờ 16 phút trên RTX 4060 Laptop, học tiếp từ model cũ. Tốt nhất ở epoch 62. Cấu hình: `scripts/Train/cau_hinh.yaml`.

![Quá trình train](report_assets/ket_qua_train.png)

## 4. Kết quả (ngưỡng 0,5)

| Chỉ số | Mục tiêu | Val | Test |
|---|---|---|---|
| mAP50 | ≥ 0,85 | 0,904 | 0,909 |
| Chai: báo thì đúng / tìm ra được | ≥ 95% / ≥ 93% | 96,4% / **90,3%** | 95,5% / **91,5%** |
| Lon: báo thì đúng / tìm ra được | ≥ 95% / ≥ 93% | 95,4% / **92,8%** | 97,1% / 95,8% |
| Vật khác: báo thì đúng / tìm ra được | | 83,7% / 70,3% | 85,5% / 68,0% |
| Từ chối vật lạ (600 ảnh, 10 loại) | ≥ 90% | 95,0% | |
| Tốc độ GPU | ≥ 20 ảnh/giây | 84 | 87 |

Số in đậm là chỗ chưa đạt mục tiêu. Model cũ chấm trên cùng tập val này được mAP50 0,701, một phần do nó học theo quy ước nhãn cũ.

![Quét ngưỡng](report_assets/quet_nguong_val.png)

## 5. Hạn chế

1. **Chưa chấm bằng lon thật trên khay.** Ảnh khay tự chụp không có lon, lon trong ảnh khay là ảnh ghép.
2. **19 ảnh khay thật đúng hết, nhưng chưa chứng minh được gì nhiều**, vì các món trong đó cũng có trong tập train.
3. **Vật khác còn bị bỏ sót khoảng 30%**, nhất là ảnh nhiều đồ lộn xộn. Ước tính mẻ 12 vật lẫn 1 món rác chỉ bị trả đúng khoảng 75–80% ở ngưỡng 0,5.
4. Bước tiếp: chụp thêm ảnh khay có lon thật và đồ lạ, nhất là món máy nhận sai, rồi train tiếp.

**File liên quan:** `model/MODEL_CARD.md` · `model/y11s_1214_01/danh_gia/BAO_CAO_TRAIN.md` · `model/y11s_1214_01/danh_gia/KHAY.md` · `../plan_train_lai.md`
