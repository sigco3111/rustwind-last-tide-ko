// Weapons and everything that shoots back: the harpoon, aiming, fish rockets, depth charges, telegraphed strikes, twisters and the fury meter.
// Works in road space like game.js: s forward, lat to the right.
import * as THREE from 'three';
import { models, propMaterial } from './gfx.js';
import { FINISH, height, limitAt, terrain, theta, toWorld, typeAt } from './route.js';
import { MAP } from './maps.js';
import { WEAPONS, mk } from './garage.js';
import { weatherAt } from './weather.js';
import { clamp, damp } from './math.js';

const _UP = new THREE.Vector3(0, 1, 0), _FW = new THREE.Vector3(0, 0, 1), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _w = {};
const RING = { meteor: [5, 0.5, 0.12], bomb: [5, 1.6, 0.15], bolt: [0.7, 3.4, 5.5] }, RAD = { meteor: 3.4, bomb: 3.0, bolt: 3.1 };
export const ammoOf = (id) => Math.round(WEAPONS[id].ammo * (1 + 0.3 * (mk(id) - 1)));
export const dmgOf = (id) => WEAPONS[id].dmg * (1 + 0.35 * (mk(id) - 1));

export class Combat {
  constructor(game, scene) {
    this.g = game; const mesh = (geo, tint) => { const m = new THREE.Mesh(geo, propMaterial({ tint, dust: 0.1 })); m.castShadow = true; m.visible = false; scene.add(m); return m; };
    this.rockets = Array.from({ length: 6 }, () => ({ m: mesh(models.fish.geometry, 0xffffff), on: false }));
    this.mines = Array.from({ length: 14 }, () => ({ m: mesh(models.charge.geometry, 0xffffff), on: false }));
    this.marks = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(new THREE.RingGeometry(0.80, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.visible = false; m.renderOrder = 3; scene.add(m); return { m, t: -1 }; });
    this.head = mesh(models.harpoon.geometry, 0xffffff); this.rope = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0xe9dcb8, roughness: 0.8, emissive: new THREE.Color(...(MAP.bio ? [0.10, 0.75, 0.70] : [0.10, 0.08, 0.04])) })); this.rope.visible = false; this.rope.frustumCulled = false; scene.add(this.rope); this.hook = { on: false };
    this.twisters = [0, 1].map(() => ({ on: false, s: 0, lat: 0, vl: 0, life: 0, age: 0 }));
    this.reset();
  }
  reset() {
    for (const o of [...this.rockets, ...this.mines]) { o.on = false; o.m.visible = false; } for (const m of this.marks) { m.t = -1; m.m.visible = false; } for (const t of this.twisters) t.on = false;
    this.cd = 0; this.scd = 0; this.want = 0; this.hvT = 0; this.hv = null; this.hookW = 0; this.hazT = 4; this.twT = 5; this.regen = 0; this.target = null; this.fury = 0; this.furyT = 0; this.dry = 0; this.hook = { on: false }; this.hcd = 0; this.hTarget = null; this.head.visible = this.rope.visible = false;
    this.ammo = {}; for (const id of this.g.arms || []) this.ammo[id] = ammoOf(id);
  }
  get id() { return this.g.gun; }
  swap(d = 1, to = null) { const A = this.g.guns, n = to != null ? A[to] : A[(A.indexOf(this.g.gun) + d + A.length) % A.length]; if (!n || n === this.g.gun) return; this.g.setGun(n); this.cd = Math.max(this.cd, 0.18); this.g.emit('swap', n); }
  refill(k) { for (const id of this.g.arms) this.ammo[id] = Math.min(ammoOf(id), this.ammo[id] + Math.ceil(ammoOf(id) * k)); }
  gain(points) { if (this.furyT > 0) return; const was = this.fury; this.fury = Math.min(1, this.fury + points / 5200); if (was < 1 && this.fury >= 1) this.g.emit('furyready'); }

  // ───────── aiming ─────────
  foes() { const g = this.g; return (g.haul && !g.haul.dead && !g.haul.leave ? [...g.foes, g.haul] : g.foes).filter((f) => !f.dead); }
  aim(id = this.id) {
    const p = this.g.p, w = WEAPONS[id]; let best = null, bc = 1e9; if (!w.range) return null;
    for (const f of this.foes()) {
      const d = f.s - p.s, near = Math.max(0, Math.abs(d) - f.half), l = Math.max(0, Math.abs(f.lat - p.lat) - f.wid); if (near > w.range) continue;
      if (id === 'nailer' && (d < 1.5 || l > 1.6 + d * 0.10)) continue; if (id === 'rockets' && (d < 3 || l > 4 + d * 0.22)) continue;
      const c = near + l * (id === 'scatter' || id === 'arc' ? 1 : 2.5) + (f === this.target ? -4 : 0) + (f.elite || f.isHaul ? -2 : 0); if (c < bc) { bc = c; best = f; }
    }
    return best;
  }
  muzzle(out, id = this.id) { const r = this.g.rig; r.tip.updateWorldMatrix(true, false); return out.set(id === 'rockets' ? 0.33 : 0.30, 0.96, id === 'rockets' ? 0.95 : 1.1).applyMatrix4(r.tip.matrixWorld); }
  at(f, y, out) { return toWorld(f.s, f.lat, f.y + y, out); }
  tracer(from, to, sp, size = 0.03) { const g = this.g, p = g.p, d = _c.subVectors(to, from), L = Math.max(1, d.length()); d.multiplyScalar(1 / L); const h = theta(p.s); g.fx.spawn(3, from.x, from.y, from.z, d.x * sp + Math.sin(h) * p.v * 0.8, d.y * sp, d.z * sp + Math.cos(h) * p.v * 0.8, size, 0, Math.min(0.5, L / sp), 1, 0, 0); }
  flash(m, k) { const g = this.g, p = g.p, h = theta(p.s) + p.psi; for (let i = 0; i < 2; i++) g.fx.spawn(2, m.x, m.y, m.z, Math.sin(h) * (p.v + 6), 0.4, Math.cos(h) * (p.v + 6), 0.10 * k, 2.4 * k, 0.07 + Math.random() * 0.04, 1, 0, 0); }

  /** Damage by a bullet. push: sideways shove. */
  hit(f, dmg, dir = 0, push = 0, how = 'shot') {
    const g = this.g; if (f.dead) return; if (this.furyT > 0) dmg *= 2; f.flash = 1; this.at(f, 0.7, _a); const h = theta(f.s); g.fx.sparks(_a.x, _a.y, _a.z, Math.sin(h) * f.v, 2, Math.cos(h) * f.v, push ? 18 : 4, push ? 7 : 4);
    if (f.isHaul) { f.hp -= dmg * (how === 'shot' ? 0.6 : 0.9); g.emit('ping', f); if (f.hp <= 0) g.boomHauler(); return; }
    f.hp -= dmg; g.emit('ping', f); if (push && !f.elite) { f.vl = dir * push; f.stun = 0.5; f.mode = 'reel'; } if (f.hp <= 0.02) g.destroy(f, how);
  }
  /** Explosion on the road: raiders, the boss, barrels (which chain) and, if hostile, the rider. */
  blast(s, lat, r, dmg, { hostile = false, size = 1, how = 'blast', hurt = 15 } = {}) {
    const g = this.g, p = g.p, y = terrain(clamp(s, 0, FINISH + 200), lat); toWorld(s, lat, y, _b); const h = theta(s); g.fx.explode(_b.x, y, _b.z, Math.sin(h) * 14, Math.cos(h) * 14, size); g.debris.burst(_b.x, y, _b.z, Math.sin(h) * 14, Math.cos(h) * 14, 7, 9);
    const d = Math.hypot(s - p.s, lat - p.lat); g.emit('boom', { d, k: 0.55 + size * 0.4, at: _b });
    for (const f of this.foes()) if (Math.hypot(Math.max(0, Math.abs(f.s - s) - f.half * 0.8), Math.max(0, Math.abs(f.lat - lat) - f.wid)) < r) this.hit(f, dmg, Math.sign(f.lat - lat) || 1, 8, how);
    for (const o of g.world.obstacles) if (o.alive && o.kind !== 'solid' && Math.abs(o.s - s) < r && Math.abs(o.lat - lat) < r) { g.kill(o); if (o.name === 'navalmine' && size > 0.3) this.blast(o.s, o.lat, 4.5, 2, { size: 0.6, how }); }
    if (hostile && d < r && p.y - y < 3.5) { g.hurt(hurt, how); p.vlat = Math.sign(p.lat - lat || 1) * 7; p.v *= 0.88; } return d;
  }

  // ───────── the harpoon: hook one of them and throw it, or hook a bell and be thrown ─────────
  aimHook() {
    const g = this.g, p = g.p, R = WEAPONS.harpoon.range + 8 * (mk('harpoon') - 1); let best = null, bc = 1e9; if (g.state !== 'ride' || p.wipe > 0) return null;
    for (const f of this.foes()) { const d = f.s - p.s, near = Math.max(0, Math.abs(d) - f.half), l = Math.abs(f.lat - p.lat); if (d < -5 || near > R || l > 5 + Math.abs(d) * 0.5) continue; const c = near + l * 0.8 + (f === this.hTarget ? -4 : 0); if (c < bc) { bc = c; best = f; } }
    if (!best || bc > 30) for (const h of g.world.hooks || []) { const d = h.s - p.s; if (d < 16 || d > 78) continue; const c = 24 + d * 0.3; if (c < bc) { bc = c; best = h; } }
    return best;
  }
  hookAt(t, out) { return t.bell ? toWorld(t.s, t.lat, t.y, out) : this.at(t, t.isHaul ? 2 : 0.8, out); }
  throwHook() { const t = this.hTarget; if (this.hcd > 0 || this.hook.on) return; if (!t) { this.hcd = 0.35; this.g.emit('dry'); return; } this.muzzle(_a); this.hookAt(t, _b); this.hook = { on: true, ph: 0, t: 0, T: clamp(_a.distanceTo(_b) / 150, 0.07, 0.34), tgt: t }; this.hcd = WEAPONS.harpoon.cd * (1 - 0.18 * (mk('harpoon') - 1)); this.g.emit('harpoon'); }
  stepHook(dt, inp) {
    const g = this.g, p = g.p, h = this.hook; this.hcd -= dt; this.hTarget = h.on ? h.tgt : this.aimHook(); if (inp.harpoon) { inp.harpoon = false; this.hookW = 0.3; } if (this.hookW > 0) { this.hookW -= dt; if (g.state === 'ride' && p.wipe <= 0 && this.hcd <= 0 && !h.on) { this.hookW = 0; this.throwHook(); return; } } if (!h.on) return;
    const t = h.tgt; h.t += dt; const drop = () => { h.on = false; this.head.visible = this.rope.visible = false; }; if (p.wipe > 0 || g.state !== 'ride' || t.dead || t.gone) { drop(); return; }
    const ds = t.s - p.s; if (h.ph === 0) { if (h.t < h.T) return; h.ph = 1; h.t = 0; h.side = Math.sign(t.lat - p.lat) || 1; g.emit('latch', t); if (!t.bell && !t.isHaul && !t.elite) { t.mode = 'hooked'; t.aimT = t.lock = undefined; } if (!t.bell) this.hit(t, 0.3, 0, 0, 'harpoon'); return; }
    if (t.bell) { p.v = Math.min(p.v + 30 * dt, g.bike.vmax + 27); p.free = Math.max(p.free, 0.25); p.vlat += clamp((t.lat * 0.55 - p.lat) * 1.6, -9, 9) * dt; if (ds < 5 || h.t > 1.5) { p.free = Math.max(p.free, 1.1); g.add(200, 'sling'); g.emit('fling', t); drop(); } return; }
    if (t.isHaul || t.elite) { if (ds > 8) p.v = Math.min(p.v + 26 * dt, g.bike.vmax + 22); if (h.t > 0.7) { this.hit(t, 1.5 * WEAPONS.harpoon.dmg, h.side, 0, 'harpoon'); g.debris.burst(...this.hookAt(t, _a).toArray(), Math.sin(theta(t.s)) * t.v, Math.cos(theta(t.s)) * t.v, 9, 8); g.slowmo(0.4, 0.12); g.emit('fling', t); drop(); } return; }
    t.stun = 0.4; t.v = damp(t.v, clamp(p.v - (ds - 2) * 3.2, 4, 82), 7, dt); t.vl = damp(t.vl, clamp((p.lat + h.side * 2.9 - t.lat) * 5, -16, 16), 8, dt); if (ds > 4) p.v += 7 * dt;
    if (h.t > 0.75 || (h.t > 0.22 && Math.abs(ds - 2) < 2.5)) { // steer to choose which way it flies
      const dir = Math.abs(p.steer) > 0.25 ? Math.sign(p.steer) : h.side; t.mode = 'reel'; t.stun = 1; t.flung = 1; t.vl = dir * 25; t.vy = 7; t.y += 0.4; if (dir !== h.side) t.lat = p.lat + dir * 0.6; this.hit(t, 0.8 + 0.4 * (mk('harpoon') - 1), 0, 0, 'harpoon'); g.slowmo(0.35, 0.16); g.emit('fling', t); drop();
    }
  }
  /** Rope and head, once per drawn frame. */
  drawHook() {
    const h = this.hook; if (!h.on) return; this.muzzle(_a); this.hookAt(h.tgt, _b); if (h.ph === 0) _b.lerpVectors(_a, _b, clamp(h.t / h.T, 0.02, 1)); _c.subVectors(_b, _a); const L = Math.max(0.1, _c.length()); _c.multiplyScalar(1 / L); this.rope.position.copy(_a); this.rope.quaternion.setFromUnitVectors(_UP, _c); this.rope.scale.set(0.028, L, 0.028); this.head.position.copy(_b); this.head.quaternion.setFromUnitVectors(_FW, _c); this.head.visible = this.rope.visible = true;
  }

  // ───────── the trigger ─────────
  fire(inp, dt) {
    const g = this.g, p = g.p, id = this.id, w = WEAPONS[id]; this.cd -= dt; this.dry -= dt;
    if ((this.regen += dt) > 4.5) { this.regen = 0; if (this.ammo.scatter < ammoOf('scatter')) this.ammo.scatter++; } // a pocketful of shells: never completely unarmed
    this.target = g.state === 'ride' ? this.aim() : null; if (!inp.fire || g.state !== 'ride' || p.wipe > 0 || this.cd > 0) return;
    if (this.ammo[id] <= 0) { if (this.dry <= 0) { this.dry = 0.35; g.emit('dry'); } const n = g.guns.find((a) => this.ammo[a] > 0); if (n) this.swap(0, g.guns.indexOf(n)); return; }
    this.cd = w.cd * (this.furyT > 0 ? 0.6 : 1); this.shoot(id, this.target);
  }
  /** The heavy weapon that suits the moment: fish for whoever is ahead, lightning for a crowd, charges for whoever is behind. */
  heavy() {
    const p = this.g.p, has = (id) => this.g.arms.includes(id) && (this.ammo[id] > 0 || this.furyT > 0);
    if (has('rockets') && this.aim('rockets')) return 'rockets'; if (has('arc') && this.aim('arc')) return 'arc';
    if (has('mines') && this.foes().some((f) => f.s < p.s - 3 && f.s > p.s - 45)) return 'mines'; return ['rockets', 'arc', 'mines'].find(has) || null;
  }
  special(inp, dt) {
    this.scd -= dt; this.hvT -= dt; if (this.hvT <= 0) { this.hvT = 0.12; this.hv = this.heavy(); } if (inp.special) { inp.special = false; this.want = 0.3; } if (!(this.want > 0)) return; this.want -= dt; // a press a little early still counts
    const g = this.g; if (this.scd > 0 || g.state !== 'ride' || g.p.wipe > 0) return; this.want = 0; const id = this.heavy(); if (!id) { g.emit('dry'); return; } this.scd = WEAPONS[id].cd * (this.furyT > 0 ? 0.6 : 1); this.shoot(id, id === 'mines' ? null : this.aim(id)); this.hvT = 0;
  }
  shoot(id, t) {
    const g = this.g, p = g.p; if (this.furyT <= 0) this.ammo[id]--; const m = this.muzzle(new THREE.Vector3(), id); g.emit('shot', id);
    if (id === 'scatter') {
      this.flash(m, 2.4); const to = new THREE.Vector3(); if (t) this.at(t, 0.8, to); else toWorld(p.s + 15, p.lat, p.y + 0.7, to);
      for (let i = 0; i < 12; i++) this.tracer(m, _a.copy(to).add(_b.set((Math.random() - 0.5) * 3, (Math.random() - 0.3) * 1.6, (Math.random() - 0.5) * 3)), 110, 0.026);
      if (t) { const k = 1 - 0.45 * clamp((Math.abs(t.s - p.s) - 5) / 11, 0, 1), dir = Math.sign(t.lat - p.lat) || 1; this.hit(t, dmgOf(id) * k, dir, 11); g.slowmo(0.4, 0.07); } else this.barrel(2.2, 18);
    } else if (id === 'nailer') {
      this.flash(m, 0.8); const to = new THREE.Vector3(); if (t) this.at(t, 0.6 + Math.random() * 0.6, to); else toWorld(p.s + 80, p.lat - Math.sin(p.phi) * 40, p.y + 0.7, to); to.x += (Math.random() - 0.5) * 0.7; to.z += (Math.random() - 0.5) * 0.7; this.tracer(m, to, 170, 0.028);
      if (t) this.hit(t, dmgOf(id)); else this.barrel(1.1, 80);
    } else if (id === 'mines') { const b = this.mines.find((x) => !x.on); if (b) { Object.assign(b, { on: true, hostile: false, s: p.s - 2.2, lat: p.lat, t: 14, arm: 0.12 }); b.m.visible = true; } }
    else if (id === 'rockets') { const r = this.rockets.find((x) => !x.on); if (r) { Object.assign(r, { on: true, s: p.s + 1.2, lat: p.lat + 0.3, y: p.y + 0.95, v: p.v + 26, vl: 0, t: 2.4, tgt: t }); r.m.visible = true; this.flash(m, 1.6); } }
    else if (id === 'arc') {
      const hits = []; let from = m, cur = t; for (let i = 0; i < 2 + mk(id) && cur; i++) { hits.push(cur); const to = this.at(cur, 0.8, new THREE.Vector3()); g.emit('arc', [from, to]); from = to; const f0 = cur; cur = this.foes().filter((f) => !hits.includes(f) && Math.hypot(f.s - f0.s, f.lat - f0.lat) < 24).sort((x, y) => Math.abs(x.s - f0.s) - Math.abs(y.s - f0.s))[0]; }
      if (!hits.length) g.emit('arc', [m, toWorld(p.s + 14, p.lat + (Math.random() - 0.5) * 8, p.y + Math.random() * 2, new THREE.Vector3())]); hits.forEach((f, i) => this.hit(f, dmgOf(id) * (1 - i * 0.15), Math.sign(f.lat - p.lat) || 1, 6, 'arc'));
    }
  }
  /** Shots without a raider in the sights set off the first barrel in line. */
  barrel(wid, range) { const g = this.g, p = g.p, O = g.world.obstacles; for (let i = g.oi; i < O.length && O[i].s < p.s + range; i++) { const o = O[i]; if (!o.alive || o.s < p.s + 5 || Math.abs(o.lat - p.lat) > wid) continue; if (o.name === 'navalmine') { g.kill(o); this.blast(o.s, o.lat, 5.5, 2, { size: 0.7, how: 'barrel' }); } else if (o.kind === 'solid') { toWorld(o.s, o.lat, terrain(o.s, o.lat) + 0.8, _a); g.fx.sparks(_a.x, _a.y, _a.z, 0, 2, 0, 5, 5); } return; } }

  // ───────── things in flight ─────────
  mark(type, s, lat, T, from = null) { const m = this.marks.find((x) => x.t < 0); if (!m || s > FINISH - 60) return; const L = Math.min(limitAt(s) - 1, 15); Object.assign(m, { type, s, lat: clamp(lat, -L, L), t: T, T, from: from && from.clone(), dir: Math.random() - 0.5 }); m.m.material.color.setRGB(...RING[type]); m.m.visible = true; this.g.emit('mark', type); }
  layMine(s, lat) { const b = this.mines.find((x) => !x.on); if (b) { Object.assign(b, { on: true, hostile: true, s, lat, t: 14, arm: 0.5 }); b.m.visible = true; } }
  stepFlight(dt) {
    const g = this.g, p = g.p;
    for (const r of this.rockets) if (r.on) {
      r.t -= dt; r.v = Math.min(p.v + 95, r.v + 130 * dt); const f = r.tgt && !r.tgt.dead ? r.tgt : null, was = r.s; r.s += r.v * dt; if (f) { const tt = Math.max(0.06, (f.s - r.s) / Math.max(10, r.v - f.v)); r.vl = damp(r.vl, clamp((f.lat - r.lat) / tt, -34, 34), 9, dt); } else r.vl *= 1 - 2 * dt; r.lat += r.vl * dt;
      const gy = height(clamp(r.s, 0, FINISH + 200), r.lat); r.y = damp(r.y, f ? f.y + 0.9 : r.t < 1 ? gy : gy + 1.1, 5, dt); if (r.y < gy + 0.2) r.y = gy + 0.2; toWorld(r.s, r.lat, r.y, r.m.position); r.m.rotation.set(0, theta(r.s) - Math.atan2(r.vl, r.v), 0);
      const h = theta(r.s); g.fx.spawn(2, r.m.position.x - Math.sin(h) * 0.5, r.y, r.m.position.z - Math.cos(h) * 0.5, Math.sin(h) * p.v * 0.7, 0, Math.cos(h) * p.v * 0.7, 0.16, 0.4, 0.14, 1, 0, 0); if (Math.random() < 0.7) g.fx.spawn(1, r.m.position.x, r.y, r.m.position.z, Math.sin(h) * 9, 0.4, Math.cos(h) * 9, 0.14, 1.3, 0.8, 0.45, 1, -0.2);
      let boom = r.t <= 0 || (f && r.s > f.s - f.half * 0.7 && Math.abs(r.lat - f.lat) < f.wid + 1.6); for (let i = g.oi; !boom && i < g.world.obstacles.length && g.world.obstacles[i].s < r.s + 1; i++) { const o = g.world.obstacles[i]; if (o.alive && o.s > was - 1 && Math.abs(o.lat - r.lat) < o.r && r.y - gy < o.h) boom = true; }
      if (boom) { r.on = false; r.m.visible = false; this.blast(r.s, r.lat, 6, dmgOf('rockets'), { size: 0.95, how: 'rocket' }); }
    }
    for (const b of this.mines) if (b.on) {
      b.t -= dt; b.arm -= dt; toWorld(b.s, b.lat, height(b.s, b.lat), b.m.position); b.m.rotation.y = b.s; let go = false;
      if (b.arm <= 0) { if (b.hostile) go = g.state === 'ride' && p.wipe <= 0 && Math.abs(b.s - p.s) < 1.5 && Math.abs(b.lat - p.lat) < 1.15 && p.y - b.m.position.y < 1; else go = g.foes.some((f) => !f.dead && Math.abs(f.s - b.s) < f.half + 1.6 && Math.abs(f.lat - b.lat) < f.wid + 2.1); }
      if (go) { b.on = false; b.m.visible = false; this.blast(b.s, b.lat, b.hostile ? 2.4 : 5.5, dmgOf('mines'), { hostile: b.hostile, size: 0.8, how: 'mine', hurt: 17 }); } else if (b.t < 0 || b.s < p.s - 120) { b.on = false; b.m.visible = false; }
    }
    for (const m of this.marks) {
      if (m.t < 0) continue; m.t -= dt; const gy = height(m.s, m.lat), k = Math.max(0, m.t / m.T), R = RAD[m.type]; toWorld(m.s, m.lat, gy + 0.12, _a); m.m.position.copy(_a); m.m.scale.setScalar(R + 5 * k); m.m.material.opacity = (0.35 + 0.65 * (1 - k)) * (m.type === 'bolt' && Math.random() < 0.3 ? 0.4 : 1);
      if (m.type === 'meteor') { const h = m.t * 62, bx = _a.x + m.t * 26 * m.dir, bz = _a.z + m.t * 20; for (let i = 0; i < 2; i++) g.fx.fire(bx, gy + h + 1, bz, 2.1); if (Math.random() < 0.5) g.fx.smoke(bx, gy + h + 3, bz, 1.8); }
      else if (m.type === 'bomb' && m.from) { _b.lerpVectors(_a, m.from, k); _b.y += Math.sin(k * Math.PI) * 9; g.fx.fire(_b.x, _b.y, _b.z, 0.8); } else if (m.type === 'bolt' && Math.random() < 0.5) g.fx.sparks(_a.x, gy + 0.2, _a.z, 0, 2, 0, 1, 3);
      if (m.t > 0) continue; m.t = -1; m.m.visible = false; if (m.type === 'bolt') g.emit('strike', _a.clone());
      const d = this.blast(m.s, m.lat, R, 3, { hostile: true, size: m.type === 'meteor' ? 1.1 : m.type === 'bolt' ? 0.45 : 0.7, how: m.type, hurt: m.type === 'bomb' ? 14 : 20 }); if (d >= R && d < R * 2 && g.state === 'ride') g.add(150, 'dodge');
    }
  }
  // ───────── what the map itself throws ─────────
  stepSky(dt) {
    const g = this.g, p = g.p; if (g.state !== 'ride' || g.time < 6) return; const w = weatherAt(p.s, _w), H = MAP.hazard;
    if ((H === 'meteor' || (H === 'bolt' && w.bolt > 0.3)) && (this.hazT -= dt) < 0) { const open = typeAt(p.s) === 0; this.hazT = H === 'meteor' ? (open ? 0.75 + Math.random() * 0.7 : 1.7 + Math.random() * 1.6) : (1.3 + Math.random() * 1.5) / w.bolt; const T = 1.55, s = p.s + p.v * T + (Math.random() - 0.35) * 26; this.mark(H, s, p.lat + (Math.random() - 0.5) * (Math.random() < 0.35 ? 5 : 22), T); }
    if (w.twist && typeAt(p.s) % 3 === 0 && p.s < FINISH - 700 && (this.twT -= dt) < 0) { this.twT = (11 + Math.random() * 8) / w.twist; const t = this.twisters.find((x) => !x.on); if (t) { const sd = Math.random() < 0.5 ? -1 : 1; Object.assign(t, { on: true, s: p.s + 290 + Math.random() * 60, lat: sd * (26 + Math.random() * 14), vl: -sd * (5 + Math.random() * 3.5), life: 15, age: 0, seed: Math.random() * 9 }); g.emit('twister'); } }
  }
  stepTwisters(dt) {
    const g = this.g, p = g.p; for (const t of this.twisters) {
      if (!t.on) continue; t.life -= dt; t.age += dt; t.lat += (t.vl + Math.sin(t.age * 1.3 + t.seed) * 5) * dt; t.s += Math.sin(t.age * 0.8) * 5 * dt; if (t.life < 0 || t.s < p.s - 90) { t.on = false; continue; }
      const y = terrain(t.s, clamp(t.lat, -150, 150)); toWorld(t.s, t.lat, y, _a); for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28; g.fx.spawn(MAP.lava && Math.random() < 0.6 ? 2 : 0, _a.x + Math.cos(a) * 4, y + 0.4, _a.z + Math.sin(a) * 4, -Math.sin(a) * 17, 4 + Math.random() * 9, Math.cos(a) * 17, 1, 3, 0.8 + Math.random() * 0.6, 0.35, 0.6, -1); } if (Math.random() < dt * 5) g.debris.burst(_a.x, y + 2, _a.z, -10, 8, 2, 12);
      const dx = t.lat - p.lat, ds = t.s - p.s, d = Math.hypot(dx, ds); if (g.state === 'ride' && p.wipe <= 0) { if (d < 26) p.vlat += Math.sign(dx) * (1 - d / 26) * 15 * dt; if (d < 5 && p.grounded) { p.grounded = false; p.airT = 0; p.vy = 11; p.y += 0.3; p.vlat = -Math.sign(dx || 1) * 5; g.hurt(12, 'twister'); g.emit('flung'); } else if (d < 9 && !t.kissed) { t.kissed = true; g.add(400, 'eye'); } }
      for (const f of g.foes) if (!f.dead && !f.elite && Math.hypot(f.s - t.s, f.lat - t.lat) < 6) g.destroy(f, 'twister');
    }
  }
  stepFury(dt, inp) {
    const g = this.g; if (this.furyT > 0) { this.furyT -= dt; this.fury = Math.max(0, this.furyT / 4); g.combo = Math.max(g.combo, 2); g.comboT = 4; if (this.furyT <= 0) { this.fury = 0; g.emit('furyend'); } } else if (inp.fury && this.fury >= 1 && g.state === 'ride' && g.p.wipe <= 0) { this.furyT = 4; g.p.hp = Math.min(100, g.p.hp + 20); for (const f of g.foes) if (!f.dead && !f.elite && Math.abs(f.s - g.p.s) < 60) { f.stun = 1.4; f.mode = 'reel'; f.vl = (Math.sign(f.lat - g.p.lat) || 1) * 5; } g.emit('fury'); }
  }
  step(dt, inp) { if (inp.slot != null) { this.swap(0, inp.slot); inp.slot = null; } if (inp.swap) { this.swap(inp.swap); inp.swap = 0; } this.fire(inp, dt); this.special(inp, dt); this.stepHook(dt, inp); this.stepFlight(dt); this.stepSky(dt); this.stepTwisters(dt); this.stepFury(dt, inp); }
}
