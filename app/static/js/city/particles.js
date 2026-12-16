// Hệ hạt đơn giản (THREE.Points + shader): lửa (cộng sáng), tia nước, sương mù / mây.
// Vị trí hạt tính trên CPU trong hệ tọa độ của group cha (khung phố), mỗi khung hình cập nhật lại bộ đệm.
import * as THREE from 'three';

const VERT = `
  attribute float aT;      // age / life: 0 .. 1 (< 0 = unused)
  attribute float aSeed;
  uniform float uSize, uGrow, uScale;
  varying float vT; varying float vSeed;
  void main() {
    vT = aT; vSeed = aSeed;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float s = aT < 0.0 ? 0.0 : uSize * (1.0 + uGrow * aT) * (0.75 + 0.5 * aSeed);
    gl_PointSize = s * uScale / max(0.5, -mv.z);
  }`;
const FRAG = {
  fire: `
    varying float vT; varying float vSeed;
    void main() {
      if (vT < 0.0) discard;
      vec2 p = gl_PointCoord - 0.5; float r = length(p);
      if (r > 0.5) discard;
      float soft = smoothstep(0.5, 0.0, r);
      vec3 hot = vec3(1.0, 0.95, 0.75), mid = vec3(1.0, 0.55, 0.12), cool = vec3(0.75, 0.12, 0.03);
      vec3 c = vT < 0.25 ? mix(hot, mid, vT / 0.25) : mix(mid, cool, (vT - 0.25) / 0.75);
      float a = soft * (1.0 - vT) * (vT < 0.03 ? vT / 0.03 : 1.0) * 0.8;
      gl_FragColor = vec4(c * a, a);
    }`,
  water: `
    varying float vT; varying float vSeed;
    uniform vec3 uColor;
    void main() {
      if (vT < 0.0) discard;
      vec2 p = gl_PointCoord - 0.5; float r = length(p);
      if (r > 0.5) discard;
      float a = smoothstep(0.5, 0.1, r) * (1.0 - vT * vT) * 0.75;
      gl_FragColor = vec4(uColor * (0.85 + 0.15 * vSeed), a);
    }`,
  mist: `
    varying float vT; varying float vSeed;
    uniform vec3 uColor; uniform float uOpacity;
    void main() {
      if (vT < 0.0) discard;
      vec2 p = gl_PointCoord - 0.5; float r = length(p);
      float a = smoothstep(0.5, 0.0, r) * sin(3.14159 * vT) * uOpacity;
      gl_FragColor = vec4(uColor, a);
    }`,
};

/**
 * makeParticles({ n, kind: 'fire'|'water'|'mist', size, grow, gravity, drag, color })
 * -> { points, emit(pos, vel, life), update(dt), alive }
 */
export function makeParticles({ n = 1500, kind = 'fire', size = 1.2, grow = 2, gravity = 0, drag = 0, color = 0xdff3ff, opacity = 0.5 } = {}) {
  const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), age = new Float32Array(n), life = new Float32Array(n);
  const t = new Float32Array(n).fill(-1), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) seed[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aT', new THREE.BufferAttribute(t, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uSize: { value: size }, uGrow: { value: grow }, uScale: { value: 600 }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
    vertexShader: VERT, fragmentShader: FRAG[kind], transparent: true, depthWrite: false,
    blending: kind === 'fire' ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 3;
  let next = 0, alive = 0;
  return {
    points, mat,
    get alive() { return alive; },
    emit(p, v, l) {
      const i = next; next = (next + 1) % n;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      vel[i * 3] = v.x; vel[i * 3 + 1] = v.y; vel[i * 3 + 2] = v.z;
      age[i] = 0; life[i] = l; t[i] = 0;
    },
    update(dt) {
      alive = 0;
      const k = Math.max(0, 1 - drag * dt);
      for (let i = 0; i < n; i++) {
        if (t[i] < 0) continue;
        age[i] += dt;
        if (age[i] >= life[i]) { t[i] = -1; continue; }
        alive++;
        vel[i * 3 + 1] -= gravity * dt;
        vel[i * 3] *= k; vel[i * 3 + 1] *= k; vel[i * 3 + 2] *= k;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        t[i] = age[i] / life[i];
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aT.needsUpdate = true;
    },
    /** cỡ hạt theo chiều cao khung hình (gọi khi đổi kích thước cửa sổ) */
    setViewport(h) { mat.uniforms.uScale.value = h * 0.9; },
  };
}
