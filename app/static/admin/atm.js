// Trang ATM: bản đồ bên trái, chi tiết trạm bên phải, danh sách bên dưới (mất mạng thì còn danh sách).
import { $, api, at, bindForm, count, esc, figures, formDialog, link, loadStations, meter, num, tag, toast, vnd } from './core.js';
import { leaflet, tiles } from '../ui/lib.js';

const LEVEL = { ok: ['Còn trống', 'ok'], high: ['Sắp đầy', 'warn'], full: ['Cần đổ ngay', 'bad'], off: ['Tạm ngưng', ''] };
// ghim khác nhau cả màu lẫn hình: tròn xanh / tam giác cam / vuông đỏ / vòng xám
const SHAPE = {
  ok: '<circle cx="14" cy="14" r="11" fill="#15803d" stroke="#fff" stroke-width="3"/>',
  high: '<path d="M14 3 26 25H2Z" fill="#b45309" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>',
  full: '<rect x="4" y="4" width="20" height="20" rx="2" fill="#b91c1c" stroke="#fff" stroke-width="3"/>',
  off: '<circle cx="14" cy="14" r="9" fill="#fff" stroke="#6b7a71" stroke-width="5"/>',
};
const pin = (k, size = 18) => `<svg class="pin-s" width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true">${SHAPE[k]}</svg>`;
const levelOf = (s) => (s.is_active ? s.level : 'off');
const faults = (s) => [s.funnel_jam && 'Kẹt phễu', s.maintenance && 'Đang bảo trì', s.camera_blocked && 'Camera bị che'].filter(Boolean);
const FILTERS = [['all', 'Tất cả', () => true], ['high', 'Sắp đầy', (s) => s.is_active && s.level !== 'ok'],
  ['error', 'Lỗi', (s) => s.is_active && (faults(s).length || s.security_new)], ['off', 'Tắt', (s) => !s.is_active]];
export function atm(el, { provinces, areas = [] }) {
  el.innerHTML = `<header class="head"><h1>ATM</h1><span class="grow"></span><button class="btn btn-main" data-new>Thêm ATM</button></header>
    <div class="atm-page"><div class="atm-left"><div class="chips" role="group" aria-label="Lọc ATM"></div><div id="map" aria-label="Bản đồ các ATM"></div>
      <p class="legend">${Object.entries(LEVEL).map(([k, [t]]) => `<span>${pin(k)}${t}</span>`).join('')}</p></div>
      <section class="atm-info" aria-live="polite"></section></div>
    <div class="table-wrap"><table><thead><tr><th>Mã</th><th>Tên và địa chỉ</th><th>Mức đầy</th><th>Tình trạng</th><th class="num">Chai hôm nay</th><th class="num">Lon hôm nay</th><th class="num">Tiền hôm nay</th></tr></thead><tbody></tbody></table></div>`;
  const info = $('.atm-info', el), body = $('tbody', el), chips = $('.chips', el);
  let rows = [], filter = 'all', cur = Number(new URLSearchParams(location.search).get('id')) || null, map = null, layer = null, spot = null, editing = false, last = '';
  const sel = () => rows.find((s) => s.id === cur);

  function draw() {
    const pass = FILTERS.find((f) => f[0] === filter)[2], shown = rows.filter(pass);
    chips.innerHTML = FILTERS.map(([k, t, f]) => `<button data-f="${k}" aria-pressed="${k === filter}">${t} <span>${rows.filter(f).length}</span></button>`).join('');
    body.innerHTML = shown.map((s) => `<tr class="click" tabindex="0" data-id="${s.id}" ${s.id === cur ? 'aria-selected="true"' : ''}><td><b class="nowrap">${esc(s.code || s.id)}</b></td>
      <td>${esc(s.name)}<div class="sub">${esc(s.full_address || 'Chưa có địa chỉ')}</div></td><td class="nowrap">${pin(levelOf(s))} ${s.percent}%, ${LEVEL[s.level][0].toLowerCase()}</td>
      <td>${faults(s).map((x) => tag(x, 'bad')).join(' ') || (s.is_active ? (s.user ? 'Đang có người dùng' : 'Bình thường') : 'Tạm ngưng')}${s.security_new ? ` ${tag(`${s.security_new} sự cố mới`, 'bad')}` : ''}</td>
      <td class="num">${num(s.today.bottles)}</td><td class="num">${num(s.today.cans)}</td><td class="num">${vnd(s.today.amount)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Không có ATM nào trong nhóm này</td></tr>';
    if (!layer) return;
    layer.clearLayers();
    for (const s of shown) {
      if (s.lat == null) continue;
      window.L.marker([s.lat, s.lng], { title: `${s.code || ''} ${s.name}`, zIndexOffset: s.id === cur ? 500 : 0,
        icon: window.L.divIcon({ className: `pin ${s.id === cur ? 'on' : ''}`, html: `${pin(levelOf(s), 28)}<span>${esc(s.code || s.id)}</span>`, iconSize: [30, 30] }) })
        .on('click', () => choose(s.id)).addTo(layer);
    }
  }
  function stopEdit() { editing = false; spot?.remove(); spot = null; }
  function choose(id) {
    cur = id; stopEdit();
    history.replaceState(history.state, '', `/admin/atm?id=${id}`);
    draw(); detail();
  }
  function detail() {
    const s = sel();
    if (!s) { info.innerHTML = '<p class="muted">Chọn một ATM trên bản đồ hoặc trong danh sách để xem chi tiết.</p>'; return; }
    const bad = faults(s);
    const mini = (side, t) => `<div><p>Thùng mini ${t}: <b>${num(s.public[side])}</b> / ${num(s.public.capacity)}</p>${meter(s.public[side], s.public.capacity, `Thùng mini ${t}`)}
      <button class="link-b" data-do="empty-public" data-side="${side}">Đã đổ thùng ${t}</button></div>`;
    info.innerHTML = `<header><h2>${esc(s.code || s.id)}</h2>${s.is_active ? tag(bad[0] || (s.online ? 'Đang chạy' : 'Chưa có ai mở'), bad.length ? 'bad' : s.online ? 'ok' : '') : tag('Tạm ngưng')}</header>
      <p>${esc(s.name)}</p><p class="sub">${esc(s.full_address || 'Chưa có địa chỉ')}</p>
      ${bad.length ? `<div class="warn-box"><p><b>${bad.join(', ')}.</b> ${s.funnel_jam ? 'Gỡ vật kẹt trong phễu rồi bấm nút dưới để máy kiểm tra lại.' : ''}</p>${s.funnel_jam ? '<button class="btn btn-line sm" data-do="clear-jam">Đã gỡ kẹt</button>' : ''}</div>` : ''}
      ${s.security_new ? `<p class="warn-box">${num(s.security_new)} sự cố an ninh chưa xem. ${link(`an-ninh?status=new&station=${s.id}`, 'Xem ảnh')}</p>` : ''}
      <div class="fill"><p><b>Đầy ${s.percent}%</b> <span>${num(s.storage_count)} / ${num(s.storage_capacity)} món</span> ${tag(...LEVEL[s.level])}</p>${meter(s.storage_count, s.storage_capacity, 'Thùng chứa chính')}
        <p class="sub">Chai ${num(s.bins.bottle)} · Lon ${num(s.bins.can)} · Khác ${num(s.bins.other)}. Đổ lần cuối: ${s.last_emptied_at ? at(s.last_emptied_at) : 'chưa đổ lần nào'}</p></div>
      <div class="two tight">${mini('left', 'trái')}${mini('right', 'phải')}</div>
      ${figures([['Hôm nay', count(s.today.bottles, s.today.cans)], ['Tiền hôm nay', vnd(s.today.amount)]], 'small')}
      <p>Đang dùng: <b>${esc(s.user || 'không có ai')}</b></p>
      <div class="btn-row"><button class="btn btn-main sm" data-do="empty-storage">Đã đổ thùng chứa</button>
        <button class="btn btn-line sm" data-power>${s.is_active ? 'Tạm ngưng ATM' : 'Mở lại'}</button><button class="btn btn-line sm" data-edit>Sửa thông tin</button>
        ${s.is_active ? `<a class="btn btn-line sm" href="/demo-3d/${esc(s.area || 'my-khe')}?station=${s.id}" target="_blank" rel="noopener">Mở bản 3D</a>` : ''}</div>`;
  }
  function form(s) {
    editing = true;
    info.innerHTML = `<header><h2>${s ? `Sửa ${esc(s.code || s.name)}` : 'Thêm ATM'}</h2></header><form class="edit" novalidate>
      <label>Tên<input name="name" value="${esc(s?.name || '')}" required></label><label>Số nhà, đường<input name="address" value="${esc(s?.address || '')}" required></label>
      <label>Phường, xã<input name="ward" value="${esc(s?.ward || '')}" required></label>
      <label>Tỉnh, thành phố<select name="province">${provinces.map((p) => `<option value="${p.code}" ${p.code === (s?.province || 'DNG') ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <label>Khu trong Demo 3D<select name="area">${areas.map((a) => `<option value="${a.slug}" ${a.slug === (s?.area || 'my-khe') ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
      <div class="two tight"><label>Vĩ độ<input name="lat" inputmode="decimal" value="${s?.lat ?? ''}"></label><label>Kinh độ<input name="lng" inputmode="decimal" value="${s?.lng ?? ''}"></label></div>
      <small>Bấm lên bản đồ để lấy vị trí.</small>
      <label>Sức chứa thùng chính (món)<input name="storage_capacity" type="number" min="10" max="100000" value="${s?.storage_capacity ?? 300}"></label>
      ${s ? '' : '<small>Mã ATM được cấp tự động theo tỉnh và không đổi về sau.</small>'}<p class="err" role="alert" hidden></p>
      <div class="btn-row"><button class="btn btn-main">${s ? 'Lưu' : 'Thêm ATM'}</button><button type="button" class="btn btn-line" data-cancel>Thôi</button></div></form>`;
    bindForm($('form', info), async (d) => {
      const st = await api(s ? `stations/${s.id}` : 'stations', { ...d, lat: d.lat.trim() || null, lng: d.lng.trim() || null, storage_capacity: Number(d.storage_capacity) }, s ? 'PATCH' : 'POST');
      toast(s ? 'Đã lưu' : `Đã thêm ${st.code}`);
      await load(true); choose(st.id);
    });
    $('[name=name]', info).focus();
  }
  async function load(force) {
    const d = await loadStations(true), now = JSON.stringify(d);
    if (!el.isConnected || (now === last && !force)) return;
    last = now; rows = d;
    cur ??= rows[0]?.id ?? null;
    draw();
    if (!editing) detail();
  }
  async function showMap() {
    const box = $('#map', el);
    try { await leaflet(); } catch {
      box.outerHTML = '<p class="note">Không tải được bản đồ vì mất mạng. Danh sách ATM bên dưới vẫn dùng được.</p>'; $('.legend', el).remove(); return;
    }
    if (!box.isConnected) return;
    const L = window.L;
    map = L.map(box).setView([16.06, 108.22], 13);
    tiles(map);
    layer = L.layerGroup().addTo(map);
    map.on('click', (e) => {
      const f = editing && $('form', info);
      if (!f) return;
      f.lat.value = e.latlng.lat.toFixed(6); f.lng.value = e.latlng.lng.toFixed(6);
      if (spot) spot.setLatLng(e.latlng); else spot = L.circleMarker(e.latlng, { radius: 9, color: '#14532d', weight: 3 }).addTo(map);
    });
    const pts = rows.filter((s) => s.lat != null).map((s) => [s.lat, s.lng]);
    if (pts.length) map.fitBounds(pts, { padding: [50, 50], maxZoom: 16 });
    draw();
  }
  chips.addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) { filter = b.dataset.f; draw(); } });
  const pick = (e) => { const r = e.target.closest('[data-id]'); if (r) { choose(Number(r.dataset.id)); info.scrollIntoView({ block: 'nearest' }); } };
  body.addEventListener('click', pick);
  body.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(e); });
  $('[data-new]', el).addEventListener('click', () => { form(null); info.scrollIntoView({ block: 'nearest' }); });
  const run = async (fn, ok) => { try { await fn(); toast(ok); await load(true); } catch (x) { toast(x.message, true); } };
  info.addEventListener('click', (e) => {
    const b = e.target.closest('button'), s = sel();
    if (!b) return;
    if ('cancel' in b.dataset) { stopEdit(); detail(); return; }
    if (!s || editing) return;
    if ('edit' in b.dataset) form(s);
    else if ('power' in b.dataset) {
      if (!s.is_active) run(() => api(`stations/${s.id}`, { is_active: true }, 'PATCH'), `Đã mở lại ${s.code}`);
      else formDialog(`Tạm ngưng ${s.code}?`, '<p>Người dùng sẽ không dùng được ATM này và không thấy nó trên bản đồ, cho tới khi bạn mở lại.</p>', 'Tạm ngưng ATM',
        async () => { await api(`stations/${s.id}`, { is_active: false }, 'PATCH'); toast(`Đã tạm ngưng ${s.code}`); load(true); }, true);
    } else if (b.dataset.do === 'empty-storage') {
      formDialog(`Đã đổ thùng chứa ${s.code}?`, `<p>Số đếm ${num(s.storage_count)} món sẽ về 0. Chỉ bấm khi thùng đã được đổ thật.</p>`, 'Đã đổ',
        async () => { await api(`stations/${s.id}/empty-storage`, {}); toast(`Đã ghi nhận đổ thùng ${s.code}`); load(true); });
    } else if (b.dataset.do) run(() => api(`stations/${s.id}/${b.dataset.do}`, { side: b.dataset.side }), 'Đã ghi nhận');
  });
  load().then(showMap).catch((e) => { info.innerHTML = `<p class="err">${esc(e.message)}</p>`; });
  return { refresh: () => load().catch(() => {}), close: () => map?.remove() };
}
