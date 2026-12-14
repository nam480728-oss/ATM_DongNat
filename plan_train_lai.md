# Plan train lại model cho demo khay + camera cố định

> **Cập nhật:** 13/12/2026, bản 4 (giảm ảnh khay trống, chốt 3 câu hỏi cuối). **Trạng thái (14/12/2026): ĐÃ DUYỆT, ĐÃ LÀM XONG DATA, ĐANG TRAIN `y11s_1214_01`.** Data nằm ở `models/data_final/`, số liệu đúng xem `models/data_final/BAO_CAO.md` (một số con số ước lượng trong plan này, nhất là của Roboflow, cao hơn thực tế).
> Chưa sửa nhãn, chưa tải dữ liệu, chưa ghép ảnh, chưa train.
> **Cách demo:** đặt vật lên khay, camera điện thoại nối USB gắn cố định nhìn xuống, model vẽ khung realtime cho **chai nhựa / lon / vật khác**.
> **Việc của bạn:** chụp 162 ảnh, hướng dẫn chi tiết ở [mục 4](#4-việc-bạn-cần-làm-chụp-162-ảnh-khay). Không còn câu hỏi nào, chỉ chờ bạn nhắn "duyệt".

## 0. Những gì bạn đã chốt

| # | Nội dung | Quyết định |
|---|---|---|
| 1 | Quy ước nhãn | `plastic` = chỉ **chai nhựa PET** và chai nước uống thông dụng. `metal` = chỉ **lon nước ngọt, lon bia**. Còn lại là `other` |
| 2 | Dữ liệu | Dùng dữ liệu có sẵn trên máy, **cộng 3 bộ công khai tải thêm**, cộng ảnh khay bạn chụp (**lựa chọn C**) |
| 3 | Cách train | **Chuẩn bị dữ liệu thật chuẩn rồi train một lần** |
| 4 | Mục tiêu | Đồng ý như mục 1 |
| 5 | Cân bằng nhãn | `other` **không được nhiều hơn** chai, cũng không nhiều hơn lon ([mục 5.5](#55-cân-bằng-nhãn-và-chống-overfit)) |
| 6 | Đồ vật | Đủ 26 món: 8 chai, 8 lon, 10 vật khác |
| 7 | Lúc demo | Tối đa **10 món** trên khay, **không đè nhau** |
| 8 | Camera | Điện thoại **Android**, nối USB, gắn cố định |

## 1. Mục tiêu

| | Cần đạt trên ảnh khay thật |
|---|---|
| Chai nhựa, lon: đúng khung và đúng loại | **≥ 95%** |
| Vật khác được khoanh, chỉ dùng model | ≥ 85% |
| Vật khác được bắt, model + so nền khay | **≥ 95%** |
| Vật khác bị nhận nhầm thành chai/lon | **≤ 2%** |
| Khay trống mà vẫn vẽ khung | 0 ảnh |
| Tốc độ | ≥ 20 FPS (model hiện tại: 114 FPS) |

## 2. Vì sao model hiện tại yếu

1. **Nhãn quá rộng:** `plastic` gồm cả ly, hộp, hũ, can sữa; `metal` gồm cả đồ hộp, hộp sơn.
2. **Thiếu ảnh nhiều vật:** chỉ 21% ảnh train có từ 2 vật trở lên. Ảnh 4–9 vật chỉ nhận đúng 46% chai.
3. **Chưa từng thấy khay và camera của bạn.**
4. **Hay bỏ sót `other`:** ở ngưỡng 0,6 chỉ bắt được 37%.
5. **Yếu khi vật nghiêng, ảnh mờ, nhiễu** (theo bài giả lập).

## 3. Quy ước nhãn mới

| Nhãn | Gồm | Không gồm (chuyển sang `other`) |
|---|---|---|
| `plastic` | Chai nước suối, nước ngọt, trà, nước tăng lực bằng nhựa. Trong hay màu, nguyên hay bẹp, có hay không có nắp và nhãn | Ly, hộp, hũ, khay nhựa, túi nilon, can sữa nhựa đục, chai dầu gội, chai nước rửa, bình xịt |
| `metal` | Lon nước ngọt, lon bia, lon nước tăng lực. Nguyên hay móp | Lon đồ hộp, hộp sơn, bình xịt kim loại, hộp bánh, giấy bạc |
| `other` | Mọi thứ còn lại: thủy tinh, giấy, pin, đồ ăn, đồ điện tử... | – |

Theo quy ước này, **chai dầu gội và can sữa nhựa đục là `other`**, dù cũng là chai nhựa, vì không phải PET đựng nước uống.

### Ảnh hưởng đến dữ liệu đang có

| Nguồn | Số khung `plastic`/`metal` trong train | Xử lý |
|---|---|---|
| Drinking Waste – chai PET | 527 | Giữ |
| Drinking Waste – lon nhôm | 544 | Giữ |
| Drinking Waste – can sữa HDPE | 520 | Chuyển hết sang `other`, chỉ giữ khoảng 200 ảnh, bỏ phần còn lại |
| Garbage 12 – nhựa | 384 | Soát từng khung, vì lẫn nhiều hộp, hũ |
| Garbage 12 – kim loại | 193 | Soát từng khung, vì phần lớn ảnh mẫu là đồ hộp, hộp sơn |
| TACO | 724 | Dùng tên loại gốc trong bộ dữ liệu (chai nhựa trong, lon nước, đồ hộp...) |
| Open Images | khoảng 1.470 | Soát từng khung bằng CLIP |
| Roboflow bottle-can-detector | 635 | Đã đúng chai/lon, chỉ soát nhanh |

Nhãn `plastic` sẽ giảm ít nhất 520 trong 2.758 khung, nên cần bù thêm chai PET (mục 5.2).

## 4. Việc bạn cần làm: chụp 162 ảnh khay

| Phần | Số ảnh | Dùng để | Khi nào chụp |
|---|---|---|---|
| 1. Khay trống | 12 | Làm nền để ghép ảnh và so nền | Trước khi ghép ảnh |
| 2. **Ảnh để train** | **100** | Cho model học | Trước khi train |
| 3. Ảnh để chấm | 50 | Đo xem đã đạt 95% chưa, model không được học | Cùng buổi cho tiện |

Tổng thời gian khoảng 1 giờ 30 phút, chưa tính dựng khay. Cách dựng khay và camera ở [mục 7](#7-nâng-cấp-phần-demo).

### 4.1 Chuẩn bị đồ: khoảng 26 món, chia 2 nhóm

| | Nhóm TRAIN (16 món) | Nhóm CHẤM (10 món) |
|---|---|---|
| Chai nhựa PET | 5 chai | 3 chai |
| Lon nước ngọt, lon bia | 5 lon | 3 lon |
| Vật khác | 6 món | 4 món |

- **Một món chỉ thuộc một nhóm.** Hai chai cùng hãng, cùng mẫu cũng tính là một món. Ví dụ nhóm TRAIN có chai Aquafina thì nhóm CHẤM không dùng Aquafina.
- **Chai:** chọn khác nhau về cỡ và màu, có cả chai trong suốt, chai màu, chai không nhãn.
- **Vật khác, ưu tiên thứ dễ nhầm với chai/lon:** chai thủy tinh, ly nhựa, lon đồ hộp, chai dầu gội, hộp sữa giấy. Thêm vài thứ thường gặp: vỏ bánh, túi nilon, giấy vo, pin, điều khiển.
- Chai, lon đã uống hết. Chụp dạng nguyên trước, **dạng bẹp, móp chụp sau cùng**.

### 4.2 Phần 1: 12 ảnh khay trống

Camera cố định nên chụp nhiều ảnh trong cùng điều kiện sẽ ra ảnh giống hệt nhau, không có thêm giá trị. Vì vậy mỗi kiểu chỉ cần 3 ảnh, và **phải thay đổi một thứ** giữa các kiểu:

| Số ảnh | Thay đổi gì | Để làm gì |
|---|---|---|
| 3 | Không đổi gì, giống hệt lúc demo | Làm nền chuẩn; 3 ảnh để khử nhiễu hạt |
| 3 | Tối hơn: tắt bớt đèn, mỗi ảnh một mức | Model quen ánh sáng yếu |
| 3 | Sáng hơn hoặc đổi hướng đèn, mỗi ảnh một kiểu | Model quen bóng và vệt sáng khác nhau |
| 3 | Nhích hoặc xoay nhẹ khay vài cm, mỗi ảnh một vị trí | Phòng khi lúc demo khay đặt lệch |

Dán băng keo đánh dấu vị trí chuẩn của khay. **Chụp 3 ảnh nhích khay sau cùng**, khi đã xong cả phần 2 và phần 3, rồi chuyển chúng vào thư mục `khay_trong`.

### 4.3 Phần 2: 100 ảnh để train (chỉ dùng nhóm TRAIN)

| Mã | Ảnh như thế nào | Số ảnh | Cách chụp cụ thể |
|---|---|---|---|
| T1 | **Một chai** trên khay | 15 | 5 chai × 3 ảnh: nằm ngang, nằm chéo, bóp bẹp |
| T2 | **Một lon** trên khay | 15 | 5 lon × 3 ảnh: nằm, dựng đứng (thấy nắp lon), bóp móp |
| T3 | **Một vật khác** trên khay | 12 | 6 món × 2 ảnh, hai hướng khác nhau |
| T4 | **Chỉ chai và lon**, 2–4 món | 18 | Trộn số lượng: 1 chai 1 lon, 2 chai 1 lon, 1 chai 3 lon... |
| T5 | **Chai + lon + vật khác**, 4–6 món | 20 | Mỗi ảnh có đủ 3 loại. Đây là cảnh giống demo nhất |
| T6 | **Nhiều món**, 7–10 món | 10 | Đặt sát nhau, chạm nhau được nhưng **không đè lên nhau** |
| T7 | **Chỉ vật khác**, 2–5 món | 5 | Không có chai hay lon nào |
| T8 | **Cảnh khó** | 5 | Món ở sát mép khay, đèn hơi tối, có vệt lóa nhẹ trên chai/lon |
| | **Cộng** | **100** | |

Tính ra khoảng 110 chai, 110 lon và 90 vật khác, nên phần ảnh này đã cân bằng sẵn.

### 4.4 Phần 3: 50 ảnh để chấm (chỉ dùng nhóm CHẤM)

| Mã | Ảnh như thế nào | Số ảnh |
|---|---|---|
| C1 | Một món, lần lượt từng món | 10 |
| C2 | Chỉ chai và lon, 2–4 món | 10 |
| C3 | Chai + lon + vật khác, 3–8 món | 20 |
| C4 | Chỉ vật khác | 5 |
| C5 | Vật dễ nhầm đặt cạnh nhau, như chai thủy tinh cạnh chai nhựa, đồ hộp cạnh lon nước | 5 |
| | **Cộng** | **50** |

### 4.5 Quy tắc khi chụp

**Nên:**
- Sau **mỗi ảnh** phải đổi vị trí và xoay hướng ít nhất một nửa số món.
- Dùng khắp mặt khay: giữa, góc, mép.
- Để vật nằm đủ kiểu: nhãn ngửa lên, nhãn úp xuống, đầu chai quay mọi hướng.

**Không:**
- Không để tay, điện thoại khác hay bóng người trong ảnh.
- Không chồng vật lên nhau.
- Không chụp liên tiếp nhiều ảnh y hệt: 10 ảnh giống nhau chỉ có giá trị như một ảnh.
- Không di chuyển camera hay khay giữa các phần (trừ 3 ảnh nhích khay ở mục 4.2).
- Không zoom, không dùng bộ lọc hay chế độ làm đẹp.

### 4.6 Cách lưu

1. Cắm điện thoại qua USB, bật chế độ Webcam (hoặc mở DroidCam, Iriun).
2. Bấm đúp `models/chup_data.html` (mở bằng Chrome hoặc Edge), chọn thư mục `models/data_tu_chup`.
3. Trang chỉ lần lượt từng ảnh cần chụp: bấm **Chụp**, xem lại, rồi **Lưu** hoặc **Chụp lại**. Món bóp bẹp và 3 ảnh nhích khay tự xếp xuống cuối.

Thư mục con tự tạo, ví dụ:

| Thư mục trong `data_tu_chup` | Nội dung |
|---|---|
| `khay_trong/1_giong_luc_demo/` | Khay trống, mỗi kiểu một thư mục |
| `train/T1_mot_chai/chai_1/` | Ảnh một món: mỗi món một thư mục |
| `train/T5_du_ba_loai/2chai_2lon_1khac/` | Ảnh nhiều món: thư mục ghi số món trong ảnh |
| `cham/C1_mot_mon/lon_6/` | Món của nhóm CHẤM đánh số tiếp theo nhóm TRAIN, nên không trùng mã |

`danh_sach.json` ghi từng ảnh: mã, món, kiểu đặt, số chai, lon, vật khác, giờ chụp. Khi vẽ khung nhãn, số khung phải khớp với số này.

Không cần vẽ khung hay đặt tên từng ảnh. Nên chụp thử 5 ảnh đầu gửi mình xem trước, để khỏi phải chụp lại cả buổi.

## 5. Chuẩn bị dữ liệu

Làm trong **thư mục mới** `models/data_final/`. Dữ liệu cũ `models/data_da_xu_ly/` giữ nguyên.

### 5.1 Sửa nhãn theo quy ước mới

1. Nguồn có sẵn tên loại (Drinking Waste, TACO): đổi theo tên loại.
2. Nguồn còn lại: CLIP chấm từng khung là chai PET, lon nước hay loại khác.
3. Khung không chắc chắn: xuất trang ảnh để soát bằng mắt. Mình soát trước, chỉ gửi bạn những khung còn phân vân.
4. Sửa cả train, val và test để chấm theo cùng một quy ước.

### 5.2 Lấy thêm chai PET và lon từ dữ liệu thô đã có trên máy

| Nguồn trên máy | Có | Đang dùng |
|---|---|---|
| Drinking Waste – chai PET | 1.496 ảnh | 780 |
| Drinking Waste – lon nhôm | 1.083 ảnh | 749 |
| Roboflow bottle-can-detector | 2.001 ảnh | 698 |
| Roboflow tin-and-aluminum-cans | 679 ảnh, khoảng 5.900 khung | gần như chưa dùng |

Lần trước một phần bị loại do trùng hoặc không đạt. Mình sẽ xem lại lý do loại, chỉ lấy ảnh không trùng và không lẫn vào val/test.

### 5.3 Tải thêm (bạn đã đồng ý hướng này)

Vì chỉ train một lần nên cần có đủ dữ liệu ngay từ đầu. Mình báo dung lượng hai bộ Roboflow cho bạn trước khi tải.

| Bộ | Số ảnh | Lấy để làm gì |
|---|---|---|
| [7 classes bottles](https://universe.roboflow.com/bottles-classification-for-reverse-vending-machine/7-classes-bottles) | 3.634 | Chai nhựa, lon, chai thủy tinh cho máy đổi chai. Sát bài toán nhất |
| [WaRP-D](https://www.kaggle.com/datasets/parohod/warp-waste-recycling-plant-dataset) | 2.974 (0,84 GB) | Chai bẹp, nhiều vật trong một ảnh |
| [YOLO Waste Detection](https://universe.roboflow.com/projectverba/yolo-waste-detection) | 5.460 | Thêm nhiều loại `other` |

Cả ba phải lọc trùng và sửa theo quy ước ở mục 3 trước khi gộp.

### 5.4 Ghép ảnh nhiều vật trên khay

- **Nền:** 12 ảnh khay trống của bạn, đổi thêm độ sáng và màu nhẹ để không lặp lại y hệt.
- **Vật:** cắt từ ảnh **tập train** và 42 ảnh một vật (T1–T3) bạn chụp. Không lấy từ val, test, ảnh chấm. TACO có sẵn đường viền nên cắt sạch; nguồn khác tách nền tự động và bỏ vật cắt lỗi.
- Mỗi ảnh 2–10 vật, không đè nhau, đúng như lúc demo. Tỉ lệ mặc định **36% chai, 36% lon, 28% vật khác**, chỉnh lại để bù nhãn đang thiếu.
- Xoay từng vật 0–360° **trước khi** tính khung để khung ôm sát. Thêm bóng đổ, mờ nhẹ, nhiễu, đổi sáng.
- **Tạo 50 ảnh cho bạn duyệt trước**, đạt mới tạo khoảng 4.000 ảnh.

Hạn chế: chai trong suốt cắt ra vẫn dính màu nền cũ. Mình sẽ ưu tiên chai có nhãn, có màu và chai chụp trên nền tối.

### 5.5 Cân bằng nhãn và chống overfit

Bạn lo đúng chỗ. Đây là hai lỗi khác nhau, plan xử lý cả hai:

| Lỗi | Nghĩa là | Dấu hiệu |
|---|---|---|
| **Mất cân bằng nhãn** | `other` quá nhiều nên model nghiêng về đoán `other`, bỏ sót chai/lon | Chai/lon đúng thấp, `other` cao |
| **Overfit** | Model học thuộc ảnh train, gặp ảnh mới thì kém | Điểm train tăng nhưng điểm val đứng hoặc giảm |

**Mức cân bằng phải đạt, tính theo số khung trong tập train:**

| Nhãn | Tỉ lệ mục tiêu | Giới hạn |
|---|---|---|
| `plastic` | 35–37% | Chai và lon chênh nhau không quá 10% |
| `metal` | 35–37% | như trên |
| `other` | 26–30% | **Luôn ít hơn chai và ít hơn lon** |

Hiện tại, tập train có 2.758 chai, 2.328 lon và **3.916 `other`**, tức `other` đang nhiều nhất (44%). Sau khi chuyển ly, hộp, hũ sang `other` sẽ còn lệch hơn nếu không xử lý.

**Cách cân bằng, theo thứ tự:**

1. **Bỏ bớt ảnh chỉ có `other`**, bỏ loại đang nhiều và giống nhau trước.
2. **Giới hạn từng loại trong `other`:** không loại nào quá 15% số khung `other`, để nhãn này đa dạng chứ không chỉ đông.
3. **Thêm chai PET và lon** từ mục 5.2 và 5.3.
4. **Dùng ảnh ghép để bù** nhãn còn thiếu.

**Không xóa riêng khung `other` trong ảnh có nhiều vật.** Vật vẫn còn trong ảnh mà không có khung thì model sẽ học rằng đó là nền, và càng bỏ sót rác. Muốn bớt thì bỏ cả ảnh.

**Chống overfit:**

- Mỗi vật cắt ra dùng không quá khoảng 15 lần trong ảnh ghép.
- 100 ảnh khay chỉ lặp 5 lần, khoảng 3% tập train.
- Train, val, test không có ảnh trùng; món ở nhóm CHẤM không xuất hiện trong train.
- Dừng sớm khi val không tốt lên sau 25 epoch, và lấy epoch tốt nhất trên val chứ không lấy epoch cuối.
- Báo cáo có biểu đồ train và val đặt cạnh nhau để bạn tự kiểm tra.

### 5.6 Kiểm tra trước khi train

Chỉ train một lần nên phải qua hết các mục này mới bắt đầu:

- [ ] Không ảnh nào trùng giữa train, val và test.
- [ ] **`other` ít hơn chai và ít hơn lon; chai và lon chênh không quá 10%.** Gửi bạn bảng số lượng trước khi train.
- [ ] Không loại nào chiếm quá 15% số khung `other`.
- [ ] Soát ngẫu nhiên 200 khung mỗi nhãn, sai không quá 2%.
- [ ] Ít nhất 40% ảnh train có từ 2 vật trở lên.
- [ ] Có ảnh nền không vật, gồm khay trống.
- [ ] Bạn đã duyệt 50 ảnh ghép và khung của 100 ảnh khay.
- [ ] Chạy thử 2 epoch trên 10% dữ liệu không lỗi.

## 6. Train một lần

Giữ **YOLO11s, 3 nhãn**, train tiếp từ `models/model/best.pt`. Model cũ giữ nguyên để quay lại khi cần.

| | Ước tính |
|---|---|
| Ảnh train | khoảng 16.000 (cũ đã sửa nhãn + lấy thêm + tải thêm + 4.000 ảnh ghép + 100 ảnh khay lặp 5 lần). Số chính xác có sau khi lọc trùng và cân bằng |
| Thời gian | **khoảng 5 giờ 20 phút** cho 80 epoch trên RTX 4060 |

Tính theo lần train trước: 5.838 ảnh, 80 epoch, 1 giờ 57 phút. Nên chạy buổi tối, cắm sạc, tắt chế độ ngủ. Nếu bị ngắt thì train tiếp được, không mất từ đầu.

| Tham số | Cũ | Mới | Lý do |
|---|---|---|---|
| Khởi tạo | COCO | `best.pt` hiện tại | Tận dụng phần đã học |
| `flipud` | 0.1 | 0.5 | Nhìn từ trên xuống, vật nằm hướng nào cũng có |
| `mixup` | 0.1 | 0.0 | Ảnh chồng mờ không giống khay thật |
| `hsv_v` | 0.4 | 0.5 | Ánh sáng thay đổi |
| `degrees` | 5 | giữ 5 | Xoay cả ảnh làm khung phình to; từng vật đã được xoay ở bước ghép |
| `imgsz` | 640 | giữ 640 | Thử 960 và 1280 trên model cũ nhìn chung kém hơn |
| `epochs` / `patience` | 80 / 50 | 80 / 25 | Dừng sớm khi không còn tốt lên |

**Nói trước cho rõ:** chuẩn bị kỹ làm tăng khả năng đạt ngay, nhưng không ai bảo đảm được một lần train là đủ. Nếu chưa đạt, mình sẽ chỉ ra lỗi nằm ở đâu và hỏi bạn trước khi train lại.

## 7. Nâng cấp phần demo

Làm trong `models/scripts/test_came.py`, không đụng trạm trên web:

1. ✅ Đã xong: ngưỡng chai/lon 0,6, `other` 0,3, phím `S` lưu ảnh vào `models/data_khay/goc/`.
2. **Gộp khung trùng:** mỗi vật chỉ giữ một khung.
3. **So nền khay:** phím `B` học khay trống. Vùng có vật mà model không khoanh thì vẽ khung "VẬT LẠ". Dùng lại `app/detection/background.py`.
4. **Chỉ xét trong khay**, bỏ qua mọi thứ ngoài mép khay.
5. **Giữ khung ổn định** qua vài khung hình để không chớp tắt.

So nền là lớp bổ sung: chai/lon bị model bỏ sót cũng sẽ bị báo "VẬT LẠ". Vì vậy chỉ bật sau khi model mới đạt.

### Bố trí khay và camera (bạn làm)

| Thứ | Cách làm |
|---|---|
| Khay | Một màu, **nhám, tối** (xanh lá đậm hoặc xám đậm), khoảng 40 × 60 cm |
| Camera | Điện thoại kẹp **cố định**, nhìn thẳng xuống, thấy trọn khay |
| Nối USB | Một số máy Android 14 trở lên có sẵn chế độ "Webcam" khi cắm USB. Máy không có thì dùng app như DroidCam hoặc Iriun |
| Khóa camera | Khóa lấy nét, phơi sáng, cân bằng trắng nếu app cho phép |
| Ánh sáng | Đèn chiếu đều, không có bóng tay và vệt lóa |

Chụp ảnh và lúc demo phải dùng **cùng một bố trí**. Lệnh chạy thử:

```
cd D:\ATM_Dong_Nat\models\scripts
python test_came.py --cam 1 --hd
```

## 8. Chấm, thay model và thứ tự công việc

- Chọn epoch trên tập val đã sửa nhãn, kèm một phần ảnh ghép để riêng.
- Chấm model cũ và mới trên 50 ảnh khay thật. Model cũ học theo quy ước cũ nên sẽ thiệt ở ly, hộp, hũ; báo cáo sẽ tách riêng phần này.
- Chấm tập test cũ đúng một lần cho model được chốt.
- **Chỉ thay `models/model/best.pt` khi model mới tốt hơn và bạn đồng ý.**

| # | Việc | Ai | Ước tính |
|---|---|---|---|
| 1 | Duyệt plan, nhắn "duyệt" | Bạn | – |
| 2 | Dựng khay, camera, chụp 5 ảnh thử cho mình xem | Bạn | 30 phút |
| 3 | Chụp 162 ảnh theo mục 4 | Bạn | 1 giờ 30 phút |
| 4 | Sửa nhãn theo quy ước mới | Mình | 2–3 giờ |
| 5 | Tải và lấy thêm dữ liệu, lọc trùng, sửa nhãn | Mình | 2–4 giờ |
| 6 | Vẽ khung sẵn cho 150 ảnh khay có vật, làm công cụ sửa khung | Mình | 1–2 giờ |
| 7 | Duyệt khung ảnh khay và các khung còn phân vân | Bạn | khoảng 1 giờ 30 phút |
| 8 | Ghép 50 ảnh cho bạn duyệt, rồi ghép 4.000 ảnh | Mình, bạn duyệt | 1–2 giờ |
| 9 | Cân bằng nhãn, kiểm tra theo mục 5.6, gửi bảng số lượng | Mình, bạn duyệt | 30 phút |
| 10 | Train một lần | Máy chạy | khoảng 5 giờ 20 phút |
| 11 | Chấm trên 50 ảnh khay, báo cáo | Mình | 30 phút |
| 12 | Nâng cấp phần demo | Mình | 1–2 giờ |

Việc 4 và 5 không cần chờ ảnh khay, nên mình làm song song lúc bạn chụp.

### Rủi ro

| Rủi ro | Cách xử lý |
|---|---|
| Ảnh khay chụp quá giống nhau | Gửi mình xem 5 ảnh đầu; làm theo quy tắc ở mục 4.5 |
| Còn ít chai PET sau khi thu hẹp nhãn | Mục 5.2 và 5.3 |
| `other` quá nhiều, lấn át chai/lon | Cân bằng theo mục 5.5, không đạt thì chưa train |
| `other` ít đi nên dễ sót rác | Giữ đa dạng loại, ngưỡng `other` thấp hơn, cộng so nền khay |
| Chai PET và chai thủy tinh trong dễ nhầm | Thêm chai thủy tinh vào `other`; báo cáo riêng loại này |
| Camera hoặc khay xê dịch | Bấm `B` học lại khay trống |
| Lần train trước từng tràn RAM | Giữ `workers: 1`, đóng ứng dụng nặng khi train |

## 9. Chờ duyệt

Các câu hỏi đã được trả lời hết (mục 0). Nếu đồng ý plan, bạn nhắn **"duyệt"**. Sau đó mình làm việc 4 và 5, còn bạn làm việc 2 và 3.
