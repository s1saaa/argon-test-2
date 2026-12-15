// ПРОЦЕДУРНИ ТЕКСТУРИ – рисуват се в кода (без външни файлове).
import * as THREE from 'three';
import { rng } from '../util/random.js';

// Повтаряем (tileable) fractal шум, стойности 0..1
function fbm(size, seed, octaves = 5) {
  const out = new Float32Array(size * size);
  const r = rng(seed);
  let amp = 0.5, total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = 4 << o, grid = new Float32Array(cells * cells);
    for (let i = 0; i < grid.length; i++) grid[i] = r();
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * cells, y0 = Math.floor(gy), ty = gy - y0, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * cells, x0 = Math.floor(gx), tx = gx - x0, sx = tx * tx * (3 - 2 * tx);
        const a = grid[(y0 % cells) * cells + (x0 % cells)], b = grid[(y0 % cells) * cells + ((x0 + 1) % cells)];
        const c = grid[((y0 + 1) % cells) * cells + (x0 % cells)], d = grid[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
        out[y * size + x] += amp * ((a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy);
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function canvasOf(size, fill) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size);
  fill(img.data);
  g.putImageData(img, 0, 0);
  return c;
}

// Цветна текстура с фина вариация (умножава се по цвета на материала)
export function noiseTexture({ size = 256, seed = 1, octaves = 5, lo = 0.8, hi = 1.0, repeat = 1, sparkle = 0 } = {}) {
  const n = fbm(size, seed, octaves), r = rng(seed + 99);
  const c = canvasOf(size, (d) => {
    for (let i = 0; i < n.length; i++) {
      let v = lo + (hi - lo) * n[i];
      if (sparkle && r() < sparkle) v = 1; // искрици по снега
      const b = Math.round(v * 255);
      d[i * 4] = b; d[i * 4 + 1] = b; d[i * 4 + 2] = Math.min(255, b + 4); d[i * 4 + 3] = 255;
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

// Normal map от шум – дава релеф без допълнителна геометрия
export function normalTexture({ size = 256, seed = 7, octaves = 5, strength = 2.5, repeat = 1 } = {}) {
  const h = fbm(size, seed, octaves);
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  const c = canvasOf(size, (d) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1) || 1, i = (y * size + x) * 4;
      d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (-dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  return t;
}

const cache = {};
function radial(key, stops) {
  if (cache[key]) return cache[key];
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return (cache[key] = new THREE.CanvasTexture(c));
}
export const softDotTexture = () => radial('dot', [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]);
export const flameTexture = () => radial('flame', [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,230,180,0.85)'], [0.6, 'rgba(255,140,40,0.25)'], [1, 'rgba(255,80,0,0)']]);
export const fogTexture = () => radial('fog', [[0, 'rgba(255,255,255,0.55)'], [0.5, 'rgba(255,255,255,0.22)'], [1, 'rgba(255,255,255,0)']]);
