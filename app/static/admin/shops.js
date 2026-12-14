// Voucher – cửa hàng (phiếu, thẻ voucher, cửa hàng + sản phẩm, đơn bán) và Cài đặt.
import { $, $$, F, api, at, bindForm, esc, figures, formDialog, list, num, openDialog, person, tabs, tag, toast, vnd } from './core.js';

const V_STATUS = { active: ['Còn dùng được', 'ok'], used: ['Đã dùng', ''], expired: ['Hết hạn', 'warn'], void: ['Đã hủy', 'bad'] };
const KIND = [['shop', 'Cửa hàng'], ['parking', 'Nhà xe, vé xe'], ['other', 'Khác']];
const CAT = [['do_uong', 'Đồ uống'], ['do_an', 'Đồ ăn'], ['ve_xe', 'Vé xe'], ['khac', 'Khác']];
const opts = (rows, cur) => rows.map(([v, t]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${t}</option>`).join('');
const when = (s) => `<span class="nowrap">${at(s)}</span>`;

function slips(el) {
  const l = list(el, {
    url: 'vouchers', empty: 'Không có phiếu nào khớp bộ lọc',
    filters: F.q('Mã phiếu, tên hoặc số điện thoại') + F.who() + F.select('status', 'Mọi tình trạng', Object.entries(V_STATUS).map(([k, [t]]) => [k, t])) + F.station(),
    cols: [['Mã phiếu', (v) => `<b class="nowrap">${esc(v.code)}</b>`], ['Số tiền', (v) => `<b>${vnd(v.amount)}</b>`, 'num'], ['Người nhận', person], ['In tại', (v) => `<span class="nowrap">${esc(v.place)}</span>`],
      ['Lúc in', (v) => when(v.created_at)], ['Hạn dùng', (v) => when(v.expires_at)], ['Tình trạng', (v) => tag(...V_STATUS[v.status])],
      ['Dùng tại', (v) => (v.used_at ? `${esc(v.merchant || '')}<div class="sub">${at(v.used_at)}</div>` : '')],
      ['', (v) => (v.status === 'active' ? `<button class="link-b bad nowrap" data-void="${v.id}" data-code="${esc(v.code)}">Hủy phiếu</button>` : '')]],
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-void]');
    if (b) formDialog(`Hủy phiếu ${b.dataset.code}?`, '<p>Khách sẽ không dùng được phiếu này nữa. Không hoàn tác được.</p>', 'Hủy phiếu',
      async () => { await api(`vouchers/${b.dataset.void}/void`, {}); toast('Đã hủy phiếu'); l.refresh(); }, true);
  });
  return l;
}
const cards = (el) => list(el, { url: 'cards', empty: 'Chưa có ai nạp thẻ voucher', filters: F.q(), head: (d) => figures([['Tổng tiền đang có trong các thẻ', vnd(d.held)]]),
  cols: [['Chủ thẻ', person], ['Còn trong thẻ', (c) => `<b>${vnd(c.balance)}</b>`, 'num'], ['Đã nạp', (c) => vnd(c.topup), 'num'], ['Đã mua hàng', (c) => vnd(c.spent), 'num'], ['Lần cuối', (c) => when(c.last)]] });
const orders = (el) => list(el, { url: 'orders', empty: 'Chưa có đơn bán nào', cols: [['Thời gian', (o) => when(o.created_at)], ['Cửa hàng', (o) => esc(o.merchant)],
  ['Món', (o) => o.items.map((i) => `${esc(i.name)} x${i.qty}`).join(', ')], ['Tổng', (o) => `<b>${vnd(o.total)}</b>`, 'num'],
  ['Trả bằng', (o) => (o.voucher ? `Phiếu ${esc(o.voucher)}` : o.card_amount ? 'Thẻ voucher' : 'Tiền mặt') + (o.voucher_lost ? `<div class="sub">phần dư bỏ ${vnd(o.voucher_lost)}</div>` : '')],
  ['Voucher trả', (o) => vnd((o.voucher_amount || 0) + (o.card_amount || 0)), 'num'], ['Tiền mặt', (o) => vnd(o.cash_amount), 'num']] });

async function products(mid, name) {
  const rows = await api(`merchants/${mid}/products`);
  const cells = (p) => `<td><input name="name" value="${esc(p?.name || '')}" aria-label="Tên sản phẩm" placeholder="Tên sản phẩm mới"></td><td><select name="category" aria-label="Nhóm">${opts(CAT, p?.category || 'khac')}</select></td>
    <td><input name="price" inputmode="numeric" value="${p?.price ?? ''}" aria-label="Giá" size="8"></td>`;
  const body = openDialog(`Sản phẩm của ${name}`, `<div class="table-wrap"><table class="inputs"><thead><tr><th>Tên</th><th>Nhóm</th><th>Giá (đ)</th><th>Đang bán</th><th></th></tr></thead><tbody>
    <tr>${cells()}<td></td><td><button class="btn btn-main sm">Thêm</button></td></tr>
    ${rows.map((p) => `<tr data-id="${p.id}">${cells(p)}<td><input type="checkbox" name="is_active" ${p.is_active ? 'checked' : ''} aria-label="Đang bán"></td><td><button class="btn btn-line sm">Lưu</button></td></tr>`).join('')}</tbody></table></div>`, true);
  $$('tr button', body).forEach((b) => b.addEventListener('click', async () => {
    const tr = b.closest('tr'), v = (n) => $(`[name=${n}]`, tr), d = { name: v('name').value, category: v('category').value, price: Number(v('price').value.replace(/\D/g, '')) };
    try {
      if (tr.dataset.id) await api(`products/${tr.dataset.id}`, { ...d, is_active: v('is_active').checked }, 'PATCH');
      else { await api(`merchants/${mid}/products`, d); await products(mid, name); }
      toast('Đã lưu sản phẩm');
    } catch (e) { toast(e.message, true); }
  }));
}
function merchants(el) {
  let rows = [], last = '';
  el.innerHTML = `<div class="filters"><p class="muted">Người bán mở trang /shop trên điện thoại, đăng nhập bằng mã và PIN rồi quét mã của khách.</p><span class="grow"></span><button class="btn btn-main sm" data-new>Thêm cửa hàng</button></div>
    <div class="table-wrap"><table><thead><tr><th>Mã</th><th>Tên</th><th>Loại</th><th>Tình trạng</th><th class="num">Số lần nhận</th><th class="num">Tổng đã nhận</th><th></th></tr></thead><tbody></tbody></table></div>`;
  const load = async () => {
    const d = await api('merchants'), now = JSON.stringify(d);
    if (now === last) return;
    last = now; rows = d;
    $('tbody', el).innerHTML = rows.map((m) => `<tr data-id="${m.id}"><td><b>${esc(m.code)}</b></td><td>${esc(m.name)}<div class="sub">${esc(m.address || '')}</div></td><td>${esc(m.kind_vi)}</td>
      <td>${m.is_active ? tag('Hoạt động', 'ok') : tag('Đã khóa', 'bad')}${m.is_demo ? ` ${tag('Quầy trong bản 3D')}` : ''}</td><td class="num">${num(m.redeemed)}</td><td class="num"><b>${vnd(m.redeemed_amount)}</b></td>
      <td><div class="btn-row end"><button class="btn btn-line sm" data-a="prod">Sản phẩm</button><button class="btn btn-line sm" data-a="edit">Sửa</button></div></td></tr>`).join('') || '<tr><td colspan="7" class="empty">Chưa có cửa hàng nào</td></tr>';
  };
  const fields = (m) => `<label>Tên cửa hàng<input name="name" value="${esc(m?.name || '')}" required></label><label>Loại<select name="kind">${opts(KIND, m?.kind || 'shop')}</select></label>
    <label>Địa chỉ<input name="address" value="${esc(m?.address || '')}"></label><label>${m ? 'PIN mới (để trống nếu không đổi)' : 'PIN, 4 đến 8 số'}<input name="pin" inputmode="numeric" autocomplete="off" ${m ? '' : 'required'}></label>`;
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-new]')) {
      formDialog('Thêm cửa hàng', `<label>Mã đăng nhập, ví dụ TAPHOA01<input name="code" required></label>${fields()}`, 'Thêm',
        async (d) => { await api('merchants', d); toast('Đã thêm cửa hàng'); await load(); });
      return;
    }
    const b = e.target.closest('[data-a]'), m = b && rows.find((x) => x.id === Number(b.closest('tr').dataset.id));
    if (!m) return;
    if (b.dataset.a === 'prod') { products(m.id, m.name).catch((x) => toast(x.message, true)); return; }
    formDialog(`Sửa ${m.name}`, `${fields(m)}<label class="chk"><input type="checkbox" name="is_active" ${m.is_active ? 'checked' : ''}>Cho phép đăng nhập và nhận voucher</label>
      <label class="chk"><input type="checkbox" name="is_demo" ${m.is_demo ? 'checked' : ''}>Là quầy trong bản 3D (vào thẳng, không cần PIN)</label>`, 'Lưu', async (d, f) => {
      if (!d.pin) delete d.pin;
      await api(`merchants/${m.id}`, { ...d, is_active: f.is_active.checked, is_demo: f.is_demo.checked }, 'PATCH');
      toast('Đã lưu'); await load();
    });
  });
  load().catch((e) => toast(e.message, true));
  return { refresh: () => load().catch(() => {}) };
}
export function shops(el) {
  el.innerHTML = '<header class="head"><h1>Voucher – cửa hàng</h1></header><div></div>';
  return tabs(el.lastElementChild, [['phieu', 'Phiếu voucher', slips], ['the', 'Thẻ voucher', cards], ['cua-hang', 'Cửa hàng', merchants], ['don', 'Đơn bán', orders]]);
}

// ------------------------------------------------------------------ Cài đặt
const SETTINGS = [
  ['Giá và voucher', [['price_bottle', 'Giá 1 chai nhựa', 'đ', 0, 100000], ['price_can', 'Giá 1 lon nhôm', 'đ', 0, 100000], ['voucher_days', 'Hạn dùng phiếu voucher', 'ngày', 1, 365]]],
  ['Màn hình ATM', [['payout_timeout_sec', 'Treo máy ở bước chọn cách nhận tiền', 'giây', 15, 600, 'Hết giờ: khách vãng lai và lỗ từ thiện tự góp từ thiện, người có tài khoản thì tự cộng số dư'],
    ['otp_timeout_sec', 'Thời gian chờ nhập OTP', 'giây', 30, 600], ['idle_timeout_sec', 'Tự đăng xuất khi không có tiền chờ', 'giây', 30, 1800]]],
  ['Cảnh báo', [['public_capacity', 'Sức chứa mỗi thùng rác mini', 'món', 5, 1000], ['security_reject_session', 'Báo khi bỏ rác lạ trong 1 phiên', 'lần', 1, 50],
    ['security_reject_day', 'Báo khi bỏ rác lạ trong 24 giờ', 'lần', 1, 200], ['security_cooldown_sec', 'Khoảng cách giữa 2 lần báo cùng loại', 'giây', 0, 3600]]],
];
export function settings(el) {
  el.innerHTML = '<header class="head"><h1>Cài đặt</h1><p>Áp dụng ngay cho mọi ATM. Giao dịch đã làm giữ nguyên giá cũ.</p></header><div><p class="muted">Đang tải…</p></div>';
  const box = el.lastElementChild;
  api('settings').then((s) => {
    box.innerHTML = `<form class="edit settings" novalidate>${SETTINGS.map(([t, rows]) => `<fieldset><legend>${t}</legend>${rows.map(([k, label, unit, lo, hi, hint]) => `
      <label><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><span class="unit"><input name="${k}" type="number" min="${lo}" max="${hi}" value="${s[k]}" required>${unit}</span></label>`).join('')}</fieldset>`).join('')}
      <p class="err" role="alert" hidden></p><div class="btn-row"><button class="btn btn-main">Lưu cài đặt</button></div></form>`;
    bindForm($('form', box), async (d) => {
      await api('settings', Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v === '' ? null : Number(v)])));
      toast('Đã lưu cài đặt');
    });
  }).catch((e) => { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; });
  return {};
}
