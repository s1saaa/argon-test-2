// ПРЕДМЕТИТЕ: дърва, камъни, храна, изработени оръжия.
// Добрите и лошите изглеждат почти еднакво нарочно. Разликата я знае само съответната роля.
// По-късно тук може да се заредят истински .glb модели.
import * as THREE from 'three';
import { loadModel } from '../characters/characters.js';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...o });

// --- дърва ---
const logGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.95, 8);
const endMat = std(0xb08a5e);
const barkDry = std(0x6b513b), barkWet = std(0x5c4838, { roughness: 0.7 }), moss = std(0x4c6a3a);
// цепеница: истинският модел (firewood.glb). Мократа е по-тъмна и наситена – разликата е малка.
function log(dry) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(logGeo, [dry ? barkDry : barkWet, endMat, endMat]); // заместител
  m.rotation.z = Math.PI / 2;
  m.position.y = 0.13;
  g.add(m);
  swapInModel(g, m, { url: 'models/environment/firewood.glb', size: 0.95, color: dry ? 1.12 : 0.62, lay: true });
  return g;
}

// --- камъни ---
// Кремъкът е истински 3D модел (flint.glb): светла кора и тъмна, стъкловидна счупена страна.
// Фалшивите камъни също са истински модели, за да не изпъква кремъкът сам. Трябва Каменоделецът.
const ROCK_MODELS = {
  stone_flint: { url: 'models/environment/flint.glb', size: 0.32, color: 1.0 },
  stone_chalk: { url: 'models/environment/stone.glb', size: 0.34, color: 1.6 }, // светла креда
  stone_granite: { url: 'models/environment/boulder.glb', size: 0.34, color: 1.0 }, // сив камък
  stone_basalt: { url: 'models/environment/boulder.glb', size: 0.3, color: 0.35 }, // тъмен камък
};
// Подготвя геометрия от модел: прилага трансформациите, по желание я „ляга“
// (най-дългата ос става X, най-късата – Y) или я „изправя“ (най-дългата ос – Y),
// мащабира я до дадена дължина и я поставя: основата на y = 0 (или центъра в 0).
export function prepareGeometry(src, { size = 1, lay = false, stand = false, pivot = 'base' } = {}) {
  src.updateWorldMatrix(true, false);
  const geo = src.geometry.clone().applyMatrix4(src.matrixWorld);
  geo.computeBoundingBox();
  let sz = geo.boundingBox.getSize(new THREE.Vector3());
  const longest = sz.x >= sz.y && sz.x >= sz.z ? 'x' : sz.y >= sz.z ? 'y' : 'z';
  if (lay) {
    if (longest === 'y') geo.rotateZ(Math.PI / 2);
    if (longest === 'z') geo.rotateY(Math.PI / 2);
    geo.computeBoundingBox();
    sz = geo.boundingBox.getSize(new THREE.Vector3());
    if (sz.z < sz.y) geo.rotateX(Math.PI / 2); // плоската страна надолу
  }
  if (stand) {
    if (longest === 'x') geo.rotateZ(Math.PI / 2);
    if (longest === 'z') geo.rotateX(Math.PI / 2);
  }
  geo.computeBoundingBox();
  const bb = geo.boundingBox, s2 = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
  geo.translate(-c.x, pivot === 'center' ? -c.y : -bb.min.y, -c.z);
  const k = size / Math.max(s2.x, s2.y, s2.z);
  geo.scale(k, k, k);
  return geo;
}
export function firstMesh(gltf) {
  let src = null;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
  return src;
}

const modelCache = {};
export function cachedModel(url) { return (modelCache[url] ||= loadModel(url)); }
function swapInModel(group, placeholder, { url, size, color, lay = false }) {
  cachedModel(url).then((gltf) => {
    const src = firstMesh(gltf);
    const mesh = new THREE.Mesh(prepareGeometry(src, { size, lay }), src.material.clone());
    mesh.material.color.multiplyScalar(color);
    mesh.castShadow = true;
    group.add(mesh);
    group.remove(placeholder);
  }).catch(() => { /* остава простият заместител */ });
}

const lump = new THREE.DodecahedronGeometry(0.16, 1);
function stone(kind) {
  const g = new THREE.Group();
  const colors = { stone_flint: 0xd6d2c6, stone_chalk: 0xe8e4d9, stone_granite: 0x8b8a86, stone_basalt: 0x2f3135 };
  const body = new THREE.Mesh(lump, std(colors[kind], { flatShading: true })); // заместител, докато се зареди моделът
  body.scale.set(1.2, 0.8, 1);
  body.position.y = 0.12;
  g.add(body);
  swapInModel(g, body, ROCK_MODELS[kind]);
  return g;
}

// --- храсти с плодове ---
const leafMat = std(0x2f4a2a, { flatShading: true });
const bushGeo = new THREE.IcosahedronGeometry(0.24, 0), berryGeo = new THREE.SphereGeometry(0.035, 8, 6);
// Истинският храст (berry_bush_blue.glb / berry_bush_night.glb) – малък: ~0.75 м широк, ~0.55 м висок.
// Сините плодове се ядат, тъмнолилавите са отровни. Докато моделът се зареди – простият храст отдолу.
function bush(color, url) {
  const g = new THREE.Group(), ph = new THREE.Group();
  [[-0.14, 0.2, 0.08], [0.15, 0.22, -0.05], [0, 0.33, 0.02]].forEach(([x, y, z]) => {
    const b = new THREE.Mesh(bushGeo, leafMat);
    b.position.set(x, y, z);
    ph.add(b);
  });
  const mat = std(color, { roughness: 0.4, emissive: color, emissiveIntensity: 0.12 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + i;
    const berry = new THREE.Mesh(berryGeo, mat);
    berry.position.set(Math.cos(a) * 0.32, 0.12 + ((i * 7) % 10) * 0.035, Math.sin(a) * 0.27);
    ph.add(berry);
  }
  g.add(ph);
  swapInModel(g, ph, { url, size: 0.75, color: 1 });
  return g;
}

// --- еленово месо (deer_meat.glb / deer_meat_rotten.glb): отрязан крак, легнал настрани, ~0.95 м ---
function deerMeat(rotten) {
  const g = new THREE.Group(), ph = carcass(rotten ? 0x6a6050 : 0x7a5a40, rotten ? 0x5e6a48 : 0x8a2a22, 1.3);
  g.add(ph);
  cachedModel(rotten ? 'models/environment/deer_meat_rotten.glb' : 'models/environment/deer_meat.glb').then((gltf) => {
    const src = firstMesh(gltf);
    const geo = src.geometry.clone().rotateZ(Math.PI / 2); // лежи на една страна
    geo.computeBoundingBox();
    const bb = geo.boundingBox, c = bb.getCenter(new THREE.Vector3()), L = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    geo.translate(-c.x, -bb.min.y, -c.z);
    geo.scale(0.95 / L, 0.95 / L, 0.95 / L);
    const mesh = new THREE.Mesh(geo, src.material);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    g.remove(ph);
  }).catch(() => { /* остава простият заместител */ });
  return g;
}

// --- мъртви животни (заместители, докато има истински модели) ---
function carcass(fur, flesh, size) {
  const g = new THREE.Group();
  const furMat = std(fur), fleshMat = std(flesh, { roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), furMat);
  body.scale.set(1.0 * size, 0.38 * size, 0.42 * size);
  body.position.y = 0.18 * size;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), furMat);
  head.scale.set(1.5, 0.8, 0.8);
  head.position.set(0.62 * size, 0.1 * size, 0.1);
  const wound = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), fleshMat);
  wound.scale.set(1.3, 0.5, 0.7);
  wound.position.set(-0.05, 0.3 * size, 0.12 * size);
  g.add(body, head, wound);
  const legGeo = new THREE.CylinderGeometry(0.03 * size, 0.025 * size, 0.55 * size, 6);
  [[0.3, 0.12], [0.22, -0.1], [-0.3, 0.12], [-0.35, -0.08]].forEach(([x, z]) => {
    const leg = new THREE.Mesh(legGeo, furMat);
    leg.position.set(x * size, 0.1 * size, (z + 0.32) * size);
    leg.rotation.x = Math.PI / 2 - 0.3;
    g.add(leg);
  });
  return g;
}

export function makeItem(kind) {
  const g = makeItemRaw(kind);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function makeItemRaw(kind) {
  switch (kind) {
    case 'log_dry': return log(true);
    case 'log_wet': return log(false);
    case 'stone_flint': case 'stone_chalk': case 'stone_granite': case 'stone_basalt': return stone(kind);
    case 'berry_blue': return bush(0x5a7fd0, 'models/environment/berry_bush_blue.glb');
    case 'berry_night': return bush(0x3a2a5c, 'models/environment/berry_bush_night.glb');
    case 'deer': return deerMeat(false);
    case 'deer_rotten': return deerMeat(true);
    case 'goat': return carcass(0xcfc6b3, 0x8a2a22, 1.0);
    case 'goat_rotten': return carcass(0xb3b09a, 0x5e6a48, 1.0);
    default: return new THREE.Group();
  }
}

// --- изработени оръжия ---
const handleMat = std(0x8a6a48), headMat = std(0x9c7b55), leather = std(0x3d2a1c);
function makeAxeRaw() {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.75, 8), handleMat);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.22), headMat);
  head.position.set(0, 0.3, 0.08);
  const bind = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.08, 8), leather);
  bind.position.y = 0.3;
  g.add(handle, head, bind);
  return g;
}
function makeSwordRaw() {
  const g = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.75, 0.015), handleMat);
  blade.position.y = 0.2;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.1, 4), handleMat);
  tip.position.y = 0.62;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.05), headMat);
  guard.position.y = -0.19;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 8), leather);
  grip.position.y = -0.3;
  g.add(blade, tip, guard, grip);
  return g;
}

// Изработените оръжия: истинските модели (wooden_axe.glb / wooden_sword.glb), изправени, основата на y = 0.
// Простите модели по-горе са заместители, докато се заредят.
export function makeAxe() {
  const g = new THREE.Group(), ph = makeAxeRaw();
  ph.position.y = 0.38;
  g.add(ph);
  swapInModel(g, ph, { url: 'models/environment/wooden_axe.glb', size: 0.78, color: 1.0 });
  return g;
}
export function makeSword() {
  const g = new THREE.Group(), ph = makeSwordRaw();
  ph.position.y = 0.4;
  g.add(ph);
  swapInModel(g, ph, { url: 'models/environment/wooden_sword.glb', size: 0.95, color: 1.0 });
  return g;
}
