// Khu Chùa Linh Ứng (bán đảo Sơn Trà): 3 trạm trên quảng trường lát đá trước tượng Quan Âm (cao 67 m, đài sen
// đường kính 35 m, quay mặt ra biển). Không có xe: trước mặt trạm là quảng trường, ki-ốt PEACE Mart đứng bên phải.
// Sau tượng là các điện chùa (mặt bằng từ OpenStreetMap), xa hơn là núi Sơn Trà; phía trước là vịnh Đà Nẵng.
import * as THREE from 'three';
import { KIOSK, attribution, forest, layout, nightMat, noise2, shadeTree, skyline, terrain } from './common.js';
import { buildSea } from './myKhe.js';
import { buildOsm, drawOsmMinimap, loadOsm } from '../osm.js';
import { mesh } from '../../world.js';
import { pavingTexture } from '../../station/textures.js';

const L = layout({
  ROAD: { z1: 3.95, z2: 10.95, cars: false },
  SHOP: { x: 18, z: 14.2, ...KIOSK },
  LAMPS_WALK: [-17.5, -3.5, 3.5, 30],
  LAMPS_OPP: [-17.5, 3.5, 32],
  PLANTERS: [[-11, -2.3], [11, -2.3]],
  BENCHES: [[-24, 9, -Math.PI / 2], [-24, 5, -Math.PI / 2]],
  CROSSWALK: false,
  ROW: false,
  PAVE_COLOR: 0xf1ece2,
});
const ST = { x: 1.3, z: -34.5 };     // tâm tượng (OSM "Quan Âm")
const PLAT_R = 24, STEP_R = 26.5, PLAT_Y = 1.5, LOTUS_R = 17.5;
const SEA_Y = -72;
const TREES = [[-26, -6], [26, -6], [-36, -22], [38, -24], [-34, -46], [36, -48], [-46, 4], [46, 6], [-30, 20], [30, 22]];
let osm = null, statueMat = null;
const n2 = noise2(7);

/** Mặt đất: cao nguyên quanh chùa (y = 0), dốc xuống biển phía trước (+z), núi Sơn Trà phía sau (-z) */
function ground(x, z) {
  const r = Math.hypot(x / 1.4, z + 40);
  const plateau = THREE.MathUtils.smoothstep(r, 95, 150);
  let y = 0;
  y -= 78 * THREE.MathUtils.smoothstep(z, 40, 230) * (1 - THREE.MathUtils.smoothstep(-z, 200, 600));
  y -= 46 * THREE.MathUtils.smoothstep(Math.abs(x), 190, 460) * THREE.MathUtils.smoothstep(z, -150, 50);
  y += 330 * THREE.MathUtils.smoothstep(-z, 240, 1500) + 120 * n2(x / 300, z / 300, 3) * THREE.MathUtils.smoothstep(-z, 260, 900);
  y += (n2(x / 60, z / 60, 4) - 0.5) * 18 * plateau;
  return y * plateau;
}

/** Mặt đất để dựng lưới: chỗ bằng phẳng hạ 0,25 m xuống dưới vỉa hè / quảng trường lát đá (không chồng lấn hình) */
const low = (x, z) => { const y = ground(x, z); return Math.abs(y) > 0.02 ? y : -0.25; };

// ---------------------------------------------------------------- tượng Quan Âm + đài sen
function buildStatue(city) {
  statueMat = nightMat(new THREE.MeshStandardMaterial({ color: 0xf4f2ed, roughness: 0.55, emissive: 0xfff6e6, emissiveIntensity: 0 }), 0.22);
  const stone = new THREE.MeshStandardMaterial({ color: 0xd8d4cb, roughness: 0.8 });
  const g = new THREE.Group();
  g.position.set(ST.x, 0, ST.z);
  // nền tròn có bậc
  for (let k = 0; k < 3; k++) g.add(mesh(new THREE.CylinderGeometry(STEP_R - k * 0.85, STEP_R - k * 0.85, PLAT_Y * (k + 1) / 3, 64), stone, 0, PLAT_Y * (k + 1) / 6, 0));
  g.add(mesh(new THREE.CylinderGeometry(PLAT_R, PLAT_R, PLAT_Y, 64), stone, 0, PLAT_Y / 2, 0));
  // đài sen: bệ trụ + 2 tầng cánh sen + mặt đài
  g.add(mesh(new THREE.CylinderGeometry(LOTUS_R - 1.5, LOTUS_R, 3, 48), statueMat, 0, PLAT_Y + 1.5, 0));
  const petal = new THREE.SphereGeometry(1, 12, 10);
  for (const [n, r, y, tilt, sx, sy] of [[22, LOTUS_R - 0.5, PLAT_Y + 4.2, 1.0, 2.7, 4.2], [18, LOTUS_R - 4.3, PLAT_Y + 6.4, 0.55, 2.5, 4.4]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const p = mesh(petal, statueMat, Math.sin(a) * r, y, Math.cos(a) * r);
      p.scale.set(sx, sy, 0.9);
      p.rotation.set(tilt, a, 0, 'YXZ');
      g.add(p);
    }
  }
  g.add(mesh(new THREE.CylinderGeometry(11.5, 12.5, 1.6, 48), statueMat, 0, PLAT_Y + 7.6, 0));
  const base = PLAT_Y + 8.4;           // chân tượng; đỉnh tượng ~ 67 m so với nền
  // thân áo: tiện tròn theo mặt cắt, dẹt trước sau
  const prof = [[0, 0], [7.2, 0], [7.6, 1], [7.0, 3.5], [6.4, 10], [5.9, 18], [5.7, 24], [6.0, 30], [6.6, 36], [6.9, 39.6], [5.6, 41.6], [2.7, 43], [2.3, 44.2], [0, 44.4]]
    .map(([r, y]) => new THREE.Vector2(r, base + y));
  const robe = mesh(new THREE.LatheGeometry(prof, 48), statueMat);
  robe.scale.z = 0.78; g.add(robe);
  const sash = mesh(new THREE.TorusGeometry(5.85, 0.35, 8, 48), statueMat, 0, base + 22, 0);     // dải thắt lưng
  sash.rotation.x = Math.PI / 2; sash.scale.set(1, 0.78, 1); g.add(sash);
  // đầu, khăn trùm phủ sau gáy, búi tóc + vương miện
  const headY = base + 47.6;
  const head = mesh(new THREE.SphereGeometry(3.4, 24, 18), statueMat, 0, headY, 0.4); head.scale.set(1, 1.18, 1); g.add(head);
  g.add(mesh(new THREE.CylinderGeometry(3.8, 6.8, 9, 32, 1, true, Math.PI / 2, Math.PI), statueMat, 0, headY - 4, -0.3));
  const hood = mesh(new THREE.SphereGeometry(3.9, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), statueMat, 0, headY + 0.4, -0.2); hood.scale.set(1, 1.15, 1); g.add(hood);
  g.add(mesh(new THREE.SphereGeometry(1.7, 16, 12), statueMat, 0, headY + 4.4, 0));
  const crown = mesh(new THREE.TorusGeometry(2.6, 0.45, 8, 32), statueMat, 0, headY + 3.2, 0.2); crown.rotation.x = Math.PI / 2 - 0.15; g.add(crown);
  // hai tay trước ngực: tay trái (phía +x) cầm bình cam lộ, tay phải giơ bắt ấn; ống tay áo rủ
  const arm = (a, b, r) => {
    const d = new THREE.Vector3().subVectors(b, a);
    const m = mesh(new THREE.CapsuleGeometry(r, d.length(), 6, 12), statueMat);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    g.add(m);
    return m;
  };
  arm(new THREE.Vector3(5.6, base + 35, 1.2), new THREE.Vector3(1.8, base + 36.6, 5.0), 1.25);
  arm(new THREE.Vector3(-5.6, base + 34, 1.2), new THREE.Vector3(-2.6, base + 38.4, 4.6), 1.25);
  for (const s of [1, -1]) {               // ống tay áo rộng rủ xuống hai bên thân
    const sl = mesh(new THREE.CapsuleGeometry(1.7, 9, 6, 14), statueMat, s * 5.9, base + 29.5, 1.6);
    sl.scale.set(0.75, 1, 1.5); sl.rotation.z = s * 0.06; g.add(sl);
  }
  for (let k = -3; k <= 3; k++) {          // nếp áo dọc phía trước
    const f = mesh(new THREE.CylinderGeometry(0.28, 0.5, 30, 6), statueMat, k * 1.25, base + 15, 5.1 - Math.abs(k) * 0.28);
    f.rotation.x = -0.03; g.add(f);
  }
  g.add(mesh(new THREE.SphereGeometry(1.05, 12, 10), statueMat, -2.5, base + 39.4, 4.9));          // bàn tay phải
  const vase = mesh(new THREE.LatheGeometry([[0, 0], [0.7, 0], [1.1, 0.8], [0.9, 1.9], [0.35, 2.6], [0.45, 3.3], [0, 3.3]].map(([r, y]) => new THREE.Vector2(r, y)), 20), statueMat, 1.6, base + 37.2, 5.6);
  g.add(vase);
  // lư hương đồng trước tượng
  const bronze = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.45, metalness: 0.7 });
  g.add(mesh(new THREE.CylinderGeometry(1.1, 0.8, 1.2, 20), bronze, 0, PLAT_Y + 0.9, PLAT_R - 3));
  for (let k = 0; k < 3; k++) { const a = k * 2.094; g.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.6, 6), bronze, Math.sin(a) * 0.7, PLAT_Y + 0.3, PLAT_R - 3 + Math.cos(a) * 0.7)); }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  city.add(g);
}

/** Đèn lồng đỏ treo hai bên lối lên tượng */
function buildLanterns(decor) {
  const red = nightMat(new THREE.MeshStandardMaterial({ color: 0xc81e1e, emissive: 0xff4a2a, emissiveIntensity: 0.05, roughness: 0.6 }), 1.6);
  const wood = new THREE.MeshStandardMaterial({ color: 0x5b3a1e, roughness: 0.8 });
  for (const x of [-12, -6, 6, 12]) {
    for (const z of [-5.2]) {
      decor.add(mesh(new THREE.CylinderGeometry(0.07, 0.09, 3, 8), wood, x, 1.5, z));
      decor.add(mesh(new THREE.BoxGeometry(0.9, 0.06, 0.06), wood, x + 0.4, 3, z));
      const l = mesh(new THREE.SphereGeometry(0.32, 12, 10), red, x + 0.8, 2.55, z); l.scale.y = 1.25; decor.add(l);
    }
  }
  return red;
}

export default {
  slug: 'linh-ung',
  L,
  mapLabel: 'Tượng Quan Âm',
  mapGround: '#9fbf86',
  view: { fog: [250, 4200], fogColor: 0xdbe8f2, far: 4500, clampX: 70, clampZ: [-60, 30], clampY: 14 },
  bounds: { x1: -58, x2: 58, z1: -58, z2: 26 },
  nightFog: 0x0b1424,

  async load() {
    osm = await loadOsm('linh-ung');
    attribution(osm.attribution);
  },

  build(ctx, { city, decor }) {
    // mặt đất + rừng
    city.add(terrain({ cx: 0, cz: -300, w: 2400, d: 2600, seg: 150, h: low,
      color: (x, z, y, c) => {
        const r = Math.hypot(x / 1.4, z + 40);
        if (r < 95) return c.setHex(0x8bb170);
        return c.setHex(y < SEA_Y + 3 ? 0xc9b98f : 0x3f6e35).offsetHSL(0, 0, (n2(x / 40, z / 40, 2) - 0.5) * 0.08);
      } }));
    const trees = [];
    for (let i = 0; i < 9000 && trees.length < 5200; i++) {
      const d = Math.pow(Math.random(), 1.6), a = Math.random() * Math.PI * 2;      // dày ở gần, thưa dần ra xa
      const x = Math.cos(a) * (110 + d * 1100) * 1.2, z = -40 + Math.sin(a) * (110 + d * 1100);
      const r = Math.hypot(x / 1.4, z + 40);
      const y = ground(x, z);
      if (r < 120 || y < SEA_Y + 3 || z > 900 || (z > -10 && Math.abs(x) < 260 && y > -40)) continue;   // chừa tầm nhìn ra biển
      trees.push([x, y - 0.6, z, 1.3 + Math.random() * 1.2 + d * 2.5]);
    }
    city.add(forest(trees, { cone: false, color: 0x3b7a34 }));
    // vịnh Đà Nẵng + thành phố bên kia vịnh
    const sea = buildSea({ shoreZ: 4000, y: SEA_Y, width: 9000, depth: 9000, color: 0x2587a8, foam: false, waves: 2.5 });
    city.add(sea.sea);
    const far = { buildings: skyline([], { x1: -3200, x2: 400, z1: 2300, z2: 2900, n: 150, h: [20, 140], size: [25, 60], seed: 11 }), roads: [], water: [], green: [] };
    city.add(buildOsm(far, { y: () => SEA_Y }).group);
    // quảng trường lát đá sau lưng trạm (tới chân tượng)
    const tex = pavingTexture(); tex.repeat.set(50, 24);
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(120, 58), new THREE.MeshStandardMaterial({ map: tex, color: L.PAVE_COLOR, roughness: 0.9 }));
    plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, 0.004, -2.9 - 29); plaza.receiveShadow = true;
    city.add(plaza);
    // chùa (OSM)
    city.add(buildOsm(osm, { y: low, keep: ([, , r]) => !(Math.hypot(r[0] - ST.x, r[1] - ST.z) < STEP_R + 2) }).group);

    buildStatue(city);
    buildLanterns(decor);
    for (const [i, [x, z]] of TREES.entries()) decor.add(shadeTree(x, z, { h: 4.5 + (i % 3) * 0.6, r: 1.8, v: i + 2 }));

    return {
      update(dt, t) { sea.update(t); },
      crowd: {
        walkLanes: [
          { z: 2.6, x1: -50, x2: 50, count: 2, spread: 0.3 },
          { z: 6.5, x1: -50, x2: 50, count: 3, spread: 1.5 },
          { z: 11.5, x1: -50, x2: 50, count: 2, spread: 0.6 },
          { z: -5, x1: -45, x2: 45, count: 2, spread: 0.8 },
        ],
        standers: [[-6, 0.2], [-2, -0.1], [4, 0.15], [9, -0.2], [-12, 0.4]].map(([x, r], i) => ({ x: ST.x + x, z: ST.z + STEP_R + 1.2 + (i % 2) * 0.8, y: 0, rot: Math.PI + r })),
      },
    };
  },

  /** Nền tròn quanh tượng cao 1,5 m, có bậc lên */
  groundY(x, z) {
    const r = Math.hypot(x - ST.x, z - ST.z);
    if (r > STEP_R) return null;
    return r <= PLAT_R ? PLAT_Y : PLAT_Y * (STEP_R - r) / (STEP_R - PLAT_R);
  },
  blocked(x, z) { return Math.hypot(x - ST.x, z - ST.z) < LOTUS_R + 0.6; },

  colliders(box) {
    for (const [x, z] of TREES) box(x - 0.3, z - 0.3, x + 0.3, z + 0.3);
    box(ST.x - 1.2, ST.z + PLAT_R - 4.2, ST.x + 1.2, ST.z + PLAT_R - 1.8);            // lư hương
    for (const x of [-12, -6, 6, 12]) box(x - 0.15, -5.35, x + 0.15, -5.05);           // cột đèn lồng
  },

  litterSpot() {
    if (Math.random() > 0.4) return null;
    return { x: (Math.random() - 0.5) * 80, z: Math.random() < 0.5 ? -4.5 - Math.random() * 3 : 5 + Math.random() * 8 };
  },

  minimap(d) {
    d.rect(-60, -58, 60, L.WALK.z1, '#e7e1d6');
    drawOsmMinimap(d, osm);
    d.g.fillStyle = '#d6d3d1'; d.g.beginPath(); d.g.arc(d.sx(ST.x), d.sz(ST.z), STEP_R * d.scale, 0, 7); d.g.fill();
    d.g.fillStyle = '#f8fafc'; d.g.beginPath(); d.g.arc(d.sx(ST.x), d.sz(ST.z), LOTUS_R * d.scale, 0, 7); d.g.fill();
  },

};
