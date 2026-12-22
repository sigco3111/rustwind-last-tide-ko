// Small shared math helpers. No three.js dependency except for the vector-returning helpers,
// which accept any object with x/y/z fields.

export const TAU = Math.PI * 2;

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (v - a) / (b - a);
export const remap = (v, a, b, c, d) => c + ((v - a) / (b - a)) * (d - c);
export const remapClamped = (v, a, b, c, d) => c + clamp01((v - a) / (b - a)) * (d - c);
export const smoothstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Frame-rate independent exponential approach of `a` towards `b`. Higher lambda = faster. */
export const damp = (a, b, lambda, dt) => b + (a - b) * Math.exp(-lambda * dt);

/** Wrap v into [0, len). */
export const wrap = (v, len) => ((v % len) + len) % len;

/** Wrap an angle into (-PI, PI]. */
export const wrapAngle = (a) => {
  a = (a + Math.PI) % TAU;
  if (a <= 0) a += TAU;
  return a - Math.PI;
};

/** Shortest signed difference b - a on a loop of length `len`, in (-len/2, len/2]. */
export const loopDelta = (a, b, len) => {
  let d = (b - a) % len;
  if (d > len / 2) d -= len;
  else if (d <= -len / 2) d += len;
  return d;
};

// --- Heading convention (see src/types.d.ts): forward = (sin yaw, 0, cos yaw); increasing yaw turns LEFT.
export const forwardFromYaw = (yaw, out) => {
  out.x = Math.sin(yaw);
  out.y = 0;
  out.z = Math.cos(yaw);
  return out;
};
export const rightFromYaw = (yaw, out) => {
  out.x = -Math.cos(yaw);
  out.y = 0;
  out.z = Math.sin(yaw);
  return out;
};
/** Yaw of a (not necessarily unit) horizontal direction. */
export const yawFromDir = (x, z) => Math.atan2(x, z);

// --- Deterministic randomness and noise
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iz, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in [0, 1]. */
export function valueNoise2D(x, z, seed = 0) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Fractal value noise in roughly [0, 1]. */
export function fbm2D(x, z, octaves = 4, seed = 0, lacunarity = 2, gain = 0.5) {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, z * freq, seed + i * 101);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm;
}
