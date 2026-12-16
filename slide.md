# Kịch bản gọi vốn PEACE – ATM Đồng Nát

12 slide, 1 người nói. Phần slide khoảng 8 phút, demo ngay sau slide 12 khoảng 1 phút 30 giây. Tổng khoảng 9 phút 30 giây.

**Chỗ cần bạn điền** để trong ngoặc vuông, ví dụ [số tiền]. Tìm dấu `[` để không sót.

Mỗi slide gồm:
- **Trên slide**: chữ đưa lên slide, càng ít càng tốt.
- **Hình**: hình nên dùng và chỗ lấy.
- **Lời nói**: nói lại bằng lời của bạn. Đừng chép lên slide.

| Slide | Nội dung | Thời gian | Đồng hồ khi xong |
|---|---|---|---|
| 1 | Tên project | 15 giây | 0:15 |
| 2 | Giới thiệu team | 20 giây | 0:35 |
| 3 | Vấn đề | 45 giây | 1:20 |
| 4 | Giải pháp | 40 giây | 2:00 |
| 5 | Quy trình hoạt động của ATM | 45 giây | 2:45 |
| 6 | Model AI, dữ liệu, train và test | 55 giây | 3:40 |
| 7 | Kết quả: biểu đồ loss và độ chính xác | 60 giây | 4:40 |
| 8 | Hệ thống quản lý nhiều trạm | 30 giây | 5:10 |
| 9 | Thị trường và điểm khác biệt | 40 giây | 5:50 |
| 10 | Mô hình kinh doanh | 45 giây | 6:35 |
| 11 | Chi phí, thời gian làm và lời lãi | 65 giây | 7:40 |
| 12 | Kết và chuyển sang demo | 15 giây | 7:55 |
| Demo | Demo trực tiếp | 90 giây | 9:25 |

**Nếu bị trễ giờ:** slide 8 chỉ nói câu đầu. Đừng cắt slide 7, 11 và demo.

---

## Slide 1 – Tên project (15 giây) – bạn tự làm

**Trên slide**
- PEACE – ATM Đồng Nát
- Đổi chai nhựa, lon nhôm lấy tiền
- [Tên cuộc thi, ngày]

**Hình:** `app/static/ui/img/hero.webp`, phủ kín slide.

**Lời nói gợi ý**
> Xin chào ban giám khảo. Em đại diện nhóm giới thiệu PEACE, chiếc ATM Đồng Nát: bỏ chai, lon vào và nhận lại tiền.

---

## Slide 2 – Giới thiệu team (20 giây) – bạn tự làm

**Trên slide:** ảnh, tên và một việc chính của từng người. Nên nêu việc đã làm được, không chỉ ghi chức danh.

**Lời nói gợi ý**
> Nhóm em có [số] người. [Tên] làm AI, [tên] làm web, [tên] làm mô phỏng 3D. Những gì mọi người sắp xem đều do nhóm tự làm.

---

## Slide 3 – Vấn đề (45 giây)

**Mục đích:** cho thấy chai có giá trị mà vẫn bị bỏ đi.

**Trên slide**
- Tiêu đề: **Một nửa số chai nhựa ở Việt Nam không được thu gom**
- **1,8 triệu tấn** rác nhựa mỗi năm
- Chai PET: chỉ khoảng **50%** được thu gom
- Dòng nhỏ: Nguồn: Bộ Tài nguyên và Môi trường qua VOV, 2023 · Nghiên cứu của Eunomia cho Đại sứ quán Na Uy

**Hình:** ảnh thùng rác lẫn chai, lon (nên tự chụp).

**Lời nói**
> Mỗi năm Việt Nam thải ra khoảng 1,8 triệu tấn rác nhựa. Riêng chai nhựa đựng nước, chỉ khoảng một nửa được thu gom.
> Chai bán được tiền, vậy sao vẫn nằm trong thùng rác?
> Vì một vài cái chai thì quá ít để đem bán. Vì không phải lúc nào cũng gặp người thu mua. Và khi đã bỏ lẫn vào rác, chai bị bẩn và mất giá.
> Người ta không thiếu ý thức. Người ta thiếu một chỗ đổi đủ tiện.

**Câu chuyển:** "PEACE là chỗ đổi đó."

---

## Slide 4 – Giải pháp (40 giây)

**Trên slide**
- Tiêu đề: **Bỏ chai vào, nhận tiền ra**
- 1 chai = **200đ** · 1 lon = **300đ** *(giá có thể đổi theo từng trạm)*
- 4 cách nhận: Tài khoản · Voucher · Chuyển khoản · Từ thiện
- Không cần cài app, chỉ cần số điện thoại

**Hình:** `app/static/ui/img/chai-lon.webp`

**Lời nói**
> PEACE là trạm thu gom tự động. Bạn đặt cả nắm chai, lon lên khay, AI tự đếm và máy tính tiền ngay.
> Tiền có thể cộng vào tài khoản, đổi voucher, chuyển về ngân hàng hoặc góp từ thiện. Không cần cài app, chỉ cần số điện thoại.
> Người dùng có tiền, cửa hàng có thêm khách, còn nơi tái chế nhận được chai, lon đã phân loại sẵn.

---

## Slide 5 – Quy trình hoạt động của ATM (45 giây)

**Trên slide**
- Tiêu đề: **Đóng cửa là máy tự làm hết**
- Sơ đồ 1 hàng, 6 ô:
  1. Nhập số điện thoại
  2. Đặt chai, lon lên khay
  3. Đóng cửa, AI quét
  4. Hiện tiền
  5. Chọn cách nhận tiền
  6. Máy tự phân loại vào thùng
- Nhánh đỏ từ ô 3: **Có vật lạ → báo, trả lại, chưa tính tiền**
- Góc slide: Mô phỏng 3D, chưa phải máy thật

**Hình:** đoạn video 30–40 giây quay từ **Xem tự động** trong Demo 3D, tắt tiếng, tự chạy và lặp lại.

**Lời nói**
> Người dùng nhập số điện thoại, đặt chai lon lên khay rồi đóng cửa. Camera quét, AI đếm và tiền hiện ra ngay.
> Nếu trong khay có thứ không phải chai, lon, máy khoanh đỏ và mở cửa để lấy ra. Chưa lấy ra thì chưa tính tiền.
> Người dùng chọn cách nhận tiền. Trong lúc đó, bên trong máy đưa từng món lên băng chuyền và gạt vào đúng thùng.
> Đây là bản mô phỏng 3D. Nhóm làm mô phỏng trước để thử và sửa cơ cấu khi chưa tốn tiền làm máy thật.

**Câu chuyển:** "Cả quy trình này phụ thuộc vào một thứ: AI phải nhận đúng."

---

## Slide 6 – Model AI, dữ liệu, train và test (55 giây)

**Mục đích:** cho thấy nhóm tự làm dữ liệu, và chia tập đàng hoàng.

**Trên slide**
- Tiêu đề: **Tự train trên gần 13.600 ảnh**
- Model: **YOLO11s**, tìm và gọi tên từng vật trong ảnh
- 3 nhãn: **Chai nhựa** · **Lon** · **Vật khác**

| Tập | Ảnh | Chai | Lon | Vật khác | Dùng để |
|---|---|---|---|---|---|
| Train | 11.304 | 9.370 | 9.611 | 7.819 | Cho model học |
| Val | 1.551 | 990 | 1.160 | 1.058 | Chọn bản tốt nhất |
| Test | 739 | 506 | 592 | 540 | Chấm lần cuối |

- Dòng nhỏ: 80 vòng, hơn 4 giờ trên laptop RTX 4060 · Không có ảnh trùng giữa 3 tập

**Hình:** 3–4 ảnh cắt từ `models/data_final/XEM_50_ANH_GHEP.jpg`.

**Lời nói**
> Nhóm em dùng YOLO11s, một model mã nguồn mở chuyên tìm vật trong ảnh, rồi tự train lại với ba nhãn: chai nhựa, lon, và vật khác.
> Dữ liệu gồm gần 13.600 ảnh. Phần lớn từ các bộ ảnh công khai, nhóm lọc và sửa lại nhãn.
> Ảnh trên mạng không giống ảnh trong máy. Vì vậy nhóm chụp khay thật, rồi ghép chai, lon và rác vào, tạo thêm khoảng 4.500 ảnh.
> Dữ liệu chia ba phần: một phần để học, một phần để chọn bản tốt nhất, một phần giữ riêng để chấm cuối cùng. Nhóm đã kiểm tra không có ảnh trùng giữa ba phần, để model không được học trước đề thi.

**Câu chuyển:** "Và đây là kết quả."

---

## Slide 7 – Kết quả: biểu đồ loss và độ chính xác (60 giây)

**Mục đích:** chứng minh model học thật, không học vẹt, và chỉ rõ nó sai ở đâu.

**Trên slide** (bố cục: 2 hình trên, 1 hình lớn bên dưới hoặc bên phải)
- Tiêu đề: **Tìm thấy vật nào thì gọi đúng tên 97%**
- Hình 1: `slide_anh/1_loss.png`
- Hình 2: `slide_anh/2_diem_map.png`
- Hình 3: `slide_anh/3_nham_lan.png`

| Trên tập test | Tìm ra được (recall) | Báo thì đúng (precision) |
|---|---|---|
| Chai nhựa | 92% | 96% |
| Lon | 96% | 97% |
| Vật khác | 68% | 86% |

**Lời nói** (vừa nói vừa chỉ vào hình)
> Hình một là loss, tức là mức sai. Cả đường train và đường val đều giảm, nghĩa là model học được thật chứ không chỉ học thuộc ảnh.
> Sau khoảng vòng 60, đường val đi ngang. Học thêm không tốt hơn, nên nhóm chọn bản ở vòng 62.
> Hình hai là điểm chung mAP50, đạt 0,90 trên val. Trên tập test giữ riêng cũng được 0,91, tức là kết quả ổn định.
> Hình ba cho thấy máy nhầm ở đâu. Chai và lon gần như không bị lẫn với nhau, chỉ hai lần trên hơn một nghìn vật.
> Điểm yếu là vật khác, còn bị bỏ sót gần 30 phần trăm. Đây là phần nhóm sẽ cải thiện bằng ảnh thật từ trạm.

**Nhớ để trả lời khi bị hỏi**
- **"Sao bảng ghi vật khác 68% mà hình ghi 67%?"** Bảng chấm riêng từng nhãn, hình ghép mọi nhãn với nhau nên lệch 3 vật trên 540. Cả hai đều đúng.
- **"Accuracy bao nhiêu?"** Bài toán tìm vật thường dùng mAP, precision và recall. Nếu tính theo accuracy trên tập test: trong các vật máy tìm thấy, gọi đúng tên **96,8%** (1.391/1.437). Tính cả vật bị bỏ sót thì **84,9%** (1.391/1.638). Đừng chỉ nói số 96,8% khi người hỏi muốn biết cả hai.
- **"Loss train tụt mạnh ở vòng 71 là sao?"** 10 vòng cuối tắt kiểu ghép 4 ảnh làm một, model học ảnh nguyên nên bài dễ hơn. Val không tụt theo.
- **"Có overfit không?"** Khoảng cách train và val có rộng dần, và sau vòng 62 val nhích lên rất nhẹ (cls loss 0,535 lên 0,554). Nhóm lấy bản vòng 62, trước khi điều đó xảy ra.

---

## Slide 8 – Hệ thống quản lý nhiều trạm (30 giây)

**Mục đích:** cho nhà đầu tư thấy có thể mở rộng từ 1 lên nhiều trạm.

**Trên slide**
- Tiêu đề: **Phần mềm đã sẵn sàng cho nhiều trạm**
- **Người dùng**: số dư, voucher, tìm trạm
- **Cửa hàng**: quét QR nhận voucher
- **Quản lý**: thùng đầy, kẹt máy, an ninh, dòng tiền

**Hình:** `app/static/ui/img/cua-admin.webp`, `cua-nguoi-dung.webp`, `peace-mart.webp`

**Lời nói**
> Phần mềm được làm cho nhiều trạm ngay từ đầu. Một tài khoản dùng được ở mọi trạm, cửa hàng quét QR để nhận voucher.
> Người quản lý biết trạm nào sắp đầy để đi gom đúng lúc, và nhận ảnh cảnh báo khi có người phá máy. Thêm trạm mới thì không phải làm lại phần mềm.

---

## Slide 9 – Thị trường và điểm khác biệt (40 giây)

**Mục đích:** chọn đúng hai loại vỏ, và nói thẳng là đã có người làm.

**Trên slide**
- Tiêu đề: **Hai loại vỏ, gần như cả thị trường**
- Chai PET và lon nhôm chiếm khoảng **98%** vỏ đồ uống dùng một lần ở Việt Nam
- Na Uy: thu lại **93%** chai, lon nhờ trả tiền cọc (2025)

| | Máy ở siêu thị GO! | PEACE |
|---|---|---|
| Người dùng nhận | Điểm tích lũy | **Tiền**, voucher hoặc từ thiện |
| Nơi đặt | Trong siêu thị | Vỉa hè, trường học, bãi biển |

- Dòng nhỏ: Nguồn: Eunomia · TOMRA · VnExpress 6/2024

**Lời nói**
> Chai và lon chiếm khoảng 98 phần trăm vỏ đồ uống dùng một lần ở Việt Nam.
> Ở Na Uy, nhờ trả lại tiền cọc, 93 phần trăm chai, lon được thu về.
> Ở Việt Nam, siêu thị GO! đã thử 12 máy và thu gần 80 nghìn vỏ trong bốn tháng đầu năm 2024. Như vậy người Việt có dùng loại máy này.
> Khác biệt của PEACE là trả bằng tiền thay vì điểm, và nhắm tới những nơi ngoài siêu thị.

---

## Slide 10 – Mô hình kinh doanh (45 giây)

**Mục đích:** trả lời câu "tiền ở đâu ra" một cách thật lòng.

**Trên slide**
- Tiêu đề: **Thu từ đối tác, không chỉ từ ve chai**

| Nguồn thu | Ai trả | Vai trò |
|---|---|---|
| Tài trợ và quảng cáo trên trạm | Hãng nước uống, thương hiệu | **Chính** |
| Phí đặt và vận hành trạm | Trường học, khu du lịch, tòa nhà | **Chính** |
| Voucher | Cửa hàng liên kết | Phụ |
| Bán chai, lon đã phân loại | Nơi tái chế | Phụ |

- Ô nổi bật: **Đối tác trả chi phí trạm, chai và lon là phần cộng thêm**

**Lời nói**
> Em xin nói thẳng: chỉ bán ve chai thì không đủ nuôi trạm. Nguồn thu chính là đối tác.
> Nhóm đầu tiên là hãng nước uống. Luật đang yêu cầu họ chịu trách nhiệm tái chế bao bì. Trạm PEACE giúp họ thu lại vỏ và có số liệu.
> Nhóm thứ hai là trường học, khu du lịch, tòa nhà, trả phí để có trạm và giảm rác.
> Tiền bán chai, lon và voucher là phần thu thêm. Hiện nhóm chưa ký với đối tác nào, đó là việc phải làm khi chạy thử.

---

## Slide 11 – Chi phí, thời gian làm và lời lãi (65 giây)

**Mục đích:** nói rõ cần bao nhiêu tiền, bao lâu, khi nào có lãi.

> **Số trên slide này là ước tính của nhóm, chưa phải báo giá.** Xin báo giá rồi thay số trước khi thi, cách thay ở Phụ lục A.

**Trên slide**
- Tiêu đề: **Khoảng 80 triệu và 8 tháng để có trạm đầu tiên chạy thử**
- Cột trái, tiền:

| Khoản | Ước tính |
|---|---|
| Linh kiện và vỏ máy | 60 triệu |
| Dự phòng 20% | 12 triệu |
| Chạy thử 3 tháng (điện, mạng, đi gom, bảo trì) | 5–6 triệu |
| **Tổng** | **khoảng 80 triệu** |

- Cột giữa, thời gian: Khay quét **1 tháng** → Làm vỏ và cơ khí **2 tháng** → Lắp và nối phần mềm **1 tháng** → Thử trong xưởng **1 tháng** → Đặt thử ngoài đời **3 tháng**
- Cột phải, lời lãi 1 trạm mỗi tháng:

| Kịch bản | Vỏ/ngày | Đối tác trả | Lời/lỗ mỗi tháng | Hoàn vốn |
|---|---|---|---|---|
| Thấp | 55 | 0 | **–1,7 triệu** | Không |
| Vừa | 150 | 3 triệu | **+1,5 triệu** | khoảng 4 năm |
| Tốt | 300 | 6 triệu | **+4,7 triệu** | khoảng 15 tháng |

- Góc slide: Số ước tính, chưa gồm tiền công và thuê mặt bằng

**Lời nói**
> Để làm trạm đầu tiên, nhóm em ước tính cần khoảng 80 triệu, trong đó linh kiện và vỏ máy khoảng 60 triệu, còn lại là dự phòng và chi phí chạy thử.
> Thời gian là tám tháng: năm tháng để làm và thử máy, ba tháng đặt ngoài đời.
> Về lời lãi, nếu không có đối tác thì trạm lỗ khoảng 1,7 triệu mỗi tháng, vì mỗi cái vỏ chỉ lãi vài chục đồng.
> Nếu có đối tác trả 6 triệu một tháng và mỗi ngày thu 300 vỏ, trạm lãi gần 5 triệu một tháng và hoàn vốn sau khoảng 15 tháng.
> Vì vậy nhóm em xin [80 triệu] để làm trạm đầu tiên, và để trả lời hai câu hỏi: một ngày thu được bao nhiêu vỏ, và đối tác chịu trả bao nhiêu.

---

## Slide 12 – Kết và chuyển sang demo (15 giây)

**Trên slide**
- **Một cái chai, 200 đồng. Hàng triệu cái chai, một thói quen mới.**
- Cảm ơn ban giám khảo
- Chữ lớn: **DEMO**
- Mã QR tới video demo, kèm email hoặc số điện thoại

**Hình:** `app/static/ui/img/bai-bien.webp`

**Lời nói**
> Một cái chai, 200 đồng. Hàng triệu cái chai, một thói quen mới. Cảm ơn ban giám khảo. Bây giờ, em xin cho AI chạy thật ngay tại đây.

---

## Demo trực tiếp (90 giây) – ngay sau slide 12

**Mục đích:** chứng minh AI chạy thật. Đây là phần ban giám khảo nhớ nhất.

**Trên màn hình:** giữ slide 12 tới khi chuyển sang trình duyệt. Để sẵn một slide ẩn có video dự phòng.

**Kịch bản cho 1 người vừa làm vừa nói** (trang Demo thực tế, đã đăng nhập sẵn)

| Thời gian | Làm | Nói |
|---|---|---|
| 0:00 – 0:10 | Chuyển sang trình duyệt, chế độ **Realtime** đang bật | "Đây là AI chạy ngay trên laptop này, không qua mạng." |
| 0:10 – 0:35 | Đặt 1 chai, rồi 1 lon | "Một chai. Thêm một lon. Con số là mức chắc chắn của máy." |
| 0:35 – 0:55 | Chuyển sang **Thực tế**, thêm 1 vật lạ, bấm **Chụp** | "Giờ em thử ăn gian, bỏ thêm một món khác. Máy từ chối, chưa tính tiền." |
| 0:55 – 1:15 | Lấy vật lạ ra, bấm **Chụp**, rồi **Cộng vào tài khoản** | "Lấy nó ra, chụp lại. Một chai, một lon, 500 đồng, đã vào tài khoản." |
| 1:15 – 1:30 | Quay lại slide 12 | "Cả quá trình chỉ mất vài giây. Nhóm em sẵn sàng nhận câu hỏi." |

**Chuẩn bị trước**
- Mở sẵn trang, đăng nhập, chọn đúng camera. Thử lại toàn bộ 10 phút trước giờ thi.
- Dùng đúng 1 chai, 1 lon và 1 vật lạ mà bạn đã thử ít nhất 20 lần và lần nào cũng đúng. Xếp sẵn theo thứ tự trên bàn.
- Mang theo tấm nền đã dùng khi thử. Ánh sáng sân khấu dễ làm camera bị lóa, nên xin thử tại chỗ nếu được.
- Cố định camera nhìn từ trên xuống để cả hai tay được rảnh.
- Lỗi quá 10 giây thì nói "Em xin chiếu đoạn quay sẵn" rồi bật video. Đừng đứng sửa.
- Cắm sạc, tắt thông báo, tắt tự khóa màn hình.

---

# Phụ lục A – Cách tính slide 11

Mọi phép tính nằm trong `slide_anh/ve.py`, mục 4. Có báo giá thật thì sửa số trong file rồi chạy `python slide_anh/ve.py`, kết quả mới in ra ngay.

**1. Tiền làm máy (ước tính, chưa có báo giá)**

| Khoản | Triệu đồng |
|---|---|
| Máy tính nhỏ | 7,5 |
| Màn hình cảm ứng | 4 |
| 3 camera | 3 |
| Vỏ tủ, khay, khóa cửa | 18 |
| Băng chuyền nhỏ | 8 |
| Thanh gạt, cảm biến, mạch điều khiển | 10 |
| Máy in phiếu, loa đèn, mạng | 4 |
| Thùng chứa, nguồn điện, an toàn điện | 5 |
| **Cộng** | **59,5** |
| Dự phòng 20% | 11,9 |
| **Tổng** | **71,4** |

Đây là bản **rút gọn**: dùng băng chuyền và thanh gạt, chưa có tay gắp như trong mô phỏng 3D. Nếu bị hỏi, nói rõ điều này. Chưa tính tiền công của nhóm.

Để so sánh: một bài của Đại học Nam California ghi máy thu vỏ chai thương mại giá 10.000–25.000 đô la, tức khoảng 260–650 triệu đồng.

**2. Chi phí mỗi tháng:** điện 350 nghìn, mạng 150 nghìn, đi gom 2 lần mỗi tuần 800 nghìn, bảo trì 500 nghìn. Tổng **1,8 triệu**. Chưa có tiền mặt bằng, vì giả sử nơi đặt cho miễn phí.

**3. Lãi từ mỗi vỏ**

| | Giá bán lại 1 vỏ | Trả người dùng | Còn lại |
|---|---|---|---|
| Chai PET (khoảng 60 chai/kg, 8.000–12.000đ/kg) | 130–200đ, lấy 165đ | 200đ | **–35đ** |
| Lon nhôm (khoảng 70 lon/kg, 45.000–65.000đ/kg) | 640–930đ, lấy 785đ | 300đ | **+485đ** |

Tỉ lệ 82% chai, 18% lon (theo số của GO!) thì trung bình mỗi vỏ lãi khoảng **59đ**.

**4. Vì sao chọn 55, 150, 300 vỏ mỗi ngày:** 55 là mức tính từ đợt thử của GO! (gần 79.000 vỏ, 12 máy, 4 tháng, giả sử cả 12 máy chạy đủ 4 tháng). 150 và 300 là mục tiêu, chưa có gì chứng minh. Tiền đối tác 3 triệu và 6 triệu cũng là giả định.

**5. Nếu không có đối tác:** phải thu khoảng **1.020 vỏ mỗi ngày** mới đủ chi phí hằng tháng.

**Việc cần làm trước ngày thi**
1. Cân 20 chai và 20 lon, tính số vỏ trong 1 kg.
2. Gọi 2–3 vựa ve chai hỏi giá chai trong và lon nhôm.
3. Xin báo giá vỏ tủ và băng chuyền ở 2 xưởng cơ khí, xem giá linh kiện trên mạng.
4. Hỏi thử 1–2 nơi đặt trạm xem họ có chịu trả phí không. Một câu trả lời thật có giá trị hơn mọi con số ước tính.
5. Cân nhắc giảm giá chai xuống 150đ để không lỗ trên mỗi chai. Nếu đổi, sửa slide 4, 10, 12, demo và giá trong trang Admin.

# Phụ lục B – Câu hỏi ban giám khảo dễ hỏi

**GO! đã có máy rồi, sao còn cần PEACE?**
GO! cho thấy có người dùng thật. PEACE khác ở chỗ trả tiền thay vì điểm của một siêu thị, và nhắm tới nơi công cộng ngoài siêu thị.

**Hãng lớn làm theo thì sao?**
Nhóm không cạnh tranh bằng phần cứng. Lợi thế cần xây là địa điểm đặt trạm, đối tác, và dữ liệu ảnh rác ở Việt Nam. Ba thứ này hiện mới bắt đầu, nên nhóm cần chạy thử sớm.

**Có lấy mất việc của người thu mua đồng nát không?**
Nhóm nhắm vào những vỏ đang bị vứt lẫn vào rác. Người thu gom có thể đem vỏ tới trạm để đổi, hoặc nhận việc đi gom từ trạm. *(Phần này là định hướng, chưa làm.)*

**Vì sao hãng nước uống phải trả tiền?**
Luật Bảo vệ môi trường yêu cầu nhà sản xuất chịu trách nhiệm tái chế bao bì, áp dụng theo lộ trình từ năm 2024. Trạm cho họ vỏ đã phân loại và số liệu từng ngày. Nhóm chưa có hợp đồng nào, đây là điều cần kiểm chứng khi chạy thử.

**Nếu Việt Nam áp dụng tiền cọc vỏ chai thì sao?**
Đó là cơ hội lớn. Nghiên cứu của Eunomia đề xuất mức cọc 1.000–2.000đ một vỏ, và trả phí cho điểm nhận vỏ, trong đó điểm dùng máy tự động được trả cao hơn. Hiện đây mới là nghiên cứu, chưa thành quy định.

**AI nhận sai thì ai chịu?**
Có vật lạ được phát hiện thì trả lại cả mẻ, chưa tính tiền. Ảnh mỗi lần cộng tiền được lưu để kiểm tra. Số tiền mỗi vỏ nhỏ nên thiệt hại một lần sai cũng nhỏ.

**Một chai đem đổi nhiều lần được không?**
Ở máy thật theo thiết kế thì không, vì chai bị giữ lại bên trong. Bản demo bằng webcam thì chưa chặn được hoàn toàn.

**AI đã thử với lon thật trong khay chưa?**
[Trả lời theo kết quả bạn thử. Ảnh khay nhóm chụp lúc train chưa có lon; lon trong ảnh khay là ảnh ghép.]

**Một trạm tốn bao nhiêu?**
Ước tính khoảng 70 triệu cho bản rút gọn, chưa gồm tiền công. [Thay bằng báo giá thật. Nếu chưa có thì nói rõ đây là ước tính.]

# Nguồn số liệu

- 1,8 triệu tấn rác nhựa mỗi năm: [VOV, 19/5/2023](https://vov.vn/xa-hoi/moi-nam-viet-nam-thai-khoang-18-trieu-tan-rac-nhua-post1021301.vov), dẫn lời Bộ Tài nguyên và Môi trường.
- 50% chai PET được thu gom (lon nhôm khoảng 80%), chai PET và lon chiếm 98%, mức cọc 1.000–2.000đ: [Eunomia, tóm tắt nghiên cứu cho Đại sứ quán Na Uy](https://www.norway.no/globalassets/2-world/vietnam/documents/vie_drs-fs-executive-summary.pdf).
- Na Uy 93% năm 2025: [TOMRA](https://www.tomra.com/reverse-vending/media-center/feature-articles/norway-deposit-return-scheme), dẫn báo cáo của Infinitum. TOMRA là hãng bán máy thu vỏ chai.
- GO! thử 12 máy, gần 65.000 chai và gần 14.000 lon: [VnExpress, 4/6/2024](https://vnexpress.net/sieu-thi-lap-may-gom-vo-lon-4753852.html).
- Trách nhiệm tái chế của nhà sản xuất: [PwC](https://pwc.com/vn/en/publications/2024/240119-epr-regulations.pdf).
- Giá chai PET: [Phế liệu Quang Tuấn](https://thumuaphelieuquangtuan.com.vn/gia-nhua-phe-lieu/). Giá lon nhôm lấy từ kết quả tìm kiếm các trang thu mua, **chưa đối chiếu được với trang gốc**. Số vỏ trong 1 kg là ước tính.
- Số liệu AI: `models/model/y11s_1214_01/danh_gia/BAO_CAO_TRAIN.md`, ở ngưỡng 0.5.
- Giá máy thu vỏ chai 10.000–25.000 đô la: [USC Illumin](https://illumin.usc.edu/?p=3337), lấy từ kết quả tìm kiếm, không rõ năm viết.
- Biểu đồ slide 7: vẽ từ `models/model/y11s_1214_01/results.csv` và báo cáo tập test.
