// МАТЕРИАЛЪТ НА ЗЕМЯТА: сняг, скали и планината (ледника) в един шейдър.
//  • Сняг навсякъде: безшевна текстура (textures/terrain/snow.webp) – вятърни вълнички, преспи
//    и зърнеста повърхност; R/G = релеф (нормали), B = лека промяна в белотата. Взема се в два
//    мащаба (6 м и 43 м), за да не се вижда повторение.
//  • Искрици: отделни снежинки проблясват, когато главата се движи (само отблизо).
//  • Скали по стръмните склонове: triplanar текстура (rock.webp + rock_n.webp) – тъмен камък
//    със сняг по первазите; няма разтягане по отвесните места.
//  • Планината: цветът и релефът на модела на ледника (glacier_color/normal.webp) върху неговата
//    площ, с плавен преход към останалата земя.
//  • Цветовете от върховете на терена (пепел в селото, пръст в лагера, бряг) остават.
import * as THREE from 'three';
import { GLACIER } from './glacier.js';
import { RIVER } from '../shared/layout.js';

const loader = new THREE.TextureLoader();
function slot(fallback, url, { srgb = false, repeat = true } = {}) {
  const u = { value: fallback };
  loader.load(url, (t) => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.flipY = false;
    t.anisotropy = 8;
    t.needsUpdate = true;
    u.value = t;
  });
  return u;
}
const px = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };

export function createGroundMaterial() {
  const flatN = px(128, 128, 255), white = px(240, 244, 248), grey = px(90, 88, 84);
  const U = {
    tSnow: slot(px(128, 128, 200), 'textures/terrain/snow.webp'),
    tRock: slot(grey, 'textures/terrain/rock.webp', { srgb: true }),
    tRockN: slot(flatN, 'textures/terrain/rock_n.webp'),
    tGlac: slot(white, 'textures/terrain/glacier_color.webp', { srgb: true, repeat: false }),
    tGlacN: slot(px(128, 128, 255), 'textures/terrain/glacier_normal.webp', { repeat: false }),
    uGlac: { value: new THREE.Vector4(GLACIER.x, GLACIER.z, GLACIER.size, GLACIER.edge) },
    uGlacRot: { value: new THREE.Vector2(Math.cos(GLACIER.rot), Math.sin(GLACIER.rot)) },
    uRiver: { value: new THREE.Vector4(RIVER.ax, RIVER.az, RIVER.bx, RIVER.bz) },
    uRiverK: { value: new THREE.Vector2(GLACIER.river[0], GLACIER.river[1]) },
    uSpark: { value: 1 },
  };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGW;\nvarying vec3 vGN;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vGW = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vGN = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tSnow; uniform sampler2D tRock; uniform sampler2D tRockN;
        uniform sampler2D tGlac; uniform sampler2D tGlacN;
        uniform vec4 uGlac; uniform vec2 uGlacRot; uniform float uSpark; uniform vec4 uRiver; uniform vec2 uRiverK;
        varying vec3 vGW; varying vec3 vGN;
        float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        vec3 triRock(sampler2D t, vec3 p, vec3 bw) { return texture2D(t, p.zy).rgb * bw.x + texture2D(t, p.xz).rgb * bw.y + texture2D(t, p.xy).rgb * bw.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 gWP = vGW;
        vec3 gN = normalize(vGN);
        float gDist = length(cameraPosition - gWP);
        vec4 sA = texture2D(tSnow, gWP.xz / 6.0);
        vec4 sB = texture2D(tSnow, gWP.xz / 43.0 + 0.31);
        float sVar = (0.9 + 0.1 * sA.b) * (0.92 + 0.11 * sB.b);
        vec3 gCol = diffuseColor.rgb * sVar * vec3(0.985, 0.995, 1.02);
        vec3 gNW = gN;
        // --- планината (ледникът) ---
        vec2 gd = gWP.xz - uGlac.xy;
        vec2 gl = vec2(uGlacRot.x * gd.x - uGlacRot.y * gd.y, uGlacRot.y * gd.x + uGlacRot.x * gd.y);
        vec2 gUV = gl / uGlac.z + 0.5;
        float gW = smoothstep(0.0, uGlac.w, min(min(gUV.x, 1.0 - gUV.x), min(gUV.y, 1.0 - gUV.y)));
        vec2 rAB = uRiver.zw - uRiver.xy, rAP = gWP.xz - uRiver.xy;
        float rD = length(rAP - rAB * clamp(dot(rAP, rAB) / dot(rAB, rAB), 0.0, 1.0));
        gW *= smoothstep(uRiverK.x, uRiverK.y, rD);
        if (gW > 0.0) {
          vec3 gc = texture2D(tGlac, gUV).rgb;
          float white = smoothstep(0.35, 0.7, dot(gc, vec3(0.3333)));
          gc *= mix(1.0, sVar, white);
          gCol = mix(gCol, gc * vec3(0.98, 1.0, 1.03), gW);
          vec3 gn = texture2D(tGlacN, gUV).rgb * 2.0 - 1.0;
          vec3 gnl = normalize(vec3(gn.x, max(gn.z, 0.05), gn.y));
          vec3 gnw = vec3(uGlacRot.x * gnl.x + uGlacRot.y * gnl.z, gnl.y, -uGlacRot.y * gnl.x + uGlacRot.x * gnl.z);
          gNW = normalize(mix(gN, gnw, gW * 0.85));
        }
        // --- скали по стръмното (извън планината – там скалите са в нейната текстура) ---
        float rockK = smoothstep(0.9, 0.7, gNW.y + (sB.b - 0.5) * 0.2) * (1.0 - gW);
        rockK = max(rockK, smoothstep(0.78, 0.6, gNW.y + (sB.b - 0.5) * 0.15) * gW * 0.85); // отвесните стени на планината
        if (rockK > 0.002) {
          vec3 bw = pow(abs(gNW), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
          vec3 rc = triRock(tRock, gWP / 4.0, bw) * 0.55 + triRock(tRock, gWP / 13.0 + 0.37, bw) * 0.45;
          gCol = mix(gCol, rc, rockK);
          vec2 nX = texture2D(tRockN, gWP.zy / 4.0).xy * 2.0 - 1.0;
          vec2 nY = texture2D(tRockN, gWP.xz / 4.0).xy * 2.0 - 1.0;
          vec2 nZ = texture2D(tRockN, gWP.xy / 4.0).xy * 2.0 - 1.0;
          vec3 pert = vec3(0.0, nX.y, nX.x) * bw.x + vec3(nY.x, 0.0, nY.y) * bw.y + vec3(nZ.x, nZ.y, 0.0) * bw.z;
          gNW = normalize(gNW + pert * rockK * 0.9);
        }
        // --- релеф на снега: вълнички отблизо, преспи отдалеч ---
        float snowAmt = smoothstep(0.42, 0.75, dot(gCol, vec3(0.3333)));
        float near = 1.0 - smoothstep(20.0, 70.0, gDist);
        vec2 dn = (sA.rg * 2.0 - 1.0) * 1.5 * (0.3 + 0.7 * near) + (sB.rg * 2.0 - 1.0) * 0.6;
        gNW = normalize(gNW + vec3(dn.x, 0.0, dn.y) * snowAmt);
        diffuseColor.rgb = gCol;`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gNW, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec2 sc = gWP.xz * 26.0; vec2 ci = floor(sc); vec2 cf = fract(sc) - 0.5;
          float h1 = gHash(ci);
          vec3 V = normalize(cameraPosition - gWP);
          float tw = fract(h1 * 57.3 + dot(V, vec3(23.0, 11.0, 31.0)));
          float sp = step(0.93, h1) * smoothstep(0.9, 1.0, tw) * smoothstep(0.17, 0.0, length(cf));
          sp *= snowAmt * (1.0 - smoothstep(5.0, 18.0, gDist));
          totalEmissiveRadiance += vec3(0.9, 0.95, 1.0) * sp * uSpark * 2.2;
        }`);
  };
  mat.customProgramCacheKey = () => 'argon-ground-v2';
  return { material: mat, uniforms: U };
}
