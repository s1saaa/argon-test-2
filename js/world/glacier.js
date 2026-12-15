// ПЛАНИНАТА: моделът „Rocky Glacier – snowy landscape“ е превърнат в карта на височините
// (glacier_height.js) + цвят и нормали (textures/terrain/glacier_*.webp).
// Теренът на играта взема височините оттук, а шейдърът на земята – цвета и релефа,
// така планината е част от земята: предметите, скалите и вълците стъпват точно по нея.
import { GLACIER_SIZE, GLACIER_DATA } from './glacier_height.js';
import { distToRiver } from '../shared/layout.js';

export const GLACIER = {
  x: 53.2, z: -14, // центърът на модела в света (м) – подбран така, че зона Mountain
                   // да е в закътана долина между два хребета (стени ~18 м на 15–30 м от нея)
  size: 120,       // ширина и дължина (м)
  height: 31.5,    // от най-ниската долина до върха (м)
  base: -11.76,    // така долината на зона Mountain е точно на нивото на земята (0 м)
  rot: 0,          // завъртане около вертикалата (радиани)
  edge: 0.15,      // плавен преход към останалия терен (част от ширината)
  river: [5, 16],  // до 5 м от реката – никаква планина, после плавно (реката не се затрупва)
};

const N = GLACIER_SIZE;
const H = (() => {
  const bin = atob(GLACIER_DATA), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Uint16Array(u8.buffer);
})();
const C = Math.cos(GLACIER.rot), S = Math.sin(GLACIER.rot);

// Връща { h: височина в метри, w: тежест 0..1 } за точка от света.
const out = { h: 0, w: 0 };
export function glacierAt(x, z) {
  const dx = x - GLACIER.x, dz = z - GLACIER.z;
  const u = (C * dx - S * dz) / GLACIER.size + 0.5, v = (S * dx + C * dz) / GLACIER.size + 0.5;
  const e = Math.min(u, 1 - u, v, 1 - v);
  if (e <= 0) { out.w = 0; out.h = 0; return out; }
  const t = Math.min(1, e / GLACIER.edge);
  const [r0, r1] = GLACIER.river, tr = Math.max(0, Math.min(1, (distToRiver(x, z) - r0) / (r1 - r0)));
  out.w = t * t * (3 - 2 * t) * tr * tr * (3 - 2 * tr);
  if (out.w <= 0) { out.h = 0; return out; }
  const fx = u * (N - 1), fz = v * (N - 1), x0 = Math.min(N - 2, Math.floor(fx)), z0 = Math.min(N - 2, Math.floor(fz)), ax = fx - x0, az = fz - z0;
  const i = z0 * N + x0;
  const h = (H[i] * (1 - ax) + H[i + 1] * ax) * (1 - az) + (H[i + N] * (1 - ax) + H[i + N + 1] * ax) * az;
  out.h = (h / 65535) * GLACIER.height + GLACIER.base;
  return out;
}
