// ПОСОЧВАНЕ И ИЗБОР
// VR: лъч от контролера (или ръката), спусък/щипване = избор.
// Компютър (тест): клик с мишката върху предмета.
// Всеки обект с userData.interact = { onSelect, onHover, maxDist } може да се избира.
import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';

function findInteractable(o) {
  while (o) {
    if (o.userData.interact) return o;
    o = o.parent;
  }
  return null;
}
function isVisible(o) {
  while (o) {
    if (!o.visible) return false;
    o = o.parent;
  }
  return true;
}

export class Interaction {
  constructor({ renderer, scene, camera, rig }) {
    Object.assign(this, { renderer, camera });
    this.targets = [];
    this.hovered = new Set();
    this.raycaster = new THREE.Raycaster();
    this.onTooFar = null;
    this.controllers = [];
    this._tmp = new THREE.Vector3();

    const factory = new XRControllerModelFactory();
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
    for (let i = 0; i < 2; i++) {
      const c = renderer.xr.getController(i);
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xdfe9f5, transparent: true, opacity: 0.55 }));
      line.scale.z = 5;
      line.visible = false;
      c.add(line);
      c.userData.line = line;
      c.addEventListener('connected', (e) => (line.visible = e.data.targetRayMode === 'tracked-pointer'));
      c.addEventListener('disconnected', () => (line.visible = false));
      c.addEventListener('selectstart', () => this._select(this._castFrom(c)));
      rig.add(c);
      const grip = renderer.xr.getControllerGrip(i);
      grip.add(factory.createControllerModel(grip));
      rig.add(grip);
      this.controllers.push(c);
    }

    this.reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.05, 0.075, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthTest: false })
    );
    this.reticle.renderOrder = 9000;
    this.reticle.visible = false;
    scene.add(this.reticle);

    // мишка (режим без очила)
    this.mouse = new THREE.Vector2();
    this.mouseActive = false;
    const dom = renderer.domElement;
    let down = null;
    dom.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    dom.addEventListener('pointermove', (e) => { this._setMouse(e); this.mouseActive = true; });
    dom.addEventListener('pointerup', (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved < 6 && !renderer.xr.isPresenting) {
        this._setMouse(e);
        this._select(this._castMouse());
      }
    });
  }

  add(o) { if (!this.targets.includes(o)) this.targets.push(o); }
  remove(o) {
    const i = this.targets.indexOf(o);
    if (i >= 0) this.targets.splice(i, 1);
    if (this.hovered.has(o)) { this.hovered.delete(o); o.userData.interact?.onHover?.(false); }
  }

  _setMouse(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }
  _castFrom(obj) {
    const rot = new THREE.Matrix4().extractRotation(obj.matrixWorld);
    const origin = new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld);
    const dir = new THREE.Vector3(0, 0, -1).applyMatrix4(rot).normalize();
    this.raycaster.set(origin, dir);
    return this._cast();
  }
  _castMouse() {
    this.raycaster.setFromCamera(this.mouse, this.camera);
    return this._cast();
  }
  _cast() {
    this.raycaster.far = 150;
    this.raycaster.camera = this.camera; // нужно за надписите (sprites)
    const hits = this.raycaster.intersectObjects(this.targets, true);
    for (const h of hits) {
      const o = findInteractable(h.object);
      if (!o || !isVisible(o)) continue;
      const max = o.userData.interact.maxDist ?? 7;
      if (h.distance > max) return { object: null, tooFar: o, point: h.point, distance: h.distance };
      return { object: o, point: h.point, distance: h.distance };
    }
    return null;
  }
  _select(res) {
    if (!res) return;
    if (res.object) res.object.userData.interact.onSelect?.(res);
    else if (res.tooFar) this.onTooFar?.(res.tooFar);
  }

  update() {
    const now = new Set();
    let shown = null;
    const xr = this.renderer.xr.isPresenting;
    if (xr) {
      for (const c of this.controllers) {
        if (!c.userData.line.visible) continue;
        const res = this._castFrom(c);
        c.userData.line.scale.z = res ? res.distance : 5;
        if (res?.object) { now.add(res.object); shown ??= res; }
      }
    } else if (this.mouseActive) {
      const res = this._castMouse();
      if (res?.object) { now.add(res.object); shown = res; }
    }
    for (const o of this.hovered) if (!now.has(o)) o.userData.interact?.onHover?.(false);
    for (const o of now) if (!this.hovered.has(o)) o.userData.interact?.onHover?.(true);
    this.hovered = now;

    if (shown) {
      this.reticle.visible = true;
      this.reticle.position.copy(shown.point);
      this.reticle.lookAt(this.camera.getWorldPosition(this._tmp));
    } else this.reticle.visible = false;
    if (!xr) document.body.style.cursor = shown ? 'pointer' : '';
  }
}
