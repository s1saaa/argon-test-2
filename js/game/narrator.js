// РАЗКАЗВАЧЪТ: гласът на стария клан в главата на Аргон.
// Сега се показва като субтитри. По-късно запиши всяка реплика като
// audio/narrator/<id>.mp3 и тя ще се пуска автоматично (липсващ файл = само текст).

export const SCRIPT = {
  intro1: 'Argon... wake. You live, though you do not remember how.',
  intro2: 'Your village is ash. But your clan has not left you. We see you through the runes.',
  intro3: 'Before the sun sets you need fire, food and weapons. Listen to our voices.',
  flint: 'Flint, born in the chalk. Now you can wake the fire.',
  fire: 'The fire lives. Warmth returns to your bones.',
  food: 'Enough food to see the dawn.',
  axe: 'A good axe. Your father would be proud.',
  sword: 'A sword of ash wood. It will not break.',
  sunset: 'The sun is sinking, Argon. The cold is growing teeth.',
  night: 'Night has fallen. Stay close to the fire, or freeze.',
  cold: 'You are freezing! Find warmth!',
  revive: 'Not yet, Argon. We pull you back from the cold.',
  end: 'You have survived the first day. But steel is waiting for you...',
};

export class Narrator {
  constructor(hud) {
    this.hud = hud;
    this.audio = null;
  }
  say(id, seconds = 7) {
    const text = SCRIPT[id];
    if (!text) return;
    this.hud.showSubtitle(text, seconds);
    try {
      this.audio?.pause();
      this.audio = new Audio(`audio/narrator/${id}.mp3`);
      this.audio.play().catch(() => {}); // няма файл още – нищо страшно
    } catch { /* без звук */ }
  }
}
