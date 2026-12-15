// ТЕЛЕПОРТ МЕЖДУ ПЛОЩАДКИТЕ
// Всяка зона има бяла точка с име. Посочваш я и натискаш спусъка:
// затъмняване → преместване → изсветляване. Средата никога не се движи плавно.
import * as THREE from 'three';
import { zoneById } from '../shared/layout.js';

export class Teleporter {
  constructor({ rig, camera, fade, interaction, labels }) {
    Object.assign(this, { rig, camera, fade, labels });
    this.busy = false;
    this.locked = false; // по време на заглавия/край
    this.current = null;
    this.cooldown = 0;
    this.onTeleport = null;
    for (const L of labels) {
      L.group.userData.interact = {
        maxDist: 200,
        onSelect: () => this.teleportTo(L.zone.id),
        onHover: (h) => (L.hover = h),
      };
      interaction.add(L.group);
    }
  }

  // моментално поставяне (когато екранът вече е черен)
  placeAt(zoneId) {
    const Z = zoneById[zoneId];
    const head = this.camera.getWorldPosition(new THREE.Vector3());
    const dx = head.x - this.rig.position.x, dz = head.z - this.rig.position.z;
    this.rig.position.set(Z.x - dx, 0, Z.z - dz);
    this.current = zoneId;
    for (const L of this.labels) L.group.visible = L.zone.id !== zoneId; // своята точка не се вижда
  }

  async teleportTo(zoneId) {
    if (this.busy || this.locked || this.cooldown > 0 || zoneId === this.current) return;
    this.busy = true;
    await this.fade.out(0.2);
    this.placeAt(zoneId);
    this.onTeleport?.(zoneId);
    await this.fade.in(0.3);
    this.busy = false;
    this.cooldown = 0.4;
  }

  update(dt) { this.cooldown -= dt; }
}
