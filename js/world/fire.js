// ОГЪН от частици: пламъци, които се издигат и сменят цвета си, сияние и искри.
// Плавна анимация, без рязко премигване.
import * as THREE from 'three';
import { flameTexture, softDotTexture } from './textures.js';

export function createFlames(parent) {
  const group = new THREE.Group();
  parent.add(group);
  const tex = flameTexture();
  const parts = [];
  const hot = new THREE.Color(0xfff1c8), mid = new THREE.Color(0xff9a32), cool = new THREE.Color(0xb3260c);
  for (let i = 0; i < 38; i++) {
    const m = new THREE.SpriteMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    const s = new THREE.Sprite(m);
    group.add(s);
    parts.push({ s, life: Math.random(), speed: 0.9 + Math.random() * 0.8, ang: Math.random() * Math.PI * 2, rad: 0.05 + Math.random() * 0.2, size: 0.35 + Math.random() * 0.35 });
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDotTexture(), color: 0xff8030, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  glow.position.y = 0.5;
  glow.scale.setScalar(3.2);
  group.add(glow);

  const N = 50, pos = new Float32Array(N * 3), em = [];
  for (let i = 0; i < N; i++) em.push({ age: Math.random() * 3, sp: 0.6 + Math.random() * 0.8, x: 0, z: 0, ph: Math.random() * 6 });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const sparks = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.05, map: softDotTexture(), color: 0xffb060, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  sparks.frustumCulled = false;
  group.add(sparks);
  const c = new THREE.Color();

  return {
    update(dt, t, k) {
      group.visible = k > 0.01;
      if (!group.visible) return;
      for (const p of parts) {
        p.life += dt * p.speed;
        if (p.life > 1) { p.life -= 1; p.ang = Math.random() * Math.PI * 2; p.rad = 0.05 + Math.random() * 0.22; }
        const l = p.life, sway = Math.sin(t * 3 + p.ang * 3) * 0.06 * l;
        p.s.position.set(Math.cos(p.ang) * p.rad * (1 - l) + sway, 0.12 + l * 1.15 * k, Math.sin(p.ang) * p.rad * (1 - l));
        p.s.scale.setScalar((p.size * (1 - l * 0.7)) * k);
        if (l < 0.35) c.copy(hot).lerp(mid, l / 0.35);
        else c.copy(mid).lerp(cool, (l - 0.35) / 0.65);
        p.s.material.color.copy(c);
        p.s.material.opacity = Math.sin(Math.PI * Math.min(1, l * 1.2)) * 0.85;
      }
      glow.material.opacity = (0.32 + 0.04 * Math.sin(t * 2.3)) * k;
      for (let i = 0; i < N; i++) {
        const e = em[i];
        e.age += dt * e.sp;
        if (e.age > 3) { e.age = 0; e.x = (Math.random() - 0.5) * 0.4; e.z = (Math.random() - 0.5) * 0.4; }
        pos[i * 3] = e.x + Math.sin(t + e.ph) * 0.15 * e.age;
        pos[i * 3 + 1] = 0.3 + e.age * 0.9;
        pos[i * 3 + 2] = e.z + Math.cos(t * 0.8 + e.ph) * 0.15 * e.age;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}
