// Khung phố quanh trạm (dùng chung mọi khu): vỉa hè có 3 trạm đứng thẳng hàng, lòng đường (hoặc quảng trường lát đá
// ở khu không có xe), vỉa hè đối diện có cửa hàng PEACE Mart, đèn, ghế, bồn cây. Cảnh xa (biển, sông, cầu, tượng, núi)
// do module của từng khu dựng (city/areas/, chọn ở city/layout.js).
//
// Trạm ĐANG DÙNG luôn nằm ở gốc tọa độ (đủ cơ cấu + vật lý). Cả khung phố là 1 group dời theo trục X:
// chọn trạm khác -> camera bay tới bản sao của trạm đó -> dời khung phố để trạm đó về gốc, đổi kết nối sang trạm đó.
// 2 trạm còn lại là bản sao tĩnh (mesh đã gộp theo vật liệu, không vật lý / không đèn) -> nhẹ máy.
import * as THREE from 'three';
import { asphaltTexture, labelTexture, pavingTexture } from '../station/textures.js';
import { buildStation } from '../station/body.js';
import { M } from '../station/materials.js';
import { D } from '../station/dims.js';
import { bakeStatic, freeze } from './merge.js';
import { buildCrowd } from './people.js';
import { bench, mesh, planter, streetLamp } from '../world.js';
import { VIEWS, flyTo } from '../ui/viewButtons.js';
import { toast } from '../ui/toast.js';
import { AREA, L } from './layout.js';

export { L };

// ============================================================ dựng toàn cảnh
export function buildStreet(ctx) {
  const city = new THREE.Group();
  city.name = 'city';
  const decor = new THREE.Group();           // đồ tĩnh sẽ gộp theo vật liệu
  const H = L.HALF;
  const pave = (z1, z2, tex) => {
    const t = tex || pavingTexture();
    t.repeat.set((H * 2) / 2.4, (z2 - z1) / 2.4);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(H * 2, z2 - z1), new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, color: L.PAVE_COLOR ?? 0xffffff }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0, (z1 + z2) / 2);
    m.receiveShadow = true;
    city.add(m);
    return m;
  };

  // ---- vỉa hè bên trạm + vỉa hè đối diện (kéo sâu thêm 6 m dưới chân dãy nhà / cửa hàng)
  pave(L.WALK.z1, L.WALK.z2);
  const cars = L.ROAD.cars;
  if (cars) pave(L.OPP.z1, L.OPP.z2 + 6);
  else pave(L.WALK.z2 - 0.01, L.OPP.z2 + 6);          // không có xe: quảng trường liền một mảng

  if (cars) {
    // ---- bó vỉa + lòng đường + vạch kẻ
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xb8b4ac, roughness: 0.85 });
    decor.add(mesh(new THREE.BoxGeometry(H * 2, 0.15, 0.25), curbMat, 0, -0.075, L.WALK.z2 + 0.12));
    decor.add(mesh(new THREE.BoxGeometry(H * 2, 0.15, 0.25), curbMat, 0, -0.075, L.OPP.z1 - 0.12));
    const asph = asphaltTexture();
    const roadW = L.ROAD.z2 - L.ROAD.z1;
    asph.repeat.set(H / 2, roadW * 3 / 7);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(H * 2, roadW), new THREE.MeshStandardMaterial({ map: asph, roughness: 0.95 }));
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, -0.15, (L.ROAD.z1 + L.ROAD.z2) / 2);
    road.receiveShadow = true;
    city.add(road);
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f4, roughness: 0.7 });
    const mid = (L.ROAD.z1 + L.ROAD.z2) / 2;
    const marks = roadW > 10 ? [mid - roadW / 4, mid + roadW / 4] : [];    // đường 4 làn: thêm vạch chia làn
    for (let x = -H + 1; x < H; x += 3) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.12), lineMat);
      l.rotation.x = -Math.PI / 2; l.position.set(x, -0.148, mid);
      decor.add(l);
      for (const z of marks) {
        const k = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.1), lineMat);
        k.rotation.x = -Math.PI / 2; k.position.set(x + 0.8, -0.148, z);
        decor.add(k);
      }
    }
    if (roadW > 10) {      // dải phân cách đôi màu vàng ở giữa đường lớn
      const yellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.7 });
      for (const dz of [-0.12, 0.12]) {
        const l = new THREE.Mesh(new THREE.PlaneGeometry(H * 2, 0.1), yellow);
        l.rotation.x = -Math.PI / 2; l.position.set(0, -0.147, mid + dz);
        decor.add(l);
      }
    }
    // vạch qua đường trước cửa hàng
    if (L.CROSSWALK) {
      for (let k = 0; k < 8; k++) {
        const l = new THREE.Mesh(new THREE.PlaneGeometry(0.45, roadW - 0.6), lineMat);
        l.rotation.x = -Math.PI / 2; l.position.set(L.SHOP.x - 1.9 + k * 0.55, -0.146, mid);
        decor.add(l);
      }
    }
  }

  // ---- đèn đường, ghế, bồn cây
  for (const [x, z, r] of L.BENCHES) decor.add(bench(x, z, r));
  for (const [x, z] of L.PLANTERS) decor.add(planter(x, z));
  for (const x of L.LAMPS_WALK) decor.add(streetLamp(x, L.WALK.z2 - 0.25));
  for (const x of L.LAMPS_OPP) decor.add(streetLamp(x, L.OPP.z1 + 0.25, Math.PI));

  // ---- cảnh riêng của khu
  const far = AREA.build(ctx, { city, decor }) || {};

  // gộp đồ tĩnh theo vật liệu
  const baked = bakeStatic(decor);
  baked.name = 'decor';
  city.add(baked);

  const crowd = buildCrowd(far.crowd || { walkLanes: [] });
  city.add(crowd.group);

  freeze(city);
  ctx.scene.add(city);
  return {
    city, crowd, far,
    update(dt, t, cam) {
      far.update?.(dt, t);
      crowd.update(dt, t, cam);
    },
  };
}

// ============================================================ 3 trạm + chuyển trạm
function codePlateTex(code) {
  return labelTexture(`MÃ TRẠM ${code || '—'}`, { bg: '#0f172a', fg: '#ffffff', w: 1024, h: 180, size: 92, weight: 800 });
}

/** Biển mã trạm gắn mặt trước (bên phải, trên màn hình) */
export function addCodePlate(stationRoot, code) {
  const mat = new THREE.MeshStandardMaterial({ map: codePlateTex(code), roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.15 });
  mat.emissiveMap = mat.map;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.053), mat);
  m.position.set(0.58, 1.93, D.FRONT + 0.003);
  m.name = 'codePlate';
  stationRoot.add(m);
  return {
    mesh: m,
    set(c) { mat.map.dispose(); mat.map = codePlateTex(c); mat.emissiveMap = mat.map; mat.needsUpdate = true; },
  };
}

function labelSprite(info, active) {
  const c = document.createElement('canvas'); c.width = 640; c.height = 150;
  const g = c.getContext('2d');
  g.fillStyle = active ? '#15803d' : '#ffffff';
  g.beginPath(); g.roundRect(4, 4, 632, 142, 36); g.fill();
  g.fillStyle = active ? '#fff' : '#14532d'; g.textAlign = 'center';
  g.font = '800 56px "Be Vietnam Pro", Arial';
  g.fillText(info.code || `Trạm ${info.id}`, 320, 68);
  g.font = '600 34px "Be Vietnam Pro", Arial'; g.fillStyle = active ? '#fff' : '#53655a';
  g.fillText(active ? 'Đang dùng trạm này' : 'Bấm vào trạm để sang dùng', 320, 118);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  // ban đêm (ui/night.js) bảng tên tối bớt để không bị lóa (bloom)
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, color: document.body.classList.contains('night') ? 0x7a7a7a : 0xffffff }));
  s.name = 'stationLabel';
  s.scale.set(1.5, 0.35, 1);
  s.renderOrder = 5;
  return s;
}

/**
 * setupStations(ctx, street): bản sao tĩnh cho 3 vị trí + biển tên nổi + chuyển trạm.
 * window.STREET = [{id, code, name, ...}] (trái -> phải); trạm đang dùng = window.STATION_ID.
 */
export function setupStations(ctx, street) {
  const infos = (window.STREET && window.STREET.length) ? window.STREET : [{ id: window.STATION_ID || 1, code: '' }];
  const slots = infos.map((info, i) => ({ info, x: L.SLOT_X[infos.length === 1 ? 1 : i] ?? (i - 1) * 7 }));
  let active = Math.max(0, slots.findIndex((s) => s.info.id === window.STATION_ID));
  const city = street.city;

  // kính khúc xạ (transmission) tốn 1 lượt vẽ cả cảnh -> bản sao dùng kính trong suốt thường
  const simpleGlass = new THREE.MeshStandardMaterial({ color: 0xcfe9dc, roughness: 0.2, transparent: true, opacity: 0.35, depthWrite: false });
  const swap = (m) => (m === M.glass || m.transmission > 0 ? simpleGlass : m);
  const pick = (ctx.extraPickables ||= []);
  for (const [i, s] of slots.entries()) {
    const st = buildStation({ prices: ctx.state?.prices });
    addCodePlate(st.root, s.info.code);
    // lòng khoang nạp tối (bản sao không có cơ cấu bên trong)
    st.root.add(mesh(new THREE.BoxGeometry(D.DOOR.x2 - D.DOOR.x1, D.DOOR.y2 - D.DOOR.y1, 0.4), M.cavity,
      (D.DOOR.x1 + D.DOOR.x2) / 2, (D.DOOR.y1 + D.DOOR.y2) / 2, D.FRONT - 0.22));
    const clone = bakeStatic(st.root, { swap });
    clone.position.set(s.x, 0, 0);
    clone.name = `stationClone_${s.info.id}`;
    clone.userData.action = 'station';
    clone.userData.hint = `Trạm ${s.info.id} · ${s.info.code} – bấm để sang dùng trạm này`;
    clone.userData.onClick = () => {
      // điều khiển nhân vật: phải đi bộ tới trạm rồi bấm E
      if (ctx.player?.walking) { toast(`Đi bộ tới Trạm ${s.info.id} rồi bấm E để dùng`, 'info'); return; }
      select(i);
    };
    // bóng đổ giả dưới chân bản sao (nằm ngoài vùng bóng đổ thật của mặt trời)
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.004;
    clone.add(blob);
    city.add(clone);
    pick.push(clone);
    s.clone = clone;
    st.root.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    const label = labelSprite(s.info, i === active);
    label.position.set(s.x, 3.32, 0.2);
    city.add(label);
    s.label = label;
  }

  const plate = addCodePlate(ctx.station.root, slots[active].info.code);

  function place() {
    city.position.x = -slots[active].x;
    city.updateMatrix();
    slots.forEach((s, i) => {
      s.clone.visible = i !== active;
      const fresh = labelSprite(s.info, i === active);
      s.label.material.map.dispose(); s.label.material.map = fresh.material.map;
      s.label.visible = i !== active;      // trạm đang dùng đã có biển mã trên thân, khỏi che tầm nhìn
    });
    city.updateMatrixWorld(true);
    plate.set(slots[active].info.code);
    document.title = `${slots[active].info.code || `Trạm ${slots[active].info.id}`} · ${window.AREA} – Demo 3D PEACE`;
    const sel = document.getElementById('station-select');
    if (sel) sel.value = String(slots[active].info.id);
  }
  place();
  window.addEventListener('peace:lang', place);          // vẽ lại biển tên nổi
  city.matrixWorldAutoUpdate = false;     // khung phố đứng yên: không tính lại ma trận mỗi khung hình

  /** Trạm rảnh (không có người dùng / vật đang chạy) mới được rời đi */
  function idle() {
    const s = ctx.serverState || {};
    const T = ctx.trash || {};
    return s.state === 'IDLE' && !s.intake_busy && !s.sorter?.running && !s.sorter?.belt_busy
      && !(T.tray?.length) && !(T.falling?.length) && !(T.belt?.length)
      && !ctx.mech?.doorOpen && !ctx.mech?.drawerOut && !ctx.rear?.open;
  }

  let moving = false;
  async function select(i, { fly = true } = {}) {
    if (i === active || moving || !slots[i]) return false;
    if (!idle()) {
      toast('Hãy kết thúc phiên và đóng cửa trạm hiện tại trước khi sang trạm khác', 'warning');
      return false;
    }
    moving = true;
    ctx.shop?.close(false);
    const dx = slots[i].x - slots[active].x;
    const v = VIEWS.overview;
    if (fly) {
      await new Promise((res) => {
        flyTo(ctx.camera, ctx.controls, { pos: [v.pos[0] + dx, v.pos[1], v.pos[2]], target: [v.target[0] + dx, v.target[1], v.target[2]] }, 1.4);
        setTimeout(res, 1450);
      });
    }
    // trạm mới về gốc tọa độ: dời khung phố + camera cùng lúc (không thấy giật)
    active = i;
    ctx.camera.position.x -= dx;
    ctx.controls.target.x -= dx;
    ctx.controls.update();
    place();
    ctx.player?.onCityShift(dx);
    const id = slots[i].info.id;
    window.STATION_ID = id;
    history.replaceState(null, '', `?station=${id}`);
    ctx.bridge.switchStation(id);
    if (ctx.screenIframe) ctx.screenIframe.src = `/screen?station=${id}`;
    toast(`Đang dùng Trạm ${id} · ${slots[i].info.code}`, 'info');
    moving = false;
    return true;
  }

  return {
    slots,
    get active() { return active; },
    select,
    selectById: (id, opts) => select(slots.findIndex((s) => s.info.id === Number(id)), opts),
    idle,
    has: (id) => slots.some((s) => s.info.id === Number(id)),
    /** tọa độ X phố -> X trong scene */
    toWorld: (x) => x - slots[active].x,
  };
}
