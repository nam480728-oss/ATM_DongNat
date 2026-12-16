// Nút Ngày / Đêm ở thanh công cụ: ban đêm trời tối có sao, mặt trời thành ánh trăng xanh nhạt, đèn đường, cửa sổ nhà,
// biển hiệu và công trình của khu (đèn LED Cầu Rồng, Cầu Vàng, tượng Quan Âm...) sáng lên, bloom mạnh hơn.
// Lựa chọn lưu trên trình duyệt (localStorage) cho lần mở sau.
import * as THREE from 'three';
import { WM } from '../world.js';
import { AREA, L, VIEW } from '../city/layout.js';
import { NIGHT_MATS } from '../city/areas/common.js';
import { icon } from './icons.js';
import { toast } from './toast.js';

const KEY = 'peace.night';

function nightSky() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, '#02040c'); gr.addColorStop(0.45, '#0a1530'); gr.addColorStop(0.5, '#1b2a4a'); gr.addColorStop(1, '#0b1222');
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 900; i++) {               // sao (chỉ nửa trên bầu trời)
    const y = Math.pow(Math.random(), 1.6) * 240;
    g.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.7})`;
    g.fillRect(Math.random() * 1024, y, Math.random() < 0.1 ? 2 : 1, 1);
  }
  g.fillStyle = '#fdf6e3'; g.beginPath(); g.arc(800, 90, 9, 0, 7); g.fill();     // trăng
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

export function setupNight(ctx) {
  const { scene, sun, renderer } = ctx;
  const hemi = scene.children.find((o) => o.isHemisphereLight);
  const day = {
    bg: scene.background, bgI: scene.backgroundIntensity, env: scene.environment, sunI: sun.intensity, sunC: sun.color.clone(),
    hemiI: hemi?.intensity, hemiS: hemi?.color.clone(), hemiG: hemi?.groundColor.clone(), exp: renderer.toneMappingExposure,
    fog: scene.fog?.color.clone(), lamp: WM.lampGlass.emissiveIntensity,
  };
  let sky = null, darkEnv = null;
  // đèn thật quanh trạm đang dùng (chỉ bật ban đêm): 2 đèn đường hai bên + đèn trước cửa hàng
  const lamps = [];
  for (const [x, z, y, i, d] of [[-3.5, L.WALK.z2 - 0.4, 3.8, 9, 16], [3.5, L.WALK.z2 - 0.4, 3.8, 9, 16], [L.SHOP.x, L.SHOP.z - 1.6, 3.2, 6, 12]]) {
    const p = new THREE.PointLight(0xffd9a0, i, d, 1.6);
    p.position.set(x, y, z);
    p.visible = false;
    scene.add(p);
    lamps.push(p);
  }

  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'tool-btn'; btn.id = 'night-btn';
  document.getElementById('tools')?.append(btn);
  let on = false;

  function apply(v, { quiet = false } = {}) {
    on = v;
    btn.innerHTML = on ? `${icon('sun')} Ban ngày` : `${icon('moon')} Ban đêm`;
    btn.title = on ? 'Chuyển sang ban ngày' : 'Chuyển sang ban đêm';
    btn.setAttribute('aria-pressed', String(on));
    if (on) {
      sky ||= nightSky();
      if (!darkEnv) {
        const pm = new THREE.PMREMGenerator(renderer);
        const s = new THREE.Scene(); s.background = new THREE.Color(0x111a2e);
        darkEnv = pm.fromScene(s, 0).texture;
        pm.dispose();
      }
      scene.background = sky; scene.backgroundIntensity = 1; scene.environment = darkEnv;
      sun.intensity = 0.32; sun.color.setHex(0xa9bfff);
      if (hemi) { hemi.intensity = 0.16; hemi.color.setHex(0x5d6f9c); hemi.groundColor.setHex(0x1b1712); }
      scene.fog?.color.setHex(AREA.nightFog ?? 0x0b1426);
      renderer.toneMappingExposure = 0.95;
      WM.lampGlass.emissiveIntensity = 3.2;
      ctx.fx?.setBloom(0.55, 0.62);
    } else {
      scene.background = day.bg; scene.backgroundIntensity = day.bgI; scene.environment = day.env;
      sun.intensity = day.sunI; sun.color.copy(day.sunC);
      if (hemi) { hemi.intensity = day.hemiI; hemi.color.copy(day.hemiS); hemi.groundColor.copy(day.hemiG); }
      scene.fog?.color.copy(day.fog || new THREE.Color(VIEW.fogColor));
      renderer.toneMappingExposure = day.exp;
      WM.lampGlass.emissiveIntensity = day.lamp;
      ctx.fx?.setBloom(0.08, 0.95);
    }
    for (const m of NIGHT_MATS) m.emissiveIntensity = on ? m.userData.nightIntensity : m.userData.dayIntensity;
    lamps.forEach((p) => { p.visible = on; });
    document.body.classList.toggle('night', on);
    scene.traverse((o) => { if (o.name === 'stationLabel') o.material.color.setHex(on ? 0x7a7a7a : 0xffffff); });
    AREA.night?.(on, ctx);
    for (const fn of ctx.onNight || []) fn(on);
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (_) { /* chế độ riêng tư */ }
    if (!quiet) toast(on ? 'Đã chuyển sang ban đêm' : 'Đã chuyển sang ban ngày', 'info');
  }
  btn.addEventListener('click', () => apply(!on));
  window.addEventListener('peace:lang', () => apply(on, { quiet: true }));
  let saved = false;
  try { saved = localStorage.getItem(KEY) === '1'; } catch (_) { /* không có localStorage */ }
  apply(saved, { quiet: true });
  return { get on() { return on; }, set: (v) => apply(!!v) };
}
