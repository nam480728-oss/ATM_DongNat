// Các góc nhìn nhanh: camera bay mượt tới vị trí đặt sẵn
import { D } from '../station/dims.js';

export const VIEWS = {
  overview: { label: 'Toàn cảnh', pos: [2.95, 2.2, 5.1], target: [0, 1.3, 0] },
  panel:    { label: 'Màn hình', pos: [D.SCREEN.x + 0.03, 1.48, D.FRONT + 0.56], target: [D.SCREEN.x, 1.38, D.FRONT] },
  door:     { label: 'Khay nạp', pos: [0.35, 1.55, D.FRONT + 1.5], target: [0, 1.25, D.FRONT] },
  sorter:   { label: 'Phân loại', pos: [-1.3, 2.75, 2.75], target: [-0.1, 1.22, 0.3], cut: true },
  belt:     { label: 'Băng chuyền', pos: [1.3, 1.15, 1.5], target: [-0.1, 0.5, 0.3], cut: true },
  back:     { label: 'Mặt sau', pos: [-0.9, 1.35, -D.FRONT - 2.1], target: [0.25, 0.5, -D.FRONT] },
};

export function flyTo(camera, controls, view, duration = 1.1) {
  const v = typeof view === 'string' ? VIEWS[view] : view;
  const gsap = window.gsap;
  // màn hình dọc (điện thoại) hẹp ngang: lùi camera ra để không cắt mất hai bên
  const k = v.exact ? 1 : Math.min(2.3, Math.max(1, 1.15 / camera.aspect));
  const [x, y, z] = v.pos.map((p, i) => v.target[i] + (p - v.target[i]) * k);
  window.ATM?.smoothZoom?.stop();
  gsap.killTweensOf(camera.position);
  gsap.killTweensOf(controls.target);
  gsap.to(camera.position, { x, y, z, duration, ease: 'power2.inOut' });
  gsap.to(controls.target, {
    x: v.target[0], y: v.target[1], z: v.target[2], duration, ease: 'power2.inOut',
    onUpdate: () => controls.update(),
  });
}

export function mountViewButtons(container, camera, controls, ctx) {
  const buttons = {};
  for (const [key, v] of Object.entries(VIEWS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'view-btn';
    b.textContent = v.label;
    b.addEventListener('click', () => {
      Object.values(buttons).forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      flyTo(camera, controls, key);
      if (v.cut) ctx?.cutaway?.set(true);        // nhìn cơ cấu bên trong -> bật cắt vách
      else if (ctx?.cutaway?.on && key !== 'overview') ctx.cutaway.set(false);
    });
    buttons[key] = b;
    container.appendChild(b);
  }
  buttons.overview.classList.add('active');
  // Người dùng tự xoay thì bỏ trạng thái "đang chọn"
  controls.addEventListener('start', () => Object.values(buttons).forEach((x) => x.classList.remove('active')));
  return buttons;
}
