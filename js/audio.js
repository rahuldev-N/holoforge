// HoloForge — tiny synthesized UI sound set (no audio files)
export class Sfx {
  constructor() { this.on = false; this.ctx = null; }
  enable(v) { this.on = v; if (v && !this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { this.on = false; } } this.ctx?.resume?.(); }
  tone(f0, f1, dur, type = 'sine', vol = 0.08) {
    if (!this.on || !this.ctx) return; const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  noise(dur, freq, vol = 0.05) {
    if (!this.on || !this.ctx) return; const c = this.ctx, t = c.currentTime, n = c.sampleRate * dur | 0;
    const b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8; g.gain.value = vol;
    s.connect(f).connect(g).connect(c.destination); s.start(t);
  }
  tick() { this.tone(1400, 1800, 0.05, 'triangle', 0.05); }
  grab() { this.tone(420, 900, 0.12, 'sine', 0.07); }
  release() { this.tone(900, 380, 0.14, 'sine', 0.05); }
  snap() { this.tone(240, 120, 0.12, 'square', 0.04); this.tone(1200, 1600, 0.06, 'triangle', 0.04); }
  inspect() { this.tone(300, 1500, 0.3, 'sine', 0.05); }
  whoosh() { this.noise(0.45, 900, 0.06); }
  key(kind = 0) { if (kind === 2) { this.noise(0.03, 4200, 0.08); } this.noise(0.04, kind === 0 ? 900 : 1500, 0.06); }
}
