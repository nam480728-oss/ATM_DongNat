// Khu Biển Mỹ Khê: sau lưng trạm là kè biển có lan can và bậc xuống bãi tắm, bãi cát (dù, ghế nằm, chòi cứu hộ),
// biển có sóng; bên kia đường là cửa hàng PEACE Mart và dãy nhà phố. Cảnh dựng tay (không theo bản đồ thật).
import * as THREE from 'three';
import { lifeguardTower, mesh, palm, towel, umbrellaSet } from '../../world.js';
import { buildRow, canvasTex, layout } from './common.js';

const L = layout({
  SAND: { z1: -3.1, y1: -0.65, shoreZ: -18, y2: -0.95 },
  SEA_Y: -0.97,
  BENCHES: [[-14, -2.15, Math.PI], [-4.2, -2.15, Math.PI], [4.2, -2.15, Math.PI], [14, -2.15, Math.PI]],
  PLANTERS: [[-10.5, -2.3], [10.5, -2.3]],
});
/** Bậc xuống bãi tắm (khe hở lan can kè) */
const STAIRS_X = [-3.5, 3.5, -17, 17];
const PALM_X = [-24, -10.5, -3.5, 3.5, 10.5, 24];

/** Độ cao mặt cát tại z (phố) */
const sandY = (z) => L.SAND.y1 + (L.SAND.y2 - L.SAND.y1) * THREE.MathUtils.clamp((L.SAND.z1 - z) / (L.SAND.z1 - L.SAND.shoreZ), 0, 1);

const sandTex = () => canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#e8d4a6'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) {
    const v = Math.random();
    g.fillStyle = v < 0.5 ? `rgba(160,130,80,${Math.random() * 0.18})` : `rgba(255,250,235,${Math.random() * 0.25})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
}, [30, 6]);

/** Biển có sóng (dời đỉnh trong shader). shoreZ: mép nước, y: mặt nước. Dùng lại cho khu khác (Linh Ứng nhìn ra vịnh) */
export function buildSea({ shoreZ, y, width = 240, depth = 150, color = 0x1e8fb0, foam = true, waves = 1 } = {}) {
  const geo = new THREE.PlaneGeometry(width, depth, Math.min(200, Math.round(width / 1.5)), 60);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, shoreZ - depth / 2 + 2);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.12, metalness: 0.05 });
  const uniforms = { uTime: { value: 0 } };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        float wv(vec2 p) {
          return (sin(p.x * 0.35 + uTime * 1.1) * 0.05 + sin(p.y * 0.55 - uTime * 1.6) * 0.07
               + sin((p.x + p.y) * 1.3 + uTime * 2.3) * 0.02) * ${waves.toFixed(2)};
        }`)
      .replace('#include <beginnormal_vertex>', `
        vec2 pw = position.xz;
        float e = 0.15;
        float hx = wv(pw + vec2(e, 0.0)) - wv(pw - vec2(e, 0.0));
        float hz = wv(pw + vec2(0.0, e)) - wv(pw - vec2(0.0, e));
        vec3 objectNormal = normalize(vec3(-hx / (2.0 * e), 1.0, -hz / (2.0 * e)));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(1.0, 0.0, 0.0);
        #endif`)
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
        transformed.y += wv(position.xz) * smoothstep(${(shoreZ + 1).toFixed(1)}, ${(shoreZ - 6).toFixed(1)}, position.z);`);
  };
  const sea = new THREE.Mesh(geo, mat);
  sea.position.y = y;
  sea.receiveShadow = true;
  sea.name = 'sea';
  const out = { sea, mat, update(t) { uniforms.uTime.value = t; } };
  if (!foam) return out;
  // dải bọt sóng vỗ bờ
  const foamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false });
  const fm = new THREE.Mesh(new THREE.PlaneGeometry(width, 1.2), foamMat);
  fm.rotation.x = -Math.PI / 2;
  fm.position.set(0, y + 0.03, shoreZ - 0.4);
  out.foam = fm;
  out.update = (t) => {
    uniforms.uTime.value = t;
    fm.position.z = shoreZ - 0.6 + Math.sin(t * 0.7) * 0.9;
    foamMat.opacity = 0.35 + 0.25 * (0.5 + 0.5 * Math.cos(t * 0.7));
    fm.updateMatrix(); fm.updateMatrixWorld();      // khung phố đóng băng ma trận: tự cập nhật riêng dải bọt
  };
  return out;
}

let rowBoxes = [];

export default {
  slug: 'my-khe',
  L,
  mapLabel: 'Biển',
  mapHalf: 200,
  mapGround: '#a8a29e',
  view: { fog: [35, 150], far: 240, clampX: 70, clampZ: [-26, 24] },
  bounds: { x1: -58, x2: 58, z1: L.SAND.shoreZ - 4, z2: L.SHOP.z + L.SHOP.d },

  build(ctx, { city, decor }) {
    const H = L.HALF;
    // ---- kè biển + lan can + bậc xuống bãi tắm
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.9 });
    decor.add(mesh(new THREE.BoxGeometry(H * 2, 0.9, 0.25), wallMat, 0, -0.25, L.WALK.z1 - 0.1));
    const railMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.4 });
    for (let x = -H; x <= H; x += 2) {
      if (STAIRS_X.some((s) => Math.abs(x - s) < 1)) continue;
      decor.add(mesh(new THREE.BoxGeometry(0.06, 0.9, 0.06), railMat, x, 0.45, L.WALK.z1 + 0.05));
    }
    for (const [a, b] of [[-H, -17.8], [-16.2, -4.3], [-2.7, 2.7], [4.3, 16.2], [17.8, H]]) {
      decor.add(mesh(new THREE.BoxGeometry(b - a, 0.05, 0.08), railMat, (a + b) / 2, 0.92, L.WALK.z1 + 0.05));
      decor.add(mesh(new THREE.BoxGeometry(b - a, 0.03, 0.04), railMat, (a + b) / 2, 0.5, L.WALK.z1 + 0.05));
    }
    for (const sx of STAIRS_X) {
      for (let k = 0; k < 4; k++) {
        decor.add(mesh(new THREE.BoxGeometry(1.4, 0.16, 0.35), wallMat, sx, -0.08 - k * 0.16, L.WALK.z1 - 0.38 - k * 0.35));
      }
    }

    // ---- bãi cát (dốc nhẹ ra biển) + bờ cát ướt
    const S = L.SAND;
    const sandGeo = new THREE.PlaneGeometry(H * 2, S.z1 - S.shoreZ + 4, 4, 8);
    sandGeo.rotateX(-Math.PI / 2);
    const sp = sandGeo.attributes.position;
    const z0 = (S.z1 + S.shoreZ - 4) / 2;
    for (let k = 0; k < sp.count; k++) {
      const z = sp.getZ(k) + z0;
      const t = THREE.MathUtils.clamp((S.z1 - z) / (S.z1 - S.shoreZ), 0, 1.3);
      sp.setY(k, S.y1 + (S.y2 - S.y1) * t - Math.max(0, t - 1) * 0.6);
    }
    sandGeo.computeVertexNormals();
    const sand = new THREE.Mesh(sandGeo, new THREE.MeshStandardMaterial({ map: sandTex(), roughness: 1 }));
    sand.position.z = z0;
    sand.receiveShadow = true;
    city.add(sand);

    const sea = buildSea({ shoreZ: S.shoreZ, y: L.SEA_Y, width: H * 4 });
    city.add(sea.sea, sea.foam);

    // ---- đồ trên bãi cát
    const loungers = [];
    [-26, -21, -12.5, -9.5, -1.5, 1.5, 10.5, 13.5, 22, 26].forEach((x, i) => {
      const z = -8.5 - (i % 3) * 2.2;
      const u = umbrellaSet(x, z, sandY(z), i);
      decor.add(u.group);
      if (i === 4) loungers.push({ ...u.seats[0], rot: Math.PI });
    });
    [[-16, -12], [-5, -13.5], [6, -12.8], [18, -14]].forEach(([x, z], i) => {
      decor.add(towel(x, z, sandY(z), i));
      if (i === 2) loungers.push({ x, z: z - 0.05, y: sandY(z), rot: Math.PI });
    });
    decor.add(lifeguardTower(-6, -15, sandY(-15)));
    // cọ ven kè + cọ trên cát
    for (const x of PALM_X) decor.add(palm(x + 0.9, L.WALK.z1 + 0.6, { h: 5.6, lean: 0.55, yaw: Math.PI / 2 + (x > 0 ? 0.3 : -0.3) }));
    for (const [x, z] of [[-30, -6], [-15, -5.5], [8, -5.2], [30, -6.5], [-2, -6]]) decor.add(palm(x, z, { h: 6, lean: 0.75, yaw: Math.random() * 6.28, y: sandY(z) }));

    // ---- dãy nhà phố đối diện (sau cửa hàng)
    const row = new THREE.Group();
    rowBoxes = buildRow(row, { x1: -H, x2: H, z0: L.SHOP.z + 0, depth: 8, gaps: [[L.SHOP.x - L.SHOP.w / 2 - 0.4, L.SHOP.x + L.SHOP.w / 2 + 0.4]] });
    city.add(row);

    return {
      update(dt, t) { sea.update(t); },
      // người (ít cho dễ nhìn trạm): 6 trên vỉa hè, 3 trên cát, 5 dưới biển, 2 nằm phơi nắng
      crowd: {
        walkLanes: [
          { z: 2.55, x1: -H + 5, x2: H - 5, count: 2, spread: 0.2 },
          { z: 3.2, x1: -H + 5, x2: H - 5, count: 1, spread: 0.2 },
          { z: 12.1, x1: -H + 5, x2: H - 5, count: 2, spread: 0.3 },
          { z: 13.0, x1: -H + 5, x2: H - 5, count: 1, spread: 0.2 },
          { z: -6.5, y: sandY(-6.5), x1: -40, x2: 40, count: 1, slow: true, swim: true, spread: 1 },
          { z: S.shoreZ + 0.8, y: sandY(S.shoreZ + 0.8) - 0.02, x1: -40, x2: 40, count: 2, slow: true, swim: true, spread: 0.8 },
        ],
        sea: { x1: -35, x2: 35, z1: S.shoreZ - 6, z2: S.shoreZ - 22, shoreZ: S.shoreZ, y: L.SEA_Y, swimmers: 2, bathers: 3 },
        loungers,
      },
    };
  },

  /** Độ cao phía biển: bậc thang kè -> bãi cát dốc dần -> xuống nước */
  groundY(x, z) {
    if (z >= L.WALK.z1) return null;
    const A = L.SAND;
    const t = THREE.MathUtils.clamp((A.z1 - z) / (A.z1 - A.shoreZ), 0, 1.3);
    const sand = A.y1 + (A.y2 - A.y1) * Math.min(t, 1) - Math.max(0, t - 1) * 0.6;
    const bottom = L.WALK.z1 - 1.5;                      // chân bậc thang
    if (STAIRS_X.some((s) => Math.abs(x - s) < 0.75) && z > bottom) {
      return THREE.MathUtils.lerp(0, sand, (L.WALK.z1 - z) / 1.5);
    }
    return sand;
  },

  colliders(box) {
    for (const b of rowBoxes) box(...b);                                            // dãy nhà phố
    for (const x of PALM_X) box(x + 0.7, -2.5, x + 1.1, -2.1);                      // gốc cọ ven kè
    // kè + lan can, chừa khe bậc thang
    const gaps = STAIRS_X.map((s) => [s - 0.68, s + 0.68]).sort((a, b) => a[0] - b[0]);
    let x = -80;
    for (const [a, b] of gaps) { box(x, L.WALK.z1 - 0.23, a, L.WALK.z1 + 0.17); x = b; }
    box(x, L.WALK.z1 - 0.23, 80, L.WALK.z1 + 0.17);
    // thành 2 bên bậc thang (không bước hụt xuống kè)
    for (const s of STAIRS_X) { box(s - 0.8, L.WALK.z1 - 1.5, s - 0.7, L.WALK.z1); box(s + 0.7, L.WALK.z1 - 1.5, s + 0.8, L.WALK.z1); }
    box(-6.75, -15.75, -5.25, -14.25);                                              // chòi cứu hộ
  },

  /** Rác trên cát (40% số rác) */
  litterSpot() {
    return Math.random() < 0.4 ? { x: (Math.random() - 0.5) * 70, z: -5 - Math.random() * 10 } : null;
  },

  minimap(d) {
    d.rect(-200, -200, 200, L.SAND.shoreZ, '#38bdf8');                 // biển
    d.rect(-200, L.SAND.shoreZ, 200, L.WALK.z1, '#fde68a');             // cát
    d.rect(-200, L.OPP.z2, 200, 60, '#a8a29e');                         // dãy nhà
  },
};

