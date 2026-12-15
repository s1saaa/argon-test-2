// OBJ (v/vt/vn, триъгълници) -> GLB с текстури (цвят + релеф)
import { Document, NodeIO } from '@gltf-transform/core';
import fs from 'fs'; import readline from 'readline';
const [OBJ, DIFF, NRM, OUT] = process.argv.slice(2);
const V = [], T = [], key = new Map(), pos = [], uv = [], idx = [];
const rl = readline.createInterface({ input: fs.createReadStream(OBJ), crlfDelay: Infinity });
for await (const l of rl) {
  if (l.startsWith('v ')) { const p = l.split(' '); V.push(+p[1], +p[2], +p[3]); }
  else if (l.startsWith('vt ')) { const p = l.split(' '); T.push(+p[1], +p[2]); }
  else if (l.startsWith('f ')) {
    const f = l.split(' ').slice(1).map((s) => { let k = key.get(s); if (k === undefined) { const [vi, ti] = s.split('/').map((x) => +x - 1); k = pos.length / 3; key.set(s, k); pos.push(V[vi * 3], V[vi * 3 + 1], V[vi * 3 + 2]); uv.push(T[ti * 2], 1 - T[ti * 2 + 1]); } return k; });
    for (let i = 1; i + 1 < f.length; i++) idx.push(f[0], f[i], f[i + 1]);
  }
}
const d = new Document(), buf = d.createBuffer();
const prim = d.createPrimitive()
  .setAttribute('POSITION', d.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buf))
  .setAttribute('TEXCOORD_0', d.createAccessor().setType('VEC2').setArray(new Float32Array(uv)).setBuffer(buf))
  .setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx)).setBuffer(buf));
const mat = d.createMaterial('m').setBaseColorTexture(d.createTexture('c').setImage(fs.readFileSync(DIFF)).setMimeType('image/png'))
  .setNormalTexture(d.createTexture('n').setImage(fs.readFileSync(NRM)).setMimeType('image/png'));
prim.setMaterial(mat);
d.createScene().addChild(d.createNode('model').setMesh(d.createMesh('model').addPrimitive(prim)));
await new NodeIO().write(OUT, d);
let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
console.log('verts', pos.length / 3, 'tris', idx.length / 3, 'min', mn.map((v) => v.toFixed(3)), 'max', mx.map((v) => v.toFixed(3)));
