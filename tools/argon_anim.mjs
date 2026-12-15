// Пускане: node tools/argon_anim.mjs вход.glb изход.glb  (вход = олекотеният Аргон със скелет)
// Добавя анимации „idle“ и „walk“ към модела на Аргон (скелет тип Mixamo, лице към +Z).
// Движенията се задават като завъртания в света спрямо позата в покой и се превръщат в локални.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
const [SRC, OUT] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const d = await io.read(SRC);
const buf = d.getRoot().listBuffers()[0];
const byName = Object.fromEntries(d.getRoot().listNodes().map((n) => [n.getName(), n]));
const parentOf = new Map(); d.getRoot().listNodes().forEach((n) => n.listChildren().forEach((c) => parentOf.set(c, n)));
const restL = new Map(), restW = new Map();
const worldQ = (n) => { if (restW.has(n)) return restW.get(n); const q = new THREE.Quaternion(...n.getRotation()); const p = parentOf.get(n); const w = p ? worldQ(p).clone().multiply(q) : q; restW.set(n, w); return w; };
d.getRoot().listNodes().forEach((n) => { restL.set(n, new THREE.Quaternion(...n.getRotation())); worldQ(n); });
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const R = (axis, a) => new THREE.Quaternion().setFromAxisAngle(axis, a);
// totals: име -> световна делта; костите без делта наследяват родителя
function localsFor(totals) {
  const D = new Map(), out = {};
  const get = (n) => { if (D.has(n)) return D.get(n); const p = parentOf.get(n); const v = totals[n.getName()] || (p ? get(p) : new THREE.Quaternion()); D.set(n, v); return v; };
  for (const name of Object.keys(totals)) {
    const n = byName[name]; if (!n) throw new Error('no bone ' + name);
    const p = parentOf.get(n), Dp = p ? get(p) : new THREE.Quaternion(), Pw = p ? restW.get(p) : new THREE.Quaternion();
    out[name] = Dp.clone().multiply(Pw).invert().multiply(get(n).clone().multiply(restW.get(n)));
  }
  return out;
}
function makeClip(name, dur, frames, poseAt, hipsAt) {
  const anim = d.createAnimation(name), times = [], tracks = {}, hips = [];
  for (let f = 0; f <= frames; f++) {
    const t = (f / frames) * dur; times.push(t);
    const L = localsFor(poseAt(t / dur));
    for (const [k, q] of Object.entries(L)) (tracks[k] ||= []).push(q.x, q.y, q.z, q.w);
    if (hipsAt) { const base = byName.Hips.getTranslation(); hips.push(base[0], base[1] + hipsAt(t / dur), base[2]); }
  }
  const acc = (type, arr) => d.createAccessor().setType(type).setArray(new Float32Array(arr)).setBuffer(buf);
  const inp = acc('SCALAR', times);
  for (const [k, arr] of Object.entries(tracks)) {
    const s = d.createAnimationSampler().setInput(inp).setOutput(acc('VEC4', arr)).setInterpolation('LINEAR');
    anim.addSampler(s).addChannel(d.createAnimationChannel().setTargetNode(byName[k]).setTargetPath('rotation').setSampler(s));
  }
  if (hipsAt) { const s = d.createAnimationSampler().setInput(inp).setOutput(acc('VEC3', hips)).setInterpolation('LINEAR'); anim.addSampler(s).addChannel(d.createAnimationChannel().setTargetNode(byName.Hips).setTargetPath('translation').setSampler(s)); }
}
const TAU = Math.PI * 2;
// IDLE (4 с): дишане, леко полюшване, оглежда се
makeClip('idle', 4, 48, (u) => {
  const b = Math.sin(u * TAU), h = Math.sin(u * TAU + 0.6);
  return {
    Hips: R(Z, 0.012 * Math.sin(u * TAU * 0.5 * 2)),
    Spine1: R(X, -0.012 * b).multiply(R(Z, 0.012 * Math.sin(u * TAU))),
    Spine2: R(X, -0.022 * b).multiply(R(Z, 0.012 * Math.sin(u * TAU))),
    Head: R(Y, 0.22 * Math.sin(u * TAU)).multiply(R(X, 0.04 * h)),
    LeftArm: R(Z, 0.025 * b + 0.012 * Math.sin(u * TAU)),
    RightArm: R(Z, -0.025 * b + 0.012 * Math.sin(u * TAU)),
  };
});
// WALK (1 с): крачка, колене, ръце, усукване на гърба
makeClip('walk', 1.0, 24, (u) => {
  const s = Math.sin(u * TAU), c = Math.cos(u * TAU);
  const aL = -0.42 * s, aR = 0.42 * s;
  const kL = 0.12 + 0.62 * Math.max(0, c), kR = 0.12 + 0.62 * Math.max(0, -c);
  const twist = R(Y, 0.07 * s);
  return {
    Hips: R(Y, -0.05 * s),
    Spine1: twist.clone().multiply(R(X, 0.04)),
    Spine2: twist.clone().multiply(R(X, 0.05)),
    Head: R(X, 0.02),
    LeftUpLeg: R(X, aL), LeftLeg: R(X, aL).multiply(R(X, kL)), LeftFoot: R(X, aL + 0.15 * Math.max(0, -s)),
    RightUpLeg: R(X, aR), RightLeg: R(X, aR).multiply(R(X, kR)), RightFoot: R(X, aR + 0.15 * Math.max(0, s)),
    LeftArm: R(X, 0.32 * s), LeftForeArm: R(X, 0.32 * s - 0.18),
    RightArm: R(X, -0.1 * s), RightForeArm: R(X, -0.1 * s),
  };
}, (u) => -0.035 + 0.035 * Math.abs(Math.sin(u * TAU)));
await io.write(OUT, d);
console.log('anims', d.getRoot().listAnimations().map((a) => a.getName()));
