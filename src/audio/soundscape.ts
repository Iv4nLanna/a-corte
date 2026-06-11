/**
 * Procedural medieval-ish soundscape — no audio assets.
 * Layers: low drone (always), dissonant strings (scales with court unrest),
 * war pulse (when betrayal is imminent). One-shot SFX per game event.
 */
export class Soundscape {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private tensionGain!: GainNode;
  private pulseGain!: GainNode;
  private pulseTimer: number | null = null;
  muted = false;

  /** Must be called from a user gesture. Safe to call repeatedly. */
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(ctx.destination);

    // Drone: two detuned triangles through a lowpass — a cold stone hall
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.035;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    for (const freq of [65.4, 65.9, 98.0]) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = freq;
      o.connect(lp);
      o.start();
    }
    lp.connect(droneGain);
    droneGain.connect(this.master);

    // Slow breathing on the drone
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const lfoAmp = ctx.createGain();
    lfoAmp.gain.value = 0.012;
    lfo.connect(lfoAmp);
    lfoAmp.connect(droneGain.gain);
    lfo.start();

    // Tension: minor-second pair, silent until unrest grows
    this.tensionGain = ctx.createGain();
    this.tensionGain.gain.value = 0;
    for (const freq of [220, 233.1]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      o.connect(this.tensionGain);
      o.start();
    }
    this.tensionGain.connect(this.master);

    // War pulse container (thuds scheduled when doom is near)
    this.pulseGain = ctx.createGain();
    this.pulseGain.gain.value = 0;
    this.pulseGain.connect(this.master);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.value = m ? 0 : 1;
  }

  /** unrest: number of inquieta pieces; doom: any piece about to betray */
  setMood(unrest: number, doom: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tensionGain.gain.linearRampToValueAtTime(Math.min(0.022, unrest * 0.004), t + 1.2);
    if (doom && this.pulseTimer === null) {
      this.pulseTimer = window.setInterval(() => this.thud(42, 0.05), 1600);
    } else if (!doom && this.pulseTimer !== null) {
      clearInterval(this.pulseTimer);
      this.pulseTimer = null;
    }
  }

  private env(gainValue: number, attack: number, decay: number): GainNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gainValue, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(this.master);
    return g;
  }

  private tone(freq: number, type: OscillatorType, gain: number, attack: number, decay: number, slideTo?: number) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + attack + decay);
    const g = this.env(gain, attack, decay);
    o.connect(g);
    o.start();
    o.stop(ctx.currentTime + attack + decay + 0.1);
  }

  private noise(gain: number, decay: number, filterFreq: number) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const len = ctx.sampleRate * decay;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = filterFreq;
    const g = this.env(gain, 0.005, decay);
    src.connect(f);
    f.connect(g);
    src.start();
  }

  private thud(freq: number, gain: number) {
    this.tone(freq * 2, 'sine', gain, 0.005, 0.35, freq);
    this.noise(gain * 0.5, 0.12, 120);
  }

  move() {
    this.tone(320, 'triangle', 0.05, 0.005, 0.18, 240);
  }

  capture() {
    this.thud(55, 0.12);
    this.noise(0.08, 0.25, 400);
  }

  court() {
    // warm little arpeggio
    this.tone(392, 'sine', 0.05, 0.01, 0.4);
    setTimeout(() => this.tone(494, 'sine', 0.05, 0.01, 0.4), 90);
    setTimeout(() => this.tone(587, 'sine', 0.05, 0.01, 0.5), 180);
  }

  bribe() {
    // coin clinks
    this.tone(2200, 'square', 0.018, 0.002, 0.07);
    setTimeout(() => this.tone(2700, 'square', 0.015, 0.002, 0.09), 70);
  }

  warning() {
    this.tone(155.6, 'sine', 0.06, 0.02, 1.2);
    this.tone(164.8, 'sine', 0.05, 0.02, 1.2);
  }

  betrayal() {
    // grave bell with dissonant overtone
    this.tone(110, 'sine', 0.16, 0.01, 2.4);
    this.tone(233, 'sine', 0.08, 0.01, 2.0);
    this.tone(311, 'triangle', 0.04, 0.01, 1.4);
    this.noise(0.05, 0.4, 200);
  }

  gameOver() {
    this.tone(98, 'sine', 0.14, 0.02, 3.0);
    setTimeout(() => this.tone(147, 'sine', 0.1, 0.02, 2.6), 400);
    setTimeout(() => this.tone(196, 'sine', 0.1, 0.02, 2.4), 800);
  }
}
