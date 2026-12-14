// Xem tự động: máy tự chạy trọn một lượt (khách vãng lai bỏ 3 món rồi lấy voucher), có chữ giải thích từng bước.
// Chạy trên ATM tạm ở server (app/tour.py): đúng quy trình thật nhưng không ghi gì vào hệ thống.
import { INTAKE_VIEW, SORTER_VIEW } from '../sim/processView.js';
import { icon } from './icons.js';
import { toast } from './toast.js';
import { flyTo } from './viewButtons.js';

const PHONE = '0900000000';
const TRAY_VIEW = { pos: [0.28, 2.3, 1.45], target: [0, 1.05, 0.62] };
const SLIP_VIEW = { pos: [0.62, 1.5, 1.45], target: [0.5, 1.12, 0.4] };
class Stopped extends Error {}

export function setupTour(ctx, bridge) {
  const st = { on: false };
  ctx.tour = st;
  const S = () => ctx.serverState || {};
  const btn = document.getElementById('tour-btn');
  const card = document.createElement('section');
  card.className = 'tour-card';
  card.hidden = true;
  card.setAttribute('aria-live', 'polite');
  document.body.appendChild(card);
  let stopped = false, key = null;

  // ---------------------------------------------------------------- chờ (bấm Dừng thì ngắt ngay)
  async function wait(ms) {
    const end = performance.now() + ms;
    while (performance.now() < end) {
      if (stopped) throw new Stopped();
      await new Promise((r) => setTimeout(r, Math.min(100, Math.max(0, end - performance.now()))));
    }
  }
  async function until(fn, ms = 15000, what = '') {
    const end = performance.now() + ms;
    for (;;) {
      const v = fn();
      if (v) return v;
      if (performance.now() > end) throw new Error(`Quá thời gian chờ ${what}`);
      await wait(60);
    }
  }
  const fly = (view, sec = 1.2) => flyTo(ctx.camera, ctx.controls, view, sec);

  // ---------------------------------------------------------------- bấm trên màn hình ATM như người thật
  const doc = () => {
    const w = ctx.screenIframe.contentWindow;
    return w.location.search.includes(key) ? w.document : null;
  };
  const find = (sel) => { const e = doc()?.querySelector(sel); return e && !e.disabled ? e : null; };
  async function tap(sel, hold = 320) {
    (await until(() => find(sel), 15000, sel)).classList.add('tap');
    await wait(hold);
    (await until(() => find(sel), 15000, sel)).click();
  }
  async function type(digits) { for (const d of digits) await tap(`[data-key="${d}"]`, 130); }

  // ---------------------------------------------------------------- các bước
  const say = (text) => { card.querySelector('.tour-text').textContent = text; };
  const STEPS = [
    ['Đây là trạm PEACE', 'Bỏ chai nhựa, lon nhôm vào, máy tự đếm và trả tiền. Số điện thoại và tiền trong lượt xem này chỉ là ví dụ, không ghi vào hệ thống.', async () => {
      fly('overview', 1.4);
      await wait(7000);
    }],
    ['Nhập số điện thoại', 'Số đã có tài khoản thì vào luôn. Số mới thì tạo tài khoản ngay tại máy, hoặc dùng kiểu vãng lai.', async () => {
      fly('panel');
      await wait(1800);
      await tap('[data-act=start]');
      await wait(700);
      await type(PHONE);
      await wait(400);
      await tap('[data-act=phone_ok]');
      await until(() => find('[data-act=guest]'));
      await wait(2600);
      await tap('[data-act=guest]', 600);
      await until(() => S().user && S().door_locked === false);
    }],
    ['Mở cửa, rút khay', 'Cửa chỉ mở khóa sau khi có người vào máy.', async () => {
      fly('door');
      await wait(1500);
      await until(() => ctx.mech.toggleDoor());
      await wait(1300);
      fly(TRAY_VIEW, 1);
      await until(() => ctx.mech.toggleDrawer());
      await until(() => ctx.mech.drawerOut);
      await wait(900);
    }],
    ['Bỏ chai, lon lên khay', 'Lượt này bỏ 2 chai nhựa và 1 lon nhôm. Mỗi lần bỏ được tối đa 15 món.', async () => {
      for (const t of ['bottle_500', 'can_tall', 'bottle_flat']) { ctx.trash.addToTray(t); await wait(1300); }
      await wait(1200);
    }],
    ['Đẩy khay vào, đóng cửa', 'Đóng cửa là máy bắt đầu quét, không cần bấm nút nào.', async () => {
      await until(() => ctx.mech.toggleDrawer());
      await until(() => !ctx.mech.drawerOut);
      await wait(300);
      fly('door', 1);
      await until(() => ctx.mech.toggleDoor());
      await until(() => S().processing || S().state === 'RESULT', 15000, 'máy quét');
    }],
    ['Máy rung khay rồi quét', 'Khay rung cho các món tách nhau, camera phía trên khoanh từng món và đếm. Có vật không phải chai, lon thì máy trả lại.', async () => {
      ctx.cutaway.set(true);
      fly(INTAKE_VIEW);
      await until(() => S().state === 'RESULT', 60000, 'kết quả quét');
      ctx.cutaway.set(false);
      fly('panel', 1);                                     // quét xong là màn hình báo tiền ngay
      say(`Máy đếm được ${S().pending.bottles} chai, ${S().pending.cans} lon. Số tiền ${money(S().pending.amount)} hiện ngay trên màn hình, không phải chờ phân loại xong.`);
      await wait(5500);
    }],
    ['Phân loại bên trong máy', 'Nắp khay ngả xuống thành máng trượt. Tay gắp thả từng món lên máng, băng chuyền chở qua camera thứ hai, thanh gạt đẩy chai và lon vào đúng thùng.', async () => {
      ctx.cutaway.set(true);
      fly(SORTER_VIEW, 1.4);
      await until(() => !S().sorter?.running, 180000, 'phân loại');
      await wait(1200);
    }],
    ['Chọn cách nhận tiền', 'Có thể cộng vào tài khoản, in voucher, chuyển vào số tài khoản ngân hàng hoặc góp từ thiện. Không chọn thì tiền tự chuyển vào quỹ từ thiện.', async () => {
      ctx.cutaway.set(false);
      fly('panel');
      await until(() => find('[data-act=voucher]'));
      await wait(6500);
    }],
    ['Nhập mã OTP để lấy voucher', 'Mã gửi về số điện thoại, để không ai lấy tiền bằng số của người khác. Góp từ thiện thì không cần mã.', async () => {
      await tap('[data-act=voucher]', 700);
      await until(() => find('[data-act=otp_ok]') || doc()?.querySelector('[data-act=otp_ok]'));
      await wait(2200);
      await type(doc().querySelector('#app').dataset.demo);
      await wait(400);
      await tap('[data-act=otp_ok]');
      await until(() => S().last_payout?.voucher);
    }],
    ['Nhận phiếu voucher', 'Phiếu in ra ở khe dưới màn hình, có mã QR để dùng ở cửa hàng liên kết. Phiếu của lượt xem này không dùng được.', async () => {
      fly(SLIP_VIEW, 1);
      await until(() => ctx.printer.paper, 20000, 'máy in');
      await wait(5500);
      ctx.printer.take();
      await wait(900);
      await tap('[data-act=logout]');
      await until(() => S().state === 'IDLE');
      fly('overview', 1.4);
      await wait(1300);
    }],
  ];
  const money = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';

  function show(i) {
    const [title, text] = STEPS[i];
    document.body.classList.toggle('tour-inside', i === 5 || i === 6);      // chỉ 2 bước này cần bảng camera
    card.hidden = false;
    card.innerHTML = `<p class="tour-n">Bước ${i + 1} / ${STEPS.length}</p><h2>${title}</h2><p class="tour-text">${text}</p>
      <div class="tour-bar"><i style="width:${((i + 1) / STEPS.length) * 100}%"></i></div>
      <button type="button" class="mini line" data-stop>${icon('stop')}Dừng xem</button>`;
  }

  // ---------------------------------------------------------------- bắt đầu / kết thúc
  const connect = (id) => { bridge.switchStation(id); ctx.screenIframe.src = `/screen?station=${id}`; };
  const reload = () => location.replace(`${location.pathname}?station=${window.STATION_ID}`);
  let keep = null;
  function restore() {
    Object.assign(ctx.trash, { jamMode: keep.jam, forceOverlap: keep.overlap });
    ctx.processView.setAuto(keep.auto);
    ctx.trash.clearBins();
    connect(window.STATION_ID);
    fetch(`/api/tour/${key}/stop`, { method: 'POST' }).catch(() => {});
    document.body.classList.remove('touring', 'tour-inside');
    st.on = false;
  }

  async function start() {
    if (st.on) return;
    if (!ctx.stations.idle()) { toast('Hãy kết thúc lượt đang dùng và đóng cửa trạm rồi mới xem tự động', 'warning'); return; }
    btn.disabled = true;
    try {
      const r = await fetch('/api/tour', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ station: window.STATION_ID }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      key = d.key;
    } catch (e) { toast(e.message || 'Không kết nối được máy chủ', 'error'); return; } finally { btn.disabled = false; }

    st.on = true; stopped = false;
    document.body.classList.add('touring');
    ctx.shop?.close(false);
    ctx.player.standAtStation();
    ctx.player.setMode('use');
    ctx.cutaway.set(false);
    keep = { jam: ctx.trash.jamMode, overlap: ctx.trash.forceOverlap, auto: ctx.processView.auto };
    Object.assign(ctx.trash, { jamMode: 'off', forceOverlap: false });
    ctx.trash.setTarget('intake');
    ctx.processView.setAuto(false);
    connect(key);
    const alive = setInterval(() => { if (!document.hidden && S().user) bridge.ui('activity'); }, 5000);    // không để máy hết giờ lúc đang giải thích
    let error = null;
    try {
      for (let i = 0; i < STEPS.length; i++) { show(i); await STEPS[i][2](); }
    } catch (e) { error = e; if (!(e instanceof Stopped)) console.error('tour', e); }
    clearInterval(alive);
    if (error && !ctx.stations.idle()) {          // dừng giữa chừng: cơ cấu đang chạy dở, dựng lại cảnh cho sạch
      card.innerHTML = '<h2>Đang dừng lượt xem</h2><p class="tour-text">Cảnh 3D mở lại trong giây lát.</p>';
      reload();
      return;
    }
    restore();
    if (error) { card.hidden = true; ctx.player.setMode('follow'); if (!(error instanceof Stopped)) toast('Lượt xem bị gián đoạn, vui lòng thử lại', 'error'); return; }
    card.innerHTML = `<h2>Xong một lượt</h2><p class="tour-text">Từ lúc nhập số điện thoại tới lúc có phiếu. Bây giờ bạn có thể tự bỏ chai, lon: đi tới trước trạm rồi bấm phím E, hoặc bấm thẳng vào màn hình.</p>
      <div class="tour-acts"><button type="button" class="mini" data-try>Tự dùng thử</button><button type="button" class="mini line" data-again>Xem lại</button></div>`;
    card.querySelector('[data-try]').focus();
  }

  card.addEventListener('click', (e) => {
    if (e.target.closest('[data-stop]')) { stopped = true; }
    if (e.target.closest('[data-try]')) { card.hidden = true; ctx.player.setMode(ctx.player.touch ? 'free' : 'follow'); }
    if (e.target.closest('[data-again]')) start();
  });
  btn.addEventListener('click', () => start());
  // đang xem: bàn phím không điều khiển nhân vật; Esc = dừng
  window.addEventListener('keydown', (e) => {
    if (!st.on) return;
    if (e.key === 'Escape') stopped = true;
    e.stopImmediatePropagation();
  }, true);

  st.start = start;
  return st;
}
