// Олекотява анимиран (със скелет) модел: опростява мрежата, пази теглата на костите,
// прави нови UV и изпича текстурата от оригинала. Добавя анимации от друг файл със същия скелет.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { prune, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { Api } from './node_modules/xatlasjs/dist/node/api.mjs';
import createXAtlasModule from './node_modules/xatlasjs/dist/node/xatlas.js';
import sharp from 'sharp'; import fs from 'fs';
await MeshoptSimplifier.ready;
const [SRC, EXTRA, OUT, TRIS, NAME1, NAME2] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(SRC);
const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const A = (n) => prim.getAttribute(n)?.getArray();
const HP = A('POSITION'), HUV = A('TEXCOORD_0'), HI = prim.getIndices().getArray();
const J0 = A('JOINTS_0'), J1 = A('JOINTS_1'), W0 = A('WEIGHTS_0'), W1 = A('WEIGHTS_1');
const mat = prim.getMaterial();
async function decode(tex){ const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; }
const diff = await decode(mat.getBaseColorTexture()), nrm = await decode(mat.getNormalTexture());
// заваряване по позиция
const key = (i) => `${Math.round(HP[i*3]*1e4)},${Math.round(HP[i*3+1]*1e4)},${Math.round(HP[i*3+2]*1e4)}`;
const map = new Map(), remap = new Uint32Array(HP.length/3), wp = [], src = [];
for (let i=0;i<HP.length/3;i++){ const k=key(i); let j=map.get(k); if(j===undefined){ j=wp.length/3; map.set(k,j); wp.push(HP[i*3],HP[i*3+1],HP[i*3+2]); src.push(i); } remap[i]=j; }
const WP = new Float32Array(wp), WI = new Uint32Array(HI.length);
for (let i=0;i<HI.length;i++) WI[i]=remap[HI[i]];
let [LI] = MeshoptSimplifier.simplify(WI, WP, 3, (+TRIS)*3, 0.05);
if (LI.length/3 > (+TRIS)*1.4) { [LI] = MeshoptSimplifier.simplifySloppy(WI, WP, 3, null, (+TRIS)*3, 0.02); console.log('sloppy'); }
console.log('welded', WP.length/3, '-> tris', LI.length/3);
const used = new Map(), lp = [], lsrc = [], LIc = new Uint32Array(LI.length);
for (let i=0;i<LI.length;i++){ let j=used.get(LI[i]); if(j===undefined){ j=lp.length/3; used.set(LI[i],j); lp.push(WP[LI[i]*3],WP[LI[i]*3+1],WP[LI[i]*3+2]); lsrc.push(src[LI[i]]); } LIc[i]=j; }
const lowGeo = new THREE.BufferGeometry(); lowGeo.setAttribute('position', new THREE.Float32BufferAttribute(lp,3)); lowGeo.setIndex(new THREE.BufferAttribute(LIc,1)); lowGeo.computeVertexNormals();
// UV атлас
const XA = Api(createXAtlasModule);
const xa = await new Promise((res)=>{ const a = new XA(()=>res(a), (p)=> './node_modules/xatlasjs/dist/node/'+p); });
xa.createAtlas();
xa.addMesh(new Uint16Array(LIc), new Float32Array(lp), new Float32Array(lowGeo.attributes.normal.array), null, undefined, true, false, 1);
const SIZE = +(process.env.SIZE || 1024);
let area = 0; { const T=new THREE.Triangle(), a=new THREE.Vector3(), b=new THREE.Vector3(), c=new THREE.Vector3(); for (let i=0;i<LIc.length;i+=3){ a.fromArray(lp,LIc[i]*3); b.fromArray(lp,LIc[i+1]*3); c.fromArray(lp,LIc[i+2]*3); area += T.set(a,b,c).getArea(); } }
const atlas = xa.generateAtlas({}, { resolution: 0, padding: 4, bilinear: true, texelsPerUnit: Math.sqrt(0.62*SIZE*SIZE/area) });
if (atlas.atlasCount > 1) throw new Error('atlas pages: ' + atlas.atlasCount); console.log('atlas', atlas.width, atlas.height, 'pages', atlas.atlasCount);
const m0 = atlas.meshes[0], UV = m0.vertex.coords1, NV = m0.vertex.vertices, NN = m0.vertex.normals, NI = m0.index, OLD = m0.oldIndexes;
let umax=0; for (const v of UV) umax=Math.max(umax,v); const sU = umax>1.5?1/atlas.width:1, sV = umax>1.5?1/atlas.height:1;
// изпичане
const hiGeo = new THREE.BufferGeometry(); hiGeo.setAttribute('position', new THREE.BufferAttribute(HP,3)); hiGeo.setIndex(new THREE.BufferAttribute(HI,1));
const bvh = new MeshBVH(hiGeo);
const out = Buffer.alloc(SIZE*SIZE*4), mask = new Uint8Array(SIZE*SIZE);
const p=new THREE.Vector3(), tgt={}, a=new THREE.Vector3(), b=new THREE.Vector3(), c=new THREE.Vector3(), bary=new THREE.Vector3(), tri=new THREE.Triangle();
const samp=(t,u,v)=>{ u-=Math.floor(u); v-=Math.floor(v); const x=Math.min(t.w-1,Math.floor(u*t.w)), y=Math.min(t.h-1,Math.floor(v*t.h)); return (y*t.w+x)*4; };
for (let t=0;t<NI.length;t+=3){
  const i0=NI[t],i1=NI[t+1],i2=NI[t+2];
  const u0=UV[i0*2]*sU*SIZE, v0=UV[i0*2+1]*sV*SIZE, u1=UV[i1*2]*sU*SIZE, v1=UV[i1*2+1]*sV*SIZE, u2=UV[i2*2]*sU*SIZE, v2=UV[i2*2+1]*sV*SIZE;
  const den=(v1-v2)*(u0-u2)+(u2-u1)*(v0-v2); if (Math.abs(den)<1e-12) continue;
  for (let y=Math.max(0,Math.floor(Math.min(v0,v1,v2))-1); y<=Math.min(SIZE-1,Math.ceil(Math.max(v0,v1,v2))+1); y++)
  for (let x=Math.max(0,Math.floor(Math.min(u0,u1,u2))-1); x<=Math.min(SIZE-1,Math.ceil(Math.max(u0,u1,u2))+1); x++){
    const px=x+0.5, py=y+0.5; const w0=((v1-v2)*(px-u2)+(u2-u1)*(py-v2))/den, w1=((v2-v0)*(px-u2)+(u0-u2)*(py-v2))/den, w2=1-w0-w1;
    if (w0<-0.02||w1<-0.02||w2<-0.02) continue;
    p.set(NV[i0*3]*w0+NV[i1*3]*w1+NV[i2*3]*w2, NV[i0*3+1]*w0+NV[i1*3+1]*w1+NV[i2*3+1]*w2, NV[i0*3+2]*w0+NV[i1*3+2]*w1+NV[i2*3+2]*w2);
    bvh.closestPointToPoint(p, tgt);
    const f=tgt.faceIndex, h0=HI[f*3],h1=HI[f*3+1],h2=HI[f*3+2];
    tri.set(a.fromArray(HP,h0*3), b.fromArray(HP,h1*3), c.fromArray(HP,h2*3)); tri.getBarycoord(tgt.point, bary);
    const uu=HUV[h0*2]*bary.x+HUV[h1*2]*bary.y+HUV[h2*2]*bary.z, vv=HUV[h0*2+1]*bary.x+HUV[h1*2+1]*bary.y+HUV[h2*2+1]*bary.z;
    const oc=samp(diff,uu,vv), on=samp(nrm,uu,vv);
    const nx=nrm.data[on]/127.5-1, ny=nrm.data[on+1]/127.5-1, nz=Math.max(0,nrm.data[on+2]/127.5-1);
    const fr = 0.55 + 0.55*Math.max(0, nz*0.75 - nx*0.35 + ny*0.45);
    const o=(y*SIZE+x)*4; out[o]=Math.min(255,diff.data[oc]*fr); out[o+1]=Math.min(255,diff.data[oc+1]*fr); out[o+2]=Math.min(255,diff.data[oc+2]*fr); out[o+3]=255; mask[y*SIZE+x]=1;
  }
}
for (let it=0; it<8; it++){ const m2=mask.slice(); for (let y=0;y<SIZE;y++) for (let x=0;x<SIZE;x++){ if (mask[y*SIZE+x]) continue; let r=0,g=0,bb=0,n=0; for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){ const X=x+dx,Y=y+dy; if(X<0||Y<0||X>=SIZE||Y>=SIZE||!mask[Y*SIZE+X]) continue; const o=(Y*SIZE+X)*4; r+=out[o]; g+=out[o+1]; bb+=out[o+2]; n++; } if(n){ const o=(y*SIZE+x)*4; out[o]=r/n; out[o+1]=g/n; out[o+2]=bb/n; out[o+3]=255; m2[y*SIZE+x]=1; } } mask.set(m2); }
const webp = await sharp(out,{raw:{width:SIZE,height:SIZE,channels:4}}).webp({quality:86}).toBuffer();
// нова геометрия с тегла от оригиналните върхове
const nv = m0.vertexCount, uvN = new Float32Array(nv*2);
const nj0 = new Uint16Array(nv*4), nj1 = new Uint16Array(nv*4), nw0 = new Float32Array(nv*4), nw1 = new Float32Array(nv*4);
for (let i=0;i<nv;i++){ uvN[i*2]=UV[i*2]*sU; uvN[i*2+1]=UV[i*2+1]*sV; const s=lsrc[OLD[i]]; for (let k=0;k<4;k++){ nj0[i*4+k]=J0[s*4+k]; nw0[i*4+k]=W0[s*4+k]; if (J1){ nj1[i*4+k]=J1[s*4+k]; nw1[i*4+k]=W1[s*4+k]; } } }
const buf = doc.getRoot().listBuffers()[0];
const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
for (const s of prim.listSemantics()) prim.setAttribute(s, null);
prim.setAttribute('POSITION', acc('VEC3', new Float32Array(NV))).setAttribute('NORMAL', acc('VEC3', new Float32Array(NN))).setAttribute('TEXCOORD_0', acc('VEC2', uvN))
  .setAttribute('JOINTS_0', acc('VEC4', nj0)).setAttribute('WEIGHTS_0', acc('VEC4', nw0));
if (J1) prim.setAttribute('JOINTS_1', acc('VEC4', nj1)).setAttribute('WEIGHTS_1', acc('VEC4', nw1));
prim.setIndices(acc('SCALAR', new Uint16Array(NI)));
const tex = doc.createTexture('baked').setImage(webp).setMimeType('image/webp');
mat.setBaseColorTexture(tex).setNormalTexture(null).setMetallicRoughnessTexture(null).setRoughnessFactor(0.9).setMetallicFactor(0);
doc.createExtension(EXTTextureWebP).setRequired(true);
// анимации: преименува и добавя втората от другия файл (същия скелет, по имена на възлите)
const anims = doc.getRoot().listAnimations(); if (anims[0] && NAME1 && NAME1 !== '-') anims[0].setName(NAME1);
if (EXTRA && EXTRA !== '-') {
  const d2 = await io.read(EXTRA), a2 = d2.getRoot().listAnimations()[0];
  const nodes = Object.fromEntries(doc.getRoot().listNodes().map(n => [n.getName(), n]));
  const na = doc.createAnimation(NAME2);
  for (const ch of a2.listChannels()) {
    const tn = nodes[ch.getTargetNode().getName()]; if (!tn) continue;
    const s2 = ch.getSampler();
    const s = doc.createAnimationSampler().setInterpolation(s2.getInterpolation())
      .setInput(acc('SCALAR', s2.getInput().getArray().slice())).setOutput(acc(s2.getOutput().getType(), s2.getOutput().getArray().slice()));
    na.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(tn).setTargetPath(ch.getTargetPath()).setSampler(s));
  }
}
await doc.transform(dedup(), prune());
await io.write(OUT, doc);
console.log('done', OUT, Math.round(fs.statSync(OUT).size/1024)+'KB', 'verts', nv);
process.exit(0);
