// Режим БЕЗ ОЧИЛА – за бърз тест на компютъра.
// Влачене с мишката = оглеждане. Клик = избор/телепорт. Q/E = завъртане на 45°.
export class DesktopControls {
  constructor(camera, renderer) {
    Object.assign(this, { camera, renderer });
    this.yaw = 0;
    this.pitch = -0.15;
    this.enabled = false;
    const dom = renderer.domElement;
    let last = null;
    dom.addEventListener('pointerdown', (e) => (last = { x: e.clientX, y: e.clientY }));
    window.addEventListener('pointerup', () => (last = null));
    dom.addEventListener('pointermove', (e) => {
      if (!last || !this.enabled) return;
      this.yaw -= (e.clientX - last.x) * 0.005;
      this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch - (e.clientY - last.y) * 0.005));
      last = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.key === 'q' || e.key === 'Q') this.yaw += Math.PI / 4;
      if (e.key === 'e' || e.key === 'E') this.yaw -= Math.PI / 4;
    });
  }
  update() {
    if (!this.enabled || this.renderer.xr.isPresenting) return;
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
