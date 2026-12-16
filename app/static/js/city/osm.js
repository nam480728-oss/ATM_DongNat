// Dựng cảnh từ dữ liệu OpenStreetMap đã chuyển sang tọa độ phố (tools/osm_areas.py -> /static/osm/<khu>.json):
// nhà (dựng khối theo mặt bằng thật, chiều cao theo thẻ hoặc ước lượng), mái chùa, đường, mặt nước, mảng cỏ.
// Mọi nhà gộp chung 1 mesh tường + 1 mesh mái (tô màu theo đỉnh) -> rất ít lệnh vẽ dù có vài trăm căn.
// Dữ liệu © OpenStreetMap contributors (ODbL).
import * as THREE from 'three';
import { nightMat, windowsTex } from './areas/common.js';

export async function loadOsm(slug) {
  const r = await fetch(`/static/osm/${slug}.json`);
  if (!r.ok) throw new Error(`Không tải được bản đồ khu ${slug}`);
  return r.json();
}

const pairs = (a) => { const out = []; for (let i = 0; i < a.length; i += 2) out.push([a[i], a[i + 1]]); return out; };
const HOUSE = [0xf5ead0, 0xfdf6e3, 0xf3d9a4, 0xe8eef2, 0xf0e2c8, 0xdfe9dc, 0xf6e0d2, 0xe2e8f0, 0xfaf3e0];
const ROOF = [0x9a3412, 0x7c2d12, 0x57534e, 0x9ca3af, 0xb45309];
const ROAD_COL = {
  trunk: 0x3a3e44, primary: 0x3b3f45, secondary: 0x40444a, tertiary: 0x45494f, primary_link: 0x40444a, secondary_link: 0x45494f,
  tertiary_link: 0x45494f, trunk_link: 0x40444a, residential: 0x4b4f55, unclassified: 0x4b4f55, service: 0x575b60,
  living_street: 0x8f8a80, pedestrian: 0xcbbfa9, footway: 0xc9bea9, path: 0xb7a98c, cycleway: 0x8e6f5a, steps: 0xd9d2c3, track: 0x9c8a6a,
};
const ROAD_RANK = { trunk: 6, primary: 6, secondary: 5, tertiary: 4, residential: 3, unclassified: 3, service: 2 };

/** Bộ gom tam giác có pháp tuyến, màu, UV */
function bucket() {
  const P = [], N = [], C = [], U = [];
  const col = new THREE.Color();
  return {
    tri(a, b, c, color, uv = null) {
      // pháp tuyến theo thứ tự đỉnh (đã sắp đúng chiều mặt ngoài)
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      P.push(...a, ...b, ...c); N.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      col.setHex(color);
      for (let k = 0; k < 3; k++) C.push(col.r, col.g, col.b);
      if (uv) U.push(...uv); else U.push(0.01, 0.01, 0.01, 0.01, 0.01, 0.01);
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      g.computeBoundingSphere();
      return g;
    },
    get count() { return P.length / 9; },
  };
}

/** Tam giác hóa đa giác nằm ngang ở độ cao y(x, z); mặt quay lên trên */
function flatPoly(b, ring, yAt, color) {
  if (ring.length < 3) return;
  const v2 = ring.map(([x, z]) => new THREE.Vector2(x, z));
  const faces = THREE.ShapeUtils.triangulateShape(v2, []);
  for (const f of faces) {
    let [p, q, r] = f.map((i) => [ring[i][0], yAt(ring[i][0], ring[i][1]), ring[i][1]]);
    // mặt quay lên: (q - p) x (r - p) phải có y > 0
    const ny = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]);
    if (ny < 0) [q, r] = [r, q];
    b.tri(p, q, r, color);
  }
}

/**
 * Dựng nhà, đường, nước, cỏ của khu. opts:
 *   y(x, z): độ cao mặt đất (mặc định 0) · waterY: mặt nước · skipBridges: bỏ các đoạn đường là cầu (khu tự dựng cầu)
 *   keep(b): lọc nhà [h, kind, ring] · houseColors / roofColors · maxRoad: chỉ lấy đường có bề rộng <= (bỏ đường to đã dựng tay)
 */
export function buildOsm(data, opts = {}) {
  const yAt = opts.y || (() => 0);
  const group = new THREE.Group();
  group.name = 'osm';
  const walls = bucket(), roofs = bucket(), ground = bucket(), roads = bucket(), water = bucket();
  const colliders = [];
  const houseCols = opts.houseColors || HOUSE, roofCols = opts.roofColors || ROOF;

  // ---------------------------------------------------------------- nhà
  data.buildings.forEach(([h, kind, flatRing], i) => {
    if (opts.keep && !opts.keep([h, kind, flatRing])) return;
    const ring = pairs(flatRing);
    let cx = 0, cz = 0;
    for (const [x, z] of ring) { cx += x; cz += z; }
    cx /= ring.length; cz /= ring.length;
    let base = Infinity;
    for (const [x, z] of ring) base = Math.min(base, yAt(x, z));
    base -= 0.4;                                     // chôn chân tường một chút (đất dốc không hở)
    const top = Math.max(...ring.map(([x, z]) => yAt(x, z))) + h;
    const temple = kind === 1;
    const wallCol = temple ? (i % 2 ? 0xf2d27a : 0xf5e1a4) : houseCols[i % houseCols.length];
    let u = 0;
    for (let k = 0; k < ring.length; k++) {
      const [x1, z1] = ring[k], [x2, z2] = ring[(k + 1) % ring.length];
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 0.05) continue;
      const a = [x1, base, z1], b = [x2, base, z2], c = [x2, top, z2], d = [x1, top, z1];
      // vòng nhà ngược chiều kim đồng hồ (x phải, z lên): mặt ngoài nằm bên phải chiều đi -> thứ tự a, c, b
      const u1 = temple ? 0.01 : u / 4, u2 = temple ? 0.01 : (u + len) / 4;
      const v1 = temple ? 0.01 : (base + 0.4) / 6.4, v2 = temple ? 0.01 : (top) / 6.4;
      walls.tri(a, c, b, wallCol, [u1, v1, u2, v2, u2, v1]);
      walls.tri(a, d, c, wallCol, [u1, v1, u1, v2, u2, v2]);
      u += len;
    }
    if (temple) {
      // mái chùa: mái dốc 4 phía chìa ra ngoài, đỉnh nóc ở tâm
      const rh = Math.min(6, Math.max(2.5, h * 0.45));
      const out = ring.map(([x, z]) => { const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1; return [x + dx / l * 1.2, z + dz / l * 1.2]; });
      const apex = [cx, top + rh, cz];
      for (let k = 0; k < out.length; k++) {
        const [x1, z1] = out[k], [x2, z2] = out[(k + 1) % out.length];
        roofs.tri([x1, top - 0.3, z1], apex, [x2, top - 0.3, z2], 0xb4401c);
      }
      flatPoly(roofs, out.map(([x, z]) => [x, z]), () => top - 0.32, 0x7a2e12);
    } else {
      flatPoly(roofs, ring, () => top, roofCols[i % roofCols.length]);
    }
    let x1 = Infinity, z1 = Infinity, x2 = -Infinity, z2 = -Infinity;
    for (const [x, z] of ring) { x1 = Math.min(x1, x); z1 = Math.min(z1, z); x2 = Math.max(x2, x); z2 = Math.max(z2, z); }
    colliders.push([x1, z1, x2, z2]);
  });

  // ---------------------------------------------------------------- mảng xanh, mặt nước
  for (const r of data.green) flatPoly(ground, pairs(r), (x, z) => yAt(x, z) + 0.04, 0x7fae5a);
  for (const r of data.water) flatPoly(water, pairs(r), (x, z) => (opts.waterY ?? yAt(x, z)) + 0.05, 0x2a7fa8);

  // ---------------------------------------------------------------- đường: dải phẳng theo đường tâm, bám mặt đất
  for (const [w0, kind, bridge, flatLine] of data.roads) {
    if (bridge && opts.skipBridges) continue;
    if (opts.maxRoad && w0 > opts.maxRoad) continue;
    if (opts.skipRoad?.(kind, flatLine)) continue;
    const w = w0 / 2;
    // chia nhỏ đoạn dài để bám dốc
    const pts = [];
    const raw = pairs(flatLine);
    for (let k = 0; k < raw.length; k++) {
      if (k) {
        const [ax, az] = raw[k - 1], [bx, bz] = raw[k];
        const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 4);
        for (let j = 1; j < n; j++) pts.push([ax + (bx - ax) * j / n, az + (bz - az) * j / n]);
      }
      pts.push(raw[k]);
    }
    if (pts.length < 2) continue;
    const lift = 0.06 + (ROAD_RANK[kind] || 1) * 0.008;
    const color = ROAD_COL[kind] || 0x575b60;
    const side = pts.map((p, k) => {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
      let dx = b[0] - a[0], dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      return [-dz * w, dx * w];
    });
    for (let k = 0; k < pts.length - 1; k++) {
      const [x1, z1] = pts[k], [x2, z2] = pts[k + 1];
      const [sx1, sz1] = side[k], [sx2, sz2] = side[k + 1];
      const L1 = [x1 + sx1, 0, z1 + sz1], R1 = [x1 - sx1, 0, z1 - sz1], L2 = [x2 + sx2, 0, z2 + sz2], R2 = [x2 - sx2, 0, z2 - sz2];
      for (const p of [L1, R1, L2, R2]) p[1] = yAt(p[0], p[2]) + lift;
      // mặt quay lên
      const tri = (p, q, r) => {
        const ny = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]);
        if (ny < 0) roads.tri(p, r, q, color); else roads.tri(p, q, r, color);
      };
      tri(L1, R1, R2); tri(L1, R2, L2);
    }
  }

  // ---------------------------------------------------------------- vật liệu + mesh
  const win = windowsTex(), lit = windowsTex(true);
  const wallMat = nightMat(new THREE.MeshStandardMaterial({ vertexColors: true, map: win, emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: 0, roughness: 0.85 }), 0.75);
  const add = (b, mat, name, shadow = true) => {
    if (!b.count) return null;
    const m = new THREE.Mesh(b.geometry(), mat);
    m.name = name; m.receiveShadow = shadow; m.castShadow = false;
    m.matrixAutoUpdate = false; m.updateMatrix();
    group.add(m);
    return m;
  };
  add(walls, wallMat, 'osmWalls');
  add(roofs, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), 'osmRoofs');
  add(ground, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 'osmGreen');
  add(roads, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'osmRoads');
  add(water, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.1 }), 'osmWater', false);
  return { group, colliders };
}

/** Vẽ nhà, đường, nước OSM lên bản đồ nhỏ (ui/minimap.js) */
export function drawOsmMinimap(d, data, { skipBridges = false } = {}) {
  for (const r of data.water) d.poly(r, '#7cc4ea');
  for (const r of data.green) d.poly(r, '#a6cf8a');
  for (const [w, kind, bridge, line] of data.roads) {
    if (bridge && skipBridges) continue;
    d.line(line, w, ['footway', 'path', 'steps', 'pedestrian', 'track', 'cycleway'].includes(kind) ? '#e9e2d4' : '#8a8f96');
  }
  for (const [, kind, ring] of data.buildings) d.poly(ring, kind === 1 ? '#c2410c' : '#a8a29e');
}
