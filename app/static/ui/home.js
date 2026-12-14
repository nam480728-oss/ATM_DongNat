// Trang chủ: danh sách trạm đang bật và mức đầy (API công khai /api/stations).
import { $, esc, levelText } from './lib.js';

const box = $('#stations');
fetch('/api/stations').then((r) => (r.ok ? r.json() : Promise.reject())).then((rows) => {
  box.innerHTML = rows.slice(0, 4).map((s) => `<li class="lv-${s.level}"><span><b>${esc(s.code || s.name)}</b><small>${esc(s.full_address || s.name)}</small></span>
    <span class="lv">${levelText(s)}<i><u style="width:${s.percent}%"></u></i></span></li>`).join('') || '<li class="muted">Chưa có trạm nào đang bật.</li>';
}).catch(() => { box.innerHTML = '<li class="muted">Chưa tải được danh sách trạm.</li>'; });
