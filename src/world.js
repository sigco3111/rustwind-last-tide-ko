// Builds the whole ride: terrain, landmarks, town, rigs, cloth, cables, lamps, sky and the storm.
import * as THREE from 'three';
import { G, FOG_FN, TRI, models, patch, propMaterial } from './gfx.js';
import { END, FINISH, HALF, LENGTH, RAMPS, ZONES, curv, height, roadY, terrain, theta, toWorld, typeAt, zoneWeights } from './route.js';
import { MAP, mapId } from './maps.js';
import { clamp, lerp, mulberry32, smoothstep } from './math.js';
import { Lod, shallow, simplify } from './lod.js';
import { RANGE, buildLife, castsShadow, optsOf, populate } from './seabed.js';

const rnd = mulberry32(MAP.seed);
const R = (a, b) => a + (b - a) * rnd();
const pick = (a) => a[(rnd() * a.length) | 0];
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _e = new THREE.Euler();

// ───────────────────────── terrain ─────────────────────────
const LATS = [0, 1, 2, 3.2, 4.5, 6, 7.5, 9, 11, 13, 15.5, 18, 20.5, 23, 25.5, 28, 30.5, 33, 36, 39, 42, 46, 51, 57, 64, 72, 82, 94, 108, 124, 142, 162, 185, 210, 238];
const ALL_LATS = [...LATS.slice(1).reverse().map((v) => -v), ...LATS];

function terrainMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  return patch(m, 'terrain', (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aRoad; attribute vec2 aZone; varying vec4 vRoad; varying vec2 vZone; varying vec3 vTN; varying vec3 vTP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = aRoad; vZone = aZone; vTN = normal; vTP = position + modelMatrix[3].xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vRoad; varying vec2 vZone; varying vec3 vTN; varying vec3 vTP;\n${TRI}\nuniform vec3 uRockC; uniform vec4 uPool; uniform float uBio; uniform vec4 uTrackC; uniform vec4 uHero; uniform float uTrail[64]; uniform vec3 uStD; uniform vec3 uStL;\n${MAP.flora ? '#define FLORA' : ''}\n${MAP.bio ? '#define BIO' : ''}\n${MAP.lava ? '#define LAVA' : ''}\nfloat gR, gH; vec3 gE;`)
      .replace('#include <color_fragment>', /* glsl */ `
{
  vec3 n = normalize(vTN); vec3 p = vTP;
  float lat = vRoad.x, s = vRoad.y, wT = vRoad.z, wH = vRoad.w, rig = vZone.y, open = vZone.x;
  float al = abs(lat), ice = uGround.y, lava = uGround.x; gE = vec3(0.0);
  float dist = length(vHazeW - cameraPosition), near = smoothstep(120.0, 10.0, dist), mid = smoothstep(420.0, 60.0, dist), lv = smoothstep(0.90, 0.985, n.y);
  vec4 A = texture2D(uNoise, p.xz * 0.0061), B = texture2D(uNoise, p.xz * 0.037), C = texture2D(uNoise, p.xz * 0.23), D = texture2D(uNoise, p.xz * 1.1);

  // the old sea floor: rippled by water that is no longer there
  vec3 sand = uSand * (0.62 + 0.42 * A.r + 0.28 * B.r) * (0.88 + 0.24 * C.g);
  float warp = (B.r - 0.5) * 11.0 + (C.r - 0.5) * 1.6;
  float ph = p.x * 1.15 + p.z * 0.62 + warp, rip = pow(0.5 + 0.5 * sin(ph * 2.6), 1.6), rip2 = 0.5 + 0.5 * sin(ph * 9.0 + (C.r - 0.5) * 5.0);
  float ripM = smoothstep(8.0, 12.0, al) * smoothstep(0.25, 0.55, A.g + 0.10) * (1.0 - wT) * (1.0 - wH);
  gH = (rip * 0.11 * mid + rip2 * 0.012 * near) * ripM + D.g * 0.014 + C.g * 0.030; gR = 0.94;
  sand *= 1.0 - 0.24 * (1.0 - rip) * ripM * mid;
  float salt = open * smoothstep(0.44, 0.60, A.r * 0.6 + B.g * 0.4) * smoothstep(0.80, 0.97, n.y);
  float cr = 0.0; if (salt > 0.0 || ice > 0.0) cr = smoothstep(0.86, 0.95, texture2D(uNoise, p.xz * 0.085 + 0.3).b);
  sand = mix(sand, uSaltC * (0.78 + 0.30 * C.g), salt * 0.75);
#ifdef FLORA
  if (al > 7.0 && wH < 1.0) { // living crust: coralline pink, algae teal, sponge violet
    vec4 F = texture2D(uNoise, p.xz * 0.0148 + 0.17); float brk = smoothstep(0.35, 0.65, C.g * 0.6 + D.g * 0.4), off = smoothstep(7.0, 12.0, al) * (1.0 - wH);
    sand = mix(sand, vec3(0.72, 0.20, 0.17) * (0.5 + 0.8 * C.r), smoothstep(0.60, 0.70, F.r) * brk * off * 0.72);
    sand = mix(sand, vec3(0.05, 0.27, 0.23) * (0.6 + 0.8 * C.g), smoothstep(0.60, 0.72, F.g + 0.10 * (B.r - 0.5)) * brk * off * 0.70);
    sand = mix(sand, vec3(0.34, 0.17, 0.42) * (0.5 + 0.8 * D.r), smoothstep(0.62, 0.70, texture2D(uNoise, p.xz * 0.021 + 0.61).r) * brk * off * 0.62);
  }
#endif
  sand = mix(sand * (1.0 - 0.45 * cr * salt * mid * (1.0 - ice)), vec3(0.55, 0.68, 0.78), ice * cr * salt * 0.55 * mid); gH = mix(gH - cr * salt * 0.05, 0.0, ice * salt); gR = mix(gR, 0.13 + 0.25 * D.g, ice * salt);

  // reef rock wherever it is steep
  float rk = smoothstep(0.80, 0.62, n.y + (B.r - 0.5) * 0.22 + (C.g - 0.5) * 0.10); vec4 a = vec4(0.5), b = vec4(0.5), c = vec4(0.5); vec3 rock = vec3(0.0); float crk = 0.0; // (the reads below are skipped where their result would be multiplied by zero)
  if (rk > 0.0 || n.y < 0.80) {
  a = tri(p * 0.045, n); b = tri(p * 0.19, n); c = tri(p * 0.8, n);
  float yy = p.y + (a.r - 0.5) * 8.0, band = texture2D(uNoise, vec2(0.31, yy * 0.035)).r;
  rock = uRockC * mix(vec3(0.60, 0.66, 0.74), vec3(1.28, 1.16, 1.05), smoothstep(0.3, 0.72, band)) * (0.62 + 0.42 * b.r + 0.34 * c.g);
  crk = smoothstep(0.78, 0.95, b.b); rock *= 1.0 - 0.42 * crk;
#ifdef FLORA
  rock = mix(rock, vec3(0.60, 0.17, 0.15) * (0.6 + 0.7 * c.g), smoothstep(0.56, 0.68, a.g) * 0.6); rock = mix(rock, vec3(0.05, 0.22, 0.20), smoothstep(0.58, 0.70, b.r) * 0.45);
#endif
  }
  vec3 col = mix(sand, rock, rk); gH = mix(gH, c.g * 0.12 + b.r * 0.34 - crk * 0.18, rk); gR = mix(gR, 0.90, rk);
#ifdef BIO
  { vec3 q2 = n.y < 0.75 ? vec3(b.b, c.b, a.r) : vec3(B.b, C.b, A.r); float vein = smoothstep(0.80, 0.97, q2.x) * smoothstep(0.42, 0.66, q2.z) + 0.5 * smoothstep(0.88, 0.99, q2.y) * smoothstep(0.5, 0.7, q2.z);
    vec3 bc = mix(vec3(0.02, 0.75, 0.95), vec3(0.80, 0.08, 0.95), smoothstep(0.44, 0.60, texture2D(uNoise, p.xz * 0.0043 + 0.4).r)); gE += bc * vein * (0.55 + 0.35 * sin(uTime * 0.7 + p.x * 0.05 + p.z * 0.04)) * smoothstep(6.0, 10.0, al); }
#endif

  // broken shell, everywhere the ground is flat
  float sh1 = 0.0; if (near * lv > 0.0) sh1 = smoothstep(0.71, 0.77, texture2D(uNoise, p.xz * 0.47).g) * near * lv;
  col = mix(col, mix(vec3(0.86, 0.74, 0.68), uSand * 0.6, max(ice, max(lava, uBio))) * (0.6 + 0.6 * D.r), sh1 * 0.6); gH += sh1 * 0.04;

  // the pilots' road: packed crushed shell between two rows of cockles
  float edge = 7.5 + (B.g - 0.5) * 2.2 + (C.g - 0.5) * 1.0, rd = 1.0 - smoothstep(edge - 0.7, edge + 0.9, al);
  vec4 T = vec4(0.5); float tr = 0.0; if (al < 13.0) { T = texture2D(uNoise, vec2(lat * 0.33, s * 0.021));
  float wob = (texture2D(uNoise, vec2(s * 0.0017, 0.5)).r - 0.5) * 7.0, wob2 = (texture2D(uNoise, vec2(s * 0.0023, 0.1)).r - 0.5) * 9.0;
  tr = max(exp(-pow((lat - 2.6 - wob) * 2.6, 2.0)), exp(-pow((lat - 4.1 - wob) * 2.6, 2.0))); tr = max(tr, max(exp(-pow((lat + 3.4 - wob2) * 2.4, 2.0)), exp(-pow((lat + 1.7 - wob2) * 2.4, 2.0)))) * (0.55 + 0.6 * T.g); }
  vec3 dirt = mix(uSand, uSaltC, 0.35) * (0.50 + 0.30 * T.r + 0.30 * C.g) * (0.86 + 0.28 * D.g); dirt *= 1.0 - 0.36 * tr;
  dirt = mix(dirt, vec3(0.20, 0.29, 0.37) * (0.6 + 0.5 * T.r) * (1.0 - 0.25 * tr), ice * 0.72);
  gH = mix(gH, C.g * 0.026 + D.g * 0.020 - tr * 0.05, rd); col = mix(col, dirt, rd * 0.92); gR = mix(gR, 0.80, rd * (1.0 - ice));
  float blk = 0.0; if (ice > 0.0 && al < 12.0) blk = ice * smoothstep(0.57, 0.66, texture2D(uNoise, vec2(lat * 0.045, s * 0.011) + 0.2).r) * smoothstep(12.0, 7.0, al); // black ice
  col = mix(col, vec3(0.012, 0.045, 0.065) + 0.10 * vec3(0.4, 0.7, 0.8) * cr, blk); gR = mix(gR, 0.07, blk); gH *= 1.0 - 0.95 * blk;

  // harbour and anchor fields: fitted stone, half silted over
  float pav = max(wH, rig * 0.55) * smoothstep(0.64, 0.44, B.r * 0.55 + C.g * 0.25 + 0.30 * smoothstep(9.0, 17.0, al)) * smoothstep(23.0, 14.0, al);
  vec2 st = vec2(lat / 2.1, s / 1.5); st.x += 0.5 * mod(floor(st.y), 2.0); vec2 sf = abs(fract(st) - 0.5); float joint = smoothstep(0.44, 0.49, max(sf.x, sf.y)), sid = fract(sin(dot(floor(st), vec2(12.98, 78.23))) * 43758.5);
  vec3 conc = mix(uRockC, vec3(0.20, 0.23, 0.25), 0.55) * (0.55 + 0.45 * sid) * (0.7 + 0.5 * C.g) * (1.0 - 0.25 * tr) * (1.0 - 0.55 * joint);
  col = mix(col, conc, pav); gH = mix(gH, D.g * 0.004 + sid * 0.02 - joint * 0.05, pav); gR = mix(gR, 0.62, pav);

  if (abs(al - 8.25) < 0.42 && dist < 170.0) { // cockles
    vec2 q = vec2((al - 8.25) / 0.36, fract(s / 1.15) - 0.5); q.y *= 1.15 / 0.36; float idc = floor(s / 1.15), hs = fract(sin(idc * 12.9 + step(0.0, lat) * 4.7) * 4375.85); float rr = length(q), ck = smoothstep(1.0, 0.86, rr) * step(0.16, hs) * lv * smoothstep(170.0, 60.0, dist);
    float rib = 0.5 + 0.5 * cos(atan(q.x, q.y + 1.1) * 26.0); vec3 kc = mix(vec3(0.88, 0.80, 0.74), vec3(0.86, 0.46, 0.38), hs) * (0.75 + 0.25 * rib);
    kc = mix(kc, vec3(0.60, 0.76, 0.86), ice * 0.8); kc = mix(kc, vec3(0.42, 0.34, 0.10), lava * 0.8); kc *= 1.0 - 0.7 * uBio; col = mix(col, kc, ck); gH = mix(gH, sqrt(max(0.0, 1.0 - rr * rr)) * 0.16 + rib * 0.012, ck); gR = mix(gR, 0.35, ck);
    gE += ck * uBio * mix(vec3(0.02, 0.85, 1.0), vec3(0.9, 0.10, 0.9), step(0.72, hs)) * (1.1 + 0.5 * sin(uTime * 1.3 + s * 0.12));
  }

  // tide pools
  float pn = texture2D(uNoise, p.xz * 0.0125 + 0.7).r * 0.72 + B.g * 0.28, pl = smoothstep(${MAP.flora ? '0.532, 0.556' : '0.565, 0.590'}, pn + 0.03 * tr) * lv * uPool.w * mix(1.0, smoothstep(${MAP.flora ? '0.565, 0.595' : '0.60, 0.63'}, pn), smoothstep(9.0, 7.0, al)), rim = smoothstep(0.53, 0.565, pn) * (1.0 - pl) * lv * uPool.w;
  col *= 1.0 - 0.40 * rim; gR = mix(gR, 0.45, rim);
  float depth = smoothstep(0.575, 0.68, pn), w1 = 0.5, w2 = 0.5; if (pl > 0.0 || s - uTide < 110.0) { w1 = texture2D(uNoise, p.xz * 0.16 + uTime * vec2(0.020, 0.013)).g; w2 = texture2D(uNoise, p.xz * 0.23 - uTime * vec2(0.016, 0.022)).g; }
  col = mix(col, mix(col * vec3(0.45, 0.85, 0.85), uPool.rgb, 0.35 + 0.65 * depth), pl); gR = mix(gR, 0.04, pl); gH = mix(gH, (w1 + w2) * 0.022 * smoothstep(90.0, 10.0, dist), pl);
  gE += uBio * pl * vec3(0.0, 0.10, 0.16) * (0.4 + w1);
  if (uCaus > 0.01 && dist < 240.0) col *= 1.0 + uCaus * caustic(p.xz) * (0.75 + 2.2 * pl) * (1.0 - 0.65 * uDusk) * smoothstep(240.0, 30.0, dist);

${MAP.flora ? '  { float film = smoothstep(0.40, 0.54, pn) * lv * (1.0 - pl) * uPool.w; col *= 1.0 - 0.30 * film; col = mix(col, col * vec3(0.80, 1.02, 1.10), film); gR = mix(gR, gR * 0.42, film * 0.85); }\n' : ''}  if (uWet > 0.01) { // rain: dark ground, standing water with ripple rings
    float pd = smoothstep(0.50, 0.585, texture2D(uNoise, p.xz * 0.021 + 0.7).r * 0.72 + B.g * 0.28 + 0.05 * tr) * lv; col *= 1.0 - 0.38 * uWet; gR = mix(gR, gR * 0.50, uWet * 0.85);
    vec2 rc = p.xz * 3.4, ri = floor(rc), rf = fract(rc) - 0.5; float rh = fract(sin(dot(ri, vec2(12.9898, 78.233))) * 43758.5), rt = fract(uTime * 1.35 + rh), rr = length(rf - (rh - 0.5) * 0.4) - rt * 0.42;
    float ring = sin(rr * 46.0) * smoothstep(0.09, 0.0, abs(rr)) * (1.0 - rt); col = mix(col, col * 0.40, pd * uWet); gR = mix(gR, 0.045, pd * uWet); gH = mix(gH, ring * 0.005 * near * smoothstep(16.0, 5.0, dist), pd * uWet);
  }
  if (uSheet > 0.01) { // fine stuff streaming low across the road
    float al2 = dot(p.xz, vec2(0.902, 0.431)), ac = dot(p.xz, vec2(-0.431, 0.902)); float s1 = texture2D(uNoise, vec2(al2 * 0.011 - uTime * 0.20, ac * 0.070 + 0.03 * sin(al2 * 0.06))).g, s2 = texture2D(uNoise, vec2(al2 * 0.027 - uTime * 0.46, ac * 0.19)).r;
    float sh = smoothstep(0.50, 0.76, s1 * 0.62 + s2 * 0.38) * min(uSheet, 1.2) * smoothstep(2.0, 12.0, dist) * (1.0 - pl); col = mix(col, uSand * 1.15 + 0.02, sh * 0.55); gR = mix(gR, 0.97, sh * 0.8); gH *= 1.0 - 0.7 * sh;
  }
#ifdef LAVA
  { // heat under a thin floor: hair cracks near the road, open flows away from it
    float v = texture2D(uNoise, p.xz * 0.0135 + (C.r - 0.5) * 0.012).b, v2 = texture2D(uNoise, p.xz * 0.045 + 0.4).b;
    float flow = smoothstep(0.80, 0.92, v) * smoothstep(10.0, 18.0, al), hair = smoothstep(0.90, 0.98, v2) * (0.25 + 0.75 * smoothstep(5.0, 12.0, al)), heat = clamp(flow + hair * 0.7, 0.0, 1.0) * (1.0 - rk * 0.55) * (1.0 - wH * 0.75);
    float pulse = 0.72 + 0.28 * sin(uTime * 0.9 + p.x * 0.05 + p.z * 0.031) + 0.35 * (texture2D(uNoise, p.xz * 0.09 + uTime * 0.006).r - 0.5);
    gE += mix(vec3(1.5, 0.12, 0.05), vec3(8.0, 2.3, 0.36), heat * heat * (0.35 + 0.9 * C.r)) * heat * pulse; col = mix(col, vec3(0.02), heat * 0.8); gH -= heat * 0.05;
  }
#endif
  { // where the wheels have been
    float k = (uHero.x - s) * 0.5; if (k > 0.0 && k < 62.0) { int i = int(k); float l = mix(uTrail[i], uTrail[i + 1], fract(k)), d = abs(lat - l), f = 1.0 - k / 62.0, on = step(max(uTrail[i], uTrail[i + 1]), 500.0);
      float line = smoothstep(0.19, 0.09, d) * on * (1.0 - pl), pr = 0.6 + 0.4 * step(0.4, fract(s * 3.0 + d * 2.0)); col = mix(col, uTrackC.rgb * mix(0.55, 0.12, uTrackC.w), line * 0.62 * smoothstep(0.0, 0.3, f)); gH -= line * 0.05 * pr; gR = mix(gR, 0.5, line * 0.6);
      float wd = 0.30 + 0.030 * k, halo = exp(-d * d / (wd * wd)) * smoothstep(0.42, 0.80, C.b * 0.6 + D.b * 0.5) * 0.45 + line * (0.7 + 0.5 * pr); gE += uTrackC.rgb * uTrackC.w * on * halo * f * f * smoothstep(0.0, 0.8, k) * (0.8 + 1.0 * exp(-k * 0.20)); }
  }
  if (s - uTide < 110.0) { // the sea coming back: wet sand, lace, foam
    float td = s - uTide, wv = texture2D(uNoise, vec2(lat * 0.013, uTime * 0.035)).r * 34.0 + 9.0 * sin(uTime * 0.9 + lat * 0.05), eg = td - 46.0 - wv;
    if (eg < 16.0) { float wetT = smoothstep(16.0, 0.0, eg), in1 = smoothstep(0.6, -0.6, eg), lace = smoothstep(0.52, 0.80, texture2D(uNoise, p.xz * 0.14 + vec2(0.0, uTime * 0.05)).b * 0.7 + texture2D(uNoise, p.xz * 0.37 - uTime * 0.03).b * 0.45);
      col *= 1.0 - 0.45 * wetT; gR = mix(gR, 0.16, wetT); vec3 wc = mix(uStD * 1.6, uStL, 0.45); col = mix(col, wc, in1 * 0.72); gR = mix(gR, 0.05, in1); gH = mix(gH, (w1 + w2) * 0.05, in1);
      float fo = clamp(smoothstep(2.6, 0.0, abs(eg + 0.8)) + in1 * lace * (0.35 + 0.65 * smoothstep(0.0, -60.0, eg)), 0.0, 1.0); col = mix(col, vec3(0.86, 0.92, 0.92), fo * 0.9); gR = mix(gR, 0.7, fo); gE += uBio * fo * vec3(0.0, 0.55, 0.8); }
  }
  diffuseColor.rgb = col;
}`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gE;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;')
      .replace('#include <normal_fragment_maps>', 'normal = bumpN(-vViewPosition, normal, gH, smoothstep(150.0, 6.0, length(vViewPosition)) * 0.55);');
  });
}

function buildTerrain(scene) {
  const mat = terrainMaterial();
  const STEP = 2.5, CH = 100, rows = CH / STEP + 1, L = ALL_LATS.length;
  const index = [];
  for (let r = 0; r < rows - 1; r++) for (let j = 0; j < L - 1; j++) {
    const a = r * L + j; index.push(a, a + 1, a + L, a + 1, a + L + 1, a + L);
  }
  const idx = new THREE.BufferAttribute(new Uint16Array(index), 1);
  const chunks = [];
  const W = [0, 0, 0, 0], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
  const P = (s, l, o) => toWorld(s, l, terrain(s, l), o);
  for (let s0 = -100; s0 < LENGTH + 100; s0 += CH) {
    const pos = new Float32Array(rows * L * 3), nor = new Float32Array(rows * L * 3), road = new Float32Array(rows * L * 4), zone = new Float32Array(rows * L * 2);
    toWorld(s0, 0, 0, _w);
    const ox = _w.x, oz = _w.z;
    let k = 0;
    for (let r = 0; r < rows; r++) {
      const s = s0 + r * STEP; zoneWeights(s, W);
      for (const lat of ALL_LATS) {
        P(s, lat, a);
        const e = 0.6 + Math.abs(lat) * 0.02;
        P(s + e, lat, b).sub(P(s - e, lat, c)); P(s, lat + e, c).sub(P(s, lat - e, d));
        c.cross(b).normalize(); // right × forward = up
        if (c.y < 0) c.negate();
        pos[k * 3] = a.x - ox; pos[k * 3 + 1] = a.y; pos[k * 3 + 2] = a.z - oz;
        nor[k * 3] = c.x; nor[k * 3 + 1] = c.y; nor[k * 3 + 2] = c.z;
        road[k * 4] = lat; road[k * 4 + 1] = s; road[k * 4 + 2] = W[1]; road[k * 4 + 3] = W[2]; zone[k * 2] = W[0]; zone[k * 2 + 1] = W[3];
        k++;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aRoad', new THREE.BufferAttribute(road, 4)); g.setAttribute('aZone', new THREE.BufferAttribute(zone, 2));
    g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.position.set(ox, 0, oz); m.receiveShadow = true; m.castShadow = typeAt(Math.max(0, s0)) === 1 || typeAt(s0 + CH) === 1; m.userData.s = s0;
    scene.add(m); chunks.push(m);
  }
  // far plain
  const g = new THREE.CircleGeometry(5200, 64).rotateX(-Math.PI / 2);
  const n = g.attributes.position.count, road = new Float32Array(n * 4); for (let i = 0; i < n; i++) { road[i * 4] = 400; road[i * 4 + 1] = 900; }
  g.setAttribute('aRoad', new THREE.BufferAttribute(road, 4)); g.setAttribute('aZone', new THREE.BufferAttribute(new Float32Array(n * 2).fill(0.3), 2));
  const far = new THREE.Mesh(g, mat); far.position.y = -15; far.frustumCulled = false; scene.add(far);
  return { chunks, far };
}

// ───────────────────────── instanced placement ─────────────────────────
class Placer {
  constructor(scene) { this.scene = scene; this.items = new Map(); this.obstacles = []; this.walls = []; this.lamps = []; }
  /** Put a model at road position (s, lat). yaw is relative to the road direction (+ = left). */
  add(name, s, lat, o = {}) {
    const { yaw = 0, scale = 1, dy = -0.08, tint = 0xffffff, solid = null, tilt = 0, roll = 0, y = null } = o;
    toWorld(s, lat, y ?? terrain(s, lat) + dy, _v);
    _q.setFromEuler(_e.set(tilt, theta(s) + yaw, roll, 'YXZ'));
    const sc = Array.isArray(scale) ? _s.set(...scale) : _s.set(scale, scale, scale);
    const mat = new THREE.Matrix4().compose(_v, _q, sc);
    if (!this.items.has(name)) this.items.set(name, []);
    const it = { mat, tint: new THREE.Color(tint), s, lat, back: Math.abs(lat) > 24 && /house|shop|conch/.test(name) };
    this.items.get(name).push(it);
    for (const l of models[name].lamps) this.lamps.push({ p: l.p.clone().applyMatrix4(mat), s, size: (l.red ? 0.8 : 1) * clamp(sc.x, 0.8, 1.6) * (RANGE[name] > 1400 ? 2.3 : 1), red: l.red });
    if (solid) this.obstacles.push({ s, lat, r: solid.r, len: solid.len ?? solid.r, h: solid.h ?? 2, kind: solid.kind ?? 'solid', name, it, alive: true });
    return it;
  }
  /** A coarse copy of a model for things a few centimetres across. */
  small(name, from, goal) { models[name] ??= { parts: {}, geometry: simplify(name, models[from].geometry, goal), lamps: [] }; }
  build() {
    this.lod = new Lod(this.scene);
    for (const [name, list] of this.items) { for (const it of list) it.lod = this.lod; this.lod.add(name, list, optsOf(name), RANGE[name] || 800, castsShadow(name)); }
    this.obstacles.sort((a, b) => a.s - b.s);
  }
}
/** Take a placed model out of the world (it was smashed) or put it back. */
export function hideItem(it, hide = true) { it.hide = hide; it.lod.touch(it); }

// ───────────────────────── cloth, cables, bulbs ─────────────────────────
function buildCloth(scene, P) {
  const banners = [], bulbs = [], verts = [], idx = [];
  const cable = (a, b, sag, r = 0.02, n = 12, onPoint) => {
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = a.clone().lerp(b, t); p.y -= sag * 4 * t * (1 - t);
      onPoint?.(p, t, i);
      const k = verts.length / 3;
      for (let j = 0; j < 3; j++) { const an = (j / 3) * 6.283; verts.push(p.x + Math.cos(an) * r, p.y + Math.sin(an) * r, p.z + Math.cos(an) * r * 0.5); }
      if (prev !== null) for (let j = 0; j < 3; j++) { const q = (j + 1) % 3; idx.push(prev + j, k + j, prev + q, prev + q, k + j, k + q); }
      prev = k;
    }
  };
  const FLAGS = [0xc93a24, 0xf0e6cc, 0x1f5f86, 0xe0ac2a, 0x16303c];
  const W = (s, l, y) => toWorld(s, l, terrain(s, l * 0) + y, new THREE.Vector3());
  let k = 0; const hi = MAP.types.indexOf(2), ha = ZONES[hi].s, hb = ZONES[hi + 1]?.s ?? END + 60, ri = MAP.types.indexOf(3), ra = ZONES[ri].s, rb = ZONES[ri + 1]?.s ?? END + 60;
  for (let s = ha + 46; s < hb - 35; s += R(13, 20), k++) {
    // street poles, strings of bulbs, laundry and faded sails across the road
    const sd = k % 2 ? 1 : -1;
    P.add('lampline', s, sd * 10.9, { yaw: sd > 0 ? 0 : Math.PI, dy: -0.1, solid: { r: 0.3, h: 8 } });
    const ya = R(7.4, 10.5), yb = R(7.4, 10.5), ds = R(-9, 9);
    cable(W(s, -13.4, ya), W(s + ds, 13.4, yb), R(0.8, 2.0), 0.022, 16, (p, t, i) => { if (k % 3 !== 1 && i % 2 && t > 0.05 && t < 0.95) bulbs.push({ p: p.clone().add(new THREE.Vector3(0, -0.14, 0)), s }); });
    if (k % 3 === 1) {
      const n = 7 + ((rnd() * 4) | 0);
      for (let i = 0; i < n; i++) { const t = (i + 0.7) / (n + 0.6), p = W(s, -13.4, ya).lerp(W(s + ds, 13.4, yb), t); p.y -= 1.6 * 4 * t * (1 - t) * 0.8; banners.push({ p, yaw: theta(s) + R(-0.1, 0.1), w: R(1.0, 1.5), h: R(1.0, 1.5), c: pick(FLAGS), pin: 0, s }); }
    }
    if (rnd() < 0.5) cable(W(s, sd * 10.9, 7.7), W(s + 28, sd * 10.9, 7.7), 1.1, 0.018);
    if (rnd() < 0.5) cable(W(s, -14.5, R(5, 9)), W(s + R(-20, 20), 14.5, R(5, 9)), 1.4, 0.015);
  }
  for (const [s, l, y, c, w] of [[FINISH - 2, -14, 33, 0xc93a24, 8], [FINISH - 2, 14, 33, 0x1f5f86, 8]]) banners.push({ p: W(s, l, y), yaw: theta(s) + 1.1, w, h: w * 0.55, c, pin: 1, s });
  for (let s = ra + 50; s < rb - 40; s += 76) for (const sd of [-1, 1]) banners.push({ p: W(s, sd * 13, 4.2), yaw: theta(s) + R(0.6, 1.4), w: 1.9, h: 1.1, c: pick(FLAGS), pin: 1, s });
  for (let s = 130; s < 6400; s += R(60, 100)) { if (typeAt(s) > 1) continue; const sd = rnd() < 0.5 ? -1 : 1, l = sd * R(10.5, 12.5); const a = W(s, l, -0.3), b = W(s, l, 4.4); cable(a, b, 0, 0.045, 1); banners.push({ p: b, yaw: theta(s) + R(0.5, 1.4), w: 1.7, h: 1.2, c: pick(FLAGS), pin: 1, s }); }

  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); g.setIndex(idx); g.computeVertexNormals();
  const cm = new THREE.Mesh(g, patch(new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.9 }), 'cable')); cm.frustumCulled = false; scene.add(cm);

  const pl = new THREE.PlaneGeometry(1, 1, 14, 8).translate(0.5, -0.5, 0);
  const cloth = new THREE.InstancedMesh(pl, patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.95 }), 'cloth', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aB; uniform float uTime; uniform float uWind; varying vec2 vU;')
      .replace('#include <beginnormal_vertex>', `
vec2 u = uv; vU = u; float fr = mix(1.0 - u.y, u.x, aB.w); // distance from the pinned edge
float ph = aB.x * 6.28 + uTime * (3.4 + aB.y * 1.6) * uWind;
float wx = mix(u.x * 5.0 + u.y * 2.0, u.x * 7.0 - u.y * 1.2, aB.w);
float amp = mix(0.16, 0.17, aB.w) * fr;
float wv = sin(wx - ph) * amp + sin(wx * 2.3 - ph * 1.7) * amp * 0.35;
float dw = (cos(wx - ph) * 1.0 + cos(wx * 2.3 - ph * 1.7) * 0.8) * amp * 6.0;
vec3 objectNormal = normalize(vec3(-dw * 0.8, dw * 0.25, 1.0));`)
      .replace('#include <begin_vertex>', `vec3 transformed = position; transformed.z += wv; transformed.x -= fr * 0.06 * aB.w * abs(wv) * 8.0;
transformed.y -= aB.w * u.x * 0.18; transformed.z += (1.0 - aB.w) * fr * 0.22 * uWind;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uNoise; varying vec2 vU;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec4 n = texture2D(uNoise, vU * vec2(0.8, 0.6) + vHazeW.xz * 0.01); vec4 f = texture2D(uNoise, vU * 3.0);
  if (n.g * 0.6 + f.g * 0.4 < 0.30 + 0.25 * smoothstep(0.75, 1.0, max(vU.x, 1.0 - vU.y))) discard; // tatters
  diffuseColor.rgb *= 0.55 + 0.75 * n.r; diffuseColor.rgb *= 0.85 + 0.3 * f.a; }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * 0.10;'); // light through the weave
  }), banners.length);
  const aB = new Float32Array(banners.length * 4), col = new THREE.Color();
  banners.forEach((b, i) => {
    _q.setFromEuler(_e.set(0, b.yaw, 0)); cloth.setMatrixAt(i, _m.compose(b.p, _q, _s.set(b.w, b.h, 1))); cloth.setColorAt(i, col.set(b.c));
    aB.set([rnd(), rnd(), 0, b.pin], i * 4);
  });
  pl.setAttribute('aB', new THREE.InstancedBufferAttribute(aB, 4));
  cloth.castShadow = true; cloth.receiveShadow = true; cloth.frustumCulled = false; scene.add(cloth);

  const bm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.075, 1), new THREE.MeshBasicMaterial({ color: MAP.bio ? new THREE.Color(1.2, 5, 5) : new THREE.Color(6, 3.8, 1.8) }), bulbs.length);
  bulbs.forEach((b, i) => { bm.setMatrixAt(i, _m.makeTranslation(b.p)); P.lamps.push({ p: b.p, s: b.s, size: 0.55, red: false }); });
  bm.computeBoundingSphere(); scene.add(bm);
}

/** Additive halos on every lamp, plus soft pools of light on the ground under them. */
function buildLamps(scene, P) {
  const L = P.lamps, n = L.length;
  const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), dat = new Float32Array(n * 4);
  L.forEach((l, i) => { l.p.toArray(pos, i * 3); dat.set([l.size, l.red ? 1 : 0, rnd(), 0], i * 4); });
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aD', new THREE.BufferAttribute(dat, 4));
  const m = new THREE.ShaderMaterial({
    uniforms: { ...G, uPx: { value: 900 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 aD; uniform float uPx; uniform float uDusk; uniform float uTime; varying vec3 vC; varying float vA;
void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z; mv.xyz *= 1.0 - min(0.9, d * 0.2) / max(d, 0.1);
  gl_Position = projectionMatrix * mv; float s = aD.x * mix(1.3, 2.7, uDusk); gl_PointSize = clamp(s * uPx / max(d, 0.5), 2.0, 420.0);
  float bl = aD.y > 0.5 ? step(0.5, fract(uTime * 0.7 + aD.z)) : 0.93 + 0.07 * sin(uTime * 13.0 + aD.z * 90.0);
  vC = mix(vec3(1.0, 0.56, 0.20), vec3(1.0, 0.09, 0.03), aD.y) * bl; vA = mix(0.22, 0.75, uDusk) * smoothstep(900.0, 60.0, d) * smoothstep(0.6, 3.0, d); if (vA <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q); if (r > 1.0) discard; float a = pow(1.0 - r, 3.0) + 0.7 * pow(1.0 - r, 12.0); gl_FragColor = vec4(vC * a * vA, 1.0); }`,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);

  const near = L.filter((l) => !l.red && l.size > 0.7 && l.p.y < 22);
  const pg = new THREE.PlaneGeometry(1, 1, 1, 1).rotateX(-Math.PI / 2);
  const pool = new THREE.InstancedMesh(pg, new THREE.ShaderMaterial({
    uniforms: G, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: 'uniform float uDusk; varying vec2 vU; varying vec3 vP; void main() { vU = uv * 2.0 - 1.0; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; if (uDusk <= 0.0 || length(instanceMatrix[3].xyz - cameraPosition) > 260.0 + length(instanceMatrix[0].xyz)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }',
    fragmentShader: `uniform float uDusk; uniform sampler2D uNoise; varying vec2 vU; varying vec3 vP; void main() { float r = length(vU); if (r > 1.0) discard; float a = pow(1.0 - r, 2.2); float n = 0.6 + 0.8 * texture2D(uNoise, vP.xz * 0.23).g; gl_FragColor = vec4(vec3(1.0, 0.50, 0.19) * a * n * 0.24 * uDusk * uDusk * smoothstep(260.0, 40.0, length(vP - cameraPosition)), 1.0); }`,
  }), near.length);
  near.forEach((l, i) => { // straight down onto the road surface
    const it = nearestRoad(l.p, l.s); const y = height(it.s, it.lat) + 0.05; const r = 5 + l.p.y * 0.9;
    pool.setMatrixAt(i, _m.compose(_v.set(l.p.x, y, l.p.z), _q.identity(), _s.set(r * 2, 1, r * 2)));
  });
  pool.frustumCulled = false; pool.renderOrder = 1; scene.add(pool);
  return { pts, m };
}
function nearestRoad(p, s0) { // invert toWorld near s0
  let s = s0, lat = 0;
  for (let i = 0; i < 6; i++) { toWorld(s, 0, 0, _w); const h = theta(s), dx = p.x - _w.x, dz = p.z - _w.z; s += dx * Math.sin(h) + dz * Math.cos(h); lat = -dx * Math.cos(h) + dz * Math.sin(h); }
  return { s, lat };
}

// ───────────────────────── sky ─────────────────────────
function buildSky() {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...G, uSunI: { value: 1 } }, side: THREE.BackSide, depthWrite: false, depthTest: true,
    vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform sampler2D uNoise; uniform float uTime; uniform float uDusk; uniform float uSunI; uniform vec3 uZen; uniform vec3 uMid; uniform vec3 uCloud; uniform vec2 uSkyK; uniform float uCover; uniform float uFlashA; uniform vec3 uStD; uniform vec3 uStL; uniform vec3 uMoonDir;
${FOG_FN}
/** The moon that took the sea: a huge cracked disc, a ring of water around it, and the water it is letting go of. */
vec3 moon(vec3 col, vec3 d) {
  vec3 X = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir)), Y = cross(uMoonDir, X); float w = dot(d, uMoonDir); if (w < 0.3) return col;
  vec2 q = vec2(dot(d, X), dot(d, Y)) / w / 0.235; float r = length(q); if (r > 6.0) return col; float day = 1.0 - uDusk, glow = 0.20 + 0.80 * uDusk; vec3 tint = mix(vec3(1.0), uFogSun / max(max(uFogSun.r, uFogSun.g), max(uFogSun.b, 0.05)), 0.45);
  col += tint * glow * 0.10 * exp(-max(0.0, r - 1.0) * 1.7);
  float ca = 0.94, sa = 0.34; vec2 e = vec2(q.x * ca + q.y * sa, (-q.x * sa + q.y * ca) / 0.20); float er = length(e), ang = atan(e.y, e.x);
  float ring = 0.0; vec3 rc = vec3(0.0); if (q.y < 0.6 || (er > 1.3 && er < 2.66)) { float st = texture2D(uNoise, vec2(er * 0.62, ang * 0.32 + uTime * 0.0016)).r, st2 = texture2D(uNoise, vec2(er * 2.3 + 0.4, ang * 0.9 + uTime * 0.0030)).g;
  ring = smoothstep(1.32, 1.45, er) * smoothstep(2.65, 2.15, er) * smoothstep(0.28, 0.62, st * 0.65 + st2 * 0.45); rc = mix(uStL * 1.5 + 0.04, vec3(0.90, 0.97, 1.0) * tint, smoothstep(0.45, 0.80, st2)) * (0.35 + 0.65 * glow) + uMid * 0.35; }
  if (e.y > 0.0) col = mix(col, rc, ring * 0.80);
  if (r < 1.0) { vec3 n = vec3(q, sqrt(1.0 - r * r)); float lam = clamp(dot(n, normalize(vec3(0.62, 0.42, 0.62))) * 1.25 + 0.12, 0.0, 1.0); vec2 mu = q * 0.17 / (0.55 + 0.45 * n.z);
    vec4 m1 = texture2D(uNoise, mu * 1.0 + 0.23), m2 = texture2D(uNoise, mu * 3.4 + 0.6); float mar = smoothstep(0.40, 0.64, m1.r), cra = smoothstep(0.72, 0.94, m2.b), fis = smoothstep(0.90, 0.985, texture2D(uNoise, mu * 0.62 + vec2(0.11, 0.42)).b);
    vec3 mc = mix(vec3(0.46, 0.50, 0.55), vec3(1.0, 0.97, 0.92), mar) * (0.74 + 0.40 * m2.g) * (1.0 - 0.28 * cra) * (1.0 - 0.72 * fis) * tint; float edge = smoothstep(1.0, 0.985, r);
    vec3 lit = mc * lam * (0.50 + 0.55 * glow); col = mix(col, mix(max(col, col * 0.55 + lit * 0.62), col * 0.16 + lit, 0.35 + 0.65 * uDusk), edge); }
  if (e.y <= 0.0) col = mix(col, rc, ring * 0.88);
  for (int i = 0; i < 3; i++) { float fi = float(i), x0 = i == 0 ? -1.92 : i == 1 ? 1.70 : 2.18, y0 = i == 0 ? 0.55 : i == 1 ? -0.52 : -0.75; float dn = y0 - q.y; if (dn < 0.0) continue; // falls
    float cx = x0 + (i == 0 ? -0.10 : 0.12) * dn * dn + 0.05 * sin(dn * 3.0 + fi), wd = (0.035 + 0.085 * dn) * (1.0 - 0.25 * fi); if (abs(q.x - cx) > wd * 1.5) continue; float n = texture2D(uNoise, vec2((q.x - cx) / wd * 0.09 + fi * 0.3, dn * 0.16 - uTime * 0.012)).g, a = smoothstep(1.0, 0.1, abs(q.x - cx) / wd + (0.5 - n) * 0.9) * smoothstep(0.0, 0.12, dn);
    col = mix(col, rc * (0.75 + 0.5 * n), a * 0.72); }
  return col;
}
void main() {
  vec3 d = normalize(vD); float h = max(d.y, 0.0); float sd = max(dot(d, uSunDir), 0.0);
  if (d.y < 0.0) { gl_FragColor = vec4(mix(hazeColor(d), uFogCol * 0.45, smoothstep(0.0, -0.25, d.y)), 1.0); return; } // below the horizon
  vec3 col = mix(uMid, uZen, smoothstep(0.05, 0.62, h));
  if (uSkyK.y > 0.0) { vec3 g = floor(d * 190.0); vec3 f = fract(d * 190.0) - 0.5; float r = fract(sin(dot(g, vec3(12.9898, 78.233, 37.719))) * 43758.5453); col += vec3(0.8, 0.9, 1.0) * step(0.9965, r) * smoothstep(0.35, 0.05, length(f)) * uSkyK.y * smoothstep(0.35, 1.0, uDusk) * smoothstep(0.05, 0.35, h) * (1.2 + sin(uTime * 3.0 + r * 900.0)); }
  col += uFogSun * (0.30 * pow(sd, 6.0) + 0.55 * pow(sd, 40.0));
  col = moon(col, d);
  // high streaky cloud, lit from below at dusk
  vec2 p = d.xz / (h + 0.16); vec2 w = vec2(uTime * 0.0022, uTime * 0.0009);
  float c1 = texture2D(uNoise, p * vec2(0.055, 0.020) + w).r, c2 = texture2D(uNoise, p * vec2(0.17, 0.055) + w * 2.0 + c1 * 0.12).g, c3 = texture2D(uNoise, p * 0.42 + w * 3.0).g;
  float c = smoothstep(0.47, 0.86, c1 * 0.62 + c2 * 0.30 + c3 * 0.12) * smoothstep(0.02, 0.22, h);
  vec3 cc = mix(uCloud, uFogSun * 1.7, 0.6 * pow(sd, 3.0));
  cc *= 0.72 + 0.5 * c2; col = mix(col, cc, c * 0.72);
  { // low broken cloud, lit through its thin edges
    vec2 q = d.xz / (h + 0.09) * 0.62; vec2 v2 = vec2(uTime * 0.0040, uTime * 0.0016); vec2 sl = normalize(uSunDir.xz + 1e-3) * 0.030;
    float n1 = texture2D(uNoise, q * 0.045 + v2).r, n2 = texture2D(uNoise, q * 0.16 + v2 * 2.2 + n1 * 0.05).g, n3 = texture2D(uNoise, q * 0.55 + v2 * 4.0).g; float dn = n1 * 0.60 + n2 * 0.28 + n3 * 0.12;
    float dl = texture2D(uNoise, (q + sl * 8.0) * 0.045 + v2).r * 0.60 + texture2D(uNoise, (q + sl * 3.0) * 0.16 + v2 * 2.2 + n1 * 0.05).g * 0.28 + n3 * 0.12;
    float th = mix(0.72, 0.36, uCover), m = smoothstep(th, th + 0.17, dn) * smoothstep(0.015, 0.16, h); float lit = clamp(0.42 + (dn - dl) * 5.0 - (dn - th) * 1.7, 0.0, 1.0);
    vec3 dk = mix(uFogCol, uStD, 0.62) * (0.50 + 0.35 * n2), br = mix(uCloud, uFogSun * 1.9, 0.25 + 0.75 * pow(sd, 4.0)); vec3 lc = mix(dk, br, lit * (0.55 + 0.45 * pow(sd, 2.0)));
    lc += uFogSun * pow(sd, 18.0) * (1.0 - m) * 1.2 + uFlashA * vec3(0.55, 0.66, 0.90) * (0.25 + n2); col = mix(col, lc, m * 0.92); }
  col += uFlashA * vec3(0.05, 0.065, 0.10);
  if (uSkyK.x > 0.0 && uDusk > 0.45) { // aurora: three folded curtains
    float az = atan(d.x, d.z), nt = smoothstep(0.45, 0.95, uDusk) * uSkyK.x;
    for (int i = 0; i < 3; i++) { float fi = float(i); float fold = texture2D(uNoise, vec2(az * 0.16 + fi * 0.31 + uTime * 0.0035, 0.13 + fi * 0.27 + uTime * 0.0021)).r;
      float base = 0.10 + fi * 0.085 + (fold - 0.5) * 0.62; float up = h - base; if (up <= 0.0) continue; float ray = texture2D(uNoise, vec2(az * 1.9 + fold * 1.4 + fi, uTime * 0.012 + fi * 0.4)).g;
      float cur = smoothstep(0.0, 0.025, up) * exp(-up * (6.5 - 2.0 * ray)) * (0.25 + 1.25 * ray * ray) * smoothstep(0.30, 0.55, texture2D(uNoise, vec2(az * 0.22 - uTime * 0.004, fi * 0.37 + 0.6)).r);
      col += mix(vec3(0.06, 0.95, 0.52), vec3(0.42, 0.20, 0.95), smoothstep(0.02, 0.34, up)) * cur * nt * (1.9 - 0.45 * fi); }
  }
  // dust banks on the horizon
  float b1 = texture2D(uNoise, vec2(atan(d.x, d.z) * 0.8, 0.2 + uTime * 0.001)).r; float bank = smoothstep(0.02 + 0.20 * b1, 0.0, h - 0.015);
  col = mix(col, hazeColor(d), clamp(bank * 0.8 + exp(-h * 9.0), 0.0, 1.0));
  float disc = smoothstep(0.99955, 0.99982, sd); col += mix(vec3(1.0), uFogSun, 0.7) * disc * 26.0 * uSunI * (1.0 - 0.8 * smoothstep(0.5, 1.0, uCover));
  gl_FragColor = vec4(col, 1.0);
}`,
  });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(100, 4), m);
  mesh.frustumCulled = false; mesh.renderOrder = 3; // opaque, but last: only the pixels nothing else covered
  return mesh;
}

// ───────────────────────── the tide ─────────────────────────
/** A wall of water as tall as a cathedral. One bent sheet for the wave, a second one in front of it for spray and mist. */
function buildTide(scene) {
  const NU = 320, NV = 48, g = new THREE.BufferGeometry(), uv = [], idx = [];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const u = (i / NU) * 2 - 1; uv.push(Math.sign(u) * Math.abs(u) ** 1.5, j / NV); }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i; idx.push(a, a + 1, a + NU + 1, a + 1, a + NU + 2, a + NU + 1); }
  const SEG = 8; g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((uv.length / 2) * 3), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const strips = Array.from({ length: SEG }, (_, k) => { const s = new THREE.BufferGeometry(), id = []; for (const n in g.attributes) s.setAttribute(n, g.attributes[n]); for (let j = 0; j < NV; j++) for (let i = (NU / SEG) * k; i < (NU / SEG) * (k + 1); i++) { const o = (j * NU + i) * 6; for (let q = 0; q < 6; q++) id.push(idx[o + q]); } s.setIndex(id); return s; });
  const U = { uC: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector2(0, 1) }, uNear: { value: 0 }, uFlashS: { value: 0 }, uLavaK: { value: MAP.lava } };
  const make = (veil) => new THREE.ShaderMaterial({ uniforms: { ...G, ...U }, side: THREE.DoubleSide, transparent: veil, depthWrite: !veil, defines: veil ? { VEIL: 1 } : {},
    vertexShader: `varying vec2 vU; varying vec3 vP; varying vec3 vN; varying float vH; uniform sampler2D uNoise; uniform float uTime; uniform vec3 uC; uniform vec2 uDir; uniform float uNear;
float H; vec3 surf(float u, float v) { float n1 = textureLod(uNoise, vec2(u * 1.7 + uTime * 0.0040, uTime * 0.006), 4.0).r, n2 = textureLod(uNoise, vec2(u * 6.5 - uTime * 0.010, v * 0.35 - uTime * 0.03), 3.2).g; n1 = clamp((n1 - 0.5) * 1.35 + 0.5, 0.0, 1.0);
  H = 158.0 * (0.62 + 0.75 * n1); float curl = 0.45 + 0.9 * n2; float z = 74.0 * pow(1.0 - v, 3.2) - 20.0 * sin(3.1416 * v) + curl * 46.0 * smoothstep(0.52, 1.0, v) + (n2 - 0.5) * 16.0 * v; float y = H * (1.0 - pow(1.0 - v, 1.32)) - H * 0.13 * smoothstep(0.90, 1.0, v);
#ifdef VEIL
  z += 9.0 + 16.0 * n2; y = y * 1.10 + 3.0;
#endif
  float x = u * 1250.0 * mix(1.0, 0.40, uNear); z += pow(abs(u), 1.7) * mix(760.0, 980.0, uNear); return uC + vec3(uDir.y * -x + uDir.x * z, y - 7.0, uDir.x * x + uDir.y * z); }
void main() { float u = uv.x, v = uv.y; vec3 w = surf(u, v), du = surf(u + 0.004, v) - w, dv = surf(u, v < 0.5 ? v + 0.02 : v - 0.02) - w; vN = normalize(cross(du, dv)); vU = vec2(u * 11.0, v); vP = w; vH = H; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: `varying vec2 vU; varying vec3 vP; varying vec3 vN; varying float vH; uniform sampler2D uNoise; uniform float uTime; uniform vec3 uStD; uniform vec3 uStL; uniform float uBio; uniform float uFlashS; uniform float uLavaK; uniform float uNear;
${FOG_FN}
void main() {
  vec3 rd = vP - cameraPosition; float dist = length(rd); rd /= dist; float t = uTime, v = vU.y;
  float a1 = texture2D(uNoise, vec2(vU.x * 0.23 + v * 0.10, v * 0.42 - t * 0.050)).r, a2 = texture2D(uNoise, vec2(vU.x * 1.1 - v * 0.2, v * 0.55 - t * 0.085)).g, a3 = texture2D(uNoise, vec2(vU.x * 3.7, v * 1.15 - t * 0.16)).b, a4 = texture2D(uNoise, vec2(vU.x * 6.0 + a1, v * 3.2 - t * 0.21)).g;
#ifdef VEIL
  float a = smoothstep(0.60, 0.80, v) * smoothstep(1.0, 0.74, v) * 0.75 + smoothstep(0.30, 0.0, v) * smoothstep(0.0, 0.04, v); a *= smoothstep(25.0, 130.0, dist); a *= smoothstep(0.44, 0.74, a1 * 0.45 + a2 * 0.35 + a4 * 0.30); vec3 c = mix(hazeColor(rd), vec3(0.86, 0.94, 0.95) * (0.25 + 0.9 * dot(uFogSun, vec3(0.33))), 0.45) * (0.75 + 0.5 * a2);
  c += uLavaK * vec3(0.55, 0.12, 0.06) * smoothstep(0.35, 0.0, v); gl_FragColor = vec4(mix(c, hazeColor(rd), 0.30 * smoothstep(100.0, 1500.0, dist)), a * 0.72);
#else
  if (dist < 26.0 || (v > 0.80 && a4 * 0.55 + a3 * 0.30 + a2 * 0.25 < (v - 0.80) * 4.6)) discard; // the crest tears into spray
  vec3 N = normalize(vN); if (dot(N, rd) > 0.0) N = -N; N = normalize(N + vec3((a2 - 0.5) * 0.9, (a1 - 0.5) * 0.6, (a4 - 0.5) * 0.9) * 0.75);
  float fr = 0.03 + 0.97 * pow(1.0 - max(0.0, -dot(N, rd)), 5.0), back = 0.55 + 0.45 * max(0.0, dot(rd, uSunDir)), thin = smoothstep(0.18, 0.95, v + (a1 - 0.5) * 0.35);
  vec3 c = mix(uStD, uStL * back, thin * (0.55 + 0.7 * a2)); c += uStL * pow(thin, 5.0) * 0.8;
  for (int i = 0; i < 3; i++) { float f = float(i), dr = i == 1 ? -1.0 : 1.0; vec2 q = vec2(mod(vU.x * 1.0 + dr * t * (0.050 + 0.018 * f) + f * 3.7 + 6.0, 12.0) - 6.0, v - 0.40 - 0.10 * f - 0.05 * sin(t * 0.21 + f * 2.0)); q.x *= dr * 1.9; q.y *= 3.0; q.y += 0.03 * sin(q.x * 5.0 + t * 1.2); // something is swimming in it
    float bd = length(q * vec2(1.0, 2.9 + 1.6 * smoothstep(0.0, -0.55, q.x))) - 0.46, tl = max(abs(q.x + 0.60) - 0.07 - abs(q.y) * 0.22, abs(q.y) - 0.20); float sh = smoothstep(0.05, -0.05, min(bd, tl)); c = mix(c, uStD * 0.55, sh * 0.80 * (1.0 - fr)); c += uBio * sh * vec3(0.05, 0.4, 0.6) * smoothstep(0.90, 1.0, a3); }
  c = mix(c, hazeColor(reflect(rd, N)) * 1.1, fr * 0.8); c += uFogSun * pow(max(0.0, dot(reflect(rd, N), uSunDir)), 60.0) * 2.0;
  float foam = smoothstep(0.50, 0.95, a3) * smoothstep(0.42, 0.70, a2) * smoothstep(0.35, 0.60, a4) * (0.20 + 0.55 * v) + smoothstep(0.70, 0.97, v + (a4 - 0.5) * 0.45 + (a1 - 0.5) * 0.25) + smoothstep(0.24, 0.02, v + (a4 - 0.5) * 0.20); foam = clamp(foam, 0.0, 1.0);
  vec3 fc = (vec3(0.80, 0.88, 0.90) * (0.18 + 0.62 * dot(uFogSun, vec3(0.33)) + 0.35 * dot(uFogCol, vec3(0.33)))) * (0.62 + 0.6 * a4) + uBio * vec3(0.02, 0.30, 0.42) * a3; c = mix(c, fc, foam);
  c += uLavaK * vec3(0.9, 0.16, 0.05) * smoothstep(0.30, 0.0, v) * a2; c += uFlashS * vec3(0.30, 0.42, 0.55) * (0.3 + a1);
  gl_FragColor = vec4(mix(c, hazeColor(rd), 0.55 * smoothstep(150.0, 1900.0, dist)), 1.0);
#endif
}` });
  const mw = make(false), mv = make(true), wall = new THREE.Group(), veil = new THREE.Group(); strips.forEach((s) => { for (const [grp, m, o] of [[wall, mw, 2], [veil, mv, 4]]) { const x = new THREE.Mesh(s, m); x.frustumCulled = false; x.renderOrder = o; grp.add(x); } }); scene.add(wall, veil);
  const box = new THREE.Box3(), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), pt = new THREE.Vector3();
  let flashT = 4, flash = 0;
  return {
    wall, veil, flash: 0,
    /** s: road position of the water's edge. */
    update(dt, s, camS, near, camera) {
      const c = clamp(s - 46, -190, LENGTH + 100), extra = Math.min(0, s - 46 + 190); toWorld(c, 0, roadY(clamp(c, 0, LENGTH)), _v); const h = theta(clamp((c + camS) / 2, 0, LENGTH));
      U.uDir.value.set(Math.sin(h), Math.cos(h)); U.uC.value.set(_v.x + Math.sin(h) * extra, _v.y, _v.z + Math.cos(h) * extra); U.uNear.value = near;
      flashT -= dt; if (flashT < 0) { flashT = 3 + Math.random() * 6; flash = 1; } flash *= Math.exp(-dt * 6); this.flash = flash; U.uFlashS.value = MAP.bio ? flash : 0;
      camera.updateMatrixWorld(); fr.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const dx = U.uDir.value.x, dz = U.uDir.value.y, c0 = U.uC.value;
      for (let k = 0; k < SEG; k++) { box.makeEmpty(); for (let i = 0; i <= 4; i++) { const w = ((k + i / 4) / SEG) * 2 - 1, u = Math.sign(w) * Math.abs(w) ** 1.5, x = u * 1250 * lerp(1, 0.4, near), z = Math.abs(u) ** 1.7 * lerp(760, 980, near); for (const y of [-20, 260]) for (const q of [-45, 175]) box.expandByPoint(pt.set(c0.x - dz * x + dx * (z + q), c0.y + y, c0.z + dx * x + dz * (z + q))); } // the same bend as in the shader, with room for the curl
        wall.children[k].visible = veil.children[k].visible = fr.intersectsBox(box); }
    },
  };
}

// ───────────────────────── assemble ─────────────────────────
export function buildWorld(scene, renderer) {
  const ter = buildTerrain(scene);
  const P = new Placer(scene); P.fires = []; P.flares = []; P.pickups = []; P.hooks = []; P.beams = []; P.vents = []; P.jellies = []; P.small = P.small.bind(P);
  populate(P); P.vents.sort((a, b) => a.s - b.s);
  buildCloth(scene, P);
  P.build();
  const lamps = buildLamps(scene, P);
  const storm = buildTide(scene);
  const sky = buildSky(); sky.material.uniforms.uSunI.value = MAP.disc ?? 1; scene.add(sky);

  const life = buildLife(scene, P, simplify, shallow);

  // environment lighting, re-baked from the sky as the light changes
  const pm = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), envSky = buildSky(); envSky.material.uniforms.uSunI.value = 0; envSky.material.vertexShader = envSky.material.vertexShader.replace('p.xyww', 'p'); envScene.add(envSky);
  let env = null;
  const bakeEnv = () => { const t = pm.fromScene(envScene, 0.02, 0.1, 500); scene.environment = t.texture; env?.dispose(); env = t; };

  const sun = new THREE.DirectionalLight(0xffffff, 4); sun.castShadow = true; sun.shadow.mapSize.set(3072, 3072);
  Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 460 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 2.2;
  scene.add(sun, sun.target);

  const L3 = (o, k, t) => o.setRGB(lerp(k[0][0], k[1][0], t), lerp(k[0][1], k[1][1], t), lerp(k[0][2], k[1][2], t)), sandC = new THREE.Color(...MAP.sand), nearC = new THREE.Color(...MAP.near), M = MAP;
  let baked = -9;
  const texel = 150 / 3072;
  return {
    ...P, detail: 1, terrain: ter, storm, sky, sun, lamps,
    /** camS: road position used for streaming; dusk 0..1; near: storm proximity 0..1 */
    update(dt, time, camera, camS, stormS, near, focus, wx = {}) {
      const fogK = wx.fog ?? 1, rn = M.city ? 0 : wx.rain || 0; // rain pulls a lid of cloud over the road (the night map is dark already)
      G.uTime.value = time;
      const dusk = lerp(M.dusk[0], M.dusk[1], smoothstep(2700, 6300, camS)), l = (k) => lerp(k[0], k[1], dusk); G.uDusk.value = dusk;
      const el = lerp(M.el[0], M.el[1], dusk ** 0.8), az = l(M.az);
      G.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
      G.uSand.value.copy(sandC); L3(G.uFogCol.value, M.fog, dusk).lerp(nearC, near * 0.75); L3(G.uFogSun.value, M.fsun, dusk).multiplyScalar(1 - near * 0.6);
      L3(G.uZen.value, M.zen, dusk); L3(G.uMid.value, M.mid, dusk); L3(G.uCloud.value, M.cloud, dusk); L3(G.uStD.value, M.stormD, dusk); L3(G.uStL.value, M.stormL, dusk);
      G.uFogP.value.set(lerp(l(M.dens) * fogK, 0.009, near * near), 0.013, roadY(clamp(camS, 0, LENGTH)) - 3, near);
      L3(sun.color, M.sun, dusk); G.uCover.value = lerp(l(M.cover), 1.1, rn); G.uFogSun.value.multiplyScalar(1 - 0.45 * rn); G.uZen.value.multiplyScalar(1 - 0.4 * rn); G.uMid.value.multiplyScalar(1 - 0.35 * rn); sun.intensity = l(M.int) * (1 - 0.4 * rn) * (1 - near * 0.8); scene.environmentIntensity = l(M.env) * (1 - near * 0.4) + G.uFlashA.value * (M.city ? 7 : 3.5);
      // keep the shadow map locked to texels so shadows do not shimmer
      const f = _v.copy(focus); sun.target.position.set(Math.round(f.x / texel / 8) * texel * 8, Math.round(f.y), Math.round(f.z / texel / 8) * texel * 8);
      sun.position.copy(sun.target.position).addScaledVector(G.uSunDir.value, 230);
      if (Math.abs(dusk - baked) > 0.05) { baked = dusk; bakeEnv(); }
      this.lod.update(camera, camS, this.detail, sun.target.position, G.uSunDir.value);
      for (const c of ter.chunks) c.visible = c.userData.s > camS - 420 && c.userData.s < camS + 2300;
      ter.far.position.x = camera.position.x; ter.far.position.z = camera.position.z;
      life(dt, time, camera, camS, near, this.fx);
      storm.update(dt, stormS, camS, near, camera); G.uTide.value = stormS;
    },
  };
}
