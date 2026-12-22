// Everything that moves in the air: rain, blown sand and snow, ground mist, twisters, lightning, carrion birds, headlight beams.
import * as THREE from 'three';
import { G, FOG_FN } from './gfx.js';
import { LENGTH, roadY, terrain, theta, toWorld } from './route.js';
import { MAP } from './maps.js';
import { clamp, damp, smoothstep } from './math.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();
export const WIND_DIR = new THREE.Vector2(0.9, 0.43).normalize();

/** The four weather records of a map, blended along the road. */
const EMPTY = { dust: 0, fog: 1, rain: 0, wet: 0, snow: 0, twist: 0, bolt: 0 };
const REC = MAP.weather.map((w) => ({ ...EMPTY, ...w }));
export function weatherAt(s, out = {}) {
  const k = [1700, 3350, 4750]; let i = 0; while (i < 3 && s > k[i]) i++;
  const a = REC[i], prev = REC[Math.max(0, i - 1)], next = REC[Math.min(3, i + 1)];
  const inn = i ? smoothstep(k[i - 1] - 160, k[i - 1] + 160, s) : 1, on = i < 3 ? smoothstep(k[i] - 160, k[i] + 160, s) : 0;
  for (const q in EMPTY) out[q] = q === 'twist' ? a[q] : on > 0 ? a[q] + (next[q] - a[q]) * on : prev[q] + (a[q] - prev[q]) * inn;
  return out;
}

// ───────── streaks: rain, sand, snow (positions live in the vertex shader, wrapped around the camera) ─────────
function streaks(scene, n, box, o) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const s = new Float32Array(n * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random(); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
  const u = { ...G, uBox: { value: new THREE.Vector3(...box) }, uOff: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uShape: { value: new THREE.Vector3(o.w, o.len, o.alpha) }, uBaseY: { value: 0 } };
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, defines: o.low ? { LOW: 1 } : {},
    vertexShader: `attribute vec4 aS; uniform vec3 uBox; uniform vec3 uOff; uniform vec3 uVel; uniform float uAmt; uniform vec3 uShape; uniform float uBaseY; varying float vA; varying vec2 vU; varying vec3 vP;
void main() {
  vec3 p = aS.xyz * uBox + uOff; p = mod(p - cameraPosition + 0.5 * uBox, uBox) - 0.5 * uBox + cameraPosition;
#ifdef LOW
  p.y = uBaseY + 0.05 + aS.y * aS.y * uBox.y + sin(uOff.x * 0.4 + aS.w * 40.0) * 0.12;
#endif
  vec3 a = (viewMatrix * vec4(p, 1.0)).xyz, v = (viewMatrix * vec4(uVel, 0.0)).xyz * uShape.y; float L = length(v); v *= min(1.0, 2.6 / max(L, 0.001));
  vec3 q = a - v * position.y; vec2 sd = normalize(vec2(-v.y, v.x) + 1e-4); float d = -a.z; q.xy += sd * position.x * uShape.x * (0.7 + 0.6 * aS.w) * (1.0 + d * 0.035);
  float ds = length(p - cameraPosition); vA = step(aS.w, uAmt) * smoothstep(1.2, 4.0, d) * smoothstep(0.5 * uBox.x, 0.22 * uBox.x, ds) * uShape.z; vU = vec2(position.x, position.y); vP = p;
  gl_Position = vA > 0.002 ? projectionMatrix * vec4(q, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`,
    fragmentShader: `varying float vA; varying vec2 vU; varying vec3 vP; uniform vec3 uSand; uniform float uFlashA;
${FOG_FN}
void main() { float a = vA * (1.0 - abs(vU.x)) * smoothstep(0.0, 0.25, vU.y) * smoothstep(1.0, 0.6, vU.y); vec3 c = hazeColor(normalize(vP - cameraPosition)); c = ${o.color}; gl_FragColor = vec4(c * a, a * ${o.solid}); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 9; scene.add(mesh);
  return { mesh, u, set(amt, vel, cam, dt, baseY) { mesh.visible = amt > 0.01; if (!mesh.visible) return; u.uAmt.value = amt; u.uOff.value.addScaledVector(vel, dt); for (const k of ['x', 'y', 'z']) u.uOff.value[k] %= u.uBox.value[k] * 64; u.uVel.value.copy(vel).sub(cam); u.uBaseY.value = baseY; } };
}

// ───────── ground mist: soft cards rolling over the road ─────────
function mist(scene, n = 64) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aA', at); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ uniforms: { ...G, uAmt: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aA; varying vec2 vU; varying vec3 vP; varying float vS; void main() { vU = position.xy; vS = aA.w; vec3 d = cameraPosition - aA.xyz; vec2 r = normalize(vec2(d.z, -d.x) + 1e-4); float w = 14.0 + 16.0 * fract(aA.w * 7.3), h = 5.0 + 6.0 * fract(aA.w * 3.7); vec3 p = aA.xyz + vec3(r.x, 0.0, r.y) * position.x * w + vec3(0.0, position.y * h - 1.6, 0.0); vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying vec2 vU; varying vec3 vP; varying float vS; uniform sampler2D uNoise; uniform float uTime; uniform float uAmt; uniform float uFlashA;
${FOG_FN}
void main() { float d = length(vP - cameraPosition); float n = texture2D(uNoise, vec2(vU.x * 0.16 + vS * 5.0 + uTime * 0.012, vU.y * 0.13 + vS * 3.0)).r * 0.65 + texture2D(uNoise, vec2(vU.x * 0.42 - uTime * 0.02, vU.y * 0.3 + vS)).g * 0.35;
  float a = smoothstep(1.0, 0.35, abs(vU.x)) * smoothstep(0.0, 0.22, vU.y) * smoothstep(1.0, 0.25, vU.y) * smoothstep(0.34, 0.74, n); a *= smoothstep(9.0, 38.0, d) * smoothstep(300.0, 170.0, d) * uAmt;
  vec3 c = hazeColor((vP - cameraPosition) / d) * (1.02 + 0.35 * vU.y) + uFlashA * vec3(0.10, 0.12, 0.15); gl_FragColor = vec4(c, a); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 7; scene.add(mesh);
  const it = Array.from({ length: n }, () => ({ s: -999, lat: 0, k: Math.random() }));
  return { mesh, update(dt, camS, amt) {
    m.uniforms.uAmt.value = amt; mesh.visible = amt > 0.01; if (!mesh.visible) return;
    it.forEach((c, i) => { c.lat += dt * 2.2; if (c.s < camS - 14 || c.s > camS + 330 || c.lat > 75) { c.s = c.s < camS - 60 || c.s > camS + 400 ? camS + Math.random() * 320 : camS + 290 + Math.random() * 40; c.lat = -70 + Math.random() * 135; const q = clamp(c.s, 0, LENGTH); c.y = Math.min(terrain(q, c.lat), roadY(q) + 5); } toWorld(clamp(c.s, 0, LENGTH), c.lat, c.y, _v); at.setXYZW(i, _v.x, _v.y, _v.z, c.k); }); at.needsUpdate = true;
  } };
}

// ───────── twisters (their positions belong to the game, see Game.twisters) ─────────
const TW_H = 105;
function twister(scene) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 40, 36, true).translate(0, 0.5, 0), grp = new THREE.Group(), mats = [];
  for (let i = 0; i < 2; i++) {
    const m = new THREE.ShaderMaterial({ uniforms: { ...G, uL: { value: i }, uFade: { value: 0 }, uSeed: { value: Math.random() * 9 } }, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      vertexShader: `uniform float uTime; uniform float uL; uniform float uSeed; varying vec2 vU; varying vec3 vP; varying float vF;
void main() { vU = uv; float h = position.y; float r = mix(1.7, 19.0, pow(h, 1.7)) * (1.0 + uL * 0.35) + uL * 1.2 + 2.6 * exp(-h * 26.0); vec3 p = vec3(position.x * r, h * ${TW_H}.0, position.z * r);
  float t = uTime * 1.1 + uSeed; p.x += sin(h * 5.0 - t) * 6.5 * h + sin(h * 11.0 - t * 1.9) * 1.6 * h; p.z += cos(h * 4.2 - t * 0.9) * 6.5 * h; vec4 w = modelMatrix * vec4(p, 1.0); vP = w.xyz; vF = abs(dot(normalize(vec3(position.x, 0.0, position.z)), normalize(cameraPosition - w.xyz))); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform sampler2D uNoise; uniform float uTime; uniform float uL; uniform float uFade; uniform vec3 uStD; uniform vec3 uStL; uniform vec2 uGround; uniform float uFlashA; varying vec2 vU; varying vec3 vP; varying float vF;
${FOG_FN}
float n0(float h) { return sin(h * 9.0) * 0.05; }
void main() { float h = vU.y; vec2 u = vec2(vU.x * 3.0 - uTime * (0.75 - 0.4 * h) - h * 1.6, h * 2.2 - uTime * 0.16); float n = texture2D(uNoise, u * vec2(0.34, 0.42) + uL * 0.37).r * 0.62 + texture2D(uNoise, u * vec2(1.0, 0.95) + n0(h)).r * 0.26 + texture2D(uNoise, u * vec2(2.0, 2.4)).g * 0.12;
  float a = smoothstep(0.26, 0.66, n + 0.20 * (1.0 - uL)) * smoothstep(0.02, 0.75, vF) * smoothstep(1.0, 0.72, h) * uFade * (uL > 0.5 ? 0.5 : 0.92);
  vec3 c = mix(uStD, uStL, smoothstep(0.35, 0.75, n) * 0.85 + 0.12); if (uGround.x > 0.5) c += vec3(4.6, 1.15, 0.14) * smoothstep(0.52, 0.80, n) * exp(-h * 3.2);
  c += uFlashA * 0.25; vec3 v = vP - cameraPosition; float d = length(v); c = mix(c, hazeColor(v / d), 0.75 * smoothstep(60.0, 900.0, d)); gl_FragColor = vec4(c, a); }` });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5 + i; grp.add(mesh); mats.push(m);
  }
  grp.visible = false; scene.add(grp); return { grp, fade(v) { grp.visible = v > 0.01; for (const m of mats) m.uniforms.uFade.value = v; } };
}

// ───────── lightning ribbons ─────────
class Bolts {
  constructor(scene) {
    this.N = 20; this.list = Array.from({ length: 12 }, () => { const g = new THREE.BufferGeometry(), a = new THREE.BufferAttribute(new Float32Array(this.N * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', a); const ix = []; for (let i = 0; i < this.N - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); g.setIndex(ix); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.frustumCulled = false; m.visible = false; m.renderOrder = 10; scene.add(m); return { m, a, life: 0 }; }); this.i = 0;
  }
  /** Jagged ribbon from a to b. rough: sideways kinks as a share of its length. */
  arc(a, b, w, life, cam, rough = 0.09, k = 1) {
    const L = this.list[this.i]; this.i = (this.i + 1) % this.list.length; const len = a.distanceTo(b); _u.subVectors(b, a); _w.subVectors(cam, a).cross(_u).normalize(); let ox = 0, oy = 0, oz = 0;
    for (let i = 0; i < this.N; i++) { const t = i / (this.N - 1), e = Math.min(1, 4 * t, 4 * (1 - t)), j = () => (Math.random() - 0.5) * len * rough; ox = ox * 0.6 + j(); oy = oy * 0.6 + j() * 0.5; oz = oz * 0.6 + j(); const x = a.x + _u.x * t + ox * e, y = a.y + _u.y * t + oy * e, z = a.z + _u.z * t + oz * e, q = w * (1 - 0.55 * t); L.a.setXYZ(i * 2, x + _w.x * q, y + _w.y * q, z + _w.z * q); L.a.setXYZ(i * 2 + 1, x - _w.x * q, y - _w.y * q, z - _w.z * q); }
    L.a.needsUpdate = true; L.life = L.max = life; L.k = k; L.m.visible = true;
  }
  strike(x, y, z, cam, big = 1) { const top = new THREE.Vector3(x + (Math.random() - 0.5) * 90, y + 230, z + (Math.random() - 0.5) * 90), foot = new THREE.Vector3(x, y, z); const w = 0.5 + foot.distanceTo(cam) * 0.0022; this.arc(top, foot, w * big, 0.34, cam, 0.10, 1.5); for (let i = 0; i < 2; i++) { const t = 0.3 + Math.random() * 0.4, a = top.clone().lerp(foot, t), b = a.clone().add(_v.set((Math.random() - 0.5) * 110, -50 - Math.random() * 50, (Math.random() - 0.5) * 110)); this.arc(a, b, w * 0.45, 0.22, cam, 0.12, 0.8); } }
  update(dt) { for (const L of this.list) if (L.life > 0) { L.life -= dt; const f = Math.max(0, L.life / L.max) * (Math.random() < 0.25 ? 0.4 : 1) * L.k; L.m.material.color.setRGB(5 * f, 8 * f, 14 * f); if (L.life <= 0) L.m.visible = false; } }
}

// ───────── carrion birds ─────────
function birds(scene, n = 18) {
  const g = new THREE.InstancedBufferGeometry(); // body, two wings (x marks how far out a vertex sits, for the flap)
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .5, .09, 0, -.3, -.09, 0, -.3, 0, 0, .22, 1.15, 0, -.05, 0, 0, -.18, 0, 0, .22, -1.15, 0, -.05, 0, 0, -.18, 0, 0, -.25, .16, 0, -.62, -.16, 0, -.62], 3));
  const b = new Float32Array(n * 4); for (let i = 0; i < b.length; i++) b[i] = Math.random(); g.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ uniforms: { ...G, uC: { value: new THREE.Vector3() } }, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aB; uniform vec3 uC; uniform float uTime; varying vec3 vP; void main() { float dir = aB.w > 0.5 ? 1.0 : -1.0, r = 14.0 + aB.x * 46.0, a = aB.y * 6.283 + dir * uTime * (0.16 + 0.12 * aB.z); vec3 c = uC + vec3(cos(a) * r, 24.0 + aB.z * 30.0 + sin(uTime * 0.4 + aB.x * 9.0) * 3.0, sin(a) * r);
  float glide = smoothstep(0.1, 0.6, sin(uTime * 0.5 + aB.x * 20.0)); vec3 p = position * (1.0 + 0.5 * aB.z); p.y += abs(position.x) * (sin(uTime * 7.0 + aB.y * 30.0) * 0.55 * glide + 0.16); vec3 f = vec3(-sin(a), 0.0, cos(a)) * dir, s = vec3(f.z, 0.0, -f.x); vP = c + s * p.x + vec3(0.0, p.y - p.x * 0.3 * dir, 0.0) + f * p.z; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
    fragmentShader: `varying vec3 vP;\n${FOG_FN}\nvoid main() { gl_FragColor = vec4(applyHaze(vec3(0.012, 0.010, 0.010), vP), 1.0); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; scene.add(mesh); let at = 420;
  return { mesh, update(camS) { if (at < camS - 60) at = camS + 380 + Math.random() * 260; if (at > camS + 900) at = camS + 420; toWorld(clamp(at, 0, LENGTH), 26 * Math.sin(at), roadY(clamp(at, 0, LENGTH)), m.uniforms.uC.value); } };
}

// ───────── headlight beams ─────────
let beamG = null, beamM = null;
/** Soft cone of light in the dust, added to a vehicle. */
export function addBeam(parent, x, y, z, len = 15, wide = 2.5, k = 1) {
  beamG ||= new THREE.CylinderGeometry(1, 0.035, 1, 22, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
  beamM ||= new THREE.ShaderMaterial({ uniforms: { ...G }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying float vZ; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main() { vZ = position.z; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalMatrix * vec3(position.xy, -0.1); vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float vZ; varying vec3 vN; varying vec3 vV; varying vec3 vP; uniform float uDusk; uniform float uWet; uniform vec4 uFogP; uniform sampler2D uNoise; uniform float uTime; void main() { float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.4); float n = texture2D(uNoise, vP.xz * 0.05 + vP.y * 0.09 + uTime * 0.05).r; float a = pow(1.0 - vZ, 2.0) * smoothstep(0.0, 0.03, vZ) * e * (0.35 + 1.1 * n) * smoothstep(0.35, 0.9, uDusk) * (0.13 + 0.10 * uWet + 0.4 * uFogP.w); gl_FragColor = vec4(vec3(1.0, 0.80, 0.52) * a, 1.0); }' });
  const m = new THREE.Mesh(beamG, beamM); m.position.set(x, y, z); m.scale.set(wide * k, wide * k * 0.8, len); m.rotation.x = 0.035; m.renderOrder = 6; parent.add(m); return m;
}

export class Weather {
  constructor(scene) {
    this.rain = streaks(scene, 2600, [46, 26, 46], { w: 0.0085, len: 0.022, alpha: 0.6, color: 'c * 1.5 + vec3(0.05, 0.06, 0.07) + uFlashA * vec3(0.5, 0.6, 0.8)', solid: '0.35' });
    this.grit = streaks(scene, 1500, [54, 3.4, 54], { w: 0.010, len: 0.026, alpha: 0.42, color: MAP.lava ? 'c * 1.3 + vec3(0.10, 0.03, 0.01)' : 'mix(c * 1.2, uSand, 0.25) * 1.15', solid: '0.6', low: true });
    this.snow = streaks(scene, 2200, [44, 24, 44], { w: 0.016, len: 0.011, alpha: 0.75, color: 'c * 1.5 + vec3(0.12, 0.14, 0.17)', solid: '0.8' });
    this.mist = mist(scene); this.tw = [twister(scene), twister(scene)]; this.bolts = new Bolts(scene); this.birds = MAP.ice ? null : birds(scene);
    this.now = {}; this.flash = 0; this.far = 3; this.vel = new THREE.Vector3(); this.last = new THREE.Vector3(); this.ev = {}; this.q = 1;
  }
  on(k, f) { this.ev[k] = f; }
  update(dt, time, camera, camS, near, game) {
    const w = weatherAt(clamp(camS, 0, LENGTH), this.now), c = camera.position; if (dt > 0) { _v.subVectors(c, this.last).divideScalar(dt); if (_v.length() > 160) _v.set(0, 0, 0); this.vel.lerp(_v, 1 - Math.exp(-12 * dt)); } this.last.copy(c);
    const gust = 0.72 + 0.28 * Math.sin(time * 0.7) * Math.sin(time * 0.23 + 2), dust = clamp(w.dust * gust + near * 0.9, 0, 1.4), Y = roadY(clamp(camS, 0, LENGTH)); this.gust = gust * w.dust;
    G.uWet.value = damp(G.uWet.value, w.wet, 1.2, dt); G.uSheet.value = dust * (1 - w.wet);
    this.rain.set(w.rain * this.q, _v.set(5 + near * 14, -26, 3), this.vel, dt, Y); this.grit.set(Math.min(1, dust * 0.9) * (1 - w.wet * 0.85) * this.q, _v.set(WIND_DIR.x * (16 + near * 22), 0, WIND_DIR.y * (16 + near * 22)), this.vel, dt, Y); this.snow.set(Math.min(1, w.snow + (MAP.ice ? near : 0)) * this.q, _v.set(7 + w.snow * 9, -4.5, 4), this.vel, dt, Y);
    this.mist.update(dt, camS, clamp((w.fog - 0.55) * 0.34, 0, 0.62)); this.birds?.update(camS);
    // distant lightning: inside the storm behind, and overhead where the weather calls for it
    this.flash *= Math.exp(-dt * (Math.random() < 0.3 ? 2 : 9)); if ((this.far -= dt) < 0) { this.far = w.bolt ? 1.6 + Math.random() * 4.5 / w.bolt : 5 + Math.random() * 9; if (w.bolt || near > 0.25) { const s = clamp(camS + 160 + Math.random() * 600, 0, LENGTH), l = (Math.random() < 0.5 ? -1 : 1) * (70 + Math.random() * 260); toWorld(s, l, terrain(clamp(s, 0, LENGTH), clamp(l, -200, 200)), _w); this.bolts.strike(_w.x, _w.y, _w.z, c, 1); const d = _w.distanceTo(c); this.flash = Math.max(this.flash, clamp(1.15 - d / 700, 0.25, 0.9)); this.ev.bolt?.(d); } }
    G.uFlashA.value = this.flash; this.bolts.update(dt);
    this.tw.forEach((t, i) => { const g = game.twisters[i]; if (!g || !g.on) return t.fade(0); toWorld(clamp(g.s, 0, LENGTH), g.lat, terrain(clamp(g.s, 0, LENGTH), clamp(g.lat, -150, 150)) - 1, t.grp.position); t.fade(clamp(g.life * 0.6, 0, 1) * smoothstep(0, 1.5, g.age)); });
  }
}
