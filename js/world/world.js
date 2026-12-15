// СВЕТЪТ НА НИВО 1: Ruined Village, Camp, Mystic Ruins, Mountain, Forest, River.
// Графика: небе с облаци и слънце, отражения от небето (environment map), сенки,
// сняг по клоните и камъните, вариация в цветовете, текстури с релеф, вода с вълни,
// огън от частици, ниска мъгла, разпилени детайли.
// Статичната геометрия се слива на парчета (чънкове) 40×40 м: малко draw calls + culling.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, noise2 } from '../util/random.js';
import { softDotTexture, noiseTexture, normalTexture, fogTexture } from './textures.js';
import { createSky } from './sky.js';
import { createFlames } from './fire.js';
import { ZONES, zoneById, RIVER, distToRiver, CAMP, SPAWNS } from '../shared/layout.js';
import { makeAxe, makeSword, prepareGeometry, firstMesh, cachedModel } from './props.js';
import { loadModel } from '../characters/characters.js';
import { glacierAt } from './glacier.js';
import { createGroundMaterial } from './terrain.js';
import { createWater } from './water.js';

// ---------- Терен ----------
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function groundHeight(x, z) {
  let h = noise2(x * 0.25, z * 0.25) * 0.5 + noise2(x * 0.07 + 3, z * 0.07) * 1.8;
  const dm2 = Math.hypot(x - 52, z - 48);
  h += 20 * Math.exp(-((dm2 / 15) ** 2)); // хълм отвъд реката
  const r = Math.hypot(x, z);
  if (r > 95) h += (r - 95) * 0.5 + noise2(x * 0.1, z * 0.1) * 4 * smooth(95, 120, r);
  const g = glacierAt(x, z); // планината (моделът на ледника)
  if (g.w > 0) h += (g.h - h) * g.w;
  let dz = 1e9;
  for (const zn of ZONES) dz = Math.min(dz, Math.hypot(x - zn.x, z - zn.z));
  h *= smooth(10, 18, dz);
  h -= 1.6 * Math.exp(-((distToRiver(x, z) / 3.5) ** 2));
  return h;
}

// ---------- Материали (цветът идва от vertex colors – всяко парче е леко различно) ----------
const SNOW = new THREE.Color(0xeef3f8);
const rockTex = noiseTexture({ seed: 3, lo: 0.7, hi: 1.05, repeat: 1 });
const rockNormal = normalTexture({ seed: 4, strength: 3 });
const barkTex = noiseTexture({ seed: 5, lo: 0.65, hi: 1.0, octaves: 4 });
function vmat(hex, o = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92, ...o });
  m.userData.base = new THREE.Color(hex);
  return m;
}
const M = {
  stone: vmat(0x77756f, { flatShading: true, map: rockTex, normalMap: rockNormal }),
  oldStone: vmat(0x68707a, { flatShading: true, map: rockTex, normalMap: rockNormal }),
  chalk: vmat(0xe2ddd0, { flatShading: true, map: rockTex, normalMap: rockNormal }),
  char: vmat(0x221b16, { roughness: 1, map: barkTex }),
  wood: vmat(0x5e4532, { map: barkTex }),
  plank: vmat(0x7d5d41, { map: barkTex }),
  pine: vmat(0x22392b, { flatShading: true }),
  trunk: vmat(0x3d2c20, { map: barkTex }),
  canvas: vmat(0x8f8068, { flatShading: true }),
  hide: vmat(0x6a5038, { roughness: 1 }),
  reed: vmat(0x86805a, { roughness: 1 }),
  grass: vmat(0x8c8458, { roughness: 1 }),
};
const SNOWY = new Set([M.stone, M.oldStone, M.chalk, M.pine, M.trunk, M.wood, M.char, M.canvas, M.hide, M.plank]);

// ---------- Геометрии с естествена форма ----------
const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function jaggedCone(seed) { // клони с неравни, увиснали върхове
  const g = new THREE.ConeGeometry(0.5, 1, 11, 3);
  const p = g.attributes.position, r = rng(seed);
  const jit = Array.from({ length: 12 }, () => r());
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y < -0.49) {
      const a = Math.atan2(z, x), k = Math.round(((a + Math.PI) / (Math.PI * 2)) * 11) % 11;
      const f = 1 + (jit[k] - 0.5) * 0.45;
      p.setXYZ(i, x * f, y - jit[k] * 0.12, z * f);
    }
  }
  g.computeVertexNormals();
  return g;
}
function lumpyRock(seed, detail = 1) {
  const g = new THREE.IcosahedronGeometry(0.5, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = hash3(Math.round(x * 50) + seed, Math.round(y * 50), Math.round(z * 50));
    const f = 0.8 + n * 0.35;
    p.setXYZ(i, x * f, y * f * (y < 0 ? 0.6 : 1), z * f);
  }
  g.computeVertexNormals();
  return g;
}
const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  cone: new THREE.ConeGeometry(0.5, 1, 8),
  pyramid: new THREE.ConeGeometry(0.5, 1, 4),
  pines: [jaggedCone(1), jaggedCone(2), jaggedCone(3)],
  rocks: [lumpyRock(1), lumpyRock(2), lumpyRock(3)],
  boulder: lumpyRock(9, 2),
};

// ---------- Сливане на геометрия по парчета ----------
// snow: 'up' = сняг по горните повърхности, 'cone' = сняг по клоните, число = сила
class Batch {
  constructor(rand) { this.groups = new Map(); this.rand = rand; }
  add(geo, mat, m, { snow = 0, mode = 'up', tint = 0.12, color = null } = {}) {
    const local = geo.index ? geo.toNonIndexed() : geo.clone();
    const ly = local.attributes.position.array.slice();
    local.applyMatrix4(m);
    const pos = local.attributes.position, nor = local.attributes.normal, n = pos.count;
    const base = (color || mat.userData.base).clone().multiplyScalar(1 - tint / 2 + this.rand() * tint);
    const col = new Float32Array(n * 3), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      c.copy(base);
      if (snow > 0) {
        let s;
        if (mode === 'cone') s = smooth(-0.25, 0.3, ly[i * 3 + 1]) * (0.45 + 0.55 * hash3(pos.getX(i), pos.getY(i), pos.getZ(i)));
        else s = smooth(0.45, 0.8, nor.getY(i));
        c.lerp(SNOW, Math.min(1, s * snow));
      }
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    local.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const cx = Math.floor(m.elements[12] / 40), cz = Math.floor(m.elements[14] / 40);
    const key = mat.uuid + '|' + cx + '|' + cz;
    if (!this.groups.has(key)) this.groups.set(key, { mat, list: [] });
    this.groups.get(key).list.push(local);
  }
  build(parent) {
    for (const { mat, list } of this.groups.values()) {
      const mesh = new THREE.Mesh(mergeGeometries(list, false), mat);
      mesh.castShadow = mat !== M.grass && mat !== M.reed;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      parent.add(mesh);
      list.forEach((g) => g.dispose());
    }
  }
}
function mat4(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
}
const pick = (arr, rand) => arr[Math.floor(rand() * arr.length)];

// всяко дърво се записва; рисува се с истинския 3D модел (pine_tree.glb),
// а процедурното дърво е резерва, ако моделът не се зареди
let treeSpots = [];
const rockSpots = { boulder: [], mossy: [], stone: [] };
const woodSpots = { fallen: [], branch: [], twig: [], firewood: [] };
function addTree(b, x, z, s, rand) {
  const tint = 0.82 + rand() * 0.3, k = s * 0.78;
  treeSpots.push({ x, y: groundHeight(x, z) - 0.15, z, s: k, sy: k * (0.92 + (tint - 0.82) * 0.5), rot: rand() * Math.PI * 2, tint, lean: (rand() - 0.5) * 0.08 });
  const h0 = groundHeight(x, z), lean = (rand() - 0.5) * 0.06;
  b.add(G.cyl, M.trunk, mat4(x, h0 + 1.0 * s, z, lean, 0, lean, 0.32 * s, 2.0 * s, 0.32 * s), { snow: 0.25 });
  const layers = 4;
  for (let k = 0; k < layers; k++) {
    const w = 3.4 * s * (1 - k * 0.2), h = 2.2 * s * (1 - k * 0.08);
    b.add(pick(G.pines, rand), M.pine, mat4(x, h0 + 2.4 * s + k * 1.15 * s, z, 0, rand() * 6, 0, w, h, w), { snow: 0.95, mode: 'cone', tint: 0.18 });
  }
}
// камъните се рисуват с 3D моделите (boulder / mossy_rock / stone); процедурните са резерва
let rockFallback = null;
function addRock(b, x, z, s, rand, { mat = M.stone, snow = 0.9, sink = 0.25, squash = 0.65, type = null } = {}) {
  const kind = type || (s > 1.1 ? 'boulder' : rand() < 0.5 ? 'mossy' : 'stone');
  rockSpots[kind].push({ x, y: groundHeight(x, z) - s * 0.12, z, s: s * (kind === 'boulder' ? 1.1 : 1.25), sy: s * (kind === 'boulder' ? 0.9 : 1.1), rot: rand() * Math.PI * 2, tint: 0.85 + rand() * 0.25, lean: (rand() - 0.5) * 0.15 });
  b = rockFallback[kind];
  b.add(pick(G.rocks, rand), mat, mat4(x, groundHeight(x, z) + s * (0.5 * squash - sink), z, rand() * 0.4, rand() * 6, rand() * 0.4, s * (0.9 + rand() * 0.4), s * squash, s), { snow });
}

function addHouse(b, h, rand) {
  const base = mat4(h.x, 0, h.z, 0, h.rot, 0);
  const put = (geo, mat, local, o) => b.add(geo, mat, base.clone().multiply(local), o);
  const L = h.len, W = h.wid;
  const edges = [[-L / 2, -W / 2, L / 2, -W / 2], [L / 2, -W / 2, L / 2, W / 2], [L / 2, W / 2, -L / 2, W / 2], [-L / 2, W / 2, -L / 2, -W / 2]];
  for (const [x1, z1, x2, z2] of edges) { // каменна основа
    const n = Math.floor(Math.hypot(x2 - x1, z2 - z1) / 0.55);
    for (let i = 0; i <= n; i++) {
      if (rand() < 0.12) continue;
      const t = i / n, s = 0.45 + rand() * 0.3;
      put(pick(G.rocks, rand), M.stone, mat4(x1 + (x2 - x1) * t, s * 0.25, z1 + (z2 - z1) * t, 0, rand() * 6, 0, s * 1.2, s * 0.7, s), { snow: 0.8 });
    }
  }
  for (const [x, z] of [[-L / 2, -W / 2], [L / 2, -W / 2], [L / 2, W / 2], [-L / 2, W / 2], [0, -W / 2], [0, W / 2], [-L / 4, 0], [L / 4, 0]]) {
    if (rand() < 0.15) continue;
    const hgt = 0.6 + rand() * 2.8;
    put(G.cyl, M.char, mat4(x, hgt / 2, z, (rand() - 0.5) * 0.15, 0, (rand() - 0.5) * 0.15, 0.3, hgt, 0.3), { snow: 0.4 });
  }
  // стени от дъски с назъбени, изгорели краища
  for (const side of [-1, 1]) {
    const n = Math.floor(L / 0.28);
    for (let i = 0; i < n; i++) {
      // изгорели остатъци: къси, неравни, наклонени дъски на групи
      if (noise2(i * 0.9 + side * 7, h.x) < -0.1 || rand() < 0.3) continue;
      const hgt = 0.15 + rand() * rand() * 1.4;
      put(G.box, rand() < 0.8 ? M.char : M.wood, mat4(-L / 2 + 0.14 + i * 0.28, hgt / 2, side * (W / 2 - 0.05), (rand() - 0.5) * 0.25, 0, (rand() - 0.5) * 0.3, 0.24, hgt, 0.07), { snow: 0.6 });
    }
  }
  const n = Math.floor(W / 0.28);
  for (let i = 0; i < n; i++) {
    if (rand() < 0.3) continue;
    const hgt = 0.3 + rand() * 2.0 * (1 - Math.abs(i / n - 0.5));
    put(G.box, rand() < 0.7 ? M.char : M.wood, mat4(-L / 2 + 0.05, hgt / 2, -W / 2 + 0.14 + i * 0.28, (rand() - 0.5) * 0.2, 0, (rand() - 0.5) * 0.15, 0.07, hgt, 0.24), { snow: 0.6 });
  }
  // гредите на покрива (А-образни) – някои стоят, други са паднали
  for (let i = 0; i < 4; i++) {
    const x = -L / 2 + 1 + i * (L - 2) / 3;
    if (rand() < 0.5) {
      put(G.cyl, M.char, mat4(x, 1.7, -W / 4, 0.9, 0, 0, 0.16, W * 0.62, 0.16), { snow: 0.5 });
      if (rand() < 0.6) put(G.cyl, M.char, mat4(x, 1.7, W / 4, -0.9, 0, 0, 0.16, W * 0.62, 0.16), { snow: 0.5 });
    } else {
      const len = 3 + rand() * 2.5, tilt = 0.15 + rand() * 0.35;
      put(G.cyl, rand() < 0.6 ? M.char : M.wood, mat4(x, Math.sin(tilt) * len / 2 + 0.1, (rand() - 0.5) * W * 0.6, 0, rand() * Math.PI, Math.PI / 2 - tilt, 0.24, len, 0.24), { snow: 0.6 });
    }
  }
  put(G.box, M.char, mat4(L * 0.15, 0.9, W * 0.2, 0.55, 0.2, 0.1, 3.2, 0.08, 2.2), { snow: 0.7 });
  put(G.box, M.stone, mat4(0, 0.25, 0, 0, 0.2, 0, 1.0, 0.5, 0.8), { snow: 0.3 }); // огнище в къщата
  for (let i = 0; i < 10; i++) put(pick(G.rocks, rand), M.char, mat4((rand() - 0.5) * L * 0.8, 0.06, (rand() - 0.5) * W * 0.8, 0, rand() * 6, 0, 0.3 + rand() * 0.5, 0.12, 0.3 + rand() * 0.4));
}

function runeTexture(seed) {
  const r = rng(seed), c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.strokeStyle = '#fff'; g.lineWidth = 6; g.lineCap = 'round';
  g.beginPath(); g.moveTo(32, 6); g.lineTo(32, 58);
  for (let i = 0; i < 2; i++) { const y = 10 + r() * 30; g.moveTo(32, y); g.lineTo(r() < 0.5 ? 12 : 52, y + 10 + r() * 12); }
  g.stroke();
  return new THREE.CanvasTexture(c);
}
function makeLabel(text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.font = '700 58px Cinzel, Georgia, serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowBlur = 14;
  g.fillStyle = '#ffffff';
  g.fillText(text, 256, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, fog: false, transparent: true, toneMapped: false }));
  sp.center.set(0.5, 0);
  sp.renderOrder = 60;
  sp.userData.redraw = () => { g.clearRect(0, 0, 512, 128); g.fillText(text, 256, 64); tex.needsUpdate = true; };
  return sp;
}

// ---------- Трева (3 вида туфи от simple_grass_chunks) ----------
const grassSpots = [[], [], []];
function addTuft(x, z, size, rand) {
  grassSpots[Math.floor(rand() * 3)].push({ x, y: groundHeight(x, z) - 0.03, z, s: size, rot: rand() * 6.3, tint: 0.78 + rand() * 0.3, lean: (rand() - 0.5) * 0.12 });
}

// ---------- Разрушените къщи (ruined_house.glb) ----------
// Един модел за всички: в селото (8 м) и в лагера (6.5 м); едната къща в селото е църквата (ruined_church.glb, 10 м). Докато се зареди (или ако липсва),
// стои къщата, построена в кода (fallback).
let ruinScene = null;
function placeRuin(h, fallback) {
  const group = new THREE.Group();
  group.position.set(h.x, groundHeight(h.x, h.z), h.z);
  group.rotation.y = h.rot;
  ruinScene.add(group);
  const fbB = new Batch(rng(Math.round(h.x * 13 + h.z * 7))), fb = new THREE.Group();
  fallback(fbB);
  fbB.build(fb);
  group.add(fb);
  cachedModel(h.url || 'models/environment/ruined_house.glb').then((gltf) => {
    const m = gltf.scene.clone(); // геометрията и текстурата са общи за всички къщи
    m.scale.setScalar(h.len / 1.9); // моделите (къща и църква) са 1.9 дълги по Z
    m.rotation.y = Math.PI / 2;     // дългата страна по X (като къщата от кода)
    m.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.material.roughness = 0.92; o.material.metalness = 0; } });
    group.add(m);
    fb.removeFromParent();
  }).catch(() => {});
  return group;
}

// ---------- Зоните ----------
function buildVillage(b, rand, Z) {
  const houses = [30, 150, 270].map((deg) => {
    const a = (deg * Math.PI) / 180, x = Z.x + Math.cos(a) * 10, z = Z.z + Math.sin(a) * 10;
    return { x, z, len: 8, wid: 5, rot: Math.atan2(-(x - Z.x), -(z - Z.z)) };
  });
  houses[2].church = true; // северната къща е разрушената църква (по-голяма: 10 м)
  houses.forEach((h) => placeRuin(h.church ? { ...h, len: 10, url: 'models/environment/ruined_church.glb' } : h, (fb) => addHouse(fb, { ...h, x: 0, z: 0, rot: 0 }, rand)));
  [[6, 7], [-7, -6], [9, -4]].forEach(([dx, dz]) => { // изгорели дървета
    const x = Z.x + dx, z = Z.z + dz, h = 4 + rand() * 2;
    b.add(G.cyl, M.char, mat4(x, h / 2, z, 0, 0, (rand() - 0.5) * 0.1, 0.35, h, 0.35), { snow: 0.3 });
    b.add(G.cyl, M.char, mat4(x + 0.4, h * 0.7, z, 0, rand() * 3, 0.9, 0.12, 1.6, 0.12), { snow: 0.5 });
    b.add(G.cyl, M.char, mat4(x - 0.3, h * 0.55, z, 0, rand() * 3, -1.0, 0.1, 1.2, 0.1), { snow: 0.5 });
  });
  b.add(G.box, M.char, mat4(Z.x - 3.5, 0.55, Z.z - 5, 0, 0.5, 0.25, 2.2, 0.12, 1.2), { snow: 0.8 }); // счупена каруца
  b.add(G.cyl, M.wood, mat4(Z.x - 2.6, 0.45, Z.z - 4.2, Math.PI / 2, 0.5, 0, 0.9, 0.12, 0.9), { snow: 0.4 });
  // разрушена палисада около селото
  for (let a = 0; a < Math.PI * 2; a += 0.045) {
    if (noise2(a * 6, 1.3) > 0.3) continue;
    const r = 16.5, x = Z.x + Math.cos(a) * r, z = Z.z + Math.sin(a) * r, burnt = rand() < 0.6, hgt = burnt ? 0.8 + rand() * 1.5 : 2.6 + rand() * 0.6;
    b.add(G.cyl, burnt ? M.char : M.wood, mat4(x, hgt / 2, z, 0, 0, 0, 0.34, hgt, 0.34), { snow: 0.4 });
    if (!burnt) b.add(G.cone, M.wood, mat4(x, hgt + 0.22, z, 0, 0, 0, 0.36, 0.45, 0.36), { snow: 0.6 });
  }
  return houses;
}

function buildCamp(b, rand) {
  // разрушената къща в лагера – същият модел, по-малка; дългата страна гледа към центъра на лагера
  const LT = CAMP.leanto, cz = zoneById.camp;
  placeRuin({ x: LT.x, z: LT.z, rot: Math.atan2(cz.x - LT.x, cz.z - LT.z), len: 6.5, wid: 4 }, (fb) => {
    fb.add(G.box, M.hide, mat4(0, 1.1, 0, -0.75, 0, 0, 2.8, 0.06, 2.2), { snow: 0.8 });
  });
  for (let i = 0; i < 9; i++) { // купчина нацепени дърва
    const row = Math.floor(i / 4), col = i % 4;
    woodSpots.firewood.push({ x: -27.6 + col * 0.24 + row * 0.12, y: 0.02 + row * 0.2, z: -21.5, s: 1.0, rot: Math.PI / 2 + (rand() - 0.5) * 0.15, tint: 0.95 + rand() * 0.2, lean: 0 });
  }
  for (let i = 0; i < 10; i++) { // колове с черепи/руни около лагера
    const a = (i / 10) * Math.PI * 2, r = 8.5, x = zoneById.camp.x + Math.cos(a) * r, z = zoneById.camp.z + Math.sin(a) * r;
    if (rand() < 0.4) continue;
    if (Math.hypot(x - CAMP.fire.x, z - CAMP.fire.z) < 6.5) continue; // зад огъня изглеждаха като висящи пръчки
    b.add(G.cyl, M.wood, mat4(x, 0.8, z, 0, 0, (rand() - 0.5) * 0.1, 0.14, 1.6, 0.14), { snow: 0.3 });
  }
}

// Мистичните руини: истинският модел (stonehenge.glb). Докато се зарежда (или ако липсва),
// се показват каменни блокове, построени в кода.
function buildRuins(scene, b, rand, Z) {
  const fb = new Batch(rand), R = 7.5, N = 14;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, x = Z.x + Math.cos(a) * R, z = Z.z + Math.sin(a) * R, th = Math.atan2(Math.cos(a), Math.sin(a));
    const h = 3.0 + rand() * 0.8;
    fb.add(G.box, M.oldStone, mat4(x, h / 2, z, 0, th, 0, 1.1, h, 0.6), { snow: 0.9 });
  }
  const fallback = new THREE.Group();
  fb.build(fallback);
  scene.add(fallback);
  for (let i = 0; i < 12; i++) { const a = rand() * 6.3, r = 12 + rand() * 4; addRock(b, Z.x + Math.cos(a) * r, Z.z + Math.sin(a) * r, 0.5 + rand() * 0.8, rand, { mat: M.oldStone, type: 'stone' }); }

  loadModel('models/environment/stonehenge.glb').then((gltf) => {
    const model = gltf.scene;
    model.position.set(Z.x, 0, Z.z);
    model.rotation.y = 0.4;
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.material.roughness = 0.95;
      o.material.color.setScalar(1.9); // текстурата е тъмна (изпечена вечерна светлина) – изсветляваме
      addSnow(o.material, 0.85);
    });
    scene.add(model);
    fallback.removeFromParent();
    // слабо светещи руни по вътрешната страна на камъните (не мигат)
    model.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(), origin = new THREE.Vector3(), dir = new THREE.Vector3();
    let placed = 0;
    for (let i = 0; i < 24 && placed < 6; i++) {
      const a = (i / 24) * Math.PI * 2 + 0.13;
      dir.set(Math.cos(a), 0, Math.sin(a));
      origin.set(Z.x, 1.7, Z.z);
      ray.set(origin, dir);
      ray.far = 14;
      const hit = ray.intersectObject(model, true)[0];
      if (!hit || hit.distance < 3 || i % 4 !== 0) continue;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), new THREE.MeshBasicMaterial({ map: runeTexture(placed + 7), color: 0x7fc4ff, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
      m.position.copy(hit.point).addScaledVector(dir, -0.04);
      m.lookAt(Z.x, 1.7, Z.z);
      scene.add(m);
      placed++;
    }
  }).catch((err) => console.warn('[ruins] stonehenge.glb not loaded – using fallback stones', err));
}

function buildMountain(b, rand, Z) {
  [[7, 7, 3, 5, 2], [9.5, 4.5, 2.6, 6, 2], [4.5, 9.5, 2.8, 4, 2], [11, 8, 3.4, 7, 2.4]].forEach(([dx, dz, w, h, d]) =>
    b.add(G.boulder, M.chalk, mat4(Z.x + dx, groundHeight(Z.x + dx, Z.z + dz) + h * 0.22 - 0.3, Z.z + dz, 0, Math.atan2(dx, dz), 0, w * 1.3, h, d * 1.4), { snow: 0.7 }));
  for (let i = 0; i < 22; i++) {
    const a = -0.6 + rand() * 3.6, r = 10 + rand() * 9, x = Z.x + Math.cos(a) * r, z = Z.z + Math.sin(a) * r, s = 1.5 + rand() * 3;
    addRock(b, x, z, s * 0.95, rand, { type: 'boulder' });
  }
}

function buildForest(b, tb, rand, Z) {
  const avoid = SPAWNS.wood.concat(SPAWNS.food).filter((s) => s.zone === 'forest');
  let n = 0;
  while (n < 110) {
    const a = rand() * Math.PI * 2, r = 6 + rand() * 22, x = Z.x + Math.cos(a) * r, z = Z.z + Math.sin(a) * r;
    if (avoid.some((s) => Math.hypot(Z.x + s.dx - x, Z.z + s.dz - z) < 2.2)) continue;
    addTree(tb, x, z, 0.8 + rand() * 1.0, rand);
    n++;
  }
  for (let i = 0; i < 14; i++) { const a = rand() * 6.3, r = 7 + rand() * 14; addRock(b, Z.x + Math.cos(a) * r, Z.z + Math.sin(a) * r, 0.6 + rand() * 0.9, rand, { type: 'mossy' }); }
  [[8, -6, 0.3], [-8, 6, 2.1], [10, 4, 1.2], [-10, -8, 0.7]].forEach(([dx, dz, ry]) => {
    const L = 4.2 + rand() * 1.5;
    woodSpots.fallen.push({ x: Z.x + dx, y: -0.12, z: Z.z + dz, s: L, sy: L * 0.27, sz: L * 0.27, rot: ry, tint: 0.9 + rand() * 0.2, lean: 0 });
  });
}

function buildRiver(scene, b, rand, Z) {
  const { ax, az, bx, bz, width } = RIVER;
  const len = Math.hypot(bx - ax, bz - az);
  // водата (water.js): по-широка от коритото – бреговете на терена сами я ограждат
  const water = createWater({ length: len + 20, width: width * 2 });
  water.rotation.x = -Math.PI / 2;
  water.rotation.z = -Math.atan2(bz - az, bx - ax);
  water.position.set((ax + bx) / 2, -0.45, (az + bz) / 2);
  water.receiveShadow = true;
  scene.add(water);
  for (let i = 0; i < 130; i++) {
    const t = rand(), side = rand() < 0.5 ? -1 : 1, nx = -(bz - az) / len, nz = (bx - ax) / len, off = (width / 2 + 0.3 + rand() * 1.4) * side;
    const x = ax + (bx - ax) * t + nx * off, z = az + (bz - az) * t + nz * off;
    if (Math.hypot(x - Z.x, z - Z.z) < 3) continue;
    if (rand() < 0.45) continue; // по-рядко
    const n = 1 + Math.floor(rand() * 2);
    for (let k = 0; k < n; k++) addTuft(x + (rand() - 0.5) * 0.6, z + (rand() - 0.5) * 0.6, 0.75 + rand() * 0.4, rand); // по-висока трева край водата
  }
  // дървеният мост през реката (bridge.glb): започва от южния бряг до зоната и стига отвъд реката
  const across = new THREE.Vector2(-(bz - az), bx - ax).normalize(); // перпендикулярно на реката
  const BR = { x: Z.x + 3.6, z: Z.z + 1.6, len: 10 }; // южният край е на сухо, до площадката на зоната (не я застъпва)
  const bridge = new THREE.Group();
  bridge.position.set(BR.x + across.x * BR.len / 2, -2.5, BR.z + across.y * BR.len / 2); // краищата на настилката са ~10 см над земята
  bridge.rotation.y = Math.atan2(across.x, across.y);
  scene.add(bridge);
  const fbBridge = new Batch(rand), fbGroup = new THREE.Group(); // резервен мост от дъски, докато се зареди моделът
  for (let i = 0; i < 11; i++) fbBridge.add(G.box, M.plank, mat4(0, 2.62, -BR.len / 2 + 0.5 + i * 0.9, 0, (rand() - 0.5) * 0.05, 0, 2.2, 0.08, 0.8), { snow: 0.7 });
  fbBridge.build(fbGroup);
  bridge.add(fbGroup);
  loadModel('models/environment/bridge.glb').then((gltf) => {
    const m = gltf.scene;
    m.scale.setScalar(0.3); // 33.7 м → 10 м дължина, 2.5 м ширина
    m.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; addSnow(o.material, 0.6); } });
    bridge.add(m);
    fbGroup.removeFromParent();
  }).catch(() => {});
  for (let i = 0; i < 14; i++) addRock(b, Z.x - 12 + rand() * 24, Z.z + 2.5 + rand() * 2.5, 0.4 + rand() * 0.7, rand, { snow: 0.6, type: i % 2 ? 'mossy' : 'stone' });
  return water;
}

// ---------- Станциите в лагера ----------
// Огнището в лагера има три състояния:
//  1) празно – сканираното огнище с пейките около него (campfire_site.glb); донесените цепеници
//     лежат на купчина до огъня (setLogs);
//  2) подредено – след стъпката „Teepee“ купчината изчезва и се появяват подредените дърва
//     (campfire_ready.glb) – setReady(true);
//  3) запалено – същите подредени дърва горят: пламъци, искри, светлина и жарава (setLit(true)).
// Докато моделите се зареждат (или ако липсват), се показват каменен кръг, пънове и колиба от код.
function createFirePit(scene) {
  const P = CAMP.fire;
  const group = new THREE.Group();
  group.position.set(P.x, 0, P.z);
  scene.add(group);

  // --- резервно огнище (код), докато се зареди сканираният модел ---
  const fbB = new Batch(rng(31)), fallback = new THREE.Group();
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    fbB.add(G.rocks[i % 3], M.stone, mat4(Math.cos(a) * 0.78, 0.1, Math.sin(a) * 0.78, 0, i, 0, 0.38, 0.28, 0.32), { snow: 0.3 });
  }
  fbB.add(G.cyl, M.wood, mat4(1.8, 0.22, 0.4, 0, 0.4, Math.PI / 2, 0.42, 1.7, 0.42), { snow: 0.3 });
  fbB.add(G.cyl, M.wood, mat4(-1.8, 0.22, -0.2, 0, -0.3, Math.PI / 2, 0.42, 1.7, 0.42), { snow: 0.3 });
  fbB.build(fallback);
  const ash = new THREE.Mesh(new THREE.CircleGeometry(0.66, 24), new THREE.MeshStandardMaterial({ color: 0x1f1b19, roughness: 1 }));
  ash.rotation.x = -Math.PI / 2;
  ash.position.y = 0.02;
  ash.receiveShadow = true;
  fallback.add(ash);
  group.add(fallback);

  const emberMat = new THREE.MeshStandardMaterial({ color: 0x2a1a12, emissive: 0xff4a10, emissiveIntensity: 0, roughness: 1 });
  const emberMats = [emberMat]; // [материал, сила на жаравата]
  const emberK = new Map([[emberMat, 1.6]]);

  // --- 1) купчина донесени цепеници до огнището (лежат една върху друга) ---
  const PILE = [[0, 0], [1, 0], [2, 0], [0.5, 1], [1.5, 1]];
  const pileGroup = new THREE.Group();
  pileGroup.position.set(0.78, 0, 0.36); // вътре в кръга от пейки, до пепелта
  pileGroup.rotation.y = -0.44; // цепениците лежат успоредно на пейките
  group.add(pileGroup);
  const pileGeo = new THREE.CylinderGeometry(0.07, 0.085, 0.95, 8).rotateZ(Math.PI / 2);
  const pileMat = new THREE.MeshStandardMaterial({ color: 0x5e4532, roughness: 0.9, map: barkTex });
  const pile = PILE.map(([c, row], i) => {
    const m = new THREE.Mesh(pileGeo, pileMat);
    m.position.set((c - 1) * 0.16, 0.08 + row * 0.14, i % 2 ? 0.04 : -0.04);
    m.rotation.y = Math.PI / 2 + (i - 2) * 0.06;
    m.castShadow = m.receiveShadow = true;
    m.visible = false;
    pileGroup.add(m);
    return m;
  });

  // --- 2) подредени дърва: резервна „колиба“ от код ---
  const teepee = new THREE.Group();
  teepee.visible = false;
  group.add(teepee);
  const logGeo = new THREE.CylinderGeometry(0.07, 0.085, 0.95, 8), logMat = new THREE.MeshStandardMaterial({ color: 0x5e4532, roughness: 0.9, map: barkTex });
  const teepeeLogs = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const log = new THREE.Mesh(logGeo, [logMat, emberMat, emberMat]);
    log.position.set(Math.cos(a) * 0.18, 0.33, Math.sin(a) * 0.18);
    log.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    log.castShadow = true;
    teepee.add(log);
    teepeeLogs.push(log);
  }
  // истински цепеници (firewood.glb) за купчината и за резервната колиба
  cachedModel('models/environment/firewood.glb').then((gltf) => {
    const src = firstMesh(gltf);
    const stand = prepareGeometry(src, { size: 0.95, stand: true, pivot: 'center' });
    const lay = prepareGeometry(src, { size: 0.95, lay: true, pivot: 'center' });
    const mat = src.material.clone();
    mat.emissive = new THREE.Color(0xff4a10);
    mat.emissiveIntensity = 0;
    emberMats.push(mat);
    emberK.set(mat, 0.35);
    teepeeLogs.forEach((l) => { l.geometry = stand; l.material = mat; });
    pile.forEach((l) => { l.geometry = lay; l.material = src.material; });
  }).catch(() => {});

  // --- сканираното огнище с пейките ---
  loadModel('models/environment/campfire_site.glb').then((gltf) => {
    const site = gltf.scene;
    site.traverse((o) => {
      if (!o.isMesh) return;
      o.receiveShadow = true;
      o.castShadow = true;
      o.material.roughness = 0.95;
      o.material.metalness = 0;
    });
    site.rotation.y = 0.35;
    group.add(site);
    fallback.removeFromParent();
    // купчината цепеници стъпва на дъното на сканираното огнище
    group.updateMatrixWorld(true);
    const from = pileGroup.getWorldPosition(new THREE.Vector3()).setY(3);
    const hitY = new THREE.Raycaster(from, new THREE.Vector3(0, -1, 0), 0, 6).intersectObject(site, true)[0];
    if (hitY) pileGroup.position.y = hitY.point.y - group.position.y;
  }).catch(() => {});

  // --- подредените дърва (campfire_ready.glb) – и за състояние 2, и за 3 (горят) ---
  let readyModel = null;
  loadModel('models/environment/campfire_ready.glb').then((gltf) => {
    readyModel = gltf.scene;
    readyModel.scale.setScalar(2.0); // каменният кръг ≈ 1.5 м
    readyModel.position.y = 0.05; // на дъното на огнището
    readyModel.rotation.y = Math.PI * 0.85; // по-високите цепеници откъм гърба на огнището
    readyModel.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      const m = o.material;
      m.roughness = 0.92; m.metalness = 0;
      // жаравата свети само по тъмните (овъглени) и дървесните части – използваме цвета като маска
      m.emissive = new THREE.Color(0xff5a18);
      m.emissiveMap = m.map;
      m.emissiveIntensity = 0;
      emberMats.push(m);
      emberK.set(m, 0.22);
    });
    readyModel.visible = fire.ready;
    group.add(readyModel);
    teepee.visible = false;
  }).catch(() => {});

  const flames = createFlames(group);
  const light = new THREE.PointLight(0xff8a3a, 0, 22, 2);
  light.position.y = 0.9;
  light.castShadow = false;
  group.add(light);
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 1.2, 12), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  hit.position.y = 0.6;
  hit.userData.pingId = 'fire';
  group.add(hit);
  const hover = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.12, 40), new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0.8, depthWrite: false }));
  hover.rotation.x = -Math.PI / 2;
  hover.position.y = 0.03;
  hover.visible = false;
  group.add(hover);

  let logsN = 0;
  const refresh = () => {
    const ready = fire.ready || fire.lit;
    pile.forEach((l, i) => (l.visible = !ready && i < logsN));
    if (readyModel) readyModel.visible = ready;
    teepee.visible = ready && !readyModel;
  };
  const fire = {
    group, hit, hover, pile: pileGroup, lit: false, ready: false, k: 0,
    position: new THREE.Vector3(P.x, 0, P.z),
    setLogs(n) { if (n !== logsN) { logsN = n; refresh(); } },
    setReady(v) { v = !!v; if (v !== this.ready) { this.ready = v; refresh(); } },
    setLit(v) { v = !!v; if (v !== this.lit) { this.lit = v; refresh(); } },
    update(dt, t) {
      const target = this.lit ? 1 : 0;
      this.k += Math.sign(target - this.k) * Math.min(Math.abs(target - this.k), dt / 3);
      flames.update(dt, t, this.k);
      const flick = 1 + 0.15 * Math.sin(t * 1.7) + 0.08 * Math.sin(t * 5.3);
      emberMats.forEach((m) => (m.emissiveIntensity = this.k * emberK.get(m) * flick));
      light.intensity = this.k * (14 + 1.5 * Math.sin(t * 4.1) + 1.2 * Math.sin(t * 7.3));
    },
  };
  return fire;
}

// Палатката в лагера (tent.glb): платно на дървена рамка с въжета, дългата страна към огъня.
// Докато моделът се зарежда (или ако липсва), стои проста палатка от код.
function createTent(scene) {
  const T = CAMP.tent, F = CAMP.fire;
  const group = new THREE.Group();
  group.position.set(T.x, groundHeight(T.x, T.z), T.z);
  group.rotation.y = Math.atan2(F.x - T.x, F.z - T.z); // +Z (дългата страна) гледа към огъня
  scene.add(group);
  const fbB = new Batch(rng(53)), fallback = new THREE.Group();
  fbB.add(G.pyramid, M.canvas, mat4(0, 1.15, 0, 0, Math.PI / 4, 0, 3.0, 2.3, 3.0), { snow: 0.7 });
  fbB.build(fallback);
  group.add(fallback);
  loadModel('models/environment/tent.glb').then((gltf) => {
    const tent = gltf.scene;
    tent.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      if (o.material.name === 'Tent') o.material.color.setRGB(0.93, 0.88, 0.8); // старо, пожълтяло платно
      addSnow(o.material, o.material.name === 'Tent' ? 0.55 : 0.3);
    });
    group.add(tent);
    fallback.removeFromParent();
  }).catch(() => {});
  return group;
}

// Работната маса: истинските модели (workbench_table.glb + weapon_rack.glb).
// Изработените брадва и меч се появяват облегнати на стойката.
// Докато моделите се заредят (или ако липсват), се показва маса, построена в кода.
function createBench(scene, b) {
  const B = CAMP.bench, camp = zoneById.camp, rot = Math.atan2(camp.x - B.x, camp.z - B.z);
  const group = new THREE.Group();
  group.position.set(B.x, 0, B.z);
  group.rotation.y = rot; // предната страна (+Z) гледа към центъра на лагера
  scene.add(group);

  const fbB = new Batch(rng(77)), I = new THREE.Matrix4();
  const put = (geo, mat, local) => fbB.add(geo, mat, I.clone().multiply(local), { snow: 0.3 });
  put(G.box, M.plank, mat4(0, 0.85, 0, 0, 0, 0, 1.9, 0.1, 0.9));
  [[-0.85, -0.38], [0.85, -0.38], [-0.85, 0.38], [0.85, 0.38]].forEach(([x, z]) => put(G.box, M.wood, mat4(x, 0.4, z, 0, 0, 0, 0.1, 0.8, 0.1)));
  put(G.box, M.wood, mat4(0, 1.5, -1.1, 0, 0, 0, 1.6, 0.08, 0.08));
  [-0.75, 0.75].forEach((x) => put(G.cyl, M.wood, mat4(x, 0.75, -1.1, 0, 0, 0, 0.1, 1.5, 0.1)));
  const fallback = new THREE.Group();
  fbB.build(fallback);
  group.add(fallback);

  const fit = (obj, { length, height }) => { // мащабира модел до дадена дължина/височина, основата на y = 0
    const bb = new THREE.Box3().setFromObject(obj), sz = bb.getSize(new THREE.Vector3());
    obj.scale.setScalar(length ? length / Math.max(sz.x, sz.z) : height / sz.y);
    const bb2 = new THREE.Box3().setFromObject(obj), c = bb2.getCenter(new THREE.Vector3());
    obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= bb2.min.y;
    obj.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; addSnow(o.material, 0.35); } });
    return obj;
  };
  Promise.all([loadModel('models/environment/workbench_table.glb'), loadModel('models/environment/weapon_rack.glb')]).then(([t, r]) => {
    const table = new THREE.Group(), rack = new THREE.Group();
    const tm = t.scene; tm.rotation.y = Math.PI / 2; table.add(tm); // дългата страна по X
    fit(tm, { length: 1.9 });
    rack.add(fit(r.scene, { height: 1.5 }));
    rack.position.z = -1.2;
    group.add(table, rack);
    fallback.removeFromParent();
    // заготовка (цепеница) върху масата
    cachedModel('models/environment/firewood.glb').then((g) => {
      const src = firstMesh(g);
      const blank = new THREE.Mesh(prepareGeometry(src, { size: 0.55, lay: true }), src.material);
      blank.position.set(-0.62, 0.8, -0.12);
      blank.rotation.y = 0.25;
      blank.castShadow = true;
      group.add(blank);
    }).catch(() => {});
  }).catch(() => console.warn('[bench] workbench models not loaded – using fallback'));

  // изработените оръжия лежат върху масата, на която са направени
  const axe = makeAxe(), sword = makeSword();
  const axeH = new THREE.Group(), swordH = new THREE.Group();
  axe.rotation.z = -Math.PI / 2; // дръжката по +X, острието легнало
  axeH.position.set(-0.15, 0.83, -0.22);
  axeH.rotation.y = 0.12;
  axeH.add(axe);
  sword.rotation.x = -Math.PI / 2; // острието легнало плоско
  swordH.position.set(-0.3, 0.83, 0.27);
  swordH.rotation.y = -Math.PI / 2 + 0.05;
  swordH.add(sword);
  axeH.visible = swordH.visible = false;
  group.add(axeH, swordH);

  const hit = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 2.6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  hit.position.set(0, 0.9, -0.55);
  hit.userData.pingId = 'bench';
  group.add(hit);
  const hover = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.67, 48), new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0.8, depthWrite: false }));
  hover.rotation.x = -Math.PI / 2;
  hover.position.set(0, 0.03, -0.5);
  hover.visible = false;
  group.add(hover);
  return { group, hit, hover, position: new THREE.Vector3(B.x, 0, B.z), setCrafted(kind, v = true) { (kind === 'axe' ? axeH : swordH).visible = v; } };
}

// ---------- Частици ----------
function createSmoke(scene, sources) {
  const PER = 28, N = sources.length * PER, pos = new Float32Array(N * 3), meta = [];
  for (let i = 0; i < N; i++) meta.push({ src: Math.floor(i / PER), age: Math.random() * 16, sp: 0.45 + Math.random() * 0.35, ox: (Math.random() - 0.5) * 0.8, oz: (Math.random() - 0.5) * 0.8 });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 3.6, map: softDotTexture(), color: 0x55504c, transparent: true, opacity: 0.28, depthWrite: false }));
  pts.frustumCulled = false;
  scene.add(pts);
  return (dt) => {
    for (let i = 0; i < N; i++) {
      const m = meta[i], s = sources[m.src];
      m.age += dt;
      const y = m.age * m.sp;
      if (y > 16) m.age = 0;
      if (!s.enabled) { pos[i * 3 + 1] = -100; continue; }
      pos[i * 3] = s.x + m.ox + y * 0.4 + Math.sin(m.age * 0.6 + i) * 0.35;
      pos[i * 3 + 1] = s.y + y;
      pos[i * 3 + 2] = s.z + m.oz + y * 0.15;
    }
    geo.attributes.position.needsUpdate = true;
  };
}
function createEmbers(scene, spots) {
  const N = 110, pos = new Float32Array(N * 3), meta = [];
  for (let i = 0; i < N; i++) { const s = spots[i % spots.length]; meta.push({ x: s.x + (Math.random() - 0.5) * 6, z: s.z + (Math.random() - 0.5) * 4, age: Math.random() * 6, sp: 0.2 + Math.random() * 0.3 }); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.07, map: softDotTexture(), color: 0xff7a2a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  pts.frustumCulled = false;
  scene.add(pts);
  return (dt, t) => {
    for (let i = 0; i < N; i++) {
      const m = meta[i];
      m.age += dt;
      if (m.age * m.sp > 3) m.age = 0;
      pos[i * 3] = m.x + Math.sin(t * 0.8 + i) * 0.2; pos[i * 3 + 1] = 0.1 + m.age * m.sp; pos[i * 3 + 2] = m.z + Math.cos(t * 0.6 + i) * 0.2;
    }
    geo.attributes.position.needsUpdate = true;
  };
}
function createSnowfall(scene) {
  const N = 2200, W = 36, H = 18, pos = new Float32Array(N * 3), sp = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * W; pos[i * 3 + 1] = Math.random() * H; pos[i * 3 + 2] = (Math.random() - 0.5) * W; sp[i] = 0.5 + Math.random() * 0.6; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.055, map: softDotTexture(), color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }));
  pts.frustumCulled = false;
  scene.add(pts);
  return (dt, t, player) => {
    pts.position.set(player.x, 0, player.z);
    for (let i = 0; i < N; i++) {
      let y = pos[i * 3 + 1] - sp[i] * dt;
      if (y < 0) y += H;
      pos[i * 3 + 1] = y;
      pos[i * 3] += Math.sin(t * 0.5 + i) * 0.004;
    }
    geo.attributes.position.needsUpdate = true;
  };
}
// ниска мъгла, която бавно плава над земята (само във VR)
function createGroundFog(scene) {
  const tex = fogTexture(), parts = [];
  for (let i = 0; i < 22; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xdfe6ec, transparent: true, opacity: 0.32, depthWrite: false }));
    const size = 9 + Math.random() * 8;
    s.scale.set(size, size * 0.35, 1);
    parts.push({ s, ox: (Math.random() - 0.5) * 50, oz: (Math.random() - 0.5) * 50, y: 0.6 + Math.random() * 1.2, sp: 0.2 + Math.random() * 0.3 });
    scene.add(s);
  }
  return (dt, t, player) => {
    for (const p of parts) {
      p.ox += p.sp * dt;
      if (p.ox > 25) p.ox -= 50;
      p.s.position.set(player.x + p.ox, p.y, player.z + p.oz);
    }
  };
}
function createRaven(scene) {
  const black = new THREE.MeshStandardMaterial({ color: 0x0c0c10, roughness: 0.6, side: THREE.DoubleSide });
  const raven = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5, 6), black);
  body.rotation.x = Math.PI / 2;
  const wingGeo = new THREE.PlaneGeometry(0.6, 0.2);
  wingGeo.translate(0.3, 0, 0);
  const wl = new THREE.Mesh(wingGeo, black), wr = new THREE.Mesh(wingGeo, black);
  wl.rotation.x = wr.rotation.x = -Math.PI / 2;
  wr.scale.x = -1;
  raven.add(body, wl, wr);
  scene.add(raven);
  return (dt, t) => {
    const a = t * 0.22;
    raven.position.set(Math.cos(a) * 12, 13 + Math.sin(t * 0.5), Math.sin(a) * 12);
    raven.rotation.y = -a;
    const f = Math.sin(t * 5) * 0.5;
    wl.rotation.y = f; wr.rotation.y = -f;
  };
}

// ---------- 3D модели в стотици копия (дървета, камъни) ----------
// InstancedMesh: един модел, много копия, всяко с различен размер, завъртане и нюанс.
// Сняг по горните повърхности чрез малка добавка в shader-а.
// Във VR се рисуват само копията до 60 м (мъглата крие по-далечните).
function addSnow(mat, amount, minH = -100) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vSnowUp; varying float vSnowH;')
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
        #ifdef USE_INSTANCING
          vec3 wN = normalize((modelMatrix * instanceMatrix * vec4(objectNormal, 0.0)).xyz);
        #else
          vec3 wN = normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz);
        #endif
        vSnowUp = wN.y; vSnowH = position.y;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSnowUp; varying float vSnowH;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float snowK = smoothstep(${minH > -100 ? '0.15, 0.7, abs(vSnowUp)' : '0.45, 0.85, vSnowUp'}) * smoothstep(${minH.toFixed(2)}, ${(minH + 1.8).toFixed(2)}, vSnowH) * ${amount.toFixed(2)};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.94, 0.98), snowK);`);
  };
}

function createModelScatter(scene, url, spots, fallback, spectator, { snow = 0.6, snowMinH = -100, foliage = false, normalize = false, onLoad = null, lay = false, view = 60 } = {}) {
  let mesh = null, timer = 0;
  const VIEW = spectator ? Infinity : view;
  const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  let matrices = [];
  loadModel(url).then((gltf) => {
    let src = null;
    gltf.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
    let geo;
    if (lay) geo = prepareGeometry(src, { size: 1, lay: true }); // дънери и клони: легнали, дължина 1 м
    else {
      geo = src.geometry.clone();
      src.updateWorldMatrix(true, false);
      geo.applyMatrix4(src.matrixWorld);
      // камъните: центрира и свежда до ширина 1 м, основата на y = 0
      geo.computeBoundingBox();
      const bb = geo.boundingBox, c = bb.getCenter(new THREE.Vector3());
      geo.translate(-c.x, -bb.min.y, -c.z);
      if (normalize) { const w = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z); geo.scale(1 / w, 1 / w, 1 / w); }
    }
    const mat = src.material;
    onLoad?.(mat);
    if (foliage) { mat.side = THREE.DoubleSide; mat.alphaTest = 0.45; mat.transparent = false; }
    mat.roughness = Math.max(mat.roughness ?? 1, 0.85);
    mat.metalness = 0;
    addSnow(mat, snow, snowMinH);
    matrices = spots.map((t) => {
      e.set(t.lean, t.rot, t.lean * 0.5);
      return new THREE.Matrix4().compose(v.set(t.x, t.y, t.z), q.setFromEuler(e), sc.set(t.s, t.sy ?? t.s, t.sz ?? t.s));
    });
    mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.count = 0;
    spots.forEach((t, i) => mesh.setColorAt(i, col.setScalar(t.tint)));
    if (spectator) {
      matrices.forEach((mm, i) => mesh.setMatrixAt(i, mm));
      mesh.count = spots.length;
      mesh.computeBoundingSphere();
    }
    scene.add(mesh);
    fallback.removeFromParent(); // процедурните заместители вече не трябват
  }).catch((err) => console.warn(`[models] ${url} not loaded – using procedural fallback`, err));

  return {
    update(dt, player) {
      if (!mesh || spectator) return;
      timer -= dt;
      if (timer > 0) return;
      timer = 0.5; // два пъти в секунда избира близките копия
      let n = 0;
      for (let i = 0; i < spots.length; i++) {
        if (Math.hypot(spots[i].x - player.x, spots[i].z - player.z) > VIEW) continue;
        mesh.setMatrixAt(n, matrices[i]);
        mesh.setColorAt(n, col.setScalar(spots[i].tint));
        n++;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    },
  };
}

// ---------- Главна функция ----------
export function createWorld(scene, { spectator = false, fogDensity = 0.06, renderer = null, shadowSize = 2048 } = {}) {
  grassSpots.forEach((list) => (list.length = 0));
  const rand = rng(2025), updaters = [];

  const sky = createSky(renderer);
  scene.add(sky.mesh);
  scene.background = new THREE.Color();
  scene.fog = spectator ? null : new THREE.FogExp2(0xaab4be, fogDensity);

  const hemi = new THREE.HemisphereLight(0xc4d0e0, 0x3a3028, 0.5);
  const sun = new THREE.DirectionalLight(0xffe7cc, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  const sc = sun.shadow.camera, R = spectator ? 70 : 32;
  sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 1; sc.far = 260;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(hemi, sun, sun.target);

  // терен: сняг, скали и планината (шейдър в terrain.js) + цветове по върховете (пепел, пръст, бряг)
  const geo = new THREE.PlaneGeometry(260, 260, 240, 240); // ~1.1 м между точките – за формата на планината
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, colors = [];
  const snow = new THREE.Color(0xe9eef3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = groundHeight(x, z);
    p.setY(i, h);
    c.copy(snow); // навсякъде сняг – без петна от пепел и пръст (релефът и белотата идват от шейдъра)
    colors.push(c.r, c.g, c.b);
  }
  geo.computeVertexNormals();
  // скалите по стръмното, снежният релеф и планината се рисуват в шейдъра (terrain.js)
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const groundMat = createGroundMaterial();
  const ground = new THREE.Mesh(geo, groundMat.material);
  ground.receiveShadow = true;
  scene.add(ground);

  const b = new Batch(rand);
  const tb = new Batch(rand); // процедурни дървета (резерва)
  treeSpots = [];
  Object.values(rockSpots).forEach((a) => (a.length = 0));
  Object.values(woodSpots).forEach((a) => (a.length = 0));
  rockFallback = { boulder: new Batch(rand), mossy: new Batch(rand), stone: new Batch(rand) };
  for (const Z of ZONES) { // кръг от камъни около мястото на телепорта (без каменна площадка – снегът остава)
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; b.add(G.rocks[i % 3], M.stone, mat4(Z.x + Math.cos(a) * 1.8, 0.08, Z.z + Math.sin(a) * 1.8, 0, i, 0, 0.4, 0.22, 0.38), { snow: 0.6 }); }
  }
  ruinScene = scene;
  const houses = buildVillage(b, rand, zoneById.village);
  buildCamp(b, rand);
  buildRuins(scene, b, rand, zoneById.ruins);
  buildMountain(b, rand, zoneById.mountain);
  buildForest(b, tb, rand, zoneById.forest);
  const water = buildRiver(scene, b, rand, zoneById.river);

  // гора, скали, суха трева и преспи из целия свят
  let placed = 0, tries = 0;
  while (placed < 360 && tries < 6000) {
    tries++;
    const x = (rand() - 0.5) * 230, z = (rand() - 0.5) * 230;
    if (ZONES.some((zn) => Math.hypot(x - zn.x, z - zn.z) < 13) || distToRiver(x, z) < 6 || groundHeight(x, z) > 16) continue;
    addTree(tb, x, z, 0.8 + rand() * 1.0, rand);
    placed++;
  }
  for (let i = 0; i < 160; i++) {
    const x = (rand() - 0.5) * 210, z = (rand() - 0.5) * 210;
    if (ZONES.some((zn) => Math.hypot(x - zn.x, z - zn.z) < 9) || distToRiver(x, z) < 4.5) continue;
    addRock(b, x, z, 0.3 + rand() * 1.4, rand);
  }
  // туфи суха трева (grass_tuft_a/b/c.glb), които стърчат от снега – рядко: предимно единични,
  // понякога по 2–3 заедно; по-гъсто само край реката (виж buildRiver)
  for (let i = 0; i < 420; i++) {
    const x = (rand() - 0.5) * 200, z = (rand() - 0.5) * 200;
    if (ZONES.some((zn) => Math.hypot(x - zn.x, z - zn.z) < 3.5) || distToRiver(x, z) < 4) continue;
    const n = rand() < 0.75 ? 1 : 2 + Math.floor(rand() * 2);
    for (let k = 0; k < n; k++) addTuft(x + (k ? (rand() - 0.5) * 0.9 : 0), z + (k ? (rand() - 0.5) * 0.9 : 0), 0.5 + rand() * 0.3, rand);
  }

  // паднали дънери, клони и пръчки из света (истински модели)
  for (let i = 0; i < 26; i++) {
    const x = (rand() - 0.5) * 200, z = (rand() - 0.5) * 200;
    if (ZONES.some((zn) => Math.hypot(x - zn.x, z - zn.z) < 10) || distToRiver(x, z) < 5 || groundHeight(x, z) > 10) continue;
    const L = 3.5 + rand() * 2.5;
    woodSpots.fallen.push({ x, y: groundHeight(x, z) - 0.12, z, s: L, sy: L * 0.25, sz: L * 0.25, rot: rand() * 6.3, tint: 0.85 + rand() * 0.25, lean: (rand() - 0.5) * 0.06 });
  }
  for (let i = 0; i < 90; i++) {
    const zn = ZONES[i % ZONES.length], a = rand() * 6.3, r = i < 60 ? 4 + rand() * 14 : 15 + rand() * 50;
    const x = zn.x + Math.cos(a) * r, z = zn.z + Math.sin(a) * r;
    if (distToRiver(x, z) < 4 || groundHeight(x, z) > 10) continue;
    woodSpots.branch.push({ x, y: groundHeight(x, z) - 0.04, z, s: 1.6 + rand() * 2.2, rot: rand() * 6.3, tint: 0.8 + rand() * 0.3, lean: (rand() - 0.5) * 0.1 });
  }
  for (let i = 0; i < 160; i++) {
    const zn = ZONES[i % ZONES.length], a = rand() * 6.3, r = 2.5 + rand() * 12;
    const x = zn.x + Math.cos(a) * r, z = zn.z + Math.sin(a) * r;
    if (distToRiver(x, z) < 4) continue;
    woodSpots.twig.push({ x, y: groundHeight(x, z) - 0.01, z, s: 0.3 + rand() * 0.35, rot: rand() * 6.3, tint: 0.8 + rand() * 0.3, lean: 0 });
  }

  const fire = createFirePit(scene);
  createTent(scene);
  const bench = createBench(scene, b);
  b.build(scene);
  const scatters = [];
  const addScatter = (batch, url, spots, opts) => {
    const fb = new THREE.Group();
    batch.build(fb);
    scene.add(fb);
    scatters.push(createModelScatter(scene, url, spots, fb, spectator, opts));
  };
  addScatter(tb, 'models/environment/pine_tree.glb', treeSpots, { snow: 0.6, snowMinH: 1.2, foliage: true });
  ['a', 'b', 'c'].forEach((k, i) => addScatter(new Batch(rand), `models/environment/grass_tuft_${k}.glb`, grassSpots[i], {
    snow: 0.1, foliage: true, normalize: true, view: 40,
    onLoad: (m) => m.color.setRGB(0.96, 0.86, 0.62), // изсъхнала зимна трева
  }));
  const empty = new Batch(rand);
  addScatter(empty, 'models/environment/fallen_log.glb', woodSpots.fallen, { snow: 0.7, normalize: true, lay: true, sink: 0.25 });
  addScatter(empty, 'models/environment/branch.glb', woodSpots.branch, { snow: 0.5, normalize: true, lay: true });
  addScatter(empty, 'models/environment/twig.glb', woodSpots.twig, { snow: 0.3, normalize: true, lay: true, view: 25 });
  addScatter(empty, 'models/environment/firewood.glb', woodSpots.firewood, { snow: 0.5, normalize: true, lay: true });
  addScatter(rockFallback.boulder, 'models/environment/boulder.glb', rockSpots.boulder, { snow: 0.75, normalize: true });
  addScatter(rockFallback.mossy, 'models/environment/mossy_rock.glb', rockSpots.mossy, { snow: 0.6, normalize: true });
  addScatter(rockFallback.stone, 'models/environment/stone.glb', rockSpots.stone, {
    snow: 0.7, normalize: true,
    // истинската каменна текстура отива и на камъните на Руините, основите и площадките
    onLoad: (src) => {
      for (const [m, k, rep] of [[M.oldStone, 1.9, 1], [M.stone, 1.5, 1], [M.chalk, 1.15, 1]]) {
        const map = src.map.clone();
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.repeat.set(rep, rep);
        map.needsUpdate = true;
        m.map = map;
        if (src.normalMap) m.normalMap = src.normalMap;
        m.color.setScalar(k);
        m.flatShading = false;
        m.needsUpdate = true;
      }
    },
  });

  // надписи на зоните: бяла точка + име (виждат се през мъглата)
  const labels = ZONES.map((Z) => {
    const group = new THREE.Group();
    group.position.set(Z.x, 0, Z.z);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, depthTest: false, transparent: true, toneMapped: false }));
    dot.renderOrder = 61;
    dot.position.y = 2.6;
    const sprite = makeLabel(Z.name);
    group.add(dot, sprite);
    group.userData = { zoneId: Z.id, pingId: 'zone:' + Z.id };
    scene.add(group);
    return { zone: Z, group, dot, sprite, hover: false };
  });
  document.fonts?.ready.then(() => labels.forEach((L) => L.sprite.userData.redraw())); // прерисува с Cinzel, щом шрифтът се зареди
  const _wp = new THREE.Vector3();
  function updateLabels(viewer) {
    for (const L of labels) {
      L.group.getWorldPosition(_wp);
      const d = Math.hypot(_wp.x - viewer.x, _wp.z - viewer.z);
      const s = Math.max(1, Math.min(12, d * 0.05)) * (L.hover ? 1.35 : 1);
      L.dot.scale.setScalar(s);
      L.sprite.position.y = 2.6 + 0.3 * s;
      const w = Math.max(2.4, Math.min(30, d * 0.16)) * (L.hover ? 1.15 : 1);
      L.sprite.scale.set(w, w / 4, 1);
    }
  }

  const smokeSources = houses.map((h) => ({ x: h.x, y: 0.5, z: h.z, enabled: true }));
  const fireSmoke = { x: CAMP.fire.x, y: 1.4, z: CAMP.fire.z, enabled: false };
  smokeSources.push(fireSmoke);
  updaters.push(createSmoke(scene, smokeSources));
  updaters.push(createEmbers(scene, houses));
  updaters.push(createRaven(scene));
  if (!spectator) { updaters.push(createSnowfall(scene)); updaters.push(createGroundFog(scene)); }

  let skyK = 0;
  const tmp = new THREE.Color();
  const api = {
    fire, bench, labels, groundHeight,
    setTimeOfDay(k) {
      skyK = k;
      sky.setTime(k);
      scene.background.copy(sky.horizon);
      if (scene.fog) scene.fog.color.copy(sky.horizon).multiplyScalar(0.92);
      sun.color.copy(sky.sunColor);
      sun.intensity = 2.4 * (1 - smooth(0.92, 1.06, k)) + 0.02;
      hemi.color.copy(tmp.copy(sky.top).lerp(sky.horizon, 0.5));
      hemi.intensity = k <= 1 ? 0.55 - 0.12 * smooth(0.6, 1, k) : 0.43 - 0.22 * smooth(1, 1.12, k);
      scene.environmentIntensity = k <= 1 ? 0.9 : 0.9 - 0.55 * smooth(1, 1.12, k);
      sky.updateEnv(scene, k);
      groundMat.uniforms.uSpark.value = k <= 1 ? 1 - 0.4 * smooth(0.7, 1, k) : 0.6 - 0.45 * smooth(1, 1.12, k); // искриците през нощта гаснат
    },
    update(dt, t, player, viewer = player) {
      sky.update(viewer, t);
      const sd = sky.uniforms.sunDir.value; // сенките следват играча
      sun.target.position.set(player.x, 0, player.z);
      sun.position.set(player.x + sd.x * 120, Math.max(sd.y, 0.08) * 120, player.z + sd.z * 120);
      water.userData.update(t);
      fire.update(dt, t);
      fireSmoke.enabled = fire.lit;
      updateLabels(viewer);
      scatters.forEach((sc) => sc.update(dt, player));
      for (const u of updaters) u(dt, t, player);
    },
  };
  api.setTimeOfDay(0);
  return api;
}
