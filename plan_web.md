# Plan thiết kế lại web PEACE – ATM Đồng Nát

> **Cập nhật:** 13/12/2026, bản 6 (lỗ từ thiện có tính tiền và chọn voucher, đã rà soát toàn bộ). **Trạng thái: ĐÃ DUYỆT 14/12/2026.**
> Giai đoạn 1 (giao diện chung, trang chủ): **xong, bạn đã duyệt**. Giai đoạn 2 (cơ sở dữ liệu, người dùng, OTP, thẻ voucher, màn hình ATM, vãng lai, lỗ từ thiện, nhật ký): **xong, bạn đã duyệt**; `atm_db` đã nâng cấp, bản sao lưu: `backups/atm_db_20261214_011418.sql`. Giai đoạn 3 (trang Admin): **xong, bạn đã duyệt**. Giai đoạn 4 (Demo 3D khu Mỹ Khê): **xong, bạn đã duyệt**. Giai đoạn 5 (Demo thực tế): **xong, bạn đã duyệt**. Giai đoạn 6 (rà soát, README): **đã làm 14/12/2026, chờ bạn xem**.
> Việc train lại model làm sau, theo `plan_train_lai.md`.

## 0. Những gì bạn đã chốt

| # | Nội dung | Quyết định |
|---|---|---|
| 1 | Nhận ra người dùng | Bằng **số điện thoại**. Đăng ký: tên, SĐT, mật khẩu 2 lần, rồi OTP. Ở ATM có thêm **khách vãng lai**: không cần tài khoản nhưng vẫn phải nhập SĐT. Bản demo OTP luôn là `123456` |
| 2 | Rút tiền | Nhập số tài khoản + **OTP**, xong ngay, **không cần admin duyệt** |
| 3 | Voucher | Hai loại: **in phiếu tại ATM**, và **voucher cộng dồn trên web** có QR để mua hàng ở cửa hàng liên kết |
| 4 | Demo thực tế | Hai chế độ **Realtime** (chỉ vẽ khung) và **Thực tế** (bấm chụp 1 ảnh, nhận diện rồi tính tiền) |
| 5 | Đăng nhập khi demo | Demo 3D: đăng nhập **trên màn hình ATM**, hoặc dùng vãng lai. Demo thực tế: đăng nhập **ngay khi vào trang** |
| 6 | Demo 3D | Chọn khu trên bản đồ **Đà Nẵng** rồi mới vào 3D, mỗi khu **3 trạm**. Đợt này chỉ mở khu Mỹ Khê |
| 7 | Dữ liệu | Không dùng dữ liệu mẫu |
| 8 | Admin | Một mật khẩu chung `admin123`. Có trang tổng từ thiện và danh sách người góp kèm giờ |
| 9 | Thứ tự làm | Trang chủ → người dùng → admin → 3D khu Mỹ Khê → demo thực tế → rà soát |
| 10 | Khu 3D | **Đợt này giữ cảnh biển Mỹ Khê đang có.** Cầu Rồng, Linh Ứng, Ngũ Hành Sơn, Cầu Vàng làm **khi bạn ra lệnh** |
| 11 | Vào ATM | **Dùng khay thì ai cũng phải nhập SĐT.** Đã có tài khoản: vào luôn. Chưa có: đăng ký tại máy hoặc bấm **Vãng lai** |
| 12 | Nút nhận tiền ở ATM | Có tài khoản: Cộng vào tài khoản, In voucher, Từ thiện. Vãng lai: thêm **Chuyển vào STK**, muốn cộng vào tài khoản thì phải đăng ký. **Chuyển STK và in voucher luôn cần OTP** |
| 13 | Chụp ở Demo thực tế | Xem kết quả rồi bấm **Cộng vào tài khoản** |
| 14 | Vãng lai bỏ đi | Treo **30 giây** không thao tác thì tiền tự chuyển vào **từ thiện**, admin thấy với thẻ "Khách vãng lai". Người có tài khoản thì tự cộng vào tài khoản |
| 15 | Nhật ký | **Mọi thao tác** ở ATM, web, cửa hàng và admin đều được lưu để quản lý (mục 5.5) |
| 16 | Lỗ từ thiện | Bỏ chai/lon vào là màn hình ATM **tự hiện 2 nút: Lấy voucher, Từ thiện**. Bỏ thêm thì **cộng dồn tiền**. Treo 30 giây thì góp từ thiện hết |

## 1. Tóm tắt

| Nút ở trang chủ | Địa chỉ | Đăng nhập | Hiện trạng |
|---|---|---|---|
| **Người dùng** | `/nguoi-dung` | SĐT + mật khẩu | Làm mới |
| **Admin** | `/admin` | Mật khẩu chung | Có sẵn, thiết kế lại và bổ sung |
| **Demo 3D** | `/demo-3d` | Trên màn hình ATM | Có sẵn cảnh biển, thêm trang chọn khu và màn hình ATM mới |
| **Demo thực tế** | `/demo-thuc-te` | Ngay khi vào trang | Làm mới |

**Một tài khoản dùng cho mọi nơi:** bỏ chai trong bản 3D hay trước camera, mở trang Người dùng đều thấy tiền tăng.

**Dùng lại được:** máy trạng thái của trạm, phiếu voucher, cửa hàng, giao dịch, sự cố an ninh, cơ cấu bên trong trạm 3D.

## 2. Phong cách chung

| | Chọn |
|---|---|
| Màu nền | Trắng `#FFFFFF`, vùng phụ xanh rất nhạt `#F2F8F4` |
| Màu chính | Xanh lá đậm `#15803D` cho nút và liên kết (chữ trắng trên nền này dễ đọc) |
| Màu nhấn | Xanh tươi `#22C55E` cho biểu đồ, biểu tượng, vạch mức đầy |
| Cảnh báo | Vàng cam = sắp đầy, đỏ = đầy / lỗi / xóa. Luôn kèm chữ |
| Chữ | Be Vietnam Pro, lưu sẵn trong dự án |
| Biểu tượng | Một bộ SVG thống nhất, không dùng emoji |
| Giao diện tối | Bỏ, vì trái với màu bạn chọn |

Trang người dùng ưu tiên **điện thoại**, admin ưu tiên **máy tính**, trang chủ đẹp trên cả hai.

## 3. Trang chủ `/`

```
┌───────────────────────────────────────────────────────────┐
│  PEACE                                                    │
│   Đổi chai nhựa, lon nhôm                  ┌───────────┐  │
│   lấy tiền ngay tại trạm.                  │ ảnh trạm  │  │
│                                            │ ATM (3D)  │  │
│   Bỏ vào khay · Máy tự đếm · Nhận tiền     └───────────┘  │
│  ┌────────────┐┌────────────┐┌────────────┐┌────────────┐ │
│  │ Người dùng ││   Admin    ││  Demo 3D   ││Demo thực tế│ │
│  └────────────┘└────────────┘└────────────┘└────────────┘ │
└───────────────────────────────────────────────────────────┘
```

- Bốn nút đúng thứ tự, thấy ngay không cần cuộn. Trên điện thoại xếp 2 × 2.
- Cuộn xuống có 3 bước sử dụng và bảng giá lấy từ cài đặt thật.
- Link cũ `/?station=2` tự chuyển sang bản 3D của trạm đó.

## 4. Người dùng `/nguoi-dung`

### 4.1 Đăng ký, đăng nhập

**Đăng ký:**

1. Nhập **tên**, **số điện thoại**, **mật khẩu**, **nhập lại mật khẩu**.
2. Màn hình "Nhập mã OTP đã gửi về số 09x…". Bản demo: mã `123456`, có dòng nhắc nhỏ ngay dưới ô nhập.
3. Đúng mã thì tạo tài khoản và vào thẳng.

**Đăng nhập:** số điện thoại + mật khẩu. **Quên mật khẩu:** SĐT + OTP rồi đặt lại.

- Tên được phép trùng, số điện thoại thì không.
- **Người dùng cũ** (10 tài khoản, đã có SĐT nhưng chưa có mật khẩu): đăng ký bằng đúng số đó, qua OTP, đặt mật khẩu. Số dư và lịch sử cũ được giữ nguyên.
- Sai mật khẩu hoặc OTP 5 lần thì chặn 5 phút.

> **OTP chỉ là giả lập, không có tin nhắn nào được gửi.** Ai biết mã `123456` cũng chiếm được tài khoản nếu biết số điện thoại. Chỉ dùng để demo, không đưa lên Internet khi chưa nối dịch vụ SMS thật. Phần OTP viết tách riêng để sau này thay dễ dàng.

### 4.2 Các màn hình

| Menu | Nội dung |
|---|---|
| **Tổng quan** | Số dư, số dư thẻ voucher, tổng chai/lon đã đổi, 5 biến động gần nhất. Nút chính: Rút tiền, Thẻ voucher, Từ thiện |
| **Lịch sử quy đổi** | Từng lần đổi: ngày giờ, ở đâu (ATM nào / demo thực tế), số chai, số lon, số tiền, kết quả. Lọc theo tháng |
| **Biến động số dư** | Giống sao kê ngân hàng: mỗi dòng có giờ, nội dung, + / −, số dư sau đó |
| **Rút tiền** | Mục 4.3 |
| **Thẻ voucher** | Mục 4.4 |
| **Từ thiện** | Góp từ số dư, xem các lần đã góp (ở web và ở ATM) |
| **Tìm ATM** | Bản đồ các trạm, màu theo mức đầy, nút chỉ đường |
| **Thông tin cá nhân** | Tên, SĐT (đổi số cần OTP), đổi mật khẩu, lịch sử đăng nhập của chính mình |

### 4.3 Rút về tài khoản ngân hàng

1. Nhập số tiền, chọn ngân hàng hoặc ví, nhập số tài khoản.
2. Xem lại thông tin, nhập **OTP**.
3. Trừ số dư và báo **thành công ngay**. Admin thấy trong lịch sử, không phải duyệt.

- Đây là **mô phỏng**: số dư trong hệ thống bị trừ nhưng không có tiền thật được chuyển. Muốn chuyển thật phải ký hợp đồng với ngân hàng hoặc cổng thanh toán.
- Chỉ lưu tên ngân hàng và 4 số cuối, không lưu số tài khoản đầy đủ.

### 4.4 Hai loại voucher

| | Phiếu in tại ATM | **Thẻ voucher trên web** (mới) |
|---|---|---|
| Tạo ở đâu | Màn hình ATM, in ra giấy | Trang Người dùng |
| Giá trị | Cố định lúc in | **Cộng dồn**: nạp thêm từ số dư bất cứ lúc nào |
| Dùng | Một lần, dư không hoàn | **Nhiều lần**, mua bao nhiêu trừ bấy nhiêu, còn lại để lần sau |
| Hạn | 30 ngày | Không hết hạn |
| Mã QR | In cố định trên phiếu | Hiện trên điện thoại, **tự đổi mỗi 60 giây** để ảnh chụp màn hình không dùng lại được |

**Cả hai loại chỉ để mua hàng, không đổi ngược về số dư.** Trước khi nạp thẻ hoặc in phiếu, màn hình nhắc rõ điều này để người dùng không bấm nhầm.

**Cách dùng thẻ ở cửa hàng:** khách mở QR → cửa hàng quét → nhập số tiền hóa đơn → thẻ bị trừ → khách thấy thông báo và dòng lịch sử ngay. Không đủ tiền thì trừ hết phần có, còn lại trả tiền mặt.

Nếu không quét được, dưới QR có mã chữ để cửa hàng gõ tay.

### 4.5 Ở màn hình ATM

#### Bước 1: vào máy

```
                                ┌── đã có tài khoản ──► vào luôn
Màn hình chờ ─► Nhập SĐT ───────┤
                                └── chưa có ──┬─► [Tạo tài khoản]   tên + OTP
                                              └─► [Dùng vãng lai]   giữ SĐT vừa nhập
```

- **Bắt buộc nhập SĐT**, kể cả khách vãng lai. Sai định dạng thì không cho đi tiếp.
- Bước này chưa cần OTP để bỏ chai cho nhanh. SĐT của khách vãng lai lúc này mang nhãn **"chưa xác minh"**, nhập đúng OTP thì đổi thành **"đã xác minh"**.
- SĐT đã có tài khoản thì vào thẳng tài khoản đó, không chọn vãng lai được. Tên bị che bớt và **số dư bị ẩn** cho tới khi nhập OTP, phòng khi người khác nhập số của họ.
- Tài khoản tạo tại máy dùng được ngay, mật khẩu đặt sau trên web.
- Tài khoản đang bị tạm ngưng: báo liên hệ quản lý, không dùng vãng lai bằng số đó được.

#### Bước 2: bỏ chai, lon

Giống nhau cho mọi người: bỏ vào khay, máy đếm, có vật lạ thì trả lại.

#### Bước 3: nhận tiền

| Nút | Có tài khoản | Khách vãng lai |
|---|---|---|
| **Cộng vào tài khoản** | Cộng ngay, không cần OTP | Phải đăng ký: thêm tên + **OTP**, xong thì cộng tiền mẻ này vào |
| **In voucher** | **OTP**. Chọn được số tiền, có thể in thêm từ số dư | **OTP**, in tiền mẻ này |
| **Chuyển vào STK** | Không có ở ATM, làm trên web (mục 4.3) | Chọn ngân hàng, nhập STK, xem lại, **OTP** |
| **Từ thiện** | Góp tiền mẻ này, không cần OTP | Như bên trái |

- OTP gửi về đúng SĐT đã nhập ở bước 1. Nhập đại số của người khác thì không có mã, nên **không lấy được tiền**.
- Lỡ gõ sai SĐT: có nút **Sửa số điện thoại** ngay ở màn hình OTP. Nếu số mới đã có tài khoản thì sau khi đúng OTP sẽ chuyển sang tài khoản đó.
- Sai OTP 5 lần: khóa Chuyển STK và In voucher cho mẻ này, chỉ còn Từ thiện.
- Khách vãng lai chỉ nhận tiền cho mẻ đang làm. Máy không giữ số dư cho họ.
- Chỉ lưu 4 số cuối STK.

> Trong bản demo, OTP luôn là `123456` nên ai cũng vượt qua được bước này. Việc chặn "lấy đại số điện thoại" chỉ có tác dụng thật khi nối dịch vụ SMS.

#### Khi treo máy

| | Không thao tác | Tiền đi đâu |
|---|---|---|
| **Khách vãng lai** | 30 giây | Tự chuyển vào **quỹ từ thiện** |
| **Có tài khoản** | 30 giây | Tự **cộng vào tài khoản** của họ |

- Từ giây thứ 15 hiện đếm ngược lớn: "Còn 15 giây, tiền sẽ được chuyển vào quỹ từ thiện", kèm nút **Tôi vẫn đang dùng**.
- Mỗi lần chạm màn hình thì tính lại từ đầu. Riêng màn hình chờ OTP được 60 giây, vì tin nhắn thật cần thời gian mới tới.
- Màn hình nhận tiền của khách vãng lai ghi sẵn quy định này ngay từ đầu.
- **Chỉ đếm khi máy đang chờ người chọn.** Lúc cửa đang mở, máy đang quét hoặc đang in thì đồng hồ dừng.
- Đã vào máy nhưng chưa bỏ gì thì không có tiền để chuyển, máy tự thoát sau 120 giây như hiện tại.
- Số giây chỉnh được trong Cài đặt của admin.

### 4.6 Lỗ từ thiện trên thân máy

Dành cho người muốn bỏ nhanh, **không cần nhập SĐT trước**. Hiện tại lỗ này chỉ đếm chai/lon và hiện lời cảm ơn. Bản mới **có quy ra tiền**, cùng giá với khay.

```
Bỏ chai/lon vào lỗ ─► máy nhận diện ─► màn hình ATM tự hiện:

┌──────────────────────────────────────────┐
│     Chai 2 · Lon 1 · 700đ                │
│     Bỏ thêm để cộng dồn                  │
│  ┌────────────────┐  ┌────────────────┐  │
│  │  LẤY VOUCHER   │  │    TỪ THIỆN    │  │
│  └────────────────┘  └────────────────┘  │
│  Còn 30 giây, sau đó góp từ thiện hết    │
└──────────────────────────────────────────┘
```

| Tình huống | Máy làm gì |
|---|---|
| **Bỏ thêm chai/lon** | Cộng dồn vào số tiền đang hiện, đếm lại từ 30 giây |
| **Từ thiện** | Góp hết số tiền đang hiện, hiện lời cảm ơn, về màn hình chờ. Không cần SĐT |
| **Lấy voucher** | Nhập SĐT → **OTP** → in phiếu. Màn hình nhập OTP được 60 giây |
| **Treo 30 giây** | Tự góp từ thiện **toàn bộ** số tiền, về màn hình chờ |
| **Sai OTP 5 lần** | Chỉ còn nút Từ thiện |
| **Bỏ vật khác** | Không tính tiền, rơi xuống thùng rác khác như hiện tại, màn hình báo rõ |

- Lỗ nhận từng món một. Trong lúc băng chuyền đang chạy thì nắp đóng và đồng hồ dừng.
- Lấy voucher bằng SĐT đã có tài khoản thì phiếu hiện luôn trong trang Người dùng. SĐT chưa có tài khoản thì ghi là khách vãng lai.
- **Đang có người dùng khay mà có người khác bỏ vào lỗ:** tiền đó góp thẳng vào từ thiện, chỉ hiện thẻ cảm ơn nhỏ. Màn hình của người đang dùng không bị cắt ngang và tiền hai bên không lẫn nhau.
- Các lượt bỏ lỗ từ trước khi đổi vẫn giữ nguyên 0đ, không tính lại tiền.

## 5. Admin `/admin`

Đăng nhập bằng mật khẩu `admin123`. Khi bắt đầu làm, mình đổi giá trị này trong `.env`. Mật khẩu này dễ đoán, chỉ nên dùng khi demo.

| Menu | Nội dung | So với hiện tại |
|---|---|---|
| **Tổng quan** | Chai/lon hôm nay, tiền đã trả, số dư đang giữ, tổng từ thiện, việc cần xử lý (ATM đầy, sự cố mới), biểu đồ theo ngày | Thêm biểu đồ và việc cần làm |
| **ATM** | Bản đồ và chi tiết từng trạm | Làm lại |
| **Người dùng** | Danh sách và hồ sơ đầy đủ | Bổ sung nhiều |
| **Rút – nạp** | Toàn bộ biến động tiền của mọi người | **Mới** |
| **Từ thiện** | Mục 5.1 | **Tách thành trang riêng** |
| **An ninh** | Ảnh nghi phá hoại và các sự cố | Làm lại dạng thư viện ảnh |
| **Nhật ký hoạt động** | Mọi thao tác của mọi người, gồm cả đăng nhập kèm IP (mục 5.5) | **Mới** |
| **Giao dịch** | Mọi lần đổi chai/lon, có ảnh | Có sẵn, thêm nguồn demo thực tế |
| **Voucher – cửa hàng** | Phiếu, thẻ voucher, cửa hàng, sản phẩm, đơn bán | Gộp 2 tab cũ |
| **Cài đặt** | Giá, hạn voucher, ngưỡng cảnh báo, số giây treo máy, thời gian chờ OTP | Có sẵn, bổ sung |

### 5.1 Từ thiện

- **Tổng quỹ** (số lớn trên cùng), tổng tháng này, số lượt góp, biểu đồ theo tháng. Tách riêng: người có tài khoản, vãng lai, lỗ từ thiện. Mỗi nhóm chia tiếp tự chọn và tự động (hết 30 giây).
- **Danh sách góp**, mới nhất ở trên. Ví dụ cách hiển thị:

| Thời gian | Người góp | SĐT | Góp ở | Cách góp | Số tiền |
|---|---|---|---|---|---|
| ngày/tháng/năm giờ:phút:giây | Họ tên | 09x… | Web hoặc mã ATM | Tự chọn | …đ |
| ngày/tháng/năm giờ:phút:giây | `Khách vãng lai` | 09x… (chưa xác minh) | Mã ATM | Tự chọn | …đ |
| ngày/tháng/năm giờ:phút:giây | `Khách vãng lai` | 09x… (chưa xác minh) | Mã ATM | Tự động (hết 30 giây) | …đ |
| ngày/tháng/năm giờ:phút:giây | `Khách vãng lai` · Lỗ từ thiện | Không nhập | Mã ATM | Tự chọn hoặc tự động | …đ |

- Lọc theo ngày, ATM, loại người góp, cách góp. Tìm theo tên hoặc SĐT. Bấm vào tên mở hồ sơ. Xuất file CSV.
- Bấm vào một dòng để xem gồm bao nhiêu chai, lon và ảnh quét. Các lượt bỏ lỗ từ thiện cũ (0đ) xem ở bộ lọc riêng.

**Thẻ "Khách vãng lai"** kèm SĐT và trạng thái xác minh, dùng thống nhất ở mọi trang admin: Giao dịch, Rút – nạp, Voucher, Từ thiện, An ninh. Có bộ lọc riêng. Tìm theo SĐT ra được cả những lần dùng vãng lai lẫn tài khoản đăng ký sau này bằng số đó. Mục Tổng quan có số lượt và số tiền của khách vãng lai hôm nay.

### 5.2 ATM trên bản đồ

```
┌──────────────────────────────────┬────────────────────────┐
│        BẢN ĐỒ ĐÀ NẴNG            │  DNG-001 · Đang chạy   │
│      ● (xanh: còn trống)         │  Đầy 21%  ██░░░░░░░░   │
│              ▲ (cam: sắp đầy)    │  Chai · Lon · Khác     │
│   ■ (đỏ: đã đầy)                 │  Thùng mini trái/phải  │
│         ○ (xám: tạm ngưng)       │  Đổ lần cuối           │
│  [Tất cả] [Sắp đầy] [Lỗi] [Tắt]  │  [Đã đổ] [Tạm ngưng]   │
└──────────────────────────────────┴────────────────────────┘
```

- Chi tiết: mức đầy từng thùng, kẹt phễu, người đang dùng, số chai/lon và tiền hôm nay, lần đổ gần nhất, sự cố, địa chỉ, nút mở bản 3D của trạm.
- Ghim khác nhau cả màu lẫn hình. Dưới 70% bình thường, 70–90% sắp đầy, trên 90% cần đổ ngay.
- **Mọi con số đều từ hoạt động trên hệ thống.** Trạm mới bắt đầu từ 0, không điền số cho đẹp.
- Hình nền bản đồ cần Internet. Mất mạng thì hiện danh sách thay thế.

### 5.3 Hồ sơ một người dùng

| Phần | Nội dung |
|---|---|
| Thông tin | Tên, SĐT, ngày đăng ký, trạng thái |
| Tiền | Số dư, thẻ voucher, tổng nạp từ chai/lon, tổng rút, từ thiện, **bảng biến động từng dòng** |
| Đăng nhập | Thời gian, IP, thiết bị, ở web hay ATM nào, thành công hay thất bại |
| Đổi đồng nát | Từng lần, ở đâu |
| Sự cố | Các lần bị camera an ninh ghi lại |

- **Tạm ngưng:** bắt buộc ghi lý do, đăng xuất ngay, không dùng được web và ATM. Số dư giữ nguyên, mở lại được.
- **Xóa:** xác nhận bằng cách gõ lại SĐT. Còn tiền trong số dư hoặc thẻ voucher thì chưa cho xóa. Giao dịch cũ giữ lại nhưng ẩn danh.
- **Điều chỉnh số dư:** bắt buộc ghi lý do, lưu vào nhật ký hoạt động.

**Về "IP đăng nhập ở đâu":** IP không cho biết địa chỉ nhà, và khi demo chung Wi-Fi chỉ có dạng `192.168.x.x` nên không tra ra vị trí được. Mình hiện IP, thiết bị, thời gian và **ATM đã dùng**. Không gửi IP người dùng sang dịch vụ bên ngoài.

### 5.4 An ninh

- Thư viện ảnh: loại sự cố, ATM, thời gian, người đang đăng nhập lúc đó. Xem ảnh lớn, ghi chú, đánh dấu đã xử lý.
- Ghi "**nghi vấn**": cảm biến có thể báo nhầm, và tài khoản đang mở chưa chắc là người gây ra.
- Hiện chưa có sự cố nào. Ảnh sẽ có khi bạn thử đập máy, che camera trong bản 3D.

### 5.5 Nhật ký hoạt động

Một bảng duy nhất ghi lại **mọi thao tác**, mới nhất ở trên, tự cập nhật khi có thao tác mới:

| Cột | Nội dung |
|---|---|
| Thời gian | Đến từng giây |
| Ai | Tên + SĐT, `Khách vãng lai` + SĐT, tên cửa hàng, hoặc `Admin` |
| Ở đâu | Mã ATM, web, demo thực tế, cửa hàng. Kèm IP và thiết bị nếu là web |
| Thao tác | Bảng dưới |
| Chi tiết | Số chai, số lon, số tiền, 4 số cuối STK, mã voucher... |
| Kết quả | Thành công, thất bại (lý do), tự động |

**Những thao tác được ghi:**

| Nơi | Thao tác |
|---|---|
| ATM | Nhập SĐT, vào tài khoản, đăng ký, chọn vãng lai, mở/đóng cửa, kết quả quét từng mẻ, bị trả lại vì vật lạ, OTP đúng/sai, sửa SĐT, chuyển STK, in và in lại voucher, từ thiện, cộng tài khoản, tự chuyển từ thiện, kết thúc phiên. **Lỗ từ thiện:** từng món bỏ vào, số tiền cộng dồn, chọn voucher hay từ thiện, tự góp khi hết giờ |
| Web người dùng | Đăng ký, đăng nhập đúng/sai, đăng xuất, quên mật khẩu, rút tiền, nạp thẻ voucher, từ thiện, đổi thông tin/SĐT/mật khẩu |
| Demo thực tế | Chụp ảnh, kết quả nhận diện, cộng tiền |
| Cửa hàng | Đăng nhập, quét voucher, trừ tiền, quét lỗi |
| Admin | Đăng nhập, tạm ngưng, mở lại, xóa tài khoản, điều chỉnh số dư, đổi giá và cài đặt, thêm/sửa/tắt ATM, đã đổ thùng, xử lý sự cố |

- **Lọc** theo người, SĐT, ATM, loại thao tác, kết quả, ngày. Xuất file CSV.
- Bấm vào một dòng để xem cả phiên đó từ đầu đến cuối, kèm ảnh quét nếu có.
- **Không ai sửa hay xóa từng dòng được**, kể cả admin, để nhật ký đáng tin.
- Xóa tài khoản thì dòng nhật ký vẫn còn, nhưng tên và SĐT được ẩn danh.
- **Không ghi** mật khẩu, mã OTP, số tài khoản đầy đủ.
- Chế độ Realtime ở Demo thực tế chỉ ghi lúc bật và tắt, không ghi từng khung hình.

## 6. Demo 3D `/demo-3d`

### 6.1 Chọn khu vực trước

Trang đầu là **bản đồ Đà Nẵng** với các ghim khu vực và thẻ ảnh bên cạnh. Bấm một khu mới tải cảnh 3D của khu đó, ví dụ `/demo-3d/my-khe`. Trong cảnh có nút đổi khu.

### 6.2 Các khu

Tọa độ lấy từ OpenStreetMap ngày 13/12/2026:

| # | Khu | Tọa độ | Điểm nhận ra ngay | Khi nào làm |
|---|---|---|---|---|
| 1 | **Biển Mỹ Khê** | 16.0612, 108.2476 | Bãi cát, dừa, đường Võ Nguyên Giáp | **Đợt này:** giữ cảnh đang có, giảm người và xe |
| 2 | **Cầu Rồng** | 16.0611, 108.2279 | Cầu dài 666 m, rộng khoảng 36–37,5 m, 6 làn xe, thân rồng thép | Chờ bạn ra lệnh |
| 3 | **Chùa Linh Ứng – Sơn Trà** | 16.1002, 108.2784 | Tượng Quan Âm cao 67 m trên đài sen | Chờ bạn ra lệnh |
| 4 | **Ngũ Hành Sơn** | 16.0040, 108.2628 | Núi đá Thủy Sơn, bậc đá lên chùa | Chờ bạn ra lệnh |
| 5 | **Cầu Vàng – Bà Nà** | 15.9951, 107.9964 | Cầu dài khoảng 150 m trên hai bàn tay đá | Chờ bạn ra lệnh |

Đợt này có **3 trạm** đang có ở Mỹ Khê (DNG-001 đến 003). Bốn khu còn lại hiện trên bản đồ với chữ **"Sắp có"**, chưa bấm vào được và chưa có trạm. Mỗi khu làm sau có thêm 3 trạm.

Có thể thêm sau: phố cổ Hội An (nay thuộc thành phố Đà Nẵng), chợ Hàn, nhà thờ Con Gà, cầu Sông Hàn.

### 6.3 "Thật" đến mức nào (áp dụng cho các khu làm sau)

Cảnh Mỹ Khê hiện tại là cảnh biển dựng tay, chưa theo bản đồ thật. Đợt này giữ nguyên theo ý bạn, chỉ giảm người, giảm xe và đổi màu giao diện.

| Phần | Cách làm | Mức giống thật |
|---|---|---|
| Vị trí, đường đi, bờ biển, bờ sông | Lấy từ dữ liệu OpenStreetMap | Đúng thật |
| Công trình nổi tiếng | Dựng tay theo kích thước công bố và ảnh tham khảo | Đúng tỉ lệ, đơn giản hóa chi tiết |
| Nhà xung quanh | Hình mặt bằng thật từ OpenStreetMap, dựng khối | Đúng chỗ, **chiều cao đa phần phải ước lượng** vì rất ít nhà có số liệu |
| Núi, đồi | Dựng đơn giản theo độ cao công bố | Gần giống |
| Cây, dù, ghế, người, xe | Đặt thêm cho sinh động | Không phải vật có thật |

- Đây **không phải bản quét 3D** như Google Earth. Dữ liệu đó bị giới hạn bản quyền, tốn phí và quá nặng.
- Phải ghi nguồn "© OpenStreetMap contributors" trong cảnh.
- Một số số liệu chưa thống nhất giữa các nguồn, như độ cao Ngũ Hành Sơn (106 m hoặc hơn) hay chiều dài Cầu Vàng (148,6–150 m). Sẽ ghi lại nguồn đã dùng cho từng công trình.
- **Vị trí là thật, nhưng ngoài đời chưa có máy ATM nào đặt ở đó.** Web sẽ ghi "vị trí mô phỏng" để người xem không hiểu nhầm.
- Cửa hàng PEACE Mart là cửa hàng hư cấu. Không dùng tên cửa hàng thật khi chưa có thỏa thuận với họ.

### 6.4 Chạy thử trong 3D

| Việc | Cách làm |
|---|---|
| Đăng nhập | Trên màn hình ATM: nhập SĐT, rồi vào tài khoản, đăng ký tại máy hoặc vãng lai (mục 4.5) |
| Không dùng model | Luôn chạy bộ nhận diện giả lập. Bỏ mục chọn model khỏi bảng Dev |
| Dễ xem cho người mới | Nút **Xem tự động**: máy chạy trọn một lượt, có chữ giải thích từng bước. Chạy trên ATM tạm, không ghi vào dữ liệu thật và không hiện ở trang Admin |
| Lỗ từ thiện | Bỏ vào không cần nhập SĐT, màn hình ATM tự hiện nút Lấy voucher và Từ thiện (mục 4.6) |

**Ít người, ít xe:**

| | Hiện tại | Đề xuất |
|---|---|---|
| Người đi vỉa hè | 23 | 6 |
| Người trên cát, mép nước | 11 | 3 |
| Người dưới biển | 22 | 5 |
| Người nằm phơi nắng (thêm khi làm) | 13 | 2 |
| Ô tô / xe máy | 8 / 12 | 2 / 4 |
| Người tự tới bỏ rác / qua đường | tối đa 2 + 2 | tối đa 1 + 1 |

## 7. Demo thực tế `/demo-thuc-te`

**Phải đăng nhập tài khoản người dùng trước.** Chưa đăng nhập thì hiện trang đăng nhập, xong tự quay lại đây.

```
┌──────────────────────────────────────────────────────────┐
│  [ Realtime ]  [ Thực tế ]          Nguyễn Văn A · 5.200đ│
├────────────────────────────────────┬─────────────────────┤
│                                    │ Chế độ THỰC TẾ      │
│                                    │ Chai nhựa  2 × 200  │
│      HÌNH CAMERA / ẢNH ĐÃ CHỤP     │ Lon        3 × 300  │
│      (vẽ khung chai/lon/khác)      │ Vật khác   0        │
│                                    │ Tổng      1.300đ    │
│ Camera [DroidCam ▾]   ( CHỤP )     │ [Cộng vào tài khoản]│
│                                    │ [Chụp lại]          │
└────────────────────────────────────┴─────────────────────┘
```

### 7.1 Hai chế độ

| | **Realtime** | **Thực tế** |
|---|---|---|
| Camera | Chạy liên tục | Chạy để ngắm, chưa nhận diện |
| Nhận diện | Từng khung hình, vẽ khung ngay | Chỉ trên **1 ảnh** khi bấm **Chụp** |
| Nút Chụp | Ẩn | Hiện |
| Tính tiền | Không, chỉ hiện số chai/lon đang thấy | Có, ra hóa đơn cụ thể |
| Lưu | Không lưu ảnh, nhật ký chỉ ghi lúc bật và tắt | Lưu ảnh và giao dịch, admin xem được |

Màu khung: **xanh lá = chai**, **xanh dương = lon**, **đỏ = vật khác**.

### 7.2 Quy tắc tính tiền

- Một lần chụp chỉ được cộng tiền **một lần**, bấm nhiều lần cũng không cộng thêm.
- Có vật khác: báo "Lấy vật khoanh đỏ ra rồi chụp lại", chưa tính tiền. Giống nghiệp vụ của ATM.
- Sau khi cộng tiền, phải **lấy hết vật ra** thì nút Chụp mới mở lại. Máy tự kiểm tra bằng model.
- Tiền do server tính từ ảnh, không tin số lượng do trình duyệt gửi lên.
- Có thể **tải ảnh lên** để thử nhận diện, nhưng không được cộng tiền.

Giới hạn: người dùng vẫn có thể lấy chai ra rồi đưa lại chính chai đó. Ở ATM thật không xảy ra vì chai đã rơi vào thùng. Bản demo camera không chặn được hoàn toàn, nhưng ảnh từng lần đều được lưu để admin kiểm tra.

### 7.3 Kỹ thuật

- Cắm điện thoại Android bằng USB, dùng chế độ webcam có sẵn (một số máy Android 14 trở lên) hoặc app DroidCam/Iriun.
- Trình duyệt gửi ảnh về server **trên cùng máy**, model chạy bằng GPU. Ảnh không gửi ra ngoài.
- Ngưỡng ban đầu: chai/lon 0,6, vật khác 0,3. Mỗi vật chỉ giữ một khung.
- Đường dẫn model để riêng trong `.env`. Train xong chỉ cần đổi một dòng.
- Phải mở bằng `http://localhost:5000` trên máy đang cắm điện thoại, vì trình duyệt chặn camera ở địa chỉ `http://192.168...`.
- Model hiện tại còn yếu. Trang làm trước được, độ chính xác sẽ tăng sau khi train lại.

## 8. Các trang đi kèm

| Trang | Việc |
|---|---|
| Màn hình ATM `/screen` | Thêm khách vãng lai, OTP, chọn số tiền in voucher, màn hình lỗ từ thiện, đếm ngược 30 giây, đồng bộ màu |
| Cửa hàng `/shop` | Thêm quét **thẻ voucher** và nhập số tiền hóa đơn, đồng bộ màu. Vào từ link trong admin |

Để điện thoại của cửa hàng quét được QR, server và điện thoại phải chung Wi-Fi, và `PUBLIC_BASE_URL` đặt theo địa chỉ IP của máy.

## 9. Thay đổi kỹ thuật

### 9.1 Cơ sở dữ liệu

| Bảng | Thay đổi |
|---|---|
| `users` | Thêm mật khẩu mã hóa, số dư thẻ voucher, lý do tạm ngưng |
| `balance_log` (mới) | Mọi lần số dư và thẻ voucher tăng/giảm: loại, số tiền, số dư sau đó, giao dịch liên quan |
| `otp_codes` (mới) | Mã, mục đích, hạn 5 phút, số lần nhập sai |
| `activity_logs` (mới) | Nhật ký mọi thao tác, gồm đăng nhập và thao tác của admin: thời gian, ai, SĐT, ở đâu, IP, thiết bị, thao tác, chi tiết, kết quả, mã phiên |
| `transactions` | Thêm nguồn `camera`, thêm cột **khách vãng lai**, SĐT và trạng thái xác minh. Nguồn `slot` (lỗ từ thiện) bắt đầu có số tiền |
| `payouts` | Cho phép thực hiện trên web, thêm loại nạp thẻ voucher, thêm cột **khách vãng lai**, SĐT, trạng thái xác minh, **tự động / tự chọn** và nguồn **khay / lỗ từ thiện** |

Cần cột đánh dấu riêng vì tài khoản bị xóa cũng để lại giao dịch không có tên. Không đánh dấu thì hai loại này lẫn vào nhau.

**Dữ liệu hiện có được giữ nguyên:** 10 người dùng, 36 giao dịch, 5 lượt nhận tiền, 4 voucher, 3 trạm.
**Sao lưu trước khi đổi** bằng `tools/backup_db.py`. Chạy thử trên bản sao trước rồi mới chạy trên `atm_db`.

### 9.2 Cấu trúc 3D

Đợt này **không tách lại cấu trúc 3D**, chỉ thêm trang chọn khu và chỉnh cảnh Mỹ Khê. Khi bạn ra lệnh làm khu thứ hai mới tách phần chung (trạm, nhân vật, vật lý, màn hình) khỏi phần riêng từng khu. Nhờ vậy đợt này nhẹ hơn và ít rủi ro làm hỏng bản 3D đang chạy.

### 9.3 An toàn

- Thao tác tiền chạy trong một giao dịch có khóa dòng, không thể bấm hai lần để rút hai lần.
- Người dùng chỉ xem được dữ liệu của mình.
- Đăng nhập người dùng, admin và cửa hàng tách riêng, mở cùng lúc được.
- Các đường dẫn thử nghiệm (`/api/dev/...`) đang gọi được không cần đăng nhập. Sẽ khóa khi không ở chế độ demo.

### 9.4 Kiểm tra

- Test cho đăng ký, OTP, rút tiền, thẻ voucher, khách vãng lai đủ 4 nút, lỗ từ thiện (cộng dồn, voucher, từ thiện, hết giờ, bỏ lúc người khác đang dùng), OTP sai/đúng, hết 30 giây, nhật ký ghi đủ từng thao tác, từ thiện, tạm ngưng, phân quyền, tính tiền từ ảnh. Chạy lại toàn bộ test cũ. Riêng các test đang quy định "lỗ từ thiện không có tiền" phải sửa theo quy tắc mới.
- Thử trên cơ sở dữ liệu tạm ở cổng 5001, **không thử trên `atm_db` thật**.
- Xem từng trang ở cỡ điện thoại và máy tính, đo FPS bản 3D.
- Camera điện thoại thật do bạn thử.

## 10. Các giai đoạn

Sau **mỗi giai đoạn** mình dừng lại cho bạn xem, đồng ý mới làm tiếp.

| Thứ tự | Giai đoạn | Kết quả bạn xem được | Ước tính |
|---|---|---|---|
| 1 | Giao diện chung + trang chủ | Trang chủ với 4 nút | 2–3 giờ |
| 2 | Cơ sở dữ liệu + người dùng + OTP + thẻ voucher + màn hình ATM + khách vãng lai + lỗ từ thiện + ghi nhật ký | Đăng ký, rút tiền, QR cộng dồn, dùng ATM kiểu vãng lai, lỗ từ thiện có tiền | 9–12 giờ |
| 3 | Admin | Bản đồ, hồ sơ, rút nạp, từ thiện, an ninh, nhật ký hoạt động | 6–9 giờ |
| 4 | Demo 3D: trang chọn khu, Mỹ Khê ít người xe, nút Xem tự động | Chọn Mỹ Khê rồi vào 3D | 3–5 giờ |
| 5 | Demo thực tế | Realtime và chụp tính tiền | 4–5 giờ |
| 6 | Rà soát toàn bộ, cập nhật README | Cả hệ thống cùng phong cách | 2–4 giờ |
| | **Tổng đợt này** | | **26–38 giờ** |
| Sau | Tách cấu trúc 3D, rồi Cầu Rồng, Linh Ứng, Ngũ Hành Sơn, Cầu Vàng | Làm khi bạn ra lệnh | tách 2–3 giờ, mỗi khu 5–8 giờ |

Số giờ là thời gian **mình viết code và kiểm tra**, không phải thời gian bạn phải ngồi làm. Đây là ước lượng thô, có thể nhanh hoặc chậm hơn nhiều.

### 10.1 Chỉnh sửa sau khi xem (14/12/2026)

| Yêu cầu | Đã làm |
|---|---|
| Quét xong hiện tiền ngay | Tiền hiện liền, camera đứng yên ở màn hình, góc dưới báo "Máy đang xử lý rác". Người sau nhập số trước, cửa tự mở khi máy xong |
| ATM cao hơn, lỗ từ thiện không vướng | Máy cao 2,7 m, lỗ từ thiện ở 1,65 m, bảng giá và logo dời theo |
| Nắp ngăn giữa khay và phễu | Nắp có bản lề, xy-lanh hạ thành máng trượt rồi kéo lên đóng kín, không biến mất nữa |
| Hệ thống gắp đồ sộ, máy móc hơn | Giàn trượt công nghiệp: dầm, ray, xích cáp, trục vít, đầu kẹp có cổ xoay |
| Đổi Việt / Anh | Nút VI, EN ở góc trên mọi trang, đổi cả cảnh 3D, màn hình ATM, chữ trên máy, phiếu in, file CSV |

### 10.2 Làm lại giao diện (14/12/2026)

Chỉ đổi phần hiển thị, không đổi Backend và trang Demo 3D. Bạn đã chọn:

- Màu: xanh lá và trắng là chính; thêm xanh biển (chai, voucher, bản đồ), vàng (tiền), cam san hô (từ thiện).
- Trang chủ: ảnh cảnh 3D tràn viền, 4 ô lớn có hình riêng.
- Người dùng, Admin: menu xanh đậm bên trái, nội dung rộng hết màn hình.
- Làm thêm: đăng nhập, chọn khu vực, Demo thực tế, trang cửa hàng, màn hình trên máy ATM (giữ nguyên các bước).

Trạng thái: **đã làm, chờ bạn xem**.

## 11. Không làm trong đợt này

- 4 khu 3D: Cầu Rồng, Linh Ứng, Ngũ Hành Sơn, Cầu Vàng (chờ bạn ra lệnh).
- Chuyển tiền thật, gửi SMS thật.
- Ứng dụng điện thoại riêng, đưa web lên Internet.
- Số liệu "giảm bao nhiêu CO₂", vì chưa có nguồn đáng tin để tính.

## 12. Rà soát lần cuối

Các yêu cầu của bạn và chỗ tương ứng trong plan:

| Yêu cầu | Ở mục |
|---|---|
| Web xanh lá và trắng, trang chủ 4 nút | 2, 3 |
| Đăng ký tên, SĐT, mật khẩu 2 lần, OTP `123456` | 4.1 |
| Lịch sử quy đổi, biến động, rút về STK có OTP | 4.2, 4.3 |
| Voucher in phiếu và thẻ cộng dồn có QR, chỉ để mua hàng | 4.4 |
| ATM: SĐT có tài khoản thì vào luôn, chưa có thì đăng ký hoặc vãng lai | 4.5 |
| Vãng lai: STK và voucher phải có OTP, cộng tài khoản phải đăng ký | 4.5 |
| Treo 30 giây: vãng lai về từ thiện, có tài khoản về tài khoản | 4.5 |
| Lỗ từ thiện: tự hiện 2 nút, cộng dồn, 30 giây về từ thiện hết | 4.6 |
| Admin `admin123`, quản lý người dùng, IP, tạm ngưng, xóa | 5, 5.3 |
| Admin: tổng từ thiện và danh sách góp có giờ | 5.1 |
| Admin: ATM trên bản đồ, đầy hay chưa | 5.2 |
| Admin: ảnh nghi phá hoại | 5.4 |
| Admin: lưu mọi thao tác | 5.5 |
| Demo 3D: không dùng model, ít người và xe, chọn khu, 3 trạm, giữ Mỹ Khê | 6 |
| Demo thực tế: đăng nhập trước, Realtime và Thực tế, chụp rồi tính tiền | 7 |
| Không dùng dữ liệu mẫu | 0, 5.2 |
