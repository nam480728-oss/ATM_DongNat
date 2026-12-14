// Các trang xem số liệu: Tổng quan, Rút – nạp, Từ thiện, Nhật ký hoạt động, Giao dịch, An ninh.
import { $, F, TX_PAYOUT, TX_SOURCE, TX_STATUS, api, at, bars, bindForm, closeDialog, count, esc, figures, link, list, loadStations, meter, nameOf, num, openDialog,
  person, phoneOf, pic, pics, signed, tag, toast, txDetail, vnd } from './core.js';

const RESULT = { ok: 'ok', fail: 'bad', auto: 'warn' };      // màu nhãn kết quả trong nhật ký
const time = (r) => `<span class="nowrap">${at(r.created_at)}</span>`;

// ------------------------------------------------------------------ Tổng quan
export function overview(el) {
  el.innerHTML = `<header class="head"><h1>Tổng quan</h1></header><div id="ov-todo"><p class="muted">Đang tải…</p></div>
    <div id="ov-today"></div>
    <section class="block"><div class="row-head"><h2>Theo ngày</h2><select id="days" aria-label="Khoảng thời gian"><option value="7">7 ngày</option><option value="14" selected>14 ngày</option><option value="30">30 ngày</option></select></div>
    <div class="two" id="ov-charts"></div></section>
    <div class="block ov-low"><section class="panel" id="ov-held"></section><section class="panel" id="ov-atm"></section><section class="panel" id="ov-log"></section></div>`;
  let last = '';
  const load = async () => {
    const [d, atms, lg] = await Promise.all([api(`overview?days=${$('#days', el).value}`), loadStations(true), api('logs')]);
    const now = JSON.stringify([d, atms.map((s) => [s.id, s.storage_count, s.is_active]), lg.items[0]?.id]);
    if (now === last || !el.isConnected) return;
    last = now;
    const { today: t, total: all } = d;
    $('#ov-todo', el).innerHTML = d.todo.length ? `<section class="todo ${d.todo.some((x) => x.urgent) ? 'urgent' : ''}">${pic('bell')}<h2>Cần xử lý</h2><ul>${d.todo.map((x) => `<li>
        ${tag(x.urgent ? 'Cần làm ngay' : 'Sắp tới', x.urgent ? 'bad' : 'warn')}<b>${esc(x.code)}</b><span>${esc(x.text)}</span>
        ${link(x.page === 'atm' ? `atm?id=${x.station_id}` : `an-ninh?status=new&station=${x.station_id}`, 'Mở xem')}</li>`).join('')}</ul></section>`
      : `<section class="todo fine">${pic('shield')}<h2>Cần xử lý</h2><p>Không có việc nào. Các ATM đang hoạt động bình thường.</p></section>`;
    $('#ov-today', el).innerHTML = `<section class="block"><h2>Hôm nay</h2>${figures([
        ['Chai nhựa', num(t.bottles), `từ đầu: ${num(all.bottles)}`, 't-sea', 'bottle'], ['Lon nhôm', num(t.cans), `từ đầu: ${num(all.cans)}`, 't-green', 'can'],
        ['Tiền trả cho chai, lon', vnd(t.amount), `từ đầu: ${vnd(all.amount)}`, 't-sun', 'coin'],
        ['Khách vãng lai', `${num(t.guest.count)} lượt`, `${count(t.guest.bottles, t.guest.cans)}, ${vnd(t.guest.amount)}`, 't-white', 'guest'],
        ['Góp từ thiện', vnd(t.paid.charity), `từ đầu: ${vnd(all.paid.charity)}`, 't-coral', 'heart']], 'big')}</section>`;
    const days = d.days.map((x) => ({ ...x, name: at(x.date), label: `${x.date.slice(8)}/${x.date.slice(5, 7)}` }));
    $('#ov-charts', el).innerHTML = `<div class="panel">${bars('Số chai, lon thu được', days.map((x) => ({ ...x, value: x.items })), (n) => `${num(n)} món`)}</div>
      <div class="panel">${bars('Tiền trả cho chai, lon', days.map((x) => ({ ...x, value: x.amount })), vnd, '#c98700')}</div>`;
    $('#ov-held', el).innerHTML = `<h2>Tiền đang giữ hộ</h2><ul class="held">${[
      ['wallet', 'Số dư tài khoản', vnd(d.held), `${num(d.users)} người dùng`], ['ticket', 'Thẻ voucher', vnd(d.held_card), 'chỉ dùng để mua hàng'],
      ['coin', 'Phiếu voucher chưa dùng', vnd(d.held_voucher), 'còn hạn'], ['bank', 'Đã chuyển về ngân hàng', vnd(all.paid.transfer), `hôm nay: ${vnd(t.paid.transfer)}`]]
      .map(([p, a, b, c]) => `<li>${pic(p)}<span>${a}<small>${c}</small></span><b>${b}</b></li>`).join('')}</ul>`;
    $('#ov-atm', el).innerHTML = `<div class="row-head"><h2>Mức đầy của ATM</h2>${link('atm', 'Mở bản đồ')}</div><ul class="fills">${atms.map((s) => `<li><a data-nav href="/admin/atm?id=${s.id}"><b>${esc(s.code || s.name)}</b>
      <span>${s.is_active ? `${num(s.storage_count)} / ${num(s.storage_capacity)} món` : 'Tạm ngưng'}</span>${meter(s.storage_count, s.storage_capacity, 'Thùng chứa chính')}</a></li>`).join('') || '<li class="muted">Chưa có ATM nào</li>'}</ul>`;
    $('#ov-log', el).innerHTML = `<div class="row-head"><h2>Vừa diễn ra</h2>${link('nhat-ky', 'Xem nhật ký')}</div><ul class="feed">${lg.items.slice(0, 7).map((r) => `<li><time>${r.created_at.slice(11, 16)}</time>
      <span><b>${esc(r.action_vi)}</b> ${r.result === 'ok' ? '' : tag(r.result_vi, RESULT[r.result])}<small>${[r.is_guest ? 'Khách vãng lai' : esc(r.user), esc(r.place_vi)].filter(Boolean).join(' · ')}</small></span></li>`).join('') || '<li class="muted">Chưa có thao tác nào</li>'}</ul>`;
  };
  $('#days', el).addEventListener('change', () => load().catch((e) => toast(e.message, true)));
  load().catch((e) => { $('#ov-todo', el).innerHTML = `<p class="err">${esc(e.message)}</p>`; });
  return { refresh: () => load().catch(() => {}) };
}

// ------------------------------------------------------------------ Rút – nạp
const KINDS = [['deposit', 'Đổi chai, lon'], ['withdraw', 'Rút về ngân hàng'], ['transfer', 'Chuyển vào STK tại trạm'], ['voucher', 'In voucher tại trạm'],
  ['card_topup', 'Nạp thẻ voucher'], ['purchase', 'Mua hàng'], ['charity', 'Góp từ thiện'], ['adjust', 'Quản trị viên điều chỉnh'], ['opening', 'Số dư ban đầu']];
const moneyCols = [['Thời gian', time], ['Người', person], ['Loại', (r) => esc(r.kind_vi)],
  ['Ở đâu', (r) => esc(r.place)], ['Chi tiết', (r) => esc(r.note)], ['Ví', (r) => esc(r.wallet_vi)],
  ['Số tiền', (r) => `<b class="${r.amount > 0 ? 'ok-t' : ''}">${signed(r.amount)}</b>`, 'num'], ['Còn lại', (r) => (r.balance_after == null ? '' : vnd(r.balance_after)), 'num']];
export function money(el) {
  el.innerHTML = '<header class="head"><h1>Rút – nạp</h1><p>Mọi lần tiền vào, tiền ra của mọi người, mới nhất ở trên.</p></header><div></div>';
  return list(el.lastElementChild, {
    url: 'money', inUrl: true, csv: true, cols: moneyCols, empty: 'Không có lần nào khớp bộ lọc',
    filters: F.q() + F.who() + F.select('kind', 'Mọi loại', KINDS) + F.station() + F.dates(),
    head: (d) => (d.sums.length ? figures(d.sums.map((s) => [s.name, signed(s.amount)]), 'small') : ''),
  });
}
/** Bảng biến động của 1 người (trang hồ sơ) */
export const moneyOf = (uid) => (el) => list(el, { url: `money?user_id=${uid}`, csv: true, cols: moneyCols.filter(([t]) => t !== 'Người'),
  filters: F.select('kind', 'Mọi loại', KINDS) + F.dates(), empty: 'Chưa có lần nào tiền vào hay ra' });

// ------------------------------------------------------------------ Từ thiện
async function charityDetail(r) {
  if (r.old) { openDialog('Lượt bỏ lỗ từ thiện cũ (0đ)', txDetail(await api(`transactions/${r.tx_id}`))); return; }
  const p = await api(`payouts/${r.id}`);
  openDialog(`Góp ${vnd(p.amount)}`, `<dl class="facts"><dt>Thời gian</dt><dd>${at(p.created_at)}</dd><dt>Người góp</dt><dd>${person(p)}</dd>
    <dt>Góp ở</dt><dd>${esc(p.place)}${p.source === 'slot' ? ', lỗ từ thiện' : ''}</dd><dt>Cách góp</dt><dd>${p.is_auto ? 'Tự động, do hết giờ' : 'Tự chọn'}</dd>
    <dt>Gồm</dt><dd>${p.transactions.length ? count(p.bottles, p.cans) : 'Góp từ số dư, không kèm chai lon'}</dd></dl>
    ${p.transactions.map((t) => `<h3>Lần quét ${at(t.created_at)}</h3><p>${count(t.bottles, t.cans)}, ${vnd(t.amount)}</p><div class="pics">${pics(t) || '<span class="muted">Không có ảnh quét</span>'}</div>`).join('')}`);
}
export function charity(el) {
  el.innerHTML = '<header class="head"><h1>Từ thiện</h1></header><div id="cs"><p class="muted">Đang tải…</p></div><section class="block"><h2>Danh sách góp</h2><div id="cl"></div></section>';
  let last = '';
  const top = async () => {
    const s = await api('charity/summary'), now = JSON.stringify(s);
    if (now === last || !el.isConnected) return;
    last = now;
    $('#cs', el).innerHTML = `<div class="fund">${pic('heart')}<div><span>Tổng quỹ từ thiện</span><strong>${vnd(s.total)}</strong></div>
        <dl><div><dt>Tháng này</dt><dd>${vnd(s.month)}</dd></div><div><dt>Số lượt góp</dt><dd>${num(s.count)}</dd></div></dl></div>
      <div class="two"><div class="panel"><h2>Ai đã góp</h2><div class="table-wrap"><table><thead><tr><th>Nhóm</th><th class="num">Tự chọn</th><th class="num">Tự động</th><th class="num">Số lượt</th><th class="num">Tổng</th></tr></thead>
        <tbody>${s.groups.map((g) => `<tr><td>${esc(g.name)}</td><td class="num">${vnd(g.self)}</td><td class="num">${vnd(g.auto)}</td><td class="num">${num(g.count)}</td><td class="num"><b>${vnd(g.amount)}</b></td></tr>`).join('')}</tbody></table></div>
        <p class="muted note-s">Tự động: khách không bấm gì tới khi hết giờ, máy chuyển tiền vào quỹ.</p></div>
      <div class="panel">${bars('Góp theo tháng', s.months.map((m) => ({ name: `Tháng ${m.month}`, label: m.month.slice(0, 2), value: m.amount })), vnd, '#e0583a')}</div></div>`;
  };
  const l = list($('#cl', el), {
    url: 'charity', inUrl: true, csv: true, onRow: (r) => charityDetail(r).catch((e) => toast(e.message, true)), empty: 'Không có lượt góp nào khớp bộ lọc',
    filters: F.q() + F.select('who', 'Mọi người góp', [['account', 'Có tài khoản'], ['guest', 'Khách vãng lai ở khay'], ['slot', 'Lỗ từ thiện'], ['old', 'Lỗ từ thiện cũ (0đ)']])
      + F.select('how', 'Mọi cách góp', [['self', 'Tự chọn'], ['auto', 'Tự động']]) + F.station() + F.dates(),
    head: (d) => (d.total ? `<p class="muted">Tổng các dòng đang lọc: <b>${vnd(d.amount)}</b></p>` : ''),
    cols: [['Thời gian', time], ['Người góp', (r) => `${nameOf(r)}${r.source === 'slot' ? ' · Lỗ từ thiện' : ''}`], ['Số điện thoại', phoneOf], ['Góp ở', (r) => esc(r.place)],
      ['Cách góp', (r) => (r.is_auto ? tag('Tự động, hết giờ', 'warn') : 'Tự chọn')], ['Số tiền', (r) => `<b>${vnd(r.amount)}</b>`, 'num']],
  });
  top().catch((e) => { $('#cs', el).innerHTML = `<p class="err">${esc(e.message)}</p>`; });
  return { refresh: () => { top().catch(() => {}); l.refresh(); } };
}

// ------------------------------------------------------------------ Giao dịch
const txCols = [['Thời gian', time], ['Người', person], ['Nơi bỏ', (r) => `<span class="nowrap">${esc(r.place)}</span><div class="sub nowrap">${TX_SOURCE[r.source] || ''}</div>`],
  ['Kết quả', (r) => tag(...TX_STATUS[r.status])], ['Chai', (r) => num(r.bottles), 'num'], ['Lon', (r) => num(r.cans), 'num'], ['Tiền', (r) => `<b>${vnd(r.amount)}</b>`, 'num'],
  ['Cách nhận', (r) => esc(TX_PAYOUT[r.payout] || '')], ['Ảnh', (r) => `<div class="pics sm">${pics(r)}</div>`]];
const openTx = (t) => openDialog(`Giao dịch số ${t.id}`, txDetail(t));
const txFilters = () => F.select('status', 'Mọi kết quả', Object.entries(TX_STATUS).map(([k, [t]]) => [k, t])) + F.select('source', 'Mọi nơi bỏ', Object.entries(TX_SOURCE));
export function transactions(el) {
  el.innerHTML = '<header class="head"><h1>Giao dịch</h1><p>Mọi lần bỏ chai, lon, kèm ảnh quét. Bấm vào một dòng để xem đầy đủ.</p></header><div></div>';
  return list(el.lastElementChild, { url: 'transactions', inUrl: true, csv: true, cols: txCols, onRow: openTx, empty: 'Không có giao dịch nào khớp bộ lọc',
    filters: F.q() + F.who() + txFilters() + F.select('payout', 'Mọi cách nhận', [...Object.entries(TX_PAYOUT), ['none', 'Chưa có tiền']]) + F.station() + F.dates() });
}
export const transactionsOf = (uid) => (el) => list(el, { url: `transactions?user_id=${uid}`, csv: true, cols: txCols.filter(([t]) => t !== 'Người'), onRow: openTx,
  filters: txFilters() + F.station() + F.dates(), empty: 'Chưa đổi lần nào' });

// ------------------------------------------------------------------ Nhật ký hoạt động
const whoLog = (r) => (['admin', 'system'].includes(r.actor) ? `<b>${esc(r.user)}</b>` : person(r));
const logDetail = (r) => [esc(r.detail), r.amount != null && `<b class="nowrap">${r.amount < 0 ? signed(r.amount) : vnd(r.amount)}</b>`].filter(Boolean).join(' · ');
const where = (r) => `${esc(r.place_vi)}${r.ip ? `<div class="sub">${esc(r.ip)}${r.device ? ` · ${esc(r.device)}` : ''}</div>` : ''}`;
const logCols = [['Thời gian', time], ['Ai', whoLog], ['Ở đâu', where], ['Thao tác', (r) => esc(r.action_vi)],
  ['Chi tiết', logDetail], ['Kết quả', (r) => tag(r.result_vi, RESULT[r.result])]];
async function openSession(r) {
  const s = await api(`logs/${r.id}/session`);
  openDialog(s.by === 'session' ? `Phiên ở ${r.place_vi}, ${at(r.created_at).slice(0, 10)}` : 'Các thao tác gần đó', `
    <p class="muted">${s.by === 'session' ? 'Toàn bộ phiên này, từ đầu đến cuối.' : 'Dòng này không thuộc phiên nào ở ATM. Dưới đây là thao tác của cùng người này trong 30 phút trước và sau.'}</p>
    <ol class="steps">${s.items.map((x) => `<li class="${x.id === r.id ? 'here' : ''}"><time>${x.created_at.slice(11)}</time><div><b>${esc(x.action_vi)}</b>
      ${x.result === 'ok' ? '' : tag(x.result_vi, RESULT[x.result])}<p>${logDetail(x)}</p>${x.tx && pics(x.tx) ? `<div class="pics">${pics(x.tx)}</div>` : ''}</div></li>`).join('')}</ol>`, true);
}
const logRow = (r) => openSession(r).catch((e) => toast(e.message, true));
export function logs(el, { actions }) {
  el.innerHTML = '<header class="head"><h1>Nhật ký hoạt động</h1><p>Chỉ xem, không ai sửa hay xóa được từng dòng. Bấm vào một dòng để xem cả phiên.</p></header><div></div>';
  return list(el.lastElementChild, { url: 'logs', inUrl: true, csv: true, cols: logCols, onRow: logRow, empty: 'Không có thao tác nào khớp bộ lọc',
    filters: F.q('Tên, số điện thoại, nội dung') + F.select('actor', 'Mọi người', [['user', 'Có tài khoản'], ['guest', 'Vãng lai, chưa đăng nhập'], ['merchant', 'Cửa hàng'], ['admin', 'Admin']])
      + F.select('place', 'Mọi nơi', [['atm', 'ATM'], ['web', 'Trang web'], ['camera', 'Demo thực tế'], ['shop', 'Cửa hàng'], ['admin', 'Trang admin']]) + F.station()
      + F.select('action', 'Mọi thao tác', actions.map((a) => [a.key, a.name])) + F.select('result', 'Mọi kết quả', [['ok', 'Thành công'], ['fail', 'Thất bại'], ['auto', 'Tự động']]) + F.dates() });
}
export const loginsOf = (uid) => (el) => list(el, { url: `logs?group=login&user_id=${uid}`, cols: logCols.filter(([t]) => t !== 'Ai'), onRow: logRow, empty: 'Chưa đăng nhập lần nào',
  filters: F.select('result', 'Mọi kết quả', [['ok', 'Thành công'], ['fail', 'Thất bại']]) + F.dates() });

// ------------------------------------------------------------------ An ninh: thư viện ảnh
export const SEC_KIND = { reject_repeat: 'Bỏ rác lạ nhiều lần', impact: 'Va đập mạnh', tamper: 'Cạy khay, cửa', camera_blocked: 'Che camera' };
const SEC_STATUS = { new: ['Chưa xem', 'bad'], seen: ['Đã xem', 'warn'], resolved: ['Đã xử lý', 'ok'] };
const secWho = (e) => (e.guest ? person({ ...e.guest, is_guest: true }) : e.user ? person({ user: e.user.name, user_id: e.user.id, phone: e.user.phone }) : 'Không có ai đăng nhập');
const secPlace = (e) => esc(e.station_code || `Trạm ${e.station_id}`);
const secCard = (e, i) => `<article class="shot ${e.status}"><button class="pic" data-i="${i}" aria-label="Xem ${esc(SEC_KIND[e.kind])}, ${at(e.created_at)}">
    ${e.image_url ? `<img src="${e.image_url}" alt="" loading="lazy">` : '<span>Không có ảnh</span>'}</button>
  <div><p><b>Nghi vấn: ${esc(SEC_KIND[e.kind])}</b></p><p class="sub">${secPlace(e)} · ${at(e.created_at)}</p><p>${tag(...SEC_STATUS[e.status])}</p>
  ${secWho(e)}${e.note ? `<p class="sub">Ghi chú: ${esc(e.note)}</p>` : ''}</div></article>`;
function secOpen(e, refresh) {
  const open = e.status !== 'resolved';
  const body = openDialog(`Nghi vấn: ${SEC_KIND[e.kind]}`, `
    <div class="shots">${e.before_url ? `<figure><img src="${e.before_url}" alt="Ảnh trước khi bị che"><figcaption>Trước khi bị che</figcaption></figure>` : ''}
      ${e.image_url ? `<figure><img src="${e.image_url}" alt="Ảnh camera giám sát lúc xảy ra"><figcaption>Lúc xảy ra</figcaption></figure>` : '<p class="muted">Không chụp được ảnh.</p>'}</div>
    <dl class="facts"><dt>Nơi</dt><dd>${secPlace(e)}</dd><dt>Thời gian</dt><dd>${at(e.created_at)}</dd><dt>Máy ghi nhận</dt><dd>${esc(e.detail)}</dd>
      <dt>Đang đăng nhập</dt><dd>${secWho(e)}</dd>${e.resolved_at ? `<dt>Đã xử lý lúc</dt><dd>${at(e.resolved_at)}</dd>` : ''}</dl>
    <p class="note">Đây chỉ là nghi vấn. Cảm biến có thể báo nhầm, và người đang đăng nhập chưa chắc là người gây ra.</p>
    <form class="edit" novalidate><label>Ghi chú<textarea name="note" rows="2" maxlength="255">${esc(e.note || '')}</textarea></label><p class="err" role="alert" hidden></p>
      <div class="btn-row"><button class="btn btn-main">${open ? 'Đánh dấu đã xử lý' : 'Lưu ghi chú'}</button>
      <button type="button" class="btn btn-line" data-alt>${open ? 'Chỉ lưu ghi chú' : 'Mở lại sự cố'}</button></div></form>`, true);
  const save = async (status) => { await api(`security/${e.id}`, { status, note: $('textarea', body).value }, 'PATCH'); closeDialog(); toast('Đã lưu'); refresh(); };
  bindForm($('form', body), () => save('resolved'));
  $('[data-alt]', body).addEventListener('click', () => save('seen').catch((x) => toast(x.message, true)));
  if (e.status === 'new') { e.status = 'seen'; api(`security/${e.id}`, { status: 'seen' }, 'PATCH').then(refresh).catch(() => {}); }
}
export function security(el) {
  el.innerHTML = '<header class="head"><h1>An ninh</h1><p>Ảnh camera trên ATM chụp lại khi có dấu hiệu bất thường. Tất cả đều là nghi vấn, cần người xem lại.</p></header><div></div>';
  const l = list(el.lastElementChild, { url: 'security', inUrl: true, cards: secCard, onRow: (e) => secOpen(e, () => l.refresh()),
    filters: F.q() + F.who([['none', 'Không ai đăng nhập']]) + F.select('kind', 'Mọi loại', Object.entries(SEC_KIND))
      + F.select('status', 'Mọi tình trạng', Object.entries(SEC_STATUS).map(([k, [t]]) => [k, t])) + F.station() + F.dates(),
    empty: 'Không có sự cố nào. Ảnh sẽ có khi máy bị va đập, bị cạy, bị che camera hoặc bị bỏ rác lạ nhiều lần.' });
  return l;
}
export const securityOf = (uid) => (el) => {
  const l = list(el, { url: `security?user_id=${uid}`, cards: secCard, onRow: (e) => secOpen(e, () => l.refresh()), empty: 'Chưa có sự cố nào khi người này đăng nhập.' });
  return l;
};
