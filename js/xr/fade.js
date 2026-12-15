// FADE THROUGH BLACK – черна сфера около главата, чиято прозрачност се анимира.
// Работи и във VR, и на компютъра. Използва се при всеки телепорт и смяна на сцена.
import * as THREE from 'three';

export class Fade {
  constructor(camera) {
    this.mat = new THREE.MeshBasicMaterial({
      color: 0x000000, side: THREE.BackSide, transparent: true, opacity: 1,
      depthTest: false, depthWrite: false, fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), this.mat);
    this.mesh.renderOrder = 10000;
    this.mesh.frustumCulled = false;
    camera.add(this.mesh);
    this.target = 1;
    this.speed = 1;
    this.waiting = [];
  }
  to(opacity, seconds) {
    return new Promise((resolve) => {
      this.target = opacity;
      this.speed = Math.abs(opacity - this.mat.opacity) / Math.max(seconds, 0.001);
      this.waiting.push(resolve);
    });
  }
  out(seconds = 0.25) { return this.to(1, seconds); }
  in(seconds = 0.25) { return this.to(0, seconds); }
  update(dt) {
    const o = this.mat.opacity, step = this.speed * dt;
    if (o !== this.target) {
      this.mat.opacity = Math.abs(this.target - o) <= step ? this.target : o + Math.sign(this.target - o) * step;
    }
    if (this.mat.opacity === this.target && this.waiting.length) {
      const w = this.waiting;
      this.waiting = [];
      w.forEach((r) => r());
    }
    this.mesh.visible = this.mat.opacity > 0.001;
  }
}
