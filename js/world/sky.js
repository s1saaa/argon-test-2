// НЕБЕ: градиент + слънце + бавно движещи се облаци (shader), смяна по време на деня.
// От небето се прави и environment map – отраженията и общата светлина по всички материали.
import * as THREE from 'three';

const vert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww; // винаги най-отзад
  }`;
const frag = /* glsl */ `
  uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunColor; uniform vec3 sunDir;
  uniform float time; uniform float cloud;
  varying vec3 vDir;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(horizon, top, smoothstep(0.0, 0.55, h));
    col = mix(col, bottom, smoothstep(0.0, -0.25, h));
    float s = max(dot(d, normalize(sunDir)), 0.0);
    col += sunColor * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.45 + pow(s, 3.0) * 0.12);
    if (h > 0.0) {
      vec2 uv = d.xz / (h + 0.18) * 0.9 + vec2(time * 0.004, time * 0.002);
      float c = smoothstep(0.42, 0.78, fbm(uv)) * cloud * smoothstep(0.0, 0.2, h);
      vec3 cc = mix(horizon * 1.08, sunColor, 0.18 * pow(s, 2.0));
      col = mix(col, cc, c * 0.75);
    }
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// ключови моменти от деня: k 0 = утро, 1 = залез, 1.12 = нощ
const KEYS = [
  { k: 0, top: 0x5c6f82, horizon: 0xaab4be, sun: 0xffe2c4 },
  { k: 0.5, top: 0x667d93, horizon: 0xb9c2cb, sun: 0xfff0dc },
  { k: 0.85, top: 0x56657d, horizon: 0xcfa486, sun: 0xffa060 },
  { k: 1.0, top: 0x353a54, horizon: 0xa0624a, sun: 0xff6a3a },
  { k: 1.12, top: 0x0c1428, horizon: 0x27304a, sun: 0x000000 }, // лунна синя нощ
];
function sample(k, field, out) {
  let i = 0;
  while (i < KEYS.length - 2 && k > KEYS[i + 1].k) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = Math.max(0, Math.min(1, (k - a.k) / (b.k - a.k)));
  return out.setHex(a[field]).lerp(new THREE.Color(b[field]), t);
}

export function createSky(renderer) {
  const uniforms = {
    top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, bottom: { value: new THREE.Color(0x3a3f45) },
    sunColor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 0.2, -1) },
    time: { value: 0 }, cloud: { value: 0.75 },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, side: THREE.BackSide, depthWrite: false, fog: false });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;

  // отделна мини-сцена за environment map
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat));
  const pmrem = renderer ? new THREE.PMREMGenerator(renderer) : null;
  let envRT = null, lastEnvK = -1;

  return {
    mesh, uniforms,
    horizon: uniforms.horizon.value,
    top: uniforms.top.value,
    sunColor: uniforms.sunColor.value,
    setTime(k) {
      sample(k, 'top', uniforms.top.value);
      sample(k, 'horizon', uniforms.horizon.value);
      sample(k, 'sun', uniforms.sunColor.value);
      const kk = Math.min(k, 1.1), az = Math.PI * (0.15 + 0.7 * Math.min(kk, 1));
      const elev = Math.sin(Math.PI * Math.min(kk, 1)) * 0.42 - 0.04 - Math.max(0, kk - 1) * 0.5;
      uniforms.sunDir.value.set(-Math.cos(az) * Math.cos(elev), Math.sin(elev), -Math.sin(az) * Math.cos(elev)).normalize();
    },
    // обновява отраженията само при осезаема промяна (евтино)
    updateEnv(scene, k) {
      if (!pmrem || Math.abs(k - lastEnvK) < 0.04) return;
      lastEnvK = k;
      const rt = pmrem.fromScene(envScene, 0.04);
      if (envRT) envRT.dispose();
      envRT = rt;
      scene.environment = rt.texture;
    },
    update(camPos, t) {
      mesh.position.copy(camPos);
      uniforms.time.value = t;
    },
  };
}
