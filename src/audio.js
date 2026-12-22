// The Korean build uses the built-in synthesizer and does not package audio outside the MIT grant.
import { createNoiseBuffer, createReverbIR, makeSoftClipCurve } from './audio/util.js';
import { SampleBank, prefetch } from './audio/samples.js';
import { clamp, clamp01, damp, lerp } from './math.js';
import { MAP, mapId } from './maps.js';
import { S as SET } from './settings.js';
import { G as GU } from './gfx.js';

const files = {};
const manifest = {}; let musicUrl = null;
// Where each track loops (seconds, a whole number of bars) and its volume trim. A track without an entry loops end to end.
const TRACKS = { sea: { loop: 50.909, gain: 0.85 }, frost: { loop: 45, gain: 1.5 }, ember: { loop: 48, gain: 0.9 } }, FADE = 0.9;
const LEVELS = { boom: 1, thunder: 0.8, crash: 0.9, hit: 0.85, horn: 0.45, land: 0.7, fuel: 0.45, scrap: 0.28, kick: 0.4, near: 0.4 };
for (const [p, u] of Object.entries(files)) { const n = p.slice(p.lastIndexOf('/') + 1).replace(/\.\w+$/, ''); if (n.startsWith('music')) { if (n === 'music-' + mapId || (n === 'music-ride' && !musicUrl)) musicUrl = u; } else manifest[n.replace(/^sfx-/, '')] = u; }

export class Audio2 {
  constructor() { this.ctx = null; this.muted = false; this.next = 0; this.step = 0; this.level = 0; for (const u of [...Object.values(manifest), musicUrl]) if (u) prefetch(u).catch(() => {}); }
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = (this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }));
    this.G2 = (v, to) => { const g = C.createGain(); g.gain.value = v; g.connect(to); return g; };
    const G = (v, to) => { const g = C.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const F = (type, f, q, to) => { const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; };
    // last stage: straight up to 0.7, then bends so stacked blasts never pass full scale
    const soft = C.createWaveShaper(), cv = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = (i / 2048 - 1) * 3, m = Math.abs(x); cv[i] = Math.sign(x) * (m < 0.7 ? m : 0.7 + 0.27 * Math.tanh((m - 0.7) / 0.27)); } soft.curve = cv; soft.connect(C.destination); this.end = soft;
    this.out = G(this.muted ? 0 : 0.85, G(1 / 3, soft));
    const lim = C.createDynamicsCompressor(); lim.threshold.value = -12; lim.ratio.value = 5; lim.attack.value = 0.004; lim.release.value = 0.18; lim.connect(this.out);
    this.mix = G(0.75, lim); this.world = G(1, this.mix); this.sfx = G(0.9, this.world); this.ui = G(0.8, this.mix); this.mus = G(0.5, this.mix);
    const rev = C.createConvolver(); rev.buffer = createReverbIR(C, 2.4, 2.6, 5); rev.connect(G(0.30, this.mix)); this.rev = G(1, rev);
    this.white = createNoiseBuffer(C, 3, false, 3); this.pink = createNoiseBuffer(C, 4, true, 9);
    const loop = (buf, to, rate = 1) => { const s = C.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(); return s; };
    const clip = (d) => { const w = C.createWaveShaper(); const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * d + 0.18) - Math.tanh(0.18); } w.curve = c; return w; };
    // V-twin: two cylinders firing 315°/405° apart, i.e. a half-order pulse on top of the firing tone
    const eng = (vol) => {
      const o = G(0, this.world), lp = F('lowpass', 900, 0.8, o), body = F('peaking', 140, 1.2, lp); body.gain.value = 7; const sh = clip(3.2); sh.connect(body); const am = G(0.6, sh);
      const a = C.createOscillator(), b = C.createOscillator(), h = C.createOscillator(), s = C.createOscillator(); a.type = 'sawtooth'; b.type = 'square'; h.type = 'sawtooth'; s.type = 'sine'; a.connect(G(0.55, am)); b.connect(G(0.28, am)); h.connect(G(0.22, am)); s.connect(G(0.6, am));
      const lfo = C.createOscillator(); lfo.type = 'triangle'; const lg = G(0.42); lfo.connect(lg); lg.connect(am.gain); const nz = G(0.10, am); loop(this.white, nz, 0.5); for (const x of [a, b, h, s, lfo]) x.start();
      return { set: (f, load, v, now) => { const t = 0.03; a.frequency.setTargetAtTime(f, now, t); b.frequency.setTargetAtTime(f * 0.5, now, t); h.frequency.setTargetAtTime(f * 1.503, now, t); s.frequency.setTargetAtTime(f * 0.5, now, t); lfo.frequency.setTargetAtTime(f * 0.5, now, t); lp.frequency.setTargetAtTime(350 + load * 2400 + f * 5, now, 0.05); nz.gain.setTargetAtTime(0.06 + 0.20 * load, now, 0.05); o.gain.setTargetAtTime(v * vol, now, 0.05); } };
    };
    this.eng = eng(0.30); this.foe = eng(0.26);
    const layer = (buf, type, f, q, rate) => { const g = G(0, this.world), b = F(type, f, q, g); loop(buf, b, rate); return { g: g.gain, f: b.frequency }; };
    this.wind = layer(this.pink, 'bandpass', 700, 0.5, 1); this.grit = layer(this.white, 'bandpass', 260, 0.8, 0.55); this.storm = layer(this.pink, 'lowpass', 240, 0.4, 0.45); this.howl = layer(this.pink, 'bandpass', 420, 6, 0.8); this.jet = layer(this.white, 'bandpass', 900, 0.7, 0.8); this.scr = layer(this.white, 'bandpass', 2600, 2.5, 1); this.rain = layer(this.white, 'highpass', 2400, 0.4, 0.9); this.patter = layer(this.pink, 'bandpass', 900, 0.5, 1.3); this.roar = layer(this.pink, 'bandpass', 170, 1.6, 0.6); this.hiss = layer(this.white, 'bandpass', 4200, 0.6, 0.7);
    this.vox = this.G2(1.05, lim); this.bank = new SampleBank(C, { sfx: this.sfx, ui: this.ui, voice: this.vox }, LEVELS); this.bank.load(manifest);
    if (musicUrl) prefetch(musicUrl).then((d) => C.decodeAudioData(d.slice(0))).then((b) => { this.track = this.seamless(b, musicUrl.includes('music-' + mapId) ? TRACKS[mapId] : null); }).catch((e) => { console.warn('[audio] music skipped:', e.message); musicUrl = null; });
    this.drv = clip(4.5); const ml = F('lowpass', 1500, 0.8, this.mus); this.drv.connect(ml); this.mlp = ml; this.G = G; this.F = F;
    C.resume(); this.volumes();
  }
  /** Apply the settings screen's sliders. */
  volumes() { if (!this.ctx) return; const t = this.ctx.currentTime, k = (v) => (v / 100) ** 1.5; this.out.gain.setTargetAtTime(this.muted ? 0 : 1.08 * k(SET.master), t, 0.03); this.vs = k(SET.sfx) * 1.17; this.vm = k(SET.music) * 1.7; this.vox.gain.setTargetAtTime(1.05 * k(SET.voice) * 1.17, t, 0.03); this.ui.gain.setTargetAtTime(0.8 * this.vs, t, 0.03); }
  /** Blend the opening bars into the audio after the loop point, so jumping back to FADE seconds is inaudible. */
  seamless(b, t) {
    const sr = b.sampleRate, n = Math.floor(FADE * sr), at = Math.floor((t ? t.loop : b.duration - FADE) * sr);
    for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < n && at + i < d.length; i++) { const k = (i / n) * Math.PI / 2; d[at + i] = d[at + i] * Math.cos(k) + d[i] * Math.sin(k); } }
    return { b, gain: t ? t.gain : 1, from: n / sr, to: (at + n) / sr };
  }
  playTrack(on) {
    if (on && !this.trackSrc && this.track) { const s = this.ctx.createBufferSource(), t = this.track; s.buffer = t.b; s.loop = true; s.loopStart = t.from; s.loopEnd = t.to; s.connect(this.G(t.gain, this.mus)); s.start(); this.trackSrc = s; }
    if (!on && this.trackSrc) { this.trackSrc.stop(this.ctx.currentTime + 1); this.trackSrc = null; }
  }
  setMuted(m) { this.muted = m; this.volumes(); }
  noise(t, dur, type, f0, f1, v, q = 0.8, rev = 0, buf = this.white) { const C = this.ctx, s = C.createBufferSource(); s.buffer = buf; s.loop = true; const g = this.G(0, this.sfx), b = this.F(type, f0, q, g); if (rev) g.connect(this.G(rev, this.rev)); s.connect(b); b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05); }
  tone(t, dur, type, f0, f1, v, to = this.sfx, rev = 0) { const o = this.ctx.createOscillator(); o.type = type; const g = this.G(0, to); if (rev) g.connect(this.G(rev, this.rev)); o.connect(g); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(15, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.start(t); o.stop(t + dur + 0.05); }
  /** Narrator line (vo-<name>.mp3). Music steps back while it speaks; silent if the file is missing. */
  say(name) {
    if (!this.ctx) return; const n = 'vo-' + name, go = () => { const b = this.bank.buffers.get(n); if (!b) return; this.voiceEnd = this.ctx.currentTime + b.duration + 0.3; this.bank.play(n, { bus: 'voice', gain: 1 }); };
    if (this.bank.buffers.get(n)) go(); else this.bank.pending.get(n)?.then(go);
  }
  play(name, k = 1) {
    if (!this.ctx || this.ctx.state !== 'running') return; const t = this.ctx.currentTime + 0.002; if (this.bank.play(name, { gain: clamp(k, 0.1, 1.4), cooldown: 0.05 })) return;
    const m = (f, v, d) => [1, 1.47, 2.09, 2.56, 3.91].forEach((r, i) => this.tone(t, d / (1 + i * 0.4), 'triangle', f * r, f * r * 0.98, v / (1 + i * 0.6), this.sfx, 0.3));
    switch (name) {
      case 'boom': this.noise(t, 1.9 * Math.sqrt(k), 'lowpass', 2600, 60, 1.1 * k, 0.5, 0.7); this.noise(t, 0.12, 'highpass', 900, 3000, 0.6 * k); this.tone(t, 0.9, 'sine', 105, 26, 1.1 * k); this.noise(t + 0.15, 2.6, 'lowpass', 420, 50, 0.5 * k, 0.6, 0.5, this.pink); break;
      case 'crash': this.noise(t, 0.5, 'bandpass', 2400, 300, 0.8 * k, 0.6, 0.4); m(190, 0.34 * k, 0.7); this.tone(t, 0.3, 'sine', 130, 40, 0.8 * k); break;
      case 'hit': m(310, 0.26, 0.4); this.tone(t, 0.18, 'sine', 170, 50, 0.9); this.noise(t, 0.10, 'bandpass', 1800, 700, 0.6); break;
      case 'kick': this.noise(t, 0.2, 'bandpass', 500, 1700, 0.26, 1.2); break;
      case 'land': this.tone(t, 0.26, 'sine', 95, 34, 0.9 * k); this.noise(t, 0.3, 'lowpass', 900, 120, 0.5 * k); break;
      case 'fuel': [0, 0.07, 0.15].forEach((d, i) => this.tone(t + d, 0.16, 'sine', 330 * 1.26 ** i, 370 * 1.26 ** i, 0.30, this.sfx, 0.4)); this.noise(t, 0.3, 'bandpass', 500, 1400, 0.13, 3); break;
      case 'scrap': this.tone(t, 0.2, 'triangle', 1320 + Math.random() * 90, 1300, 0.15, this.sfx, 0.35); this.tone(t + 0.03, 0.24, 'triangle', 1980, 1970, 0.09, this.sfx, 0.3); break;
      case 'horn': [196, 233, 294].forEach((f) => this.tone(t, 0.5, 'sawtooth', f, f * 0.97, 0.085, this.drv ? this.sfx : this.sfx, 0.4)); break;
      case 'thunder': this.noise(t, 3.4, 'lowpass', 520, 40, 0.75 * k, 0.6, 0.9, this.pink); this.noise(t + 0.25, 2.2, 'lowpass', 260, 40, 0.6 * k, 0.6, 0.6, this.pink); break;
      case 'zone': this.tone(t, 2.6, 'sine', 73, 36, 0.9, this.sfx, 0.7); this.noise(t, 1.6, 'lowpass', 700, 60, 0.4, 0.5, 0.8); m(98, 0.16, 2.2); break;
      case 'near': this.noise(t, 0.32, 'bandpass', 1900, 420, 0.34, 1.6); break;
      case 'ui': this.tone(t, 0.07, 'square', 180, 120, 0.13, this.ui); this.tone(t + 0.02, 0.12, 'triangle', 640, 610, 0.07, this.ui); break;
      case 'hover': this.tone(t, 0.035, 'triangle', 900, 760, 0.05, this.ui); break;
      case 'back': this.tone(t, 0.09, 'square', 150, 90, 0.12, this.ui); break;
      case 'buy': [0, 0.06, 0.13].forEach((d, i) => { this.tone(t + d, 0.22, 'triangle', [620, 930, 1240][i], [610, 920, 1230][i], 0.12, this.ui); }); this.tone(t, 0.14, 'sine', 160, 60, 0.4, this.ui); break;
      case 'deny': this.tone(t, 0.12, 'square', 110, 104, 0.12, this.ui); this.tone(t + 0.13, 0.16, 'square', 92, 88, 0.12, this.ui); break;
      case 'unlock': [196, 261.6, 329.6, 392].forEach((f, i) => { this.tone(t + i * 0.12, 1.2, 'sawtooth', f, f, 0.05, this.ui, 0.6); }); this.tone(t, 0.7, 'sine', 90, 34, 0.6, this.ui); break;
      case 'scatter': this.noise(t, 0.05, 'highpass', 1600, 5200, 0.7); this.noise(t, 0.42, 'lowpass', 3800, 160, 1.15, 0.5, 0.5); this.tone(t, 0.22, 'sine', 150, 38, 1.1); this.noise(t + 0.30, 0.05, 'bandpass', 2300, 1500, 0.20, 3); this.noise(t + 0.42, 0.06, 'bandpass', 1500, 2400, 0.22, 3); break;
      case 'nailer': { const d = 1 + (Math.random() - 0.5) * 0.12; this.noise(t, 0.055, 'bandpass', 2700 * d, 900, 0.42, 0.9, 0.08); this.tone(t, 0.06, 'square', 240 * d, 90, 0.16); this.tone(t, 0.05, 'triangle', 1900 * d, 1500, 0.07); break; }
      case 'mines': this.tone(t, 0.12, 'sine', 220, 70, 0.5); this.noise(t, 0.08, 'bandpass', 1500, 600, 0.3, 2); this.tone(t + 0.16, 0.05, 'square', 1500, 1500, 0.05); this.tone(t + 0.26, 0.05, 'square', 1900, 1900, 0.05); break;
      case 'rockets': this.noise(t, 0.12, 'lowpass', 1800, 300, 0.8); this.noise(t + 0.03, 1.0, 'bandpass', 700, 3200, 0.55, 0.7, 0.4); this.tone(t, 0.25, 'sawtooth', 130, 420, 0.13); break;
      case 'arc': for (let i = 0; i < 6; i++) { const q = t + i * 0.028 + Math.random() * 0.012; this.noise(q, 0.045, 'highpass', 2600 + Math.random() * 2600, 6000, 0.45, 0.7, 0.2); } this.tone(t, 0.26, 'sawtooth', 1300, 90, 0.16, this.sfx, 0.3); this.tone(t, 0.2, 'sine', 110, 40, 0.7); break;
      case 'dry': this.noise(t, 0.03, 'bandpass', 3100, 2400, 0.28, 4); this.tone(t, 0.03, 'square', 420, 300, 0.05); break;
      case 'swap': this.noise(t, 0.04, 'bandpass', 1700, 2600, 0.28, 3); this.noise(t + 0.08, 0.05, 'bandpass', 2600, 1300, 0.32, 3); this.tone(t + 0.08, 0.06, 'triangle', 360, 260, 0.12); break;
      case 'crate': this.noise(t, 0.16, 'bandpass', 900, 260, 0.5, 0.8); [0, 0.05, 0.1].forEach((d) => this.noise(t + 0.06 + d, 0.05, 'bandpass', 3200, 2300, 0.22, 4)); this.tone(t + 0.1, 0.3, 'triangle', 520, 780, 0.12, this.sfx, 0.3); break;
      case 'ping': this.tone(t, 0.09, 'triangle', 1500 + Math.random() * 1400, 900, 0.10 * k, this.sfx, 0.2); this.noise(t, 0.035, 'bandpass', 3600, 2400, 0.22 * k, 2); break;
      case 'whiz': this.noise(t, 0.16, 'bandpass', 5200, 1300, 0.30, 5); this.tone(t + 0.03, 0.22, 'sine', 2600, 1200, 0.05, this.sfx, 0.3); break;
      case 'foegun': this.noise(t, 0.26, 'lowpass', 2300, 140, 0.55 * k, 0.5, 0.5); this.tone(t, 0.14, 'sine', 130, 45, 0.5 * k); break;
      case 'aim': this.tone(t, 0.06, 'square', 1250, 1250, 0.05 * k); this.tone(t + 0.14, 0.06, 'square', 1250, 1250, 0.05 * k); break;
      case 'strike': this.noise(t, 0.18, 'highpass', 900, 5200, 0.8 * k, 0.6, 0.6); this.noise(t + 0.02, 1.6, 'lowpass', 1900, 60, 0.9 * k, 0.6, 0.8); break;
      case 'furyready': [0, 0.09, 0.18].forEach((d, i) => this.tone(t + d, 0.3, 'sawtooth', 220 * 1.335 ** i, 224 * 1.335 ** i, 0.07, this.sfx, 0.4)); break;
      case 'fury': this.tone(t, 1.5, 'sawtooth', 55, 110, 0.28, this.sfx, 0.5); this.noise(t, 1.1, 'bandpass', 240, 2600, 0.5, 0.8, 0.6); this.tone(t, 0.9, 'sine', 90, 30, 1.0); break;
      case 'furyend': this.noise(t, 0.7, 'bandpass', 2200, 200, 0.35, 0.8, 0.4); break;
      case 'slide': this.noise(t, 0.4, 'bandpass', 600, 2800, 0.34, 1); this.tone(t, 0.3, 'sawtooth', 90, 210, 0.10); break;
      case 'heart': this.tone(t, 0.13, 'sine', 62, 38, 0.9); this.tone(t + 0.17, 0.12, 'sine', 54, 34, 0.65); break;
      case 'creak': { const f = 90 + Math.random() * 140; for (let i = 0; i < 5; i++) this.tone(t + i * 0.13 + Math.random() * 0.05, 0.24, 'sawtooth', f * (1 + i * 0.05), f * (1.12 + i * 0.04), 0.028 * k, this.sfx, 0.9); break; }
      case 'caw': [0, 0.26, 0.5].forEach((d) => { this.tone(t + d, 0.17, 'sawtooth', 820, 560, 0.030 * k, this.sfx, 0.8); this.noise(t + d, 0.16, 'bandpass', 1500, 1100, 0.07 * k, 4, 0.7); }); break;
      case 'ice': this.tone(t, 0.7, 'sine', 1900, 190, 0.07 * k, this.sfx, 1); this.noise(t, 0.05, 'highpass', 2600, 4000, 0.20 * k, 1, 0.8); this.tone(t + 0.09, 0.9, 'sine', 1300, 120, 0.05 * k, this.sfx, 1); break;
      case 'rumble': this.noise(t, 2.8, 'lowpass', 130, 40, 0.6 * k, 0.8, 0.3, this.pink); break;
      case 'bell': [1, 2.01, 2.98, 4.2].forEach((r, i) => this.tone(t, 2.8 / (1 + i * 0.5), 'sine', 176 * r, 175 * r, 0.05 * k / (1 + i * 0.6), this.sfx, 1)); break;
      case 'harpoon': this.noise(t, 0.09, 'bandpass', 900, 3400, 0.7, 0.9, 0.2); this.tone(t, 0.12, 'sine', 240, 70, 0.7); for (let i = 0; i < 7; i++) this.noise(t + 0.05 + i * 0.028, 0.016, 'bandpass', 2900 - i * 160, 2200, 0.24, 5); break;
      case 'latch': m(420, 0.22, 0.35); this.noise(t, 0.05, 'highpass', 2200, 4200, 0.4); this.tone(t + 0.03, 0.4, 'triangle', 92, 128, 0.30, this.sfx, 0.3); break;
      case 'fling': this.noise(t, 0.42, 'bandpass', 380, 2600, 0.6, 1.3, 0.3); this.tone(t, 0.3, 'triangle', 210, 90, 0.25); break;
      case 'surge': [1, 2.01, 2.98, 4.2].forEach((r, i) => this.tone(t, 3.6 / (1 + i * 0.5), 'sine', 98 * r, 97 * r, 0.10 / (1 + i * 0.6), this.sfx, 1)); this.noise(t + 0.2, 4.2, 'lowpass', 90, 520, 0.7, 0.7, 0.6, this.pink); break;
      case 'win': [0, 0.18, 0.36, 0.72].forEach((d, i) => [146.8, 196, 220, 293.7].slice(0, i + 1).forEach((f) => this.tone(t + d, 2.2, 'sawtooth', f, f, 0.045, this.mus, 0.9))); break;
    }
  }
  update(dt, g, state) { // state: {paused, near, title, flash}
    const C = this.ctx; if (!C || C.state !== 'running') return; const now = C.currentTime, p = g.p, S = (a, v, k = 0.08) => a.setTargetAtTime(v, now, k), sp = clamp01(p.v / 60), run = state.paused ? 0 : 1;
    this.world.gain.setTargetAtTime(run ? (g.slow < 1 ? 0.8 : 1) * this.vs : 0, now, 0.05); this.ambient(dt, g, state, now); const sl = g.slow < 1 ? 0.72 : 1;
    this.eng.set((26 + 105 * p.rpm + (p.boost ? 14 : 0)) * g.bike.note * sl, clamp01(p.boost ? 1 : p.rpm * 0.55 + (p.acc > 1 ? 0.3 : 0)), g.state === 'idle' ? (state.title ? 0.35 : 0.6) : 0.95, now);
    let best = null, bd = 90; for (const f of g.foes) if (!f.dead) { const d = Math.hypot(f.s - p.s, f.lat - p.lat); if (d < bd) { bd = d; best = f; } } if (g.haul && !g.haul.dead && Math.abs(g.haul.s - p.s) < bd) { bd = Math.abs(g.haul.s - p.s); best = g.haul; }
    this.foe.set(best ? (best.isHaul ? 24 : best.kind === 'buggy' ? 48 : 70) + best.v * 0.8 + (best.v - p.v) * 0.4 : 40, 0.6, best ? clamp01(1 - bd / 90) ** 2 : 0, now);
    S(this.wind.g, sp * sp * 0.42 * (p.grounded ? 1 : 1.5)); S(this.wind.f, 420 + sp * 1500); S(this.grit.g, p.grounded && p.wipe <= 0 ? sp * 0.20 * (g.zone === 2 ? 0.6 : 1) : 0); S(this.jet.g, p.boost ? 0.30 : 0, 0.05); S(this.scr.g, p.drift ? 0.09 : p.wipe > 0 && p.v > 3 ? 0.22 : 0, 0.05);
    const w = state.wx || {}, tw = g.twisters.reduce((m, t) => (t.on ? Math.max(m, 1 - Math.hypot(t.s - p.s, t.lat - p.lat) / 170) : m), 0); S(this.rain.g, 0.16 * (w.rain || 0), 0.4); S(this.patter.g, 0.34 * (w.rain || 0), 0.4); S(this.roar.g, 1.5 * Math.max(0, tw) ** 2, 0.2); S(this.roar.f, 150 + 70 * Math.sin(now * 2.3), 0.1); S(this.hiss.g, 0.05 * (state.gust || 0) + 0.10 * GU.uWet.value * sp * (p.grounded ? 1 : 0), 0.2);
    S(this.storm.g, 0.10 + 1.1 * state.near ** 1.5 + (state.title ? 0.25 : 0), 0.3); S(this.howl.g, 0.05 + 0.22 * state.near, 0.4); S(this.howl.f, 380 + 160 * Math.sin(now * 0.7) + 90 * Math.sin(now * 1.9), 0.3);
    if (musicUrl) { this.playTrack(!state.title); S(this.mus.gain, state.paused ? 0.15 * this.vm : state.title ? 0 : (now < (this.voiceEnd || 0) ? 0.2 : 0.42) * this.vm, 0.2); } else this.music(now, g, state);
  }
  /** Sounds of the place itself, now and then; a heartbeat when badly hurt. */
  ambient(dt, g, st, now) {
    if (st.paused) return; if (g.state === 'ride' && g.p.hp < 30 && now > (this.beat || 0)) { this.beat = now + 0.55 + g.p.hp * 0.012; this.play('heart', 1); }
    if ((this.ambT = (this.ambT ?? 4) - dt) > 0) return; this.ambT = 4 + Math.random() * 9; const pick = (a) => a[(Math.random() * a.length) | 0], k = st.title ? 1.4 : 1;
    this.play(pick(MAP.ice ? ['ice', 'ice', 'creak'] : MAP.lava ? ['rumble', 'rumble', 'creak'] : MAP.city ? ['bell', 'creak', 'creak'] : ['creak', 'caw', 'caw']), k);
  }
  // ── war drums and a distorted bass, layered by how much trouble you are in ──
  music(now, g, st) {
    const bpm = 132, six = 60 / bpm / 4; if (this.next < now) this.next = now + 0.05; const trouble = g.state === 'ride' ? clamp01(0.35 + 0.15 * g.foes.length + st.near * 0.5 + (g.haul ? 0.35 : 0) + (g.p.boost ? 0.1 : 0)) : g.state === 'idle' ? 0.08 : 0.15; this.level = damp(this.level, trouble, 1.5, 0.016);
    this.mus.gain.setTargetAtTime((st.paused ? 0.12 : st.title ? 0.34 : 0.46) * this.vm, now, 0.2);
    while (this.next < now + 0.12) {
      const t = this.next, i = this.step % 16, bar = (this.step / 16) | 0, L = this.level, M = this.mus; this.step++; this.next += six; const root = [36.7, 36.7, 43.65, 38.9][bar % 4 === 3 ? 3 : (bar >> 1) % 3 === 2 ? 2 : 0];
      const drum = (f, v, d) => { this.tone(t, d, 'sine', f * 2.1, f, v, M, 0.25); this.noise2(t, 0.05, 1200, v * 0.35, M); };
      if (L < 0.2) { if (i === 0 && bar % 2 === 0) { drum(52, 0.9, 0.8); this.pad(t, root * 2, six * 32, 0.05); } continue; }
      if (i % 4 === 0) drum(50, 1.0, 0.34); if ([3, 6, 11, 14].includes(i) && L > 0.3) drum(78, 0.5, 0.22); if (bar % 2 && [10, 12, 13, 15].includes(i)) drum(108 - (i - 10) * 6, 0.55, 0.2);
      if (i % 8 === 4) { this.noise2(t, 0.16, 1900, 0.42, M); this.tone(t, 0.1, 'triangle', 220, 120, 0.4, M, 0.4); } if (L > 0.45 && i % 2 === 0) this.noise2(t, i % 4 === 2 ? 0.07 : 0.03, 7800, 0.12 * L, M);
      const riff = [1, 0, 1, 1, 0, 1, 0, 1.0595, 1, 0, 1, 1, 0, 1.189, 0, 1.0595][i]; if (riff) this.bass(t, root * 2 * riff, six * 0.9, 0.25 + 0.25 * L); if (i === 0) this.pad(t, root * 4 * (bar % 4 === 2 ? 1.189 : 1), six * 16, 0.035 + 0.05 * L); if (L > 0.72 && i % 2 === 0) this.tone(t, 0.14, 'sawtooth', root * 8 * [1, 1.189, 1.498, 1.0595, 1, 1.782, 1.498, 1.189][i / 2], root * 8, 0.05, this.drv, 0.3);
    }
    this.mlp.frequency.setTargetAtTime(500 + 2600 * this.level, now, 0.3);
  }
  noise2(t, d, f, v, to) { const s = this.ctx.createBufferSource(); s.buffer = this.white; const g = this.G(0, to), b = this.F('bandpass', f, 0.9, g); s.connect(b); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.start(t, Math.random() * 2, d + 0.05); }
  bass(t, f, d, v) { const o = this.ctx.createOscillator(), o2 = this.ctx.createOscillator(); o.type = 'sawtooth'; o2.type = 'square'; const g = this.G(0, this.drv); o.connect(g); o2.connect(g); o.frequency.value = f; o2.frequency.value = f * 1.006; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.start(t); o2.start(t); o.stop(t + d + 0.02); o2.stop(t + d + 0.02); }
  pad(t, f, d, v) { for (const r of [1, 1.5, 2.003, 2.378]) { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * r * (1 + (Math.random() - 0.5) * 0.006); const g = this.G(0), b = this.F('lowpass', 700, 0.5, g); g.connect(this.mus); g.connect(this.G(0.5, this.rev)); o.connect(b); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + d * 0.35); g.gain.linearRampToValueAtTime(0.0001, t + d); o.start(t); o.stop(t + d + 0.02); } }
}
