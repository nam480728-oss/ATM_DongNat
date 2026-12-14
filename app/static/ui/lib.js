// Hàm dùng chung cho các trang web người dùng.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const when = (s, time = true) => {
  if (!s) return '';
  const d = new Date(String(s).replace(' ', 'T'));
  return d.toLocaleDateString('vi-VN') + (time ? ' ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '');
};
/** Hình nhiều màu trong img/pics.svg */
export const pic = (name, cls = '') => `<svg class="pic ${cls}" aria-hidden="true"><use href="/static/ui/img/pics.svg#${name}"/></svg>`;
/** Tình trạng một trạm cho người dùng */
export const levelText = (s) => (s.maintenance ? 'Đang bảo trì' : s.level === 'full' ? 'Đã đầy' : `Đầy ${s.percent}%`);
/** Mã ngẫu nhiên cho mỗi lần bấm, để gửi trùng không trừ tiền 2 lần */
export const newRef = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function api(path, body, method) {
  let r;
  try {
    r = await fetch(path, body === undefined && !method ? {} : {
      method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
    });
  } catch { throw new Error('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại'); }
  const d = await r.json().catch(() => ({}));
  if (d.login) { location.href = '/dang-nhap' + (location.pathname === '/demo-thuc-te' ? '?next=demo-thuc-te' : ''); throw new Error(d.error); }
  if (!r.ok) throw Object.assign(new Error(d.error || 'Có lỗi xảy ra, vui lòng thử lại'), { locked: !!d.locked });
  return d;
}

/** Gắn submit cho form: khóa nút khi đang gửi, hiện lỗi ngay trong form */
export function onSubmit(form, fn) {
  const err = $('.err', form), btn = $('button:not([type=button])', form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    err.hidden = true; btn.disabled = true;
    try { await fn(Object.fromEntries(new FormData(form))); } catch (x) {
      err.textContent = x.message; err.hidden = false;
      err.scrollIntoView({ block: 'nearest' });
    }
    btn.disabled = false;
  });
}

/** Nạp thư viện bản đồ Leaflet (window.L). Mất mạng thì báo lỗi, trang gọi phải còn danh sách thay thế. */
export function leaflet() {
  return leaflet.p ||= new Promise((ok, no) => {
    document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">');
    const s = document.createElement('script');
    s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.onload = ok; s.onerror = () => { leaflet.p = null; no(new Error('Không tải được bản đồ')); };
    document.head.append(s);
  });
}
/** Nền bản đồ OpenStreetMap */
export const tiles = (map) => window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);

/** Màn hình nhập OTP. verify(code) và resend() trả về Promise; back() khi bấm quay lại. */
export function otpForm(el, { phone, demo, button = 'Xác nhận', verify, resend, back }) {
  el.innerHTML = `<p class="lead">Mã OTP đã gửi về số <b>${esc(phone)}</b></p>
    <form class="form" novalidate>
      <label>Mã gồm 6 chữ số<input class="otp-in" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required>
      ${demo ? `<small>Bản demo không gửi tin nhắn, mã luôn là ${esc(demo)}</small>` : ''}</label>
      <p class="err" role="alert" hidden></p>
      <button class="btn btn-main">${esc(button)}</button>
      <div class="switch" style="margin:0"><button type="button" class="link" data-back>Quay lại</button><button type="button" class="link" data-again>Gửi lại mã</button></div>
    </form>`;
  const form = $('form', el), input = $('input', form), again = $('[data-again]', el);
  input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, ''); });
  onSubmit(form, async () => {
    if (input.value.length !== 6) throw new Error('Vui lòng nhập đủ 6 chữ số');
    try { await verify(input.value); } catch (e) { input.value = ''; input.focus(); throw e; }
  });
  $('[data-back]', el).addEventListener('click', back);
  let timer;
  const cool = () => {
    let left = 30;
    const step = () => {
      if (!again.isConnected) return clearInterval(timer);
      again.disabled = left > 0;
      again.textContent = left > 0 ? `Gửi lại mã sau ${left} giây` : 'Gửi lại mã';
      if (left-- <= 0) clearInterval(timer);
    };
    step(); timer = setInterval(step, 1000);
  };
  again.addEventListener('click', async () => {
    const err = $('.err', form);
    try { await resend(); err.hidden = true; cool(); } catch (e) { err.textContent = e.message; err.hidden = false; }
  });
  cool();
  input.focus();
}

// ------------------------------------------------------------------ biểu đồ cột (1 dãy số) + chú thích khi rê chuột
const nice = (max) => { const p = 10 ** Math.floor(Math.log10(max)); return [1, 2, 5, 10].map((k) => k * p).find((v) => v >= max); };
const plain = (n) => Number(n || 0).toLocaleString('vi-VN');
const short = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('vi-VN')}tr` : n >= 1e4 ? `${(n / 1e3).toLocaleString('vi-VN')}k` : plain(n));
/** rows: [{label, name, value}]; fmt: cách viết số trong chú thích + bảng; color: màu cột */
export function bars(title, rows, fmt = plain, color = '') {
  const max = Math.max(...rows.map((r) => r.value));
  if (!(max > 0)) return `<figure class="chart"><figcaption>${title}</figcaption><p class="empty">Chưa có số liệu trong khoảng này</p></figure>`;
  const top = Math.max(nice(max), 2), step = Math.ceil(rows.length / 8), peak = rows.findIndex((r) => r.value === max);
  return `<figure class="chart" ${color ? `style="--bar:${color}"` : ''}><figcaption>${title}</figcaption>
    <div class="plot" role="img" aria-label="${title}. Cao nhất ${fmt(max)} (${rows[peak].name})">
      ${[1, .5, 0].map((k) => `<span class="grid" style="bottom:${k * 100}%"><i>${short(top * k)}</i></span>`).join('')}
      <div class="cols">${rows.map((r, i) => `<div class="col-b" data-tip="${esc(`${r.name}: ${fmt(r.value)}`)}">
        ${i === peak ? `<em style="bottom:${r.value / top * 100}%">${short(r.value)}</em>` : ''}<b style="height:${r.value / top * 100}%"></b>
        ${(rows.length - 1 - i) % step === 0 ? `<small class="${(rows.length - 1 - i) / step % 2 ? 'alt' : ''}">${r.label}</small>` : ''}</div>`).join('')}</div>
    </div>
    <details><summary>Xem bảng số liệu</summary><table class="mini">${rows.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${fmt(r.value)}</td></tr>`).join('')}</table></details></figure>`;
}
const tip = $('#tip');
if (tip) document.addEventListener('pointerover', (e) => {
  const c = e.target.closest?.('[data-tip]');
  tip.hidden = !c;
  if (!c) return;
  tip.textContent = c.dataset.tip;
  const b = c.getBoundingClientRect(), w = tip.offsetWidth;
  tip.style.left = `${Math.min(innerWidth - w - 8, Math.max(8, b.left + b.width / 2 - w / 2))}px`;
  tip.style.top = `${b.top - tip.offsetHeight - 6}px`;
});
