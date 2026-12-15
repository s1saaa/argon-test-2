// РЕКАТА: вода, която тече (на запад, от моста към селото).
//  • Релефът (water_n.webp) се взема в три мащаба, които се плъзгат по течението с различна скорост:
//    едри вълни, средни вълнички и ситни трептения – така водата „тече“ и никога не се повтаря.
//  • Малки истински вълни: повърхността леко се надига и спуска (вертексите).
//  • Отражение на небето под ъгъл (Френел), слънчев отблясък, по-тъмна дълбочина по средата,
//    по-светла и прозрачна вода край бреговете и бяла пяна, която тече покрай камъните на брега.
import * as THREE from 'three';

export function createWater({ length, width, flow = 1 }) {
  const nm = new THREE.TextureLoader().load('textures/terrain/water_n.webp');
  nm.wrapS = nm.wrapT = THREE.RepeatWrapping;
  nm.colorSpace = THREE.NoColorSpace;
  nm.repeat.set(length / 5, width / 5); // една плочка = 5 м
  nm.anisotropy = 8;
  const U = { uTime: { value: 0 }, uFlow: { value: flow }, uLen: { value: length }, uWid: { value: width } };
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1b3640, roughness: 0.1, metalness: 0.0, normalMap: nm, normalScale: new THREE.Vector2(0.28, 0.28),
    transparent: true, opacity: 0.92, envMapIntensity: 1.25,
  });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uFlow; varying vec2 vWM;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWM = position.xy; // метри: x по течението, y напреки
        float wt = uTime * uFlow;
        transformed.z += 0.018 * sin(position.x * 1.7 + wt * 2.6 + position.y * 0.6)
                       + 0.012 * sin(position.x * 3.1 + wt * 3.9 - position.y * 1.3)
                       + 0.008 * sin(position.y * 4.0 + position.x * 0.8 + wt * 1.7);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uFlow; uniform float uLen; uniform float uWid; varying vec2 vWM;')
      .replace('#include <normal_fragment_maps>', `
        float wt = uTime * uFlow;
        vec2 wuv = vNormalMapUv;
        vec3 n1 = texture2D(normalMap, wuv + vec2(wt * 0.11, 0.0)).xyz * 2.0 - 1.0;
        vec3 n2 = texture2D(normalMap, wuv * 2.3 + vec2(wt * 0.27, wt * 0.035)).xyz * 2.0 - 1.0;
        vec3 n3 = texture2D(normalMap, wuv * 5.7 + vec2(wt * 0.46, -wt * 0.06)).xyz * 2.0 - 1.0;
        vec3 mapN = vec3(n1.xy * 0.6 + n2.xy * 0.35 + n3.xy * 0.12, 1.0);
        mapN.xy *= normalScale;
        normal = normalize(tbn * mapN);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float lat = abs(vWM.y);                         // разстояние от средата на реката (м)
        float shallow = smoothstep(1.2, 3.6, lat);      // край бреговете е плитко
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.27, 0.27), shallow * 0.8);
        // пяна: петна, които текат, по-гъсти край брега
        float wt2 = uTime * uFlow;
        float fa = texture2D(normalMap, vWM * vec2(0.09, 0.35) + vec2(wt2 * 0.08, 0.0)).x;
        float fb = texture2D(normalMap, vWM * vec2(0.21, 0.6) + vec2(wt2 * 0.15, 0.3)).y;
        float foam = smoothstep(0.7, 0.86, fa * 0.6 + fb * 0.5) * (0.06 + 0.94 * smoothstep(2.6, 3.8, lat));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.87, 0.9), foam * 0.6);
        diffuseColor.a = mix(diffuseColor.a, 0.72, shallow);
        diffuseColor.a = max(diffuseColor.a, foam);
        // в краищата на реката (до ръба на света) водата избледнява
        float ends = smoothstep(0.0, 8.0, vWM.x + uLen * 0.5) * smoothstep(0.0, 8.0, uLen * 0.5 - vWM.x);
        diffuseColor.a *= ends;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n        roughnessFactor = mix(roughnessFactor, 0.6, foam);');
  };
  mat.customProgramCacheKey = () => 'argon-water-v2';
  const geo = new THREE.PlaneGeometry(length, width, Math.round(length / 0.5), Math.round(width / 0.5));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  mesh.userData.update = (t) => (U.uTime.value = t);
  return mesh;
}
