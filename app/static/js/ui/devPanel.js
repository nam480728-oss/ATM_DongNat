// Panel Dev (ẩn, bật/tắt bằng phím ~): công cụ thử các kịch bản đặc biệt của bản mô phỏng
import { toast } from './toast.js';

export function mountDevPanel(ctx) {
  const el = document.createElement('aside');
  el.className = 'dev hidden';
  el.setAttribute('aria-label', 'Công cụ Dev');
  el.innerHTML = `
    <div class="dev-head"><b>Công cụ thử</b><span class="muted">phím ~ để ẩn</span></div>
    <small class="muted">Nhận diện trong bản 3D luôn là giả lập, không dùng model.</small>
    <label><input type="checkbox" id="dev-overlap"> Ép lỗi vật đè nhau sau khi rung khay</label>
    <label>Kẹt phễu mỗi mẻ <select id="dev-jam" aria-label="Kẹt phễu mỗi mẻ"><option value="auto">1–2 vật kẹt, phễu mở dần thì lọt</option>
      <option value="off">Không kẹt</option><option value="hard">1–2 vật kẹt cứng (phải gỡ)</option></select></label>
    <label><input type="checkbox" id="dev-fx" checked> Đồ họa cao (SSAO, bloom, SMAA)</label>
    <label><input type="checkbox" id="dev-fast"> Tua nhanh hoạt ảnh ×3</label>
    <label><input type="checkbox" id="dev-autocam" checked> Tự đưa camera vào trong khi xử lý</label>
    <button id="dev-full" class="mini">Ép kho đầy</button>
    <fieldset>
      <legend>Camera giám sát (giả lập phá phách)</legend>
      <div class="dev-row">
        <button id="dev-kick" class="mini line">Đá vào trạm</button>
        <button id="dev-pry" class="mini line">Cạy cửa 3 lần</button>
        <button id="dev-cover" class="mini line">Che camera</button>
      </div>
      <small class="muted">Bỏ rác lạ 3 lần / phiên cũng tự báo. Bấm dồn dập ≥ 5 lần vào vỏ trạm = va đập.</small>
    </fieldset>
    <small id="dev-fps" class="muted"></small>
    <div class="dev-row">
      <select id="dev-cam" aria-label="Camera"><option value="tray">Camera khay</option><option value="belt">Camera băng chuyền</option><option value="security">Camera giám sát</option></select>
      <button id="dev-snap" class="mini line">Xem ảnh gần nhất</button>
    </div>
    <a href="/admin" target="_blank" rel="noopener" class="mini line">Mở trang Admin</a>
    <div id="dev-snapview" class="snapview hidden"><canvas width="640" height="480"></canvas></div>`;
  document.body.appendChild(el);

  window.addEventListener('keydown', (e) => {
    if (e.key === '`' || e.key === '~') el.classList.toggle('hidden');
  });
  el.querySelector('#dev-kick').addEventListener('click', () => ctx.security?.kick());
  el.querySelector('#dev-pry').addEventListener('click', () => ctx.security?.pry(3));
  const coverBtn = el.querySelector('#dev-cover');
  coverBtn.addEventListener('click', () => {
    const on = !ctx.security?.covered;
    ctx.security?.cover(on);
    coverBtn.textContent = on ? 'Bỏ che camera' : 'Che camera';
    if (on) toast('Đang che camera, sau 5 giây trạm sẽ báo admin', 'info');
  });
  setInterval(() => {
    const i = ctx.renderer.info.render;
    el.querySelector('#dev-fps').textContent = `${ctx.fps || '…'} FPS · ${i.calls} lệnh vẽ · ${(i.triangles / 1000).toFixed(0)}k tam giác · đồ họa ${ctx.quality?.level || ''}`;
  }, 1000);
  el.querySelector('#dev-overlap').addEventListener('change', (e) => { ctx.trash.forceOverlap = e.target.checked; });
  el.querySelector('#dev-jam').addEventListener('change', (e) => { ctx.trash.jamMode = e.target.value; });
  el.querySelector('#dev-fx').addEventListener('change', (e) => { if (ctx.fx) ctx.fx.enabled = e.target.checked; });
  el.querySelector('#dev-fast').addEventListener('change', (e) => { window.gsap.globalTimeline.timeScale(e.target.checked ? 3 : 1); });
  el.querySelector('#dev-autocam').addEventListener('change', (e) => ctx.processView.setAuto(e.target.checked));
  el.querySelector('#dev-full').addEventListener('click', async () => {
    const r = await fetch('/api/dev/fill-storage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ station: window.STATION_ID || 1 }) });
    toast(r.ok ? 'Đã ép kho đầy. Vào trang Admin, mục ATM, bấm Đã đổ để làm trống' : 'Không thực hiện được', r.ok ? 'warning' : 'error');
  });
  el.querySelector('#dev-snap').addEventListener('click', () => {
    const cap = ctx.lastCapture?.[el.querySelector('#dev-cam').value];
    const box = el.querySelector('#dev-snapview');
    if (!cap) { toast('Camera này chưa chụp ảnh nào', 'info'); return; }
    box.classList.remove('hidden');
    const c = box.querySelector('canvas');
    const g = c.getContext('2d');
    const img = new Image();
    img.onload = () => {
      c.width = img.width; c.height = img.height;   // ảnh camera (canvas co theo CSS)
      g.drawImage(img, 0, 0);
      g.lineWidth = Math.max(2, img.width / 320); g.font = `bold ${Math.round(img.width / 50)}px sans-serif`;
      for (const h of cap.hints) {
        const [x1, y1, x2, y2] = h.bbox;
        g.strokeStyle = h.overlapped ? '#f59e0b' : '#22c55e';
        g.strokeRect(x1, y1, x2 - x1, y2 - y1);
        g.fillStyle = g.strokeStyle;
        g.fillText(h.label, x1 + 4, y1 + 18);
      }
    };
    img.src = cap.image;
  });
}
