// РЪЦЕТЕ НА АРГОН във VR (models/characters/arm_left.glb / arm_right.glb)
// Моделите са подготвени така: китката е в (0,0,0), пръстите сочат към -Z, гърбът на дланта към +Y.
// С контролери: ръката се закача за "grip" (вътре в стиснатия юмрук), моделът на контролера се скрива.
// С проследяване на ръцете (hand tracking): ръката се закача за ставата на китката.
// Пръстите засега не се движат (моделът няма скелет на пръстите).
import * as THREE from 'three';
import { loadModel } from '../characters/characters.js';

// Ориентация спрямо grip пространството на WebXR:
// гърбът на дланта = +X (дясна) / -X (лява), палецът = -Z, лакътят = +Y.
const GRIP_BASIS = {
  right: new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)),
  left: new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)),
};
// точката от модела, която стои в центъра на юмрука (малко под дланта, към пръстите)
const FIST_POINT = new THREE.Vector3(0, -0.03, -0.075);
// ако на очилата ръката изглежда завъртяна/изместена – настрой тук (радиани / метри)
export const ARM_TWEAK = { rotX: 0, rotY: 0, rotZ: 0, offset: new THREE.Vector3(0, 0, 0) };

export class Arms {
  constructor(renderer, rig) {
    this.renderer = renderer;
    this.models = {};
    this.slots = [];
    for (const side of ['left', 'right']) {
      loadModel(`models/characters/arm_${side}.glb`).then((gltf) => {
        gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; o.frustumCulled = false; } });
        this.models[side] = gltf.scene;
        this.slots.forEach((s) => s.side === side && this._attach(s));
      }).catch(() => console.info(`[arms] arm_${side}.glb not found – showing controllers only`));
    }
    for (let i = 0; i < 2; i++) {
      const grip = renderer.xr.getControllerGrip(i);
      const hand = renderer.xr.getHand(i);
      rig.add(hand);
      const slot = { grip, hand, side: null, tracked: false, holder: new THREE.Group() };
      grip.addEventListener('connected', (e) => {
        slot.side = e.data.handedness === 'left' ? 'left' : 'right';
        slot.tracked = !!e.data.hand;
        this._attach(slot);
      });
      grip.addEventListener('disconnected', () => { slot.holder.removeFromParent(); slot.side = null; });
      this.slots.push(slot);
    }
  }

  _attach(slot) {
    const model = this.models[slot.side];
    if (!model || !slot.side) return;
    const arm = slot.tracked ? model : model; // един модел на страна
    slot.holder.clear();
    slot.holder.add(arm);
    arm.position.set(0, 0, 0);
    arm.quaternion.identity();
    if (slot.tracked) {
      slot.mode = 'wrist'; // закача се в update(), когато ставата на китката се появи
    } else {
      slot.mode = 'grip';
      const q = new THREE.Quaternion().setFromRotationMatrix(GRIP_BASIS[slot.side]);
      q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(ARM_TWEAK.rotX, ARM_TWEAK.rotY, ARM_TWEAK.rotZ)));
      slot.holder.quaternion.copy(q);
      slot.holder.position.copy(FIST_POINT).applyQuaternion(q).negate().add(ARM_TWEAK.offset);
      slot.grip.add(slot.holder);
    }
  }

  update() {
    for (const s of this.slots) {
      if (!s.side) continue;
      if (s.mode === 'grip') {
        // скрива модела на контролера, щом има ръка
        for (const ch of s.grip.children) if (ch !== s.holder) ch.visible = !this.models[s.side];
      } else if (s.mode === 'wrist') {
        const wrist = s.hand.joints?.wrist;
        if (wrist && s.holder.parent !== wrist) {
          s.holder.position.set(0, 0, 0);
          s.holder.quaternion.identity();
          wrist.add(s.holder);
        }
      }
    }
  }
}
