// The road: a 7 km centreline, the terrain profile around it, zones and ramps.
// Everything that moves lives in road space (s along the road, lat to the right), so there is no
// collision mesh: `height(s, lat)` is the single source of truth for the ground, visuals included.
import * as THREE from 'three';
import { MAP } from './maps.js';
import { clamp, clamp01, lerp, smoothstep, valueNoise2D as vn, fbm2D } from './math.js';

export const LENGTH = 7000;
export const HALF = 8; // road half width, m
export const FINISH = 6660;

const LIMIT = [46, 17, 10.4, 34]; // how far off the centreline you can get, by terrain type
export const ZONES = [0, 1700, 3350, 4750].map((s, i) => ({ s, type: MAP.types[i], limit: LIMIT[MAP.types[i]] }));
export const END = 6480; // the last zone hands over to open ground before the gate
export const zoneAt = (s) => { let i = 0; while (i < 3 && s >= ZONES[i + 1].s) i++; return i; };
export const typeAt = (s) => (s > END ? 3 : ZONES[zoneAt(s)].type);

/** Blend weight of each terrain type at s. */
export function zoneWeights(s, out = [0, 0, 0, 0]) {
  const a = smoothstep(1580, 1800, s), b = smoothstep(3230, 3380, s), c = smoothstep(4640, 4840, s), d = smoothstep(6400, 6560, s), T = MAP.types;
  out[0] = out[1] = out[2] = out[3] = 0;
  out[T[0]] += 1 - a; out[T[1]] += a * (1 - b); out[T[2]] += b * (1 - c); out[T[3]] += c * (1 - d); out[3] += d;
  return out;
}
const W = [0, 0, 0, 0];

const N = LENGTH + 401; // samples every metre, with run-off before 0 and after the end
const OFF = 200;
const PX = new Float64Array(N), PY = new Float64Array(N), PZ = new Float64Array(N), TH = new Float64Array(N), KA = new Float64Array(N);
{
  const heading = (s) => {
    const calm = smoothstep(0, 260, s) * (1 - smoothstep(6250, 6560, s));
    const town = 1 - 0.55 * zoneWeights(s, W)[2];
    return calm * town * (0.36 * Math.sin(s / 143 + MAP.phase[0]) + 0.30 * Math.sin(s / 231 + MAP.phase[1]) + 0.17 * Math.sin(s / 87 + MAP.phase[2]));
  };
  const elev = (s) => {
    const calm = smoothstep(40, 300, s) * (1 - smoothstep(6300, 6600, s));
    const town = 1 - 0.7 * zoneWeights(s, W)[2];
    return calm * town * (3.4 * Math.sin(s / 92) + 3.0 * Math.sin(s / 57 + 1) + 4.2 * Math.sin(s / 171 + 2));
  };
  let x = 0, z = -OFF;
  for (let i = 0; i < N; i++) {
    const s = i - OFF, h = heading(s);
    TH[i] = h; PX[i] = x; PZ[i] = z; PY[i] = elev(s);
    x += Math.sin(h); z += Math.cos(h);
  }
  for (let i = 1; i < N - 1; i++) KA[i] = (TH[i + 1] - TH[i - 1]) / 2;
}
const at = (A, s) => { const f = clamp(s + OFF, 0, N - 1.001), i = f | 0; return A[i] + (A[i + 1] - A[i]) * (f - i); };
export const theta = (s) => at(TH, s);
export const curv = (s) => at(KA, s); // + = turning left
export const roadY = (s) => at(PY, s);

/** Ramps: [s of the foot, lateral centre]. 11 m run, 2.3 m lip, 7 m wide (blender/props.py `ramp`). */
export const RAMPS = [[520, 0], [985, -4], [1430, 5], [2060, 0], [2510, 3], [3010, -3], [3720, 2.6], [4330, -2.6], [4980, 0], [5420, 5], [5900, -5], [6210, 0]]
  .map(([s, l]) => [s, clamp(l, -[9, 4, 2.6, 9][typeAt(s)], [9, 4, 2.6, 9][typeAt(s)])]);

/** Terrain without ramps. */
export function terrain(s, lat) {
  const al = Math.abs(lat), side = lat < 0 ? 0 : 100;
  const w = zoneWeights(s, W);
  const y0 = roadY(s);
  // the road itself: worn wheel tracks, slight crown
  let y = y0 - 0.0016 * Math.min(al, 14) ** 2 + (vn(s * 0.11, lat * 0.35, 5) - 0.5) * 0.10;
  if (al < 6) return y;
  const off = smoothstep(HALF - 1.5, HALF + 10, al);
  y += off * ((vn(s * 0.09, lat * 0.09, 9) - 0.5) * 0.9 + (vn(s * 0.31, lat * 0.31, 3) - 0.5) * 0.22);
  if (al < 11) return y;
  // open seabed: dunes with sharp crests
  const open = w[0] + w[3];
  if (open > 0.001) {
    const r = 1 - Math.abs(fbm2D(s * 0.0085 + side, lat * 0.0125, 3, 21) * 2 - 1);
    const d = smoothstep(26, 100, al) * (3 + 15 * r * r) + smoothstep(12, 40, al) * 1.6 * vn(s * 0.03, lat * 0.03 + side, 2);
    y += open * d * (0.75 + 0.5 * vn(s * 0.004, side, 8));
  }
  // canyon: two steep terraces, plateau above
  if (w[1] > 0.001) {
    const foot = 19 + 8 * vn(s * 0.018, side, 4) + 5 * vn(s * 0.06, side, 6);
    const H = 34 + 20 * vn(s * 0.011, side, 12);
    const t = clamp01((al - foot) / 17);
    const a = smoothstep(0, 0.42, t), b = smoothstep(0.58, 1, t);
    let h = H * (a * 0.52 + b * 0.48);
    h += t * (1 - t) * 9 * (vn(s * 0.09, y * 0 + al * 0.09, 14) - 0.5) + smoothstep(foot - 7, foot + 2, al) * 1.4;
    h += smoothstep(foot + 20, foot + 90, al) * 14 * vn(s * 0.01, al * 0.012 + side, 15);
    y += w[1] * h;
  }
  if (w[2] > 0.001) y += w[2] * (smoothstep(10.2, 12.5, al) * 0.25 + smoothstep(48, 130, al) * (8 + 15 * vn(s * 0.012, al * 0.012 + side, 17)));
  // outer edge sinks below the far plain
  y = lerp(y, -26, smoothstep(175, 235, al));
  return y;
}

/** Ground height incl. ramps. `over` returns through ramp.on when the point is on a ramp. */
export function height(s, lat) {
  let y = terrain(s, lat);
  for (const r of RAMPS) {
    const d = s - r[0];
    if (d > 0 && d < 11 && Math.abs(lat - r[1]) < 3.6) y = Math.max(y, terrain(r[0], r[1]) + 2.3 * (d / 11) ** 1.7 + 0.08);
  }
  return y;
}

/** World position of a road-space point. */
export function toWorld(s, lat, y, out = new THREE.Vector3()) {
  const h = theta(s);
  return out.set(at(PX, s) - Math.cos(h) * lat, y, at(PZ, s) + Math.sin(h) * lat);
}
export const ground = (s, lat, out) => toWorld(s, lat, height(s, lat), out);
export const limitAt = (s) => {
  const w = zoneWeights(s, W);
  return w[0] * LIMIT[0] + w[1] * LIMIT[1] + w[2] * LIMIT[2] + w[3] * LIMIT[3];
};
