# PEACE – ATM Đồng Nát: trạm đổi chai nhựa, lon nhôm lấy tiền

Trang chủ có 4 lối vào, dùng chung một tài khoản và một cơ sở dữ liệu:

| Lối vào | Dùng để | Đăng nhập |
|---|---|---|
| **Người dùng** | Số dư, lịch sử đổi, rút tiền, thẻ voucher, từ thiện, tìm ATM | Số điện thoại + mật khẩu |
| **Admin** | Quản lý ATM, người dùng, tiền, từ thiện, an ninh, nhật ký | Một mật khẩu chung |
| **Demo 3D** | Dùng thử trạm ở 5 khu Đà Nẵng (Mỹ Khê, Cầu Rồng, Chùa Linh Ứng, Ngũ Hành Sơn, Cầu Vàng), có nút Xem tự động | Nhập số điện thoại trên màn hình ATM |
| **Demo thực tế** | Nhận diện chai, lon thật qua camera rồi cộng tiền | Phải đăng nhập tài khoản trước |

> **Đây là bản demo.** Không có tiền thật nào được chuyển và không có tin nhắn OTP nào được gửi (mã luôn là `123456`). Ai biết số điện thoại của người khác cũng qua được bước OTP, nên **không đưa lên Internet** khi chưa làm mục [Trước khi dùng thật](#trước-khi-dùng-thật).

Mô phỏng 3D (Three.js) một **hệ thống nhiều trạm** thu gom tái chế tự động, back-end Flask + MySQL (1 server trung tâm, 1 CSDL chung), nhận diện bằng **model YOLO11s tự train** (3 nhãn `plastic` / `metal` / `other`).

**Hệ sinh thái chung:** người dùng định danh bằng **số điện thoại**, dùng được ở mọi trạm. Trang admin trung tâm quản lý trạm, người dùng, voucher, cửa hàng liên kết. Trạm **không lưu số tài khoản ngân hàng**.

**Mỗi trạm có mã riêng theo tỉnh** (vd `DNG-001`, cấp tự động khi tạo, không đổi) và **địa chỉ chi tiết**: số nhà / đường, phường / xã, tỉnh / thành (mô hình chính quyền 2 cấp, 34 tỉnh thành) + tọa độ trên bản đồ OpenStreetMap ở trang admin.

**Camera giám sát** gắn ngay trên màn hình, nhìn thẳng vào người dùng. Khi có **bỏ rác lạ nhiều lần** (mặc định 3 lần / phiên hoặc 5 lần / 24 giờ cùng SĐT), **va đập / đá máy** (cảm biến rung), **cố cạy khay / cửa** khi máy đang khóa (3 lần / 15 giây) hoặc **che camera** (tối liên tục 5 giây): trạm chụp ảnh (che camera thì gửi kèm ảnh rõ cuối cùng trước khi bị che), màn hình cảnh báo người dùng, admin nhận thông báo ngay ở trang **An ninh**. Ảnh chỉ admin xem được.

Trạm cỡ một nhà vệ sinh công cộng gọn (1,6 × 1,4 m, cao 2,7 m), 2 **thùng rác mini âm vào 2 vách hông** (mặt ngoài phẳng với vỏ, chỉ lộ miệng nắp lật) cho rác thường.

**Quy trình:**
1. **Nhập số điện thoại** trên màn hình (hiện tên đã che bớt, vd "Nguyễn V** A*"; số mới thì chọn **Tạo tài khoản** bằng tên + OTP, hoặc **Dùng vãng lai**), mở cửa (cao ngang ngực), **rút khay** ra (khay là hộp kín 2 bên + mặt sau, rút ra thì mặt sau khay bịt kín ô cửa, không thò tay vào máy được), bỏ chai/lon vào, đẩy khay vào rồi **đóng cửa**. Không có nút tính tiền: đóng cửa là camera trên khay tự quét. Nhiều vật thì **rung khay cho tản ra** rồi quét lại.
2. Có vật không phải chai/lon: **loa hú + đèn đỏ**, cửa **bung hé**, khay nằm yên. Người dùng rút khay, lấy vật khoanh đỏ ra, đẩy khay vào và đóng cửa để quét lại.
3. Toàn chai/lon: **tính tiền ngay** (chai 200đ, lon 300đ). Tiền hiện **ngay khi quét xong**, không đợi máy phân loại. Góc màn hình báo "Máy đang xử lý rác" kèm nút xem bên trong. Người tiếp theo nhập số điện thoại được ngay, cửa khóa và tự mở khi máy xử lý xong. Các cách nhận tiền:
   - **Cộng vào tài khoản**: có tài khoản thì bấm là xong. Khách vãng lai phải nhập OTP và tên để tạo tài khoản.
   - **In voucher** (cần OTP): mã QR + mã chữ (vd `DN-7KQ2-M9XA`), dùng 1 lần trong 30 ngày ở cửa hàng liên kết. Người có tài khoản chọn được số tiền và lấy thêm từ số dư.
   - **Chuyển vào STK** (chỉ khách vãng lai, cần OTP): chọn ngân hàng/ví + nhập số tài khoản cho lần này, hệ thống chỉ lưu 4 số cuối. Người có tài khoản rút trên trang Người dùng.
   - **Từ thiện**: góp ngay, không cần OTP.
   - Không thao tác 30 giây (màn hình OTP 60 giây): tiền của khách vãng lai tự vào **quỹ từ thiện**, tiền của người có tài khoản tự **cộng vào số dư**. 15 giây cuối có đếm ngược lớn.
   - Nhập sai OTP 5 lần: mẻ đó khóa các nút cần OTP. Bản demo không gửi tin nhắn, mã luôn là `123456` (`DEMO_OTP`).
4. **Phân loại ngay trên khay**: camera quét tính tiền cũng là camera vẽ khung cho tay gắp. Cửa khóa tới khi khay trống.
   - **Giàn trượt công nghiệp**: dầm chữ H, ray dẫn hướng, xích cáp, trục vít, đầu kẹp 2 hàm có cổ xoay. Máy kẹp từng vật, nhấc lên, xoay dọc theo máng rồi thả: vật gần tâm khay trước, sau đó lần lượt vật gần miệng phễu nhất.
   - Vách trái khay là **nắp có bản lề**: khi khay đã vào hẳn và cửa đã khóa, 2 xy-lanh hạ nắp ngả ra ngoài thành **máng trượt** dốc xuống phễu. Phân loại xong thì xy-lanh kéo nắp dựng lên, khay kín lại. Quanh nắp có hộp vách che kín nên vật chỉ có đường trượt vào phễu.
   - Miệng phễu cố định, cổ phễu bình thường **giữ hẹp**. Camera băng chuyền canh vật mới rơi xuống: quá **10 giây** chưa thấy (kẹt) thì 16 cánh nón **mở dần** từng nấc; mở hết cỡ vẫn kẹt thì rung phễu, rồi báo nhân viên "kẹt phễu" (cửa vẫn khóa, nút **Gỡ kẹt** trong bảng Khu phân loại / `POST /api/admin/clear-jam`).
   - Trong mô phỏng, rác thả vào phễu luôn lọt xuống; mỗi mẻ chỉ cố ý cho 1–2 vật kẹt để thấy cơ chế chờ 10 giây rồi mở dần phễu.
   - Dưới cổ phễu: ống mica ngắn + **máng trượt nghiêng** và **rèm cao su** hãm lại, cho chai nằm dọc theo **băng chuyền**. Camera băng chuyền xác định chai hay lon, máy hẹn giờ cho **thanh gạt chai** (trước) hoặc **thanh gạt lon** (sau) đẩy vật **thẳng vào thùng**: miệng 3 thùng (bằng nhau) nằm sát mép băng, bằng mặt băng.
5. **Lỗ từ thiện** bên trái cửa, cao 1,65 m: không cần đăng nhập trước, tính tiền và cộng dồn từng món. Màn hình hỏi **Lấy voucher** (SĐT + OTP) hay **Từ thiện**, sau 30 giây tự góp từ thiện. Nếu đang có người dùng khay thì tiền ở lỗ này vào thẳng quỹ từ thiện. Ống **chúc xuống** đổ thẳng vào phễu, đi cùng đường xuống băng chuyền. Vật không phải chai/lon chạy tới **tấm gạt chéo** cuối băng, trượt vào thùng "khác".

Mô phỏng dùng **vật lý thật** (Rapier): rác rơi, lăn, va nhau, lật trong phễu, chạy trên băng, bị gạt rơi vào thùng. Đồ họa có HDRI bầu trời, bóng tiếp xúc (GTAO), bloom, khử răng cưa SMAA.

**Bối cảnh:** 3 trạm đứng thẳng hàng trên vỉa hè đường ven biển; phía sau là kè, bãi cát (dù, ghế nằm, chòi cứu hộ, cây dừa) và biển có sóng; ít người và xe cho dễ nhìn trạm (6 người trên vỉa hè, 3 trên cát, 5 dưới biển, 2 nằm phơi nắng, 2 ô tô, 4 xe máy). Bên kia đường là dãy nhà phố và **cửa hàng demo PEACE Mart** để thử voucher.

**Chế độ đồ họa** (ô **Đồ họa** trên cùng): Tự động (mặc định – bắt đầu ở Cao, FPS dưới 45 liên tục thì tự hạ 1 bậc) / Cao / Vừa / Thấp. Đã tối ưu: kính cửa khoang nạp không dùng khúc xạ (trước đây vẽ lại cả cảnh thêm 1 lượt mỗi khung hình), phần cơ cấu dưới ô cửa không thấy được từ ngoài thì không vẽ, cơ cấu bên trong chỉ đổ bóng khi bật cắt vách, 2 trạm không dùng + đồ trang trí được gộp mesh theo vật liệu, người vẽ bằng InstancedMesh, khung phố không tính lại ma trận mỗi khung hình, lớp màn hình HTML chỉ vẽ lại khi camera đổi, vật lý không chạy khi không có rác. Thời gian vẽ 1 khung hình giảm từ khoảng 46 ms xuống 13 ms (Cao có hậu kỳ: khoảng 21 ms).

Báo cáo model (dữ liệu, xử lý, train, kết quả): [`models/report.md`](models/report.md).

## Cài đặt & chạy trạm

Cần Python 3.11, MySQL/MariaDB. GPU NVIDIA nên có cho trang Demo thực tế và để train model.

```bash
# Có GPU NVIDIA: cài torch bản CUDA TRƯỚC, nếu không pip sẽ cài bản chạy CPU (Demo thực tế vẫn chạy nhưng chậm)
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
pip install -r requirements.txt
# Database: chạy database/schema.sql trên MySQL/MariaDB (database atm_db) – Navicat: Query → New Query → Run
python tools/migrate.py            # nâng cấp database cũ + cửa hàng demo PEACEMART + 12 trạm cho 4 khu 3D mới (chạy lại an toàn; bản 003 cần --delete-old-users)
copy .env.example .env             # sửa SECRET_KEY (chuỗi ngẫu nhiên), DATABASE_URL, ADMIN_PASSWORD
python run.py
```

| Trang | Địa chỉ |
|---|---|
| Trang chủ (4 lối vào) | http://127.0.0.1:5000 |
| Người dùng: số dư, rút tiền, thẻ voucher, tìm ATM | http://127.0.0.1:5000/nguoi-dung (đăng nhập, đăng ký ở `/dang-nhap`) |
| Demo 3D: chọn khu trên bản đồ Đà Nẵng | http://127.0.0.1:5000/demo-3d |
| Cảnh 3D biển Mỹ Khê (chọn trạm bằng `?station=2`, tự chạy thử bằng `?xem=1`) | http://127.0.0.1:5000/demo-3d/my-khe |
| Demo thực tế (mở bằng `localhost` để trình duyệt cho dùng camera) | http://localhost:5000/demo-thuc-te |
| Màn hình cảm ứng (máy thật, 1280×800) | http://127.0.0.1:5000/screen?station=1 |
| Quản trị hệ thống | http://127.0.0.1:5000/admin (mật khẩu `ADMIN_PASSWORD` trong `.env`) |
| Cửa hàng / nhà xe nhận voucher | http://127.0.0.1:5000/shop (mã + PIN do admin tạo) |

Mã QR voucher chứa địa chỉ `PUBLIC_BASE_URL` (trong `.env`) – để điện thoại người bán mở được, đặt thành địa chỉ LAN của máy chạy server (vd `http://192.168.1.10:5000`).
Sao lưu CSDL trước khi nâng cấp: `python tools/backup_db.py` (file .sql trong `backups/`, không đưa lên GitHub).

### Cấu hình nhận diện (`.env`)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `DETECTOR` | `mock` | bộ nhận diện cho **ảnh chụp thật** (`/api/scan`): `yolo` = model thật, `mock` = không dùng model. Demo 3D luôn dùng giả lập, không phụ thuộc mục này |
| `MODEL_PATH` | `models/model/best.pt` | model đang dùng (YOLO11s, train 14/12/2026) |
| `CONF_BOTTLE_CAN` / `CONF_OTHER` | `0.5` / `0.5` | ngưỡng tin cậy chai/lon và rác (chọn trên tập val, xem `models/model/MODEL_CARD.md`) |
| `YOLO_IMGSZ` | `1280` | cỡ ảnh đưa vào model khi quét cả khay |
| `CAMERA_MODEL_PATH` | như `MODEL_PATH` | model của trang **Demo thực tế**, luôn chạy thật. Train xong model mới chỉ cần đổi dòng này |
| `CAMERA_CONF_BOTTLE_CAN` / `CAMERA_CONF_OTHER` | `0.5` / `0.5` | ngưỡng của Demo thực tế |
| `CAMERA_IMGSZ` | `640` | cỡ ảnh đưa vào model ở Demo thực tế |
| `BG_CHECK` | `1` | so nền khay: vùng có vật mà model không khoanh → vật lạ → báo động |

## Đổi ngôn ngữ Việt / Anh

Nút **VI | EN** ở góc trên mọi trang. Bấm một lần là đổi hết: web, Admin, cửa hàng, cảnh 3D, màn hình ATM, chữ in trên thân máy, biển hiệu, phiếu voucher, thông báo từ server và file CSV. Lựa chọn được nhớ trên trình duyệt. Tên người, tên cửa hàng và ghi chú do người dùng tự gõ thì giữ nguyên.

Mã nguồn viết bằng tiếng Việt, bản tiếng Anh nằm ở `app/static/i18n/en.js`. Khi thêm chữ mới:

```bash
python tools/i18n_scan.py        # in ra các câu chưa có bản tiếng Anh
```

rồi thêm dòng `"câu tiếng Việt": "English"` vào `en.js`. Chỗ thay đổi ghi `{}` (chữ bất kỳ) hoặc `{#}` (số), bên tiếng Anh ghi `{1}`, `{2}`. Quên dịch thì `pytest` báo lỗi.

## Cách dùng bản mô phỏng

**Chọn khu:** trang `/demo-3d` có bản đồ Đà Nẵng với 5 khu, mỗi khu 3 trạm (cột `station.area`, sửa ở trang Admin, mục ATM):

| Khu | Trạm | Cảnh |
|---|---|---|
| Biển Mỹ Khê `/demo-3d/my-khe` | DNG-001 đến 003 | Vỉa hè ven biển, bãi cát, cửa hàng PEACE Mart bên kia đường |
| Cầu Rồng `/demo-3d/cau-rong` | DNG-004 đến 006 | Công viên bờ Đông sông Hàn, đường Trần Hưng Đạo 4 làn, Cầu Rồng có xe chạy; nút **Rồng phun lửa** (phun lửa rồi phun nước) |
| Chùa Linh Ứng `/demo-3d/linh-ung` | DNG-007 đến 009 | Quảng trường trước tượng Quan Âm 67 m, nhìn ra vịnh Đà Nẵng |
| Ngũ Hành Sơn `/demo-3d/ngu-hanh-son` | DNG-010 đến 012 | Chân núi Thủy Sơn, cổng và bậc đá lên chùa, làng đá Non Nước bên kia đường |
| Cầu Vàng `/demo-3d/cau-vang` | DNG-013 đến 015 | Quảng trường đầu cầu, hai bàn tay đá, sương mù; đi bộ lên cầu được |

Bốn khu mới có ki-ốt PEACE Mart nhỏ (quét voucher như cửa hàng ở Mỹ Khê). Nút **Ban đêm / Ban ngày** dùng được ở mọi khu. Đường, sông, nhà lấy từ OpenStreetMap (© OpenStreetMap contributors, dữ liệu đã chuyển sẵn trong `app/static/osm/`, tạo lại bằng `python tools/osm_areas.py --fetch`); công trình nổi tiếng dựng tay theo kích thước công bố. Vị trí trạm là mô phỏng, ngoài đời chưa có máy nào ở đó.

**Xem tự động** (nút trên cùng bên phải trong cảnh 3D): máy tự chạy trọn một lượt khoảng 90 giây, có chữ giải thích 10 bước: nhập SĐT, bỏ 2 chai 1 lon, quét, phân loại, nhập OTP, in voucher. Lượt xem chạy trên một ATM tạm trong `data/tours/` (SQLite riêng, xem xong tự xóa), **không ghi gì vào CSDL thật** và không hiện ở trang Admin. Bấm **Dừng xem** hoặc `Esc` để thôi.

**Điều khiển nhân vật (mặc định khi mở trang)** – kiểu game thế giới mở:

| Phím | Việc |
|---|---|
| `W` `A` `S` `D` (hoặc mũi tên) | Đi theo hướng camera · giữ `Shift` để chạy |
| Kéo chuột · lăn chuột | Xoay camera quanh nhân vật · xa / gần |
| `E` | Tương tác: dùng trạm (đứng trước trạm), sang trạm khác, nhặt rác dưới đất, xem kệ hàng / tủ lạnh, thanh toán ở quầy |
| `V` | Đổi góc **sau lưng** ↔ **trên cao** (camera cao bám theo nhân vật, WASD vẫn điều khiển) |
| `F` | **Xem tự do** (camera xoay quanh trạm như cũ + các nút góc nhìn, cắt vách) · `F` / `Esc` để về nhân vật |
| `Esc` | Thôi dùng trạm / rời quầy thu ngân |

- Đứng trước trạm bấm `E`: camera vào màn hình trạm để bấm như bình thường (nhập SĐT, mở cửa, khay...). Bấm `Esc` hoặc `WASD` để đi tiếp. Đứng trước trạm khác bấm `E` là sang dùng trạm đó (trạm đang dùng phải rảnh).
- Rác vương vãi trên vỉa hè và bãi cát: đi tới bấm `E` để nhặt vào tay (bảng **Rác trong tay** vẫn dùng được như cũ).
- **Mua hàng ở PEACE Mart**: đi qua vạch kẻ (xe tự phanh nhường), vào cửa kính giữa; đứng trước kệ / tủ lạnh bấm `E` chọn hàng vào **Giỏ hàng**; tới **quầy thu ngân** (bên trái cửa) bấm `E` → giỏ thành hóa đơn của thu ngân → trong **Ví voucher** bấm **Đưa mã cho thu ngân quét** → **Trừ vào hóa đơn** → **Thanh toán**. Voucher trừ trước, thiếu thì trả tiền mặt (giả lập); voucher lớn hơn hóa đơn thì phần dư không hoàn (có cảnh báo). Đơn lưu vào CSDL, admin xem ở trang **Voucher – cửa hàng** (mục **Đơn bán**; mục **Cửa hàng**, nút **Sản phẩm** để thêm / sửa giá / ẩn món).
- **Xe cộ**: ô tô, xe máy chạy 2 chiều; gặp nhân vật hoặc người qua đường trước mũi xe thì giảm tốc, dừng, bấm còi; không đâm vào người. Nhân vật không đi xuyên xe.
- **Người 3D**: thỉnh thoảng có người rẽ vào trạm đút chai qua lỗ từ thiện hoặc bỏ rác vào thùng mini (chỉ là hoạt ảnh, không ghi CSDL; không chen vào trạm bạn đang dùng), có người chờ xe rồi qua đường ở vạch kẻ.
- **Bản đồ nhỏ** góc dưới trái: trạm (trạm đang dùng viền sáng), cửa hàng, rác (chấm vàng), xe, người có việc (chấm hồng), nhân vật (mũi tên) + tầm nhìn camera. Bấm bản đồ để cắm cờ đích (cột sáng xanh trong cảnh), nút `+` / `−` đổi tỉ lệ.

0. Chọn trạm: bấm vào trạm khác trên vỉa hè (hoặc ô **Trạm** trên cùng, hoặc mở `/demo-3d/my-khe?station=2`): camera bay sang, trạm đó chạy đủ cơ cấu. Chỉ đổi được khi trạm đang dùng rảnh (đã kết thúc phiên, cửa đóng). Mỗi trạm là một máy riêng, dùng chung tài khoản.
1. Bấm vào màn hình trên trạm → **Bắt đầu** → nhập số điện thoại (bàn phím số trên màn hình hoặc bàn phím máy tính). Số mới: **Tạo tài khoản** (họ tên gõ Telex → OTP `123456`) hoặc **Dùng vãng lai**.
2. Bấm cửa để mở, bấm khay để **rút khay** ra.
3. Bảng **Rác trong tay bạn** bên trái: chọn **Khay nạp**, bấm hoặc kéo thả chai, lon, rác lên khay (bấm vào rác trên khay để lấy ra).
4. Bấm khay để đẩy vào, bấm cửa để đóng: máy quét (rung nếu nhiều vật). **Ảnh nhận diện** hiện trong bảng **Camera và khu phân loại** ở góc dưới phải (không che màn hình): khung xanh lá = chai nhựa, xanh dương = lon, đỏ = rác lạ, vàng nét đứt = vật lạ.
5. Hợp lệ: chọn cách nhận tiền trên màn hình trạm. Camera đứng yên ở màn hình để bạn bấm tiếp; bấm **Xem bên trong máy** ở góc phải nếu muốn xem phân loại, bảng này hiện thêm ảnh camera khay (đánh số thứ tự lùa) và phép tính hẹn giờ thanh gạt.
6. Có rác lạ: còi + đèn đỏ, cửa bung hé, vật lạ có khung đỏ. Mở cửa, rút khay, bấm **Lấy vật lạ ra khỏi khay**, bấm **Bỏ hết vào thùng rác mini**, đẩy khay vào, đóng cửa.

- **Lỗ từ thiện**: chọn **Lỗ từ thiện** ở bảng trái rồi bấm chai/lon, hoặc kéo thả vào lỗ tròn.
- **Thùng rác mini**: chọn **Thùng mini** rồi bấm rác, hoặc bấm vào thùng. Trang Admin (mục **ATM**) có mức đầy và nút **Đã đổ** cho từng thùng.
- **Trang admin** `/admin` (tự cập nhật khi có thao tác mới, danh sách nào cũng lọc được, phần lớn tải được CSV):
  - **Tổng quan**: việc cần xử lý, số liệu hôm nay, tiền đang giữ hộ, biểu đồ theo ngày.
  - **ATM**: bản đồ (ghim khác cả màu lẫn hình), mức đầy từng thùng, kẹt phễu, đã đổ, tạm ngưng, thêm / sửa trạm.
  - **Người dùng**: hồ sơ từng người (biến động tiền, đăng nhập kèm IP, lần đổi, sự cố), tạm ngưng có lý do, điều chỉnh tiền có lý do, xóa phải gõ lại SĐT.
  - **Rút – nạp**, **Từ thiện**, **Giao dịch**: gồm cả khách vãng lai kèm SĐT và trạng thái xác minh.
  - **An ninh**: thư viện ảnh nghi vấn. **Nhật ký hoạt động**: mọi thao tác, bấm một dòng để xem cả phiên, không sửa / xóa được từng dòng.
  - **Voucher – cửa hàng**: phiếu, thẻ voucher, cửa hàng + sản phẩm, đơn bán. **Cài đặt**: giá, hạn voucher, giây treo máy, OTP, ngưỡng cảnh báo.
- **Trang cửa hàng** `/shop`: người bán đăng nhập mã + PIN, quét QR (link `/v/<mã>` tự mở trang) hoặc gõ mã. Phiếu `DN-…` dùng một lần. **Thẻ voucher** `TV-…` (QR trên trang Người dùng, đổi mỗi 60 giây): nhập số tiền hóa đơn, thẻ bị trừ đúng số đó, thiếu thì trả thêm tiền mặt.
- **In voucher**: chọn In voucher là máy in luôn (nút **In lại phiếu**, tối đa 3 lần) → phiếu giấy (QR, mã, mệnh giá, hạn) đùn ra ở khe in ngay dưới màn hình → bấm vào phiếu để cầm (nhân vật cầm trên tay, ví ghi "Phiếu giấy đang cầm"). Bấm vào **PEACE Mart** ở bất kỳ góc nhìn nào → nhân vật vào đứng trước quầy thu ngân → thanh **Máy quét** trên màn hình thu ngân → **Quét** là trừ luôn và hiện **THANH TOÁN THÀNH CÔNG** (có giỏ hàng thì trừ vào hóa đơn, thiếu trả tiền mặt).
- **Thùng chứa bên trong**: chai / lon bị thanh gạt đẩy vào thùng nằm lại và chồng dần lên nhau (tối đa 22 vật thật mỗi thùng, vượt quá thì gộp vào lớp rác nén dưới đáy), có vách mica chắn quanh miệng thùng để vật không văng ra ngoài. Kéo xe thùng ra đổ thì rác đi theo xe và được đổ hết.
- **Thử voucher ở cửa hàng đối diện**: lấy voucher ở trạm → voucher tự vào **Ví voucher** (nút trên cùng, lưu trên trình duyệt này). Kết thúc phiên ở trạm, bấm vào **PEACE Mart** bên kia đường → camera bay tới, mở **quầy thu ngân** (trang `/shop` thật, vào thẳng tài khoản cửa hàng demo) → trong ví bấm **Đưa mã cho thu ngân quét** → **Xác nhận dùng**. Cửa hàng demo: mã `PEACEMART`, PIN `2468` (tạo bởi `tools/migrate.py`; admin tắt chế độ demo ở trang Voucher – cửa hàng thì quầy thu ngân phải đăng nhập PIN như cửa hàng thường).
- **Camera giám sát**: hộp camera + đèn REC trên màn hình trạm, nhãn "Khu vực có camera". Thử ở panel Dev: **Đá vào trạm**, **Cạy cửa 3 lần**, **Che camera** (giữ ≥ 5 giây); hoặc bấm dồn dập ≥ 5 lần vào vỏ trạm, cố mở cửa khi máy đang quét / phân loại, bỏ rác lạ 3 lần trong 1 phiên. Xem kết quả ở mục **An ninh** trang admin (ảnh, người đang đăng nhập, ghi chú, đánh dấu đã xử lý).
- **Cửa sau** (nút **Mặt sau**): mở cửa, kéo xe thùng (chai | lon | khác) ra đổ, đẩy vào; bộ đếm về 0.
- **Xem**: kéo chuột để xoay, lăn chuột để zoom, chuột phải để dịch.
- **Công cụ thử** (phím `~`, chỉ có khi `SIM_DEV_TOOLS` bật): ép vật đè nhau, chọn kiểu kẹt phễu mỗi mẻ (mặc định 1–2 vật kẹt rồi lọt khi phễu mở dần / không kẹt / kẹt cứng phải gỡ), bật/tắt đồ họa cao, ép kho đầy, tua nhanh ×3, xem ảnh gần nhất của camera khay / camera băng chuyền.

## Demo thực tế (`/demo-thuc-te`)

Nhận diện chai, lon thật bằng webcam hoặc điện thoại cắm vào máy. Phải đăng nhập tài khoản người dùng trước.

- Mở bằng `http://localhost:5000` **trên chính máy đang cắm camera**. Trình duyệt chặn camera nếu mở bằng địa chỉ `http://192.168...`.
- **Điện thoại làm camera:** Android 14 trở lên (máy có hỗ trợ) cắm USB rồi chọn **Webcam**; máy khác dùng app DroidCam hoặc Iriun. Sau đó chọn điện thoại ở ô **Camera**.
- **Realtime:** nhận diện liên tục, chỉ để xem. Không tính tiền, không lưu ảnh.
- **Thực tế:** bấm **Chụp** (hoặc phím cách), xem hóa đơn rồi bấm **Cộng vào tài khoản**. Có vật khác thì phải lấy ra và chụp lại. Cộng xong phải lấy hết vật ra khỏi khung hình thì nút Chụp mới mở lại.
- **Thử bằng ảnh có sẵn:** chỉ nhận diện, không cộng tiền, không lưu.
- Ảnh chỉ gửi tới server trên cùng máy. Ảnh được cộng tiền hoặc bị trả lại lưu ở `data/camera/`, chỉ admin xem được (trang **Giao dịch**, lọc nơi bỏ "Demo thực tế").
- **Giới hạn:** lấy chai ra rồi đưa lại đúng chai đó thì máy không biết. Muốn kiểm tra, admin xem lại ảnh từng lần.

## Thử model ngoài trạm

```bash
cd models/scripts
python test.py "D:\anh\khay.jpg"            # 1 ảnh (đường dẫn hoặc link): khoanh vật, đếm, tính tiền
python test_came.py                          # realtime qua webcam: SPACE chốt mẻ in hóa đơn, Q thoát
curl -F file=@anh.jpg http://127.0.0.1:5000/api/scan   # cần DETECTOR=yolo, SIM_DEV_TOOLS=1 (?conf=0.3 để hạ ngưỡng)
```

## Dữ liệu & train lại model (`models/`)

Dữ liệu (~12 GB) **không có trên GitHub**, tải và xử lý lại bằng script:

```bash
python models/scripts/Down_data/download_*.py        # Kaggle (cần ~/.kaggle/kaggle.json), Roboflow (ROBOFLOW_API_KEY trong .env), TACO, COCO, Open Images
python models/scripts/Xu_Ly_Du_Lieu/01_*.py ... 16_*.py   # chạy lần lượt theo số thứ tự (xem plan_xu_ly_data.md)
python models/scripts/Data_Final/01_gom.py ... 07_kiem_tra.py   # dọn nhãn theo quy ước mới, ghép vật lên khay -> models/data_final/ (thứ tự: 01, 02, 03, 03b, 04, 04b, 05, 06, 07)
python models/scripts/Train/00_kiem_tra.py           # kiểm tra GPU, RAM, dữ liệu
python models/scripts/Train/01_train.py --ten y11s_MMDD_01   # train (cấu hình: models/scripts/Train/cau_hinh.yaml)
python models/scripts/Train/theo_doi.py y11s_MMDD_01         # theo dõi tiến độ
python models/scripts/Train/02_danh_gia.py y11s_MMDD_01      # đánh giá trên val (+ chấm theo trạm)
python models/scripts/Train/04_cham_khay.py y11s_MMDD_01     # chấm trên ảnh khay, so với model đang dùng
python models/scripts/Train/03_chot_model.py y11s_MMDD_01    # chép best.pt/onnx ra models/model/ + MODEL_CARD.md
python tools/tao_anh_that_3d.py                       # cắt ảnh thật dán lên vật 3D của bản mô phỏng
```

## Kiến trúc

```
app/
  station/controller.py   Máy trạng thái của trạm (nguồn sự thật duy nhất): khay nạp + phân loại + lỗ từ thiện
  station/cashier.py      Phiên ở trạm: đăng nhập, vãng lai, OTP, cách nhận tiền, đồng hồ 30 giây, tiền lỗ từ thiện
  station/sorting.py      Thứ tự lùa vào phễu + hẹn giờ thanh gạt (hàm thuần)
  station/hal.py          Lớp phần cứng: SimulatedHardware (scene 3D qua Socket.IO) | GpioHardware (tương lai)
  detection/              MockDetector (giả lập) | YoloDetector (model thật) | background.py (so nền khay)
  routes/, sockets.py     Trang, API admin (routes/admin.py thao tác, routes/admin_reports.py báo cáo), cửa hàng (routes/shop.py), Demo thực tế (routes/camera.py), sự kiện socket theo từng trạm
  services/               user_service (SĐT, che tên), voucher_service (voucher QR, cửa hàng), station_service (mã trạm theo tỉnh,
                          địa chỉ), order_service (sản phẩm, thanh toán quầy), settings_service,
                          money_service (mọi thay đổi số dư + sao kê), card_service (mã thẻ voucher), otp_service,
                          account_service (mật khẩu, đăng ký), log_service (nhật ký thao tác),
                          camera_service (Demo thực tế: chụp, tính tiền, kiểm tra đã lấy vật ra)
  static/js/              Scene 3D (Three.js): station/interior.js (cơ cấu bên trong), sim/physics.js (vật lý Rapier),
                          items/trashManager.js (đường đi của rác), postfx.js (HDRI + hậu kỳ),
                          ui/alarm.js (còi + đèn đỏ), ui/sorterHud.js (ảnh quét + khu phân loại),
                          station/securityCam.js (camera giám sát), station/interiorCull.js (bớt vẽ cơ cấu khuất),
                          city/street.js (vỉa hè, đường, 3 trạm, chuyển trạm), city/people.js (người), city/shop.js
                          (cửa hàng, ví voucher, giỏ hàng), city/merge.js (gộp mesh), ui/quality.js (chế độ đồ họa),
                          player/player.js (nhân vật WASD + camera), city/traffic.js (xe cộ), city/npcs.js (người bỏ rác,
                          qua đường), city/litter.js (rác dưới đất), ui/minimap.js (bản đồ nhỏ)
                          city/layout.js (chọn khu theo window.AREA_SLUG), city/areas/*.js (mỗi khu một file: myKhe,
                          cauRong, linhUng, nguHanhSon, cauVang; common.js = hàm dùng chung), city/osm.js (dựng nhà,
                          đường từ OpenStreetMap), city/particles.js (lửa, nước, sương mù), ui/night.js (ngày / đêm)
  static/vendor/          three.js r160 (+ addons hậu kỳ), Rapier 0.12 (WASM, Apache-2.0), HDRI Poly Haven (CC0), gsap, socket.io
  static/textures/real/   Ảnh thật (đã tách nền) phủ lên vật 3D
  static/screen/          Màn hình cảm ứng (SĐT, vãng lai, OTP, nhận tiền, lỗ từ thiện) + bộ gõ Telex
  i18n.py, static/i18n/   Đổi Việt / Anh: từ điển en.js, bộ dịch ở trình duyệt (i18n.js) và ở server (file CSV)
  static/ui/, templates/web/           Giao diện chung, trang chủ, trang Người dùng (routes/user.py)
                          ui.css = màu và khung chung: xanh lá + trắng là chính, xanh biển = chai, voucher; vàng = tiền;
                          cam san hô = từ thiện; đỏ chỉ để báo lỗi. app.html = khung có menu trái (Người dùng, Admin).
                          img/pics.svg = bộ hình nhỏ dùng chung cho mọi trang và màn hình ATM
  static/admin/, static/shop/, templates/shop.html   Trang admin trung tâm, trang cửa hàng nhận voucher
models/
  chup_data.html          Chụp 162 ảnh khay để train lại (bấm đúp để mở), lưu vào data_tu_chup/
  scripts/                Down_data/ (tải) · Xu_Ly_Du_Lieu/ (xử lý cũ) · Data_Final/ (data mới) · Train/ (train, đánh giá) · test.py · test_came.py
  model/                  best.pt, best.onnx, MODEL_CARD.md, y11s_1214_01/ (biểu đồ, báo cáo đánh giá)
  report.md               Báo cáo model
database/schema.sql       Tạo bảng MySQL
tests/                    pytest (SQLite in-memory, không đụng atm_db)
tools/                    i18n_scan.py (tìm chữ chưa dịch), migrate.py, backup_db.py (sao lưu CSDL ra .sql), cleanup_test_data.py, tao_anh_that_3d.py,
                          osm_areas.py (tải và chuyển dữ liệu OpenStreetMap cho các khu 3D)
```

Scene 3D đóng vai "phần cứng ảo". Nó gửi sự kiện cảm biến: cửa khoang nạp, cửa sau, xe thùng, vật rơi qua lỗ từ thiện. Nó nhận lệnh cơ cấu và báo khi chạy xong:
`lock_door`, `pop_door`, `alarm`, `tray_vibrate`, `capture{camera: tray|belt|security}`, `tray_gate{open}`, `gripper_push{bbox}`, `tray_sweep` (1 vật), `funnel_open{level 0..1}`, `funnel_shake`, `belt_wait{seconds} → {arrived}`, `belt_sort{kind, delay}`, `slot_gate`, `set_led`. Lên máy thật chỉ cần viết `GpioHardware` cùng interface trong `app/station/hal.py`.

Cảm biến an ninh gửi qua socket `security {name: impact{g} | tamper | camera_blocked{giây, 0 = hết che}}`.

Ảnh mỗi lần quét lưu ở `data/scans/`, ảnh cắt vật bị loại ở `data/crops/` – có thể dùng làm dữ liệu train thêm. Ảnh camera giám sát lưu ở `data/security/`, ảnh Demo thực tế ở `data/camera/`: hai loại này chỉ admin đã đăng nhập mới xem được.

## An toàn

- Mọi thay đổi số dư đi qua `money_service`, khóa dòng trong CSDL và ghi sao kê: bấm hai lần không trừ hay cộng hai lần.
- Demo thực tế: server tự đếm và tính tiền từ ảnh, không nhận số lượng hay số tiền từ trình duyệt.
- Nhập sai 5 lần thì chặn 5 phút: mật khẩu người dùng, OTP, mật khẩu admin, PIN cửa hàng.
- Chỉ lưu 4 số cuối tài khoản ngân hàng. Nhật ký không ghi mật khẩu, mã OTP, số tài khoản đầy đủ.
- Thông báo cho admin chỉ gửi tới trình duyệt đã đăng nhập admin.

### Trước khi dùng thật

1. Nối dịch vụ SMS ở `app/services/otp_service.py` (`send_sms`) và đặt `DEMO_OTP = ""` trong `app/config.py`.
2. Đổi `ADMIN_PASSWORD` và `SECRET_KEY` trong `.env`, đặt mật khẩu cho MySQL.
3. Đặt `SIM_DEV_TOOLS=0`, tắt cửa hàng demo ở trang Voucher – cửa hàng.
4. Chạy sau HTTPS. Viết `GpioHardware` cho máy thật: hiện sự kiện cảm biến đến từ cảnh 3D nên ai mở trang cũng giả lập được việc bỏ chai.
5. Việc chuyển tiền về ngân hàng đang là mô phỏng, cần hợp đồng với ngân hàng hoặc cổng thanh toán.

## Kiểm thử

```bash
python -m pytest -q
```
