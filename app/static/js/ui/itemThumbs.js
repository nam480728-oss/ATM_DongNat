// Ảnh nhỏ của từng loại rác cho bảng "Rác trong tay bạn": chụp từ chính mô hình 3D, khỏi cần bộ ảnh riêng.
import * as THREE from 'three';
import { ITEM_TYPES, createItem } from '../items/itemFactory.js';
import { disposeItem } from '../items/trashManager.js';

const SIZE = 192;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const maps = (item) => {
  const out = [];
  item.traverse((o) => { for (const m of o.isMesh ? [o.material].flat() : []) if (m.map) out.push(m.map); });
  return out;
};

/** Gọi onThumb(type, dataURL) lần lượt, mỗi loại một nhịp để không làm khựng cảnh chính */
export async function itemThumbs(ctx, onThumb) {
  const { renderer } = ctx;
  const scene = new THREE.Scene();
  scene.environment = ctx.scene.environment;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xdfe9e2, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(1, 3, 2);
  scene.add(sun);
  const cam = new THREE.PerspectiveCamera(26, 1, 0.01, 10);
  const rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 4 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const px = new Uint8Array(SIZE * SIZE * 4);
  const cv = document.createElement('canvas'); cv.width = cv.height = SIZE;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const out = document.createElement('canvas'); out.width = out.height = SIZE;
  const og = out.getContext('2d');
  const old = new THREE.Color();
  for (const type of Object.keys(ITEM_TYPES)) {
    const item = createItem(type);
    item.traverse((o) => {
      for (const m of o.isMesh ? [o.material].flat() : []) if (m.transmission) { m.transmission = 0; m.transparent = true; m.opacity = 0.62; }
    });
    scene.add(item);
    item.rotation.set(0.35, -0.6, 0.5);
    for (let k = 0; k < 30 && maps(item).some((t) => t.image === undefined || t.image?.complete === false); k++) await sleep(100);
    const box = new THREE.Box3().setFromObject(item), s = box.getBoundingSphere(new THREE.Sphere());
    cam.position.copy(s.center).add(new THREE.Vector3(0, 0.45, 1).setLength(s.radius / Math.sin(THREE.MathUtils.degToRad(13)) * 0.94));
    cam.lookAt(s.center);
    renderer.getClearColor(old);
    const alpha = renderer.getClearAlpha(), prev = renderer.getRenderTarget();
    renderer.setClearColor(0xffffff, 0);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, SIZE, SIZE, px);
    renderer.setRenderTarget(prev);
    renderer.setClearColor(old, alpha);
    const img = g.createImageData(SIZE, SIZE), row = SIZE * 4;
    for (let y = 0; y < SIZE; y++) img.data.set(px.subarray((SIZE - 1 - y) * row, (SIZE - y) * row), y * row);
    g.putImageData(img, 0, 0);
    // cắt sát vật cho ảnh nhỏ dễ nhìn
    let x0 = SIZE, y0 = SIZE, x1 = 0, y1 = 0;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (img.data[y * row + x * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const side = Math.max(x1 - x0, y1 - y0, 8) + 4;
    og.clearRect(0, 0, SIZE, SIZE);
    og.drawImage(cv, (x0 + x1 - side) / 2, (y0 + y1 - side) / 2, side, side, 0, 0, SIZE, SIZE);
    onThumb(type, out.toDataURL('image/png'));
    scene.remove(item);
    disposeItem(item);
    await sleep(60);
  }
  rt.dispose();
}
