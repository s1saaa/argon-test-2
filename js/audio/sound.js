// Звук, генериран в кода (Web Audio) – вятър, пращене на огън, сигнали, вой на вълк.
// По-късно може да се замени с истински записи (.mp3/.ogg).
export class Sound {
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = 0.7;
    this.master.connect(ctx.destination);

    // вятър: кафяв шум през нискочестотен филтър, бавно „диша“
    const wind = ctx.createBufferSource();
    wind.buffer = this._brown(4);
    wind.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const wg = ctx.createGain();
    wg.gain.value = 0.25;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.12;
    lfo.connect(lfoG).connect(wg.gain);
    wind.connect(lp).connect(wg).connect(this.master);
    wind.start();
    lfo.start();

    // огън
    const fire = ctx.createBufferSource();
    fire.buffer = this._crackle(3);
    fire.loop = true;
    this.fireGain = ctx.createGain();
    this.fireGain.gain.value = 0;
    fire.connect(this.fireGain).connect(this.master);
    fire.start();
  }

  _brown(sec) {
    const ctx = this.ctx, b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.5;
    }
    return b;
  }
  _crackle(sec) {
    const ctx = this.ctx, b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0, pop = 0;
    for (let i = 0; i < d.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      if (Math.random() < 0.0005) pop = 0.6 + Math.random() * 0.4;
      pop *= 0.985;
      d[i] = last * 1.2 + pop * (Math.random() * 2 - 1);
    }
    return b;
  }

  setFire(level) {
    if (!this.ctx) return;
    this.fireGain.gain.setTargetAtTime(level * 0.45, this.ctx.currentTime, 0.6);
  }

  tone(freq, dur = 0.6, type = 'sine', vol = 0.18) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  chime(freq = 660) { this.tone(freq, 0.7); this.tone(freq * 1.5, 0.9, 'sine', 0.08); }
  pickup() { this.tone(880, 0.25, 'triangle', 0.15); }
  bad() { this.tone(140, 0.5, 'sawtooth', 0.12); this.tone(110, 0.6, 'sawtooth', 0.1); }
  success() { [523, 659, 784].forEach((f, i) => setTimeout(() => this.tone(f, 1.2, 'sine', 0.12), i * 180)); }

  howl() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    const vib = ctx.createOscillator(), vg = ctx.createGain();
    o.type = 'sawtooth';
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    vib.frequency.value = 5;
    vg.gain.value = 7;
    vib.connect(vg).connect(o.frequency);
    o.frequency.setValueAtTime(280, t);
    o.frequency.linearRampToValueAtTime(520, t + 1.2);
    o.frequency.linearRampToValueAtTime(470, t + 2.6);
    o.frequency.linearRampToValueAtTime(300, t + 3.6);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.6);
    g.gain.linearRampToValueAtTime(0.07, t + 2.8);
    g.gain.linearRampToValueAtTime(0, t + 3.7);
    o.connect(lp).connect(g).connect(this.master);
    o.start(t);
    vib.start(t);
    o.stop(t + 3.8);
    vib.stop(t + 3.8);
  }
}
