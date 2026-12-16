// Khu Cầu Rồng (Đà Nẵng): 3 trạm trên vỉa hè công viên bờ Đông sông Hàn, đường Trần Hưng Đạo 4 làn trước mặt,
// sau lưng là bãi cỏ, kè và sông Hàn; Cầu Rồng (dài 666 m, rộng 37,5 m, 6 làn xe) cách trạm khoảng 35 m,
// đầu rồng ở gần bờ Đông quay về phía biển. Nhà, đường, bờ Tây lấy từ OpenStreetMap (tools/osm_areas.py).
// Nút "Rồng phun lửa": rồng phun lửa rồi phun nước như tối thứ Bảy, Chủ nhật ngoài đời.
import * as THREE from 'three';
import { KIOSK, attribution, fillRow, layout, nightMat, shadeTree, skyline } from './common.js';
import { buildSea } from './myKhe.js';
import { buildOsm, drawOsmMinimap, loadOsm } from '../osm.js';
import { makeParticles } from '../particles.js';
import { mesh } from '../../world.js';
import { flyTo } from '../../ui/viewButtons.js';
import { toast } from '../../ui/toast.js';
import { icon } from '../../ui/icons.js';

const L = layout({
  ROAD: { z1: 3.95, z2: 17.95, cars: true },          // Trần Hưng Đạo: 4 làn
  OPP: { z1: 18.2, z2: 21.2 },
  SHOP: { x: 0, z: 21.2, ...KIOSK },
  LAMPS_WALK: [-14, -3.5, 3.5, 14, 24.5, 38, 52],
  LAMPS_OPP: [-10.5, 10.5, 24.5, 38.5, 52.5],
  BENCHES: [[-10, -2.2, Math.PI], [10, -2.2, Math.PI], [30, -2.2, Math.PI], [44, -2.2, Math.PI]],
  ROW: false,
});
const BANK_Z = -38;          // mép kè bờ Đông
const WEST_Z = -626;         // bờ Tây (đường Bạch Đằng)
const RIVER_Y = -1.6;
const DECK_HW = 18.75;       // nửa bề rộng mặt cầu
const HEAD_Z = -62.2;        // đầu rồng (OSM "Dragon's Head")
const TAIL_Z = -579;         // đuôi rồng (OSM "Dragon's Tail")

// tim cầu theo dữ liệu OSM (hai làn xe một chiều), nội suy tuyến tính
const AXIS = [[-660, 1.5], [-620, -2], [-25, -43.1], [128, -54], [220, -60]];
function xc(z) {
  for (let i = 1; i < AXIS.length; i++) {
    if (z <= AXIS[i][0] || i === AXIS.length - 1) {
      const [z0, x0] = AXIS[i - 1], [z1, x1] = AXIS[i];
      return x0 + (x1 - x0) * (z - z0) / (z1 - z0);
    }
  }
  return 0;
}
/** cao độ mặt cầu: 7 m trên sông, hạ dần xuống đất sau khi vượt đường Trần Hưng Đạo */
function deckY(z) {
  if (z > 40) return 7 - 6.8 * THREE.MathUtils.smoothstep(z, 40, 135);
  if (z < -600) return 7 - 6.8 * THREE.MathUtils.smoothstep(-z, 600, 650);
  return 7;
}
const PIERS = [-579, -476, -372, -269, -165, HEAD_Z, -12, 62];
const TREES = [[-8, -10], [6, -12], [18, -9], [27, -16], [40, -11], [52, -18], [-12, -24], [12, -28], [33, -30], [48, -27], [58, -8], [-15, -15]];

let osm = null, osmColliders = [], dragon = null;

// ---------------------------------------------------------------- mặt cầu, lan can, trụ
function buildBridge(city, decor) {
  const concrete = new THREE.MeshStandardMaterial({ color: 0xc9c6bf, roughness: 0.85 });
  const asphalt = new THREE.MeshStandardMaterial({ color: 0x3d4148, roughness: 0.9 });
  // mặt cầu: dải hộp theo tim cầu, mỗi 5 m một đoạn
  const P = [], N = [], I = [];
  const top = [], bot = [];
  for (let z = -660; z <= 220; z += 5) {
    const x = xc(z), y = deckY(z);
    top.push([x - DECK_HW, y, z], [x + DECK_HW, y, z]);
    bot.push([x - DECK_HW, y - 1.6, z], [x + DECK_HW, y - 1.6, z]);
  }
  const quad = (a, b, c, d) => {
    const n = P.length / 3;
    P.push(...a, ...b, ...c, ...d);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    for (let k = 0; k < 4; k++) N.push(nx / l, ny / l, nz / l);
    I.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  for (let k = 0; k < top.length / 2 - 1; k++) {
    const [tl, tr, tl2, tr2] = [top[k * 2], top[k * 2 + 1], top[k * 2 + 2], top[k * 2 + 3]];
    quad(tl, tl2, tr2, tr);            // mặt trên (pháp tuyến lên)
  }
  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  deckGeo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  deckGeo.setIndex(I);
  const deck = new THREE.Mesh(deckGeo, asphalt);
  deck.receiveShadow = true;
  city.add(deck);
  // thành cầu bê tông (2 bên) + đáy
  P.length = 0; N.length = 0; I.length = 0;
  for (let k = 0; k < top.length / 2 - 1; k++) {
    const a = k * 2, b = a + 2;
    quad(bot[a], bot[b], top[b], top[a]);                       // mép trái (pháp tuyến -x)
    quad(top[a + 1], top[b + 1], bot[b + 1], bot[a + 1]);       // mép phải
    quad(bot[a + 1], bot[b + 1], bot[b], bot[a]);               // đáy
  }
  const sideGeo = new THREE.BufferGeometry();
  sideGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  sideGeo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  sideGeo.setIndex(I);
  city.add(new THREE.Mesh(sideGeo, new THREE.MeshStandardMaterial({ color: 0xd6d3cd, roughness: 0.8, side: THREE.DoubleSide })));

  // vạch làn + dải phân cách giữa (rồng nằm trên dải phân cách) + lan can + đèn
  const white = new THREE.MeshStandardMaterial({ color: 0xf1f1ee, roughness: 0.7 });
  const rail = new THREE.MeshStandardMaterial({ color: 0xe7e5e0, roughness: 0.5, metalness: 0.4 });
  const lampGlass = nightMat(new THREE.MeshStandardMaterial({ color: 0xfff7e0, emissive: 0xffe2a8, emissiveIntensity: 0.1 }), 3);
  for (let z = -650; z <= 200; z += 10) {
    const x = xc(z), y = deckY(z), ang = Math.atan2(xc(z + 1) - x, 1), slope = Math.atan2(deckY(z + 1) - y, 1);
    for (const dx of [-11.6, -8.1, 8.1, 11.6]) {
      const m = mesh(new THREE.BoxGeometry(0.15, 0.02, 3), white, x + dx, y + 0.02, z);
      m.rotation.set(-slope, ang, 0); decor.add(m);
    }
    const med = mesh(new THREE.BoxGeometry(8, 0.35, 10.2), concrete, x, y + 0.17, z);
    med.rotation.set(-slope, ang, 0); decor.add(med);
    for (const s of [-1, 1]) {
      const r = mesh(new THREE.BoxGeometry(0.35, 1.1, 10.1), concrete, x + s * (DECK_HW - 0.2), y + 0.55, z);
      r.rotation.set(-slope, ang, 0); decor.add(r);
      const tr = mesh(new THREE.BoxGeometry(0.1, 0.08, 10.1), rail, x + s * (DECK_HW - 0.2), y + 1.25, z);
      tr.rotation.set(-slope, ang, 0); decor.add(tr);
    }
    if ((z + 650) % 30 === 0) {
      for (const s of [-1, 1]) {
        decor.add(mesh(new THREE.CylinderGeometry(0.1, 0.14, 9, 8), rail, x + s * (DECK_HW - 0.4), y + 4.5, z));
        const arm = mesh(new THREE.BoxGeometry(2.2, 0.12, 0.2), rail, x + s * (DECK_HW - 1.4), y + 8.9, z);
        decor.add(arm);
        decor.add(mesh(new THREE.BoxGeometry(0.7, 0.18, 0.4), lampGlass, x + s * (DECK_HW - 2.4), y + 8.75, z));
      }
    }
  }
  // trụ cầu: 2 cột tròn + xà mũ
  for (const z of PIERS) {
    const x = xc(z), y = deckY(z), base = z < BANK_Z ? RIVER_Y - 3 : -0.2;
    for (const s of [-1, 1]) decor.add(mesh(new THREE.CylinderGeometry(1.5, 1.7, y - 1.6 - base, 16), concrete, x + s * 10, (y - 1.6 + base) / 2, z));
    decor.add(mesh(new THREE.BoxGeometry(DECK_HW * 2 - 4, 1.4, 3.2), concrete, x, y - 2.3, z));
  }
  return { asphalt };
}

// ---------------------------------------------------------------- con rồng thép
function buildDragon(city) {
  const deck = 7;
  const pts = [];
  // đuôi cuộn lên ở bờ Tây
  for (let k = 0; k <= 10; k++) {
    const a = k / 10 * Math.PI * 1.6;
    pts.push(new THREE.Vector3(xc(TAIL_Z) + Math.sin(a) * 4, deck + 8 - Math.cos(a) * 5 + k * 0.4, TAIL_Z - 10 + Math.cos(a) * 6 + k * 0.6));
  }
  // 5 vòng lượn: chân vòng chạm dải phân cách ở trụ cầu, đỉnh vòng cao ~ 22 m trên mặt cầu
  const bases = [TAIL_Z, -476, -372, -269, -165, -96];
  for (let s = 0; s < bases.length - 1; s++) {
    const [a, b] = [bases[s], bases[s + 1]], H = s === bases.length - 2 ? 15 : 22;
    for (let k = 1; k <= 14; k++) {
      const t = k / 14, z = a + (b - a) * t;
      pts.push(new THREE.Vector3(xc(z), deck + 0.6 + H * Math.sin(Math.PI * t), z));
    }
  }
  // cổ vươn lên, đầu nhô về phía Đông
  for (const [z, y] of [[-88, 6], [-80, 12], [-73, 16.5], [-67, 18.5], [HEAD_Z, 19]]) pts.push(new THREE.Vector3(xc(z), deck + y, z));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const gold = new THREE.MeshStandardMaterial({ color: 0xf2b30c, roughness: 0.38, metalness: 0.45, emissive: 0xffaa00, emissiveIntensity: 0 });
  const body = new THREE.Mesh(new THREE.TubeGeometry(curve, 900, 1.9, 14, false), gold);
  body.castShadow = false; body.receiveShadow = true;
  body.name = 'dragonBody';
  city.add(body);
  // vây lưng dọc thân
  const L = curve.getLength(), nSpikes = Math.floor(L / 3.2);
  const spikeGeo = new THREE.ConeGeometry(0.55, 2, 4); spikeGeo.translate(0, 1, 0);
  const spikes = new THREE.InstancedMesh(spikeGeo, gold, nSpikes);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(), tan = new THREE.Vector3(), side = new THREE.Vector3();
  for (let i = 0; i < nSpikes; i++) {
    const u = (i + 0.5) / nSpikes, p = curve.getPointAt(u);
    curve.getTangentAt(u, tan);
    side.crossVectors(tan, THREE.Object3D.DEFAULT_UP).normalize();
    up.crossVectors(side, tan).normalize();
    q.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, up);
    const k = 0.7 + 0.5 * Math.sin(i * 0.9) ** 2;
    m4.compose(p.clone().addScaledVector(up, 1.6), q, new THREE.Vector3(k, k * 1.3, k));
    spikes.setMatrixAt(i, m4);
  }
  city.add(spikes);

  // đầu rồng: mõm dài, hàm dưới há, sừng, mắt, râu, bờm
  const head = new THREE.Group();
  const hx = xc(HEAD_Z), hy = deck + 19;
  head.position.set(hx, hy, HEAD_Z);
  const skull = mesh(new THREE.SphereGeometry(3, 16, 12), gold, 0, 0.3, 0); skull.scale.set(1, 0.9, 1.25); head.add(skull);
  const snout = mesh(new THREE.CylinderGeometry(1.5, 2.4, 6.5, 12), gold, 0, 0.2, 4.6); snout.rotation.x = Math.PI / 2 - 0.12; head.add(snout);
  const jaw = mesh(new THREE.BoxGeometry(2.8, 0.7, 6.2), gold, 0, -1.9, 4.1); jaw.rotation.x = 0.32; head.add(jaw);
  const lip = mesh(new THREE.BoxGeometry(3.2, 0.8, 1.2), gold, 0, 1.1, 7.6); head.add(lip);
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.4 });
  const eyeMat = nightMat(new THREE.MeshStandardMaterial({ color: 0xff3b1f, emissive: 0xff2200, emissiveIntensity: 0.4, roughness: 0.3 }), 2.5);
  for (const s of [-1, 1]) {
    head.add(mesh(new THREE.SphereGeometry(0.7, 12, 10), eyeMat, s * 1.9, 1.5, 2.2));
    const horn = mesh(new THREE.ConeGeometry(0.45, 5.5, 8), gold, s * 1.5, 3.6, -1.8); horn.rotation.set(-0.9, 0, s * 0.35); head.add(horn);
    const horn2 = mesh(new THREE.ConeGeometry(0.3, 3.2, 8), gold, s * 2.4, 2.4, -0.6); horn2.rotation.set(-0.6, 0, s * 0.9); head.add(horn2);
    // râu cong
    const wc = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 1.4, 0.6, 7.3), new THREE.Vector3(s * 3.2, 0.2, 6.5), new THREE.Vector3(s * 4.6, -1.5, 4.4), new THREE.Vector3(s * 5, -3.5, 2.6)]);
    head.add(mesh(new THREE.TubeGeometry(wc, 20, 0.16, 6), gold));
    // răng
    for (let k = 0; k < 4; k++) head.add(mesh(new THREE.ConeGeometry(0.16, 0.6, 5), new THREE.MeshStandardMaterial({ color: 0xfafaf9 }), s * 1.0, 0.0, 5.2 + k * 0.6));
  }
  head.add(mesh(new THREE.BoxGeometry(2.2, 0.4, 0.4), dark, 0, -0.6, 7.55));          // khe miệng
  for (let k = 0; k < 9; k++) {             // bờm sau gáy
    const f = mesh(new THREE.ConeGeometry(0.5, 3.4, 5), gold, Math.sin(k * 1.3) * 1.6, 2.2 - k * 0.25, -2.5 - k * 0.55);
    f.rotation.x = -1.2 - k * 0.04; head.add(f);
  }
  head.rotation.x = 0.1;
  head.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  city.add(head);
  head.updateMatrixWorld(true);
  const mouth = new THREE.Vector3(0, 0.1, 8.2).applyMatrix4(head.matrix);
  const dir = new THREE.Vector3(0, -0.12, 1).applyQuaternion(head.quaternion).normalize();
  return { gold, eyeMat, body, mouth, dir };
}

// ---------------------------------------------------------------- xe chạy trên cầu
function bridgeCars(city) {
  const n = 14;
  const body = new THREE.BoxGeometry(1.8, 0.7, 4.3); body.translate(0, 0.65, 0);
  const cab = new THREE.BoxGeometry(1.6, 0.55, 2.3); cab.translate(0, 1.25, -0.2);
  const mb = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.5 }), n);
  const mc = new THREE.InstancedMesh(cab, new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.15, metalness: 0.6 }), n);
  const COLS = [0xef4444, 0xf8fafc, 0x1f2937, 0x3b82f6, 0x9ca3af, 0xf59e0b, 0x0f766e];
  const cars = [];
  for (let i = 0; i < n; i++) {
    const east = i % 2 === 0, lane = (i >> 1) % 2;
    cars.push({ east, off: (east ? -1 : 1) * (lane ? 9.6 : 6.1), z: -640 + (i * 61) % 840, v: 11 + (i * 7) % 5 });
    mb.setColorAt(i, new THREE.Color(COLS[i % COLS.length]));
  }
  for (const m of [mb, mc]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = false; city.add(m); }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), e = new THREE.Euler();
  return (dt) => {
    cars.forEach((c, i) => {
      c.z += (c.east ? 1 : -1) * c.v * dt;
      if (c.z > 215) c.z = -645; else if (c.z < -645) c.z = 215;
      const slope = Math.atan2(deckY(c.z + 1) - deckY(c.z), 1);
      q.setFromEuler(e.set(c.east ? -slope : slope, c.east ? 0 : Math.PI, 0));
      m4.compose(p.set(xc(c.z) + c.off, deckY(c.z) + 0.02, c.z), q, one);
      mb.setMatrixAt(i, m4); mc.setMatrixAt(i, m4);
    });
    mb.instanceMatrix.needsUpdate = true; mc.instanceMatrix.needsUpdate = true;
  };
}

// ---------------------------------------------------------------- tượng Cá chép hóa rồng (bờ sông, phía Bắc)
function carpStatue(decor, x) {
  const stone = new THREE.MeshStandardMaterial({ color: 0xeeeae2, roughness: 0.55 });
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(6, 6.5, 1, 24), stone, 0, 0.5, 0));
  g.add(mesh(new THREE.CylinderGeometry(1.6, 2.4, 3, 12), stone, 0, 2.5, 0));
  const fish = mesh(new THREE.SphereGeometry(2, 16, 12), stone, 0, 6.5, 0); fish.scale.set(0.8, 2.2, 1); fish.rotation.z = 0.25; g.add(fish);
  const tail = mesh(new THREE.ConeGeometry(1.6, 2.6, 6), stone, 0.9, 3.6, 0); tail.rotation.z = 2.6; g.add(tail);
  g.position.set(x, 0, BANK_Z - 4);
  decor.add(g);
}

export default {
  slug: 'cau-rong',
  L,
  mapLabel: 'Sông Hàn',
  mapGround: '#d9d4c7',
  view: { fog: [80, 1300], fogColor: 0xd8e6f0, far: 1600, clampX: 70, clampZ: [-70, 34], clampY: 22 },
  bounds: { x1: -58, x2: 58, z1: BANK_Z + 0.7, z2: L.SHOP.z + L.SHOP.d },
  nightFog: 0x0a1222,

  async load() {
    osm = await loadOsm('cau-rong');
    attribution(osm.attribution);
  },

  build(ctx, { city, decor }) {
    const H = L.HALF;
    const B = osm.buildings;
    // dãy nhà mặt tiền Trần Hưng Đạo (bên kia đường) ở chỗ OSM còn trống, đường chân trời bờ Tây
    fillRow(B, { x1: -220, x2: 220, z0: 22.6, depth: 14, gaps: [[-70, -24], [L.SHOP.x - 5, L.SHOP.x + 5]], floors: [3, 6], seed: 4, tall: 8 });
    fillRow(B, { x1: -500, x2: 500, z0: WEST_Z - 22, depth: 16, dir: -1, floors: [4, 9], seed: 9, tall: 12 });
    skyline(B, { x1: -700, x2: 700, z1: WEST_Z - 300, z2: WEST_Z - 60, n: 70, h: [18, 95], seed: 5 });
    skyline(B, { x1: -500, x2: 500, z1: 120, z2: 600, n: 40, h: [12, 45], seed: 8 });
    const built = buildOsm(osm, { skipBridges: true, keep: ([, , r]) => !(r[1] < BANK_Z && r[1] > WEST_Z - 5) });   // không nhà nào nằm giữa sông
    city.add(built.group);
    osmColliders = built.colliders.filter(([x1, z1, x2, z2]) => x2 > -62 && x1 < 62 && z1 < L.SHOP.z + L.SHOP.d + 1 && z2 > BANK_Z);

    // ---- mặt đất: bãi cỏ công viên, nền phố bờ Đông, bờ Tây
    const grass = new THREE.MeshStandardMaterial({ color: 0x7fae5a, roughness: 0.95 });
    const urban = new THREE.MeshStandardMaterial({ color: 0xc9c3b6, roughness: 0.95 });
    const plane = (x1, z1, x2, z2, mat, y = -0.04) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(x2 - x1, z2 - z1), mat);
      m.rotation.x = -Math.PI / 2; m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2); m.receiveShadow = true;
      city.add(m);
    };
    plane(-1500, BANK_Z, 1500, L.WALK.z1, grass);
    plane(-1500, L.OPP.z2 + 6, 1500, 1500, urban);
    plane(-1500, L.WALK.z1, -H, L.OPP.z2 + 6, urban);
    plane(H, L.WALK.z1, 1500, L.OPP.z2 + 6, urban);
    plane(-1500, -2600, 1500, WEST_Z, urban);
    // lối đi lát đá trong công viên
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xd8cfbf, roughness: 0.9 });
    plane(-400, -21, 400, -18.6, pathMat, -0.02);
    plane(-400, BANK_Z + 0.3, 400, BANK_Z + 3.3, pathMat, -0.02);

    // ---- kè + lan can hai bờ, sông Hàn
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xbdb8ae, roughness: 0.9 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x2f3a33, roughness: 0.5, metalness: 0.5 });
    for (const [z, s] of [[BANK_Z, 1], [WEST_Z, -1]]) {
      decor.add(mesh(new THREE.BoxGeometry(3000, 3, 0.6), wallMat, 0, -1.5, z - s * 0.3));
      decor.add(mesh(new THREE.BoxGeometry(3000, 0.08, 0.08), railMat, 0, 1.0, z + s * 0.15));
      decor.add(mesh(new THREE.BoxGeometry(3000, 0.05, 0.05), railMat, 0, 0.55, z + s * 0.15));
    }
    for (let x = -120; x <= 120; x += 2.5) decor.add(mesh(new THREE.BoxGeometry(0.06, 1, 0.06), railMat, x, 0.5, BANK_Z + 0.15));
    const river = buildSea({ shoreZ: BANK_Z, y: RIVER_Y, width: 3200, depth: BANK_Z - WEST_Z + 4, color: 0x2d6f86, foam: false, waves: 0.45 });
    city.add(river.sea);

    // ---- cây, ghế công viên, tượng cá chép
    for (const [i, [x, z]] of TREES.entries()) decor.add(shadeTree(x, z, { h: 6 + (i % 3), r: 2.3, v: i }));
    for (let x = -300; x <= 300; x += 26) if (Math.abs(x) > 70) decor.add(shadeTree(x, -12 - (Math.abs(x) % 3) * 6, { h: 7, r: 2.6, v: x }));
    carpStatue(decor, osm.poi.carp?.[0] ?? 145);

    // ---- Cầu Rồng
    buildBridge(city, decor);
    dragon = buildDragon(city);
    const moveCars = bridgeCars(city);
    const fire = makeParticles({ n: 3000, kind: 'fire', size: 1.3, grow: 4.5, drag: 0.9 });
    const water = makeParticles({ n: 3200, kind: 'water', size: 1.1, grow: 1.8, gravity: 9.8, drag: 0.15, color: 0xe4f4ff });
    city.add(fire.points, water.points);
    dragon.fire = fire; dragon.water = water;
    const night = { on: false };
    dragon.night = night;

    return {
      update(dt, t) {
        river.update(t);
        moveCars(dt);
        dragon.show?.(dt);
        fire.update(dt); water.update(dt);
        if (night.on) {            // đèn LED đổi màu chạy dọc thân rồng
          dragon.gold.emissive.setHSL((t * 0.05) % 1, 0.85, 0.42);
        }
      },
      crowd: {
        walkLanes: [
          { z: 2.55, x1: -H + 5, x2: H - 5, count: 2, spread: 0.2 },
          { z: 3.2, x1: -H + 5, x2: H - 5, count: 1, spread: 0.2 },
          { z: 19.7, x1: -H + 5, x2: H - 5, count: 2, spread: 0.3 },
          { z: -19.8, x1: -50, x2: 60, count: 3, spread: 0.6 },
          { z: BANK_Z + 1.8, x1: -50, x2: 60, count: 2, spread: 0.5 },
        ],
        standers: [[-4, -0.4], [-2.5, 0.3], [3, -0.2], [9, 0.1], [14, 0]].map(([x, r]) => ({ x, z: BANK_Z + 0.9, y: 0, rot: Math.PI + r })),
      },
    };
  },

  colliders(box) {
    for (const z of PIERS.filter((z) => z > BANK_Z)) for (const s of [-1, 1]) { const x = xc(z) + s * 10; box(x - 1.7, z - 1.7, x + 1.7, z + 1.7); }
    for (const [x, z] of TREES) box(x - 0.3, z - 0.3, x + 0.3, z + 0.3);
    for (const b of osmColliders) box(...b);
  },

  litterSpot() {
    if (Math.random() > 0.45) return null;
    return { x: -16 + Math.random() * 72, z: -5 - Math.random() * 28 };
  },

  minimap(d) {
    d.rect(-2000, WEST_Z, 2000, BANK_Z, '#7cc4ea');                          // sông Hàn
    d.rect(-2000, BANK_Z, 2000, L.WALK.z1, '#a6cf8a');                       // công viên
    drawOsmMinimap(d, osm, { skipBridges: true });
  },
  minimapTop(d) {
    const a = [], b = [];
    for (let z = -660; z <= 220; z += 20) { a.push(xc(z) - DECK_HW, z); b.unshift(xc(z) + DECK_HW, z); }
    const ring = [...a, ...b];
    d.g.beginPath();
    for (let i = 0; i < ring.length; i += 2) d.g[i ? 'lineTo' : 'moveTo'](d.sx(ring[i]), d.sz(ring[i + 1]));
    d.g.closePath(); d.g.fillStyle = 'rgba(71,85,105,.85)'; d.g.fill();
    d.g.strokeStyle = '#f59e0b'; d.g.lineWidth = 3; d.g.beginPath();
    d.g.moveTo(d.sx(xc(TAIL_Z)), d.sz(TAIL_Z)); d.g.lineTo(d.sx(xc(HEAD_Z)), d.sz(HEAD_Z)); d.g.stroke();
  },

  night(on) {
    if (!dragon) return;
    dragon.night.on = on;
    dragon.gold.emissiveIntensity = on ? 0.5 : 0;
    if (!on) dragon.gold.emissive.setHex(0xffaa00);
  },

  setup(ctx) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'tool-btn'; btn.id = 'fire-btn';
    btn.innerHTML = `${icon('flame')} Rồng phun lửa`;
    btn.title = 'Rồng phun lửa rồi phun nước (ngoài đời: 21 giờ tối thứ Bảy và Chủ nhật)';
    document.getElementById('tools')?.append(btn);
    const { fire, water, mouth, dir } = dragon;
    fire.setViewport(ctx.renderer.domElement.clientHeight);
    water.setViewport(ctx.renderer.domElement.clientHeight);
    let audio = null;
    function noise(kind, dur) {
      try {
        audio ||= new AudioContext();
        const len = Math.floor(audio.sampleRate * dur), buf = audio.createBuffer(1, len, audio.sampleRate), ch = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = kind === 'fire' ? (last + 0.04 * w) / 1.04 : w; ch[i] = last * (kind === 'fire' ? 3.2 : 0.5); }
        const src = audio.createBufferSource(); src.buffer = buf;
        const f = audio.createBiquadFilter(); f.type = kind === 'fire' ? 'lowpass' : 'highpass'; f.frequency.value = kind === 'fire' ? 700 : 2500;
        const g = audio.createGain(); g.gain.setValueAtTime(0.0001, audio.currentTime);
        g.gain.exponentialRampToValueAtTime(kind === 'fire' ? 0.5 : 0.08, audio.currentTime + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
        src.connect(f).connect(g).connect(audio.destination); src.start();
      } catch (_) { /* trình duyệt chặn âm thanh */ }
    }
    const v = new THREE.Vector3(), p = new THREE.Vector3();
    let phase = null, time = 0, burst = -1, savedLim = null;
    dragon.show = (dt) => {
      if (!phase) return;
      time += dt;
      if (phase === 'fire') {
        const k = Math.floor(time / 1.35);                  // 9 lần phun, mỗi lần ~0,9 giây
        if (k !== burst && k < 9) { burst = k; noise('fire', 1.1); }
        if (k < 9 && time - k * 1.35 < 0.9) {
          for (let i = 0, n = Math.round(2600 * Math.min(dt, 0.05)); i < n; i++) {
            const s = 21 + Math.random() * 7;
            v.copy(dir).multiplyScalar(s);
            v.x += (Math.random() - 0.5) * 4.5; v.y += (Math.random() - 0.5) * 3.5 + 1.2; v.z += (Math.random() - 0.5) * 3;
            p.copy(mouth).addScaledVector(dir, Math.random() * 0.6);
            fire.emit(p, v, 0.65 + Math.random() * 0.45);
          }
        }
        if (time > 9 * 1.35 + 1.2) { phase = 'water'; time = 0; toast('Rồng phun nước', 'info'); noise('water', 11); }
      } else if (phase === 'water') {
        if (time < 11) {
          for (let i = 0, n = Math.round(900 * Math.min(dt, 0.05)); i < n; i++) {
            v.copy(dir).multiplyScalar(17 + Math.random() * 5);
            v.y += 7.5 + Math.random() * 3; v.x += (Math.random() - 0.5) * 3.5; v.z += (Math.random() - 0.5) * 2;
            water.emit(mouth, v, 2.4 + Math.random() * 0.6);
          }
        } else if (water.alive === 0) {
          phase = null; btn.disabled = false;
          ctx.zoomLimits = savedLim; ctx.controls.maxDistance = savedLim?.max ?? 16;
          ctx.player?.setMode?.('follow');                 // xong: về lại sau lưng nhân vật
          toast('Kết thúc màn phun lửa, phun nước', 'info');
        }
      }
    };
    btn.addEventListener('click', () => {
      if (phase) return;
      btn.disabled = true;
      ctx.player?.setMode?.('free');
      savedLim = ctx.zoomLimits;
      ctx.zoomLimits = { min: 0.12, max: 70 }; ctx.controls.maxDistance = 70;
      // đứng trên bãi cỏ phía Bắc cầu, nhìn ngang sang đầu rồng (city dời theo trạm đang dùng)
      const dx = ctx.stations.toWorld(0);
      flyTo(ctx.camera, ctx.controls, { exact: true, pos: [dx + 16, 13, -24], target: [dx + xc(HEAD_Z) + 2, 22, HEAD_Z + 12] }, 2.2);
      toast('Rồng phun lửa', 'info');
      setTimeout(() => { phase = 'fire'; time = 0; burst = -1; }, 2300);
    });
    ctx.dragonShow = { start: () => btn.click(), get running() { return !!phase; } };
  },
};
