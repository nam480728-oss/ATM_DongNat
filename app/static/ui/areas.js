// Demo 3D: bản đồ chọn khu. Bấm ghim khu đã có cảnh 3D thì vào khu đó; khu "Sắp có" chỉ để xem.
import { $, esc, leaflet, tiles } from './lib.js';

const areas = JSON.parse($('#areas').textContent), box = $('#map');
const open = Boolean($('.place .acts'));            // còn trạm đang bật thì mới vào được

try {
  await leaflet();
  const L = window.L, map = L.map(box, { scrollWheelZoom: false, zoomSnap: 0.5 });
  tiles(map);
  for (const a of areas) {
    const ready = a.ready && open;
    const m = L.marker([a.lat, a.lng], {
      title: ready ? `Vào ${a.name}` : `${a.name}: sắp có`, alt: a.name, interactive: ready, keyboard: ready, zIndexOffset: ready ? 500 : 0,
      icon: L.divIcon({ className: `spot ${a.side} ${a.ready ? 'on' : ''}`.trim(), iconSize: [26, 26],
        html: `<i></i><span>${esc(a.name)}${a.ready ? '' : '<small>Sắp có</small>'}</span>` }),
    }).addTo(map);
    if (ready) m.on('click', () => { location.href = `/demo-3d/${a.slug}`; });
  }
  const fit = () => map.fitBounds(areas.map((a) => [a.lat, a.lng]), { paddingTopLeft: [34, 40], paddingBottomRight: [box.clientWidth < 520 ? 120 : 150, 40] });
  fit();
  new ResizeObserver(() => { map.invalidateSize(); fit(); }).observe(box);
} catch {
  box.outerHTML = '<p class="map-off">Không tải được bản đồ vì mất mạng. Bạn vẫn chọn khu ở danh sách được.</p>';
}
