// ПАНЕЛ С ДЕЙСТВИЯ във VR света (до огнището и работната маса).
// Аргон избира стъпка с лъча; координаторът му казва коя е правилната.
import * as THREE from 'three';

const BTN_W = 0.56, BTN_H = 0.13;

function drawButton(canvas, text, { hover = false, accent = false } = {}) {
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = hover ? 'rgba(70,52,30,0.95)' : 'rgba(18,22,28,0.88)';
  g.strokeStyle = hover ? '#ffd28a' : accent ? '#8fa3b8' : 'rgba(255,255,255,0.25)';
  g.lineWidth = 6;
  g.beginPath();
  g.roundRect(4, 4, canvas.width - 8, canvas.height - 8, 22);
  g.fill();
  g.stroke();
  g.fillStyle = '#f3e9d2';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = 44;
  do { g.font = `bold ${size}px sans-serif`; size -= 2; } while (g.measureText(text).width > canvas.width - 40 && size > 20);
  g.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
}

function makeTextPlane(w, h, cw, ch) {
  const canvas = document.createElement('canvas');
  canvas.width = cw; canvas.height = ch;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, depthWrite: false }));
  mesh.renderOrder = 70;
  return { mesh, canvas, tex };
}

export class ActionPanel {
  constructor({ scene, interaction }) {
    this.interaction = interaction;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    this.header = makeTextPlane(1.2, 0.2, 1200, 200);
    this.header.mesh.position.y = 0.42;
    this.group.add(this.header.mesh);

    this.buttons = [];
    for (let i = 0; i < 7; i++) {
      const b = makeTextPlane(BTN_W, BTN_H, 560, 130);
      const col = i % 2, row = Math.floor(i / 2);
      b.mesh.position.set(i === 6 ? 0 : (col - 0.5) * (BTN_W + 0.04), 0.22 - row * (BTN_H + 0.035), 0.001);
      b.value = null;
      b.label = '';
      b.mesh.userData.interact = {
        maxDist: 6,
        onSelect: () => { if (this.group.visible && b.value != null) this.onPick?.(b.value); },
        onHover: (h) => { if (b.label) { drawButton(b.canvas, b.label, { hover: h, accent: i === 6 }); b.tex.needsUpdate = true; } },
      };
      this.group.add(b.mesh);
      this.buttons.push(b);
    }
  }

  get isOpen() { return this.group.visible; }

  // station: Vector3, viewer: Vector3 (главата на играча)
  open(station, viewer) {
    // панелът застава на 1.6 м пред играча, в посока към станцията
    const dir = new THREE.Vector3(station.x - viewer.x, 0, station.z - viewer.z).normalize();
    this.group.position.set(viewer.x + dir.x * 1.6, 1.25, viewer.z + dir.z * 1.6);
    this.group.lookAt(viewer.x, 1.25, viewer.z);
    this.group.visible = true;
    this.buttons.forEach((b) => this.interaction.add(b.mesh));
  }

  // options: [{label, value}] (до 6) + бутон за изход
  setContent(title, subtitle, options, onPick) {
    this.onPick = onPick;
    const g = this.header.canvas.getContext('2d');
    g.clearRect(0, 0, 1200, 200);
    g.fillStyle = 'rgba(10,14,20,0.8)';
    g.beginPath();
    g.roundRect(0, 10, 1200, 180, 26);
    g.fill();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#f6e7c1';
    g.font = '700 62px Cinzel, Georgia, serif';
    g.fillText(title, 600, 75);
    g.fillStyle = '#b9c4cf';
    g.font = '40px sans-serif';
    g.fillText(subtitle, 600, 145);
    this.header.tex.needsUpdate = true;

    const all = [...options.slice(0, 6), { label: 'Leave', value: '__leave' }];
    this.buttons.forEach((b, i) => {
      const o = i === 6 ? all[all.length - 1] : options[i];
      b.mesh.visible = !!o;
      b.value = o ? o.value : null;
      b.label = o ? o.label : '';
      if (o) { drawButton(b.canvas, o.label, { accent: i === 6 }); b.tex.needsUpdate = true; }
    });
  }

  close() {
    this.group.visible = false;
    this.buttons.forEach((b) => this.interaction.remove(b.mesh));
    this.onPick = null;
  }
}
