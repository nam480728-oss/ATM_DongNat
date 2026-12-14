"""Trạng thái của trạm (phía người dùng), dùng chung cho controller và cashier."""

IDLE = "IDLE"
READY = "READY"                 # có người dùng (tài khoản hoặc vãng lai), cửa mở khóa
SETTLE = "PROCESSING_SETTLE"    # rung khay cho rác tản ra
SCAN = "PROCESSING_SCAN"        # camera khay quét
ALARM = "ALARM"                 # có rác lạ: cửa bung hé, chờ người dùng lấy ra rồi đóng cửa
RESULT = "RESULT"               # vừa nhận mẻ hợp lệ: chọn cách nhận tiền
SLOT = "SLOT"                   # có người bỏ vào lỗ từ thiện lúc trạm rảnh: lấy voucher hay góp từ thiện

PROCESSING_STATES = {SETTLE, SCAN}
SESSION_STATES = {READY, RESULT, ALARM}   # có người dùng, khay rảnh


def count_text(bottles: int, cans: int) -> str:
    """"2 chai, 1 lon" – bỏ phần bằng 0."""
    return ", ".join(f"{n} {name}" for n, name in ((bottles, "chai"), (cans, "lon")) if n) or "0 món"
