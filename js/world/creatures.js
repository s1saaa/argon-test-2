// ВЪЛЦИТЕ: когато падне нощта, глутница обикаля в мъглата около Аргон.
// Всеки вълк има два модела: спокоен (walk/run, затворена уста) и агресивен
// (attack – ръмжи с оголени зъби, death – пада мъртъв). Играта ги сменя според състоянието.
import * as THREE from 'three';
import { loadCharacter } from '../characters/characters.js';

const WALK_SPEED = 1.1; // м/с, при които анимацията за ходене изглежда естествено
const RUN_SPEED = 4.5;

export class WolfPack {
  constructor(scene, groundHeight, count = 3) {
    this.groundHeight = groundHeight;
    this.wolves = [];
    this.active = false;
    this.center = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      Promise.all([loadCharacter('wolf_calm'), loadCharacter('wolf_angry')]).then(([calm, angry]) => {
        const root = new THREE.Group();
        root.add(calm.root, angry.root);
        angry.root.visible = false;
        root.visible = false;
        scene.add(root);
        const w = { root, calm, angry, mode: 'calm', angle: (i / count) * Math.PI * 2, radius: 13 + i * 2.2, speed: 0.08 + i * 0.015, timer: 0 };
        calm.root.userData.play('walk', { timeScale: (w.speed * w.radius) / WALK_SPEED });
        this.wolves.push(w);
      });
    }
  }

  _setMode(w, mode) {
    w.mode = mode;
    w.calm.root.visible = mode === 'calm';
    w.angry.root.visible = mode !== 'calm';
  }

  // ръмжи с оголени зъби (за ниво 3: преди и по време на нападение)
  attack(i = 0, seconds = 4) {
    const w = this.wolves[i];
    if (!w || w.mode === 'dead') return;
    this._setMode(w, 'attack');
    w.angry.root.userData.play('attack');
    w.timer = seconds;
  }
  // пада мъртъв и остава да лежи
  die(i = 0) {
    const w = this.wolves[i];
    if (!w || w.mode === 'dead') return;
    this._setMode(w, 'dead');
    w.angry.root.userData.play('death', { once: true });
  }
  // спира за момент (воят се чува отделно като звук)
  howl() {
    const w = this.wolves[0];
    if (w && w.mode === 'calm') w.timer = 3;
  }
  // бързо тичане (напр. при бягство или нападение)
  run(i = 0, on = true) {
    const w = this.wolves[i];
    if (!w) return;
    w.running = on;
    w.calm.root.userData.play(on ? 'run' : 'walk', { timeScale: on ? 1 : (w.speed * w.radius) / WALK_SPEED });
  }

  show(center) { this.active = true; this.center.copy(center); }
  hide() { this.active = false; }

  update(dt) {
    for (const w of this.wolves) {
      w.root.visible = this.active;
      if (!this.active) continue;
      w.calm.mixer?.update(dt);
      w.angry.mixer?.update(dt);
      if (w.mode === 'dead') continue;
      if (w.timer > 0) {
        w.timer -= dt;
        if (w.timer <= 0 && w.mode === 'attack') this._setMode(w, 'calm');
        continue; // стои на място, докато ръмжи
      }
      const sp = w.running ? RUN_SPEED / w.radius : w.speed;
      w.angle += sp * dt;
      const x = this.center.x + Math.cos(w.angle) * w.radius, z = this.center.z + Math.sin(w.angle) * w.radius;
      w.root.position.set(x, this.groundHeight(x, z), z);
      w.root.rotation.y = Math.atan2(-Math.sin(w.angle), Math.cos(w.angle)); // гледа по посоката на движение
      if (!w.calm.mixer) { // заместителят няма анимации – леко поклащане
        const step = (w.t = (w.t || 0) + dt) * 5.5;
        w.root.position.y += Math.abs(Math.sin(step)) * 0.035;
      }
    }
  }
}
