// Shared Web Audio helpers for src/audio.js. Every builder takes any BaseAudioContext so the same
// graphs run on an OfflineAudioContext (dev/audio.html renders and measures them).
import { mulberry32 } from '../math.js';

export const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * Per-frame parameter driver. Glides an AudioParam towards a target with setTargetAtTime (no zipper
 * noise) and skips the call entirely when the target has not really moved.
 */
export class Smooth {
  constructor(param, value, tau = 0.03) {
    this.p = param;
    this.v = value;
    this.tau = tau;
    param.value = value;
  }
  set(value, now, tau) {
    if (value !== value) return; // NaN guard
    const d = value - this.v;
    const a = this.v < 0 ? -this.v : this.v;
    if ((d < 0 ? -d : d) <= 1e-4 * (1 + a)) return;
    this.v = value;
    this.p.setTargetAtTime(value, now, tau === undefined ? this.tau : tau);
  }
}

export function gainNode(ctx, value = 1) {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

export function biquad(ctx, type, freq, q = 0.707, gainDb = 0) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  f.gain.value = gainDb;
  return f;
}

/** Stereo panner, or a pass-through gain where StereoPannerNode is missing. `.pan` may be undefined. */
export function panner(ctx, pan = 0) {
  if (typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    return p;
  }
  return ctx.createGain();
}

/** White or pink noise, mono, loopable without a click. */
export function createNoiseBuffer(ctx, seconds, pink = false, seed = 1) {
  const sr = ctx.sampleRate;
  const n = Math.floor(seconds * sr);
  const fade = pink ? Math.floor(0.05 * sr) : 0;
  const tmp = new Float32Array(n + fade);
  const rnd = mulberry32(seed);
  if (!pink) {
    for (let i = 0; i < n; i++) tmp[i] = rnd() * 2 - 1;
  } else {
    // Paul Kellet's pink filter
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    let peak = 1e-6;
    for (let i = 0; i < n + fade; i++) {
      const w = rnd() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      const v = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
      tmp[i] = v;
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
    }
    const k = 0.95 / peak;
    for (let i = 0; i < n + fade; i++) tmp[i] *= k;
    // cross-fade the tail into the head so the loop point is seamless
    for (let i = 0; i < fade; i++) {
      const w = i / fade;
      tmp[i] = tmp[i] * Math.sqrt(w) + tmp[n + i] * Math.sqrt(1 - w);
    }
  }
  const buf = ctx.createBuffer(1, n, sr);
  buf.getChannelData(0).set(tmp.subarray(0, n));
  return buf;
}

/** Slow smooth random curve in [-1, 1], periodic. Used as an organic LFO (idle lope, squeal waver). */
export function createWobbleBuffer(ctx, seconds = 5, rate = 12, seed = 7) {
  const sr = ctx.sampleRate;
  const n = Math.floor(seconds * sr);
  const points = Math.max(4, Math.floor(seconds * rate));
  const rnd = mulberry32(seed);
  const pts = new Float32Array(points);
  for (let i = 0; i < points; i++) pts[i] = rnd() * 2 - 1;
  const buf = ctx.createBuffer(1, n, sr);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const x = (i / n) * points;
    const i0 = Math.floor(x);
    const f = x - i0;
    const u = f * f * (3 - 2 * f);
    const a = pts[i0 % points];
    const b = pts[(i0 + 1) % points];
    d[i] = a + (b - a) * u;
  }
  return buf;
}

/** Looping buffer source, already started at a fractional offset (decorrelates shared buffers). */
export function loopSource(ctx, buffer, offsetFrac = 0, rate = 1) {
  const s = ctx.createBufferSource();
  s.buffer = buffer;
  s.loop = true;
  s.playbackRate.value = rate;
  s.start(0, buffer.duration * (offsetFrac % 1));
  return s;
}

/** Asymmetric soft saturation for the engine: even + odd harmonics, output within [-1, 1]. */
export function makeEngineCurve(n = 2048, drive = 2.4, bias = 0.22) {
  const c = new Float32Array(n);
  const off = Math.tanh(drive * bias);
  const norm = 1 / Math.max(Math.tanh(drive * (1 + bias)) - off, off - Math.tanh(drive * (bias - 1)));
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = (Math.tanh(drive * (x + bias)) - off) * norm;
  }
  return c;
}

/**
 * Master safety clipper. The curve spans true input x in [-range, range] (feed it through a 1/range
 * gain): exactly linear below `knee`, then an exponential shoulder that can never exceed `ceil`.
 */
export function makeSoftClipCurve(n = 4097, range = 2, knee = 0.6, ceil = 0.95) {
  const c = new Float32Array(n);
  const span = ceil - knee;
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * range;
    const a = x < 0 ? -x : x;
    const y = a <= knee ? a : knee + span * (1 - Math.exp(-(a - knee) / span));
    c[i] = x < 0 ? -y : y;
  }
  return c;
}

/**
 * One engine cycle (two crank revolutions) as a PeriodicWave. Partial k sits at k × (rpm / 120) Hz:
 * multiples of `cylinders` are the firing harmonics, the "half" orders in between and the remaining
 * partials model cylinder-to-cylinder imbalance — that is what makes it growl rather than whistle.
 */
export function makeEngineWave(ctx, opts = {}) {
  const {
    cylinders = 6, partials = 128, rolloff = 1, firing = 1, half = 0.5, misc = 0.15,
    phaseJitter = 1.2, seed = 1,
  } = opts;
  const real = new Float32Array(partials + 1);
  const imag = new Float32Array(partials + 1);
  const rnd = mulberry32(seed);
  for (let k = 1; k <= partials; k++) {
    const order = k / cylinders; // 1 = firing fundamental
    const isFiring = k % cylinders === 0;
    const isHalf = !isFiring && (2 * k) % cylinders === 0;
    const w = isFiring ? firing : isHalf ? half : misc * (0.4 + 1.2 * rnd());
    let a = w / Math.pow(Math.max(order, 0.5), rolloff);
    if (order < 1) a *= 0.55;
    a /= 1 + Math.pow(k / (partials * 0.85), 8); // soft top end
    // firing harmonics stay nearly phase-coherent (audible pulses at idle); the rest is scattered
    const ph = isFiring ? (rnd() - 0.5) * phaseJitter : rnd() * Math.PI * 2;
    real[k] = a * Math.cos(ph);
    imag[k] = a * Math.sin(ph);
  }
  return ctx.createPeriodicWave(real, imag);
}

/** Stereo impulse response for a small synthetic reverb: decaying noise with a darker tail. */
export function createReverbIR(ctx, seconds = 1.6, decay = 3.2, seed = 99) {
  const sr = ctx.sampleRate;
  const n = Math.floor(seconds * sr);
  const buf = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    const rnd = mulberry32(seed + ch * 17);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const w = rnd() * 2 - 1;
      const k = 0.25 + 0.6 * t; // low-pass more as the tail decays
      lp += (w - lp) * (1 - k);
      const pre = Math.min(1, i / (0.004 * sr)); // tiny fade-in avoids a click
      d[i] = lp * Math.pow(1 - t, decay) * pre;
    }
  }
  return buf;
}
