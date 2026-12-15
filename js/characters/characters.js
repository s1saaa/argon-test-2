// РЕГИСТЪР НА ГЕРОИТЕ И СЪЩЕСТВАТА
// Сложи .glb файла на посочения път и играта го зарежда сама:
// мащабира го до ръста (height), стъпва го на земята и пуска анимацията (anim).
// Ако файлът липсва, се показва временен заместител.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/';
THREE.Cache.enabled = true; // един файл се тегли веднъж, дори за няколко вълка

export const CHARACTERS = {
  // Аргон – виждат го координаторите в 3D изгледа (във VR е от първо лице)
  argon: {
    name: 'Argon', file: 'models/characters/argon.glb',
    height: 1.88, anim: 'idle', placeholder: () => placeholderArgon(), // анимации: idle, walk
  },
  // Вълците: спокоен модел (ходене, тичане) и агресивен модел (атака с оголени зъби, смърт)
  wolf_calm: {
    name: 'Wolf', file: 'models/creatures/wolf_calm.glb',
    height: 1.05, anim: 'walk', placeholder: () => placeholderWolf(),
  },
  wolf_angry: {
    name: 'Wolf (attacking)', file: 'models/creatures/wolf_angry.glb',
    height: 0.96, anim: 'attack', placeholder: () => placeholderWolf(),
  },
  // Духовете на клана – появяват се до предмета, който координаторът посочи
  spirit_woodcutter: { name: 'Torgrim the Woodcutter', file: 'models/characters/spirit_woodcutter.glb', height: 1.92, color: 0xffb84d, ghost: true, anim: 'idle', placeholder: () => placeholderSpirit(0xffb84d, 'axe') },
  spirit_stonemason: { name: 'Halvard the Stonemason', file: 'models/characters/spirit_stonemason.glb', height: 1.78, color: 0xb9d3ef, ghost: true, anim: 'idle', placeholder: () => placeholderSpirit(0xb9d3ef, 'pick') },
  spirit_hunter: { name: 'Eyvind the Hunter', file: 'models/characters/spirit_hunter.glb', height: 1.85, color: 0x7ddc6a, ghost: true, anim: 'idle', placeholder: () => placeholderSpirit(0x7ddc6a, 'bow') },
  spirit_blacksmith: { name: 'Sigrun the Blacksmith', file: 'models/characters/spirit_blacksmith.glb', height: 1.75, color: 0xff7a5a, ghost: true, anim: 'idle', placeholder: () => placeholderSpirit(0xff7a5a, 'hammer') },
};

let loader = null;
export function initLoaders(renderer) {
  const draco = new DRACOLoader().setDecoderPath(THREE_CDN + 'libs/draco/gltf/');
  const ktx2 = new KTX2Loader().setTranscoderPath(THREE_CDN + 'libs/basis/').detectSupport(renderer);
  loader = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
}

// зарежда произволен .glb (напр. дървета)
export function loadModel(url) {
  return loader.loadAsync(url);
}

export async function loadCharacter(id) {
  const def = CHARACTERS[id];
  let root, mixer = null, actions = {};
  try {
    const gltf = await loader.loadAsync(def.file);
    const model = gltf.scene;
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    model.scale.setScalar(def.height / Math.max(size.y, 0.001));
    model.position.y -= new THREE.Box3().setFromObject(model).min.y;
    model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    root = new THREE.Group();
    root.add(model);
    if (gltf.animations.length) {
      mixer = new THREE.AnimationMixer(model);
      gltf.animations.forEach((clip) => (actions[clip.name.toLowerCase()] = mixer.clipAction(clip)));
      const want = Object.keys(actions).find((n) => n.includes(def.anim)) || Object.keys(actions)[0];
      actions[want].play();
    }
  } catch (e) {
    console.info(`[characters] ${def.file} not found – using placeholder.`);
    root = def.placeholder();
  }
  const mats = def.ghost ? ghostify(root, def.color) : [];
  root.userData.setOpacity = (o) => mats.forEach((m) => (m.opacity = o * m.userData.baseOpacity));
  // play('run') – смяна на анимация, ако моделът я има
  // play('run') – смяна на анимация; { once: true } – изпълнява се веднъж и спира на последния кадър (смърт)
  root.userData.play = (name, { once = false, timeScale = 1 } = {}) => {
    const key = Object.keys(actions).find((n) => n.includes(name));
    if (!key) return null;
    const act = actions[key];
    Object.values(actions).forEach((a) => a !== act && a.fadeOut(0.3));
    act.reset();
    act.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat);
    act.clampWhenFinished = once;
    act.timeScale = timeScale;
    act.fadeIn(0.3).play();
    return act;
  };
  root.userData.actions = actions;
  return { root, mixer, def };
}

function ghostify(root, color) {
  const mats = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const cloned = list.map((m) => {
      const c = m.clone();
      c.transparent = true;
      c.depthWrite = false;
      c.userData.baseOpacity = 0.55;
      c.opacity = 0.55;
      if (c.emissive) { c.emissive.setHex(color); c.emissiveIntensity = 0.7; }
      mats.push(c);
      return c;
    });
    o.material = Array.isArray(o.material) ? cloned : cloned[0];
  });
  return mats;
}

// ---------- Заместители (докато дойдат истинските модели) ----------
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
function add(g, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  g.add(m);
  return m;
}

function placeholderSpirit(color, tool) {
  const mat = std(color, { roughness: 0.6 });
  const g = new THREE.Group();
  add(g, new THREE.ConeGeometry(0.42, 1.3, 12, 1, true), mat, 0, 0.7, 0);
  add(g, new THREE.CapsuleGeometry(0.2, 0.7, 4, 10), mat, 0, 1.15, 0);
  add(g, new THREE.SphereGeometry(0.15, 14, 10), mat, 0, 1.72, 0);
  add(g, new THREE.ConeGeometry(0.1, 0.25, 8), mat, 0, 1.55, 0.1, Math.PI);
  if (tool === 'bow') add(g, new THREE.TorusGeometry(0.55, 0.015, 6, 20, Math.PI), mat, 0, 1.25, -0.22, 0, 0, Math.PI / 2);
  else {
    add(g, new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6), mat, 0.32, 1.0, 0.1);
    const head = tool === 'axe' ? new THREE.BoxGeometry(0.04, 0.2, 0.18) : tool === 'pick' ? new THREE.BoxGeometry(0.04, 0.06, 0.45) : new THREE.BoxGeometry(0.12, 0.12, 0.2);
    add(g, head, mat, 0.32, 1.42, tool === 'axe' ? 0.18 : 0.1);
  }
  return g;
}

function placeholderArgon() {
  const g = new THREE.Group();
  const tunic = std(0x3d4a34), fur = std(0x6b6258, { flatShading: true }), skin = std(0xc89a7a), hair = std(0xb08a4a), leather = std(0x3a2a1e);
  add(g, new THREE.CylinderGeometry(0.09, 0.08, 0.85, 8), leather, -0.12, 0.43, 0);
  add(g, new THREE.CylinderGeometry(0.09, 0.08, 0.85, 8), leather, 0.12, 0.43, 0);
  add(g, new THREE.CylinderGeometry(0.24, 0.3, 0.75, 10), tunic, 0, 1.2, 0);
  add(g, new THREE.ConeGeometry(0.42, 1.1, 10, 1, true), fur, 0, 1.15, -0.05); // наметало от вълча кожа
  add(g, new THREE.SphereGeometry(0.13, 14, 10), skin, 0, 1.7, 0);
  add(g, new THREE.ConeGeometry(0.11, 0.22, 8), hair, 0, 1.56, 0.08, Math.PI); // брада
  add(g, new THREE.SphereGeometry(0.135, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), hair, 0, 1.72, -0.01); // коса
  add(g, new THREE.CylinderGeometry(0.06, 0.05, 0.7, 8), tunic, -0.32, 1.15, 0, 0, 0, 0.15);
  add(g, new THREE.CylinderGeometry(0.06, 0.05, 0.7, 8), tunic, 0.32, 1.15, 0, 0, 0, -0.15);
  return g;
}

function placeholderWolf() {
  const g = new THREE.Group();
  const furMat = std(0x5f5b55, { flatShading: true }), dark = std(0x34312d, { flatShading: true });
  const eye = new THREE.MeshBasicMaterial({ color: 0xffcf5a, fog: false }); // очите светят през мъглата
  const body = add(g, new THREE.CapsuleGeometry(0.2, 0.75, 4, 10), furMat, 0, 0.6, 0, Math.PI / 2);
  body.scale.set(1, 1, 1.15);
  add(g, new THREE.SphereGeometry(0.24, 10, 8), furMat, 0, 0.66, 0.38); // гърди
  add(g, new THREE.BoxGeometry(0.22, 0.2, 0.26), furMat, 0, 0.78, 0.65); // глава
  add(g, new THREE.BoxGeometry(0.12, 0.1, 0.2), dark, 0, 0.73, 0.85); // муцуна
  add(g, new THREE.ConeGeometry(0.05, 0.12, 4), dark, -0.07, 0.94, 0.6);
  add(g, new THREE.ConeGeometry(0.05, 0.12, 4), dark, 0.07, 0.94, 0.6);
  add(g, new THREE.SphereGeometry(0.02, 6, 4), eye, -0.06, 0.81, 0.78);
  add(g, new THREE.SphereGeometry(0.02, 6, 4), eye, 0.06, 0.81, 0.78);
  [[-0.11, 0.35], [0.11, 0.35], [-0.11, -0.35], [0.11, -0.35]].forEach(([x, z]) => add(g, new THREE.CylinderGeometry(0.045, 0.035, 0.5, 6), dark, x, 0.25, z));
  add(g, new THREE.ConeGeometry(0.07, 0.5, 6), furMat, 0, 0.6, -0.68, -Math.PI / 2 - 0.5);
  return g;
}
