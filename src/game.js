// Simulation in road space: the player's bike, the Drowned, the leviathan, hazards, pickups and the tide.
// Older names stay in the code: fuel = air, scrap = pearls, storm = tide, fury = the light, bike / buggy / hauler = lamprey / crab / leviathan.
// Conventions: s forward, lat to the right, yaw + = left. psi = heading relative to the road.
import * as THREE from 'three';
import { G, models, propMaterial } from './gfx.js';
import { FINISH, LENGTH, RAMPS, curv, height, limitAt, terrain, theta, toWorld, typeAt, zoneAt } from './route.js';
import { MAP, ORDER, mapId } from './maps.js';
import { BIKES, GEAR, WEAPONS } from './garage.js';
import { Combat } from './combat.js';
import { addBeam } from './weather.js';
import { clamp, damp, lerp, smoothstep } from './math.js';
import { hideItem } from './world.js';
import { simplify } from './lod.js';

const GRAV = 21, TIER = ORDER.indexOf(mapId); // later roads bring more raiders, more of them armed
const BOSS_HP = 9;
export const LEVELS = {
  easy: { storm: 37, band: 340, dmg: 0.6, foes: 0.65, fuel: 0.8, foeHp: 1 },
  normal: { storm: 43, band: 250, dmg: 1, foes: 1, fuel: 1, foeHp: 1 },
  hard: { storm: 47, band: 190, dmg: 1.35, foes: 1.4, fuel: 1.15, foeHp: 1.5 },
};

// ───────────────────────── visuals ─────────────────────────
export class Rig {
  /** kind: 'hero' | 'bike' | 'buggy' | 'hauler' */
  constructor(scene, kind, tint, dust = 0.4, bike = null, gear = [], arms = []) {
    this.kind = kind; this.scene = scene; this.root = new THREE.Group(); this.tip = new THREE.Group(); this.root.add(this.tip); scene.add(this.root);
    this.mats = [];
    const mesh = (geo, t = tint, d = dust) => { const m = propMaterial({ tint: t, dust: d, rust: kind === 'hero' ? 0.55 : 1, big: kind === 'hauler' ? 0.6 : 1 }); const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; this.mats.push(m); return o; };
    const slim = (g) => (kind === 'hero' ? g : simplify('v:' + kind + ':' + g.id, g, kind === 'bike' ? 0.34 : 0.55)); // raiders are never seen as close as the player
    const put = (p, parent = this.tip, t, d) => { const o = mesh(slim(p.geometry), t, d); o.position.copy(p.origin).sub(parent.userData.o || _z); o.userData.o = p.origin; parent.add(o); return o; };
    this.wheels = [];
    if (kind === 'hero' || kind === 'bike') {
      const b = models[kind === 'hero' ? bike.model : 'lamprey'].parts, r = models[kind === 'hero' ? 'courier' : 'drowned'].parts;
      this.body = put(b.body); this.fork = put(b.fork);
      this.wf = put(b.wheel_f, this.fork, 0xffffff); this.wr = put(b.wheel_r, this.tip, 0xffffff);
      this.rider = put(r.rider, this.tip, 0xffffff, 0.12); this.legL = put(r.leg_l, this.tip, 0xffffff, 0.12); this.legR = put(r.leg_r, this.tip, 0xffffff, 0.12);
      this.R = b.wheel_r.origin.y; this.F = b.wheel_f.origin.z; this.B = b.wheel_r.origin.z;
      for (const id of gear) {
        const g = models[GEAR[id].model].parts, p = Object.values(g)[0];
        if (id === 'magnet') put(p, this.fork, 0xffffff, 0.15);
        else if (id === 'blades') { this.blades = new THREE.Group(); this.blades.position.set(0, b.wheel_r.origin.y, b.wheel_r.origin.z); this.tip.add(this.blades); const m = mesh(p.geometry, 0xffffff, 0.1); m.position.set(0, -0.36, 0.76); this.blades.add(m); }
        else put(p, this.tip, 0xffffff, 0.15);
      }
      this.guns = {}; for (const id of arms) { const o = put(Object.values(models[WEAPONS[id].model].parts)[0], this.tip, 0x8a8a74, 0.2); o.visible = !!WEAPONS[id].core; this.guns[id] = o; }
      if (kind === 'bike') { this.gun = put(Object.values(models.w_shell.parts)[0], this.tip, 0xffffff, 0.3); this.gun.visible = false; }
      if (kind === 'hero') { this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0x59ffe0, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending })); this.glow.renderOrder = 6; this.glow.position.set(0, 1.17, -0.60); this.tip.add(this.glow); }
      this.beam = addBeam(this.tip, 0, 0.92, 0.72, kind === 'hero' ? 17 : 12, kind === 'hero' ? 2.7 : 2, 1);
    } else {
      const m = models[kind === 'buggy' ? 'crab' : 'leviathan'].parts; this.body = put(m.body);
      const pos = kind === 'buggy' ? [[0.80, 1.02], [-0.80, 1.02], [0.84, -1.12], [-0.84, -1.12]] : [[0.98, 4.9], [-0.98, 4.9], [0.98, 0.2], [-0.98, 0.2], [0.98, -3.6], [-0.98, -3.6], [0.98, -5.0], [-0.98, -5.0]];
      for (const [x, z] of pos) { const w = mesh(m.wheel.geometry, 0xffffff); w.position.set(x, m.wheel.origin.y, z); this.tip.add(w); this.wheels.push(w); }
      this.R = m.wheel.origin.y; this.F = pos[0][1]; this.B = pos[pos.length - 1][1];
      if (kind === 'buggy') { this.gun = mesh(slim(Object.values(models.w_shoal.parts)[0].geometry), 0x6a5a48); this.gun.position.copy(Object.values(models.w_shoal.parts)[0].origin); this.gun.position.add(new THREE.Vector3(-0.33, 0.75, -1.1)); this.gun.visible = false; this.tip.add(this.gun); }
      const x = kind === 'buggy' ? 0.36 : 0.8, y = kind === 'buggy' ? 0.74 : 1.02, z = kind === 'buggy' ? 1.47 : 7.03; for (const sd of [-1, 1]) addBeam(this.tip, x * sd, y, z, kind === 'buggy' ? 12 : 18, 2.2, 1);
    }
    this.spin = 0; this.lean = 0; this.pitch = 0; this.bob = 0; this.kick = 0; this.kickSide = 1;
  }
  dispose() { this.scene.remove(this.root); }
  set visible(v) { this.root.visible = v; }
  pose(dt, o) { // o: s lat y psi v lean pitch steer
    toWorld(o.s, o.lat, o.y, this.root.position); this.root.rotation.y = theta(o.s) + o.psi;
    this.lean = damp(this.lean, o.lean || 0, 11, dt); this.pitch = o.pitch || 0;
    this.tip.rotation.set(-this.pitch, 0, -this.lean, 'XYZ'); this.spin += (o.v * dt) / this.R;
    if (this.fork) {
      this.wf.rotation.x = this.wr.rotation.x = this.spin; if (this.blades) this.blades.rotation.x = this.spin; this.fork.rotation.y = damp(this.fork.rotation.y, -(o.steer || 0) * 0.16, 12, dt);
      this.rider.rotation.z = this.lean * 0.16; this.rider.rotation.x = damp(this.rider.rotation.x, clamp((o.acc || 0) * -0.004 + (o.tuck || 0) * 0.10, -0.12, 0.16), 6, dt);
      this.kick = Math.max(0, this.kick - dt / 0.42); const k = Math.sin(Math.min(1, (1 - this.kick) * 1.0) * Math.PI) * (this.kick > 0 ? 1 : 0);
      this.legL.rotation.z = this.kickSide > 0 ? k * 1.35 : 0; this.legR.rotation.z = this.kickSide < 0 ? -k * 1.35 : 0; this.legL.rotation.x = this.legR.rotation.x = 0;
      (this.kickSide > 0 ? this.legL : this.legR).rotation.x = -k * 0.35;
    } else this.wheels.forEach((w, i) => { w.rotation.set(this.spin, i < 2 ? -(o.steer || 0) * 0.3 : 0, 0, 'YXZ'); });
  }
}
let _gt = null; const glowTex = () => { if (_gt) return _gt; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.25, '#fff8'); g.addColorStop(1, '#0000'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return (_gt = new THREE.CanvasTexture(c)); };
const _z = new THREE.Vector3(), _p = new THREE.Vector3(), _d = new THREE.Vector3();

/** Surface pitch under a wheelbase. */
const slope = (s, lat, f, b) => Math.atan2(height(s + f, lat) - height(s + b, lat), f - b);

// ───────────────────────── the ride ─────────────────────────
export class Game {
  constructor(scene, world, fx, debris) {
    this.scene = scene; this.world = world; this.fx = fx; this.debris = debris; this.ev = {};
    this.arms = ['scatter']; this.gun = 'scatter'; this.setBike(BIKES.pilotfish, []);
    this.combat = new Combat(this, scene); this.twisters = this.combat.twisters; this.meteors = this.combat.marks;
    this.pool = { bike: Array.from({ length: 6 }, (_, i) => new Rig(scene, 'bike', [0x8fa39c, 0xb0a284, 0x7d93a8, 0xa88f8a, 0x93a08a, 0x9a8fa8][i])), buggy: Array.from({ length: 4 }, (_, i) => new Rig(scene, 'buggy', [0xb0563c, 0xa88f5a, 0x5f7f92, 0x8a5a7a][i])) };
    this.haulRig = new Rig(scene, 'hauler', MAP.boss.tint, 0.45);
    const bg = models.navalmine.geometry.clone(); bg.center(); bg.computeBoundingSphere(); bg.scale(...Array(3).fill(0.52 / bg.boundingSphere.radius)); this.rolling = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(bg, propMaterial({ tint: 0xffffff, dust: 0.1 })); m.castShadow = true; m.visible = false; const g = new THREE.Group(); g.add(m); scene.add(g); return { g, m, on: false }; });
    this.hidden = []; this.level = LEVELS.normal; this.reset();
  }
  /** Swap the player's machine and its bolt-ons (garage). */
  setBike(bike, gear, arms = this.arms) {
    this.rig?.dispose(); this.bike = bike; this.gear = new Set(gear); this.arms = arms.filter((a) => !WEAPONS[a].core); this.rig = new Rig(this.scene, 'hero', bike.tint, 0.3, bike, gear, [...new Set(['harpoon', ...arms])]); this.guns = this.arms.filter((a) => !WEAPONS[a].heavy); if (!this.guns.length) this.guns = ['scatter']; this.setGun(this.guns.includes(this.gun) ? this.gun : this.guns[0]);
    this.cap = this.gear.has('tank') ? 150 : 100; if (this.p) this.p.fuel = this.cap;
  }
  setGun(id) { this.gun = id; for (const [k, o] of Object.entries(this.rig.guns)) o.visible = k === id || k === 'mines' || k === 'harpoon'; }
  on(k, f) { (this.ev[k] ||= []).push(f); }
  emit(k, a) { for (const f of this.ev[k] || []) f(a); }

  reset(s = 24) {
    this.p = { s, lat: 0, y: height(s, 0), vy: 0, v: 0, psi: 0, phi: 0, steer: 0, lean: 0, pitch: 0, flip: 0, air: 0, airT: 0, grounded: true, hp: 100, fuel: this.cap, flameCd: 0, flameT: 0, boost: false, drift: false, driftT: 0, driftC: 0, free: 0, wheelie: 0, kick: 0, kickCd: 0, inv: 0, wipe: 0, vlat: 0, acc: 0, rpm: 0.1, gear: 1, tuck: 0 };
    this.storm = s - 235; this.time = 0; this.state = 'idle'; this.score = 0; this.combo = 1; this.comboT = 0; this.kills = 0; this.airBest = 0; this.scrap = 0; this.flips = 0; this.slow = 1; this.slowT = 0; this.zone = 0; this.nextWave = Math.max(420, s + 160); this.elite = null; this.eliteDone = s > 3500; this.wipes = 0; this.shots = 0; this.bounty = 0; this.slowK = 1; this.combat?.reset(); this.foes?.forEach((f) => (f.rig.visible = false)); this.foes = []; this.haul = null; this.haulDone = false; this.oi = 0; this.pi = 0;
    for (const r of Object.values(this.pool).flat()) { r.visible = false; r.busy = false; r.tip.rotation.set(0, 0, 0); } this.haulRig.visible = false; for (const b of this.rolling) { b.on = false; b.m.visible = false; }
    for (const o of this.hidden) { o.alive = true; if (o.it) hideItem(o.it, false); } this.hidden = [];
    for (const o of this.world.obstacles) o.passed = false;
    this.rig.lean = 0; this.squat = 0; this.gPrev = undefined; this.upV = 0; this.surgeT = 34; this.surge = 0; this.surf = 0; this.surfT = 0;
  }
  start() { this.state = 'ride'; }
  kill(o) { o.alive = false; this.hidden.push(o); if (o.it) hideItem(o.it); }
  add(points, label, k) { this.comboT = 4.5; const v = Math.round(points * this.combo); this.score += v; this.combat.gain(points); this.emit('score', { v, label, k, combo: this.combo }); this.combo = Math.min(8, this.combo + 0.5); }
  slowmo(k, t) { if (this.slowT > 0 && this.slowK < k) return; this.slowK = this.slow = k; this.slowT = t; }

  hurt(n, why) {
    const p = this.p; if (p.inv > 0 || this.state !== 'ride') return; if (this.combat.furyT > 0) n *= 0.4;
    n *= this.bike.dmg * (this.gear.has('armour') ? 0.66 : 1); p.hp -= n * this.level.dmg; p.inv = 0.35; this.combo = 1; this.emit('hurt', { n, why });
    if (p.hp <= 0) { p.hp = 0; this.fail(why); }
  }
  fail(why) { if (this.state !== 'ride') return; this.state = 'dead'; this.wipeout(true); this.emit('fail', why); }
  wipeout(final = false) {
    const p = this.p; if (p.wipe > 0) return; this.wipes++; p.wipe = final ? 9 : 1.2; p.wipeDir = Math.random() < 0.5 ? -1 : 1; p.boost = false; toWorld(p.s, p.lat, p.y, _p);
    this.fx.sparks(_p.x, _p.y + 0.4, _p.z, 0, 3, 0, 40, 10); this.debris.burst(_p.x, _p.y, _p.z, Math.sin(theta(p.s)) * p.v, Math.cos(theta(p.s)) * p.v, 9, 6); this.emit('wipe', final); this.slowmo(0.4, 0.5);
  }

  step(dt, inp) {
    if (this.state === 'idle') { const p = this.p; p.rpm = damp(p.rpm, 0.10 + inp.throttle * 0.75, 6, dt); return; }
    const p = this.p; this.time += this.state === 'ride' ? dt : 0;
    if ((this.comboT -= dt) < 0) this.combo = 1;
    this.stepPlayer(dt, inp); this.stepHazards(dt); this.stepFoes(dt); this.stepHauler(dt); this.stepRolling(dt); this.combat.step(dt, inp); this.stepFlamer(dt, inp);
    // storm: relentless, but it never falls hopelessly far behind
    const gap = p.s - this.storm; let vs = this.level.storm; if (gap > this.level.band) vs += (gap - this.level.band) * 0.22; if (gap < 34) vs -= 6;
    if (this.state === 'ride' && p.s < FINISH - 500) { this.surgeT -= dt; if (this.surgeT < 0) { this.surgeT = 30 + Math.random() * 16; this.surge = 6; this.emit('surge'); } if ((this.surge -= dt) > 0 && gap > 60) vs += 15; } // the moon lets go in lurches
    this.stepSurf(dt, gap);
    if (this.state === 'ride' || this.state === 'dead') this.storm += vs * dt * (this.time < 4 ? 0.5 : 1);
    if (gap < 0 && this.state === 'ride') { p.hp -= 16 * dt; if (p.hp <= 0) { p.hp = 0; this.fail('storm'); } }
    const z = zoneAt(p.s); if (z !== this.zone) { this.zone = z; if (this.state === 'ride') { this.emit('zone', z); this.add(500, 'zone'); this.p.hp = Math.min(100, this.p.hp + 25); } }
    if (p.s > FINISH && this.state === 'ride') { this.state = 'won'; this.emit('win'); }
  }

  /** Riding right in front of the wave: it carries you, charges the light and pays by the second, once you get away. */
  stepSurf(dt, gap) {
    const p = this.p, on = this.state === 'ride' && gap > 1 && gap < 88 && p.wipe <= 0; this.surf = damp(this.surf, on ? smoothstep(88, 42, gap) : 0, 4, dt);
    if (on) { if (this.surfT === 0) this.emit('surf', true); this.surfT += dt; this.combat.gain(420 * this.surf * dt); this.comboT = Math.max(this.comboT, 1); }
    else if (this.surfT > 0) { if (this.surfT > 1.2 && this.state === 'ride' && gap >= 88) this.add(Math.round(this.surfT * 170), 'surf', this.surfT); this.surfT = 0; this.emit('surf', false); }
  }

  stepPlayer(dt, inp) {
    const p = this.p, ride = this.state === 'ride', won = this.state === 'won';
    p.inv -= dt; p.kickCd -= dt;
    if (p.wipe > 0) { // sliding on its side
      p.wipe -= dt; p.v = Math.max(0, p.v - 26 * dt); p.s += p.v * dt; p.lat = clamp(p.lat + p.vlat * dt, -limitAt(p.s) + 1, limitAt(p.s) - 1); p.vlat *= 1 - 2 * dt; p.y = Math.max(terrain(p.s, p.lat), p.y - 9 * dt); p.lean = damp(p.lean, p.wipeDir * 1.42, 7, dt); p.psi += p.wipeDir * p.v * 0.075 * dt; p.pitch = damp(p.pitch, 0, 5, dt); p.rpm = damp(p.rpm, 0.1, 4, dt); p.grounded = true;
      if (p.v > 3 && Math.random() < 0.6) { toWorld(p.s, p.lat, p.y, _p); this.fx.sparks(_p.x, _p.y + 0.15, _p.z, Math.sin(theta(p.s)) * p.v, 1, Math.cos(theta(p.s)) * p.v, 2, 3); this.fx.dust(_p.x, _p.y, _p.z, 0, 0, 1.2); }
      if (p.wipe <= 0 && ride) { p.lat = clamp(p.lat, -6, 6); p.psi = p.phi = 0; p.lean = 0; p.v = 32; p.inv = 2.4; p.vy = 0; p.y = height(p.s, p.lat); this.emit('respawn'); }
      return;
    }
    let thr = ride ? inp.throttle : won ? 0 : 0, brk = ride ? inp.brake : won ? smoothstep(FINISH - 2, FINISH + 8, p.s) * 0.95 : 0.4;
    const steerIn = ride ? inp.steer : clamp((p.lat * 0.10 + 0) * -1 + p.phi * 1.4, -0.5, 0.5);
    p.steer = damp(p.steer, steerIn, Math.abs(steerIn) > Math.abs(p.steer) || steerIn * p.steer < 0 ? 13 : 10, dt);
    const empty = p.fuel <= 0; p.free = Math.max(0, p.free - dt); p.boost = ride && ((inp.boost && p.fuel > 0) || p.free > 0) && p.v > 8;
    p.drift = ride && inp.drift && p.grounded && p.v > 14 && Math.abs(p.steer) > 0.2;
    if (ride) { p.fuel = Math.max(0, p.fuel - (0.75 * thr + 0.35 + (p.boost && p.free <= 0 ? (this.gear.has('nitro') ? 5.4 : 8.5) : 0)) * this.level.fuel * this.bike.burn * dt); if (p.fuel < 18 && !this.lowF) { this.lowF = true; this.emit('lowfuel'); } if (p.fuel > 30) this.lowF = false; }

    // ── speed ──
    const off = smoothstep(9, 15, Math.abs(p.lat)) * (p.grounded ? 1 : 0); const VM = this.bike.vmax; let vmax = lerp(p.boost ? VM + (this.gear.has('nitro') ? 25 : 18) : VM, 40, off * 0.8); vmax += 13 * this.surf; if (empty) { vmax = 30; if (ride) { p.hp -= 3.5 * this.level.dmg * dt; if (p.hp <= 0) { p.hp = 0; this.fail('air'); return; } } }
    const v0 = p.v; if (p.grounded) {
      p.v += thr * (p.boost ? 23 : 15.5) * (1 + 0.5 * this.surf) * this.bike.acc * Math.max(-1, 1 - (p.v / vmax) ** 1.7) * dt; if (p.v > vmax) p.v = damp(p.v, vmax, 1.4, dt);
      const slick = MAP.grip; p.v -= (brk * (14 + 16 * slick) + (1 - thr) * 3.2 + (p.drift ? 7 : 0)) * dt; p.v -= GRAV * 0.35 * Math.sin(p.pitch) * dt;
    } else if (p.boost) p.v += 8 * dt;
    p.v = Math.max(0, p.v); p.acc = damp(p.acc, (p.v - v0) / dt, 6, dt); p.tuck = damp(p.tuck, p.boost ? 1 : 0, 4, dt);

    // ── heading: yaw rate from a lateral-grip budget, with the road's own bend mostly taken care of ──
    const ds = (p.v * Math.cos(p.phi)) / Math.max(0.6, 1 + curv(p.s) * p.lat), k = curv(p.s) * ds, authority = p.grounded ? 1 : 0.25;
    const rate = -p.steer * Math.min(2.1, 27 / (p.v + 4)) * this.bike.steer * (p.drift ? 1.5 : 1) * authority;
    p.psi += (rate - k * 0.15) * dt; p.psi *= Math.exp(-(1.5 + (Math.abs(p.steer) < 0.1 ? 1.6 : 0)) * dt * authority); p.psi = clamp(p.psi, -0.95, 0.95);
    p.phi = p.grounded ? damp(p.phi, p.psi, p.drift ? 2.6 : lerp(2.4, 10, MAP.grip), dt) : p.phi;
    p.s += ds * dt; p.vlat = damp(p.vlat, 0, 4, dt); p.lat += (-p.v * Math.sin(p.phi) + p.vlat) * dt;
    if (p.drift) p.driftC += dt; else if (p.driftC > 0) { if (p.driftC > 0.7 && p.grounded && ride) { p.free = Math.min(1.3, 0.45 + p.driftC * 0.4); p.v += 3.5; this.add(100, 'slide'); this.emit('slide'); } p.driftC = 0; }
    p.wheelie = damp(p.wheelie, p.boost && p.v < 52 && p.grounded && Math.abs(p.steer) < 0.5 ? 0.24 * (1 - p.v / 60) + 0.05 : 0, p.boost ? 5 : 7, dt);
    if (p.drift) { p.driftT += dt; if (p.driftT > 0.8) { p.driftT = 0; this.add(60, 'drift'); } } else p.driftT = 0;

    // ── edges ──
    const lim = limitAt(p.s); if (Math.abs(p.lat) > lim) {
      const sd = Math.sign(p.lat), into = Math.max(0, sd * (-p.v * Math.sin(p.phi) + p.vlat)); p.lat = sd * lim; p.phi = Math.abs(p.phi) * sd * 0.35 + sd * 0.05; p.psi = p.phi; p.vlat = -sd * 2;
      if (into > 2.5 && typeAt(p.s) % 3) { this.scrape(sd, into); if (into > 7) this.hurt(into * 1.4, 'wall'); p.v *= 0.94; }
    }
    for (const w of this.world.walls) if (p.s > w.a && p.s < w.b && Math.abs(p.lat - w.lat) < w.t + 0.45) { const sd = Math.sign(p.lat - w.lat) || 1; p.lat = w.lat + sd * (w.t + 0.46); p.phi = p.psi = -sd * 0.05; p.v *= 1 - 0.6 * dt; if (Math.random() < 0.4) this.scrape(-sd, 3); }

    // ── vertical ──
    const g = height(p.s, p.lat), gv = (g - (this.gPrev ?? g)) / dt; this.gPrev = g;
    if (p.grounded) {
      if (p.y - g > 0.16 && p.v > 12) { p.grounded = false; p.airT = 0; p.vy = clamp(this.upV ?? 0, -2, 10.5); p.flip = 0; } else { p.y = g; p.vy = gv; this.upV = damp(this.upV ?? 0, clamp(gv, -6, 30) * 0.62, 40, dt); }
    }
    if (!p.grounded) {
      p.airT += dt; p.vy -= GRAV * (p.airT < 0.9 ? 0.62 : 0.85) * (this.bike.glide && p.vy < 0 ? 0.42 : 1) * dt; p.y += p.vy * dt;
      if (ride && inp.drift) { p.flip += 7.4 * this.bike.flip * dt; } else if (p.flip > 0) { const full = Math.round(p.flip / (Math.PI * 2)) * Math.PI * 2; p.flip = damp(p.flip, full, 5, dt); }
      p.pitch = damp(p.pitch, clamp(p.vy * 0.035, -0.35, 0.4), 4, dt);
      if (p.y <= g) {
        p.y = g; p.grounded = true; const turns = Math.round(p.flip / (Math.PI * 2)), err = Math.abs(p.flip - turns * Math.PI * 2), hard = -p.vy; toWorld(p.s, p.lat, p.y, _p); for (let i = 0; i < 14; i++) this.fx.dust(_p.x, _p.y, _p.z, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, 1.5);
        if (err > 1.35) { p.flip = 0; this.hurt(28, 'landing'); if (ride) this.wipeout(); } else { if (p.airT > 0.65) { this.airBest = Math.max(this.airBest, p.airT); this.add(Math.round(p.airT * 180) + turns * 700, turns ? 'flip' : 'air', turns ? turns : p.airT); this.flips += turns; } p.flip = 0; }
        this.emit('land', { hard, t: p.airT }); this.squat = Math.min(1, hard / 12); p.vy = 0;
      }
    } else p.pitch = damp(p.pitch, slope(p.s, p.lat, 0.86, -0.74) + clamp(p.acc * 0.004, -0.05, 0.10) * (p.v < 40 ? 1 : 0.4), 16, dt);
    this.squat = (this.squat || 0) * Math.exp(-6 * dt);
    p.lean = clamp(Math.atan2(p.v * rate * 0.72, 9.8) * 0.95, -0.95, 0.95) + (p.drift ? -Math.sign(p.steer) * 0.12 : 0);
    if (!p.grounded) p.lean *= 0.3;

    // ── gearbox (sound + HUD) ──
    const GR = [0, 13, 23, 34, 46, 60, 90]; let gear = 1; while (gear < 6 && p.v > GR[gear]) gear++; if (gear !== p.gear) { p.gear = gear; p.rpm *= 0.75; this.emit('shift'); }
    p.rpm = damp(p.rpm, clamp(0.28 + 0.72 * ((p.v - GR[gear - 1] * 0.55) / (GR[gear] - GR[gear - 1] * 0.55)), 0.1, 1) * (p.grounded ? 1 : 1.12) * (0.82 + 0.18 * thr), 12, dt);

    // ── kick ──
    let best = null, bd = 1e9; if (ride) for (const f of this.haul ? [...this.foes, this.haul] : this.foes) { if (f.dead) continue; const d = Math.abs(f.s - p.s) - f.half, l = Math.abs(f.lat - p.lat) - f.wid; if (d < 2.4 && l < 2.9 && l + d < bd) { bd = l + d; best = f; } }
    p.kickable = best; if (inp.kick) { inp.kick = false; p.kickW = 0.28; } p.kickW = (p.kickW || 0) - dt; // a press a little early waits for the target
    if (ride && p.kickW > 0 && p.kickCd <= 0 && (best || p.kickW < 0.12)) {
      p.kickW = 0;
      const side = best ? Math.sign(best.lat - p.lat) || 1 : inp.steer < 0 ? -1 : 1; // + = to the right
      p.kickCd = 0.42; if (best) p.vlat += side * Math.min(5, Math.max(0, Math.abs(best.lat - p.lat) - best.wid - 0.9) * 4); this.rig.kick = 1; this.rig.kickSide = side > 0 ? -1 : 1; this.emit('kick', !!best);
      if (best) this.hitFoe(best, side, best.isHaul ? 4 : 1);
    }
  }
  scrape(sd, f) { const p = this.p; toWorld(p.s, p.lat + sd * 0.4, p.y + 0.5, _p); const h = theta(p.s); this.fx.sparks(_p.x, _p.y, _p.z, Math.sin(h) * p.v, 2, Math.cos(h) * p.v, 5 + f, 4); this.emit('scrape', f); }

  // ───────── static hazards + pickups ─────────
  stepHazards(dt) {
    const p = this.p, O = this.world.obstacles; if (this.state !== 'ride') return;
    while (this.oi < O.length && O[this.oi].s < p.s - 14) this.oi++; while (this.oi > 0 && O[this.oi - 1].s > p.s - 14) this.oi--;
    for (let i = this.oi; i < O.length && O[i].s < p.s + 14; i++) {
      const o = O[i]; if (!o.alive) continue; const d = p.s - o.s, l = p.lat - o.lat, h = p.y - terrain(o.s, o.lat);
      if (!o.passed && d > o.len) { o.passed = true; const gap = Math.abs(l) - o.r; if (gap < 1.25 && p.v > 34 && p.grounded && p.inv <= 0 && p.wipe <= 0) { this.add(120, 'near'); this.emit('near', Math.sign(o.lat - p.lat)); } }
      if (Math.abs(d) > o.len + 0.8 || Math.abs(l) > o.r + 0.35 || h > o.h || p.wipe > 0) continue;
      toWorld(o.s, o.lat, terrain(o.s, o.lat), _p); const hd = theta(p.s), vx = Math.sin(hd) * p.v, vz = Math.cos(hd) * p.v;
      if (o.kind === 'barrel') { this.kill(o); if (o.name === 'navalmine') this.fx.explode(_p.x, _p.y, _p.z, vx * 0.6, vz * 0.6, 0.6); else { this.debris.wheel(_p.x, _p.y, _p.z, vx, vz, hd); this.debris.wheel(_p.x, _p.y, _p.z, vx, vz, hd); this.fx.dust(_p.x, _p.y, _p.z, vx, vz, 2); } this.debris.burst(_p.x, _p.y, _p.z, vx, vz, 5, 7); p.v *= 0.86; this.hurt(o.name === 'navalmine' ? 13 : 6, 'barrel'); this.emit('crash', 0.6); }
      else if (o.kind === 'spikes') { this.kill(o); this.debris.burst(_p.x, _p.y, _p.z, vx, vz, 8, 7); this.fx.sparks(_p.x, _p.y + 0.5, _p.z, vx, 3, vz, 24, 8); p.v *= 0.72; this.hurt(17, 'spikes'); this.emit('crash', 0.8); }
      else if (p.inv <= 0 || p.v < 5) {
        const glance = Math.abs(l) > o.r * 0.5; p.lat = o.lat + (Math.sign(l) || 1) * (o.r + 0.4); this.fx.sparks(_p.x, _p.y + 0.8, _p.z, vx, 3, vz, 26, 8); this.emit('crash', glance ? 0.6 : 1);
        if (glance || p.v < 16) { p.v *= 0.72; p.vlat = Math.sign(l) * 5; this.hurt(13, 'wreck'); } else { this.hurt(30, 'wreck'); if (this.state === 'ride') this.wipeout(); p.vlat = Math.sign(l) * 6; }
      }
    }
    const K = this.world.pickups; while (this.pi < K.length && K[this.pi].s < p.s - 6) this.pi++; while (this.pi > 0 && K[this.pi - 1].s > p.s - 6) this.pi--;
    for (let i = this.pi; i < K.length && K[i].s < p.s + 5; i++) {
      const o = K[i]; const mg = this.gear.has('magnet') ? 3.4 : 0; if (!o.alive || Math.abs(o.s - p.s) > 2.2 || Math.abs(o.lat - p.lat) > (o.kind === 'can' ? 2.1 : 1.7) + mg) continue; const y = height(o.s, o.lat) + (o.y || 0.5); if (Math.abs(p.y + 0.8 - y) > 2.3 + mg * 0.5) continue;
      this.kill(o); if (o.kind === 'can') { p.fuel = Math.min(this.cap, p.fuel + 30); p.hp = Math.min(100, p.hp + 4); this.emit('fuel'); } else if (o.kind === 'crate') { this.combat.refill(0.45); toWorld(o.s, o.lat, height(o.s, o.lat), _p); this.debris.burst(_p.x, _p.y, _p.z, Math.sin(theta(p.s)) * p.v, Math.cos(theta(p.s)) * p.v, 6, 5); this.emit('crate'); } else { this.scrap++; this.score += 25; this.emit('scrap'); }
    }
  }

  // ───────── raiders ─────────
  spawn(kind, ahead, elite = false) {
    const rig = this.pool[kind].find((r) => !r.busy); if (!rig) return; rig.busy = true; rig.visible = true; const p = this.p, side = Math.random() < 0.5 ? -1 : 1;
    const f = { kind, rig, s: Math.max(5, p.s + (ahead ? 170 + Math.random() * 50 : -46 - Math.random() * 26)), lat: side * (kind === 'buggy' ? 6 : 8), v: ahead ? p.v * 0.6 : p.v + 14, vl: 0, psi: 0, side, hp: Math.ceil((kind === 'buggy' ? 2 : 1) * this.level.foeHp), mode: 'chase', t: 0.6 + Math.random() * 1.4, off: -3 + Math.random() * 7, stun: 0, half: kind === 'buggy' ? 1.7 : 1.1, wid: kind === 'buggy' ? 0.95 : 0.4, y: 0, vy: 0, lean: 0, seed: Math.random() * 9 };
    if (elite) { Object.assign(f, { elite: true, hp: 7 * this.level.foeHp + TIER, half: 2.2, wid: 1.25, name: MAP.elite }); f.max = f.hp; this.elite = f; }
    f.armed = elite || Math.random() < (this.zone + TIER * 0.6) * 0.2; f.gunT = 2.5 + Math.random() * 3; f.rig.root.scale.setScalar(elite ? 1.3 : 1); if (f.rig.gun) f.rig.gun.visible = f.armed;
    f.y = height(f.s, f.lat); this.foes.push(f); this.emit('spawn', f);
  }
  hitFoe(f, dir, dmg) {
    const p = this.p; f.hp -= dmg; f.flash = 1; toWorld(f.s, f.lat, f.y + 0.7, _p); const h = theta(f.s); this.fx.sparks(_p.x, _p.y, _p.z, Math.sin(h) * f.v, 3, Math.cos(h) * f.v, 22, 7); this.emit('hit', f);
    if (f === this.haul) { this.add(250, 'valve'); this.debris.burst(_p.x, _p.y + 1, _p.z, Math.sin(h) * f.v, Math.cos(h) * f.v, 8, 6); if (f.hp <= 0) this.boomHauler(); return; }
    if (f.elite) { f.vl = dir * 4; if (f.hp <= 0) this.destroy(f, 'kick'); else this.add(80, 'hit'); return; }
    f.vl = dir * (f.kind === 'buggy' ? 9 : 13); f.stun = f.kind === 'buggy' ? 0.55 : 0.75; f.mode = 'reel'; this.slowmo(0.35, 0.16);
    if (f.hp <= 0) f.doom = 0.32; else this.add(80, 'hit');
  }
  destroy(f, how) {
    if (f.dead) return; f.dead = true; f.deadT = 2.1; this.kills++; if (f === this.elite) { this.elite = null; this.scrap += 40; this.bounty++; this.add(1500, 'bounty'); this.combat.refill(0.5); this.emit('elite', false); } toWorld(f.s, f.lat, f.y, _p); const h = theta(f.s), vx = Math.sin(h) * f.v, vz = Math.cos(h) * f.v;
    this.fx.explode(_p.x, _p.y, _p.z, vx, vz, f.kind === 'buggy' ? 1.25 : 0.8); this.debris.burst(_p.x, _p.y, _p.z, vx, vz, f.kind === 'buggy' ? 16 : 9, 9); if (f.kind === 'buggy') { this.debris.wheel(_p.x, _p.y, _p.z, vx, vz, h); this.debris.wheel(_p.x, _p.y, _p.z, vx, vz, h); }
    f.vy = 5 + Math.random() * 4; f.spinX = (Math.random() - 0.3) * 9; f.spinZ = (Math.random() - 0.5) * 12; f.rx = f.rz = 0;
    if (Math.abs(f.s - this.p.s) < (how === 'kick' || how === 'wreck' ? 60 : 130)) { this.add((f.kind === 'buggy' ? 600 : 400) * (how === 'kick' || how === 'wall' || how === 'wreck' ? 1 : 0.6), 'takedown', how); this.slowmo(0.28, 0.32); } this.emit('boom', { d: Math.abs(f.s - this.p.s), k: 1, at: _p });
  }
  stepFoes(dt) {
    const p = this.p, P = this.world.obstacles;
    if (this.state === 'ride' && p.s > this.nextWave && p.s < FINISH - 260) {
      const z = this.zone, n = Math.max(1, Math.round((1.3 + z * 0.6 + TIER * 0.3 + Math.random() * 1.2) * this.level.foes)); this.nextWave = p.s + 260 + Math.random() * 170;
      if (!this.eliteDone && p.s > 2700 && this.foes.length < 6 && this.pool.buggy.some((r) => !r.busy)) { this.eliteDone = true; this.spawn('buggy', false, true); this.emit('elite', true); }
      if (!(this.haul && !this.haul.dead)) for (let i = 0; i < n && this.foes.length < 6; i++) this.spawn(Math.random() < 0.28 + z * 0.09 ? 'buggy' : 'bike', Math.random() < 0.3); else if (this.foes.length < 2) this.spawn('bike', false);
      this.emit('wave', n);
    }
    for (const f of this.foes) {
      if (f.dead) { // burning wreck tumbling to a stop
        f.deadT -= dt; f.v = Math.max(0, f.v - 22 * dt); f.s += f.v * dt; f.lat += f.vl * dt; f.vl *= 1 - 2 * dt; f.vy -= 24 * dt; f.y += f.vy * dt; const g = terrain(f.s, f.lat); if (f.y < g + 0.2) { f.y = g + 0.2; f.vy = Math.abs(f.vy) * 0.4; f.spinX *= 0.6; f.spinZ *= 0.6; } f.rx += f.spinX * dt; f.rz += f.spinZ * dt;
        if (Math.random() < 0.7) { toWorld(f.s, f.lat, f.y, _p); this.fx.fire(_p.x, _p.y + 0.4, _p.z, 1.3); if (Math.random() < 0.6) this.fx.smoke(_p.x, _p.y + 0.8, _p.z, 1.5); } continue;
      }
      const ds = f.s - p.s, buggy = f.kind === 'buggy'; f.stun -= dt; f.t -= dt; f.flash = Math.max(0, (f.flash || 0) - dt * 5);
      if (f.doom !== undefined && (f.doom -= dt) < 0) { this.destroy(f, 'kick'); continue; }
      let tl = f.lat, tv = p.v; const alive = this.state === 'ride' && p.wipe <= 0;
      if (f.armed && alive && f.stun <= 0) { // aims (red glint), locks where you are, fires a moment later: keep moving sideways
        f.gunT -= dt; const far = Math.abs(ds); if (f.aimT === undefined) { if (f.gunT < 0 && far > 5 && far < 65 && f.mode !== 'ram' && f.mode !== 'wind') { f.aimT = 0.95; this.emit('aim', f); } }
        else { f.aimT -= dt; toWorld(f.s, f.lat, f.y + (buggy ? 1.7 : 1.0), _p); if (Math.random() < 0.6) this.fx.spawn(3, _p.x, _p.y, _p.z, Math.sin(theta(f.s)) * f.v, 0.5, Math.cos(theta(f.s)) * f.v, 0.09, 0, 0.09, 1, 0, 0); if (f.aimT < 0.28 && f.lock === undefined) f.lock = p.lat;
          if (f.aimT < 0) { const L = f.lock ?? p.lat; f.aimT = f.lock = undefined; f.gunT = (f.elite ? 2 : 3.4) + Math.random() * 2.6; if (buggy) { const T = 1.25; this.combat.mark('bomb', p.s + p.v * T, p.lat + (Math.random() - 0.5) * 3, T, _p); if (f.elite) this.combat.mark('bomb', p.s + p.v * T + 9, p.lat + (Math.random() - 0.5) * 12, T + 0.15, _p); } else { const to = toWorld(p.s, L, p.y + 0.9, _d).clone(); for (let i = 0; i < 6; i++) this.combat.tracer(_p, to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 1.6)), 120, 0.03); if (Math.abs(p.lat - L) < 0.85) { this.hurt(9, 'shot'); this.emit('clash', 2); } else this.emit('whiz'); } this.emit('foeshot', { f, d: far }); } }
      } else if (f.stun > 0) f.aimT = f.lock = undefined;
      if (f.mode === 'chase') { tl = p.lat + f.side * (buggy ? 3.9 : 3.0); if (Math.abs(tl) > limitAt(f.s) - 1.5) f.side *= -1; tv = p.v + clamp((f.off * 0.3 - ds) * 0.9, -16, 17); if (Math.abs(ds) < 2.6 && Math.abs(f.lat - p.lat) < 5.2 && f.t < 0 && alive) { f.mode = 'wind'; f.t = 0.55; this.emit('windup', f); } }
      else if (f.mode === 'wind') { tl = p.lat + f.side * (buggy ? 4.6 : 3.9); tv = p.v - ds * 1.6; if (f.t < 0) { f.mode = 'ram'; f.t = 0.5; f.vl = -f.side * (buggy ? 11 : 10); } }
      else if (f.mode === 'ram') { tl = p.lat; tv = p.v - ds * 2; if (f.t < 0) { f.mode = 'back'; f.t = 1.2 + Math.random(); } }
      else if (f.mode === 'back') { tl = p.lat + f.side * 6.5; tv = p.v - 3 + Math.sin(f.seed + this.time) * 4; if (f.t < 0) { f.mode = 'chase'; f.t = 0.5 + Math.random() * 1.3; f.off = -4 + Math.random() * 8; } }
      else if (f.mode === 'hooked') { tv = f.v; if (f.stun < 0) f.mode = 'back'; }
      else if (f.mode === 'reel') { tv = f.v - 6; if (f.stun < 0) { f.mode = 'back'; f.t = 1; } }
      if (!alive) { tv = Math.min(tv, 30) + 12; }
      if (f.stun <= 0 && f.mode !== 'ram') { // dodge what is on the road
        for (let i = Math.max(0, this.oi - 30); i < P.length && P[i].s < f.s + 46; i++) { const o = P[i]; if (!o.alive || o.s < f.s) continue; const l = f.lat - o.lat; if (Math.abs(l) < o.r + f.wid + 1.1) { tl = o.lat + (Math.sign(l) || 1) * (o.r + f.wid + 2.2); break; } }
        const L = limitAt(f.s) - 0.8; tl = clamp(tl, -L, L); f.vl = damp(f.vl, clamp((tl - f.lat) * 2.2, -9, 9), 6, dt);
      } else if (f.mode === 'reel') { f.vl *= 1 - 1.1 * dt; if (f.flung) { if (f.stun < 0.1) f.flung = 0; const o = this.foes.find((q) => q !== f && !q.dead && Math.abs(q.s - f.s) < q.half + f.half + 0.8 && Math.abs(q.lat - f.lat) < q.wid + f.wid + 0.8); if (o) { this.add(500, 'pinball'); if (o.elite) this.combat.hit(o, 2.5); else this.destroy(o, 'wreck'); this.destroy(f, 'wreck'); continue; } } }
      f.v += clamp((tv - f.v) * 2.2, -24, 17) * dt; f.v = clamp(f.v, 6, 70); f.s += (f.v / Math.max(0.6, 1 + curv(f.s) * f.lat)) * dt; f.lat += f.vl * dt;
      f.psi = damp(f.psi, clamp(-f.vl / Math.max(14, f.v), -0.5, 0.5), 9, dt); f.lean = buggy ? f.vl * 0.012 : clamp(-f.vl * 0.075 + (f.mode === 'wind' ? -f.side * -0.25 : 0), -0.8, 0.8);
      const lim = limitAt(f.s); if (Math.abs(f.lat) > lim) { if (f.mode === 'reel' && Math.abs(f.vl) > 4 && (f.flung || typeAt(f.s) % 3)) { this.destroy(f, 'wall'); continue; } f.lat = clamp(f.lat, -lim, lim); f.vl *= -0.3; }
      // rams each other, obstacles
      if (Math.abs(ds) < f.half + 0.9 && Math.abs(f.lat - p.lat) < f.wid + 0.62 && Math.abs(f.y - p.y) < 1.5 && alive) {
        const dir = Math.sign(f.lat - p.lat) || 1, pv = -p.v * Math.sin(p.phi) + p.vlat, rel = (pv - f.vl) * dir; f.lat = p.lat + dir * (f.wid + 0.63);
        if (this.bike.shock && (f.shockT ?? -9) < this.time - 1.5) { f.shockT = this.time; toWorld(p.s, p.lat, p.y + 0.8, _p); toWorld(f.s, f.lat, f.y + 0.8, _d); this.emit('arc', [_p.clone(), _d.clone()]); this.combat.hit(f, 0.45, dir, 7, 'shock'); if (f.dead) continue; }
        if (this.gear.has('blades') && (f.bladeT ?? -9) < this.time - 0.6) { f.bladeT = this.time; this.hitFoe(f, dir, buggy ? 1 : 2); this.emit('clash', 4); continue; }
        if (rel > 1.5) { const mine = pv * dir * this.bike.ram, his = -f.vl * dir / Math.sqrt(this.bike.ram); toWorld(p.s, (p.lat + f.lat) / 2, p.y + 0.6, _p); const h = theta(p.s); this.fx.sparks(_p.x, _p.y, _p.z, Math.sin(h) * p.v, 2, Math.cos(h) * p.v, 16, 6); if (his > mine) { p.vlat = -dir * (buggy ? 9 : 6.5); this.hurt(buggy ? 15 : 10, 'ram'); if (this.bike.ram > 1.5) this.hitFoe(f, dir, 0.5); f.mode = 'back'; f.t = 1.4; f.vl = dir * 2; } else { f.vl = dir * (buggy ? 6 : 10); f.mode = 'reel'; f.stun = 0.55; p.vlat = -dir * 2.5; if (rel > 5 && f.hitT !== Math.floor(this.time * 2)) { f.hitT = Math.floor(this.time * 2); this.hitFoe(f, dir, buggy ? 0.5 : 1); } } this.emit('clash', rel); }
      }
      for (let i = Math.max(0, this.oi - 30); i < P.length && P[i].s < f.s + 3; i++) { const o = P[i]; if (o.alive && Math.abs(o.s - f.s) < o.len + f.half * 0.6 && Math.abs(o.lat - f.lat) < o.r + f.wid * 0.6) { if (o.kind !== 'solid') this.kill(o); this.destroy(f, 'wreck'); break; } }
      const g = height(f.s, f.lat); if (f.y - g > 0.25) { f.vy -= GRAV * 0.8 * dt; f.y = Math.max(g, f.y + f.vy * dt); } else { f.vy = clamp((g - f.y) / dt, -4, 8) * 0.6; f.y = g; }
      if (ds < -190 || ds > 330 || (f.s > FINISH - 40)) f.gone = true;
    }
    this.foes = this.foes.filter((f) => { if (f.gone || (f.dead && f.deadT < 0)) { f.rig.visible = false; f.rig.busy = false; f.rig.tip.rotation.set(0, 0, 0); return false; } return true; });
  }

  // ───────── the hauler ─────────
  stepHauler(dt) {
    const p = this.p; if (!this.haul && !this.haulDone && p.s > 4960 && this.state === 'ride') { this.haulDone = true; this.haul = { s: p.s + 235, lat: 0, v: 36, vl: 0, hp: BOSS_HP * this.level.foeHp, max: BOSS_HP * this.level.foeHp, half: 7, wid: 1.6, y: 0, t: 2.2, psi: 0, kind: 'hauler', isHaul: true }; this.haulRig.visible = true; this.emit('hauler'); }
    const f = this.haul; if (!f) return;
    if (f.dead) { f.deadT -= dt; f.v = Math.max(0, f.v - 13 * dt); f.s += f.v * dt; f.lat += f.vl * dt; f.psi += f.spin * dt * Math.min(1, f.v / 20); f.y = terrain(f.s, f.lat); f.roll = damp(f.roll || 0, 1.35 * Math.sign(f.spin), 1.5, dt); toWorld(f.s - 2 + Math.random() * 6, f.lat, f.y + 1.6, _p); this.fx.fire(_p.x, _p.y, _p.z, 3); if (Math.random() < 0.5) this.fx.smoke(_p.x, _p.y + 1.5, _p.z, 3.2); if (p.s > f.s + 220) { this.haulRig.visible = false; this.haul = null; } return; }
    const ds = f.s - p.s; let tv = 41 + clamp((70 - ds) * 0.12, -6, 5), tl = 5 * Math.sin(this.time * 0.35); if (Math.abs(ds) < 9) { tl = clamp(f.lat + Math.sign(p.lat - f.lat) * 1.5, -7, 7); tv = Math.min(tv, p.v + 0.5); }
    if (p.s > 6320 || f.leave) { f.leave = true; tl = 30; tv = 20; }
    f.v = damp(f.v, tv, 0.9, dt); f.vl = damp(f.vl, clamp((tl - f.lat) * 0.6, -3.2, 3.2), 2, dt); f.s += f.v * dt; f.lat += f.vl * dt; f.psi = -f.vl / 40; f.y = (height(f.s + 4, f.lat) + height(f.s - 4, f.lat)) / 2; f.pitch = slope(f.s, f.lat, 4.9, -5);
    for (const o of this.world.obstacles) if (o.alive && Math.abs(o.s - f.s) < 7 && Math.abs(o.lat - f.lat) < o.r + 1.6 && o.name !== 'pole') { this.kill(o); toWorld(o.s, o.lat, terrain(o.s, o.lat), _p); this.debris.burst(_p.x, _p.y, _p.z, 0, 20, 6, 8); this.fx.dust(_p.x, _p.y, _p.z, 0, 0, 2); }
    if ((f.t -= dt) < 0 && ds > 14 && ds < 200 && this.state === 'ride') { f.t = 0.95 + Math.random() * 0.8 - (f.hp < f.max * 0.4 ? 0.3 : 0); const D = MAP.boss.drop, T = 1.35; if (D === 'navalmine' || D === 'charge') { this.combat.layMine(f.s - 8, f.lat + (Math.random() - 0.5) * 9); this.emit('drop'); } else if (Math.random() < 0.75) { toWorld(f.s - 3, f.lat, f.y + 4, _p); this.combat.mark(D, p.s + p.v * T, p.lat + (Math.random() - 0.5) * 7, T, _p); } const b = this.rolling.find((x) => !x.on); if (b && Math.random() < (D === 'navalmine' ? 0.6 : 0.35)) { b.on = true; b.m.visible = true; b.s = f.s - 8; b.lat = f.lat + (Math.random() - 0.5) * 2.4; b.v = f.v * 0.5; b.vl = clamp((p.lat - b.lat) * 0.35, -4, 4) + (Math.random() - 0.5) * 2.5; b.y = f.y + 1.2; b.vy = 2; b.a = 0; b.life = 12; this.emit('drop'); } }
    if (Math.abs(ds) < 7.3 && Math.abs(f.lat - p.lat) < 2.15 && p.y - f.y < 3 && p.wipe <= 0) { const dir = Math.sign(p.lat - f.lat) || 1; if (Math.abs(p.lat - f.lat) < 1.3 && ds > 5) { p.v = Math.min(p.v, f.v * 0.8); this.hurt(18, 'hauler'); this.emit('crash', 0.8); p.s = f.s - 7.6; } else { p.lat = f.lat + dir * 2.2; p.vlat = dir * 6; this.hurt(9, 'hauler'); this.scrape(-dir, 6); } }
    if (ds < -170) { this.haulRig.visible = false; this.haul = null; }
  }
  boomHauler() {
    const f = this.haul; f.dead = true; f.deadT = 6; f.spin = (Math.random() < 0.5 ? -1 : 1) * 0.5; this.kills++; toWorld(f.s, f.lat, f.y + 1.5, _p); const h = theta(f.s), vx = Math.sin(h) * f.v, vz = Math.cos(h) * f.v;
    for (let i = -1; i <= 1; i++) this.fx.explode(_p.x + Math.sin(h) * i * 4, _p.y, _p.z + Math.cos(h) * i * 4, vx, vz, 2); this.debris.burst(_p.x, _p.y, _p.z, vx, vz, 50, 16); for (let i = 0; i < 6; i++) this.debris.wheel(_p.x, _p.y, _p.z, vx, vz, h); f.vl = Math.sign(f.lat - this.p.lat) * 5; this.scrap += 60; this.add(3000, 'hauler'); this.combat.refill(1); this.slowmo(0.2, 0.7); this.emit('boom', { d: 0, k: 2.5, at: _p });
  }
  stepRolling(dt) {
    const p = this.p; for (const b of this.rolling) if (b.on) {
      b.life -= dt; b.v = Math.max(5, b.v - 7 * dt); b.s += b.v * dt; b.lat += b.vl * dt; b.vy -= 22 * dt; b.y += b.vy * dt; const g = height(b.s, b.lat) + 0.3; if (b.y < g) { b.y = g; b.vy = Math.abs(b.vy) > 2 ? Math.abs(b.vy) * 0.45 : 0; } b.a += (b.v * dt) / 0.3;
      toWorld(b.s, b.lat, b.y, b.g.position); b.g.rotation.set(b.a, theta(b.s), 0, 'YXZ');
      if (Math.abs(b.s - p.s) < 1.3 && Math.abs(b.lat - p.lat) < 0.95 && Math.abs(b.y - p.y) < 1.4 && p.wipe <= 0 && this.state === 'ride') { b.on = false; b.m.visible = false; const h = theta(p.s); this.fx.explode(b.g.position.x, b.y, b.g.position.z, Math.sin(h) * p.v * 0.7, Math.cos(h) * p.v * 0.7, 0.7); p.v *= 0.82; this.hurt(16, 'barrel'); this.emit('boom', { d: 0, k: 0.7, at: b.g.position }); }
      if (b.s < p.s - 40 || b.life < 0) { b.on = false; b.m.visible = false; }
    }
  }

  stepFlamer(dt, inp) {
    const p = this.p; p.flameCd -= dt; if (!this.gear.has('flamer')) return;
    if (inp.flame && p.flameCd <= 0 && p.fuel > 10 && this.state === 'ride' && p.wipe <= 0) { p.flameCd = 1.25; p.flameT = 0.55; p.fuel -= 9; this.emit('flame'); }
    if (p.flameT > 0) {
      p.flameT -= dt; const h = theta(p.s) + p.psi, sx = Math.sin(h), cz = Math.cos(h); for (const e of [-0.13, 0.13]) { this.rig.tip.updateWorldMatrix(true, false); _d.set(e, 0.55, -1.5).applyMatrix4(this.rig.tip.matrixWorld); this.fx.spawn(1, _d.x, _d.y, _d.z, sx * (p.v - 30) + (Math.random() - 0.5) * 5, 1.2 + Math.random(), cz * (p.v - 30) + (Math.random() - 0.5) * 5, 0.4, 4.2, 1.1 + Math.random() * 0.5, 0.95, 0.6, 0); }
      for (const f of this.foes) { const d = f.s - p.s; if (!f.dead && d < 0.5 && d > -15 && Math.abs(f.lat - p.lat) < 1.6 - d * 0.16) { this.destroy(f, 'ink'); } }
    }
  }

  // ───────── per frame ─────────
  draw(dt) {
    const p = this.p; if (this.slowT > 0) { this.slowT -= dt; if (this.slowT <= 0) this.slow = 1; } if (this.slowT <= 0) this.slow = this.combat.furyT > 0 ? 0.55 : 1;
    this.rig.pose(dt * this.slow, { s: p.s, lat: p.lat, y: p.y - this.squat * 0.05, psi: p.psi + (p.drift ? p.psi - p.phi : 0) * 0.8, v: p.v, lean: p.lean, pitch: p.pitch + p.flip + p.wheelie, steer: p.steer, acc: p.acc, tuck: p.tuck });
    { const f = this.combat.fury, live = this.combat.furyT > 0, q = this.rig.glow; q.scale.setScalar(live ? 5.5 + 0.6 * Math.sin(this.time * 22) : 0.7 + 1.3 * f + (f >= 1 ? 0.35 * Math.sin(this.time * 7) : 0)); q.material.opacity = live ? 0.75 : (0.10 + 0.34 * f) * (0.55 + 0.45 * G.uDusk.value); }
    if (p.flip > 0.01) { const r = this.rig.tip; r.position.y = 0.75 * (1 - Math.cos(p.flip)); r.position.z = 0.75 * Math.sin(p.flip); } else this.rig.tip.position.set(0, p.wipe > 0 ? 0.24 : 0, 0);
    this.rig.visible = !(p.inv > 0.4 && this.state === 'ride' && p.wipe <= 0 && Math.floor(p.inv * 12) % 2);
    for (const f of this.foes) {
      f.rig.pose(dt * this.slow, { s: f.s, lat: f.lat, y: f.y, psi: f.psi, v: f.v, lean: f.dead ? 0 : f.lean, pitch: f.dead ? 0 : slope(f.s, f.lat, f.rig.F, f.rig.B) * (f.y - height(f.s, f.lat) < 0.2 ? 1 : 0.3), steer: -f.psi * 2 });
      if (f.dead) f.rig.tip.rotation.set(f.rx, 0, f.rz);
    }
    const h = this.haul; if (h) { this.haulRig.pose(dt * this.slow, { s: h.s, lat: h.lat, y: h.y, psi: h.psi, v: h.v, lean: h.roll || 0, pitch: h.pitch || 0, steer: 0 }); }
    this.combat.drawHook(); this.trails(dt * this.slow);
  }
  trails(dt) {
    const p = this.p, puff = (s, lat, y, v, k, back) => { const h = theta(s); toWorld(s - back, lat, y, _p); this.fx.dust(_p.x, _p.y, _p.z, Math.sin(h) * v * 0.35, Math.cos(h) * v * 0.35, k); };
    this.tAcc = (this.tAcc || 0) + dt * 60; while (this.tAcc > 1) {
      this.tAcc -= 1; const paved = typeAt(p.s) === 2 ? 0.45 : 1; if (G.uWet.value > 0.3 && p.grounded && p.v > 12 && p.wipe <= 0) for (let i = 0; i < 2; i++) { const h = theta(p.s); toWorld(p.s - 0.9, p.lat, p.y, _p); this.fx.spawn(5, _p.x, _p.y + 0.15, _p.z, Math.sin(h) * p.v * 0.5 + (Math.random() - 0.5) * 3, 2 + Math.random() * 2.6, Math.cos(h) * p.v * 0.5 + (Math.random() - 0.5) * 3, 0.12, 1.9, 0.5 + Math.random() * 0.3, 0.30 * G.uWet.value, 1.5, 9); }
      if (p.grounded && p.v > 7 && this.state !== 'idle' && Math.random() < 0.35 + p.v / 70 + (p.drift ? 1 : 0)) puff(p.s, p.lat, p.y, p.v, clamp(p.v / 58, 0.25, 1) * paved * (p.drift ? 1.7 : 1), 0.95);
      if (p.boost) for (const e of [0, 1]) { this.rig.tip.updateWorldMatrix(true, false); _d.set(...this.bike.pipes[e]).applyMatrix4(this.rig.tip.matrixWorld); const h = theta(p.s) + p.psi; this.fx.spawn(2, _d.x, _d.y, _d.z, Math.sin(h) * (p.v - 9), 0.3, Math.cos(h) * (p.v - 9), 0.13, 0.5, 0.13 + Math.random() * 0.07, 1, 0, -1); }
      for (const f of this.foes) if (!f.dead && f.y - terrain(f.s, f.lat) < 0.6 && Math.random() < 0.75) puff(f.s, f.lat + (f.kind === 'buggy' ? (Math.random() < 0.5 ? 0.8 : -0.8) : 0), f.y, f.v, (f.kind === 'buggy' ? 1.25 : 0.8) * paved * clamp(f.v / 50, 0.3, 1), f.kind === 'buggy' ? 1.6 : 0.95);
      if (this.haul && !this.haul.dead) for (let i = 0; i < 2; i++) puff(this.haul.s, this.haul.lat + (Math.random() < 0.5 ? 1 : -1), this.haul.y, this.haul.v, 1.9, 5.5);
    }
  }
}

/** Simple driver used for ?auto test runs and the title background. */
export function autopilot(g, out) {
  const p = g.p; let best = 0, bc = 1e9; const L = Math.min(limitAt(p.s + 30) - 2, 11);
  for (let l = -L; l <= L; l += 0.9) {
    let c = Math.abs(l) * 0.05 + Math.abs(l - p.lat) * 0.22;
    for (let i = g.oi; i < g.world.obstacles.length; i++) { const o = g.world.obstacles[i], d = o.s - p.s; if (d > 95) break; if (d < -2 || !o.alive) continue; const gap = Math.abs(l - o.lat) - o.r - 1.5; if (gap < 0) c += 30 * (1 - d / 100); const cross = Math.abs(p.lat - o.lat) - o.r - 0.9; if (d < 26 && cross < 0) c += Math.abs(l - o.lat) < o.r + 2 ? 20 : 0; }
    for (let i = g.pi; i < g.world.pickups.length; i++) { const o = g.world.pickups[i], d = o.s - p.s; if (d > 80) break; if (o.alive && o.kind === 'can' && Math.abs(o.lat - l) < 1.2) c -= 4; }
    for (const b of g.rolling) if (b.on && b.s > p.s && b.s < p.s + 60 && Math.abs(b.lat + b.vl * 0.5 - l) < 2) c += 18;
    if (g.haul && !g.haul.dead && g.haul.s > p.s - 9 && g.haul.s < p.s + 60) { const d = Math.abs(l - g.haul.lat); if (d < 3) c += 40; else if (g.haul.s < p.s + 14 && d < 4) c -= 6; }
    const tu = g.world.tunnel; if (tu && p.s > tu - 100 && p.s < tu + 30 && Math.abs(l) > 4) c += 50; for (const m of g.combat.mines) if (m.on && m.hostile && m.s > p.s && m.s < p.s + 60 && Math.abs(m.lat - l) < 2) c += 20; for (const m of g.combat.twisters) if (m.on && m.s > p.s - 5 && m.s < p.s + 90 && Math.abs(m.lat + m.vl * (m.s - p.s) / 50 - l) < 8) c += 14; for (const m of g.meteors) if (m.t > 0 && m.s > p.s - 2 && m.s < p.s + 75 && Math.abs(m.lat - l) < 4.4) c += 22; if (c < bc) { bc = c; best = l; }
  }
  const want = clamp((best - p.lat) * 0.09, -0.34, 0.34); out.steer = clamp((want + p.phi) * 4.5, -1, 1); out.throttle = 1; out.brake = 0; out.boost = p.fuel > 45 && Math.abs(best - p.lat) < 1.5 && (g.time % 9) < 2.4; out.drift = false;
  out.flame = g.gear.has('flamer') && p.fuel > 40 && g.foes.some((f) => !f.dead && f.s < p.s - 1 && f.s > p.s - 11 && Math.abs(f.lat - p.lat) < 2.4);
  const c = g.combat, t = c.target; out.fire = !!t && (g.gun !== 'scatter' || Math.abs(t.s - p.s) < 11); out.fury = c.fury >= 1 && g.foes.length > 1; if (g.gun === 'mines') out.fire = g.foes.some((f) => !f.dead && f.s < p.s - 5 && f.s > p.s - 30 && Math.abs(f.lat - p.lat) < 3);
  if (g.guns.length > 1 && Math.floor(g.time / 6) !== g.apT) { g.apT = Math.floor(g.time / 6); out.swap = 1; }
  { const h = c.hTarget; out.harpoon = !!h && c.hcd <= 0 && !c.hook.on && (h.bell ? p.v < 62 : Math.floor(g.time * 3) % 4 === 0); }
  out.special = c.hv && c.scd <= 0 && Math.floor(g.time * 2) % 9 === 0 && g.foes.some((f) => !f.dead && Math.abs(f.s - p.s) < 60);
  out.kick = [...g.foes, ...(g.haul ? [g.haul] : [])].some((f) => !f.dead && Math.abs(f.s - p.s) < f.half + 1.2 && Math.abs(f.lat - p.lat) < f.wid + 2);
}
