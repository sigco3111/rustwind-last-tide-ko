// Particles (dust, smoke, fire, sparks) in one draw call, flying wreckage, and the rider's scarf.
import * as THREE from 'three';
import { G, FOG_FN, models, patch, propMaterial } from './gfx.js';

const MAX = 2600;
const DUST = 0, SMOKE = 1, FIRE = 2, SPARK = 3, FLAKE = 4; // 5 = water spray


export class Particles {
  constructor(scene) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); // xyz size
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); // kind life01 alpha seed
    this.c = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage); // velocity (sparks stretch)
    g.setAttribute('aA', this.a); g.setAttribute('aB', this.b); g.setAttribute('aC', this.c);
    const m = new THREE.ShaderMaterial({
      uniforms: G, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 aA; attribute vec4 aB; attribute vec3 aC; varying vec2 vU; flat varying vec4 vB; flat varying vec4 vK; flat varying vec3 vF; flat varying vec3 vL;
${FOG_FN}
uniform vec3 uSand;
void main() {
  vU = position.xy; vB = aB; vec4 mv = viewMatrix * vec4(aA.xyz, 1.0);
  if (aB.x > 2.5 && aB.x < 3.5) { vec3 v = (viewMatrix * vec4(aC, 0.0)).xyz; vec2 d = normalize(v.xy + 1e-4); mv.xy += d * position.y * aA.w * (1.0 + length(v) * 0.35) + vec2(-d.y, d.x) * position.x * aA.w * 0.35; }
  else { float a = aB.w * 6.283 + aB.y * (aB.w - 0.5) * 1.6; mv.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * aA.w; }
  { vec3 v = aA.xyz - cameraPosition; float dist = length(v); vec3 rd = v / max(dist, 0.01); vF = hazeColor(rd); vL = mix(uFogSun, vF, 0.55); vK = vec4(clamp(hazeAmount(cameraPosition, rd, dist), 0.0, 1.0), smoothstep(0.7, 3.2, dist), smoothstep(1.2, 4.5, dist), 0.0); } // light and haze are the same all over a puff
  gl_Position = projectionMatrix * mv; if (aA.w <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`,
      fragmentShader: `varying vec2 vU; flat varying vec4 vB; flat varying vec4 vK; flat varying vec3 vF; flat varying vec3 vL; uniform sampler2D uNoise; uniform vec3 uSand; uniform vec3 uFlake; uniform float uDusk;
void main() {
  float r = length(vU); if (r > 1.0) discard; float t = vB.y, al = vB.z;
  float n = texture2D(uNoise, vU * 0.21 + vB.w * 7.0).r * 0.6 + texture2D(uNoise, vU * 0.55 + vB.w * 3.0 + t * 0.12).g * 0.4;
  float soft = vK.y;
  if (vB.x < 1.5) {
    float a = smoothstep(1.0, 0.15, r) * smoothstep(0.26, 0.72, n + (1.0 - r) * 0.28) * al * soft;
    vec3 lit = vL; float top = 0.62 + 0.38 * vU.y;
    vec3 c = vB.x < 0.5 ? mix(uSand * lit * 1.05, lit * 0.62, 0.45) * (0.58 + 0.62 * n) * top : mix(vec3(0.035, 0.028, 0.026), lit * 0.33, smoothstep(0.1, 0.9, t) * 0.8 + 0.1 * n) * (0.6 + 0.7 * n) * top;
    if (vB.x > 0.5) c += vec3(2.6, 0.62, 0.10) * smoothstep(0.30, 0.0, t) * smoothstep(0.45, 0.8, n);
    c = mix(c, vF, vK.x); gl_FragColor = vec4(c * a, a);
  } else if (vB.x < 2.5) {
    float f = smoothstep(1.0, 0.0, r + (0.62 - n) * 1.25 + t * 0.55); vec3 c = mix(vec3(1.9, 0.28, 0.03), vec3(5.2, 2.6, 0.75), smoothstep(0.15, 0.75, f)) * f * al * soft;
    gl_FragColor = vec4(c, f * 0.28 * al * soft);
  } else if (vB.x > 4.5) { float f = smoothstep(1.0, 0.1, r) * smoothstep(0.30, 0.75, n + 0.15) * al * soft; vec3 c = vF * 1.35 + 0.02; gl_FragColor = vec4(c * f, f * 0.8);
  } else if (vB.x > 3.5) { float f = smoothstep(1.0, 0.2, r) * al * vK.z; gl_FragColor = vec4(uFlake * f * (0.7 + 0.6 * sin(t * 40.0 + vB.w * 60.0) * step(2.0, uFlake.r)), 0.0);
  } else { float f = smoothstep(1.0, 0.1, abs(vU.x)) * smoothstep(1.0, 0.3, abs(vU.y)); gl_FragColor = vec4(mix(vec3(9.0, 4.2, 1.2), vec3(4.0, 0.7, 0.1), t) * f * al, 0.0); }
}`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; g.instanceCount = MAX; scene.add(this.mesh);
    this.p = Array.from({ length: MAX }, () => ({ life: 0 })); this.i = 0;
  }
  spawn(kind, x, y, z, vx, vy, vz, size, grow, life, alpha, drag = 1.2, grav = 0) {
    const p = this.p[this.i]; this.i = (this.i + 1) % MAX;
    p.k = kind; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s = size; p.g = grow; p.life = p.max = life; p.al = alpha; p.d = drag; p.gr = grav; p.seed = Math.random();
  }
  update(dt) {
    const A = this.a.array, B = this.b.array, C = this.c.array;
    for (let i = 0; i < MAX; i++) {
      const p = this.p[i];
      if (p.life <= 0) { A[i * 4 + 3] = 0; continue; }
      p.life -= dt; const t = 1 - p.life / p.max, k = Math.exp(-p.d * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.gr * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.s += p.g * dt;
      A[i * 4] = p.x; A[i * 4 + 1] = p.y; A[i * 4 + 2] = p.z; A[i * 4 + 3] = p.life > 0 ? p.s : 0;
      const fade = p.k === SPARK ? 1 - t : p.k === FLAKE ? Math.min(1, t * 6, (1 - t) * 4) : Math.min(1, t * 9) * (1 - t) ** (p.k === FIRE ? 0.8 : 1.3);
      B[i * 4] = p.k; B[i * 4 + 1] = t; B[i * 4 + 2] = p.al * fade; B[i * 4 + 3] = p.seed;
      C[i * 3] = p.vx; C[i * 3 + 1] = p.vy; C[i * 3 + 2] = p.vz;
    }
    this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true;
  }
  clear() { for (const p of this.p) p.life = 0; }
  // ── recipes ──
  dust(x, y, z, vx, vz, k) { const j = () => Math.random() - 0.5; this.spawn(DUST, x + j() * 0.3, y + 0.15, z + j() * 0.3, vx * 0.28 + j() * 2.4, 0.7 + Math.random() * 1.6 * k, vz * 0.28 + j() * 2.4, 0.3 + 0.35 * k, 2.4 + 2.6 * k, 0.9 + Math.random() * 1.1 * k, 0.34 * k + 0.07, 1.6, -0.15); }
  smoke(x, y, z, k = 1) { const j = () => Math.random() - 0.5; this.spawn(SMOKE, x + j() * 0.4, y, z + j() * 0.4, j() * 1.5, 2.2 + Math.random() * 2, j() * 1.5, 0.5 * k, 2.2 * k, 1.4 + Math.random() * 1.4, 0.55, 0.7, -0.6); }
  fire(x, y, z, k = 1) { const j = () => Math.random() - 0.5; this.spawn(FIRE, x + j() * 0.5 * k, y, z + j() * 0.5 * k, j() * 1.2, 2.5 + Math.random() * 2.5, j() * 1.2, 0.5 * k, 0.5 * k, 0.35 + Math.random() * 0.35, 1, 0.6, -2); }
  sparks(x, y, z, vx, vy, vz, n = 12, sp = 7) { for (let i = 0; i < n; i++) { const j = () => (Math.random() - 0.5) * 2 * sp; this.spawn(SPARK, x, y, z, vx * 0.6 + j(), vy + Math.random() * sp * 0.8, vz * 0.6 + j(), 0.035 + Math.random() * 0.03, 0, 0.25 + Math.random() * 0.6, 1, 0.8, 12); } }
  explode(x, y, z, vx, vz, k = 1) {
    const j = () => Math.random() - 0.5;
    for (let i = 0; i < 26 * k; i++) this.spawn(FIRE, x + j() * 2, y + 0.5 + Math.random(), z + j() * 2, vx * 0.5 + j() * 15, 2 + Math.random() * 9, vz * 0.5 + j() * 15, 1.0 * k + Math.random(), 4.5 * k, 0.45 + Math.random() * 0.6, 1, 2.4, -1);
    for (let i = 0; i < 24 * k; i++) this.spawn(SMOKE, x + j() * 2, y + 1 + Math.random() * 2, z + j() * 2, vx * 0.35 + j() * 10, 3 + Math.random() * 8, vz * 0.35 + j() * 10, 1.4 * k, 3.4 * k, 1.8 + Math.random() * 2.2, 0.75, 1.5, -0.8);
    for (let i = 0; i < 16 * k; i++) this.spawn(DUST, x + j() * 3, y + 0.3, z + j() * 3, vx * 0.2 + j() * 22, 1 + Math.random() * 2, vz * 0.2 + j() * 22, 1.2, 5, 1.2 + Math.random(), 0.42, 2.4, 0);
    this.sparks(x, y + 1, z, vx, 4, vz, 34 * k, 15);
  }
}

/** What comes off in a crash: carapace chips, copper plates, bones, plus loose wheels. */
export class Debris {
  constructor(scene) {
    this.sets = [
      { mesh: this._inst(scene, new THREE.IcosahedronGeometry(0.17, 1).scale(1, 0.22, 0.72), 60, [0xe2d6c0, 0xb8351f, 0x4d8a7c, 0xc39544, 0xe2d6c0, 0x2f5a66]), n: 60, i: 0, list: [], r: 0.1 },
      { mesh: this._inst(scene, new THREE.CapsuleGeometry(0.022, 0.42, 2, 6), 40, [0xe8dfca, 0xc39544]), n: 40, i: 0, list: [], r: 0.06 },
    ];
    const w = models.crab.parts.wheel; this.wheels = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(w.geometry, propMaterial({ tint: 0xffffff, dust: 0.3 })); m.castShadow = true; m.visible = false; scene.add(m); return { m, life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), a: 0, yaw: 0 }; }); this.wi = 0;
    for (const s of this.sets) for (let k = 0; k < s.n; k++) s.list.push({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), w: new THREE.Vector3(), e: new THREE.Euler() });
  }
  _inst(scene, g, n, c) { const m = new THREE.InstancedMesh(g, patch(new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.15 }), 'debris'), n), k = new THREE.Color(); for (let i = 0; i < n; i++) m.setColorAt(i, k.set(c[i % c.length])); m.frustumCulled = false; m.castShadow = true; scene.add(m); return m; }
  burst(x, y, z, vx, vz, n, pow = 8) {
    for (let i = 0; i < n; i++) {
      const s = this.sets[i % 3 ? 0 : 1], d = s.list[s.i]; s.i = (s.i + 1) % s.n; const j = () => (Math.random() - 0.5) * 2;
      d.life = 3.5; d.p.set(x + j() * 0.6, y + 0.4 + Math.random(), z + j() * 0.6); d.v.set(vx * 0.7 + j() * pow, 2 + Math.random() * pow, vz * 0.7 + j() * pow); d.w.set(j() * 14, j() * 14, j() * 14); d.k = 0.5 + Math.random() * 1.1;
    }
  }
  wheel(x, y, z, vx, vz, yaw) { const w = this.wheels[this.wi]; this.wi = (this.wi + 1) % this.wheels.length; w.life = 5; w.p.set(x, y + 0.6, z); w.v.set(vx * 0.9 + (Math.random() - 0.5) * 9, 4 + Math.random() * 6, vz * 0.9 + (Math.random() - 0.5) * 9); w.yaw = yaw + (Math.random() - 0.5); w.m.visible = true; }
  update(dt, groundY) {
    for (const s of this.sets) {
      s.list.forEach((d, i) => {
        if (d.life <= 0) { _m.makeScale(0, 0, 0); s.mesh.setMatrixAt(i, _m); return; }
        d.life -= dt; d.v.y -= 20 * dt; d.p.addScaledVector(d.v, dt); d.e.x += d.w.x * dt; d.e.y += d.w.y * dt; d.e.z += d.w.z * dt;
        if (d.p.y < groundY + s.r) { d.p.y = groundY + s.r; d.v.y *= -0.35; d.v.x *= 0.6; d.v.z *= 0.6; d.w.multiplyScalar(0.5); }
        const k = d.k * Math.min(1, d.life * 2); s.mesh.setMatrixAt(i, _m.compose(d.p, _q.setFromEuler(d.e), _s.set(k, k, k)));
      }); s.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const w of this.wheels) if (w.life > 0) {
      w.life -= dt; w.v.y -= 20 * dt; w.p.addScaledVector(w.v, dt); if (w.p.y < groundY + 0.44) { w.p.y = groundY + 0.44; w.v.y *= -0.55; w.v.x *= 0.96; w.v.z *= 0.96; }
      w.a += Math.hypot(w.v.x, w.v.z) * dt / 0.44; w.m.position.copy(w.p); w.m.rotation.set(w.a, w.yaw, 0, 'YXZ'); if (w.life <= 0) w.m.visible = false;
    }
  }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();

/** Two-tailed scarf streaming from the rider's neck (verlet ribbon). */
/** A string of signal flags flying from the helmet: one rope, seven small flags that spell nothing in particular. */
export class Scarf {
  constructor(scene) {
    this.N = 15; this.p = Array.from({ length: this.N }, () => new THREE.Vector3()); this.o = this.p.map(() => new THREE.Vector3());
    const F = (this.F = 7), V = this.N * 2 + F * 9, col = new Float32Array(V * 3).fill(0.75), idx = [], c = new THREE.Color(), w = new THREE.Color(0xf4ead0);
    for (let i = 0; i < this.N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    for (let f = 0; f < F; f++) { // 3 x 3 points per flag, two colours split by column, row or centre
      const b = this.N * 2 + f * 9; c.set([0xc8301c, 0x1b5f8c, 0xe6ac1e, 0xc8301c, 0x12242c, 0x1b5f8c, 0xe6ac1e][f]); for (let q = 0; q < 9; q++) (f % 3 === 0 ? q % 3 === 2 : f % 3 === 1 ? q === 4 : q > 5) ? w.toArray(col, (b + q) * 3) : c.toArray(col, (b + q) * 3);
      for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { const k = b + y * 3 + x; idx.push(k, k + 1, k + 3, k + 1, k + 4, k + 3); }
    }
    this.g = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array(V * 3), 3).setUsage(THREE.DynamicDrawUsage); this.g.setAttribute('position', this.pos); this.g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(V * 3), 3)); this.g.setAttribute('color', new THREE.BufferAttribute(col, 3)); this.g.setIndex(idx);
    this.mesh = new THREE.Mesh(this.g, patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 'scarf')); this.mesh.frustumCulled = false; this.mesh.castShadow = true; scene.add(this.mesh); this.fresh = true;
  }
  update(dt, anchor, right, vel, time, wind = null) {
    const seg = 0.105, P = this.p, O = this.o, sp = vel.length(); dt = Math.min(dt, 1 / 30);
    if (this.fresh) P.forEach((p, i) => { p.copy(anchor).addScaledVector(vel, -0.002 * i); O[i].copy(p); });
    for (let i = 1; i < this.N; i++) { // dragged towards still air, held by the rope
      const p = P[i], o = O[i], vx = p.x - o.x, vy = p.y - o.y, vz = p.z - o.z; o.copy(p); const f = Math.sin(time * 15 - i * 0.8) * 0.5 + Math.sin(time * 27 - i * 0.55) * 0.22, w = 0.30;
      if (wind) { const g = 0.75 + 0.35 * Math.sin(time * 1.7 + i * 0.2); p.x += wind.x * dt * w * g; p.y += wind.y * dt * w * g; p.z += wind.z * dt * w * g; }
      p.x += vx * (1 - w) + right.x * f * sp * 0.0017; p.y += vy * (1 - w) - 5 * dt * dt + Math.sin(time * 10 - i * 0.8) * sp * 0.0008 + sp * 0.00022; p.z += vz * (1 - w) + right.z * f * sp * 0.0017;
    }
    P[0].copy(anchor); O[0].copy(anchor); for (let it = 0; it < 6; it++) for (let i = 1; i < this.N; i++) { const p = P[i], q = P[i - 1]; _q3.subVectors(p, q); const L = _q3.length() || 1e-4; if (L > seg) p.copy(q).addScaledVector(_q3, seg / L); }
    for (let i = 0; i < this.N; i++) { const p = P[i]; this.pos.setXYZ(i * 2, p.x, p.y + 0.006, p.z); this.pos.setXYZ(i * 2 + 1, p.x, p.y - 0.006, p.z); }
    for (let f = 0; f < this.F; f++) { const a = P[1 + f * 2], b = P[2 + f * 2], sz = 0.185 - f * 0.010, base = this.N * 2 + f * 9; _q3.subVectors(b, a).normalize();
      for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) { const d = y / 2, fl = Math.sin(time * 19 - f * 1.3 - y * 1.1 + x * 0.5) * 0.045 * d * Math.min(1, sp / 14 + 0.3), back = d * d * Math.min(0.09, sp * 0.0018); this.pos.setXYZ(base + y * 3 + x, a.x + _q3.x * (x * 0.0525 + back) + right.x * fl, a.y + _q3.y * x * 0.0525 - d * sz, a.z + _q3.z * (x * 0.0525 + back) + right.z * fl); } }
    this.fresh = false; this.pos.needsUpdate = true; this.g.computeVertexNormals();
  }
}
const _q3 = new THREE.Vector3(), _u = new THREE.Vector3();
