// Shared look: tiling noise texture, sun-scattering height fog, and the two materials almost everything
// uses (props built in Blender, and the terrain).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mulberry32 } from './math.js';
import { MAP } from './maps.js';

// ───────────────────────── tiling noise: R soft fbm, G fine fbm, B cracks/ridges, A grain ─────────────────────────
function makeNoiseTexture(N = 512) {
  const rnd = mulberry32(1234);
  const lattice = (p) => { const a = new Float32Array(p * p); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
  const add = (out, period, amp, ridged) => {
    const L = lattice(period), k = period / N;
    for (let y = 0; y < N; y++) {
      const fy = y * k, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), a = y0 * period, b = ((y0 + 1) % period) * period;
      for (let x = 0; x < N; x++) {
        const fx = x * k, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % period;
        let v = (L[a + x0] * (1 - sx) + L[a + x1] * sx) * (1 - sy) + (L[b + x0] * (1 - sx) + L[b + x1] * sx) * sy;
        if (ridged) v = 1 - Math.abs(v * 2 - 1);
        out[y * N + x] += v * amp;
      }
    }
  };
  const ch = [0, 1, 2, 3].map(() => new Float32Array(N * N));
  [[4, .5], [8, .27], [16, .15], [32, .08], [64, .05]].forEach(([p, a]) => add(ch[0], p, a));
  [[16, .36], [32, .28], [64, .2], [128, .16]].forEach(([p, a]) => add(ch[1], p, a));
  [[6, .45, 1], [13, .3, 1], [32, .18, 1], [64, .1, 1]].forEach(([p, a, r]) => add(ch[2], p, a, r));
  [[128, .5], [256, .5]].forEach(([p, a]) => add(ch[3], p, a));
  const data = new Uint8Array(N * N * 4);
  const mean = [0, 0, 0, 0];
  ch.forEach((c, k) => {
    let lo = 1e9, hi = -1e9;
    for (const v of c) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < c.length; i++) mean[k] += (data[i * 4 + k] = ((c[i] - lo) / (hi - lo)) * 255) / 255 / c.length;
  });
  const t = new THREE.DataTexture(data, N, N); t.userData.mean = mean;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Uniforms shared by every material in the game (same objects, so one write updates all). */
export const G = {
  uNoise: { value: makeNoiseTexture() },
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.3, 0.3, 1).normalize() },
  uFogCol: { value: new THREE.Color(0xc79a6c) },
  uFogSun: { value: new THREE.Color(0xffc27a) },
  uFogP: { value: new THREE.Vector4(0.0011, 0.018, 0.0, 0.0) }, // density, height falloff, base height, storm amount
  uDusk: { value: 0 }, // 0 afternoon … 1 dusk: lamps get stronger
  uSand: { value: new THREE.Color(0xb98a5c) },
  uWind: { value: 1 }, uWet: { value: 0 }, uSheet: { value: 0 }, uFlashA: { value: 0 }, uCover: { value: 0.5 }, // rain on the ground, blown sand, lightning, cloud cover
  // palette of the current map
  uRockT: { value: new THREE.Color(...MAP.rock) }, uSaltC: { value: new THREE.Color(...MAP.salt) }, uDustK: { value: new THREE.Vector2(...MAP.dust) }, uGround: { value: new THREE.Vector2(MAP.lava, MAP.ice) }, uSkyK: { value: new THREE.Vector2(MAP.aurora, MAP.stars) },
  uRockC: { value: new THREE.Color(...MAP.rockC) }, uPool: { value: new THREE.Vector4(...MAP.pool) }, uCaus: { value: MAP.caus }, uBio: { value: MAP.bio }, uTrackC: { value: new THREE.Vector4(...MAP.track) },
  uTide: { value: -400 }, uHero: { value: new THREE.Vector4(0, 0, 0, 0) }, uTrail: { value: new Float32Array(64).fill(999) }, // road position of the returning sea; rider's s, lat, speed, boost; where the wheels have been, every 2 m
  uMoonDir: { value: new THREE.Vector3(-0.42, 0.30, 0.86).normalize() },
  uZen: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uCloud: { value: new THREE.Color() }, uStD: { value: new THREE.Color() }, uStL: { value: new THREE.Color() }, uFlake: { value: new THREE.Color(...(MAP.flake || [1, 1, 1])) },
};

// ───────────────────────── fog: exponential height fog with in-scattered sunlight ─────────────────────────
export const FOG_FN = /* glsl */ `
uniform vec3 uSunDir; uniform vec3 uFogCol; uniform vec3 uFogSun; uniform vec4 uFogP;
vec3 hazeColor(vec3 rd) {
  float s = max(dot(rd, uSunDir), 0.0);
  return mix(uFogCol, uFogSun, 0.18 * s + 0.35 * pow(s, 5.0) + 0.47 * pow(s, 24.0));
}
float hazeAmount(vec3 ro, vec3 rd, float d) {
  float b = uFogP.y;
  float k = rd.y * b;
  float I = abs(k) < 1e-4 ? d : (1.0 - exp(-clamp(k * d, -40.0, 40.0))) / k;
  return 1.0 - exp(-uFogP.x * exp(-(ro.y - uFogP.z) * b) * I);
}
vec3 applyHaze(vec3 col, vec3 wp) {
  vec3 v = wp - cameraPosition; float d = length(v); vec3 rd = v / max(d, 1e-3);
  return mix(col, hazeColor(rd), clamp(hazeAmount(cameraPosition, rd, d), 0.0, 1.0));
}`;
THREE.ShaderChunk.fog_pars_vertex = 'varying vec3 vHazeW;';
THREE.ShaderChunk.fog_vertex = 'vHazeW = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);';
THREE.ShaderChunk.fog_pars_fragment = 'varying vec3 vHazeW;\n' + FOG_FN;
THREE.ShaderChunk.fog_fragment = 'gl_FragColor.rgb = applyHaze(gl_FragColor.rgb, vHazeW);';
// Lights that are off or out of reach (headlamp by day, explosions) cost nothing.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replaceAll('RE_Direct( directLight', 'if ( directLight.visible ) RE_Direct( directLight');
// (The chunks are included by every built-in material, so `patch` only has to supply the uniforms.)

/** Attach shared uniforms + custom code to a built-in material. */
export function patch(mat, key, edit) {
  mat.fog = false;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, G, mat.userData.uniforms || {});
    edit?.(sh);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

const MEAN = `vec4(${G.uNoise.value.userData.mean.map((x) => x.toFixed(4)).join(', ')})`; // what the finest noise averages to from far away
const TRI = /* glsl */ `
uniform sampler2D uNoise; uniform float uTime; uniform float uDusk; uniform vec3 uSand; uniform vec3 uRockT; uniform vec2 uDustK; uniform vec2 uGround; uniform vec3 uSaltC; uniform float uWet; uniform float uSheet; uniform float uCaus; uniform float uTide;
/** Light bent by moving water: bright only where two drifting ridge patterns agree. */
float caustic(vec2 p) { float t = uTime * 0.018; float a = texture2D(uNoise, p * 0.062 + vec2(t, t * 0.7)).b, b = texture2D(uNoise, p * 0.075 + vec2(0.31 - t * 0.8, 0.62 + t * 1.1)).b; float c = smoothstep(0.62, 0.98, min(a, b) * 1.12); return c * c; }
vec4 tri(vec3 p, vec3 n) {
  vec3 w = n * n; w *= w; w /= (w.x + w.y + w.z); w = max(w - 0.02, 0.0); w /= (w.x + w.y + w.z); vec4 c = vec4(0.0); // a flat face needs one read, not three
  if (w.x > 0.0) c += texture2D(uNoise, p.zy) * w.x; if (w.y > 0.0) c += texture2D(uNoise, p.xz) * w.y; if (w.z > 0.0) c += texture2D(uNoise, p.xy) * w.z; return c;
}
/** The same with one look-up, for things far away. */
vec4 one(vec3 p, vec3 n) { vec3 w = abs(n); return texture2D(uNoise, w.x > w.y && w.x > w.z ? p.zy : w.y > w.z ? p.xz : p.xy); }
vec3 bumpN(vec3 vp, vec3 n, float h, float k) {
  vec3 dx = dFdx(vp), dy = dFdy(vp);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - k * g);
}`;

// ───────────────────────── props ─────────────────────────
const propCache = new Map();
/**
 * Material for every Blender-built asset (see blender/kit.py for the vertex attributes).
 * opts: tint (paint colour of a non-instanced mesh), rock (strata look), dust 0..1, sway (cloth/people)
 */
export function propMaterial(opts = {}) {
  const { tint = 0xffffff, rock = false, dust = 0.55, sway = 0, rust = 1, double = false, big = 1, all = false, far = false } = opts;
  const key = JSON.stringify([tint, rock, dust, sway, rust, double, big, all, far]);
  if (propCache.has(key)) return propCache.get(key);
  const m = new THREE.MeshStandardMaterial({ vertexColors: false, side: double ? THREE.DoubleSide : THREE.FrontSide });
  m.userData.uniforms = { uTint: { value: new THREE.Color(tint) }, uPP: { value: new THREE.Vector4(dust, sway, rust, big) }, uFlash: { value: 0 } };
  patch(m, 'prop' + (rock ? 'R' : '') + (sway ? 'S' : '') + (all ? 'A' : '') + (far ? 'F' : ''), (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 color; attribute vec4 _mat;
#ifdef USE_INSTANCING
attribute vec3 aTint;
#endif
uniform vec3 uTint; uniform vec4 uPP; uniform float uTime;
varying vec4 vCol; varying vec4 vMt; varying vec3 vOP; varying vec3 vON; flat varying vec4 vInst; varying vec3 vWN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vCol = color; vMt = _mat; vOP = transformed; vON = normal; vec3 vTint = uTint; float vSeed = 0.0;
vec3 wn = normal;
#ifdef USE_INSTANCING
  vTint *= aTint; vSeed = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.071);
  vOP *= length(instanceMatrix[0].xyz);
  wn = mat3(instanceMatrix) * wn;
#endif
vWN = normalize(mat3(modelMatrix) * wn); vInst = vec4(vTint, vSeed);
if (uPP.y > 0.0) { // people cheering, shrubs in the wind
  float ph = vSeed * 40.0; float k = transformed.y * uPP.y;
  transformed.x += sin(uTime * (3.0 + vSeed * 3.0) + ph) * 0.05 * k;
  transformed.y += abs(sin(uTime * (4.0 + vSeed * 4.0) + ph)) * 0.07 * step(0.99, uPP.y) * step(0.5, vSeed);
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec4 uPP; uniform float uFlash;
varying vec4 vCol; varying vec4 vMt; varying vec3 vOP; varying vec3 vON; flat varying vec4 vInst; varying vec3 vWN;
${TRI}
float gR, gM, gH; vec3 gE;`)
      .replace('#include <color_fragment>', /* glsl */ `
{
  vec3 on = normalize(vON); vec3 vTint = vInst.rgb; float vSeed = vInst.a;
  vec3 op = vOP * uPP.w + vSeed * 7.0;
  float macro = ${far ? 'one(vOP * 0.031 + 0.3, on)' : 'tri(vOP * 0.031 + 0.3, on)'}.r;
  float ao = vCol.a;
  gR = vMt.x; gM = vMt.y; gE = vec3(0.0);
  float fade = smoothstep(90.0, 8.0, length(vHazeW - cameraPosition));
  ${rock ? /* glsl */ `
  vec4 a = tri(vHazeW * 0.045, on), b = tri(vHazeW * 0.21, on), c = ${far ? MEAN : 'tri(vHazeW * 0.9, on)'};
  float y = vHazeW.y + (a.r - 0.5) * 7.0;
  float band = texture2D(uNoise, vec2(0.31, y * 0.035)).r, band2 = texture2D(uNoise, vec2(0.77, y * 0.13)).g;
  vec3 col = vCol.rgb * mix(vec3(0.66, 0.60, 0.58), vec3(1.28, 1.16, 1.0), smoothstep(0.3, 0.72, band));
  col = mix(col, vec3(0.50, 0.33, 0.21), 0.45 * smoothstep(0.62, 0.8, band2));
  col *= 0.70 + 0.35 * b.r + 0.32 * c.g;
  float crack = smoothstep(0.80, 0.95, b.b); col *= 1.0 - 0.38 * crack * fade;
  col *= 1.0 - 0.30 * smoothstep(0.55, 0.85, texture2D(uNoise, vec2(dot(vHazeW.xz, vec2(0.12, 0.09)), y * 0.012)).r) * (1.0 - abs(vWN.y)); // desert varnish
  gH = c.g * 0.09 + b.r * 0.30 - crack * 0.16;
  col *= uRockT; { float sn = smoothstep(0.42, 0.72, vWN.y + (b.r - 0.5) * 0.7) * uDustK.y; col = mix(col, uSand * (0.7 + 0.3 * c.g), sn); }
  gR = 0.93;
  ` : /* glsl */ `
  vec4 a = tri(op * 0.21, on), b = tri(op * 0.85, on), c = ${far ? MEAN : 'tri(op * 4.2, on)'};
  float streak = texture2D(uNoise, vec2((op.x + op.z) * 0.55, op.y * 0.07)).g;
  vec3 col = vCol.rgb;
  float paint = ${all ? '1.0' : 'vMt.z'};
  col = mix(col, col * vTint, paint);
  float metalish = max(paint, smoothstep(0.1, 0.35, gM) * smoothstep(0.35, 0.75, gR));
  // paint fails first in crevices, along streaks and where the large noise says so
  float r = a.r * 0.50 + macro * 0.16 + b.g * 0.34 + (streak - 0.5) * 0.42 * (1.0 - abs(on.y)) + (1.0 - ao) * 0.30;
  float rustM = smoothstep(0.66, 0.78, r) * paint * uPP.z;
  float halo = smoothstep(0.56, 0.70, r) * paint * uPP.z * (1.0 - rustM);
  vec3 rustC = mix(vec3(0.050, 0.150, 0.135), vec3(0.20, 0.46, 0.40), c.g) * (0.6 + 0.7 * b.r); // verdigris
  rustC = mix(rustC, vec3(0.72, 0.68, 0.60) * (0.5 + 0.7 * c.r), smoothstep(0.60, 0.72, c.b) * smoothstep(0.50, 0.65, a.g)); // barnacles
  col = mix(col, col * vec3(0.58, 0.74, 0.70), halo * 0.8);
  col = mix(col, rustC, rustM);
  col *= (0.74 + 0.52 * macro) * mix(1.0, 0.66 + 0.68 * b.r, 0.75) * (0.86 + 0.28 * c.g);
  gR = clamp(mix(gR, 0.95, rustM) + (b.g - 0.5) * 0.30, 0.06, 1.0);
  gM = mix(gM, 0.1, rustM);
  float soft = smoothstep(0.45, 0.95, gR); gH = (c.g * 0.0042 + b.g * 0.006) * (0.12 + soft) - rustM * 0.004;
  // settled dust: upward faces, crevices
  float up = smoothstep(0.35, 0.95, vWN.y + (b.r - 0.5) * 0.5) * 0.75 + (1.0 - ao) * 0.35;
  float du = clamp(up * uPP.x * uDustK.x * (1.0 - vMt.w), 0.0, 0.95);
  col = mix(col, uSand * (0.62 + 0.4 * c.g), du); gR = mix(gR, 0.97, du); gM *= 1.0 - du;
  ${far ? 'if (false)' : 'if (uCaus > 0.01)'} col *= 1.0 + 0.9 * uCaus * caustic(vHazeW.xz + vHazeW.y * 0.6) * smoothstep(-0.1, 0.8, vWN.y) * smoothstep(60.0, 8.0, length(vHazeW - cameraPosition)) * (1.0 - uDusk * 0.7);
  gE = vCol.rgb * vMt.w * vMt.w * (mix(3.0, 11.0, uDusk) * (0.92 + 0.08 * sin(uTime * 11.0 + vSeed * 60.0))) * (vMt.w > 0.9 ? 1.0 : 0.55);
  gE += col * uFlash;
  `}
  { float ws = uWet * (0.55 + 0.45 * smoothstep(-0.2, 0.7, vWN.y)); col *= 1.0 - 0.34 * ws; gR = mix(gR, gR * 0.42, ws * 0.8); }
  diffuseColor.rgb = col * mix(0.50, 1.0, ao);
}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gM;')
      .replace('#include <normal_fragment_maps>', far && !rock ? '' : `normal = bumpN(-vViewPosition, normal, gH, ${rock ? '1.0' : '1.0'} * smoothstep(${rock ? '260.0, 20.0' : '60.0, 4.0'}, length(vViewPosition)));`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gE;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vCol.a; reflectedLight.indirectSpecular *= vCol.a * vCol.a; reflectedLight.directSpecular *= smoothstep(0.0, 0.6, vCol.a);');
  });
  propCache.set(key, m);
  return m;
}

// ───────────────────────── models ─────────────────────────
const files = import.meta.glob('./assets/models/*.glb', { eager: true, query: '?url', import: 'default' });
export const models = {}; // name → { nodeName: { geometry, origin }, lamps: [{ p, r, color }] }

/** Find the lamps of a mesh: clusters of strongly emissive vertices. */
function findLamps(geo, origin) {
  const p = geo.attributes.position, m = geo.attributes._mat, c = geo.attributes.color, out = [];
  for (let i = 0; i < p.count; i++) {
    if (m.getW(i) < 0.7) continue;
    const x = p.getX(i) + origin.x, y = p.getY(i) + origin.y, z = p.getZ(i) + origin.z;
    let hit = out.find((l) => Math.abs(l.x / l.n - x) + Math.abs(l.y / l.n - y) + Math.abs(l.z / l.n - z) < 0.75);
    if (!hit) out.push((hit = { x: 0, y: 0, z: 0, n: 0, red: c.getY(i) < 0.2 }));
    hit.x += x; hit.y += y; hit.z += z; hit.n++;
  }
  return out.map((l) => ({ p: new THREE.Vector3(l.x / l.n, l.y / l.n, l.z / l.n), red: l.red }));
}

export async function loadModels(onProgress) {
  const loader = new GLTFLoader();
  const list = Object.entries(files);
  let done = 0;
  await Promise.all(list.map(async ([path, url]) => {
    const name = path.slice(path.lastIndexOf('/') + 1, -4);
    const g = await loader.loadAsync(url);
    const parts = {}, lamps = [];
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry;
      geo.computeBoundingSphere();
      geo.computeBoundingBox();
      parts[o.name] = { geometry: geo, origin: o.position.clone() };
      lamps.push(...findLamps(geo, o.position));
    });
    models[name] = { parts, geometry: Object.values(parts)[0].geometry, lamps };
    onProgress?.(++done / list.length);
  }));
  return models;
}

export { TRI };
