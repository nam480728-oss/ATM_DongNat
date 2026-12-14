// Bảng "Rác trong tay bạn" (chỉ có ở bản mô phỏng): lấy rác mới, xem rác đang cầm, bỏ lên khay nạp /
// lỗ từ thiện / thùng rác công cộng.
import { ITEM_TYPES } from '../items/itemFactory.js';
import { icon } from './icons.js';
import { itemThumbs } from './itemThumbs.js';

const TARGET_NAME = { intake: 'khay', slot: 'lỗ từ thiện', public: 'thùng rác mini' };
const TIPS = {
  intake: 'Nhập số điện thoại trên màn hình, mở cửa, bấm khay để rút ra rồi bấm chọn rác bên dưới. Đẩy khay vào, đóng cửa là máy tự đếm.',
  slot: 'Đút từng chai, lon qua lỗ tròn bên trái cửa. Không cần số điện thoại trước, màn hình sẽ hỏi lấy voucher hay góp từ thiện.',
  public: 'Rác không phải chai, lon (túi nilon, hộp xốp, giấy) bỏ vào 2 thùng mini gắn hai bên hông trạm.',
};

export function mountHandTray(el, ctx) {
  const T = ctx.trash;
  const types = Object.entries(ITEM_TYPES);
  const btn = ([k, v]) => `<button type="button" class="item-btn" draggable="true" data-type="${k}" title="Bấm hoặc kéo thả vào trạm">
      <span class="thumb"><img data-thumb="${k}" alt="" width="40" height="40" hidden></span><span>${v.name}</span></button>`;

  el.innerHTML = `
    <div class="hand-head">
      <h2>Rác trong tay bạn</h2>
      <button type="button" class="sq" data-collapse aria-label="Thu gọn hoặc mở bảng">${icon('minus')}</button>
    </div>
    <div class="hand-body">
      <div class="target" role="radiogroup" aria-label="Bỏ rác vào đâu">
        <button type="button" data-target="intake" role="radio">Khay nạp</button>
        <button type="button" data-target="slot" role="radio">Lỗ từ thiện</button>
        <button type="button" data-target="public" role="radio">Thùng mini</button>
      </div>
      <p class="tip" id="hand-tip"></p>
      <h3>Chai nhựa, lon</h3>
      <div class="item-grid">${types.filter(([, v]) => v.valid).map(btn).join('')}</div>
      <h3>Rác khác</h3>
      <div class="item-grid">${types.filter(([, v]) => !v.valid).map(btn).join('')}</div>
      <h3>Đang cầm <span id="hold-count">0</span></h3>
      <div id="hold-list" class="hold-list"></div>
      <div class="hold-actions">
        <button type="button" id="take-bad" class="mini line">Lấy vật lạ ra khỏi khay</button>
        <button type="button" id="discard" class="mini line">Bỏ hết vào thùng rác mini</button>
      </div>
      <p class="tip">Trên khay: <b id="tray-count">0</b> món</p>
    </div>`;
  const fold = (on) => { el.classList.toggle('collapsed', on); el.querySelector('[data-collapse]').innerHTML = icon(on ? 'plus' : 'minus'); };
  fold(window.innerWidth <= 760);

  el.querySelector('[data-collapse]').addEventListener('click', () => fold(!el.classList.contains('collapsed')));
  el.addEventListener('click', (e) => {
    const tg = e.target.closest('[data-target]');
    if (tg) { T.setTarget(tg.dataset.target); return; }
    const b = e.target.closest('.item-btn');
    if (b) { T.drop(b.dataset.type); ctx.bridge.ui('activity'); return; }
    const h = e.target.closest('.hold-chip');
    if (h) {
      const it = T.hand.find((x) => String(x.userData.id) === h.dataset.id);
      if (it) T.drop(it);
    }
  });
  el.addEventListener('dragstart', (e) => {
    const b = e.target.closest('.item-btn');
    if (b) e.dataTransfer.setData('text/atm-item', b.dataset.type);
    const h = e.target.closest('.hold-chip');
    if (h) e.dataTransfer.setData('text/atm-hand', h.dataset.id);
  });
  el.querySelector('#take-bad').addEventListener('click', () => T.takeInvalidFromTray());
  el.querySelector('#discard').addEventListener('click', () => T.discardHand());

  const render = () => {
    el.querySelectorAll('[data-target]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.target === T.target)));
    el.querySelector('#hand-tip').textContent = TIPS[T.target];
    el.querySelector('#hold-count').textContent = T.hand.length;
    el.querySelector('#tray-count').textContent = T.tray.length;
    el.querySelector('#hold-list').innerHTML = T.hand.length
      ? T.hand.map((it) => `<button type="button" class="hold-chip" draggable="true" data-id="${it.userData.id}" title="Bấm để bỏ vào ${TARGET_NAME[T.target]}">${ITEM_TYPES[it.userData.type].name}</button>`).join('')
      : '<span class="tip">Chưa cầm gì</span>';
    el.querySelector('#take-bad').disabled = !T.tray.some((it) => !ITEM_TYPES[it.userData.type].valid);
    el.querySelector('#discard').disabled = !T.hand.length;
  };
  T.listeners.push(render);
  render();
  // chụp ảnh nhỏ sau khi cảnh đã chạy
  ctx.afterLoad.push(() => itemThumbs(ctx, (type, src) => {
    const img = el.querySelector(`[data-thumb="${type}"]`);
    img.src = src; img.hidden = false;
  }).catch((e) => console.warn('thumbs', e)));
}
