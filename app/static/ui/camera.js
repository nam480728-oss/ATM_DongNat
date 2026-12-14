// Demo thực tế: Realtime (nhận diện liên tục, chỉ xem) và Thực tế (chụp 1 ảnh, tính tiền, cộng vào tài khoản).
// Trình duyệt chỉ gửi ảnh; số lượng và tiền do server tính.
import { $, $$, esc, pic, vnd } from './lib.js';

const root = $('.cam'), video = $('#video'), photo = $('#photo'), boxes = $('#boxes'), panel = $('#panel');
const banner = $('#banner'), btnShoot = $('#shoot'), cams = $('#cams');
const PRICE = { bottle: Number(root.dataset.priceBottle), can: Number(root.dataset.priceCan) };
const COLOR = { bottle: '#0b7ea4', can: '#16a34a', other: '#dc2626' }, NAME = { bottle: 'Chai', can: 'Lon', other: 'Vật khác' };
const PHONE_CAM = /droidcam|iriun|android|usb|phone|galaxy|pixel|camo|epoccam/i;

let mode = 'live';            // live | real
let step = 'aim';             // Thực tế: aim | busy | result | clear.   file = đang xem ảnh tải lên
let stream = null, ready = false, mustClear = false, shot = null, logged = false, turn = 0, slow = '';

// ---------------------------------------------------------------- gọi server
async function send(path, body, json) {
  let r;
  try {
    r = await fetch(`/api/camera/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': json ? 'application/json' : 'image/jpeg' }, body: json ? JSON.stringify(body) : body });
  } catch { throw new Error('Không kết nối được máy chủ'); }
  const d = await r.json().catch(() => ({}));
  if (d.login) { stopStream(); location.href = '/dang-nhap?next=demo-thuc-te'; }
  if (!r.ok) throw new Error(d.error || 'Có lỗi xảy ra, vui lòng thử lại');
  return d;
}

// ---------------------------------------------------------------- vẽ khung
function draw(d) {
  const w = boxes.clientWidth, h = boxes.clientHeight, dpr = devicePixelRatio || 1, g = boxes.getContext('2d');
  boxes.width = w * dpr; boxes.height = h * dpr;
  if (!d?.boxes?.length) return;
  g.scale(dpr, dpr);
  const k = Math.min(w / d.width, h / d.height), x0 = (w - d.width * k) / 2, y0 = (h - d.height * k) / 2;      // ảnh nằm giữa khung hình
  g.font = `700 15px "Be Vietnam Pro", sans-serif`; g.textBaseline = 'middle'; g.lineWidth = 3;
  for (const b of d.boxes) {
    const [x1, y1, x2, y2] = b.box, x = x0 + x1 * k, y = y0 + y1 * k, bw = (x2 - x1) * k, bh = (y2 - y1) * k;
    let text = `${NAME[b.group]} ${Math.round(b.conf * 100)}%`;
    if (g.measureText(text).width + 14 > bw + 12) text = NAME[b.group];          // khung hẹp: chỉ ghi tên cho khỏi đè nhau
    const tw = g.measureText(text).width + 14;
    g.strokeStyle = g.fillStyle = COLOR[b.group];
    g.strokeRect(x, y, bw, bh);
    const ty = Math.max(0, y - 24), tx = Math.min(x - 1.5, w - tw);
    g.fillRect(tx, ty, tw, 24);
    g.fillStyle = '#fff'; g.fillText(text, tx + 7, ty + 13);
  }
}
let lastSeen = null;
const show = (d) => { lastSeen = d; draw(d); };
new ResizeObserver(() => draw(lastSeen)).observe(boxes);

function say(text, warn = false) { banner.hidden = !text; banner.textContent = text || ''; banner.classList.toggle('warn', warn); }

// ---------------------------------------------------------------- lấy ảnh từ camera
const work = document.createElement('canvas');
function grab(src, max, quality) {
  const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height, k = Math.min(1, max / Math.max(w, h));
  work.width = Math.round(w * k); work.height = Math.round(h * k);
  work.getContext('2d').drawImage(src, 0, 0, work.width, work.height);
  return new Promise((ok, no) => work.toBlob((b) => (b ? ok(b) : no(new Error('Không lấy được hình từ camera'))), 'image/jpeg', quality));
}
function freeze(src) {
  photo.width = src.videoWidth || src.width; photo.height = src.videoHeight || src.height;
  photo.getContext('2d').drawImage(src, 0, 0);
  photo.hidden = false;
}
const unfreeze = () => { photo.hidden = true; show(null); };

// ---------------------------------------------------------------- bảng kết quả
const seen = (d) => `<dl class="seen"><div class="t-sea">${pic('bottle')}<dt>Chai nhựa</dt><dd>${d.bottles}</dd></div><div class="t-green">${pic('can')}<dt>Lon</dt><dd>${d.cans}</dd></div><div class="t-red ${d.others ? 'on' : ''}"><dt>Vật khác</dt><dd>${d.others}</dd></div></dl>`;
const bill = (d) => `<dl class="bill">
  <div><dt>${pic('bottle')}Chai nhựa</dt><dd><small>${d.bottles} × ${vnd(d.price_bottle)}</small>${vnd(d.bottles * d.price_bottle)}</dd></div>
  <div><dt>${pic('can')}Lon</dt><dd><small>${d.cans} × ${vnd(d.price_can)}</small>${vnd(d.cans * d.price_can)}</dd></div>
  <div class="total"><dt>Tổng</dt><dd>${vnd(d.amount)}</dd></div></dl>`;
const ZERO = { bottles: 0, cans: 0, others: 0 };
let shown = '';
function put(html) { if (html !== shown) panel.innerHTML = shown = html; }

function idlePanel() {
  if (mode === 'live') {
    put(`${seen(ZERO)}<p class="muted">Chế độ này chỉ để xem máy nhận diện, không tính tiền và không lưu ảnh. Muốn đổi lấy tiền, chọn Thực tế.</p>`);
  } else {
    put(`<h2>Chụp để tính tiền</h2><p>Đặt hết chai, lon vào khung hình, không chồng lên nhau, rồi bấm <b>Chụp</b>.</p>
      <dl class="bill"><div><dt>${pic('bottle')}Chai nhựa</dt><dd>${vnd(PRICE.bottle)}</dd></div><div><dt>${pic('can')}Lon</dt><dd>${vnd(PRICE.can)}</dd></div></dl>
      <p class="muted">Ảnh của lần được cộng tiền hoặc bị trả lại được lưu cho quản trị viên kiểm tra.</p>`);
  }
}

// ---------------------------------------------------------------- vòng lặp Realtime + chờ lấy vật ra
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function loop() {
  const mine = ++turn;
  const live = () => mine === turn && stream && ((mode === 'live' && step !== 'file') || step === 'clear');
  let t = performance.now(), n = 0, fps = 0, bad = 0;
  if (mode === 'live') log(true);
  while (live()) {
    if (document.hidden || !video.videoWidth) { await pause(200); t = performance.now(); n = 0; continue; }
    try {
      const d = await send(step === 'clear' ? 'clear' : 'detect', await grab(video, 800, .8));
      if (!live()) return;
      if (bad) { bad = 0; say(''); }
      if (step === 'clear') {
        if (d.clear) { mustClear = false; setStep('aim'); say('Khung hình đã trống, bạn chụp tiếp được rồi'); setTimeout(() => step === 'aim' && say(''), 3500); return; }
        show(d);
        say(d.dark ? 'Không nhìn thấy gì, đừng che camera' : d.boxes.length ? `Còn thấy ${d.boxes.length} vật, hãy lấy hết ra` : 'Đang kiểm tra khung hình…');
        await pause(350);
      } else {
        const now = performance.now();
        if (++n && now - t >= 1000) { fps = n * 1000 / (now - t); t = now; n = 0; }
        show(d);
        put(`${seen(d)}<p class="muted num">${fps ? `Khoảng ${Math.round(fps) || 1} hình mỗi giây. ` : ''}Chế độ này chỉ để xem, không tính tiền và không lưu ảnh.${slow}</p>`);
        await new Promise(requestAnimationFrame);
      }
    } catch (e) {
      if (!live()) return;
      bad++; say(e.message, true); await pause(Math.min(5000, 800 * bad));
    }
  }
}
function log(on) {
  if (on === logged) return;
  logged = on;
  const body = JSON.stringify({ on });
  if (on) send('live', { on }, true).catch(() => {});
  else navigator.sendBeacon('/api/camera/live', body);
}

// ---------------------------------------------------------------- chế độ + bước
function setStep(s) {
  step = root.dataset.step = s; turn++; say('');
  btnShoot.hidden = mode !== 'real' || !stream || s !== 'aim';
  if (s !== 'result' && s !== 'busy' && s !== 'file') unfreeze();
  if (s === 'aim') { shot = null; idlePanel(); if (mode === 'live' && stream) loop(); }
  if (s === 'clear' && stream) loop();
}
function setMode(m) {
  if (m === mode && step !== 'file') return;
  mode = m;
  $$('[data-mode]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === m)));
  if (m !== 'live') log(false);
  enter();
}
/** Vào đầu chế độ đang chọn */
function enter() {
  $('#idle').hidden = !!stream;
  if (mode === 'real' && mustClear) { clearPanel(); setStep('clear'); } else setStep('aim');
}

async function shoot() {
  if (step !== 'aim' || !stream || mode !== 'real') return;
  setStep('busy');
  freeze(video);
  put('<h2>Đang nhận diện</h2><p>Chờ một chút.</p>');
  try {
    const d = await send('shoot', await grab(photo, 1920, .92));
    if (step !== 'busy') return;
    step = root.dataset.step = 'result';
    show(d);
    if (d.result === 'ok') {
      shot = d.shot;
      put(`<h2>Kết quả</h2>${bill(d)}<div class="btn-row"><button class="btn btn-main" data-claim>Cộng vào tài khoản</button><button class="btn btn-line" data-again>Chụp lại</button></div><p class="err" hidden></p>`);
      $('[data-claim]', panel).focus();
    } else if (d.result === 'rejected') {
      say('Lấy vật khoanh đỏ ra rồi chụp lại', true);
      put(`<h2>Chưa tính tiền được</h2>${seen(d)}<p>Có ${d.others} vật không phải chai nhựa hay lon. Lấy vật khoanh đỏ ra rồi chụp lại.</p><div class="btn-row"><button class="btn btn-main" data-again>Chụp lại</button></div>`);
    } else {
      put('<h2>Chưa thấy chai, lon nào</h2><p>Đưa vật vào giữa khung hình, đủ sáng, rồi chụp lại.</p><div class="btn-row"><button class="btn btn-main" data-again>Chụp lại</button></div>');
    }
    $('[data-again]:only-child', panel)?.focus();
  } catch (e) {
    if (step !== 'busy') return;
    setStep('aim'); say(e.message, true);
  }
}

function clearPanel(amount) {
  put(`${amount != null ? `<h2>Đã cộng vào tài khoản</h2><p class="big">+${vnd(amount)}</p>` : '<h2>Lấy vật lần trước ra</h2>'}
    <p>Lấy hết chai, lon ra khỏi khung hình. Khi khung hình trống, nút Chụp sẽ tự mở lại.</p>
    <p><a href="/nguoi-dung/quy-doi">Xem lịch sử quy đổi</a></p>`);
}
async function claim(btn) {
  const err = $('.err', panel);
  btn.disabled = true; err.hidden = true;
  try {
    const d = await send('claim', { shot }, true);
    $('#balance').textContent = vnd(d.balance);
    mustClear = true;
    clearPanel(d.amount); setStep('clear');
    if (!stream) say('Bật camera để máy kiểm tra khung hình đã trống');
  } catch (e) { err.textContent = e.message; err.hidden = false; btn.disabled = false; }
}

// ---------------------------------------------------------------- thử bằng ảnh có sẵn (không cộng tiền)
async function tryFile(file) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try { await img.decode(); } catch { say('Không đọc được ảnh này. Dùng ảnh JPG, PNG hoặc WebP', true); return; } finally { setTimeout(() => URL.revokeObjectURL(img.src), 5000); }
  setStep('file'); $('#idle').hidden = true;
  const cv = document.createElement('canvas'), k = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight));
  cv.width = img.naturalWidth * k; cv.height = img.naturalHeight * k;
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  freeze(cv); show(null);
  put('<h2>Đang nhận diện</h2><p>Chờ một chút.</p>');
  try {
    const d = await send('detect', await grab(cv, 1920, .92));
    if (step !== 'file') return;
    show(d);
    put(`<h2>Ảnh tải lên</h2>${seen(d)}<p class="muted">Ảnh tải lên chỉ để thử nhận diện, không được cộng tiền và không lưu lại.</p><div class="btn-row"><button class="btn btn-line" data-back>Quay lại camera</button></div>`);
  } catch (e) { if (step === 'file') { enter(); say(e.message, true); } }
}

// ---------------------------------------------------------------- bật / tắt camera
const WHY = {
  NotAllowedError: 'Trình duyệt chưa được phép dùng camera. Bấm biểu tượng camera hoặc ổ khóa trên thanh địa chỉ, chọn Cho phép, rồi bấm Bật camera.',
  NotFoundError: 'Không tìm thấy camera nào. Cắm điện thoại hoặc webcam rồi thử lại.',
  NotReadableError: 'Camera đang bị ứng dụng khác dùng (Zoom, Teams, cửa sổ khác). Tắt ứng dụng đó rồi thử lại.',
};
function off(text) {
  $('#idle').hidden = false; $('#idle-text').textContent = text;
  $('#start').disabled = false; $('#start').textContent = 'Bật camera';
}
function stopStream() {
  log(false);
  stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
  stream = null; video.srcObject = null; video.classList.remove('on');
  $('#stop').hidden = true; turn++;
}
async function open(id) {
  if (!navigator.mediaDevices?.getUserMedia) {
    off(`Trình duyệt chỉ cho dùng camera khi mở trang ngay trên máy đang cắm camera.\nMở địa chỉ http://localhost${root.dataset.port ? ':' + root.dataset.port : ''}/demo-thuc-te`);
    return;
  }
  const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
  stopStream();
  $('#start').disabled = true; $('#start').textContent = 'Đang bật…';
  try {
    let s;
    try { s = await navigator.mediaDevices.getUserMedia({ video: { ...size, ...(id ? { deviceId: { exact: id } } : {}) } }); } catch (e) {
      if (!id || e.name !== 'OverconstrainedError') throw e;                  // camera đã nhớ nay không còn cắm
      s = await navigator.mediaDevices.getUserMedia({ video: size });
    }
    stream = s;
    const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    const now = s.getVideoTracks()[0].getSettings().deviceId;
    const phone = !id && list.find((d) => PHONE_CAM.test(d.label));
    if (phone && phone.deviceId !== now) return open(phone.deviceId);         // lần đầu: ưu tiên điện thoại
    cams.disabled = false;
    cams.innerHTML = list.map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === now ? 'selected' : ''}>${esc(d.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '') || `Camera ${i + 1}`)}</option>`).join('');
    if (id) localStorage.cam = now;
    s.getVideoTracks()[0].onended = () => { stopStream(); setStep('aim'); off('Camera đã bị ngắt. Kiểm tra dây cắm rồi bật lại.'); };
    video.srcObject = s;
    await video.play();
    video.classList.add('on');
    $('#stop').hidden = false;
    if (!ready) {                                                              // lần đầu: chờ nạp model
      put('<h2>Đang nạp bộ nhận diện</h2><p>Lần đầu mất vài giây.</p>'); $('#idle').hidden = true;
      const st = await send('status');
      ready = true; mustClear = st.must_clear;
      if (!st.gpu) slow = ' Máy này không có card đồ họa phù hợp nên chạy chậm hơn.';
    }
    if (stream === s) enter();
  } catch (e) {
    stopStream(); setStep('aim');
    off(WHY[e.name] || e.message || 'Không bật được camera');
  }
}

$('#start').addEventListener('click', () => open(localStorage.cam));
$('#stop').addEventListener('click', () => { stopStream(); setStep('aim'); off('Camera đang tắt'); });
cams.addEventListener('change', () => open(cams.value));
navigator.mediaDevices?.addEventListener?.('devicechange', async () => {
  if (!stream) return;
  const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'), now = cams.value;
  cams.innerHTML = list.map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === now ? 'selected' : ''}>${esc(d.label || `Camera ${i + 1}`)}</option>`).join('');
});
$$('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
$('.modes').addEventListener('keydown', (e) => {
  if (!/^Arrow(Left|Right)$/.test(e.key)) return;
  const b = $('[aria-selected=false]', e.currentTarget); b.click(); b.focus();
});
btnShoot.addEventListener('click', shoot);
$('#file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) tryFile(f); });
panel.addEventListener('click', (e) => {
  const c = e.target.closest('[data-claim]');
  if (c) claim(c);
  else if (e.target.closest('[data-again]')) setStep('aim');
  else if (e.target.closest('[data-back]')) enter();
});
window.addEventListener('keydown', (e) => {                  // phím cách = Chụp
  if (e.code === 'Space' && !e.target.closest('button, input, select, a, summary') && !btnShoot.hidden) { e.preventDefault(); shoot(); }
});
window.addEventListener('pagehide', stopStream);
idlePanel();
