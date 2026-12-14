// Giao diện màn hình cảm ứng của trạm (1280×800).
// Dùng chung cho bản mô phỏng (nhúng vào scene 3D) và máy thật (chạy fullscreen).
//
// Vào máy: nhập SĐT -> có tài khoản thì vào luôn, chưa có thì Tạo tài khoản (tên + OTP) hoặc Dùng vãng lai.
// Nhận tiền: Cộng vào tài khoản | In voucher | Chuyển vào STK (vãng lai) | Từ thiện.
// Lỗ từ thiện (state SLOT): Lấy voucher (SĐT + OTP) | Từ thiện.
// Server quyết định mọi thứ về tiền, OTP và đồng hồ treo máy; trang này chỉ hiển thị và gửi thao tác.
import { telex } from './telex.js';

const $ = (s, el = document) => el.querySelector(s);
const view = $('#view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const STATION = new URLSearchParams(location.search).get('station') || '1';
const DEMO_OTP = $('#app').dataset.demo;

const ICONS = {
  heart: '<path d="M12 20s-7.500-4.600-7.500-10A4.200 4.200 0 0 1 12 7.500 4.200 4.200 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10Z"/>',
  check: '<path d="m4 12.500 5.200 5L20 7"/>',
  warn: '<path d="M12 4 2.500 20h19L12 4ZM12 10v4.500M12 17.500h.01"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
};
const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

const pic = (n) => `<svg class="pic" aria-hidden="true"><use href="/static/ui/img/pics.svg#${n}"/></svg>`;      // hình màu dùng chung với trang web

const socket = window.io({ transports: ['websocket', 'polling'], query: { station: STATION } });
let S = null;                    // trạng thái server
let page = 'idle';               // trang lúc trạm rảnh: idle | phone | new | name | otp
let flow = null;                 // đang làm dở cách nhận tiền: { then, step: phone|otp|name|bank|review|amount }
let form = blank();              // dữ liệu đang gõ (mất khi đổi người, không gửi đi đâu ngoài lệnh tương ứng)
let busy = false;                // đang chờ server trả lời
let lastFrame = null;            // ảnh camera quét gần nhất (kèm khung nhận diện)
let lastScan = null;             // ảnh nhận diện mẻ gần nhất – dùng cho màn cảnh báo
let deadline = null, total = 30; // hết giờ chọn (ms) và tổng số giây
let logoutIn = null;             // sắp tự đăng xuất (phiên không có tiền)
let doorOpened = false, painted = '';

function blank() { return { phone: '', sentTo: '', name: '', code: '', bank: '', account: '', amount: '', error: '' }; }
const paint = (html) => { if (html !== painted) { painted = html; view.innerHTML = html; } };   // không vẽ lại khi không đổi: khỏi mất cú chạm
const who = (s) => (s?.user ? s.user.id ?? `g${s.user.phone}` : null);

// ------------------------------------------------------------------ socket
socket.on('connect', () => socket.emit('join', { role: 'screen' }, (r) => r?.state && setState(r.state)));
socket.on('state', setState);
socket.on('station:missing', () => paint(`<div class="center muted">Không có trạm số ${esc(STATION)}</div>`));
// lỗ từ thiện / in phiếu / nhận tiền xong đã có thẻ, màn hình riêng -> không báo thêm
socket.on('screen:message', (m) => { if (!['slot', 'print', 'welcome'].includes(m.code) && !(m.level === 'success' && m.code !== 'jam')) notice(m.text, m.level, m.code); });
socket.on('scan:frame', (f) => { lastFrame = f; if (S?.processing) render(); });
socket.on('slot:result', showSlotCard);
socket.on('scan:result', (d) => { lastScan = d; if (S?.state === 'ALARM') render(); });
socket.on('session:countdown', ({ seconds }) => { logoutIn = seconds; showCountdown(); });
const ui = (action, extra = {}) => new Promise((res) => socket.emit('ui', { action, ...extra }, res));

function setState(s) {
  const prev = S;
  S = s;
  if (s.state === 'IDLE' && prev && prev.state !== 'IDLE') { page = 'idle'; form = blank(); flow = null; }
  if (s.state !== 'IDLE' && prev?.state === 'IDLE') { form = blank(); flow = null; doorOpened = false; page = 'idle'; }
  // hết tiền chờ / máy đang quét -> bỏ bước đang làm dở (trừ lúc in voucher từ số dư, không cần tiền mẻ mới)
  if (flow && (s.processing || s.state === 'ALARM' || (!s.pending?.amount && !flow.fromBalance))) flow = null;
  if (flow?.step === 'otp' && s.otp.locked) flow = null;
  if (s.sensors && !s.sensors.door_closed) doorOpened = true;
  if (s.processing && !prev?.processing) lastFrame = null;
  if (s.payout_in != null) {
    if (deadline == null || s.payout_in > (deadline - Date.now()) / 1000 + 1) total = s.payout_in;
    deadline = Date.now() + s.payout_in * 1000;
  } else deadline = null;
  logoutIn = s.countdown;
  showCountdown();
  render();
}

// Mọi chạm = có thao tác. Gửi sau khi đã nhả tay (click) để màn hình không vẽ lại giữa lúc đang chạm.
let lastAct = 0;
function alive() {
  const now = Date.now(), urgent = deadline != null || logoutIn != null;
  if (S && S.state !== 'IDLE' && !S.processing && now - lastAct > (urgent ? 700 : 3000)) { lastAct = now; ui('activity'); }
}
document.addEventListener('click', alive);

// ------------------------------------------------------------------ thông báo, đếm ngược, đồng hồ
let noticeTimer;
function notice(text, level = 'info', code = '') {
  const el = $('#notice'), sec = code === 'security';            // cảnh báo camera giám sát: nổi bật + lâu hơn
  el.className = `notice show ${level}${sec ? ' security' : ''}`;
  el.textContent = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { el.className = 'notice'; }, sec ? 9000 : 4500);
}
const left = () => (deadline == null ? null : Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
const toAccount = () => S?.user && !S.user.guest && S.state !== 'SLOT';
function showCountdown() {
  const n = left(), el = $('#countdown');
  const money = n != null && n <= Math.min(15, Math.floor(total / 2));
  const show = money || (logoutIn != null && n == null);
  el.classList.toggle('hidden', !show);
  if (!show) return;
  $('#countdown-num').textContent = money ? n : logoutIn;
  $('#countdown-text').innerHTML = !money ? 'giây nữa máy tự đăng xuất vì không có thao tác'
    : `giây nữa <b>${vnd(S.pending?.amount)}</b> sẽ được ${toAccount() ? 'cộng vào tài khoản của bạn' : 'chuyển vào quỹ từ thiện'}`;
}
setInterval(() => {
  $('#clock').textContent = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  const n = left();
  if (n != null) { showCountdown(); const el = $('#left'); if (el) el.textContent = n; }
}, 250);

// ------------------------------------------------------------------ hiển thị
function render() {
  if (!S) return paint('<div class="center muted">Đang kết nối…</div>');
  $('#bar-station').textContent = `${S.station.code ? S.station.code + ' · ' : ''}${S.station.name}`;
  const rec = $('#bar-rec');
  rec.classList.toggle('blocked', !!S.camera_blocked);
  rec.textContent = S.camera_blocked ? 'Camera đang bị che' : 'Camera giám sát';
  $('#bar-user').innerHTML = S.user ? `<b>${esc(S.user.display_name)}</b> ${esc(S.user.phone)}` : '';
  const work = $('#bar-work');                     // góc màn hình: máy còn xử lý rác của lượt trước
  work.hidden = !S.intake_busy;
  if (S.intake_busy) work.textContent = `Máy đang xử lý rác${progress()}`;
  if (S.processing) return renderProcessing();
  if (S.state === 'IDLE') return ({ phone: renderPhone, new: renderNew, name: renderName, otp: renderOtp }[page] || renderIdle)();
  if (S.state === 'ALARM') return renderAlarm();
  if (flow) return ({ phone: renderPhone, otp: renderOtp, name: renderName, bank: renderBank, review: renderReview, amount: renderAmount }[flow.step])();
  if (S.state === 'SLOT') return renderSlot();
  if (S.last_payout && !S.pending?.amount) return renderDone();
  if (S.state === 'RESULT') return renderResult();
  return renderSession();
}

const progress = () => (S.sorter?.total ? ` ${S.sorter.done}/${S.sorter.total}` : '');

function renderIdle() {
  const st = S.station, off = st.is_full || S.maintenance;
  paint(`
    <section class="idle">
      <div>
        <h1>Đổi chai nhựa, lon nhôm lấy tiền</h1>
        <div class="prices">
          <div class="p-sea">${pic('bottle')}<small>Chai nhựa</small><b>${vnd(S.prices.bottle)}</b></div>
          <div class="p-green">${pic('can')}<small>Lon nhôm</small><b>${vnd(S.prices.can)}</b></div>
        </div>
        <p class="eco">Bạn cần số điện thoại để bắt đầu. Một số điện thoại dùng được ở mọi trạm PEACE.</p>
      </div>
      <div class="idle-side">
        ${st.is_full ? '<div class="banner error"><b>Trạm đã đầy.</b> Vui lòng quay lại sau.</div>' : ''}
        ${S.maintenance ? '<div class="banner warning"><b>Đang thu gom hoặc bảo trì.</b> Trạm tạm ngưng nhận trong ít phút.</div>' : ''}
        ${S.sensors.door_closed ? '' : '<div class="banner warning">Vui lòng đóng cửa khoang nạp</div>'}
        ${S.intake_busy && !off ? '<div class="banner warning"><b>Máy đang xử lý rác của lượt trước.</b> Bạn nhập số điện thoại trước được, cửa tự mở khóa khi máy làm xong.</div>' : ''}
        <button class="btn btn-primary btn-xl" data-act="start" ${off ? 'disabled' : ''}>Bắt đầu</button>
        <div class="slot-hint ${S.slot_open ? '' : 'off'}">${pic('heart')}<span><b>Lỗ từ thiện</b> bên trái cửa: bỏ nhanh từng món, không cần nhập số điện thoại trước. Sau đó chọn lấy voucher hoặc góp từ thiện.</span></div>
        <div class="storage">Kho chứa ${st.storage_count}/${st.storage_capacity}<div class="meter"><i style="width:${Math.min(100, (st.storage_count / st.storage_capacity) * 100)}%"></i></div></div>
      </div>
    </section>`);
}

// ---- nhập liệu
const phoneText = (p) => p.replace(/^(\d{4})(\d{0,3})(\d{0,3})$/, (_, a, b, c) => [a, b, c].filter(Boolean).join(' '));
const pad = () => `<div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button class="key" data-key="${n}">${n}</button>`).join('')}
  <button class="key" data-key="clear">Xóa</button><button class="key" data-key="0">0</button><button class="key" data-key="back" aria-label="Xóa 1 số">${icon('back')}</button></div>`;
const head = (title, back = 'back', right = '') => `<div class="row-head"><button class="btn btn-ghost" data-act="${back}">${icon('back')}Quay lại</button><h2>${title}</h2>${right || '<span></span>'}</div>`;
const note = (text) => `<p class="entry-note">${form.error ? `<span class="err-text">${esc(form.error)}</span>` : text}</p>`;
const okBtn = (act, text, ok) => `<button class="btn btn-primary btn-lg pad-ok" data-act="${act}" ${ok && !busy ? '' : 'disabled'}>${busy ? 'Vui lòng chờ…' : text}</button>`;

function renderPhone() {
  const text = !flow ? 'Có tài khoản thì vào luôn. Số mới thì tạo tài khoản hoặc dùng kiểu vãng lai.'
    : flow.edit ? 'Nhập lại đúng số của bạn, mã OTP sẽ gửi về số này.' : 'Mã OTP sẽ gửi về số này để lấy voucher.';
  paint(`<section>${head(flow?.edit ? 'Sửa số điện thoại' : 'Nhập số điện thoại của bạn')}
    <div class="entry"><div class="box ${form.error ? 'err' : ''}"><span>${esc(phoneText(form.phone)) || '<i>09__ ___ ___</i>'}</span></div>${note(text)}${pad()}
    ${okBtn('phone_ok', 'Tiếp tục', /^0\d{9}$/.test(form.phone))}</div></section>`);
}

function renderNew() {
  paint(`<section class="pick">${head('Số này chưa có tài khoản')}
    <p class="entry-note">${esc(phoneText(form.phone))}</p>
    <div class="pick-two">
      <button class="opt main" data-act="new_account">${pic('wallet')}<b>Tạo tài khoản</b><small>Nhập tên và mã OTP. Tiền được cộng dồn, rút về ngân hàng hoặc dùng thẻ voucher trên web.</small></button>
      <button class="opt o-voucher" data-act="guest" ${busy ? 'disabled' : ''}>${pic('guest')}<b>Dùng vãng lai</b><small>Bỏ chai, lon ngay. Chỉ nhận tiền cho lần này, máy không giữ số dư.</small></button>
    </div></section>`);
}

const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const fullName = () => telex(form.name).replace(/(^|\s)(\S)/g, (_, a, b) => a + b.toUpperCase());
function renderName() {
  const name = fullName();
  paint(`<section>${head('Tên của bạn', 'back', `<button class="btn btn-primary" data-act="name_ok" ${name.trim() && !busy ? '' : 'disabled'}>${flow ? 'Tạo tài khoản' : 'Tiếp tục'}</button>`)}
    <div class="fields"><div class="field"><small>Họ và tên</small><span>${esc(name) || '<i>Gõ họ tên</i>'}</span></div>
      <div class="field"><small>Số điện thoại</small><span>${esc(phoneText(form.sentTo || form.phone))}</span></div></div>
    ${form.error ? `<div class="banner error" style="margin-bottom:14px">${esc(form.error)}</div>` : ''}
    ${KEYS.map((row, i) => `<div class="kb-row">${[...row].map((k) => `<button class="key" data-key="${k}">${k}</button>`).join('')}${i === 2 ? `<button class="key wide" data-key="back" aria-label="Xóa 1 chữ">${icon('back')}</button>` : ''}</div>`).join('')}
    <div class="kb-row"><button class="key wide" data-key="clear">Xóa hết</button><button class="key space" data-key=" ">Dấu cách</button></div>
    <p class="kb-hint">Gõ kiểu Telex: aa = â, aw = ă, ee = ê, oo = ô, ow = ơ, uw = ư, dd = đ. Dấu: s sắc, f huyền, r hỏi, x ngã, j nặng</p></section>`);
}

function renderOtp() {
  const canEdit = flow && (S.state === 'SLOT' || S.user?.guest);
  paint(`<section>${head('Nhập mã OTP')}
    <div class="entry"><div class="box otp ${form.error ? 'err' : ''}"><span>${esc(form.code) || '<i>______</i>'}</span></div>
    ${note(`Mã 6 số đã gửi về <b>${esc(phoneText(form.sentTo))}</b>`)}
    ${DEMO_OTP ? `<p class="demo-hint">Bản demo không gửi tin nhắn, mã luôn là ${esc(DEMO_OTP)}</p>` : ''}${pad()}
    ${okBtn('otp_ok', 'Xác nhận', form.code.length === 6)}
    <div class="side-acts"><button class="btn btn-text" data-act="otp_again">Gửi lại mã</button>${canEdit ? '<button class="btn btn-text" data-act="edit_phone">Sửa số điện thoại</button>' : ''}</div></div></section>`);
}

function renderBank() {
  paint(`<section>${head(`Chuyển ${vnd(S.pending.amount)} vào tài khoản ngân hàng`)}
    <div class="tf-grid"><div><span class="lbl">Ngân hàng hoặc ví</span>
      <div class="banks">${S.banks.map((b) => `<button class="bank ${form.bank === b ? 'on' : ''}" data-bank="${esc(b)}">${esc(b)}</button>`).join('')}</div></div>
      <div><span class="lbl">Số tài khoản</span><div class="box small ${form.error ? 'err' : ''}"><span>${esc(form.account) || '<i>6 đến 19 chữ số</i>'}</span></div>
      ${note('Chỉ dùng cho lần này, máy không lưu số tài khoản đầy đủ.')}${pad()}
      ${okBtn('bank_ok', 'Kiểm tra lại', form.bank && form.account.length >= 6)}</div></div></section>`);
}

function renderReview() {
  paint(`<section>${head('Kiểm tra lại thông tin')}
    <dl class="review"><dt>Số tiền</dt><dd class="big">${vnd(S.pending.amount)}</dd><dt>Ngân hàng</dt><dd>${esc(form.bank)}</dd><dt>Số tài khoản</dt><dd>${esc(form.account)}</dd></dl>
    <div class="entry">${form.error ? note('') : ''}${okBtn('review_ok', 'Đúng rồi, nhận mã OTP', true)}</div></section>`);
}

function renderAmount() {
  const batch = S.pending?.amount || 0, max = batch + (S.user?.balance || 0), n = Number(form.amount || 0);
  paint(`<section>${head('In voucher bao nhiêu?')}
    <div class="entry"><div class="box ${form.error ? 'err' : ''}"><span>${n ? vnd(n) : '<i>0đ</i>'}</span></div>
    ${note(`${batch ? `Mẻ này ${vnd(batch)}, số dư ${vnd(S.user?.balance)}. ` : ''}In được tối đa <b>${vnd(max)}</b>`)}
    <div class="side-acts">${batch && max > batch ? `<button class="btn btn-ghost" data-n="${batch}">Mẻ này ${vnd(batch)}</button>` : ''}<button class="btn btn-ghost" data-n="${max}">Tất cả ${vnd(max)}</button></div>${pad()}
    ${okBtn('amount_ok', 'In voucher', n > 0 && n <= max)}</div></section>`);
}

function typeKey(k) {
  const step = S?.state === 'IDLE' ? page : flow?.step;
  const f = { phone: ['phone', 10], otp: ['code', 6], bank: ['account', 19], amount: ['amount', 9], name: ['name', 120] }[step];
  if (!f || busy) return;
  const [key, max] = f;
  form.error = '';
  if (k === 'back') form[key] = form[key].slice(0, -1);
  else if (k === 'clear') form[key] = '';
  else if (step === 'name') {
    if (k === ' ' ? form.name && !form.name.endsWith(' ') : /^[a-z]$/i.test(k) && form.name.length < max) form.name += k.toLowerCase();
  } else if (/^\d$/.test(k) && form[key].length < max) form[key] = (form[key] + k).replace(step === 'amount' ? /^0+/ : /^$/, '');
  render();
}

// Bàn phím thật (bản mô phỏng / máy có bàn phím)
document.addEventListener('keydown', (e) => {
  if (!S || e.ctrlKey || e.metaKey || e.altKey) return;
  const step = S.state === 'IDLE' ? page : flow?.step;
  if (e.key === 'Enter') {
    const act = { phone: 'phone_ok', name: 'name_ok', otp: 'otp_ok', bank: 'bank_ok', amount: 'amount_ok' }[step];
    if (act) { e.preventDefault(); ACTS[act](); alive(); }
    return;
  }
  const k = e.key === 'Backspace' ? 'back' : e.key.length === 1 ? e.key : null;
  if (k && step && step !== 'idle') { e.preventDefault(); typeKey(k); alive(); }
});

// ---- phiên làm việc
const tick = (ok, n, text) => `<li class="${ok ? 'ok' : ''}"><span class="tick">${ok ? icon('check') : n}</span><span>${text}</span></li>`;
function renderSession() {
  const acc = toAccount();
  paint(`
    <section class="session">
      <h2>Xin chào, ${acc ? esc(S.user.display_name) : 'bạn'}</h2>
      <p class="sub">${acc ? 'Số dư chỉ hiện sau khi bạn nhập mã OTP.' : `Bạn đang dùng kiểu vãng lai bằng số ${esc(S.user.phone)}.`}</p>
      ${S.intake_busy ? `<div class="wait-door"><div class="spinner"></div><b>Vui lòng chờ, máy đang xử lý rác${progress()}</b><span>Cửa tự mở khóa khi khay trống. Bạn không cần làm gì thêm.</span></div>` : ''}
      <ol class="checklist">
        ${tick(doorOpened, 1, 'Mở cửa, rút khay ra')}
        ${tick(false, 2, 'Bỏ <b>chai nhựa, lon</b> lên khay. Rác khác bỏ vào thùng mini hai bên trạm')}
        ${tick(false, 3, 'Đẩy khay vào, đóng cửa. Máy tự đếm và tính tiền')}
      </ol>
      ${S.station.is_full ? '<div class="banner error">Trạm đã đầy, không nhận thêm được.</div>' : ''}
      ${S.maintenance ? '<div class="banner warning">Trạm đang thu gom hoặc bảo trì, tạm ngưng nhận.</div>' : ''}
      <div class="foot">
        <span class="pill ${S.door_locked ? '' : 'ok'}">${S.door_locked ? 'Cửa đang khóa' : 'Cửa đã mở khóa, mời bỏ chai, lon'}</span>
        <div class="acts">${acc ? `<button class="btn btn-ghost btn-lg" data-act="from_balance" ${S.otp.locked ? 'disabled' : ''}>In voucher từ số dư</button>` : ''}<button class="btn btn-ghost btn-lg" data-act="logout">Kết thúc</button></div>
      </div>
    </section>`);
}

/** Có rác không phải chai / lon: cửa đã bung hé, chờ người dùng lấy ra rồi đóng cửa */
function renderAlarm() {
  const r = S.last_result || {}, failed = r.status === 'scan_failed';
  paint(`
    <section class="alarm">
      <div class="alarm-head">${icon('warn')}<div><h2>${failed ? 'Rác chồng lên nhau' : 'Có vật không phải chai, lon'}</h2>
        <p>${failed ? 'Camera không nhìn rõ. Rút khay, dàn rác ra rồi đẩy khay vào, đóng cửa.' : 'Rút khay, lấy <b>vật khoanh đỏ</b> ra và bỏ vào thùng mini hai bên trạm. Sau đó đẩy khay vào, <b>đóng cửa</b> để quét lại.'}</p></div></div>
      <div class="alarm-body">${lastScan ? figure(lastScan, true) : ''}
        ${r.rejected?.length ? `<div class="crops">${r.rejected.slice(0, 2).map((x) => `<figure><img src="${esc(x.crop_url)}" alt="${esc(x.label_vi)}"><figcaption>${esc(x.label_vi)}</figcaption></figure>`).join('')}</div>` : ''}</div>
      <div class="foot">${S.pending?.amount ? `<span class="pill ok">Đã nhận ${vnd(S.pending.amount)} từ mẻ trước</span>` : ''}<div class="acts">${S.pending?.amount ? '' : '<button class="btn btn-ghost btn-lg" data-act="logout">Kết thúc</button>'}</div></div>
    </section>`);
}

/** Ảnh camera khay + khung nhận diện (xanh = hợp lệ, đỏ = không hợp lệ, vàng = đè nhau) */
function figure(d, big = false) {
  const boxes = d.boxes.map((b) => {
    const [x1, y1, x2, y2] = b.bbox, cls = b.overlapped && !big ? 'warn' : b.valid ? 'ok' : 'bad';
    return `<g class="bx ${cls}"><rect x="${x1}" y="${y1}" width="${x2 - x1}" height="${y2 - y1}" rx="5"/><text x="${x1 + 6}" y="${Math.max(big ? 30 : 18, y1 - 8)}">${esc(b.label_vi)}${cls === 'warn' ? ', đè nhau' : ''}</text></g>`;
  }).join('');
  return `<figure class="scanview ${big ? 'big' : ''}"><div class="scan-img"><img src="${d.image}" alt="Ảnh camera khay"><svg viewBox="0 0 ${d.width} ${d.height}" preserveAspectRatio="none">${boxes}</svg></div>
    ${big ? '' : `<figcaption>${d.boxes.length ? `Camera thấy ${d.boxes.length} vật` : 'Camera không thấy vật nào'}</figcaption>`}</figure>`;
}

function renderProcessing() {
  paint(`<section class="processing ${lastFrame ? 'with-frame' : ''}"><div><div class="spinner"></div>
      <h2>${S.state === 'PROCESSING_SETTLE' ? 'Đang rung khay cho tản ra' : 'Đang quét'}</h2><p class="muted">Cửa khóa trong lúc máy quét, vui lòng chờ chút</p></div>
      ${lastFrame ? figure(lastFrame) : ''}</section>`);
}

// ---- nhận tiền
const countText = (p) => [p.bottles ? `${p.bottles} chai` : '', p.cans ? `${p.cans} lon` : ''].filter(Boolean).join(', ');
const opt = (act, ic, title, text, main, off) => `<button class="opt o-${act} ${main ? 'main' : ''}" data-act="${act}" ${off || busy ? 'disabled' : ''}>${pic(ic)}<b>${title}</b><small>${text}</small></button>`;
const rule = (text) => `<p class="rule">${deadline != null ? `Còn <b id="left">${left()}</b> giây. ` : ''}${text}</p>`;

function renderResult() {
  const r = S.last_result || {}, p = S.pending;
  if (!p?.amount) {
    return paint(`<section class="done ${r.status === 'error' ? 'bad' : ''}"><div class="mark">${icon(r.status === 'error' ? 'warn' : 'check')}</div><h2>${esc(r.message || 'Đã xong')}</h2>
      <div class="result-actions"><button class="btn btn-primary btn-lg" data-act="continue">Bỏ tiếp</button><button class="btn btn-ghost btn-lg" data-act="logout">Kết thúc</button></div></section>`);
  }
  const acc = toAccount(), no = S.otp.locked;
  const opts = acc ? [
    opt('save', 'wallet', 'Cộng vào tài khoản', 'Cộng ngay, rút về ngân hàng trên trang web', true),
    opt('voucher', 'ticket', 'In voucher', 'Cần mã OTP. Có thể in thêm từ số dư', false, no),
    opt('charity', 'heart', 'Từ thiện', 'Góp tiền mẻ này vào quỹ'),
  ] : [
    opt('save', 'wallet', 'Cộng vào tài khoản', 'Đăng ký bằng tên và mã OTP', true, no),
    opt('voucher', 'ticket', 'In voucher', 'Cần mã OTP. Dùng mua hàng, vé xe', false, no),
    opt('transfer', 'bank', 'Chuyển vào STK', 'Nhập số tài khoản và mã OTP', false, no),
    opt('charity', 'heart', 'Từ thiện', 'Góp ngay, không cần mã'),
  ];
  paint(`<section class="money"><div class="got">${pic('coin')}<div><p class="label">${countText(p)}</p><div class="amount">${vnd(p.amount)}</div></div></div>
    <div class="opts n${opts.length}">${opts.join('')}</div>
    ${no ? `<p class="entry-note"><span class="err-text">Đã nhập sai mã OTP 5 lần. ${acc ? 'Mẻ này vẫn cộng vào tài khoản hoặc góp từ thiện được.' : 'Mẻ này chỉ còn chọn Từ thiện.'}</span></p>` : ''}
    ${rule(acc ? 'Không chọn thì tiền tự cộng vào tài khoản của bạn.' : 'Không chọn thì tiền tự chuyển vào quỹ từ thiện.')}</section>`);
}

/** Lỗ từ thiện: tiền cộng dồn theo từng món, chọn voucher hoặc từ thiện */
function renderSlot() {
  const p = S.pending, run = S.sorter?.belt_busy;
  if (S.last_payout && !p?.amount && !run) return renderDone();
  if (!p?.amount) return paint('<section class="processing"><div class="spinner"></div><h2>Đang nhận diện món bạn vừa bỏ</h2><p class="muted">Lỗ từ thiện nhận từng món một</p></section>');
  paint(`<section class="money"><div class="got">${pic('coin')}<div><p class="label">Lỗ từ thiện: ${countText(p)}</p><div class="amount">${vnd(p.amount)}</div></div></div>
    <p class="label">${run ? 'Máy đang đưa món vừa bỏ vào thùng, chờ chút…' : 'Bỏ thêm chai, lon để cộng dồn'}</p>
    <div class="opts n2">${opt('voucher', 'ticket', 'Lấy voucher', 'Nhập số điện thoại và mã OTP, máy in phiếu ngay', true, run || S.otp.locked)}${opt('charity', 'heart', 'Từ thiện', 'Góp hết vào quỹ, không cần số điện thoại', false, run)}</div>
    ${S.otp.locked ? '<p class="entry-note"><span class="err-text">Đã nhập sai mã OTP 5 lần. Chỉ còn chọn Từ thiện.</span></p>' : ''}
    ${rule('Không chọn thì góp hết vào quỹ từ thiện.')}</section>`);
}

function renderDone() {
  const lp = S.last_payout, slot = S.state === 'SLOT';
  const acts = slot ? '<button class="btn btn-ghost btn-lg" data-act="logout">Xong</button>'
    : '<button class="btn btn-primary btn-lg" data-act="continue">Bỏ tiếp</button><button class="btn btn-ghost btn-lg" data-act="logout">Kết thúc</button>';
  const v = lp.voucher;
  if (v) {
    return paint(`<section class="voucher"><div class="qr">${v.qr_svg}</div><div><h2>Voucher của bạn</h2><div class="amount">${vnd(v.amount)}</div><div class="v-code">${esc(v.code)}</div>
      <p>Mời lấy phiếu ở <b>khe in dưới màn hình</b>. Dùng một lần ở cửa hàng liên kết, phần dư không được hoàn. Hạn tới <b>${esc(new Date(v.expires_at.replace(' ', 'T')).toLocaleDateString('vi-VN'))}</b>.</p>
      ${lp.rest ? `<p>Còn <b>${vnd(lp.rest)}</b> đã cộng vào tài khoản của bạn.</p>` : ''}
      <div class="result-actions">${acts}<button class="btn btn-text" data-act="reprint" ${(lp.printed || 0) >= 3 ? 'disabled' : ''}>In lại phiếu</button></div></div></section>`);
  }
  const t = {
    save: ['wallet', 'Đã cộng vào tài khoản', `Vào trang web PEACE bằng số ${esc(S.user?.phone || '')} để rút tiền hoặc nạp thẻ voucher. Chưa có mật khẩu thì bấm Đăng ký bằng đúng số này.`],
    transfer: ['bank', 'Chuyển khoản thành công', `Đã chuyển vào <b>${esc(lp.bank)} ${esc(lp.account)}</b>. Đây là bản mô phỏng, không có tiền thật được chuyển.`],
    charity: ['heart', 'Cảm ơn bạn', 'Số tiền này đã được góp vào quỹ từ thiện.'],
  }[lp.method];
  paint(`<section class="done d-${lp.method}"><div class="mark">${pic(t[0])}</div><h2>${t[1]}</h2><div class="amount">${vnd(lp.amount)}</div><p>${t[2]}</p><div class="result-actions">${acts}</div></section>`);
}

// ------------------------------------------------------------------ thẻ nhỏ của lỗ từ thiện
let slotTimer;
function showSlotCard(r) {
  if (r.status === 'accepted' && !r.direct) return;        // đã có màn hình lỗ từ thiện
  const el = $('#slotcard'), ok = r.status === 'accepted', crop = r.rejected?.[0];
  el.className = `slotcard show ${ok ? '' : 'bad'}`;
  el.innerHTML = `${crop ? `<img src="${esc(crop.crop_url)}" alt="${esc(crop.label_vi)}">` : icon(ok ? 'heart' : 'warn')}
    <div><b>${ok ? 'Lỗ từ thiện: cảm ơn bạn' : 'Không phải chai, lon'}</b><small>${esc(r.message)}</small></div>`;
  clearTimeout(slotTimer);
  slotTimer = setTimeout(() => { el.className = 'slotcard'; }, ok ? 3500 : 7000);
}

// ------------------------------------------------------------------ thao tác
/** Gọi server; lỗi thì hiện ngay dưới ô nhập */
async function call(action, extra) {
  if (busy) return null;
  busy = true; form.error = ''; render();
  const r = await ui(action, extra);
  busy = false;
  if (r?.ok) return r;
  if (r?.locked && flow) { flow = null; notice(r.error, 'error'); } else form.error = r?.error || 'Máy chưa trả lời, vui lòng thử lại';
  render();
  return null;
}
async function sendOtp(phone) {
  const r = await call('otp_send', phone ? { phone } : {});
  if (!r) return false;
  form.sentTo = r.phone; form.code = '';
  if (flow) flow.step = 'otp'; else page = 'otp';
  render();
  return true;
}
async function pay(method, extra = {}) {
  const r = await call('payout', { method, ...extra });
  if (r) flow = null; else if (!flow && form.error) notice(form.error, 'error');
  render();
}
/** Bắt đầu 1 cách nhận tiền cần OTP */
async function begin(then, step) {
  form = blank(); flow = { then, step };
  if (step === 'otp') { flow = null; const ok = await startOtp(then); if (!ok && form.error) notice(form.error, 'error'); }
  render();
}
async function startOtp(then, more = {}) {
  const r = await call('otp_send');
  if (!r) return false;
  flow = { then, step: 'otp', ...more };
  form.sentTo = r.phone; form.code = '';
  render();
  return true;
}

const ACTS = {
  start() { form = blank(); page = 'phone'; },
  back() {
    form.error = '';
    if (S.state === 'IDLE') { page = { phone: 'idle', new: 'phone', name: 'new', otp: 'name' }[page]; return; }
    if (flow.step === 'otp') ui('otp_close');
    if (flow.step === 'phone' && flow.edit) { flow.step = 'otp'; flow.edit = false; } else if (flow.step === 'review') flow.step = 'bank';
    else if (flow.step === 'otp' && flow.then === 'transfer') flow.step = 'review';
    else if (flow.step === 'otp' && S.state === 'SLOT') flow.step = 'phone';
    else flow = null;
  },
  async phone_ok() {
    if (!/^0\d{9}$/.test(form.phone)) return;
    if (flow) { if (await sendOtp(form.phone)) flow.edit = false; return; }
    const r = await call('phone_lookup', { phone: form.phone });
    if (!r) return;
    if (r.found) { if (!await call('phone_login', { phone: form.phone })) form.error = ''; } else page = 'new';
  },
  new_account() { form.name = ''; page = 'name'; },
  async guest() { if (!await call('guest', { phone: form.phone })) { if (form.error) notice(form.error, 'error'); form.error = ''; } },
  async name_ok() {
    const name = fullName().trim();
    if (!name) return;
    if (!flow) { await sendOtp(form.phone); return; }
    if (await call('register', { name })) await pay('save');
  },
  async otp_ok() {
    if (form.code.length !== 6) return;
    const code = form.code;
    if (!flow) {
      if (!await call('register', { phone: form.phone, name: fullName().trim(), code })) form.code = '';
      return;
    }
    const r = await call('otp_verify', { code });
    if (!r) { form.code = ''; return; }
    form.code = '';
    if (!flow) return;
    if (flow.then === 'save') { if (r.account) await pay('save'); else { form.name = ''; flow.step = 'name'; } } else if (flow.then === 'transfer') {
      if (r.account) { flow = null; notice('Số này đã có tài khoản. Bạn cộng tiền vào tài khoản rồi rút về ngân hàng trên web', 'info'); } else await pay('transfer', { bank: form.bank, account: form.account });
    } else if (S.state === 'SLOT' || !r.account) await pay('voucher');
    else { form.amount = String(S.pending?.amount || ''); flow.step = 'amount'; }
  },
  otp_again() { return sendOtp(S.state === 'SLOT' || S.user?.guest ? form.sentTo : S.state === 'IDLE' ? form.phone : undefined).then((ok) => ok && notice('Đã gửi lại mã OTP')); },
  edit_phone() { form.phone = ''; form.error = ''; flow.step = 'phone'; flow.edit = true; },
  bank_ok() { if (form.bank && form.account.length >= 6) flow.step = 'review'; },
  async review_ok() { const keep = { bank: form.bank, account: form.account }; if (await sendOtp()) Object.assign(form, keep); },
  amount_ok() { const n = Number(form.amount); return n > 0 ? pay('voucher', { amount: n }) : null; },
  save() { return toAccount() ? pay('save') : begin('save', 'otp'); },
  voucher() { return S.state === 'SLOT' ? begin('voucher', 'phone') : begin('voucher', 'otp'); },
  transfer() { return begin('transfer', 'bank'); },
  charity() { return pay('charity'); },
  async from_balance() { form = blank(); if (!await startOtp('voucher', { fromBalance: true }) && form.error) notice(form.error, 'error'); },
  async reprint() { const r = await ui('print_voucher'); if (!r?.ok && r?.error) notice(r.error, 'error'); },
  continue() { return ui('continue'); },
  logout() { return ui('logout'); },
};
view.addEventListener('click', async (e) => {
  const key = e.target.closest('[data-key]');
  if (key) { typeKey(key.dataset.key); return; }
  const bank = e.target.closest('[data-bank]'), amt = e.target.closest('[data-n]');
  if (bank) { form.bank = bank.dataset.bank; form.error = ''; return render(); }
  if (amt) { form.amount = amt.dataset.n; form.error = ''; return render(); }
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled || busy) return;
  await ACTS[el.dataset.act]?.();
  render();
});
$('#countdown').addEventListener('click', () => { logoutIn = null; lastAct = 0; alive(); });

render();
