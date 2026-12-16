// Đồ dùng chung cho các khu: bố cục mặc định, texture vẽ bằng canvas, dãy nhà phố, cây, mặt đất theo hàm độ cao.
import * as THREE from 'three';
import { mesh } from '../../world.js';

/** Bố cục gần trạm mặc định (giống Mỹ Khê): vỉa hè trạm, đường 2 làn, vỉa hè đối diện, cửa hàng PEACE Mart */
export function layout(o = {}) {
  const L = {
    SLOT_X: [-7, 0, 7],
    WALK: { z1: -2.9, z2: 3.7 },
    ROAD: { z1: 3.95, z2: 10.95, cars: true },
    OPP: { z1: 11.2, z2: 14.2 },
    SHOP: { x: 0, z: 14.2, w: 9, d: 6, h: 3.8, shelves: [-2.6, 0, 2.6] },
    HALF: 60,
    LAMPS_WALK: [-17.5, -10.5, -3.5, 3.5, 10.5, 17.5],
    LAMPS_OPP: [-17.5, -3.5, 10.5, 24.5],
    BENCHES: [],
    PLANTERS: [],
    ROW: true,             // dãy nhà phố sau cửa hàng
    CROSSWALK: true,
    ...o,
  };
  for (const k of ['WALK', 'ROAD', 'OPP', 'SHOP']) if (o[k]) L[k] = { ...layout.base[k], ...o[k] };
  return L;
}
layout.base = {
  WALK: { z1: -2.9, z2: 3.7 },
  ROAD: { z1: 3.95, z2: 10.95, cars: true },
  OPP: { z1: 11.2, z2: 14.2 },
  SHOP: { x: 0, z: 14.2, w: 9, d: 6, h: 3.8, shelves: [-2.6, 0, 2.6] },
};
/** Ki-ốt PEACE Mart nhỏ cho các khu mới (cùng cách dùng như cửa hàng Mỹ Khê, 2 kệ hàng) */
export const KIOSK = { w: 8, d: 5, h: 3.4, shelves: [-2.2, 0.3], kiosk: true };

export function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

/** Ô cửa sổ (2 x 2 ô trên một texture). lit: bản ban đêm (một số ô sáng đèn) dùng làm emissiveMap */
export function windowsTex(lit = false) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = lit ? '#000000' : '#ffffff'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 2; r++) for (let k = 0; k < 2; k++) {
      if (lit) {
        if ((r * 2 + k) % 3 === 1) continue;
        g.fillStyle = (r + k) % 2 ? '#ffd58a' : '#fff1c7'; g.fillRect(k * 128 + 30, r * 128 + 26, 68, 80);
        continue;
      }
      g.fillStyle = '#5b6b7a'; g.fillRect(k * 128 + 30, r * 128 + 26, 68, 80);
      g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(k * 128 + 34, r * 128 + 30, 26, 72);
      g.fillStyle = '#d6d3d1'; g.fillRect(k * 128 + 24, r * 128 + 104, 80, 8);   // bậu cửa
    }
  }, [1, 1]);
}

/** Vật liệu có thể sáng lên ban đêm: night.js đổi emissiveIntensity của mọi vật liệu đăng ký ở đây */
export const NIGHT_MATS = [];
export function nightMat(mat, intensity = 1) {
  mat.userData.nightIntensity = intensity;
  mat.userData.dayIntensity = mat.emissiveIntensity ?? 0;
  NIGHT_MATS.push(mat);
  return mat;
}

/**
 * Dãy nhà phố dọc trục x tại z = z0 (mặt tiền quay về -z), chừa các khoảng trống `gaps` [[x1, x2], ...].
 * Trả về danh sách hộp va chạm [x1, z1, x2, z2].
 */
export function buildRow(g, { x1, x2, z0, depth = 8, gaps = [], seed = 0, floors = [2, 4] }) {
  const win = windowsTex(), lit = windowsTex(true);
  const cols = [0xfde68a, 0xbfdbfe, 0xfecaca, 0xd9f99d, 0xe9d5ff, 0xfed7aa, 0xccfbf1, 0xf5f5f4];
  const mats = cols.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
  const fronts = cols.map((c) => nightMat(new THREE.MeshStandardMaterial({ color: c, map: win, emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: 0, roughness: 0.8 }), 0.9));
  const roof = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.8 });
  const boxes = [];
  let x = x1, i = seed;
  while (x < x2) {
    const w = 4 + (i * 7 % 5) * 0.8;
    const gap = gaps.find(([a, b]) => x + w > a && x < b);
    if (gap) { x = gap[1]; i++; continue; }
    const n = floors[0] + (i * 3 % (floors[1] - floors[0] + 1)), h = n * 3.2;
    const mt = mats[i % mats.length];
    // mặt trước có cửa sổ, các mặt khác trơn (mảng vật liệu: +x -x +y -y +z -z)
    const m = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, h, depth), [mt, mt, roof, roof, mt, fronts[i % fronts.length]]);
    m.geometry.groups[5] && scaleFrontUV(m.geometry, w, h);
    m.position.set(x + w / 2, h / 2, z0 + depth / 2);
    m.castShadow = false; m.receiveShadow = true;
    g.add(m);
    g.add(mesh(new THREE.BoxGeometry(w - 0.3, 0.08, 1.2), roof, x + w / 2, 2.7, z0 - 0.55));    // mái hiên tầng trệt
    boxes.push([x, z0 - 0.1, x + w, z0 + depth]);
    x += w; i++;
  }
  return boxes;
}
/** UV mặt trước: mỗi ô cửa sổ ~ 2 m ngang, mỗi tầng 3,2 m một hàng */
function scaleFrontUV(geo, w, h) {
  const uv = geo.attributes.uv;
  const g = geo.groups[5];
  for (let k = g.start; k < g.start + g.count; k++) {
    const vi = geo.index.getX(k);
    uv.setXY(vi, uv.getX(vi) > 0.5 ? w / 4 : 0, uv.getY(vi) > 0.5 ? h / 6.4 : 0);
  }
  geo.attributes.uv.needsUpdate = true;
}

// ---------------------------------------------------------------- cây
const leafMats = [0x2f7d32, 0x3f9142, 0x4d8b31, 0x1f6b3a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true }));
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.95 });

/** Cây tán tròn (cây bóng mát đô thị) */
export function shadeTree(x, z, { y = 0, h = 5, r = 2, v = 0 } = {}) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.14, 0.2, h * 0.55, 7), trunkMat, 0, h * 0.27, 0));
  const leaf = leafMats[v % leafMats.length];
  for (let k = 0; k < 4; k++) {
    const a = k * 1.7 + v;
    g.add(mesh(new THREE.IcosahedronGeometry(r * (0.62 + (k % 2) * 0.18), 1), leaf,
      Math.cos(a) * r * 0.45, h * 0.62 + (k % 3) * r * 0.22, Math.sin(a) * r * 0.45));
  }
  g.position.set(x, y, z);
  return g;
}

/** Rừng cây: mỗi cây là 1 khối nón / cầu trong InstancedMesh (nhẹ, dùng cho đồi núi xa). pts = [[x, y, z, scale]] */
export function forest(pts, { cone = true, color = 0x2f6b2f } = {}) {
  const geo = cone ? new THREE.ConeGeometry(1.6, 5, 6) : new THREE.IcosahedronGeometry(2.2, 0);
  geo.translate(0, cone ? 2.5 : 1.8, 0);
  const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x13210f, roughness: 0.95, flatShading: true }), pts.length);   // màu từng cây nằm ở instanceColor (nhân với màu vật liệu)
  const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const col = new THREE.Color();
  pts.forEach(([x, y, z, k = 1], i) => {
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, (i * 2.399) % 6.28);
    m.setMatrixAt(i, mt.compose(p.set(x, y, z), q, s.set(k, k * (0.8 + (i % 5) * 0.1), k)));
    m.setColorAt(i, col.setHex(color).offsetHSL(((i * 37) % 11 - 5) * 0.006, 0, ((i * 13) % 9 - 4) * 0.02));
  });
  m.receiveShadow = true;
  m.name = 'forest';
  return m;
}

/**
 * Mặt đất theo hàm độ cao h(x, z): lưới w x d (m) tâm (cx, cz), seg ô mỗi chiều.
 * color(x, z, y) -> THREE.Color (tô màu theo đỉnh: cỏ, đá, đất)
 */
export function terrain({ cx = 0, cz = 0, w, d, seg = 128, h, color, mat }) {
  const geo = new THREE.PlaneGeometry(w, d, seg, Math.max(2, Math.round(seg * d / w)));
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const cols = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + cx, z = p.getZ(i) + cz, y = h(x, z);
    p.setXYZ(i, x, y, z);
    (color ? color(x, z, y, c) : c.setHex(0x6b8f4e)).toArray(cols, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, flatShading: false }));
  m.receiveShadow = true;
  m.name = 'terrain';
  return m;
}

/** Nhiễu giá trị 2D mượt (không cần thư viện), dùng cho đồi núi */
export function noise2(seed = 1) {
  const hash = (x, z) => {
    const s = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const sm = (t) => t * t * (3 - 2 * t);
  const n = (x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
    const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
    const u = sm(xf), v = sm(zf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (x, z, oct = 4) => {
    let s = 0, amp = 0.5, f = 1;
    for (let k = 0; k < oct; k++) { s += amp * n(x * f, z * f); amp *= 0.5; f *= 2.03; }
    return s;            // ~0..1
  };
}

/** Nhãn nguồn dữ liệu bản đồ ở góc màn hình (giấy phép ODbL yêu cầu ghi nguồn) */
export function attribution(text = '© OpenStreetMap contributors') {
  let el = document.getElementById('osm-attr');
  if (!el) {
    el = document.createElement('div');
    el.id = 'osm-attr';
    el.className = 'osm-attr';
    document.body.appendChild(el);
  }
  el.textContent = `Bản đồ: ${text} · vị trí mô phỏng`;
}

/**
 * Thêm dãy nhà phố (hình chữ nhật) vào danh sách nhà OSM [h, kind, ring] ở chỗ còn trống dọc trục x tại z0 (mặt tiền
 * quay về -z khi dir = 1, về +z khi dir = -1). Không đè lên nhà OSM có sẵn và các khoảng `gaps`.
 */
export function fillRow(buildings, { x1, x2, z0, depth = 12, dir = 1, gaps = [], floors = [2, 5], seed = 1, tall = 0 }) {
  const boxes = buildings.map(([, , r]) => {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); b = Math.min(b, r[i + 1]); d = Math.max(d, r[i + 1]); }
    return [a, b, c, d];
  });
  const za = dir > 0 ? z0 : z0 - depth, zb = dir > 0 ? z0 + depth : z0;
  let x = x1, i = seed;
  const rnd = (k) => { const s = Math.sin(k * 91.7 + seed * 13.1) * 43758.5; return s - Math.floor(s); };
  while (x < x2) {
    const w = 4 + Math.floor(rnd(i) * 4) * 1.2;
    const free = !gaps.some(([a, b]) => x + w > a && x < b)
      && !boxes.some(([a, b, c, d]) => x + w > a - 0.5 && x < c + 0.5 && zb > b - 0.5 && za < d + 0.5);
    if (free) {
      const n = floors[0] + Math.floor(rnd(i + 7) * (floors[1] - floors[0] + 1)) + (tall && rnd(i + 3) < 0.25 ? tall : 0);
      buildings.push([n * 3.3 + 0.6, 0, [x, za, x + w - 0.2, za, x + w - 0.2, zb, x, zb]]);
    }
    x += w; i++;
  }
  return buildings;
}

/** Thêm khối cao tầng rải rác trong vùng (x1..x2, z1..z2) – đường chân trời thành phố ở xa */
export function skyline(buildings, { x1, x2, z1, z2, n = 40, h = [15, 80], size = [14, 30], seed = 3 }) {
  const rnd = (k) => { const s = Math.sin(k * 12.9898 + seed * 78.233) * 43758.5453; return s - Math.floor(s); };
  for (let i = 0; i < n; i++) {
    const x = x1 + rnd(i) * (x2 - x1), z = z1 + rnd(i + 100) * (z2 - z1);
    const w = size[0] + rnd(i + 200) * (size[1] - size[0]), d = size[0] + rnd(i + 300) * (size[1] - size[0]);
    const hh = h[0] + Math.pow(rnd(i + 400), 1.8) * (h[1] - h[0]);
    buildings.push([hh, 0, [x, z, x + w, z, x + w, z + d, x, z + d]]);
  }
  return buildings;
}
