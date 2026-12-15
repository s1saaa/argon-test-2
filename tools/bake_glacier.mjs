// Растеризира модела на ледника в решетка, подравнена със света (x вдясно, z към нас):
// височини, цвят (от текстурата) и нормали. Резултатът е готов за терена на играта.
// Пускане: S=120 YK=2.2 node tools/bake_glacier.mjs  (входът: /tmp/gl/joined.glb – моделът с обединени парчета)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';
import fs from 'fs';
const N = 2048, S = +process.env.S, YK = +process.env.YK;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const d = await io.read('/tmp/gl/joined.glb');
const prim = d.getRoot().listMeshes()[0].listPrimitives()[0], P = prim.getAttribute('POSITION').getArray(), idx = prim.getIndices().getArray(), UV = prim.getAttribute('TEXCOORD_0').getArray();
const tex = d.getRoot().listMaterials()[0].getBaseColorTexture();
const { data: T, info } = await sharp(Buffer.from(tex.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const H = new Float32Array(N * N).fill(-1e9), U = new Float32Array(N * N), V = new Float32Array(N * N);
const wx = (i) => P[i], wy = (i) => -P[i + 1], wz = (i) => -P[i + 2]; // възелът е завъртян на 180° по X
const g = (v) => (v + 0.5) * (N - 1);
for (let t = 0; t < idx.length; t += 3) {
  const A = idx[t], B = idx[t + 1], C = idx[t + 2];
  const ax = g(wx(A * 3)), az = g(wz(A * 3)), bx = g(wx(B * 3)), bz = g(wz(B * 3)), cx = g(wx(C * 3)), cz = g(wz(C * 3));
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(N - 1, Math.ceil(Math.max(ax, bx, cx)));
  const z0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), z1 = Math.min(N - 1, Math.ceil(Math.max(az, bz, cz)));
  const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(den) < 1e-12) continue;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den, l3 = 1 - l1 - l2;
    if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
    const y = l1 * wy(A * 3) + l2 * wy(B * 3) + l3 * wy(C * 3), k = z * N + x;
    if (y > H[k]) { H[k] = y; U[k] = l1 * UV[A * 2] + l2 * UV[B * 2] + l3 * UV[C * 2]; V[k] = l1 * UV[A * 2 + 1] + l2 * UV[B * 2 + 1] + l3 * UV[C * 2 + 1]; }
  }
}
for (let it = 0; it < 6; it++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const k = z * N + x; if (H[k] > -1e8) continue; let s = 0, su = 0, sv = 0, n = 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, zz = z + dz; if (xx >= 0 && zz >= 0 && xx < N && zz < N && H[zz * N + xx] > -1e8) { const q = zz * N + xx; s += H[q]; su += U[q]; sv += V[q]; n++; } } if (n) { H[k] = s / n; U[k] = su / n; V[k] = sv / n; } }
let mn = 1e9, mx = -1e9; for (const v of H) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
console.log('height range', mn, mx, 'm:', ((mx - mn) * S * YK).toFixed(1));
// цвят
const col = Buffer.alloc(N * N * 3);
for (let k = 0; k < N * N; k++) {
  const u = U[k] - Math.floor(U[k]), v = V[k] - Math.floor(V[k]);
  const tx = Math.min(info.width - 1, Math.floor(u * info.width)), ty = Math.min(info.height - 1, Math.floor(v * info.height)), o = (ty * info.width + tx) * 3;
  col[k * 3] = T[o]; col[k * 3 + 1] = T[o + 1]; col[k * 3 + 2] = T[o + 2];
}
await sharp(col, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 88 }).toFile('/tmp/gl/glacier_color.webp');
// световни нормали от височините (при мащаб S и YK): R = nx, G = nz (y се възстановява)
const M = 1024, step = N / M, cell = S / (N - 1);
const nrm = Buffer.alloc(M * M * 3), h = (x, z) => H[Math.min(N - 1, Math.max(0, z)) * N + Math.min(N - 1, Math.max(0, x))] * S * YK;
for (let z = 0; z < M; z++) for (let x = 0; x < M; x++) {
  const X = Math.round(x * step), Z = Math.round(z * step);
  const dx = (h(X + 2, Z) - h(X - 2, Z)) / (4 * cell), dz = (h(X, Z + 2) - h(X, Z - 2)) / (4 * cell);
  const l = Math.hypot(dx, 1, dz), o = (z * M + x) * 3;
  nrm[o] = Math.round((-dx / l * 0.5 + 0.5) * 255); nrm[o + 1] = Math.round((-dz / l * 0.5 + 0.5) * 255); nrm[o + 2] = Math.round(1 / l * 255);
}
await sharp(nrm, { raw: { width: M, height: M, channels: 3 } }).webp({ quality: 92 }).toFile('/tmp/gl/glacier_normal.webp');
// височини за геометрията: 256×256, 0..1 (Uint16, base64)
const G = 256, hm = new Uint16Array(G * G), f = (N - 1) / (G - 1);
for (let z = 0; z < G; z++) for (let x = 0; x < G; x++) { let s = 0, n = 0; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const X = Math.round(x * f) + b, Z = Math.round(z * f) + a; if (X >= 0 && Z >= 0 && X < N && Z < N) { s += H[Z * N + X]; n++; } } hm[z * G + x] = Math.round((s / n - mn) / (mx - mn) * 65535); }
fs.writeFileSync('/tmp/gl/glacier_height.js', `// Височините на ледника (rocky_glacier – snowy landscape), ${G}×${G}, Uint16 в base64.\n// Ред = z (от -0.5 до +0.5 по модела), колона = x. 0 = най-ниската точка, 65535 = върхът.\nexport const GLACIER_SIZE = ${G};\nexport const GLACIER_DATA = '${Buffer.from(hm.buffer).toString('base64')}';\n`);
const img = Buffer.alloc(G * G); for (let i = 0; i < G * G; i++) img[i] = hm[i] >> 8;
await sharp(img, { raw: { width: G, height: G, channels: 1 } }).resize(512, 512).png().toFile('/tmp/gl/height.png');
console.log('done');
