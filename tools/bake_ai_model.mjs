// Изпича козината от оригиналния вълк (1M триъгълника) върху олекотен модел (~9k) с нови UV.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { Api } from './node_modules/xatlasjs/dist/node/api.mjs';
import createXAtlasModule from './node_modules/xatlasjs/dist/node/xatlas.js';
import sharp from 'sharp'; import fs from 'fs';
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.env.SRC);
const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const HP0 = prim.getAttribute('POSITION').getArray(), HUV = prim.getAttribute('TEXCOORD_0').getArray(), HI = prim.getIndices().getArray();
const mat = prim.getMaterial();
// прилага трансформацията на възела (мащаб 100 и завъртане) към върховете
const wm = doc.getRoot().listNodes().find((n) => n.getMesh()).getWorldMatrix();
const HP = new Float32Array(HP0.length);
for (let i = 0; i < HP0.length; i += 3) { const x=HP0[i],y=HP0[i+1],z=HP0[i+2]; HP[i]=wm[0]*x+wm[4]*y+wm[8]*z+wm[12]; HP[i+1]=wm[1]*x+wm[5]*y+wm[9]*z+wm[13]; HP[i+2]=wm[2]*x+wm[6]*y+wm[10]*z+wm[14]; }
async function decode(tex){ const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; }
const diff = await decode(mat.getBaseColorTexture());
console.log('hi tris', HI.length/3, 'tex', diff.w, diff.h);

// 1) заварява по позиция (без UV шевове) и опростява
const key = (i) => `${Math.round(HP[i*3]*1e4)},${Math.round(HP[i*3+1]*1e4)},${Math.round(HP[i*3+2]*1e4)}`;
const map = new Map(), remap = new Uint32Array(HP.length/3), wp = [];
for (let i=0;i<HP.length/3;i++){ const k=key(i); let j=map.get(k); if(j===undefined){ j=wp.length/3; map.set(k,j); wp.push(HP[i*3],HP[i*3+1],HP[i*3+2]); } remap[i]=j; }
const WP = new Float32Array(wp), WI = new Uint32Array(HI.length);
for (let i=0;i<HI.length;i++) WI[i]=remap[HI[i]];
console.log('welded verts', WP.length/3);
let [LI, err] = MeshoptSimplifier.simplify(WI, WP, 3, (+process.env.TRIS)*3, +(process.env.ERR || 0.05), ['LockBorder'].filter(()=>false));
console.log('simplify ->', LI.length/3, err);
if (LI.length/3 > 12000) { [LI, err] = MeshoptSimplifier.simplifySloppy(WI, WP, 3, null, (+process.env.TRIS)*3, 0.02); console.log('sloppy ->', LI.length/3); }
// компактира
const used = new Map(), lp = [];
const LIc = new Uint32Array(LI.length);
for (let i=0;i<LI.length;i++){ let j=used.get(LI[i]); if(j===undefined){ j=lp.length/3; used.set(LI[i],j); lp.push(WP[LI[i]*3],WP[LI[i]*3+1],WP[LI[i]*3+2]); } LIc[i]=j; }
let lowGeo = new THREE.BufferGeometry();
lowGeo.setAttribute('position', new THREE.Float32BufferAttribute(lp,3)); lowGeo.setIndex(new THREE.BufferAttribute(LIc,1)); lowGeo.computeVertexNormals();

// 2) нови UV с xatlas
const XA = Api(createXAtlasModule);
const xa = await new Promise((res)=>{ const a = new XA(()=>res(a), (p,d)=> './node_modules/xatlasjs/dist/node/'+p); });
xa.createAtlas();
xa.addMesh(new Uint16Array(LIc), new Float32Array(lp), new Float32Array(lowGeo.attributes.normal.array), null, undefined, true, false, 1);
const SIZE = +(process.env.SIZE || 1024);
let area = 0; { const P=lp, I=LIc; const A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(); for (let i=0;i<I.length;i+=3){ A.fromArray(P,I[i]*3); B.fromArray(P,I[i+1]*3); C.fromArray(P,I[i+2]*3); area += new THREE.Triangle(A,B,C).getArea(); } }
const tpu = Math.sqrt(0.62 * SIZE * SIZE / area);
console.log('area', area.toFixed(3), 'tpu', tpu.toFixed(1));
const atlas = xa.generateAtlas({}, { resolution: 0, padding: 4, bilinear: true, texelsPerUnit: tpu });
if (atlas.atlasCount > 1) throw new Error('atlas pages: ' + atlas.atlasCount);
const m0 = atlas.meshes[0];
console.log('atlas', atlas.width, atlas.height, 'count', atlas.atlasCount, 'verts', m0.vertexCount);
const UV = m0.vertex.coords1; let umax=0; for (const v of UV) umax=Math.max(umax,v);
const scaleU = umax > 1.5 ? 1/atlas.width : 1, scaleV = umax > 1.5 ? 1/atlas.height : 1;
const NV = m0.vertex.vertices, NN = m0.vertex.normals, NI = m0.index;
{ let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9]; for(let i=0;i<NV.length;i++){ mn[i%3]=Math.min(mn[i%3],NV[i]); mx[i%3]=Math.max(mx[i%3],NV[i]); } console.log('pos range', mn, mx, 'umax', umax, 'NI', NI.length, 'maxIdx', NI.reduce((a, b) => Math.max(a, b), 0)); }

// 3) BVH на оригинала
const hiGeo = new THREE.BufferGeometry();
hiGeo.setAttribute('position', new THREE.BufferAttribute(HP,3)); hiGeo.setIndex(new THREE.BufferAttribute(HI,1));
const bvh = new MeshBVH(hiGeo);
const out = Buffer.alloc(SIZE*SIZE*4), mask = new Uint8Array(SIZE*SIZE);
const ray = new THREE.Ray(), nrmL = new THREE.Vector3(), fn = new THREE.Vector3(); const RAYOFF = +(process.env.RAYOFF || 0.06);
const p = new THREE.Vector3(), tgt = {}, a=new THREE.Vector3(), b=new THREE.Vector3(), c=new THREE.Vector3(), bary=new THREE.Vector3(), tri=new THREE.Triangle();
const nrm = mat.getNormalTexture() ? await decode(mat.getNormalTexture()) : null;
function fur(u,v){ if (!nrm) return 1; u=u-Math.floor(u); v=v-Math.floor(v); const x=Math.min(nrm.w-1,Math.floor(u*nrm.w)), y=Math.min(nrm.h-1,Math.floor(v*nrm.h)); const o=(y*nrm.w+x)*4; const nx=nrm.data[o]/127.5-1, ny=nrm.data[o+1]/127.5-1, nz=Math.max(0,nrm.data[o+2]/127.5-1); const lit = Math.max(0, nz*0.75 + nx*-0.35 + ny*0.45); return 0.5 + 0.62*lit; }
function sample(u,v){ u=u-Math.floor(u); v=v-Math.floor(v); const x=Math.min(diff.w-1,Math.floor(u*diff.w)), y=Math.min(diff.h-1,Math.floor(v*diff.h)); const o=(y*diff.w+x)*4; return [diff.data[o],diff.data[o+1],diff.data[o+2]]; }
const t0=Date.now();
for (let t=0;t<NI.length;t+=3){
  const i0=NI[t],i1=NI[t+1],i2=NI[t+2];
  const u0=UV[i0*2]*scaleU*SIZE, v0=UV[i0*2+1]*scaleV*SIZE, u1=UV[i1*2]*scaleU*SIZE, v1=UV[i1*2+1]*scaleV*SIZE, u2=UV[i2*2]*scaleU*SIZE, v2=UV[i2*2+1]*scaleV*SIZE;
  const minx=Math.max(0,Math.floor(Math.min(u0,u1,u2))-1), maxx=Math.min(SIZE-1,Math.ceil(Math.max(u0,u1,u2))+1);
  const miny=Math.max(0,Math.floor(Math.min(v0,v1,v2))-1), maxy=Math.min(SIZE-1,Math.ceil(Math.max(v0,v1,v2))+1);
  const den=(v1-v2)*(u0-u2)+(u2-u1)*(v0-v2); if (Math.abs(den)<1e-12) continue;
  for (let y=miny;y<=maxy;y++) for (let x=minx;x<=maxx;x++){
    const px=x+0.5, py=y+0.5;
    let w0=((v1-v2)*(px-u2)+(u2-u1)*(py-v2))/den, w1=((v2-v0)*(px-u2)+(u0-u2)*(py-v2))/den, w2=1-w0-w1;
    if (w0<-0.02||w1<-0.02||w2<-0.02) continue;
    p.set(NV[i0*3]*w0+NV[i1*3]*w1+NV[i2*3]*w2, NV[i0*3+1]*w0+NV[i1*3+1]*w1+NV[i2*3+1]*w2, NV[i0*3+2]*w0+NV[i1*3+2]*w1+NV[i2*3+2]*w2);
    nrmL.set(NN[i0*3]*w0+NN[i1*3]*w1+NN[i2*3]*w2, NN[i0*3+1]*w0+NN[i1*3+1]*w1+NN[i2*3+1]*w2, NN[i0*3+2]*w0+NN[i1*3+2]*w1+NN[i2*3+2]*w2).normalize();
    let best = null, bestD = 1e9;
    for (const sgn of [1, -1]) {
      ray.origin.copy(p).addScaledVector(nrmL, sgn * RAYOFF); ray.direction.copy(nrmL).multiplyScalar(-sgn);
      const hits = bvh.raycast(ray, THREE.DoubleSide).sort((x, y) => x.distance - y.distance);
      for (const h of hits) {
        const ff = h.faceIndex; a.fromArray(HP,HI[ff*3]*3); b.fromArray(HP,HI[ff*3+1]*3); c.fromArray(HP,HI[ff*3+2]*3);
        tri.set(a,b,c); tri.getNormal(fn);
        if (fn.dot(nrmL) < 0.2) continue; // противоположната страна – прескачаме
        best = { faceIndex: ff, point: h.point.clone() }; break; // първата видима повърхност отвън
      }
      if (best) break;
    }
    if (best) { tgt.faceIndex = best.faceIndex; tgt.point = best.point; } else bvh.closestPointToPoint(p, tgt);
    const f=tgt.faceIndex, h0=HI[f*3],h1=HI[f*3+1],h2=HI[f*3+2];
    a.fromArray(HP,h0*3); b.fromArray(HP,h1*3); c.fromArray(HP,h2*3); tri.set(a,b,c); tri.getBarycoord(tgt.point, bary);
    const uu=HUV[h0*2]*bary.x+HUV[h1*2]*bary.y+HUV[h2*2]*bary.z, vv=HUV[h0*2+1]*bary.x+HUV[h1*2+1]*bary.y+HUV[h2*2+1]*bary.z;
    const col=sample(uu,vv), o=(y*SIZE+x)*4, fr=fur(uu,vv);
    out[o]=Math.min(255,col[0]*fr); out[o+1]=Math.min(255,col[1]*fr); out[o+2]=Math.min(255,col[2]*fr); out[o+3]=255; mask[y*SIZE+x]=1;
  }
}
let cnt=0; for (const m of mask) cnt+=m; console.log('texels', cnt); console.log('baked in', (Date.now()-t0)/1000,'s');
// разширява ръбовете (за да няма шевове)
for (let it=0; it<8; it++){ const m2=mask.slice(); for (let y=0;y<SIZE;y++) for (let x=0;x<SIZE;x++){ if (mask[y*SIZE+x]) continue; let r=0,g=0,bb=0,n=0; for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){ const X=x+dx,Y=y+dy; if(X<0||Y<0||X>=SIZE||Y>=SIZE||!mask[Y*SIZE+X]) continue; const o=(Y*SIZE+X)*4; r+=out[o]; g+=out[o+1]; bb+=out[o+2]; n++; } if(n){ const o=(y*SIZE+x)*4; out[o]=r/n; out[o+1]=g/n; out[o+2]=bb/n; out[o+3]=255; m2[y*SIZE+x]=1; } } mask.set(m2); }
const png = await sharp(out,{raw:{width:SIZE,height:SIZE,channels:4}}).webp({quality:88}).toBuffer();

// 4) нов GLB
const nd = new Document(); const buf = nd.createBuffer();
const uvN = new Float32Array(m0.vertexCount*2); for (let i=0;i<m0.vertexCount;i++){ uvN[i*2]=UV[i*2]*scaleU; uvN[i*2+1]=UV[i*2+1]*scaleV; }
const tex = nd.createTexture('wolf_baked').setImage(png).setMimeType('image/webp');
const material = nd.createMaterial('wolf').setBaseColorTexture(tex).setRoughnessFactor(0.8).setMetallicFactor(0);
const pr = nd.createPrimitive().setMaterial(material)
  .setAttribute('POSITION', nd.createAccessor().setType('VEC3').setArray(new Float32Array(NV)).setBuffer(buf))
  .setAttribute('NORMAL', nd.createAccessor().setType('VEC3').setArray(new Float32Array(NN)).setBuffer(buf))
  .setAttribute('TEXCOORD_0', nd.createAccessor().setType('VEC2').setArray(uvN).setBuffer(buf))
  .setIndices(nd.createAccessor().setType('SCALAR').setArray(new Uint16Array(NI)).setBuffer(buf));
nd.createScene().addChild(nd.createNode('wolf').setMesh(nd.createMesh('wolf').addPrimitive(pr)));
nd.createExtension((await import('@gltf-transform/extensions')).EXTTextureWebP).setRequired(true);
await io.write((process.env.BAKE_OUT || '/tmp/wolf2/wolf_baked.glb'), nd);
console.log('done', Math.round(fs.statSync((process.env.BAKE_OUT || '/tmp/wolf2/wolf_baked.glb')).size/1024)+'KB');
process.exit(0);
