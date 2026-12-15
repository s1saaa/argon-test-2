// Свежда влиянията на костите до 4 на връх (JOINTS_0/WEIGHTS_0) – за WebGL и за изпичането
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const d = await io.read(process.argv[2]);
const p = d.getRoot().listMeshes()[0].listPrimitives()[0];
const Js = [0, 1, 2].map((k) => p.getAttribute('JOINTS_' + k)).filter(Boolean), Ws = [0, 1, 2].map((k) => p.getAttribute('WEIGHTS_' + k)).filter(Boolean);
const n = p.getAttribute('POSITION').getCount(), J = new Uint16Array(n * 4), W = new Float32Array(n * 4);
const a = [], b = [];
for (let i = 0; i < n; i++) {
  const list = [];
  for (let s = 0; s < Js.length; s++) { Js[s].getElement(i, a); Ws[s].getElement(i, b); for (let k = 0; k < 4; k++) if (b[k] > 0) list.push([a[k], b[k]]); }
  list.sort((x, y) => y[1] - x[1]);
  const top = list.slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0) || 1;
  for (let k = 0; k < 4; k++) { J[i * 4 + k] = top[k] ? top[k][0] : 0; W[i * 4 + k] = top[k] ? top[k][1] / sum : 0; }
}
for (const s of ['JOINTS_0', 'JOINTS_1', 'JOINTS_2', 'WEIGHTS_0', 'WEIGHTS_1', 'WEIGHTS_2']) p.setAttribute(s, null);
const buf = d.getRoot().listBuffers()[0];
p.setAttribute('JOINTS_0', d.createAccessor().setType('VEC4').setArray(J).setBuffer(buf));
p.setAttribute('WEIGHTS_0', d.createAccessor().setType('VEC4').setArray(W).setBuffer(buf));
await io.write(process.argv[3], d);
console.log('ok', n);
