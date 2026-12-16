// Khu Ngũ Hành Sơn: 3 trạm trên vỉa hè đường Huyền Trân Công Chúa, ngay chân núi Thủy Sơn. Sau lưng trạm là sân
// lát đá, cổng tam quan và bậc đá lên chùa Tam Thai (đường bậc theo OpenStreetMap), núi đá cẩm thạch phía sau.
// Bên kia đường là dãy cửa hàng đá mỹ nghệ Non Nước (tượng đá bày trên vỉa hè) và ki-ốt PEACE Mart.
import * as THREE from 'three';
import { KIOSK, attribution, buildRow, forest, layout, noise2, shadeTree, terrain } from './common.js';
import { buildOsm, drawOsmMinimap, loadOsm } from '../osm.js';
import { mesh } from '../../world.js';
import { pavingTexture } from '../../station/textures.js';

const L = layout({
  SHOP: { x: 0, z: 14.2, ...KIOSK },
  LAMPS_WALK: [-24.5, -10.5, -3.5, 3.5, 10.5, 24.5],
  LAMPS_OPP: [-24.5, -10.5, 10.5, 24.5],
  BENCHES: [[-8, -2.2, Math.PI], [8, -2.2, Math.PI], [26, -2.2, Math.PI]],
  PLANTERS: [[-28, -2.3], [16, -2.3]],
  ROW: false,
});
const FOOT_Z = -44;                       // chân núi (hết sân lát đá)
const GATE = { x: -17, z: -36, w: 13 };
// các khối núi: [x, z, bán kính x, bán kính z, cao] – Thủy Sơn (3 đỉnh Thượng, Trung, Hạ Thai) + Mộc Sơn phía trước
const MASS = [[40, -222, 125, 100, 106], [-52, -150, 72, 62, 72], [122, -150, 72, 58, 78], [2, -120, 50, 40, 46], [44, 262, 48, 40, 38]];
const TREES = [[-40, -12], [-30, -26], [6, -18], [22, -30], [36, -14], [50, -28], [-50, -30], [56, -8]];
const n2 = noise2(3);
let osm = null, rowBoxes = [], statueBoxes = [];

/** Độ cao núi đá: các khối dốc đứng (mũ 1,6) + nhiễu sườn đá; bằng 0 ở vùng phố gần trạm */
function ground(x, z) {
  let h = 0;
  for (const [cx, cz, rx, rz, hh] of MASS) {
    const d = ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2;
    h = Math.max(h, hh * Math.exp(-(d ** 1.6)));
  }
  h += (n2(x / 24, z / 24, 4) - 0.45) * 22 * Math.min(1, h / 18);
  const nearBack = THREE.MathUtils.smoothstep(-z, -FOOT_Z, -FOOT_Z + 14);       // phía sau trạm
  const nearFront = THREE.MathUtils.smoothstep(z, 40, 120);                       // Mộc Sơn phía trước, sau dãy nhà
  return Math.max(0, h) * Math.max(nearBack, nearFront);
}

/** Mặt đất để dựng lưới: chỗ bằng phẳng hạ 0,25 m xuống dưới vỉa hè / quảng trường lát đá (không chồng lấn hình) */
const low = (x, z) => { const y = ground(x, z); return Math.abs(y) > 0.02 ? y : -0.25; };

function buildGate(decor) {
  const stone = new THREE.MeshStandardMaterial({ color: 0xcfc7b6, roughness: 0.75 });
  const tile = new THREE.MeshStandardMaterial({ color: 0x9c3d1c, roughness: 0.7 });
  const red = new THREE.MeshStandardMaterial({ color: 0x8b1e1e, roughness: 0.6 });
  const { x, z, w } = GATE;
  const cols = [-w / 2, -w / 6 - 0.6, w / 6 + 0.6, w / 2];
  for (const cx of cols) decor.add(mesh(new THREE.BoxGeometry(0.9, 5.2, 0.9), stone, x + cx, 2.6, z));
  decor.add(mesh(new THREE.BoxGeometry(w + 1, 0.6, 1.1), red, x, 5.3, z));
  // mái ngói 3 gian: gian giữa cao hơn, đầu đao cong
  for (const [cx, ww, y] of [[0, w / 3 + 1.2, 6.4], [-w / 3 - 0.3, w / 3 - 0.5, 5.8], [w / 3 + 0.3, w / 3 - 0.5, 5.8]]) {
    const r = mesh(new THREE.ConeGeometry(1, 1, 4, 1), tile, x + cx, y + 0.5, z);
    r.scale.set(ww * 0.75, 1.3, 1.7); r.rotation.y = Math.PI / 4; decor.add(r);
    for (const s of [-1, 1]) { const tip = mesh(new THREE.ConeGeometry(0.16, 0.9, 6), tile, x + cx + s * ww * 0.55, y + 0.4, z); tip.rotation.z = -s * 0.9; decor.add(tip); }
  }
  // bảng chữ trên cổng
  decor.add(mesh(new THREE.BoxGeometry(3.2, 0.9, 0.12), new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.5 }), x, 4.35, z + 0.5));
}

/** Tượng đá cẩm thạch bày trước cửa hàng đá mỹ nghệ (sư tử, tượng Phật, bình, Quan Âm nhỏ) */
function buildStatues(decor) {
  const marble = new THREE.MeshStandardMaterial({ color: 0xf1eee7, roughness: 0.45 });
  const grey = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.5 });
  const boxes = [];
  const lamp = new Set(L.LAMPS_OPP);
  let i = 0;
  for (let x = -54; x <= 54; x += 3.4) {
    if (Math.abs(x - L.SHOP.x) < L.SHOP.w / 2 + 2.5 || [...lamp].some((lx) => Math.abs(x - lx) < 1.2)) continue;
    const z = L.OPP.z2 - 0.55, k = i++ % 4;
    const g = new THREE.Group();
    g.add(mesh(new THREE.BoxGeometry(0.8, 0.35, 0.8), grey, 0, 0.175, 0));
    if (k === 0) {            // sư tử đá
      g.add(mesh(new THREE.BoxGeometry(0.5, 0.55, 0.7), marble, 0, 0.62, 0));
      g.add(mesh(new THREE.SphereGeometry(0.28, 12, 10), marble, 0, 1.05, -0.18));
    } else if (k === 1) {     // tượng Phật ngồi
      g.add(mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.3, 14), marble, 0, 0.5, 0));
      g.add(mesh(new THREE.ConeGeometry(0.32, 0.8, 14), marble, 0, 1.02, 0));
      g.add(mesh(new THREE.SphereGeometry(0.17, 12, 10), marble, 0, 1.5, 0));
    } else if (k === 2) {     // bình hoa đá
      g.add(mesh(new THREE.LatheGeometry([[0, 0], [0.2, 0], [0.34, 0.3], [0.3, 0.75], [0.14, 1.0], [0.2, 1.15], [0, 1.15]].map(([r, y]) => new THREE.Vector2(r, y)), 16), marble, 0, 0.35, 0));
    } else {                  // Quan Âm đứng
      g.add(mesh(new THREE.LatheGeometry([[0, 0], [0.3, 0], [0.24, 0.6], [0.2, 1.1], [0.24, 1.3], [0.1, 1.42], [0, 1.42]].map(([r, y]) => new THREE.Vector2(r, y)), 16), marble, 0, 0.35, 0));
      g.add(mesh(new THREE.SphereGeometry(0.12, 10, 8), marble, 0, 1.88, 0));
    }
    g.position.set(x, 0, z); g.rotation.y = Math.PI;
    decor.add(g);
    boxes.push([x - 0.45, z - 0.45, x + 0.45, z + 0.45]);
  }
  return boxes;
}

export default {
  slug: 'ngu-hanh-son',
  L,
  mapLabel: 'Núi Thủy Sơn',
  mapGround: '#cfc8b5',
  view: { fog: [90, 1300], fogColor: 0xdde8ef, far: 1700, clampX: 70, clampZ: [-48, 24], clampY: 10 },
  bounds: { x1: -58, x2: 58, z1: FOOT_Z - 2, z2: L.SHOP.z + L.SHOP.d },
  nightFog: 0x0b1322,

  async load() {
    osm = await loadOsm('ngu-hanh-son');
    attribution(osm.attribution);
  },

  build(ctx, { city, decor }) {
    const H = L.HALF;
    // núi đá + đất xung quanh (tô màu: đá cẩm thạch ở sườn dốc, cây bụi ở chỗ thoải)
    city.add(terrain({ cx: 20, cz: 0, w: 1400, d: 1400, seg: 220, h: low,
      color: (x, z, y, c) => {
        if (y < 0.5) return c.setHex(0xb9b19c);
        const s = Math.abs(ground(x + 2, z) - ground(x - 2, z)) + Math.abs(ground(x, z + 2) - ground(x, z - 2));
        const veg = n2(x / 18, z / 18, 3);                 // mảng cây bám trên vách đá
        return s > 4.5 && veg < 0.55 ? c.setHex(0x86827a).offsetHSL(0, 0, (n2(x / 7, z / 7, 2) - 0.5) * 0.16)
          : c.setHex(0x4a7536).offsetHSL(0, 0, (veg - 0.5) * 0.12);
      } }));
    const trees = [];
    for (let i = 0; i < 26000; i++) {
      const x = -300 + Math.random() * 640, z = -360 + Math.random() * 700;
      const y = ground(x, z);
      if (y < 3) continue;
      const s = Math.abs(ground(x + 2, z) - ground(x - 2, z)) + Math.abs(ground(x, z + 2) - ground(x, z - 2));
      if (s > 4.5 && n2(x / 18, z / 18, 3) < 0.55) continue;
      trees.push([x, y - 0.3, z, 0.45 + Math.random() * 0.55]);
    }
    city.add(forest(trees, { cone: false, color: 0x3d6b2f }));
    // sân lát đá sau lưng trạm tới chân núi
    const tex = pavingTexture(); tex.repeat.set(50, 17);
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(H * 2, -FOOT_Z + L.WALK.z1 + 4), new THREE.MeshStandardMaterial({ map: tex, color: 0xe6dfd0, roughness: 0.9 }));
    yard.rotation.x = -Math.PI / 2; yard.position.set(0, 0.005, (L.WALK.z1 + FOOT_Z - 4) / 2); yard.receiveShadow = true;
    city.add(yard);
    // nhà, đường, bậc đá (OSM) bám theo núi
    city.add(buildOsm(osm, { y: low }).group);
    buildGate(decor);
    for (const [i, [x, z]] of TREES.entries()) decor.add(shadeTree(x, z, { h: 5.5 + (i % 3) * 0.7, r: 2, v: i }));
    // dãy cửa hàng đá mỹ nghệ Non Nước bên kia đường + tượng bày trên vỉa hè
    const row = new THREE.Group();
    rowBoxes = buildRow(row, { x1: -H, x2: H, z0: L.SHOP.z, depth: 9, gaps: [[L.SHOP.x - L.SHOP.w / 2 - 0.4, L.SHOP.x + L.SHOP.w / 2 + 0.4]], seed: 3, floors: [1, 3] });
    city.add(row);
    statueBoxes = buildStatues(decor);

    return {
      crowd: {
        walkLanes: [
          { z: 2.55, x1: -H + 5, x2: H - 5, count: 2, spread: 0.2 },
          { z: 3.2, x1: -H + 5, x2: H - 5, count: 1, spread: 0.2 },
          { z: 12.2, x1: -H + 5, x2: H - 5, count: 2, spread: 0.2 },
          { z: -22, x1: -50, x2: 50, count: 3, spread: 1.2 },
        ],
        standers: [[-19, -41, 0.3], [-15, -41.5, -0.2], [-21.5, -40, 0.5]].map(([x, z, r]) => ({ x, z, y: 0, rot: Math.PI + r })),
      },
    };
  },

  colliders(box) {
    for (const b of rowBoxes) box(...b);
    for (const b of statueBoxes) box(...b);
    for (const [x, z] of TREES) box(x - 0.3, z - 0.3, x + 0.3, z + 0.3);
    for (const cx of [-GATE.w / 2, -GATE.w / 6 - 0.6, GATE.w / 6 + 0.6, GATE.w / 2]) box(GATE.x + cx - 0.45, GATE.z - 0.45, GATE.x + cx + 0.45, GATE.z + 0.45);
  },

  litterSpot() {
    if (Math.random() > 0.4) return null;
    return { x: (Math.random() - 0.5) * 90, z: -6 - Math.random() * 34 };
  },

  minimap(d) {
    for (const [cx, cz, rx, rz] of MASS) {
      d.g.fillStyle = '#9aa58a'; d.g.beginPath();
      d.g.ellipse(d.sx(cx), d.sz(cz), rx * 0.85 * d.scale, rz * 0.85 * d.scale, 0, 0, 7); d.g.fill();
    }
    d.rect(-60, FOOT_Z, 60, L.WALK.z1, '#e7e1d6');
    drawOsmMinimap(d, osm);
    d.rect(-60, L.OPP.z2, 60, L.OPP.z2 + 9, '#a8a29e');
  },
};
