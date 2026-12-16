// Khu Cầu Vàng (Bà Nà Hills, độ cao ~1.400 m): 3 trạm trên quảng trường đá ở đầu cầu. Cầu dài khoảng 150 m, lan can
// màu vàng, uốn cong theo sườn núi (đường cầu lấy từ OpenStreetMap), đỡ bởi hai bàn tay đá khổng lồ phủ rêu.
// Sau lưng trạm là thung lũng sâu, sương mù trôi qua liên tục. Đi bộ lên cầu được (chỉ trong lòng cầu).
import * as THREE from 'three';
import { KIOSK, attribution, forest, layout, nightMat, noise2, terrain } from './common.js';
import { buildOsm, drawOsmMinimap, loadOsm } from '../osm.js';
import { makeParticles } from '../particles.js';
import { mesh } from '../../world.js';
import { pavingTexture } from '../../station/textures.js';

const L = layout({
  ROAD: { z1: 3.95, z2: 10.95, cars: false },
  SHOP: { x: 18, z: 14.2, ...KIOSK },
  LAMPS_WALK: [-17.5, -3.5, 3.5, 30],
  LAMPS_OPP: [-17.5, 3.5, 32],
  PLANTERS: [[-11, -2.3], [11, -2.3], [-30, 12.5], [-24, 12.5]],
  BENCHES: [[-40, 12.6, 0], [40, 12.6, 0]],
  CROSSWALK: false,
  ROW: false,
  PAVE_COLOR: 0xd9d2c3,
});
const EDGE_Z = -14;            // mép sau quảng trường (lan can đá), cầu bắt đầu ở x = 0
const DECK_HW = 2.6;           // nửa bề rộng lòng cầu
const n2 = noise2(11);
let osm = null, path = [], curve = null, railMat = null, mist = null;

/** Mặt đất: quảng trường phẳng, thung lũng sâu phía sau (-z), sườn núi dâng lên phía trước (+z) và hai bên */
function ground(x, z) {
  const back = THREE.MathUtils.smoothstep(-z, -EDGE_Z - 1, 150);
  const front = THREE.MathUtils.smoothstep(z, 26, 160);
  const side = THREE.MathUtils.smoothstep(Math.abs(x), 64, 220) * (1 - back);
  let y = -82 * Math.pow(back, 0.75) + 120 * front + 40 * side;
  y += 230 * THREE.MathUtils.smoothstep(-z, 330, 1100);                      // dãy núi bên kia thung lũng
  const rough = Math.min(1, back * 3 + front * 2 + side * 2);
  y += (n2(x / 45, z / 45, 4) - 0.5) * 34 * rough;
  return y;
}
const low = (x, z) => { const y = ground(x, z); return Math.abs(y) > 0.02 ? y : -0.25; };

/** khoảng cách ngang từ (x, z) tới tim cầu */
function distPath(x, z) {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1], [bx, bz] = path[i];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}

// ---------------------------------------------------------------- cầu: lòng cầu, lan can vàng, trụ mảnh
function buildBridge(city, decor) {
  const way = osm.ways.golden_bridge?.[0] || [70, -101, 25, -98, 7, -55, 0, -14];
  const pts = [];
  for (let i = way.length - 2; i >= 0; i -= 2) pts.push(new THREE.Vector3(way[i], 0, way[i + 1]));
  pts[0].set(0, 0, EDGE_Z + 0.5);
  curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const N = 160, left = [], right = [];
  path = [];
  const tan = new THREE.Vector3(), side = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    const u = i / N, p = curve.getPointAt(u);
    curve.getTangentAt(u, tan);
    side.set(-tan.z, 0, tan.x).normalize();
    path.push([p.x, p.z]);
    left.push(p.clone().addScaledVector(side, -DECK_HW)); right.push(p.clone().addScaledVector(side, DECK_HW));
  }
  const ribbon = (A, B, y0, y1) => {
    const pos = [], idx = [];
    for (let i = 0; i < A.length; i++) pos.push(A[i].x, y0, A[i].z, B[i].x, y1, B[i].z);
    for (let i = 0; i < A.length - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  const plank = new THREE.MeshStandardMaterial({ color: 0x8c8378, roughness: 0.85 });
  const deck = new THREE.Mesh(ribbon(left, right, 0.02, 0.02), plank);
  deck.receiveShadow = true;
  deck.material.side = THREE.DoubleSide;
  city.add(deck);
  // thành cầu (mặt bên, sơn vàng như lan can) + đáy cầu
  railMat = nightMat(new THREE.MeshStandardMaterial({ color: 0xd9a21b, roughness: 0.35, metalness: 0.55, emissive: 0xffc24a, emissiveIntensity: 0 }), 0.35);
  const under = new THREE.MeshStandardMaterial({ color: 0x6b645a, roughness: 0.9, side: THREE.DoubleSide });
  const down = (A) => A.map((p) => p.clone().setY(-1));
  for (const A of [left, right]) {
    const g = new THREE.BufferGeometry(), pos = [], idx = [];
    for (let i = 0; i < A.length; i++) pos.push(A[i].x, 0.02, A[i].z, A[i].x, -1, A[i].z);
    for (let i = 0; i < A.length - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    city.add(new THREE.Mesh(g, under));
  }
  city.add(new THREE.Mesh(ribbon(down(left), down(right), -1, -1), under));
  // lan can: ống tay vịn trên + 2 thanh ngang + cột đứng (InstancedMesh)
  for (const A of [left, right]) {
    for (const [y, r] of [[1.15, 0.06], [0.75, 0.025], [0.38, 0.025]]) {
      const c = new THREE.CatmullRomCurve3(A.map((p) => new THREE.Vector3(p.x, y, p.z)));
      decor.add(new THREE.Mesh(new THREE.TubeGeometry(c, 200, r, 6), railMat));
    }
  }
  const nPost = Math.floor(curve.getLength() / 1.2);
  const postGeo = new THREE.BoxGeometry(0.07, 1.15, 0.07); postGeo.translate(0, 0.575, 0);
  const posts = new THREE.InstancedMesh(postGeo, railMat, nPost * 2);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < nPost; i++) {
    const u = i / (nPost - 1), p = curve.getPointAt(u);
    curve.getTangentAt(u, tan); side.set(-tan.z, 0, tan.x).normalize();
    for (const s of [0, 1]) posts.setMatrixAt(i * 2 + s, m4.makeTranslation(p.x + side.x * DECK_HW * (s ? 1 : -1), 0, p.z + side.z * DECK_HW * (s ? 1 : -1)));
  }
  decor.add(posts);
  // đèn nhỏ chân lan can (sáng về đêm)
  const glow = nightMat(new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffd89a, emissiveIntensity: 0.05 }), 2.4);
  const nLamp = Math.floor(curve.getLength() / 6);
  const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.1, 0.18), glow, nLamp * 2);
  for (let i = 0; i < nLamp; i++) {
    const u = (i + 0.5) / nLamp, p = curve.getPointAt(u);
    curve.getTangentAt(u, tan); side.set(-tan.z, 0, tan.x).normalize();
    for (const s of [0, 1]) lamps.setMatrixAt(i * 2 + s, m4.makeTranslation(p.x + side.x * (DECK_HW - 0.2) * (s ? 1 : -1), 0.08, p.z + side.z * (DECK_HW - 0.2) * (s ? 1 : -1)));
  }
  decor.add(lamps);
  // đầu cầu bên kia: chiếu nghỉ lát đá + bậc xuống sườn núi
  const end = curve.getPointAt(1), stoneMat = new THREE.MeshStandardMaterial({ color: 0xb5ab98, roughness: 0.9 });
  curve.getTangentAt(1, tan);
  const land = mesh(new THREE.BoxGeometry(9, 1.2, 9), stoneMat, end.x + tan.x * 4.2, -0.58, end.z + tan.z * 4.2);
  land.rotation.y = Math.atan2(tan.x, tan.z);
  decor.add(land);
  const gyEnd = ground(end.x + tan.x * 4, end.z + tan.z * 4);
  if (gyEnd < -1.5) decor.add(mesh(new THREE.BoxGeometry(7, -gyEnd, 7), new THREE.MeshStandardMaterial({ color: 0x7d776b, roughness: 1 }), end.x + tan.x * 4.2, gyEnd / 2 - 1, end.z + tan.z * 4.2));
  // trụ thép mảnh đỡ cầu (bỏ qua đoạn có bàn tay)
  const steel = new THREE.MeshStandardMaterial({ color: 0x4b4f55, roughness: 0.6, metalness: 0.5 });
  for (let u = 0.08; u < 0.98; u += 0.11) {
    if (u > 0.36 && u < 0.7) continue;
    const p = curve.getPointAt(u), gy = ground(p.x, p.z);
    if (gy > -2) continue;
    const h = -1 - gy + 2;
    for (const s of [-1, 1]) {
      curve.getTangentAt(u, tan); side.set(-tan.z, 0, tan.x).normalize();
      decor.add(mesh(new THREE.CylinderGeometry(0.35, 0.45, h, 10), steel, p.x + side.x * s * 1.6, -1 - h / 2, p.z + side.z * s * 1.6));
    }
  }
}

/** Làm méo khối theo nhiễu (đá thô, nứt) */
function rocky(geo, amp, f, seed = 0) {
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + (n2(v.x * f + seed, v.z * f + v.y * f * 0.7, 3) - 0.5) * amp;
    p.setXYZ(i, v.x * k, v.y, v.z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------- bàn tay đá phủ rêu
function buildHand(city, u, outward, mat) {
  const p = curve.getPointAt(u), tan = curve.getTangentAt(u);
  const across = new THREE.Vector3(-tan.z, 0, tan.x).normalize().multiplyScalar(outward);  // từ bàn tay hướng vào lòng cầu
  const g = new THREE.Group();
  g.position.set(p.x, 0, p.z);
  g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, new THREE.Vector3(0, 1, 0), across.clone().cross(new THREE.Vector3(0, 1, 0))));
  // trong hệ của nhóm: +x hướng từ cổ tay vào lòng cầu; lòng bàn tay nằm dưới cầu, ngón tay vòng lên ở mép bên kia
  const palm = new THREE.Mesh(rocky(new THREE.BoxGeometry(11, 3.4, 10, 8, 3, 8), 0.18, 0.25, u * 9), mat);
  palm.position.set(-3, -3.4, 0);
  g.add(palm);
  const fingers = [[-3.6, 2.1], [-1.2, 2.3], [1.2, 2.25], [3.5, 1.9]];
  for (const [zz, r] of fingers) {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(2, -3.6, zz), new THREE.Vector3(5.5, -3.2, zz * 1.05), new THREE.Vector3(8.3, -0.6, zz * 1.08),
      new THREE.Vector3(9.4, 3.4 + Math.abs(zz) * -0.3, zz * 1.1), new THREE.Vector3(8.6, 6.6 - Math.abs(zz) * 0.35, zz * 1.1),
    ]);
    g.add(new THREE.Mesh(rocky(new THREE.TubeGeometry(c, 24, r, 10), 0.22, 0.6, zz), mat));
  }
  const thumb = new THREE.CatmullRomCurve3([new THREE.Vector3(-6, -3, 5), new THREE.Vector3(-7.5, -0.5, 6.4), new THREE.Vector3(-7.6, 3.2, 5.4), new THREE.Vector3(-6.4, 5.4, 4)]);
  g.add(new THREE.Mesh(rocky(new THREE.TubeGeometry(thumb, 20, 2.0, 10), 0.22, 0.6, 7), mat));
  // cẳng tay: từ dưới thung lũng vươn lên
  const gy = ground(p.x - across.x * 6, p.z - across.z * 6);
  const len = -4 - gy + 6;
  const arm = new THREE.Mesh(rocky(new THREE.CylinderGeometry(4.6, 6.2, len, 18, 10), 0.2, 0.18, u * 3), mat);
  arm.position.set(-5.5, -4 - len / 2 + 1, 0);
  arm.rotation.z = -0.12;
  g.add(arm);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  city.add(g);
}

function mossMaterial() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#7b7a6e'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 1 + Math.random() * 6;
    const k = Math.random();
    g.fillStyle = k < 0.45 ? `rgba(78,98,58,${0.35 + Math.random() * 0.4})` : k < 0.75 ? `rgba(60,58,52,${0.3 + Math.random() * 0.3})` : `rgba(150,148,136,${0.25 + Math.random() * 0.3})`;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(35,33,30,.45)';
  for (let i = 0; i < 40; i++) { g.lineWidth = 0.6 + Math.random(); g.beginPath(); let x = Math.random() * 256, y = Math.random() * 256; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (Math.random() - 0.5) * 30; y += Math.random() * 22; g.lineTo(x, y); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 1 });
}

export default {
  slug: 'cau-vang',
  L,
  mapLabel: 'Cầu Vàng',
  mapGround: '#7fa36a',
  view: { fog: [12, 300], fogColor: 0xd3dbe0, far: 900, clampX: 80, clampZ: [-115, 26], clampY: 6 },
  bounds: { x1: -58, x2: 58, z1: -118, z2: 24 },
  nightFog: 0x1a2230,

  async load() {
    osm = await loadOsm('cau-vang');
    attribution(osm.attribution);
  },

  build(ctx, { city, decor }) {
    buildBridge(city, decor);
    // núi, rừng
    city.add(terrain({ cx: 0, cz: -150, w: 1500, d: 1700, seg: 200, h: low,
      color: (x, z, y, c) => y > -0.3 && y < 0.3 ? c.setHex(0x8f9a78) : c.setHex(0x3c6436).offsetHSL(0, 0, (n2(x / 30, z / 30, 2) - 0.5) * 0.1) }));
    const trees = [];
    for (let i = 0; i < 3200; i++) {
      const x = (Math.random() - 0.5) * 700, z = -420 + Math.random() * 560;
      const y = ground(x, z);
      if (Math.abs(y) < 0.5 || (z > EDGE_Z - 4 && z < 26 && Math.abs(x) < 66) || distPath(x, z) < 9) continue;
      trees.push([x, y - 0.4, z, 1.4 + Math.random() * 1.6]);
    }
    city.add(forest(trees, { cone: true, color: 0x2c5a2e }));
    // quảng trường lát đá phía sau trạm + lan can đá mép vực
    const tex = pavingTexture(); tex.repeat.set(52, 5);
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(124, -EDGE_Z + L.WALK.z1), new THREE.MeshStandardMaterial({ map: tex, color: L.PAVE_COLOR, roughness: 0.9 }));
    yard.rotation.x = -Math.PI / 2; yard.position.set(0, 0.004, (EDGE_Z + L.WALK.z1) / 2); yard.receiveShadow = true;
    city.add(yard);
    const stone = new THREE.MeshStandardMaterial({ color: 0xb5ab98, roughness: 0.9 });
    for (const [a, b] of [[-62, -DECK_HW - 0.2], [DECK_HW + 0.2, 62]]) decor.add(mesh(new THREE.BoxGeometry(b - a, 0.9, 0.45), stone, (a + b) / 2, 0.45, EDGE_Z));
    for (const s of [-1, 1]) {                       // cột đá hai bên lối lên cầu
      decor.add(mesh(new THREE.BoxGeometry(0.8, 1.6, 0.8), stone, s * (DECK_HW + 0.5), 0.8, EDGE_Z));
      decor.add(mesh(new THREE.SphereGeometry(0.35, 12, 10), stone, s * (DECK_HW + 0.5), 1.85, EDGE_Z));
    }
    // khối đá dày dưới mép quảng trường (vách)
    decor.add(mesh(new THREE.BoxGeometry(124, 14, 1), new THREE.MeshStandardMaterial({ color: 0x7d776b, roughness: 1 }), 0, -7, EDGE_Z - 0.3));
    // hai bàn tay đá
    const moss = mossMaterial();
    buildHand(city, 0.44, -1, moss);
    buildHand(city, 0.62, -1, moss);
    // nhà ga cáp treo, khu nhà (OSM)
    const nearBridge = (r) => { for (let i = 0; i < r.length; i += 2) if (distPath(r[i], r[i + 1]) < 28) return true; return false; };
    city.add(buildOsm(osm, { y: low, keep: ([, , r]) => !(r[1] > EDGE_Z - 2 && r[1] < 28 && Math.abs(r[0]) < 64) && !nearBridge(r) }).group);

    // sương mù: các đám mây mỏng trôi ngang thung lũng
    mist = makeParticles({ n: 260, kind: 'mist', size: 46, grow: 0.6, color: 0xeef2f5, opacity: 0.42 });
    mist.setViewport(ctx.renderer.domElement.clientHeight);
    city.add(mist.points);
    const v = new THREE.Vector3(), p = new THREE.Vector3();
    const spawn = (age = 0) => {
      p.set(-260 + Math.random() * 520, -55 + Math.random() * 60, -30 - Math.random() * 280);
      v.set(1.2 + Math.random() * 1.6, (Math.random() - 0.5) * 0.15, (Math.random() - 0.5) * 0.4);
      mist.emit(p, v, 40 + Math.random() * 30);
      if (age) mist.update(age);
    };
    for (let i = 0; i < 200; i++) { spawn(); }
    mist.update(20);                               // để các đám mây có tuổi khác nhau ngay từ đầu
    let acc = 0;
    const fog = ctx.scene.fog;

    return {
      update(dt, t) {
        acc += dt;
        while (acc > 0.28) { acc -= 0.28; spawn(); }
        mist.update(dt);
        if (fog) {                                   // sương dày lên rồi tan dần (chu kỳ ~ 1,5 phút)
          const k = 0.5 + 0.5 * Math.sin(t * 0.07);
          fog.near = 8 + 10 * k; fog.far = 150 + 260 * k;
        }
      },
      crowd: {
        walkLanes: [
          { z: 2.6, x1: -50, x2: 50, count: 2, spread: 0.3 },
          { z: 7, x1: -50, x2: 50, count: 3, spread: 1.5 },
          { z: -8, x1: -50, x2: 50, count: 3, spread: 2.5 },
        ],
        standers: [0.12, 0.2, 0.3, 0.47, 0.55, 0.66, 0.78, 0.9].map((u, i) => {
          const q = curve.getPointAt(u), tg = curve.getTangentAt(u), s = i % 2 ? 1 : -1;
          const sx = -tg.z * s, sz = tg.x * s;
          return { x: q.x + sx * (DECK_HW - 0.6), z: q.z + sz * (DECK_HW - 0.6), y: 0, rot: Math.atan2(sx, sz) };
        }),
      },
    };
  },

  /** Sau mép quảng trường chỉ đi được trong lòng cầu */
  blocked(x, z) {
    if (z > EDGE_Z + 0.35) return false;
    if (z > EDGE_Z - 0.6) return Math.abs(x) > DECK_HW - 0.35;
    return distPath(x, z) > DECK_HW - 0.35;
  },

  colliders(box) {
    box(-62, EDGE_Z - 0.25, -DECK_HW - 0.2, EDGE_Z + 0.25);
    box(DECK_HW + 0.2, EDGE_Z - 0.25, 62, EDGE_Z + 0.25);
  },

  /** Ban đêm: mây mù tối lại (không tự sáng như ban ngày) */
  night(on) {
    if (!mist) return;
    mist.mat.uniforms.uColor.value.setHex(on ? 0x2a3444 : 0xeef2f5);
    mist.mat.uniforms.uOpacity.value = on ? 0.5 : 0.42;
  },

  litterSpot() {
    if (Math.random() > 0.4) return null;
    return { x: (Math.random() - 0.5) * 90, z: Math.random() < 0.5 ? -4.5 - Math.random() * 8 : 5 + Math.random() * 7 };
  },

  minimap(d) {
    d.rect(-62, EDGE_Z, 62, L.WALK.z1, '#e7e1d6');
    drawOsmMinimap(d, osm);
    d.g.strokeStyle = '#d9a21b'; d.g.lineWidth = Math.max(3, DECK_HW * 2 * d.scale); d.g.lineCap = 'round';
    d.g.beginPath(); path.forEach(([x, z], i) => d.g[i ? 'lineTo' : 'moveTo'](d.sx(x), d.sz(z))); d.g.stroke();
  },

};
