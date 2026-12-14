// Giàn trượt công nghiệp gắp rác từ khay sang phễu:
//   khung dầm chữ I + ray + vít me 2 bên (trục X) -> cầu trục đôi màu vàng -> đầu trượt (trục Z) -> ống lồng 3 tầng (lên xuống)
//   -> cổ tay xoay -> bộ kẹp 2 hàm song song có khớp nối, xy-lanh khí và đệm cao su.
// Phần đứng yên / gắn cứng với nhau được gộp mesh (bakeStatic) để không tăng nhiều lệnh vẽ.
import * as THREE from 'three';
import { D } from './dims.js';
import { M, emissive } from './materials.js';
import { box, cyl, rbox } from './helpers.js';
import { bakeStatic } from '../city/merge.js';

const G = D.GANTRY;
const RAIL_Z = [-0.06, 0.635];                 // 2 dầm dọc: sau | trước
const mat = (color, roughness, metalness) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const GRAPHITE = mat(0x3b4654, 0.5, 0.55);
const YELLOW = mat(0xf2b01e, 0.42, 0.3);
const ALU = mat(0xd5dbe1, 0.3, 0.8);
const BLACK = mat(0x14181d, 0.6, 0.3);
const SERVO = mat(0x1d4ed8, 0.45, 0.35);
const HOSE = { blue: mat(0x2563eb, 0.45, 0.05), red: mat(0xdc2626, 0.45, 0.05), black: mat(0x1b1f24, 0.7, 0.05) };

const lie = (m, axis) => { m.rotation[axis === 'x' ? 'z' : 'x'] = Math.PI / 2; return m; };   // trụ nằm dọc theo X hoặc Z
const tube = (pts, r, m) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 28, r, 8), m);

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(...repeat);
  return t;
}
const hazard = new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTex(64, 64, (g) => {
  g.fillStyle = '#facc15'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#111'; g.beginPath(); g.moveTo(0, 64); g.lineTo(32, 64); g.lineTo(64, 32); g.lineTo(64, 0); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(0, 32); g.lineTo(0, 0); g.lineTo(32, 0); g.closePath(); g.fill();
}, [3, 1]) });

/** Trục vít me: vân ren chéo để thấy rõ nó đang xoay */
function screw(len, r, turns) {
  const t = canvasTex(64, 16, (g) => {
    g.fillStyle = '#d7dde3'; g.fillRect(0, 0, 64, 16);
    g.strokeStyle = '#5b6672'; g.lineWidth = 4;
    for (const dy of [-16, 0, 16]) { g.beginPath(); g.moveTo(0, dy + 16); g.lineTo(64, dy); g.stroke(); }
  }, [1, turns]);
  return cyl(r, r, len, new THREE.MeshStandardMaterial({ map: t, roughness: 0.3, metalness: 0.75 }), { seg: 16 });
}

/** Động cơ servo nằm dọc trục X / Z: thân có cánh tản nhiệt, nắp sau, giắc điện */
function servo(axis, len, s) {
  const g = new THREE.Group();
  g.add(box(s, s, len, BLACK));
  for (let i = 0; i < 7; i++) g.add(box(s + 0.006, s + 0.006, 0.0035, GRAPHITE, { z: -len * 0.32 + (i * len) / 11 }));
  g.add(box(s * 0.86, s * 0.86, 0.014, SERVO, { z: len / 2 + 0.006 }));
  g.add(box(s * 0.4, 0.02, 0.03, ALU, { y: s / 2 + 0.01, z: len * 0.22 }));
  if (axis === 'x') g.rotation.y = Math.PI / 2;
  return g;
}

/** Xích dẫn cáp: các mắt xích chạy theo đường chữ U, đầu trên đi theo bộ phận chuyển động, đầu dưới cố định ở `fixed`. */
function dragChain({ axis, fixed, y, cross, r, length, w }) {
  const pitch = r * 0.62, n = Math.ceil(length / pitch);
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(pitch * 0.86, r * 0.62, w), BLACK, n);
  const rib = new THREE.InstancedMesh(new THREE.BoxGeometry(pitch * 0.4, r * 0.7, w * 1.1), GRAPHITE, n);
  mesh.frustumCulled = rib.frustumCulled = false;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const base = new THREE.Quaternion();
  if (axis === 'z') base.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);
  const roll = new THREE.Quaternion(), zAxis = new THREE.Vector3(0, 0, 1);
  const arc = Math.PI * r;
  /** a = vị trí đầu chuyển động trên trục */
  function place(a) {
    const bend = (a + fixed + arc - length) / 2;          // tâm đoạn uốn (phía âm của trục)
    const top = a - bend;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * pitch;
      let u, v, ang = 0;
      if (s < top) { u = a - s; v = 2 * r; }
      else if (s < top + arc) { const t = (s - top) / r; u = bend - Math.sin(t) * r; v = r + Math.cos(t) * r; ang = t; }
      else { u = bend + (s - top - arc); v = 0; }
      if (axis === 'x') p.set(u, y + v, cross); else p.set(cross, y + v, u);
      roll.setFromAxisAngle(zAxis, ang);
      q.copy(base).multiply(roll);
      m.compose(p, q, one);
      mesh.setMatrixAt(i, m); rib.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = rib.instanceMatrix.needsUpdate = true;
  }
  return { parts: [mesh, rib], place };
}

export function buildGantry() {
  const g = new THREE.Group();
  g.name = 'gantry';
  const Y = G.y, [zB, zF] = RAIL_Z, zMid = (zB + zF) / 2;

  // ================================================================ khung cố định
  const frame = new THREE.Group();
  const fx = 0.733;                                      // sát 2 vách hông
  for (const z of RAIL_Z) {
    const s = z === zF ? -1 : 1;                          // phía trong lòng giàn
    frame.add(box(1.44, 0.012, 0.05, GRAPHITE, { y: Y + 0.04, z }), box(1.44, 0.012, 0.05, GRAPHITE, { y: Y - 0.04, z }),
      box(1.44, 0.07, 0.012, GRAPHITE, { y: Y, z }));
    for (let i = 0; i <= 8; i++) frame.add(box(0.008, 0.07, 0.044, GRAPHITE, { x: -0.68 + i * 0.17, y: Y, z }));
    frame.add(box(1.40, 0.014, 0.018, ALU, { y: Y + 0.053, z }));                         // ray trượt
    for (let i = 0; i < 18; i++) frame.add(cyl(0.004, 0.004, 0.003, BLACK, { x: -0.66 + i * 0.078, y: Y + 0.0615, z, seg: 8 }));
    for (let i = 0; i < 88; i++) frame.add(box(0.008, 0.01, 0.012, ALU, { x: -0.69 + i * 0.0157, y: Y - 0.051, z }));      // thanh răng
    for (const sx of [-1, 1]) {
      const pz = z === zF ? 0.645 : z;
      frame.add(box(0.033, D.TOP - 0.03 - 1.02, 0.045, GRAPHITE, { x: sx * fx, y: (D.TOP - 0.03 + 1.02) / 2, z: pz }));  // cột
      frame.add(box(0.034, 0.06, 0.07, YELLOW, { x: sx * fx, y: 1.05, z: pz + s * 0.012 }));                             // đế bắt vách
      const brace = box(0.2, 0.022, 0.022, GRAPHITE, { x: sx * (fx - 0.075), y: Y + 0.135, z });
      brace.rotation.z = sx * Math.PI / 4;
      frame.add(brace);
      frame.add(box(0.06, 0.018, 0.052, hazard, { x: sx * 0.68, y: Y - 0.04, z }));
    }
    for (const x of [-0.69, 0.612]) frame.add(box(0.02, 0.05, 0.04, ALU, { x, y: Y + 0.005, z: z + s * 0.05 }));          // gối đỡ vít me
    const mt = servo('x', 0.1, 0.058);
    mt.position.set(0.675, Y + 0.005, z + s * 0.05);
    frame.add(mt);
  }
  for (const sx of [-1, 1]) frame.add(box(0.033, 0.07, zF - zB, GRAPHITE, { x: sx * fx, y: Y - 0.02, z: zMid }));
  for (const z of [zB, 0.645]) frame.add(box(1.44, 0.03, 0.03, GRAPHITE, { y: D.TOP - 0.06, z }));
  frame.add(box(0.78, 0.006, 0.06, ALU, { x: -0.2, y: Y + 0.045, z: zB - 0.06 }));            // máng đỡ xích cáp

  // bình tích khí + cụm van + ống dẫn phía sau
  frame.add(lie(cyl(0.085, 0.085, 0.46, SERVO, { x: -0.4, y: 1.62, z: -0.52 }), 'x'));
  for (const sx of [-1, 1]) {
    frame.add(lie(cyl(0.087, 0.087, 0.012, ALU, { x: -0.4 + sx * 0.17, y: 1.62, z: -0.52 }), 'x'));
    frame.add(box(0.03, 0.11, 0.14, GRAPHITE, { x: -0.4 + sx * 0.13, y: 1.5, z: -0.52 }));
  }
  frame.add(box(0.5, 0.02, 0.2, GRAPHITE, { x: -0.4, y: 1.44, z: -0.55 }));
  frame.add(lie(cyl(0.026, 0.026, 0.018, ALU, { x: -0.28, y: 1.71, z: -0.45 }), 'z'), cyl(0.006, 0.006, 0.05, ALU, { x: -0.28, y: 1.69, z: -0.47 }));
  frame.add(box(0.26, 0.05, 0.06, ALU, { x: -0.42, y: 1.86, z: -0.12 }));
  for (let i = 0; i < 5; i++) {
    const x = -0.52 + i * 0.05;
    frame.add(box(0.036, 0.055, 0.05, i % 2 ? GRAPHITE : BLACK, { x, y: 1.905, z: -0.12 }));
    frame.add(box(0.012, 0.006, 0.012, i % 2 ? YELLOW : HOSE.blue, { x, y: 1.935, z: -0.105 }));
    frame.add(tube([[x, 1.84, -0.12], [x, 1.78, -0.16], [x * 0.9, 1.74, -0.34], [-0.4 + (i - 2) * 0.03, 1.7, -0.5]], 0.005,
      [HOSE.blue, HOSE.black, HOSE.red, HOSE.black, HOSE.blue][i]));
  }
  g.add(bakeStatic(frame));

  // trục vít me X (xoay theo cầu trục)
  const screwX = RAIL_Z.map((z, i) => {
    const s = lie(screw(1.28, 0.011, 34), 'x');
    s.position.set(-0.04, Y + 0.005, z + (i ? -0.05 : 0.05));
    g.add(s);
    return s;
  });

  // ================================================================ cầu trục (chạy theo X)
  const bridge = new THREE.Group();
  bridge.name = 'gantryBridge';
  bridge.position.set(G.park, Y, 0);
  const bs = new THREE.Group();
  const bl = zF - zB + 0.05;
  for (const sx of [-1, 1]) {
    bs.add(box(0.04, 0.07, bl, YELLOW, { x: sx * 0.058, y: 0.12, z: zMid }));
    bs.add(box(0.016, 0.01, bl - 0.04, ALU, { x: sx * 0.058, y: 0.16, z: zMid }));
    for (let i = 0; i < 6; i++) bs.add(lie(cyl(0.02, 0.02, 0.043, BLACK, { x: sx * 0.058, y: 0.12, z: zMid - 0.26 + i * 0.104, seg: 20 }), 'x'));
  }
  for (const [i, z] of RAIL_Z.entries()) {
    const s = i ? -1 : 1;
    bs.add(box(0.2, 0.026, 0.062, GRAPHITE, { y: 0.076, z }));
    for (const x of [-0.07, 0.07]) {
      bs.add(box(0.05, 0.024, 0.044, ALU, { x, y: 0.064, z }));                              // con trượt bi
      bs.add(lie(cyl(0.013, 0.013, 0.07, BLACK, { x, y: 0.076, z, seg: 16 }), 'z'));
    }
    bs.add(box(0.05, 0.05, 0.038, ALU, { y: 0.012, z: z + s * 0.05 }), box(0.04, 0.045, 0.02, GRAPHITE, { y: 0.05, z: z + s * 0.045 }));   // đai ốc vít me
    bs.add(box(0.157, 0.05, 0.012, hazard, { y: 0.118, z: z - s * 0.03 }));
  }
  const mz = servo('z', 0.1, 0.06);
  mz.position.set(0, 0.12, zB - 0.085);
  bs.add(mz);
  bs.add(box(0.02, 0.03, 0.46, GRAPHITE, { x: 0.105, y: 0.145, z: 0.22 }));                    // máng đỡ xích cáp trục Z
  bs.add(box(0.06, 0.02, 0.05, GRAPHITE, { y: 0.135, z: zB - 0.04 }), box(0.05, 0.02, 0.05, GRAPHITE, { x: -0.02, y: 0.13, z: zB - 0.06 }));
  bridge.add(bakeStatic(bs));
  const screwZ = lie(screw(zF - zB - 0.02, 0.009, 18), 'z');
  screwZ.position.set(0, 0.145, zMid);
  bridge.add(screwZ);
  // đèn báo trên cầu trục: xanh = nghỉ, vàng = đang chạy
  const lampMat = emissive(0x22c55e, 1.4);
  bridge.add(cyl(0.012, 0.014, 0.03, lampMat, { x: -0.07, y: 0.175, z: zF - 0.03, seg: 16 }));
  g.add(bridge);

  // ================================================================ đầu trượt (chạy theo Z) + ống lồng
  const head = new THREE.Group();
  head.name = 'gantryHead';
  head.position.z = G.parkZ;
  const hs = new THREE.Group();
  hs.add(rbox(0.19, 0.022, 0.13, 0.004, GRAPHITE, { y: 0.182 }));
  for (const x of [-0.058, 0.058]) for (const z of [-0.04, 0.04]) hs.add(box(0.034, 0.014, 0.036, ALU, { x, y: 0.17, z }));
  hs.add(box(0.07, 0.05, 0.07, BLACK, { y: 0.214 }));
  for (let i = 0; i < 4; i++) hs.add(box(0.076, 0.003, 0.076, GRAPHITE, { y: 0.2 + i * 0.011 }));
  hs.add(box(0.05, 0.008, 0.05, SERVO, { y: 0.242 }));
  hs.add(box(0.058, 0.3, 0.058, ALU, { y: 0.03 }));                                             // ống ngoài
  for (const y of [-0.112, 0.06]) hs.add(box(0.066, 0.016, 0.066, GRAPHITE, { y }));
  hs.add(box(0.05, 0.014, 0.03, GRAPHITE, { x: 0.05, y: -0.108 }));
  hs.add(box(0.05, 0.012, 0.03, GRAPHITE, { x: 0.095, y: 0.21 }));                               // tai nối xích cáp
  head.add(bakeStatic(hs));
  bridge.add(head);
  const st2 = box(0.044, 0.34, 0.044, M.steel), st3 = box(0.03, 0.34, 0.03, ALU);
  const cap2 = box(0.052, 0.014, 0.052, GRAPHITE);
  head.add(st2, st3, cap2);
  // ống hơi xoắn đi theo đầu kẹp (kéo dài / co lại theo ống lồng)
  const coilPts = [];
  for (let i = 0; i <= 160; i++) { const a = (i / 160) * Math.PI * 2 * 9; coilPts.push(new THREE.Vector3(Math.cos(a) * 0.013, -i / 160, Math.sin(a) * 0.013)); }
  const coil = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 180, 0.003, 5), HOSE.blue);
  coil.position.set(0.06, -0.115, 0);
  head.add(coil);

  const hub = new THREE.Group();                // gốc = đáy ngón kẹp
  hub.name = 'gripperHub';
  head.add(hub);
  const HUB_TOP = 0.21;
  const us = new THREE.Group();
  us.add(cyl(0.04, 0.04, 0.034, BLACK, { y: 0.193, seg: 28 }), cyl(0.046, 0.046, 0.01, ALU, { y: 0.171, seg: 28 }));
  for (let i = 0; i < 6; i++) us.add(cyl(0.004, 0.004, 0.006, BLACK, { x: Math.cos(i * 1.047) * 0.036, y: 0.179, z: Math.sin(i * 1.047) * 0.036, seg: 8 }));
  us.add(box(0.03, 0.02, 0.03, SERVO, { x: 0.05, y: 0.192 }));
  hub.add(bakeStatic(us));
  const ringMat = emissive(0x22c55e, 1.2);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.0035, 8, 32), ringMat);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.162;
  hub.add(ring);

  // ---- cổ tay xoay + bộ kẹp
  const wrist = new THREE.Group();
  wrist.name = 'gripperWrist';
  hub.add(wrist);
  const ws = new THREE.Group();
  ws.add(rbox(0.16, 0.04, 0.07, 0.006, GRAPHITE, { y: 0.137 }), box(0.162, 0.012, 0.05, YELLOW, { y: 0.142 }));
  for (const x of [-0.05, 0.05]) ws.add(lie(cyl(0.014, 0.014, 0.09, ALU, { x, y: 0.152, seg: 18 }), 'z'));   // 2 xy-lanh kẹp
  for (const [x, m] of [[-0.066, HOSE.red], [0.066, HOSE.blue]]) ws.add(tube([[x * 0.5, 0.19, 0], [x * 1.1, 0.2, 0.01], [x * 1.25, 0.175, 0.02], [x, 0.155, 0.03]], 0.0035, m));
  wrist.add(bakeStatic(ws));
  const PAD = mat(0x16a34a, 0.75, 0.05);
  const fingers = [-1, 1].map((sz) => {
    const f = new THREE.Group();
    f.add(box(0.13, 0.022, 0.026, ALU, { y: 0.112 }));                                         // con trượt
    for (const x of [-0.055, 0.055]) {
      f.add(box(0.016, 0.062, 0.02, GRAPHITE, { x, y: 0.082 }));
      for (const y of [0.098, 0.062]) f.add(lie(cyl(0.011, 0.011, 0.024, M.steel, { x, y, seg: 16 }), 'x'));
      const web = box(0.008, 0.05, 0.014, YELLOW, { x: x * 0.62, y: 0.078 });
      web.rotation.z = -Math.sign(x) * 0.55;
      f.add(web);
    }
    f.add(box(0.17, 0.056, 0.009, GRAPHITE, { y: 0.034, z: sz * 0.0035 }));                     // hàm kẹp
    f.add(box(0.166, 0.058, 0.006, PAD, { y: 0.03, z: -sz * 0.004 }));                          // đệm cao su
    for (let i = 0; i < 9; i++) f.add(box(0.006, 0.056, 0.003, PAD, { x: -0.072 + i * 0.018, y: 0.03, z: -sz * 0.008 }));
    const baked = bakeStatic(f);
    wrist.add(baked);
    return { g: baked, sz };
  });
  const bars = [-1, 1].map((sx) => { const b = lie(cyl(0.006, 0.006, 1, M.steel, { x: sx * 0.05, y: 0.112, seg: 12 }), 'z'); wrist.add(b); return b; });

  // ================================================================ xích dẫn cáp
  const chainX = dragChain({ axis: 'x', fixed: 0.05, y: Y + 0.06, cross: zB - 0.06, r: 0.036, length: 0.72, w: 0.04 });
  const chainZ = dragChain({ axis: 'z', fixed: 0.2, y: 0.172, cross: 0.105, r: 0.026, length: 0.5, w: 0.026 });
  g.add(...chainX.parts);
  bridge.add(...chainZ.parts);

  const last = { x: NaN, z: NaN, t: -1e9, busy: null };
  const grip = {
    bridge, head, hub, wrist, yaw: 0,
    /** đáy ngón kẹp ở độ cao y (tọa độ trạm) */
    setBottom(y) {
      const local = y - Y, top = local + HUB_TOP;
      hub.position.y = local;
      const b2 = (-0.12 + top) / 2 - 0.03;                 // ống giữa luôn ở lưng chừng
      st2.position.y = b2 + 0.17;
      cap2.position.y = b2 + 0.006;
      st3.position.y = top + 0.17;
      coil.scale.y = Math.max(0.03, -0.115 - top + 0.012);
      grip.bottom = y;
    },
    /** khoảng cách 2 hàm kẹp (m) */
    setSpread(s) {
      fingers.forEach(({ g: f, sz }) => { f.position.z = sz * s / 2; });
      bars.forEach((b) => { b.scale.y = s + 0.03; });
      grip.spread = s;
    },
    /** xoay cổ tay (rad): hàm kẹp song song với trục dài của vật */
    setYaw(a) { wrist.rotation.y = a; grip.yaw = a; },
    /** mỗi khung hình: vít me xoay, xích cáp chạy theo, đèn báo */
    update() {
      const x = bridge.position.x, z = head.position.z;
      const moving = x !== last.x || z !== last.z || grip.bottom !== last.b || grip.spread !== last.s;
      if (x !== last.x) { screwX.forEach((s) => { s.rotation.x = x * 120; }); chainX.place(x - 0.02); last.x = x; }
      if (z !== last.z) { screwZ.rotation.y = z * 120; chainZ.place(z); last.z = z; }
      last.b = grip.bottom; last.s = grip.spread;
      if (moving) last.t = performance.now();
      const busy = performance.now() - last.t < 700;
      if (busy !== last.busy) {
        last.busy = busy;
        for (const m of [lampMat, ringMat]) { m.color.set(busy ? 0xf59e0b : 0x22c55e); m.emissive.copy(m.color); }
      }
    },
  };
  grip.setBottom(G.raised);
  grip.setSpread(0.12);
  grip.update();
  return { group: g, grip };
}
