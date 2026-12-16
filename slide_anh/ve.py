"""Vẽ lại biểu đồ cho slide.md từ kết quả train thật, và tính lời lãi cho slide 11.  Chạy: python slide_anh/ve.py"""
import csv
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap

sys.stdout.reconfigure(encoding="utf-8")
O = Path(__file__).resolve().parent
RUN = O.parent / "models/model/y11s_1214_01"
XANH, CAM, MUC, PHU, LUOI = "#257de0", "#f47230", "#191919", "#666666", "#e7e7e7"
plt.rcParams.update({"font.family": "Segoe UI", "font.size": 15, "text.color": MUC, "axes.labelcolor": PHU, "xtick.color": PHU,
                     "ytick.color": PHU, "axes.edgecolor": "#c2c2c2", "axes.spines.top": False, "axes.spines.right": False})
R = [{k.strip(): float(v) for k, v in r.items()} for r in csv.DictReader(open(RUN / "results.csv"))]
E = [r["epoch"] for r in R]; cot = lambda k: [r[k] for r in R]
TOT = 62


def nen(ax, ten, y):
    ax.set_title(ten, loc="left", fontsize=18, fontweight="bold", color=MUC, pad=14); ax.set_xlabel("Vòng train (epoch)")
    ax.set_ylabel(y); ax.grid(axis="y", color=LUOI, lw=1); ax.set_axisbelow(True); ax.set_xlim(0, 81)


# 1. loss
f, A = plt.subplots(1, 2, figsize=(16, 6.4))
for ax, k, ten in ((A[0], "box_loss", "Sai số vị trí khung (box loss)"), (A[1], "cls_loss", "Sai số gọi tên (cls loss)")):
    nen(ax, ten, "Loss, càng thấp càng tốt")
    ax.plot(E, cot("train/" + k), color=XANH, lw=2.4, label="Train"); ax.plot(E, cot("val/" + k), color=CAM, lw=2.4, label="Val")
    ax.set_ylim(0, 1); ax.axvline(TOT, color=PHU, lw=1.2, ls=(0, (4, 3)))
    ax.text(TOT - 1, .95, f"Chọn epoch {TOT}", ha="right", color=PHU, fontsize=13); ax.legend(frameon=False, loc="lower left", ncol=2)
f.text(.01, .01, "Train tụt ở epoch 71 vì 10 vòng cuối tắt ghép ảnh (mosaic), model học ảnh nguyên.", color=PHU, fontsize=13)
f.tight_layout(rect=(0, .05, 1, 1)); f.savefig(O / "1_loss.png", dpi=150); plt.close(f)

# 2. mAP
f, ax = plt.subplots(figsize=(11, 6.4)); nen(ax, "Điểm trên 1.551 ảnh val tăng rồi ổn định", "Điểm, càng cao càng tốt")
for k, c, t, dy in (("mAP50", XANH, "mAP50", .016), ("mAP50-95", CAM, "mAP50-95", -.028)):
    y = cot(f"metrics/{k}(B)"); ax.plot(E, y, color=c, lw=2.4, label=t); v = y[TOT - 1]
    ax.plot([TOT], [v], "o", ms=10, color=c, mec="white", mew=2); ax.text(TOT, v + dy, f"{v:.3f}".replace(".", ","), ha="center", fontweight="bold")
ax.set_ylim(.65, .95); ax.legend(frameon=False, loc="lower right"); f.text(.02, .01, f"Chấm tròn: epoch {TOT}, bản được chọn.", color=PHU, fontsize=13)
f.tight_layout(rect=(0, .04, 1, 1)); f.savefig(O / "2_diem_map.png", dpi=150); plt.close(f)

# 3. ma trận nhầm lẫn trên test, ngưỡng 0.5 (số đếm trong BAO_CAO_TRAIN.md mục 4)
M = [[461, 1, 16, 28], [1, 566, 6, 19], [12, 10, 364, 154]]; H = ["Chai", "Lon", "Vật khác"]; C = H + ["Bỏ sót"]
cm = LinearSegmentedColormap.from_list("x", ["#ffffff", "#cce3fd", "#6aabf1", "#257de0", "#0f4a96"])
f, ax = plt.subplots(figsize=(10.5, 6.6)); P = [[v / sum(r) for v in r] for r in M]; ax.imshow(P, cmap=cm, vmin=0, vmax=1, aspect="auto")
for i in range(3):
    for j in range(4):
        ax.text(j, i, f"{P[i][j] * 100:.0f}%\n({M[i][j]})", ha="center", va="center", fontsize=17, fontweight="bold" if i == j else "normal", color="white" if P[i][j] > .5 else MUC)
ax.set_xticks(range(4), [f"Máy nói: {c}" if c != "Bỏ sót" else "Bỏ sót" for c in C]); ax.set_yticks(range(3), [f"{h}\n({sum(M[i])})" for i, h in enumerate(H)])
ax.xaxis.tick_top(); ax.tick_params(length=0, labelcolor=MUC); ax.set_ylabel("Thật ra là")
for s in ax.spines.values(): s.set_visible(False)
ax.set_xticks([x - .5 for x in range(1, 4)], minor=True); ax.set_yticks([.5, 1.5], minor=True); ax.grid(which="minor", color="white", lw=3); ax.tick_params(which="minor", length=0)
f.suptitle("Máy nhầm lẫn ở đâu? (739 ảnh test, ngưỡng 0,5)", x=.02, ha="left", fontsize=18, fontweight="bold")
f.tight_layout(); f.savefig(O / "3_nham_lan.png", dpi=150); plt.close(f)
tim = sum(M[i][j] for i in range(3) for j in range(3)); dung = sum(M[i][i] for i in range(3)); tat = sum(map(sum, M))
print(f"Vật tìm thấy thì gọi đúng tên: {dung}/{tim} = {dung / tim:.1%} | đúng trên mọi vật (kể cả bỏ sót): {dung}/{tat} = {dung / tat:.1%}")

# 4. lời lãi một trạm (sửa số ở đây khi có báo giá thật; đơn vị: đồng)
LINH_KIEN = {"Máy tính nhỏ": 7.5e6, "Màn hình cảm ứng": 4e6, "3 camera": 3e6, "Vỏ tủ, khay, khóa cửa": 18e6, "Băng chuyền nhỏ": 8e6,
             "Thanh gạt, cảm biến, mạch điều khiển": 10e6, "Máy in phiếu, loa đèn, mạng": 4e6, "Thùng chứa, nguồn điện, an toàn điện": 5e6}
DU_PHONG = .20
THANG = {"Điện": 350e3, "Mạng": 150e3, "Đi gom 2 lần/tuần": 800e3, "Bảo trì": 500e3}
BAN = {"chai": 165, "lon": 785}; TRA = {"chai": 200, "lon": 300}; TI_LE = {"chai": .82, "lon": .18}
may = sum(LINH_KIEN.values()) * (1 + DU_PHONG); phi = sum(THANG.values()); lai_vo = sum(TI_LE[k] * (BAN[k] - TRA[k]) for k in BAN)
print(f"\nTiền làm máy: {sum(LINH_KIEN.values()) / 1e6:.1f} triệu + dự phòng = {may / 1e6:.1f} triệu | chi phí tháng {phi / 1e6:.2f} triệu | lãi mỗi vỏ {lai_vo:.1f}đ")
for ten, vo, dt in (("Thấp", 55, 0), ("Vừa", 150, 3e6), ("Tốt", 300, 6e6)):
    ve = vo * 30 * lai_vo; rong = ve + dt - phi
    print(f"{ten}: {vo} vỏ/ngày | bán vỏ +{ve / 1e6:.2f}tr | đối tác {dt / 1e6:.0f}tr | mỗi tháng {rong / 1e6:+.2f}tr | " + (f"hoàn vốn {may / rong:.0f} tháng" if rong > 0 else "không hoàn vốn"))
print(f"Không có đối tác thì cần {phi / 30 / lai_vo:.0f} vỏ/ngày mới đủ chi phí tháng")
