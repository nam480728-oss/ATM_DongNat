// Trang người dùng: 8 mục, đổi mục không tải lại trang.
import { $, $$, api, bars, esc, leaflet, levelText, newRef, onSubmit, otpForm, pic, tiles, vnd, when } from './lib.js';

const root = $('.app'), view = $('#view');
const BASE = '/nguoi-dung', BANKS = JSON.parse(root.dataset.banks), DEMO = root.dataset.demo;
const TICK = '<svg class="ic tick" viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12.5 5.2 5L20 7"/></svg>';
let tab = null, cleanup = null, turn = 0;

function toast(text, bad = false) {
  const t = $('#toast');
  t.textContent = text; t.className = 'toast on' + (bad ? ' error' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.className = 'toast'; }, 4000);
}
const link = (key) => (key ? `${BASE}/${key}` : BASE);
const empty = (text) => `<p class="empty">${esc(text)}</p>`;
/** Ô lọc theo tháng: 12 tháng gần nhất */
const monthPick = () => `<select class="month" aria-label="Lọc theo tháng"><option value="">Mọi tháng</option>${Array.from({ length: 12 }, (_, i) => {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `<option value="${d.getFullYear()}-${m}">Tháng ${m}/${d.getFullYear()}</option>`;
}).join('')}</select>`;
const count = (b, c) => [b && `${b} chai`, c && `${c} lon`].filter(Boolean).join(', ');
const done = (title, text, buttons) => { view.innerHTML = `<div class="panel done">${TICK}<h1>${esc(title)}</h1><p class="muted">${text}</p><div class="btn-row">${buttons}</div></div>`; };
const goBtn = (key, text, line) => `<a class="btn ${line ? 'btn-line' : 'btn-main'}" href="${link(key)}" data-tab="${key}">${esc(text)}</a>`;

// ---------------------------------------------------------------- ô nhập tiền: tự chấm hàng nghìn + nút nhanh
function moneyField(label, max, hint = '') {
  return `<label>${esc(label)}<input class="money" name="amount" inputmode="numeric" autocomplete="off" placeholder="0" required>
    <small>${hint || `Có thể dùng ${vnd(max)}`}</small></label>
    <div class="quick">${[10000, 20000, 50000].filter((n) => n < max).map((n) => `<button type="button" data-n="${n}">${vnd(n)}</button>`).join('')}
    ${max > 0 ? `<button type="button" data-n="${max}">Tất cả</button>` : ''}</div>`;
}
function bindMoney(form) {
  const inp = $('.money', form);
  const set = (v) => { const n = String(v).replace(/\D/g, '').slice(0, 10); inp.value = n ? Number(n).toLocaleString('vi-VN') : ''; };
  inp.addEventListener('input', () => set(inp.value));
  $$('[data-n]', form).forEach((b) => b.addEventListener('click', () => set(b.dataset.n)));
}
const toInt = (s) => Number(String(s || '').replace(/\D/g, ''));

/** Ô số có hình và màu riêng: [[hình, màu, nhãn, số]] */
const tiles3 = (rows) => rows.map(([p, tone, t, v]) => `<div class="${tone}">${pic(p)}<dt>${t}</dt><dd>${v}</dd></div>`).join('');
const n0 = (n) => Number(n || 0).toLocaleString('vi-VN');
const stationRow = (s, extra = '') => `<li class="atm lv-${s.level}"><span><b>${esc(s.code || s.name)}</b><br><small>${esc(s.full_address || s.name)}</small></span>
  <span class="lv">${levelText(s)}<i><u style="width:${s.percent}%"></u></i></span>${extra}</li>`;

/** Danh sách có nút xem thêm */
async function list(el, path, row, none) {
  let offset = 0;
  el.innerHTML = '<ul class="rows"></ul><div></div>';
  const ul = $('ul', el), foot = el.lastElementChild;
  const load = async () => {
    const d = await api(`${path}${path.includes('?') ? '&' : '?'}offset=${offset}`);
    offset += d.items.length;
    ul.insertAdjacentHTML('beforeend', d.items.map(row).join(''));
    foot.innerHTML = !offset ? empty(none) : d.more ? '<button class="link">Xem thêm</button>' : '';
    $('button', foot)?.addEventListener('click', () => load().catch((e) => toast(e.message, true)));
    return d;
  };
  return load();
}
const moneyRow = (r, wallet = false) => `<li><span><b>${esc(r.title)}</b><br><small>${when(r.created_at)}${r.note ? ` · ${esc(r.note)}` : ''}</small></span>
  <span class="r"><span class="amt ${r.amount > 0 ? 'plus' : ''}">${r.amount > 0 ? '+' : '−'}${vnd(Math.abs(r.amount))}</span><br><small>${wallet && r.wallet === 'card' ? 'Thẻ voucher' : 'Số dư'} ${vnd(r.balance_after)}</small></span></li>`;

// ---------------------------------------------------------------- các mục
const VIEWS = {
  async '' () {
    const months = Array.from({ length: 6 }, (_, i) => { const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() - 5 + i); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; });
    const [d, rows, ...sums] = await Promise.all([api('/api/me'), api('/api/stations').catch(() => []), ...months.map((m) => api(`/api/me/exchanges?month=${m}`).catch(() => null))]);
    $('#who').textContent = d.name;
    const chart = sums.every(Boolean) ? months.map((m, i) => ({ label: m.slice(5), name: `Tháng ${m.slice(5)}/${m.slice(0, 4)}`, value: sums[i].total.amount })) : [];
    return [`<h1 class="hello">Chào ${esc(d.name)}</h1>
      <div class="board">
        <section class="money-panel"><dl><dt>Số dư tài khoản</dt><dd>${vnd(d.balance)}</dd></dl>${pic('coin')}
          <div class="btn-row">${goBtn('rut-tien', 'Rút tiền')}${goBtn('tu-thien', 'Góp từ thiện', true)}</div></section>
        <section class="card-panel"><dl><dt>Thẻ voucher</dt><dd>${vnd(d.card_balance)}</dd></dl>${pic('ticket')}
          <div class="btn-row">${goBtn('the-voucher', d.card_balance ? 'Mở mã thanh toán' : 'Nạp thẻ', true)}</div></section>
        <dl class="tally wide">${tiles3([['bottle', 't-sea', 'Chai nhựa đã đổi', n0(d.bottles)], ['can', 't-green', 'Lon nhôm đã đổi', n0(d.cans)], ['heart', 't-coral', 'Đã góp từ thiện', vnd(d.total_donated)]])}</dl>
        <section class="panel">${chart.length ? bars('Tiền đổi chai, lon 6 tháng gần đây', chart, vnd, '#c98700') : '<h2>Tiền đổi chai, lon</h2><p class="empty">Chưa tải được số liệu.</p>'}</section>
        <section class="panel"><div class="head"><h2>Các trạm</h2><a class="link" href="${link('tim-atm')}" data-tab="tim-atm">Xem bản đồ</a></div>
          <ul class="rows">${rows.slice(0, 4).map((s) => stationRow(s)).join('') || empty('Chưa có trạm nào.')}</ul></section>
        <section class="panel wide"><div class="head"><h2>Biến động gần nhất</h2>${d.recent.length ? `<a class="link" href="${link('bien-dong')}" data-tab="bien-dong">Xem tất cả</a>` : ''}</div>
          ${d.recent.length ? `<ul class="rows">${d.recent.map((r) => moneyRow(r, true)).join('')}</ul>`
    : empty('Chưa có biến động nào. Bỏ chai, lon ở trạm rồi chọn Cộng vào tài khoản để có số dư.')}</section>
      </div>`];
  },

  async 'quy-doi' () {
    return [`<div class="head"><h1>Lịch sử quy đổi</h1>${monthPick()}</div>
      <dl class="tally"></dl><section class="panel" id="list"></section>`, () => {
      const m = $('.month');
      const load = async () => {
        const d = await list($('#list'), `/api/me/exchanges?month=${m.value}`, (t) => `<li><span><b>${t.ok ? count(t.bottles, t.cans) : 'Không nhận'}</b><br><small>${when(t.created_at)} · ${esc(t.place)}</small></span>
          <span class="r"><span class="amt ${t.ok ? 'plus' : 'bad'}">${t.ok ? '+' : ''}${vnd(t.amount)}</span><br><small>${esc(t.result)}</small></span></li>`,
        m.value ? 'Tháng này chưa có lần đổi nào.' : 'Bạn chưa đổi chai, lon lần nào.');
        $('.tally').innerHTML = tiles3([['bottle', 't-sea', 'Chai nhựa', n0(d.total.bottles)], ['can', 't-green', 'Lon nhôm', n0(d.total.cans)], ['coin', 't-sun', 'Tổng tiền', vnd(d.total.amount)]]);
      };
      const run = () => load().catch((e) => toast(e.message, true));
      m.addEventListener('change', run); run();
    }];
  },

  async 'bien-dong' () {
    return [`<div class="head"><h1>Biến động số dư</h1>${monthPick()}</div>
      <div class="quick pills" role="group" aria-label="Chọn ví"><button data-w="balance" aria-pressed="true">Số dư tài khoản</button><button data-w="card" aria-pressed="false">Thẻ voucher</button></div>
      <section class="panel" id="list"></section>`, () => {
      const m = $('.month');
      let w = 'balance';
      const run = () => list($('#list'), `/api/me/statement?wallet=${w}&month=${m.value}`, (r) => moneyRow(r, true), 'Chưa có biến động nào.').catch((e) => toast(e.message, true));
      m.addEventListener('change', run);
      $$('[data-w]', view).forEach((b) => b.addEventListener('click', () => {
        w = b.dataset.w;
        $$('[data-w]', view).forEach((x) => x.setAttribute('aria-pressed', x === b));
        run();
      }));
      run();
    }];
  },

  async 'rut-tien' () {
    const me = await api('/api/me'), old = await api('/api/me/withdrawals');
    return [`<h1>Rút tiền</h1><div class="duo"><section class="panel" id="step"></section>
      <section class="panel" id="old"><h2>Các lần rút gần đây</h2>${old.length ? `<ul class="rows">${old.map((p) => `<li><span><b>${esc(p.bank)} ****${esc(p.last4)}</b><br><small>${when(p.created_at)}</small></span><span class="r amt">−${vnd(p.amount)}</span></li>`).join('')}</ul>` : empty('Chưa rút lần nào.')}</section></div>`, () => {
      const step = $('#step');
      let form = { amount: '', bank: '', account: '' };
      const ref = newRef();
      const fill = () => {
        if (!me.balance) { step.innerHTML = empty('Số dư đang là 0đ nên chưa rút được. Đổi chai, lon ở trạm để có số dư.'); return; }
        step.innerHTML = `<form class="form" novalidate>${moneyField('Số tiền muốn rút', me.balance, `Số dư ${vnd(me.balance)}`)}
          <label>Ngân hàng hoặc ví<select name="bank" required><option value="">Chọn</option>${BANKS.map((b) => `<option>${esc(b)}</option>`).join('')}</select></label>
          <label>Số tài khoản<input name="account" inputmode="numeric" autocomplete="off" maxlength="24" required></label>
          <p class="muted" style="font-size:15px">Bản demo: số dư bị trừ trong hệ thống nhưng không có tiền thật được chuyển.</p>
          <p class="err" role="alert" hidden></p><button class="btn btn-main">Kiểm tra lại</button></form>`;
        const f = $('form', step);
        bindMoney(f);
        f.amount.value = form.amount; f.bank.value = form.bank; f.account.value = form.account;
        onSubmit(f, async (d) => {
          form = d;
          const n = toInt(d.amount), acc = d.account.replace(/\D/g, '');
          if (!n) throw new Error('Vui lòng nhập số tiền');
          if (n > me.balance) throw new Error(`Số dư chỉ còn ${vnd(me.balance)}`);
          if (!d.bank) throw new Error('Vui lòng chọn ngân hàng');
          if (acc.length < 6 || acc.length > 19) throw new Error('Số tài khoản gồm 6 đến 19 chữ số');
          review({ amount: n, bank: d.bank, account: acc, ref });
        });
      };
      const review = (p) => {
        step.innerHTML = `<dl class="review"><dt>Số tiền</dt><dd class="big">${vnd(p.amount)}</dd><dt>Chuyển tới</dt><dd>${esc(p.bank)}</dd><dt>Số tài khoản</dt><dd>${esc(p.account)}</dd><dt>Số dư còn lại</dt><dd>${vnd(me.balance - p.amount)}</dd></dl>
          <form class="form"><p class="err" role="alert" hidden></p><button class="btn btn-main">Nhận mã OTP</button><button type="button" class="link">Sửa lại</button></form>`;
        const send = () => api('/api/me/withdraw/send', p);
        $('.link', step).addEventListener('click', fill);
        onSubmit($('form', step), async () => {
          const s = await send();
          otpForm(step, { phone: s.phone, demo: DEMO, button: `Rút ${vnd(p.amount)}`, resend: send, back: () => review(p),
            verify: async (code) => {
              const r = await api('/api/me/withdraw', { ...p, code });
              done('Rút tiền thành công', `${vnd(r.amount)} về ${esc(r.bank)} ****${esc(r.last4)}. Số dư còn ${vnd(r.balance)}.`, goBtn('', 'Về tổng quan') + goBtn('bien-dong', 'Xem biến động', true));
            } });
        });
      };
      fill();
    }];
  },

  async 'the-voucher' () {
    const d = await api('/api/me/card');
    const ST = { active: 'Chưa dùng', used: 'Đã dùng', expired: 'Hết hạn', void: 'Đã hủy' };
    return [`<h1>Thẻ voucher</h1><div class="duo"><section class="panel">
      <div class="card-face"><span>Số tiền trong thẻ</span><strong>${vnd(d.card_balance)}</strong>${pic('ticket')}<button class="btn" id="open" ${d.card_balance ? '' : 'disabled'}>${d.card_balance ? 'Mở mã để thanh toán' : 'Nạp tiền để dùng thẻ'}</button></div>
      <div id="qr"></div></section>
      <section class="panel"><h2>Nạp thêm từ số dư</h2>
      ${d.balance ? `<form class="form" id="topup" novalidate>${moneyField('Số tiền nạp', d.balance, `Số dư ${vnd(d.balance)}`)}
        <p class="note">Tiền đã nạp vào thẻ chỉ dùng để mua hàng, không đổi ngược về số dư được.</p>
        <p class="err" role="alert" hidden></p><button class="btn btn-main">Nạp vào thẻ</button></form>` : empty('Số dư đang là 0đ nên chưa nạp được.')}
      </section><section class="panel"><h2>Đã mua bằng thẻ</h2>
      ${d.purchases.length ? `<ul class="rows">${d.purchases.map((o) => `<li><span><b>${esc(o.merchant)}</b><br><small>${when(o.created_at)} · Hóa đơn ${vnd(o.total)}${o.cash_amount ? `, tiền mặt ${vnd(o.cash_amount)}` : ''}</small></span><span class="r amt">−${vnd(o.card_amount)}</span></li>`).join('')}</ul>` : empty('Chưa mua lần nào. Ở cửa hàng liên kết, mở mã cho thu ngân quét.')}
      </section><section class="panel"><h2>Phiếu in tại trạm</h2>
      ${d.vouchers.length ? `<div class="slips">${d.vouchers.map((v) => `<details><summary><span><b>${esc(v.code)}</b><small>${v.status === 'active' ? `Hạn ${when(v.expires_at, false)}` : `${ST[v.status]}${v.used_at ? ` ${when(v.used_at)}` : ''}${v.merchant ? ` tại ${esc(v.merchant)}` : ''}`}</small></span><span class="amt">${vnd(v.amount)}</span></summary>
        ${v.qr_svg ? `<div class="qr" style="margin:0 0 14px">${v.qr_svg}<p class="muted">Dùng một lần, phần dư không được hoàn.</p></div>` : `<p class="muted" style="padding-bottom:14px">Phiếu này không còn dùng được.</p>`}</details>`).join('')}</div>` : empty('Chưa có phiếu nào.')}</section></div>`,
    () => {
      $('#open').addEventListener('click', () => showQr(d));
      const f = $('#topup');
      if (!f) return;
      bindMoney(f);
      const ref = newRef();
      onSubmit(f, async (v) => {
        const n = toInt(v.amount);
        if (!n) throw new Error('Vui lòng nhập số tiền');
        const r = await api('/api/me/card/topup', { amount: n, ref });
        toast(`Đã nạp ${vnd(n)} vào thẻ voucher`);
        if (r.ok) open(tab, false);
      });
    }];
  },

  async 'tu-thien' () {
    const me = await api('/api/me');
    return [`<h1>Từ thiện</h1><div class="duo"><section class="panel give">${pic('heart')}<h2>Góp từ số dư</h2>
      ${me.balance ? `<form class="form" novalidate>${moneyField('Số tiền góp', me.balance, `Số dư ${vnd(me.balance)}`)}<p class="err" role="alert" hidden></p><button class="btn btn-main">Góp vào quỹ</button></form>`
    : empty('Số dư đang là 0đ. Bạn cũng có thể chọn Từ thiện ngay ở trạm khi bỏ chai, lon.')}
      </section><section class="panel"><h2>Bạn đã góp <span id="sum"></span></h2><div id="list"></div></section></div>`, () => {
      const load = () => list($('#list'), '/api/me/donations', (p) => `<li><span><b>${esc(p.place)}</b><br><small>${when(p.created_at)}</small></span><span class="r amt">${vnd(p.amount)}</span></li>`, 'Chưa góp lần nào.')
        .then((d) => { $('#sum').textContent = vnd(d.total); }).catch((e) => toast(e.message, true));
      load();
      const f = $('form', view);
      if (!f) return;
      bindMoney(f);
      const ref = newRef();
      onSubmit(f, async (v) => {
        const n = toInt(v.amount);
        if (!n) throw new Error('Vui lòng nhập số tiền');
        const r = await api('/api/me/donate', { amount: n, ref });
        done('Cảm ơn bạn', `Bạn vừa góp ${vnd(r.amount)} vào quỹ từ thiện. Số dư còn ${vnd(r.balance)}.`, goBtn('', 'Về tổng quan'));
      });
    }];
  },

  async 'tim-atm' () {
    const rows = await api('/api/stations');
    return [`<h1>Tìm ATM</h1><div class="find"><div class="find-map"><div id="map" role="img" aria-label="Bản đồ các trạm"></div>
      <div class="legend"><span>${shape('ok', 16)}Còn chỗ</span><span>${shape('high', 16)}Sắp đầy</span><span>${shape('full', 16)}Đã đầy</span></div></div>
      <section class="panel"><ul class="rows">${rows.map((s) => stationRow(s, s.lat != null ? `<a class="btn btn-line" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}">Chỉ đường</a>` : '')).join('') || empty('Chưa có trạm nào.')}</ul></section></div>`, () => map(rows, levelText)];
  },

  async 'ca-nhan' () {
    const me = await api('/api/me'), ins = await api('/api/me/logins');
    return [`<h1>Thông tin cá nhân</h1><div class="trio">
      <section class="panel"><h2>Họ và tên</h2>
      <form class="form" id="f-name" novalidate><label>Tên hiển thị<input name="name" autocomplete="name" maxlength="100" value="${esc(me.name)}"></label><p class="err" role="alert" hidden></p><button class="btn btn-line">Lưu tên</button></form></section>
      <section class="panel"><h2>Số điện thoại</h2><div id="phone"></div></section>
      <section class="panel"><h2>Đổi mật khẩu</h2>
      <form class="form" id="f-pass" novalidate><label>Mật khẩu hiện tại<input name="old" type="password" autocomplete="current-password"></label>
        <label>Mật khẩu mới<input name="password" type="password" autocomplete="new-password"><small>Ít nhất 6 ký tự</small></label>
        <label>Nhập lại mật khẩu mới<input name="password2" type="password" autocomplete="new-password"></label><p class="err" role="alert" hidden></p><button class="btn btn-line">Đổi mật khẩu</button></form></section>
      <section class="panel wide"><h2>Lịch sử đăng nhập</h2>
      <ul class="rows">${ins.map((r) => `<li><span><b class="${r.ok ? '' : 'bad'}">${esc(r.action)}${r.ok ? '' : ' thất bại'}</b><br><small>${esc([r.place, r.device, r.ip].filter(Boolean).join(' · '))}</small></span><span class="r"><small>${when(r.created_at)}</small></span></li>`).join('')}</ul></section></div>`, () => {
      onSubmit($('#f-name'), async (d) => { const r = await api('/api/me', d, 'PATCH'); $('#who').textContent = r.name; toast('Đã lưu tên'); });
      onSubmit($('#f-pass'), async (d) => { await api('/api/me/password', d); $('#f-pass').reset(); toast('Đã đổi mật khẩu'); });
      const box = $('#phone');
      const show = () => {
        box.innerHTML = `<form class="form" novalidate><label>Số mới<input name="phone" type="tel" inputmode="numeric" maxlength="15" placeholder="${esc(me.phone)}"><small>Số đang dùng ${esc(me.phone)}. Mã OTP gửi về số mới.</small></label><p class="err" role="alert" hidden></p><button class="btn btn-line">Đổi số</button></form>`;
        onSubmit($('form', box), async (d) => {
          const send = () => api('/api/me/phone/send', d);
          const s = await send();
          otpForm(box, { phone: s.phone, demo: DEMO, button: 'Đổi số điện thoại', resend: send, back: show,
            verify: async (code) => { const r = await api('/api/me/phone', { ...d, code }); me.phone = r.phone; show(); toast('Đã đổi số điện thoại'); } });
        });
      };
      show();
    }];
  },
};

// ---------------------------------------------------------------- mã QR thẻ voucher: đổi mỗi 60 giây
async function showQr(d) {
  const box = $('#qr'), sec = Number(root.dataset.cardSec);
  let left = 0, last = d.purchases[0]?.id, balance = d.card_balance, busy = false;
  clearInterval(showQr.t);
  const step = async () => {
    if (busy || document.hidden) return;
    busy = true;
    try {
      if (left <= 0) {
        const c = await api('/api/me/card/code', {});
        left = sec;
        box.innerHTML = `<div class="qr">${c.qr_svg}<p class="code">${esc(c.code)}</p><div class="life"><i></i></div><p class="muted">Đưa mã này cho thu ngân. Mã tự đổi sau <b class="num" id="left"></b> giây.</p></div>`;
        if (!step.seen) { box.scrollIntoView({ block: 'center', behavior: 'smooth' }); step.seen = true; }
      }
      $('#left').textContent = left;
      $('.life i', box).style.transform = `scaleX(${left / sec})`;
      if (left % 3 === 0) {
        const now = await api('/api/me/card?brief=1');
        const p = now.purchases[0];
        if (p && p.id !== last) {
          clearInterval(showQr.t);
          done('Đã thanh toán', `${esc(p.merchant)} trừ ${vnd(p.card_amount)}${p.cash_amount ? `, bạn trả thêm ${vnd(p.cash_amount)} tiền mặt` : ''}. Thẻ còn ${vnd(now.card_balance)}.`, goBtn('the-voucher', 'Về thẻ voucher'));
          navigator.vibrate?.(120);
        } else if (now.card_balance !== balance) balance = now.card_balance;
      }
      left -= 1;
    } catch (e) { box.innerHTML = empty(e.message); clearInterval(showQr.t); }
    busy = false;
  };
  await step();
  showQr.t = setInterval(step, 1000);
  cleanup = () => clearInterval(showQr.t);
}

// ---------------------------------------------------------------- bản đồ
const shape = (level, size = 28) => ({
  ok: `<svg width="${size}" height="${size}" viewBox="0 0 28 28"><circle cx="14" cy="14" r="11" fill="#15803d" stroke="#fff" stroke-width="3"/></svg>`,
  high: `<svg width="${size}" height="${size}" viewBox="0 0 28 28"><path d="M14 3 26 25H2Z" fill="#b45309" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>`,
  full: `<svg width="${size}" height="${size}" viewBox="0 0 28 28"><rect x="4" y="4" width="20" height="20" rx="2" fill="#b91c1c" stroke="#fff" stroke-width="3"/></svg>`,
}[level]);
async function map(rows, text) {
  const pts = rows.filter((s) => s.lat != null), el = $('#map');
  try { if (!pts.length) throw 0; await leaflet(); } catch { el?.remove(); return; }      // mất mạng: vẫn còn danh sách bên dưới
  if (!el.isConnected) return;
  const m = window.L.map(el, { scrollWheelZoom: false });
  tiles(m);
  for (const s of pts) {
    window.L.marker([s.lat, s.lng], { icon: window.L.divIcon({ className: 'pin', html: shape(s.level), iconSize: [30, 30] }), title: s.name })
      .addTo(m).bindPopup(`<b>${esc(s.name)}</b><br>${esc(s.full_address || '')}<br>${text(s)}`);
  }
  m.fitBounds(pts.map((s) => [s.lat, s.lng]), { padding: [40, 40], maxZoom: 16 });
  cleanup = () => m.remove();
}

// ---------------------------------------------------------------- chuyển mục
async function open(key, push = true) {
  cleanup?.(); cleanup = null;
  const mine = ++turn;
  tab = key;
  $$('a[data-tab]').forEach((a) => (a.dataset.tab === key ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  menu(false);
  if (push) { history.pushState({}, '', link(key)); scrollTo(0, 0); }
  document.title = `${$(`.side a[data-tab="${key}"]`).textContent.trim()} – PEACE`;
  try {
    const [html, after] = await VIEWS[key]();
    if (mine !== turn) return;             // đã bấm sang mục khác trong lúc chờ
    view.innerHTML = html;
    after?.();
  } catch (e) {
    if (mine === turn) view.innerHTML = `<p class="err">${esc(e.message)}</p><button class="btn btn-line" style="margin-top:14px" data-retry>Thử lại</button>`;
  }
}
function menu(on) {
  $('.side').classList.toggle('open', on);
  $('[data-more]').setAttribute('aria-expanded', on);
}
document.addEventListener('click', async (e) => {
  const a = e.target.closest('a[data-tab]');
  if (a && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); open(a.dataset.tab); return; }
  if (e.target.closest('[data-more]')) return menu(!$('.side').classList.contains('open'));
  if (!e.target.closest('.side')) menu(false);
  if (e.target.closest('[data-retry]')) open(tab, false);
  if (e.target.closest('[data-logout]')) { await api('/api/auth/logout', {}).catch(() => {}); location.href = '/'; }
});
addEventListener('popstate', () => open(location.pathname.slice(BASE.length + 1), false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu(false); });
api('/api/me').then((d) => { $('#who').textContent = d.name; }).catch(() => {});
open(root.dataset.tab, false);
