// Hàm dùng chung của trang Admin: gọi API, định dạng, thẻ người dùng / khách vãng lai, danh sách có lọc + chia trang,
// hộp thoại, dãy số. Biểu đồ cột nằm ở ui/lib.js.
import { $, $$, bars, esc, pic, vnd } from '../ui/lib.js';
export { $, $$, bars, esc, pic, vnd };

export const num = (n) => Number(n || 0).toLocaleString('vi-VN');
/** '2026-12-14 09:05:03' -> '14/12/2026 09:05:03' */
export const at = (s) => (s ? String(s).replace(/^(\d+)-(\d+)-(\d+)(.*)$/, '$3/$2/$1$4') : '');
export const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + vnd(Math.abs(n));
export const tag = (text, tone = '') => `<span class="tag ${tone}">${esc(text)}</span>`;
export const link = (path, html, cls = '') => `<a data-nav class="${cls}" href="/admin/${path}">${html}</a>`;

// ------------------------------------------------------------------ gọi API
export async function api(path, body, method) {
  let r;
  try {
    r = await fetch('/api/admin/' + path, body === undefined && !method ? {} : {
      method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
    });
  } catch { throw new Error('Không kết nối được máy chủ'); }
  if (r.status === 401) { location.href = '/admin/login'; throw new Error('Cần đăng nhập lại'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Có lỗi xảy ra, vui lòng thử lại');
  return d;
}
let stations = null;
export const loadStations = async (fresh) => { if (!stations || fresh) stations = await api('stations'); return stations; };

// ------------------------------------------------------------------ người: tài khoản (bấm mở hồ sơ) hoặc thẻ Khách vãng lai
export const phoneOf = (r) => {
  const p = r.phone ? `<span class="nowrap">${esc(r.phone)}</span>` : r.is_guest ? 'Không nhập' : '';
  return p + (r.is_guest && r.phone ? ` <small class="${r.phone_verified ? 'ok-t' : 'warn-t'}">${r.phone_verified ? 'đã xác minh' : 'chưa xác minh'}</small>` : '');
};
export const nameOf = (r) => (r.is_guest ? tag('Khách vãng lai', 'guest') : r.user_id ? link(`nguoi-dung/${r.user_id}`, esc(r.user)) : `<span>${esc(r.user || 'Không rõ')}</span>`);
export const person = (r) => `<div class="who">${nameOf(r)}${phoneOf(r) ? `<div class="sub">${phoneOf(r)}</div>` : ''}</div>`;

export const TX_STATUS = { accepted: ['Đã nhận', 'ok'], rejected: ['Trả lại', 'bad'], scan_failed: ['Quét lỗi', 'warn'], empty: ['Khay trống', ''] };
export const TX_SOURCE = { tray: 'Khay nạp', slot: 'Lỗ từ thiện', camera: 'Demo thực tế' };
export const TX_PAYOUT = { transfer: 'Chuyển vào STK', charity: 'Từ thiện', voucher: 'Voucher', held: 'Cộng vào tài khoản' };
export const count = (b, c) => [b && `${num(b)} chai`, c && `${num(c)} lon`].filter(Boolean).join(', ') || 'Không có';
export const pics = (t) => [t.image_url && [t.image_url, t.source === 'camera' ? 'Ảnh đã chụp' : 'Ảnh quét khay'], ...t.rejected.map((r) => [r.crop_url, r.label_vi])].filter(Boolean)
  .map(([u, n]) => `<button class="thumb" data-img="${esc(u)}" data-name="${esc(n)}"><img src="${esc(u)}" alt="${esc(n)}" loading="lazy"></button>`).join('');

/** Chi tiết 1 giao dịch (dùng ở Giao dịch, Từ thiện, Nhật ký) */
export const txDetail = (t) => `<dl class="facts">
  <dt>Thời gian</dt><dd>${at(t.created_at)}</dd><dt>Người</dt><dd>${person(t)}</dd>
  <dt>Nơi bỏ</dt><dd>${esc(t.place)}, ${TX_SOURCE[t.source] || t.source}</dd><dt>Kết quả</dt><dd>${tag(...TX_STATUS[t.status])}</dd>
  <dt>Số lượng</dt><dd>${count(t.bottles, t.cans)}</dd><dt>Tiền</dt><dd>${vnd(t.amount)}${t.amount ? ` <small>(chai ${vnd(t.price_bottle)}, lon ${vnd(t.price_can)})</small>` : ''}</dd>
  ${t.payout ? `<dt>Cách nhận</dt><dd>${TX_PAYOUT[t.payout]}${t.paid_at ? `, lúc ${at(t.paid_at)}` : ''}</dd>` : ''}
  ${t.rejected.length ? `<dt>Vật bị trả lại</dt><dd>${t.rejected.map((r) => `${esc(r.label_vi)} (chắc ${Math.round(r.confidence * 100)}%)`).join(', ')}</dd>` : ''}
</dl>${pics(t) ? `<div class="pics">${pics(t)}</div>` : '<p class="muted">Không có ảnh quét.</p>'}`;

// ------------------------------------------------------------------ hộp thoại, thông báo
const dlg = $('#dlg');
export function openDialog(title, html, wide) {
  $('h2', dlg).textContent = title;
  $('.body', dlg).innerHTML = html;
  dlg.classList.toggle('wide', !!wide);
  if (!dlg.open) dlg.showModal();
  $('.body', dlg).scrollTop = 0;
  return $('.body', dlg);
}
export const closeDialog = () => dlg.close();
$('[data-close]', dlg).addEventListener('click', closeDialog);
dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDialog(); });

const viewer = $('#viewer');
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-img]');
  if (!b) return;
  const img = $('img', viewer);
  img.src = b.dataset.img; img.alt = $('p', viewer).textContent = b.dataset.name || 'Ảnh';
  viewer.showModal();
});
viewer.addEventListener('click', () => viewer.close());

let toastT;
export function toast(text, bad) {
  const el = $('#toast');
  el.textContent = text; el.className = `toast on ${bad ? 'bad' : ''}`;
  clearTimeout(toastT); toastT = setTimeout(() => { el.className = 'toast'; }, 4000);
}

/** Hộp thoại có biểu mẫu. fields: html các ô; send(data) gửi đi, lỗi hiện ngay trong hộp thoại. */
export function formDialog(title, fields, button, send, danger) {
  const body = openDialog(title, `<form class="edit" novalidate>${fields}<p class="err" role="alert" hidden></p>
    <div class="btn-row"><button class="btn ${danger ? 'btn-bad' : 'btn-main'}">${esc(button)}</button><button type="button" class="btn btn-line" data-no>Thôi</button></div></form>`);
  $('[data-no]', body).addEventListener('click', closeDialog);
  bindForm($('form', body), async (d, f) => { await send(d, f); closeDialog(); });
  $('input, select, textarea, button', body)?.focus();
}
export function bindForm(form, send) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('button:not([type=button])', form), err = $('.err', form);
    if (btn.disabled) return;
    btn.disabled = true; err.hidden = true;
    try { await send(Object.fromEntries(new FormData(form)), form); } catch (x) { err.textContent = x.message; err.hidden = false; }
    btn.disabled = false;
  });
}

// ------------------------------------------------------------------ danh sách có lọc + chia trang
export const F = {
  q: (label = 'Tên hoặc số điện thoại') => `<input type="search" name="q" placeholder="${label}" aria-label="Tìm theo ${label.toLowerCase()}">`,
  select: (name, all, options) => `<select name="${name}" aria-label="${all}"><option value="">${all}</option>${options.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select>`,
  dates: () => '<span class="inl"><label class="inl">Từ <input type="date" name="date_from"></label><label class="inl">đến <input type="date" name="date_to"></label></span>',
  who: (more = []) => F.select('who', 'Mọi người', [['account', 'Có tài khoản'], ['guest', 'Khách vãng lai'], ...more]),
  station: () => F.select('station', 'Mọi ATM', (stations || []).map((s) => [s.id, `${s.code || s.id} · ${s.name}`])),
};
/**
 * list(el, { url, filters, cols: [[tiêu đề, (dòng) => html, 'num'?]], cards?, empty, csv, onRow, head, inUrl })
 * cols: bảng; cards: hàm vẽ 1 thẻ (thư viện ảnh). head(d): phần tổng phía trên. Trả về { refresh }.
 */
export function list(el, o) {
  const href = new URL(location.href), state = new URLSearchParams(o.inUrl ? href.search : '');
  const n = o.cols?.length || 1;
  el.innerHTML = `${o.filters || o.csv ? `<form class="filters" role="search">${o.filters || ''}<span class="grow"></span>
      ${o.csv ? '<a class="btn btn-line sm" data-csv download>Tải CSV</a>' : ''}</form>` : ''}
    <div class="list-head"></div>
    ${o.cols ? `<div class="table-wrap"><table><thead><tr>${o.cols.map(([t, , c]) => `<th scope="col" class="${c || ''}">${t}</th>`).join('')}</tr></thead><tbody></tbody></table></div>`
      : '<div class="gallery"></div>'}
    <nav class="pager" aria-label="Chia trang"></nav>`;
  const form = $('.filters', el), out = $(o.cols ? 'tbody' : '.gallery', el), pager = $('.pager', el);
  let items = [], last = '', page = Number(state.get('page')) || 1, turn = 0, t;
  if (form) for (const f of form.elements) if (f.name && state.get(f.name)) f.value = state.get(f.name);
  const query = () => {
    const p = new URLSearchParams(form ? [...new FormData(form)].filter(([, v]) => v) : []);
    if (page > 1) p.set('page', page);
    return p;
  };
  const row = (r, i) => (o.cols
    ? `<tr data-i="${i}" ${o.onRow ? 'tabindex="0" class="click"' : ''}>${o.cols.map(([, f, c]) => `<td class="${c || ''}">${f(r)}</td>`).join('')}</tr>`
    : o.cards(r, i));
  async function load(force) {
    const mine = ++turn, p = query();
    if (o.inUrl) history.replaceState(history.state, '', location.pathname + (p.size ? '?' + p : ''));
    const glue = o.url.includes('?') ? '&' : '?';
    if (o.csv) { const c = new URLSearchParams(p); c.delete('page'); c.set('csv', 1); $('[data-csv]', el).href = '/api/admin/' + o.url + glue + c; }
    let d;
    try { d = await api(o.url + glue + p); } catch (e) {
      if (mine !== turn) return;
      last = ''; out.innerHTML = o.cols ? `<tr><td colspan="${n}" class="err">${esc(e.message)}</td></tr>` : `<p class="err">${esc(e.message)}</p>`;
      return;
    }
    if (mine !== turn || !el.isConnected) return;
    const now = JSON.stringify(d);
    if (now === last && !force) return;        // không có gì mới: giữ nguyên, khỏi nháy ảnh
    last = now; items = d.items; page = d.page;
    $('.list-head', el).innerHTML = o.head?.(d) || '';
    out.innerHTML = items.length ? items.map(row).join('') : o.cols ? `<tr><td colspan="${n}" class="empty">${o.empty || 'Chưa có dòng nào'}</td></tr>` : `<p class="empty">${o.empty || 'Chưa có gì'}</p>`;
    pager.innerHTML = d.total ? `<span>${num(d.total)} dòng</span>${d.pages > 1 ? `<button class="btn btn-line sm" data-go="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Trang trước</button>
      <span>Trang ${page} / ${d.pages}</span><button class="btn btn-line sm" data-go="${page + 1}" ${page >= d.pages ? 'disabled' : ''}>Trang sau</button>` : ''}` : '';
  }
  form?.addEventListener('submit', (e) => e.preventDefault());
  form?.addEventListener('input', () => { page = 1; clearTimeout(t); t = setTimeout(load, 250); });
  pager.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) { page = Number(b.dataset.go); load().then(() => el.scrollIntoView({ block: 'start' })); } });
  const pick = (e) => {
    if (e.target.closest('a, button:not([data-i]), input, label')) return;
    const r = e.target.closest('[data-i]');
    if (r) o.onRow(items[r.dataset.i]);
  };
  if (o.onRow) {
    out.addEventListener('click', pick);
    out.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('tr')) pick(e); });
  }
  load();
  return { refresh: load, get items() { return items; } };
}

/** Các mục con trong 1 trang: tabs(el, [[khóa, tên, (ô nội dung) => {refresh}]]) */
export function tabs(el, defs, start) {
  el.innerHTML = `<div class="tabs" role="tablist">${defs.map(([k, t]) => `<button role="tab" data-t="${k}">${t}</button>`).join('')}</div><div class="tab-body"></div>`;
  let cur = null;
  const open = (k) => {
    $$('[role=tab]', el).forEach((b) => b.setAttribute('aria-selected', b.dataset.t === k));
    const body = document.createElement('div');
    body.className = 'tab-body'; $('.tab-body', el).replaceWith(body);
    cur = defs.find((d) => d[0] === k)[2](body);
  };
  $('.tabs', el).addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) open(b.dataset.t); });
  open(defs.some((d) => d[0] === start) ? start : defs[0][0]);
  return { refresh: () => cur?.refresh?.() };
}

/** Dãy số: [[nhãn, số, dòng phụ, màu?, hình?]]. Có hình thì mỗi số là một ô màu riêng. */
export const figures = (rows, cls = '') => `<dl class="figures ${cls}">${rows.map(([l, v, s, tone = '', p]) => `<div class="${tone}">${p ? pic(p) : ''}<dt>${l}</dt><dd>${v}</dd>${s ? `<p>${s}</p>` : ''}</div>`).join('')}</dl>`;
/** Thanh mức đầy của thùng chứa */
export const meter = (n, cap, label) => {
  const p = Math.min(100, Math.round(n / Math.max(1, cap) * 100));
  return `<div class="meter ${p > 90 ? 'full' : p >= 70 ? 'high' : ''}" role="meter" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100" aria-label="${label}"><i style="width:${p}%"></i></div>`;
};
