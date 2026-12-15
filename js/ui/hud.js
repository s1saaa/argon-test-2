// HUD в очилата: задачи (с отметки), залез, лентите здраве/топлина/глад (горе вдясно), глас на разказвача (субтитри),
// съобщения от духовете и бели заглавни надписи (начало/край на ниво).
import * as THREE from 'three';

export class Hud {
  constructor(camera) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024;
    this.canvas.height = 512;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), mat);
    this.mesh.position.set(0, -0.15, -0.9);
    this.mesh.renderOrder = 10001; // над затъмняването
    camera.add(this.mesh);

    // лентите (здраве/топлина/глад) – отделна табела в ГОРНИЯ ДЕСЕН ЪГЪЛ на погледа
    this.camera = camera;
    this.barCanvas = document.createElement('canvas');
    this.barCanvas.width = 512;
    this.barCanvas.height = 224;
    this.barTex = new THREE.CanvasTexture(this.barCanvas);
    this.barTex.colorSpace = THREE.SRGBColorSpace;
    this.barMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.256, 0.112),
      new THREE.MeshBasicMaterial({ map: this.barTex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
    this.barMesh.renderOrder = 10001;
    this.barMesh.visible = false;
    camera.add(this.barMesh);
    this.xr = false;

    this.tasks = []; // [{text, done}]
    this.carried = '';
    this.clock = '';
    this.warmth = 100;
    this.health = 100;
    this.hunger = 100;
    this.room = '';
    this.subtitle = null;
    this.messages = [];
    this.title = null;
    this.showGame = false; // задачите/топлината се показват само по време на игра
    this.dirty = true;
    this.acc = 0;
  }

  setTasks(tasks, carried) {
    const key = JSON.stringify(tasks) + carried;
    if (key !== this._tk) { this._tk = key; this.tasks = tasks; this.carried = carried; this.dirty = true; }
  }
  setClock(text) { if (text !== this.clock) { this.clock = text; this.dirty = true; } }
  setWarmth(w) { this.setBars(this.health, w, this.hunger); }
  setBars(health, warmth, hunger) {
    const r = Math.round;
    if (r(health) !== r(this.health) || r(warmth) !== r(this.warmth) || r(hunger) !== r(this.hunger)) this.dirty = true;
    this.health = health; this.warmth = warmth; this.hunger = hunger;
  }
  setRoom(code) { this.room = code; this.dirty = true; }
  // във VR ъгълът на екрана не се вижда удобно – табелата е горе вдясно, ~20° встрани и ~12° нагоре
  setXR(v) { this.xr = v; }
  _placeBars() {
    const d = 0.8, w = 0.256, h = 0.112, m = 0.012;
    if (this.xr) { this.barMesh.position.set(0.29, 0.17, -d); return; }
    const cam = this.camera;
    const halfH = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * d, halfW = halfH * cam.aspect;
    this.barMesh.position.set(halfW - w / 2 - m, halfH - h / 2 - m, -d); // точно в горния десен ъгъл
  }
  setGameVisible(v) { this.showGame = v; this.dirty = true; }
  showSubtitle(text, seconds = 6) { this.subtitle = { text, life: seconds }; this.dirty = true; }
  showMessage(text, color = '#ffffff', seconds = 6) {
    this.messages.push({ text, color, life: seconds });
    if (this.messages.length > 3) this.messages.shift();
    this.dirty = true;
  }
  // бял надпис (име на ниво); seconds = Infinity → остава завинаги
  showTitle(title, sub = '', seconds = 5) { this.title = { title, sub, life: seconds }; this.dirty = true; }

  update(dt) {
    const tick = (o) => o && (o.life -= dt);
    this.messages.forEach(tick);
    tick(this.subtitle);
    tick(this.title);
    const n = this.messages.length;
    this.messages = this.messages.filter((m) => m.life > 0);
    if (n !== this.messages.length) this.dirty = true;
    if (this.subtitle && this.subtitle.life <= 0) { this.subtitle = null; this.dirty = true; }
    if (this.title && this.title.life <= 0) { this.title = null; this.dirty = true; }
    this.acc += dt;
    this.barMesh.visible = this.showGame && !this.title;
    if (this.barMesh.visible) this._placeBars();
    const fading = this.messages.some((m) => m.life < 1) || (this.title && this.title.life < 1.5) || (this.subtitle && this.subtitle.life < 1) || (this.showGame && this.health < 30);
    if (this.dirty || (this.acc > 0.08 && fading)) { this.draw(); this.dirty = false; this.acc = 0; }
  }

  draw() {
    const g = this.ctx, W = 1024;
    g.clearRect(0, 0, W, 512);
    g.textBaseline = 'middle';

    if (this.title) {
      g.globalAlpha = Math.min(1, this.title.life / 1.5);
      g.textAlign = 'center';
      g.fillStyle = '#ffffff';
      g.font = '700 72px Cinzel, Georgia, serif';
      g.fillText(this.title.title, W / 2, 200);
      if (this.title.sub) { g.font = '500 40px Cinzel, Georgia, serif'; g.fillText(this.title.sub, W / 2, 275); }
      g.globalAlpha = 1;
      this.tex.needsUpdate = true;
      return; // при заглавие не се показва нищо друго
    }

    if (this.showGame) {
      // задачите (до 2 реда); лентите са на отделна табела горе вдясно
      const TW = W - 32;
      panel(g, 16, 10, TW, 128);
      g.textAlign = 'left';
      g.font = 'bold 24px sans-serif';
      let x = 34, y = 38;
      for (const t of this.tasks) {
        const s = (t.done ? '✓ ' : '○ ') + t.text, w = g.measureText(s).width;
        if (x + w > 16 + TW - 14) { x = 34; y += 34; }
        g.fillStyle = t.done ? '#8fe08a' : '#f3e9d2';
        g.fillText(s, x, y);
        x += w + 22;
      }
      g.font = '21px sans-serif';
      g.fillStyle = '#b9c4cf';
      g.fillText(fit(g, this.carried, TW - 200), 34, 116);
      g.textAlign = 'right';
      g.fillStyle = '#ffcf9a';
      g.fillText(this.clock, 16 + TW - 18, 116);

      this.drawBars();
    }

    if (this.subtitle) {
      g.globalAlpha = Math.min(1, this.subtitle.life);
      g.font = 'italic 27px serif';
      g.textAlign = 'center';
      const lines = wrap(g, this.subtitle.text, W - 140);
      panel(g, 50, 150, W - 100, 22 + lines.length * 36);
      g.fillStyle = '#dbe8ff';
      lines.forEach((l, i) => g.fillText(l, W / 2, 170 + 18 + i * 36));
      g.globalAlpha = 1;
    }

    let y = 430;
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const m = this.messages[i];
      g.globalAlpha = Math.min(1, m.life);
      g.font = 'bold 26px sans-serif';
      const text = fit(g, m.text, W - 80);
      const w = g.measureText(text).width + 40;
      panel(g, W / 2 - w / 2, y - 22, w, 44);
      g.textAlign = 'center';
      g.fillStyle = m.color;
      g.fillText(text, W / 2, y);
      y -= 50;
    }
    g.globalAlpha = 1;

    if (this.showGame && this.room) {
      g.textAlign = 'right';
      g.font = 'bold 22px sans-serif';
      g.fillStyle = '#9fb0c2';
      g.fillText('Code: ' + this.room, W - 24, 488);
    }
    this.tex.needsUpdate = true;
  }
}

// малката табела с лентите
Hud.prototype.drawBars = function () {
  const g = this.barCanvas.getContext('2d');
  g.clearRect(0, 0, 512, 224);
  panel(g, 4, 4, 504, 216);
  const k = (v) => Math.max(0, Math.min(1, v / 100));
  const kw = k(this.warmth);
  const warmCol = kw < 0.3 ? '#5aa9e6' : '#ff9a3c'; // оранжева; синя, когато ти е студено
  const lowHealth = this.health < 30 && Math.floor(performance.now() / 400) % 2 === 0;
  bigBar(g, 24, 46, 'HEALTH', k(this.health), lowHealth ? '#ff6a6a' : '#d8383c');
  bigBar(g, 24, 112, 'WARMTH', kw, warmCol);
  bigBar(g, 24, 178, 'HUNGER', k(this.hunger), '#9c4526'); // кафяво-червено
  this.barTex.needsUpdate = true;
};
function bigBar(g, x, y, label, k, color) {
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.font = 'bold 34px sans-serif';
  g.fillStyle = '#dfe7ee';
  g.fillText(label, x, y);
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(x + 186, y - 19, 282, 38);
  g.fillStyle = color;
  g.fillRect(x + 190, y - 15, 274 * k, 30);
}

// една лента: надпис отляво, лента отдясно
function bar(g, x, y, label, k, color) {
  g.textAlign = 'left';
  g.font = 'bold 19px sans-serif';
  g.fillStyle = '#dfe7ee';
  g.fillText(label, x, y);
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(x + 104, y - 11, 158, 22);
  g.fillStyle = color;
  g.fillRect(x + 106, y - 9, 154 * k, 18);
}

function panel(g, x, y, w, h) {
  g.fillStyle = 'rgba(10,14,20,0.55)';
  g.beginPath();
  g.roundRect(x, y, w, h, 16);
  g.fill();
}
function fit(g, text, maxW) {
  if (g.measureText(text).width <= maxW) return text;
  while (text.length > 3 && g.measureText(text + '…').width > maxW) text = text.slice(0, -1);
  return text + '…';
}
function wrap(g, text, maxW) {
  const words = text.split(' '), lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (g.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}
