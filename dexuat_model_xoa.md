# Đề xuất model nhận diện thay cho model hiện tại

Ngày tìm: 13/12/2026. File để duyệt, xem xong có thể xóa. **Chưa tải model nào, chưa đổi gì trong dự án.**

## 1. Kết luận nhanh

1. **Giống ý tưởng dự án nhất: Bower** (mục 3.1). Đây là model của một app tái chế đang chạy thật, nhận cả loại vật và chất liệu.
2. **Dễ cắm thử nhất: YOLO "can / plastic bottle"** (mục 3.2). Đúng 2 thứ trạm cần nhận, nhưng không có lớp rác nên không thay thế hoàn toàn được.
3. **Không model công khai nào có bằng chứng là tốt hơn hẳn model của bạn.** Nhiều model rác trên mạng chỉ đạt mAP50 từ 0,12 đến 0,50, trong khi model của bạn đạt 0,80 (mỗi bên đo trên ảnh riêng nên chỉ để tham khảo).
4. **Đề xuất:** chạy thử 1 và 2 trên cùng bộ ảnh với model của bạn. Song song, lấy thêm dữ liệu ở mục 4 và **chụp 100–300 ảnh thật tại khay/webcam** để train lại. Lý do ở mục 2.

## 2. Vì sao model hiện tại kém khi test thật

| Model hiện tại (YOLO11s, 3 nhãn, đo trên val) | Nhựa | Kim loại |
|---|---|---|
| Nhận đúng khi đã báo (precision, ngưỡng 0,85) | 97% | 99% |
| **Tìm ra được vật (recall, ngưỡng 0,85)** | **64%** | **69%** |

- Model ít nhầm, nhưng **bỏ sót khoảng 1/3 số vật**. Mẻ 10–15 vật vì thế gần như luôn có vật bị sót.
- Ảnh train gần như toàn từ internet, và 77% ảnh chỉ có 1 vật. Cảnh thật là nhiều vật trên khay, góc nhìn từ trên xuống.
- Đây là vấn đề chung của ngành. Benchmark [WasteBench](https://arxiv.org/abs/2611.39536) (11/2026) đo được:
  - Model train ở một bộ dữ liệu, mang sang bộ khác **chỉ giữ được 18–48% độ chính xác**.
  - Train thêm bằng **100 ảnh có nhãn của đúng nơi sử dụng** thì lấy lại được **77–93%** (so với train đủ dữ liệu ở nơi đó).

→ Chỉ thay bằng model của người khác thì nhiều khả năng vẫn gặp lại lỗi này. Ảnh chụp thật mới là phần tạo khác biệt lớn.

## 3. Các model đề xuất

### 3.1 Bower: `bowie-yolov8-multihead-trash-detection` (giống ý tưởng nhất)

| | |
|---|---|
| Link model | https://huggingface.co/BowerApp/bowie-yolov8-multihead-trash-detection |
| Link code | https://github.com/PantaPasen/seegull |
| Là gì | Model của app Bower, làm cùng Google.org. Chụp vật để biết đó là gì và bỏ vào đâu |
| Kiến trúc | YOLOv8m, 2 đầu ra: **22 loại vật** (Bottle, Can, Cup, Bag…) và **17 chất liệu** (Hard plastic, Metal, Glass, Paper…) |
| Dữ liệu train | Hơn 40.000 ảnh (theo tác giả) |
| File / giấy phép | 58 MB, ghi MIT |

**Số đo** (mình tính từ ma trận nhầm lẫn tác giả công bố, ảnh chụp bằng điện thoại; tác giả không ghi ngưỡng và không công bố mAP):

| Lớp | Tìm ra và gọi đúng (recall) | Đúng khi đã báo (precision) |
|---|---|---|
| Chai (Bottle) | 87% | 86% |
| Lon/hộp (Can/Tin) | 80% | 90% |
| Chất liệu kim loại | 85% | 74% |
| Chất liệu nhựa cứng | 71% | 61% (hay báo thừa trên nền) |

- **Ưu điểm:** phân biệt được chai nhựa với chai thủy tinh nhờ có chất liệu. Có sẵn nhiều loại rác để từ chối. Ảnh chụp điện thoại gần cảnh thật hơn.
- **Nhược điểm:**
  - Không chạy thẳng bằng `ultralytics` thường, phải cài [bản sửa riêng của Bower](https://github.com/PantaPasen/ultralytics). Nên cài ở môi trường Python riêng.
  - Hướng dẫn viết cho Linux, dự án không cập nhật từ 01/2025.
  - 29 trên 172 vật thủy tinh màu bị gọi là nhựa cứng.
- **Có lấy data về train lại được không? Chỉ một phần.** Họ công khai [1.440 ảnh kiểm định](https://huggingface.co/datasets/BowerApp/bower-waste-annotations) (khoảng 230 MB, MIT). Mình không thấy bộ 40.000 ảnh train được công khai. 1.440 ảnh này hợp làm **bộ chấm điểm độc lập** cho mọi model.

### 3.2 YOLO "can / plastic bottle" (dễ cắm thử nhất)

| | |
|---|---|
| Link model | https://github.com/An-Srey-Pov/Real-Time-Object-Detection-Tracking-and-Counting |
| Là gì | Phát hiện và đếm lon, chai nhựa qua webcam |
| Kiến trúc | 5 bản: YOLOv8s, v9s, v10s, 11s, 12s (tác giả chọn 12s để chạy thật) |
| Nhãn | `can`, `plastic bottle` |
| File / giấy phép | 15–65 MB mỗi bản. Repo **không ghi giấy phép** cho model |

- **Đánh giá:** repo mới (11/2026), README **không công bố mAP**, gần như chưa có ai đánh giá. Phải tự đo.
- **Ưu điểm:** định dạng YOLO nên cắm vào `yolo_detector.py` được ngay, chỉ cần thêm `"plastic bottle": "bottle"` vào `CLASS_MAP`.
- **Nhược điểm:** **không có nhãn rác**. Cốc giấy, chai thủy tinh có thể bị gọi nhầm là chai/lon. Phải dựa vào bước so nền khay hoặc ghép với nhãn `other` của model bạn.
- **Có data không? Có, đủ để train lại.** Bộ [can-and-bottle-detection](https://universe.roboflow.com/sreys-workspace/can-and-bottle-detection/dataset/8): 1.622 ảnh gốc, 1.283 chai và 1.140 lon, CC BY 4.0.

### 3.3 Roboflow "trash" (số đo cao nhất, nhưng bộ kiểm tra nhỏ)

| | |
|---|---|
| Link | https://universe.roboflow.com/trash-xac42/trash-syo9c |
| Nhãn | aluminum can, bottle, plastic bag, tetra pak, line |
| Số đo tác giả công bố | **mAP50 97,4%**, precision 94,8%, recall 95,1% |

- **Cần hiểu đúng con số 97,4%:** cả bộ chỉ có 1.315 ảnh, tập test 127 ảnh. Ảnh kiểm tra nhiều khả năng giống ảnh train, nên đừng kỳ vọng mức này ở trạm của bạn.
- **Nhược điểm:** nhãn `bottle` không tách nhựa với thủy tinh. Model chạy trên máy chủ Roboflow; việc tải file model về tùy gói tài khoản, mình chưa xác nhận được với gói của bạn.
- **Có data không? Có:** 1.315 ảnh, CC BY 4.0.

### 3.4 YOLOE-26 (nhận vật theo chữ bạn gõ)

| | |
|---|---|
| Link | https://docs.ultralytics.com/models/yoloe |
| Là gì | Gõ "plastic bottle", "aluminum can", "paper cup"… là tìm, không cần train trước |
| Số đo | Bản lớn nhất khoảng 40,6 AP trên LVIS (bộ vật dụng chung, không phải rác) |

- **Ưu điểm:** chạy với `ultralytics` 8.4 bạn đang có. Thêm loại rác mới chỉ bằng cách gõ tên. Hợp để **gán nhãn tự động** cho ảnh bạn chụp.
- **Nhược điểm:** chưa có số đo cho chai/lon. Trong WasteBench, model kiểu này tốt nhất chỉ đạt mAP50 0,424 khi chưa train thêm.
- **Data:** không cần để chạy. Train thêm được bằng dữ liệu của bạn.

### 3.5 Đã xem, không đề xuất

| Model | mAP50 công bố | Lý do loại |
|---|---|---|
| [khanhromvn/waste-detection-yolo11](https://huggingface.co/khanhromvn/waste-detection-yolo11) | 0,495 | Gộp chai, lon, giấy, thủy tinh thành 1 nhãn "tái chế" nên không tính tiền được |
| [ShihoAI/yolov8s-garbage-detection](https://huggingface.co/ShihoAI/yolov8s-garbage-detection) | 0,394 | Thấp, dữ liệu ít |
| [CatSat/yolov11-litter-materials](https://huggingface.co/CatSat/yolov11-litter-materials) | 0,291 | Rác ngoài trời, dữ liệu TACO bạn đã có |
| [jeremy-rico/litter-detection](https://github.com/jeremy-rico/litter-detection) | 0,12–0,14 | Rất thấp, 60 nhãn |
| [HrutikAdsare/waste-detection-yolov8](https://huggingface.co/HrutikAdsare/waste-detection-yolov8) | không ghi (recall nhựa khoảng 63%) | Không hơn model của bạn, khoảng 250 ảnh mỗi nhãn |
| [neyronka/object_detection_can_bottle](https://universe.roboflow.com/neyronka/object_detection_can_bottle) | 0,834 | Precision chỉ 50%, 400 ảnh |
| [esapzoi/litter-detection-yolov8](https://huggingface.co/esapzoi/litter-detection-yolov8) | không ghi | Nhiều lượt tải nhưng chỉ có 1 nhãn "Litter", train 8 epoch |
| [smartwaste](https://universe.roboflow.com/smartwaste/smartwaste-btnmi) | 0,957 | Đúng chai/lon, 9.676 ảnh, nhưng giấy phép ghi **Private** |

## 4. Dữ liệu bạn có thể tự tải về train lại

**Train trên máy bạn được.** RTX 4060 8 GB đã train YOLO11s với 5.838 ảnh trong 1 giờ 57 phút (80 epoch). Gộp lên khoảng 15.000 ảnh thì ước tính 5 giờ.

| Ưu tiên | Bộ dữ liệu | Số ảnh | Vì sao nên lấy | Giấy phép |
|---|---|---|---|---|
| ⭐ 1 | [7 classes bottles](https://universe.roboflow.com/bottles-classification-for-reverse-vending-machine/7-classes-bottles) | 3.634 | **Làm riêng cho máy đổi chai lon.** Lon, chai nhựa, chai thủy tinh × 3 cỡ, mỗi nhãn khoảng 400. Chai thủy tinh dùng làm `other` | CC BY 4.0 |
| ⭐ 2 | [YOLO Waste Detection](https://universe.roboflow.com/projectverba/yolo-waste-detection) | 5.460 | 1.878 lon, 1.257 chai nhựa, cùng nhiều loại rác (thủy tinh, bìa, túi, cốc) để tăng `other` | CC BY 4.0 |
| ⭐ 3 | [can-and-bottle-detection](https://universe.roboflow.com/sreys-workspace/can-and-bottle-detection/dataset/8) | 1.622 | Đúng 2 nhãn chai/lon | CC BY 4.0 |
| 4 | [Can and Plastic Bottle](https://universe.roboflow.com/craft-it/can-and-plastic-bottle) | 2.048 | 989 chai, 1.058 lon | CC BY 4.0 |
| 5 | [WaRP-D](https://www.kaggle.com/datasets/parohod/warp-waste-recycling-plant-dataset) | 2.974 | **Nhiều vật trong 1 ảnh, chai bẹp, đè nhau** trên băng chuyền nhà máy. Cả gói 0,84 GB | CC0 |
| 6 | [SortWaste](https://sortwaste.di.ubi.pt/) | 5.261 (hơn 87.000 khung) | Nhìn từ trên xuống, rất dày vật. Nặng 11–12 GB và cảnh khó, chỉ nên lấy một phần | CC BY 4.0 (theo WasteBench) |
| Chấm điểm | [bower-waste-annotations](https://huggingface.co/datasets/BowerApp/bower-waste-annotations) | 1.440 | Không train, để dành so sánh công bằng các model | MIT |

- Số liệu Roboflow lấy từ API ngày 13/12/2026.
- Bạn đã có sẵn: Drinking Waste, Garbage 12 lớp, TACO, bottle-can-detector, tin-and-aluminum-cans, COCO, Open Images.
- Các bộ trên Roboflow hay chép ảnh của nhau, nên phải lọc trùng trước khi gộp.

## 5. Cách làm đề xuất

1. **So sánh công bằng:** chạy model hiện tại, Bower và YOLO can/bottle trên cùng 2 bộ ảnh: 1.440 ảnh Bower và ảnh chụp thật của bạn. Ảnh Bower có lợi cho model Bower (ảnh cùng nguồn), nên kết quả trên ảnh thật của bạn mới là căn cứ chính.
2. **Chụp 100–300 ảnh thật:** nhiều vật trên khay, đủ chai bẹp, lon móp, chai trong suốt, vài loại rác. Mình có thể gán nhãn sẵn để bạn chỉ sửa.
3. **Train lại** từ model đang có, thêm dữ liệu ưu tiên 1–5 và ảnh thật. Giữ 3 nhãn nhựa / kim loại / khác.
4. **Chỉ thay** khi model mới tốt hơn trên ảnh thật của bạn.

## 6. Lưu ý trước khi tải

- File `.pt` có thể chứa mã chạy ngầm. Model của người lạ nên mở ở môi trường riêng, không mở thẳng trong dự án.
- YOLO của Ultralytics theo giấy phép AGPL-3.0. Làm đồ án, demo thì ổn; nếu kinh doanh thì cần xem kỹ lại, kể cả khi tác giả ghi "MIT".

## 7. Cần bạn trả lời

1. "Test thực tế" là test bằng **webcam cầm tay**, hay bằng **ảnh khay trong mô phỏng 3D**? Hai trường hợp cần ảnh train khác nhau.
2. Lỗi hay gặp nhất là **không nhận ra** vật, hay **nhận nhầm** loại? Vật nào hay bị nhất?
3. Bạn có thể chụp 100–300 ảnh thật không?
4. Trước đây bạn chốt "model phải tự train". Giờ dùng thẳng model của người khác có được không, hay chỉ dùng làm điểm xuất phát để train tiếp?
