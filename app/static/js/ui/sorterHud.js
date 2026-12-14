// Bảng "Khu phân loại" góc dưới phải (thay popup ảnh quét giữa màn hình):
//   ảnh quét tính tiền (khung nhận diện + kết luận), trạng thái máy, ảnh camera khay + thứ tự lùa vào phễu,
//   ảnh camera băng chuyền + phép tính hẹn giờ thanh gạt (thời gian = quãng đường / tốc độ băng).
import { D } from '../station/dims.js';
import { COLORS, drawBoxes, esc } from './scanPopup.js';
import { icon } from './icons.js';
const KIND = { bottle: 'thùng CHAI (thanh gạt 1)', can: 'thùng LON (thanh gạt 2)', other: 'thùng KHÁC (tấm gạt cuối băng)' };
const BY = { belt: 'camera băng chuyền', sorter: 'theo camera khay', none: 'không nhận ra' };

function stateText(s) {
  const so = s.sorter || {}, fu = s.funnel || {};
  if (fu.jam) return 'Phễu bị kẹt, đã báo nhân viên. Bấm Gỡ kẹt để mô phỏng nhân viên gỡ';
  if (fu.open > 0) return `Camera băng chuyền chưa thấy vật rơi xuống, đang mở dần phễu ${Math.round(fu.open * 100)}%`;
  if (so.belt_busy && !so.running) return 'Vật từ lỗ từ thiện đang qua băng chuyền';
  switch (so.state) {
    case 'start': return 'Bắt đầu phân loại trên khay';
    case 'scan': return `Camera khay quét (vòng ${so.round || 1})`;
    case 'vibrate': return 'Vật chồng nhau, đang rung khay cho tản ra';
    case 'pick': return `Tay gắp thả vật ${so.current || ''}/${so.total || ''} lên máng trượt`;
    case 'sweep': return 'Gắp nốt vật còn sót trên khay';
    case 'error': return `Lỗi: ${so.error || ''}`;
    default: return so.total ? 'Đã phân loại xong' : 'Chưa có món nào để phân loại';
  }
}

export function mountSorterHud(ctx) {
  const bridge = ctx.bridge;
  const el = document.createElement('aside');
  el.className = 'sorter-hud';
  el.hidden = true;
  el.setAttribute('aria-label', 'Khu phân loại');
  el.innerHTML = `
    <header><b class="sh-title">Camera và khu phân loại</b><span class="sh-prog"></span><button type="button" class="sq sh-min" aria-label="Thu gọn hoặc mở bảng">${icon('minus')}</button></header>
    <section class="sh-scan" hidden>
      <div class="sh-scan-head"><b class="sh-scan-title"></b><small class="sh-scan-det"></small></div>
      <canvas class="sh-scan-img" aria-label="Ảnh camera khay với khung nhận diện"></canvas>
      <div class="sh-chips"></div>
      <p class="sh-scan-msg"></p>
    </section>
    <p class="sh-state"></p>
    <div class="sh-bar" hidden><i></i></div>
    <p class="sh-next" hidden>Người tiếp theo nhập số điện thoại trước được. Cửa tự mở khóa khi máy làm xong.</p>
    <button type="button" class="sh-inside mini line" hidden></button>
    <button type="button" class="sh-jam mini" hidden>Gỡ kẹt phễu</button>
    <div class="sh-cams">
      <figure><canvas class="sh-tray"></canvas><figcaption>Camera khay. Số là thứ tự đưa vào phễu</figcaption></figure>
      <figure><img class="sh-belt" alt="Ảnh camera băng chuyền"><figcaption class="sh-calc">Camera băng chuyền</figcaption></figure>
    </div>
    <ol class="sh-log"></ol>`;
  document.body.appendChild(el);
  el.querySelector('.sh-min').addEventListener('click', () => el.classList.toggle('min'));
  el.querySelector('.sh-jam').addEventListener('click', () => ctx.trash?.clearJam());
  el.querySelector('.sh-inside').addEventListener('click', () => {
    const on = !ctx.processView.inside;
    ctx.processView.setInside(on);
    el.classList.toggle('min', !on);             // vào xem bên trong thì mở luôn ảnh 2 camera
    showInside();
  });
  const showInside = () => { el.querySelector('.sh-inside').textContent = ctx.processView.inside ? 'Về màn hình ATM' : 'Xem bên trong máy'; };
  const log = [];
  let hideTimer = null;
  let holdUntil = 0;                 // giữ bảng hiện ít nhất tới lúc này (vừa có ảnh quét mới)

  // ---- Ảnh quét tính tiền (trước đây là popup giữa màn hình)
  const scan = el.querySelector('.sh-scan');
  bridge.socket.on('scan:result', (d) => {
    const tone = d.decision === 'accept' ? 'ok' : d.decision === 'empty' ? 'info' : 'bad';
    scan.className = `sh-scan ${tone}`;
    scan.querySelector('.sh-scan-title').textContent = d.decision === 'accept' ? `Quét khay: hợp lệ, +${d.amount_text}`
      : d.decision === 'empty' ? 'Quét khay: khay trống'
        : d.scan_failed ? 'Quét khay: rác chồng nhau' : 'Quét khay: có vật không phải chai, lon';
    scan.querySelector('.sh-scan-det').textContent = 'nhận diện giả lập';
    scan.querySelector('.sh-chips').innerHTML = [['bottle', d.bottles], ['can', d.cans], ['other', d.others], ['unknown', d.unknown]]
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `<span class="sh-chip" style="--c:${COLORS[k].stroke}">${COLORS[k].name}: <b>${n}</b></span>`).join('');
    scan.querySelector('.sh-scan-msg').textContent = d.message || '';
    const img = new Image();
    img.onload = () => drawBoxes(scan.querySelector('canvas'), d, img);
    img.src = d.image;
    scan.hidden = false;
    // hợp lệ: thu gọn để không che số tiền trên màn hình ATM; có vật lạ thì mở ảnh cho người dùng xem
    el.classList.toggle('min', d.decision === 'accept' && !document.body.classList.contains('touring'));
    clearTimeout(hideTimer); hideTimer = null;
    holdUntil = Date.now() + 8000;
    el.hidden = false;
    ctx.onScanResult?.(d);
  });

  bridge.socket.on('sorter:scan', (d) => {
    const img = new Image();
    img.onload = () => drawBoxes(el.querySelector('.sh-tray'), d, img, { order: true });
    img.src = d.image;
  });
  bridge.socket.on('belt:frame', (d) => {
    const belt = el.querySelector('.sh-belt');
    belt.src = d.image;
    const target = D.BELT.pushers[d.kind] ?? D.BELT.endX;
    const dist = (target - D.BELT.camX).toFixed(2);
    const conf = d.confidence != null ? ` ${Math.round(d.confidence * 100)}%` : '';
    el.querySelector('.sh-calc').innerHTML = `<b>${esc(d.label_vi)}${conf}</b> (${BY[d.by]}) vào ${KIND[d.kind]}<br>
      hẹn giờ: ${dist} m ÷ ${D.BELT.speed} m/s = <b>${d.delay.toFixed(2)} s</b>`;
    log.unshift(`${d.source === 'slot' ? 'Lỗ từ thiện: ' : ''}${esc(d.label_vi)} vào thùng ${d.kind === 'bottle' ? 'chai' : d.kind === 'can' ? 'lon' : 'khác'} sau ${d.delay.toFixed(2)} s`);
    log.length = Math.min(log.length, 5);
    el.querySelector('.sh-log').innerHTML = log.map((x) => `<li>${x}</li>`).join('');
  });

  bridge.onState((s) => {
    const so = s.sorter || {};
    const active = so.running || so.belt_busy;
    el.querySelector('.sh-state').textContent = stateText(s);
    el.querySelector('.sh-state').classList.toggle('err', so.state === 'error' || !!s.funnel?.jam);
    el.querySelector('.sh-jam').hidden = !s.funnel?.jam;
    el.querySelector('.sh-title').textContent = so.running ? 'Máy đang xử lý rác' : 'Camera và khu phân loại';
    const bar = el.querySelector('.sh-bar');
    bar.hidden = !so.running;
    bar.firstElementChild.style.width = `${so.total ? Math.round((so.done / so.total) * 100) : 4}%`;
    el.querySelector('.sh-next').hidden = !so.running;
    el.querySelector('.sh-inside').hidden = !so.running && !ctx.processView.inside;
    showInside();
    el.querySelector('.sh-prog').textContent = so.running && so.total ? `${so.done}/${so.total} vật` : '';
    if (active || so.state === 'error' || s.funnel?.jam || s.state === 'ALARM' || Date.now() < holdUntil) {
      clearTimeout(hideTimer); hideTimer = null;
      el.hidden = false;
    } else if (!el.hidden && !hideTimer) {
      hideTimer = setTimeout(() => { el.hidden = true; hideTimer = null; }, 7000);
    }
  });
}
