// Генератор на случайни числа с „семе“ – селото изглежда еднакво при всяко пускане.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(arr, r = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Плавен „шум“ от -1 до 1 – за неравен терен и разпределение на пепелта.
export function noise2(x, z) {
  return (
    Math.sin(x * 0.31 + Math.sin(z * 0.17) * 2.0) * 0.5 +
    Math.sin(z * 0.27 + Math.cos(x * 0.13) * 1.7) * 0.5
  );
}
