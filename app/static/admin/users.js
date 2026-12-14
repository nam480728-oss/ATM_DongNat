// Người dùng: danh sách + hồ sơ (thông tin, tiền, đăng nhập, đổi chai lon, sự cố), tạm ngưng, xóa, điều chỉnh tiền.
import { $, F, api, at, count, esc, figures, formDialog, link, list, num, tabs, tag, toast, vnd } from './core.js';
import { loginsOf, moneyOf, securityOf, transactionsOf } from './reports.js';

const state = (u) => (u.is_active ? tag('Đang hoạt động', 'ok') : tag('Tạm ngưng', 'bad'));
const nameFields = (u) => `<label>Số điện thoại<input name="phone" inputmode="numeric" value="${esc(u?.phone || '')}" required></label><label>Họ tên<input name="name" value="${esc(u?.name || '')}" required></label>`;

export function users(el, ctx) {
  if (ctx.sub) return profile(el, ctx);
  el.innerHTML = '<header class="head"><h1>Người dùng</h1><span class="grow"></span><button class="btn btn-main" data-new>Thêm người dùng</button></header><div></div>';
  const l = list(el.lastElementChild, {
    url: 'users', inUrl: true, onRow: (u) => ctx.go(`nguoi-dung/${u.id}`), empty: 'Không tìm thấy ai',
    filters: F.q() + F.select('status', 'Mọi tình trạng', [['active', 'Đang hoạt động'], ['suspended', 'Tạm ngưng']]),
    cols: [['Họ tên', (u) => link(`nguoi-dung/${u.id}`, esc(u.name))], ['Số điện thoại', (u) => esc(u.phone)], ['Tình trạng', state],
      ['Số dư', (u) => `<b>${vnd(u.balance)}</b>`, 'num'], ['Thẻ voucher', (u) => vnd(u.card_balance), 'num'], ['Đã rút', (u) => vnd(u.total_received), 'num'],
      ['Từ thiện', (u) => vnd(u.total_donated), 'num'], ['Số lần đổi', (u) => num(u.transactions), 'num'],
      ['Dùng ATM gần nhất', (u) => `<span class="nowrap">${u.last_used_at ? at(u.last_used_at) : 'Chưa dùng'}</span>`]],
  });
  $('[data-new]', el).addEventListener('click', () => formDialog('Thêm người dùng', nameFields(), 'Thêm', async (d) => {
    const u = await api('users', d);
    toast(`Đã thêm ${u.name}`); ctx.go(`nguoi-dung/${u.id}`);
  }));
  return l;
}

function profile(el, ctx) {
  const id = Number(ctx.sub), codes = Object.fromEntries(ctx.stations.map((s) => [s.id, s.code || `Trạm ${s.id}`]));
  el.innerHTML = `<p class="crumb">${link('nguoi-dung', 'Về danh sách người dùng')}</p><div id="uh"><p class="muted">Đang tải…</p></div><div id="ut"></div>`;
  const box = $('#uh', el);
  let u = null, last = '', sub = null;
  const load = async () => {
    const d = await api(`users/${id}`), now = JSON.stringify(d);
    if (now === last || !el.isConnected) return;
    last = now; u = d;
    box.innerHTML = `<header class="head"><h1>${esc(u.name)}</h1>${state(u)}<span class="grow"></span><div class="btn-row"><button class="btn btn-line sm" data-a="edit">Sửa thông tin</button>
        <button class="btn btn-line sm" data-a="adjust">Điều chỉnh tiền</button><button class="btn btn-line sm" data-a="${u.is_active ? 'suspend' : 'resume'}">${u.is_active ? 'Tạm ngưng tài khoản' : 'Mở lại'}</button>
        <button class="btn btn-line bad sm" data-a="delete">Xóa tài khoản</button></div></header>
      ${u.is_active ? '' : `<p class="warn-box">Tài khoản đang tạm ngưng, không vào được web và ATM. Lý do: <b>${esc(u.suspend_reason || 'không ghi')}</b></p>`}
      ${u.in_use_at ? `<p class="note">Đang dùng ${esc(codes[u.in_use_at])} ngay lúc này.</p>` : ''}
      ${figures([['Số dư', vnd(u.balance), '', 't-green', 'wallet'], ['Thẻ voucher', vnd(u.card_balance), '', 't-sea', 'ticket'], ['Đổi từ chai, lon', vnd(u.earned), '', 't-white', 'bottle'], ['Đã rút', vnd(u.total_received), '', 't-white', 'bank'],
        ['Đã góp từ thiện', vnd(u.total_donated), '', 't-coral', 'heart'], ['Đã lấy voucher', vnd(u.total_voucher), '', 't-sun', 'coin']])}
      <dl class="facts wide panel"><dt>Số điện thoại</dt><dd>${esc(u.phone)}</dd><dt>Đăng ký</dt><dd>${at(u.created_at)}${u.created_station_id ? ` tại ${esc(codes[u.created_station_id] || 'ATM')}` : ''}</dd>
        <dt>Mật khẩu web</dt><dd>${u.has_password ? 'Đã đặt' : 'Chưa đặt, mới chỉ dùng ở ATM'}</dd><dt>Dùng ATM gần nhất</dt><dd>${u.last_used_at ? `${at(u.last_used_at)}${u.last_station_id ? ` tại ${esc(codes[u.last_station_id] || 'ATM')}` : ''}` : 'Chưa dùng'}</dd>
        <dt>Đã đổi ở</dt><dd>${u.by_station.map((s) => `${esc(s.station_id ? codes[s.station_id] || s.station_id : 'Demo thực tế')}: ${count(s.bottles, s.cans)}`).join('; ') || 'Chưa đổi lần nào'}</dd>
        ${u.guest_uses ? `<dt>Lượt vãng lai</dt><dd>${num(u.guest_uses)} lượt bằng chính số này. ${link(`giao-dich?who=guest&q=${u.phone}`, 'Xem')}</dd>` : ''}</dl>`;
    sub ??= tabs($('#ut', el), [['tien', 'Biến động tiền', moneyOf(id)], ['dang-nhap', 'Lượt đăng nhập', loginsOf(id)], ['doi', 'Đổi chai, lon', transactionsOf(id)],
      ['su-co', `Sự cố${u.security ? ` (${num(u.security)})` : ''}`, securityOf(id)]]);
  };
  const refresh = () => load().then(() => sub?.refresh()).catch((e) => { if (!u) box.innerHTML = `<p class="err">${esc(e.message)}</p>`; });
  const reason = (hint) => `<label>Lý do<input name="reason" maxlength="200" required placeholder="${hint}"></label>`;
  const done = (text) => { toast(text); refresh(); };
  const ACT = {
    edit: () => formDialog('Sửa thông tin', nameFields(u), 'Lưu', async (d) => { await api(`users/${id}`, d, 'PATCH'); done('Đã lưu'); }),
    suspend: () => formDialog(`Tạm ngưng ${u.name}?`, `<p>Người này bị đăng xuất ngay, không vào được web và ATM. Số dư ${vnd(u.balance)} giữ nguyên và bạn có thể mở lại.</p>${reason('Ví dụ: nghi gian lận')}`, 'Tạm ngưng tài khoản',
      async (d) => { await api(`users/${id}/suspend`, d); done('Đã tạm ngưng'); }, true),
    resume: async () => { try { await api(`users/${id}/resume`, {}); done('Đã mở lại tài khoản'); } catch (e) { toast(e.message, true); } },
    adjust: () => formDialog('Điều chỉnh tiền', `<p>Số dư ${vnd(u.balance)}, thẻ voucher ${vnd(u.card_balance)}.</p>
      <div class="two tight"><label>Ở đâu<select name="wallet"><option value="balance">Số dư</option><option value="card">Thẻ voucher</option></select></label>
      <label>Làm gì<select name="sign"><option value="+">Cộng thêm</option><option value="-">Trừ bớt</option></select></label></div>
      <label>Số tiền (đ)<input name="amount" inputmode="numeric" required></label>${reason('Ví dụ: quét nhầm 2 chai')}`, 'Điều chỉnh',
    async (d) => { await api(`users/${id}/adjust`, d); done('Đã điều chỉnh'); }),
    delete: () => (u.balance || u.card_balance
      ? formDialog('Chưa xóa được', `<p>${esc(u.name)} còn ${vnd(u.balance)} số dư và ${vnd(u.card_balance)} trong thẻ voucher. Cần rút, dùng hết hoặc điều chỉnh về 0 trước khi xóa.</p>`, 'Đã hiểu', async () => {})
      : formDialog(`Xóa tài khoản ${u.name}?`, `<p>Không khôi phục được. Giao dịch cũ được giữ lại nhưng ẩn tên và số điện thoại.</p>
        <label>Gõ lại số ${esc(u.phone)} để xác nhận<input name="phone" inputmode="numeric" autocomplete="off" required></label>`, 'Xóa tài khoản',
      async (d) => { await api(`users/${id}`, d, 'DELETE'); toast('Đã xóa tài khoản'); ctx.go('nguoi-dung'); }, true)),
  };
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) ACT[b.dataset.a](); });
  load().catch((e) => { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; });
  return { refresh };
}
