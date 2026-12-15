// КАРТА НА НИВО 1 – общи данни за VR играта и за координаторите.
// Всички координати са в метри. Всяка зона е „площадка“, към която Аргон се телепортира.

export const ZONES = [
  { id: 'village', name: 'Ruined Village', x: 0, z: 0 },
  { id: 'camp', name: 'Camp', x: -30, z: -24 },
  { id: 'ruins', name: 'Mystic Ruins', x: 30, z: -26 },
  { id: 'mountain', name: 'Mountain', x: 40, z: 16 },
  { id: 'forest', name: 'Forest', x: -40, z: 14 },
  { id: 'river', name: 'River', x: 4, z: 40 },
];
export const zoneById = Object.fromEntries(ZONES.map((z) => [z.id, z]));
export const START_ZONE = 'village';

// Реката е права отсечка от A до B
export const RIVER = { ax: -75, az: 54, bx: 85, bz: 39, width: 7 };
export function distToRiver(x, z) {
  const { ax, az, bx, bz } = RIVER;
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

// Станциите в лагера
export const CAMP = {
  fire: { x: -30, z: -28.2 },
  bench: { x: -25.8, z: -25.8 },
  tent: { x: -34.6, z: -27.2 },
  leanto: { x: -33.8, z: -19.6 },
};

// Къде се появяват предметите (dx/dz спрямо центъра на зоната)
export const SPAWNS = {
  wood: [
    { zone: 'village', dx: 4.2, dz: -3.0 }, { zone: 'village', dx: -5.0, dz: 2.2 }, { zone: 'village', dx: 2.0, dz: 6.0 },
    { zone: 'forest', dx: 5, dz: 3 }, { zone: 'forest', dx: -4, dz: 5 }, { zone: 'forest', dx: 3, dz: -6 }, { zone: 'forest', dx: -6, dz: -3 },
    { zone: 'river', dx: -5, dz: 2.5 }, { zone: 'river', dx: 6, dz: 1.5 },
  ],
  food: [
    { zone: 'forest', dx: 6.5, dz: -1, group: 'berries' }, { zone: 'forest', dx: -2, dz: 7, group: 'berries' },
    { zone: 'forest', dx: -7, dz: 1.5, group: 'berries' }, { zone: 'forest', dx: 1, dz: -7.5, group: 'berries' },
    { zone: 'river', dx: 4.5, dz: -3, group: 'deer' }, { zone: 'river', dx: -4, dz: -4, group: 'deer' },
    { zone: 'mountain', dx: 2, dz: 6.5, group: 'goat' }, { zone: 'mountain', dx: -6, dz: 2, group: 'goat' },
    { zone: 'ruins', dx: 5.5, dz: 1, group: 'safe_berry' },
  ],
  stone: [
    { zone: 'mountain', dx: 4, dz: 2 }, { zone: 'mountain', dx: -3, dz: 5 }, { zone: 'mountain', dx: 5, dz: -4 }, { zone: 'mountain', dx: -5, dz: -3 },
    { zone: 'ruins', dx: 3, dz: 4 }, { zone: 'ruins', dx: -4, dz: 3 }, { zone: 'ruins', dx: 4, dz: -3 }, { zone: 'ruins', dx: -2, dz: -4.5 },
  ],
};
