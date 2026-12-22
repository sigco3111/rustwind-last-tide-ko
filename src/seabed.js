// Where everything stands: the four kinds of seabed, what lies on the road, what can be picked up, and what is alive.
// Road space: s forward, lat to the right. In the models +X is the driver's left, so a house on the right (lat > 0) faces the road with yaw 0.
import * as THREE from 'three';
import { G, models, propMaterial } from './gfx.js';
import { END, FINISH, LENGTH, RAMPS, ZONES, height, roadY, terrain, theta, toWorld, typeAt } from './route.js';
import { MAP, mapId } from './maps.js';
import { clamp, lerp, mulberry32, smoothstep } from './math.js';

const rnd = mulberry32(MAP.seed), R = (a, b) => a + (b - a) * rnd(), pick = (a) => a[(rnd() * a.length) | 0], coin = () => (rnd() < 0.5 ? -1 : 1);
const sea = mapId === 'sea', frost = mapId === 'frost', ember = mapId === 'ember', black = mapId === 'black';

export const RANGE = { seamount_a: 9000, seamount_b: 9000, reef_a: 1700, reef_b: 1700, pinnacle: 1900, reef_arch: 1700, lastlight: 4000, walker: 3000, wreck_ship: 1700, wreck_sub: 1500, whale: 1500, angler: 1500, conch: 1700, ammonite: 1500, standing_wave: 1700, smoker: 1300, masthouse: 1500, bellhouse: 800, hullhouse: 800, shellshop: 800, chain_arch: 1500, gate: 1500, rig: 2600, anchor: 1300, kelp: 900, coral_table: 700, coral_tree: 700, coral_fan: 620, coral_tube: 520, coral_brain: 520, tubeworms: 420, anemone: 240, clam: 360, pillow: 520, berg: 900, boulder_a: 560, boulder_b: 560, boulder_c: 620, lampline: 700, bellbuoy: 800, skiff2: 700, ramp2: 900, bystander: 260, navalmine: 460, urchin: 460, trove: 700, airbell: 700, pearl: 420, ammonite_s: 130, reef_s: 160, tube_s: 170 };
export const isStone = (n) => /^(reef|pinnacle|seamount|boulder|pillow)/.test(n);
const STONE = { sea: 0xffe6da, frost: 0x86aabf, ember: 0x57465f, black: 0x3d4f7c }[mapId];
const BONE = new THREE.Color(...{ sea: [1.75, 1.42, 1.12], frost: [1.1, 1.15, 1.2], ember: [1.25, 1.0, 0.95], black: [0.85, 1.0, 1.2] }[mapId]);
export const OPTS = {
  stone: { all: true, dust: sea ? 0.25 : frost ? 0.85 : 0.12, rust: 0 }, seamount: { all: true, dust: frost ? 0.8 : 0.1, rust: 0, big: 0.12 },
  bystander: { dust: 0, sway: 1, rust: 0 }, kelp: { sway: 0.16, dust: 0, rust: 0, double: true }, anemone: { sway: 0.25, dust: 0, rust: 0 }, jelly: { dust: 0, rust: 0, double: true },
  coral: { dust: 0.12, rust: 0 }, bone: { all: true, dust: 0.12, rust: 0, big: 0.6 }, ice: { dust: 0.2, rust: 0, big: 0.5 }, wreck: { big: 0.5, dust: 0.25, double: true }, shell: { dust: 0.15, rust: 0.2, big: 0.6 }, big: { big: 0.45, dust: 0.2 }, house: { dust: 0.18, double: true },
};
export const optsOf = (n) => n.startsWith('seamount') ? OPTS.seamount : isStone(n) ? OPTS.stone : OPTS[n] || (/^(coral|tubeworms|clam|tube_s|reef_s)/.test(n) ? OPTS.coral : /^(whale|angler|ammonite)/.test(n) ? OPTS.bone : /^(standing_wave|berg)/.test(n) ? OPTS.ice : /^wreck|skiff/.test(n) ? OPTS.wreck : /^conch/.test(n) ? OPTS.shell : /^(rig|lastlight|walker|gate|chain_arch)/.test(n) ? OPTS.big : /house|shop/.test(n) ? OPTS.house : { dust: 0.15 });
export const castsShadow = (n) => !/seamount|bystander|pearl|_s$|anemone/.test(n);

const PAINT = [0xb8351f, 0xe6d9ba, 0x1c5f6b, 0xd8a21e, 0x2f4a6a, 0xc46a74, 0x4b8a7c], HULLS = [0x9c3a26, 0x2f5a66, 0xd9cdb0, 0x3a4660, 0xb98a3a];
const CORAL = { sea: [0xff8a6a, 0xff6f7d, 0xffc07a, 0xf3a0c0, 0xd05a48, 0xfff0dc, 0xc987d8, 0xf7d26a], frost: [0xcfe8f2, 0xa5cfe0, 0xe8f4fa], ember: [0xb03a2a, 0xd8a23a, 0x8a4a7a, 0x5a4a62], black: [0x3f63b8, 0x7a48c0, 0x2f8fae, 0x54407a] }[mapId];

export function populate(P) {
  const { small } = P, solid = (r, h, len, kind) => ({ r, h, len, kind });
  const add = (n, s, lat, o = {}) => P.add(n, s, lat, isStone(n) && o.tint === undefined ? { ...o, tint: STONE } : /^(whale|angler|ammonite)$/.test(n) && o.tint === undefined ? { ...o, tint: BONE } : o);
  const nearRamp = (s, a = 40, b = 130) => RAMPS.some((r) => s > r[0] - a && s < r[0] + b);
  const free = (s, lat, gap) => !P.obstacles.some((o) => Math.abs(o.s - s) < gap && Math.abs(o.lat - lat) < o.r + 2.2) && !RAMPS.some((r) => s > r[0] - 28 && s < r[0] + 95 && Math.abs(lat - r[1]) < 6);
  small('ammonite_s', 'ammonite', 0.03); small('reef_s', 'coral_brain', 0.05); small('tube_s', 'coral_tube', 0.09);
  P.tunnel = undefined;

  // ── seamounts on the horizon ──
  for (let s = -700; s < 8200; s += 640) for (const sd of [-1, 1]) add(rnd() < 0.5 ? 'seamount_a' : 'seamount_b', clamp(s + R(-180, 180), -190, 7190), sd * R(470, 1050), { y: -30, yaw: R(0, 6), scale: [R(0.9, 1.9), R(0.6, 1.5), R(0.9, 1.9)] });
  for (let i = 0; i < 7; i++) add(pick(['seamount_a', 'seamount_b']), 7190, R(-900, 900) + (i % 2 ? 280 : -280), { y: -30, yaw: R(0, 6), scale: [1.6, R(0.8, 1.4), 1.6] });
  for (const [s, lat] of RAMPS) add('ramp2', s, lat, { dy: 0.02, tint: pick(PAINT) });
  add('gate', 70, 0, {});

  // ── living things in groups, thicker close to the road ──
  const coral = (s, lat, k = 1) => { const n = pick(['coral_table', 'coral_tree', 'coral_fan', 'coral_fan', 'coral_tube', 'coral_brain', 'coral_tree']); add(n, s, lat, { yaw: n === 'coral_fan' ? R(-0.5, 0.5) : R(0, 6), scale: R(0.75, 1.55) * k, dy: -0.15, tint: pick(CORAL) }); };
  const garden = (s, lat, n, k = 1) => { for (let i = 0; i < n; i++) coral(s + R(-6, 6), lat + R(-4, 4) * Math.sign(lat), k * R(0.7, 1.1)); if (rnd() < 0.5) add('clam', s + R(-4, 4), lat - Math.sign(lat) * R(2, 4), { yaw: R(0, 6), scale: R(0.8, 1.7), dy: -0.1 }); };
  const waves = (s, sd, lat, k = 1) => add('standing_wave', s, sd * lat, { yaw: (sd > 0 ? Math.PI : 0) + R(-0.12, 0.12), scale: [k, k * R(0.85, 1.35), R(0.85, 1.1)], dy: -0.8 });
  const vents = (s, lat, k = 1) => { const it = add('smoker', s, lat, { yaw: R(0, 6), scale: [k, k * R(0.8, 1.5), k], dy: -0.4 }); P.vents.push({ s, p: new THREE.Vector3(0.6, 15.2, 0).applyMatrix4(it.mat), k }); add('pillow', s + R(-6, 6), lat + R(5, 8) * coin(), { yaw: R(0, 6), scale: R(0.9, 1.7) }); if (rnd() < 0.8) add('tubeworms', s + R(-5, 5), lat - Math.sign(lat) * R(5, 8), { yaw: R(0, 6), scale: R(0.9, 1.6), dy: -0.1 }); };
  const life = (s, lat, k = 1) => { // what grows here depends on how deep the road is
    if (sea) garden(s, lat, 1 + ((rnd() * 3) | 0), k);
    else if (frost) { add(rnd() < 0.7 ? 'berg' : 'boulder_c', s, lat, { yaw: R(0, 6), scale: R(0.6, 1.5) * k, dy: -0.3 }); if (rnd() < 0.3) add('coral_fan', s + 5, lat + 2 * Math.sign(lat), { yaw: R(-0.5, 0.5), scale: R(0.8, 1.4), tint: pick(CORAL) }); }
    else if (ember) { const q = rnd(); add(q < 0.4 ? 'tubeworms' : q < 0.8 ? 'pillow' : 'boulder_c', s, lat, { yaw: R(0, 6), scale: R(0.8, 1.7) * k, dy: -0.1 }); if (q < 0.3) add('tubeworms', s + R(2, 4), lat + R(-2, 2), { yaw: R(0, 6), scale: R(0.6, 1.1) }); }
    else { const q = rnd(); if (q < 0.45) add('anemone', s, lat, { yaw: R(0, 6), scale: R(1.6, 3.4) * k, dy: -0.1 }); else if (q < 0.65) add('tubeworms', s, lat, { yaw: R(0, 6), scale: R(0.9, 1.8), dy: -0.1 }); else if (q < 0.85) coral(s, lat, k); else add('clam', s, lat, { yaw: R(0, 6), scale: R(1.2, 2.6), dy: -0.1 }); }
  };
  const lighthouse = (s, lat, sc, yaw = R(0, 6)) => { const it = add('walker', s, lat, { yaw, scale: sc, dy: -0.6, tint: pick(PAINT) }); P.beams.push({ s, p: new THREE.Vector3(0, 31.2, 0).applyMatrix4(it.mat), k: sc, w: R(0.35, 0.6) * coin(), a: R(0, 6) }); return it; };
  const chains = (s) => { while (nearRamp(s)) s += 25; add('chain_arch', s, 0, { yaw: R(-0.05, 0.05), dy: -0.2 }); for (const sd of [-1, 1]) P.obstacles.push({ s, lat: sd * 13.6, r: 1.3, len: 1.4, h: 9, kind: 'solid', name: 'arch', alive: true }); };
  /** Bells to hook with the harpoon. */
  const bells = (a, b, lat) => { let sd = coin(); for (let s = a; s < b; s += R(190, 270)) { if (nearRamp(s, 20, 60)) continue; sd = -sd; const sc = 1.25, l = sd * lat, it = add('bellbuoy', s, l, { yaw: R(0, 6), scale: sc, dy: 0, roll: R(-0.06, 0.06), solid: solid(1.4, 3) }); P.hooks.push({ bell: true, s, lat: l, y: terrain(s, l) + 2.9 * sc, it }); } };

  const OPEN = (a, b) => {
    const put = (n, s, l, o) => (s < b - 70 ? add(n, s, l, o) : null);
    put('conch', a + 318, -36, { yaw: Math.PI + 0.5, scale: 1.7, dy: -1.6 }); put('ammonite', a + 236, 25, { yaw: 0.55, roll: 0.2, scale: 1.5, dy: -1.6 });
    put('whale', a + 706, 0, { scale: 1.3, dy: -0.3 });
    for (let i = 0; i < 11; i++) for (const sd of [-1, 1]) { const k = Math.sin(Math.PI * (i + 1.4) / 13) ** 0.7; if (k > 0.55) P.obstacles.push({ s: a + 706 + i * 3.9 + 0.7, lat: sd * 9.0 * k, r: 0.35, len: 0.4, h: 9, kind: 'solid', name: 'whale', alive: true }); }
    if (a + 960 < b - 80) lighthouse(a + 960, 62, 1.25);
    put('wreck_ship', a + 1165, 44, { yaw: 2.6, roll: -0.24, dy: -1.8, scale: 1.5, tint: 0x9c3a26 }); put('wreck_sub', a + 500, 52, { yaw: 0.9, roll: 0.2, dy: -1.6, scale: 1.4 }); put('angler', a + 1345, -31, { yaw: -0.45, scale: 1.35, dy: -1.2 }); put('ammonite', a + 1010, -44, { yaw: 1.2, roll: -0.3, scale: 2.4, dy: -5 }); put('wreck_ship', a + 1290, -96, { yaw: 1.2, roll: 0.3, dy: -2.5, scale: 1.8, tint: 0x2f5a66 }); put('conch', a + 860, 120, { yaw: 2, scale: 2.6, dy: -4 });
    for (const f of [0.26, 0.64, 0.88]) chains(a + (b - a) * f);
    for (let s = a + 95; s < b - 50; s += R(11, 24)) { const sd = coin(); life(s, sd * R(14.5, 22)); if (rnd() < 0.75) life(s + R(-5, 5), -sd * R(16, 34), 1.2); if (rnd() < 0.6) life(s, sd * R(30, 62), 1.6); }
    if (sea) for (let s = a + 120; s < b - 60; s += R(26, 52)) { const sd = coin(), l = sd * R(34, 70); for (let i = 0; i < 4; i++) add('kelp', s + R(-7, 7), l + R(-6, 6), { yaw: R(0, 6), scale: R(0.8, 1.5), dy: -0.5 }); }
    if (frost) for (const sd of [-1, 1]) for (let s = a + 110; s < b - 60; s += R(34, 66)) { waves(s, sd, R(25, 31), R(0.8, 1.15)); if (rnd() < 0.8) waves(s + R(-10, 10), sd, R(56, 84), R(1.3, 2.1)); }
    if (ember) for (let s = a + 110; s < b - 60; s += R(24, 44)) { const sd = coin(); vents(s, sd * R(22, 34), R(0.8, 1.3)); if (rnd() < 0.8) vents(s + 12, -sd * R(40, 80), R(1.3, 2.2)); }
    if (black) for (let s = a + 100; s < b - 60; s += R(24, 40)) { const sd = coin(), l = sd * R(26, 66); for (let i = 0; i < 3; i++) add('kelp', s + R(-6, 6), l + R(-6, 6), { yaw: R(0, 6), scale: R(0.9, 1.7), dy: -0.5, tint: 0x4a78b8 }); }
    for (let s = a + 170; s < b - 90; s += R(120, 210)) { const sd = coin(); add('skiff2', s, sd * R(17, 30), { yaw: R(0, 6), roll: sd * R(0.3, 0.7), dy: -0.3, scale: R(1.2, 1.7), tint: pick(PAINT) }); if (rnd() < 0.6) add('wreck_sub', s + 40, -sd * R(60, 110), { yaw: R(0, 6), roll: R(-0.4, 0.4), dy: -3, scale: R(1, 1.6) }); }
    bells(a + 200, b - 120, 12.2);
  };

  const TRENCH = (a, b) => {
    const put = (n, s, l, o) => (s < b - 70 ? add(n, s, l, o) : null);
    for (let s = a - 10; s < b - 10; s += R(14, 23)) for (const sd of [-1, 1]) { if (rnd() < 0.16) continue; add(rnd() < 0.55 ? 'reef_a' : 'reef_b', s + R(-5, 5), sd * R(32, 40), { yaw: R(0, 6), dy: -5, scale: [R(0.8, 1.25), R(0.9, 1.6), R(0.8, 1.25)] }); }
    for (let s = a + 40; s < b - 50; s += R(60, 120)) add('pinnacle', s, coin() * R(23.5, 27), { yaw: R(0, 6), dy: -2, scale: [R(0.7, 1.1), R(0.6, 1.2), R(0.7, 1.1)] });
    put('reef_arch', a + 225, 0, { scale: [1.0, 1.15, 1.4], dy: -1 }); put('reef_arch', a + 990, 0, { scale: [1.05, 1.45, 1.7], dy: -1, yaw: 0.12 }); put('reef_arch', a + 1430, 0, { scale: [1.0, 1.25, 1.3], dy: -1, yaw: -0.1 });
    // ships that fell in and got stuck between the walls, high enough to ride under
    put('wreck_ship', a + 628, 2, { y: roadY(a + 628) + 12.5, yaw: Math.PI / 2 + 0.2, tilt: 0.13, roll: 0.3, scale: 1.65, tint: 0x9c3a26 }); put('wreck_sub', a + 1215, -3, { y: roadY(a + 1215) + 15, yaw: -Math.PI / 2 + 0.3, tilt: -0.16, scale: 1.5 });
    for (let s = a + 22; s < b - 20; s += R(9, 18)) { const sd = coin(), l = sd * R(17.6, 22.5); if (frost) add('berg', s, l, { yaw: R(0, 6), scale: R(0.5, 1.2), dy: -0.3 }); else life(s, l, 0.75); if (rnd() < 0.5) add(pick(['boulder_a', 'boulder_b', 'boulder_c']), s + 5, -sd * R(17.4, 22), { yaw: R(0, 6), scale: R(0.8, 1.8), dy: -0.3 }); }
    if (frost) for (let s = a + 90; s < b - 60; s += R(90, 150)) waves(s, coin(), 25, 0.9);
    if (ember) for (let s = a + 60; s < b - 60; s += R(45, 80)) vents(s, coin() * R(20, 23), R(0.7, 1.05));
    bells(a + 150, b - 120, 12.4);
  };

  const HARBOUR = (a, b) => {
    const Z = a + 40; add('gate', Z - 8, 0, { scale: [1.05, 1.15, 1.1] });
    const HOUSE = [['hullhouse', 13.2, 16.4], ['shellshop', 11.4, 15.6], ['bellhouse', 8.2, 15.9], ['masthouse', 8.0, 15.4]];
    for (const sd of [-1, 1]) {
      const yaw = sd > 0 ? 0 : Math.PI; let s = Z + 8, last = '';
      while (s < b - 50) { let h = pick(HOUSE); if (h[0] === last) h = pick(HOUSE); last = h[0]; const [n, L, l] = h; add(n, s + L / 2, sd * l, { yaw: yaw + R(-0.05, 0.05), tint: pick(n === 'hullhouse' ? HULLS : PAINT), scale: R(0.96, 1.06) }); s += L + R(0.2, 2.6); }
      for (let q = Z; q < b - 30; q += R(13, 20)) { const n = pick(['masthouse', 'masthouse', 'bellhouse', 'hullhouse']); add(n, q, sd * R(26, 31), { yaw: yaw + R(-0.3, 0.3), tint: pick(PAINT), scale: R(1.1, 1.5), y: terrain(q, sd * 28) + R(0, 2.5) }); if (rnd() < 0.55) add(pick(['masthouse', 'hullhouse', 'bellhouse']), q + 5, sd * R(40, 54), { yaw: yaw + R(-0.3, 0.3), tint: pick(PAINT), scale: R(1.4, 2.0) }); }
      for (let q = Z + 5; q < b - 40; q += R(2.4, 7)) { const g = 1 + ((rnd() * 3.2) | 0); for (let i = 0; i < g; i++) add('bystander', q + R(-0.9, 0.9), sd * R(10.9, 12.0), { yaw: (sd > 0 ? 1 : -1) * Math.PI / 2 + R(-0.7, 0.7), scale: R(0.88, 1.1), dy: 0, tint: pick([0x1c4a52, 0xd8a21e, 0xb8351f, 0xe6d9ba, 0x3a4660, 0x6a7a5a]) }); }
      for (let q = Z + 4; q < b - 40; q += R(9, 20)) { const n = pick(['trove_', 'coral_tube', 'anemone', 'clam', 'boulder_b']); if (n !== 'trove_') add(n, q, sd * R(10.9, 11.6), { yaw: R(0, 6), scale: n === 'coral_tube' ? 0.42 : R(0.5, 0.7), dy: -0.05, tint: n === 'coral_tube' ? pick(CORAL) : n[0] === 'b' ? STONE : 0xffffff }); }
    }
    for (const s of [235, 585, 950, 1290, 1620]) if (a + s < b - 70) chains(a + s);
    for (const [s, l, sc] of [[420, -62, 2.4], [1080, 66, 2.8]]) if (a + s < b - 60) add('conch', a + s, l, { yaw: l > 0 ? 0.3 : Math.PI - 0.3, scale: sc, dy: -2 });
    if (a + 760 < b - 60) lighthouse(a + 760, 70, 1.5); if (black) { lighthouse(a + 300, 84, 1.8); lighthouse(a + 1180, -80, 1.7); for (let s = Z; s < b - 40; s += R(36, 60)) for (const sd of [-1, 1]) add(pick(['masthouse', 'conch', 'masthouse']), s, sd * R(60, 96), { yaw: R(0, 6), scale: R(2.2, 3.4), dy: -3, tint: pick(PAINT) }); }
    if (a + 1120 < b) add('wreck_ship', a + 1120, -74, { yaw: 0.2, dy: -1, scale: 2.0, tint: 0xd9cdb0 });
    bells(a + 260, b - 140, 9.6);
  };

  const ANCHORS = (a, b) => {
    // lighthouses that got up and walked: two of them stand over the road
    for (const s of [305, 890]) if (a + s < b - 90) { let q = a + s; while (nearRamp(q, 40, 90)) q += 20; lighthouse(q, 0, 1.55, Math.PI / 4 * 0); for (const x of [-1, 1]) for (const z of [-1, 1]) P.obstacles.push({ s: q + z * 13.6, lat: x * 15.8, r: 1.8, len: 1.8, h: 12, kind: 'solid', name: 'walker', alive: true }); }
    for (const [s, l, sc] of [[480, -98, 1.5], [1140, -110, 1.9], [1380, 96, 1.4]]) if (a + s < b) lighthouse(a + s, l, sc);
    for (const [s, l, sc] of [[150, 126, 1.2], [730, 120, 1.25]]) if (a + s < b) add('rig', a + s, l, { yaw: R(-0.6, 0.6), scale: sc, dy: -4, tint: pick(PAINT) });
    for (let s = a + 70; s < b - 50; s += R(26, 46)) { const sd = coin(); add('anchor', s, sd * R(20, 36), { yaw: R(0, 6), roll: R(-0.6, 0.6), tilt: R(-0.3, 0.3), scale: R(1.6, 3.4), dy: -1.4 }); if (rnd() < 0.6) add('anchor', s + 14, -sd * R(38, 80), { yaw: R(0, 6), roll: R(-0.7, 0.7), scale: R(3, 5.5), dy: -3 }); }
    for (const f of [0.18, 0.42, 0.72]) chains(a + (b - a) * f);
    for (let s = a + 40; s < b - 40; s += 40) { const sd = (Math.round(s / 40) % 2) * 2 - 1; if (P.obstacles.some((o) => o.name === 'walker' && Math.abs(o.s - s) < 5)) continue; add('lampline', s, sd * 13.2, { yaw: sd > 0 ? 0 : Math.PI, dy: -0.1, solid: solid(0.3, 8) }); }
    for (let s = a + 60; s < b - 40; s += R(18, 34)) life(s, coin() * R(15, 30), 1.1);
    if (frost) for (let s = a + 100; s < b - 60; s += R(70, 130)) waves(s, coin(), R(40, 60), R(1.1, 1.7)); if (ember) for (let s = a + 80; s < b - 50; s += R(40, 70)) vents(s, coin() * R(26, 60), R(1, 1.9));
    for (const [s, l] of [[600, -52], [1240, 50]]) if (a + s < b) add(pick(['wreck_sub', 'wreck_ship']), a + s, l, { yaw: R(0, 6), roll: 0.3, dy: -1.8, scale: 1.5, tint: pick(HULLS) });
    bells(a + 140, b - 100, 11.8);
  };
  ZONES.forEach((z, i) => [OPEN, TRENCH, HARBOUR, ANCHORS][z.type](z.s, ZONES[i + 1]?.s ?? END + 60));

  // ── the lock at the end of the road ──
  add('lastlight', FINISH + 9, 0, { dy: -0.5 });
  P.walls.push({ a: FINISH, b: LENGTH, lat: -11.2, t: 0.8 }, { a: FINISH, b: LENGTH, lat: 11.2, t: 0.8 });
  for (let s = FINISH + 6; s < FINISH + 75; s += 2.4) for (const sd of [-1, 1]) if (rnd() < 0.8) add('bystander', s, sd * R(9.2, 10.3), { yaw: sd * Math.PI / 2, dy: 0, tint: pick([0x1c4a52, 0xd8a21e, 0xb8351f, 0xe6d9ba]) });

  // ── on the road: always leave a clean line ──
  const lanes = (s) => [14, 11, 8.6, 11.5][typeAt(s)]; let lastLat = 0;
  for (let s = 420; s < FINISH - 90; s += R(34, 74) * (s < 900 ? 1.5 : 1)) {
    const z = typeAt(s), L = lanes(s); let lat = R(-L, L); if (Math.abs(lat - lastLat) < 4) lat = clamp(-lat, -L, L); lastLat = lat; if (!free(s, lat, 14)) continue; const k = rnd(), yaw = R(0, 6.28);
    if (k < 0.18) add('skiff2', s, lat, { yaw: R(-0.6, 0.6) + (rnd() < 0.5 ? Math.PI : 0), roll: R(-0.12, 0.12), tint: pick(PAINT), dy: -0.05, solid: solid(1.35, 1.5, 2.6) });
    else if (k < 0.38) { const n = 2 + ((rnd() * 3) | 0); for (let i = 0; i < n; i++) add('navalmine', s + R(-0.6, 0.6), clamp(lat + (i - n / 2) * 1.25, -L, L), { yaw, dy: 0, scale: 1.1, solid: solid(0.5, 1.1, 0.5, 'barrel') }); }
    else if (k < 0.56) add(frost ? 'berg' : ember ? 'pillow' : pick(['boulder_a', 'boulder_b']), s, lat, { yaw, scale: frost ? 0.5 : ember ? 0.6 : R(0.95, 1.3), dy: -0.15, solid: solid(1.5, 1.5) });
    else if (k < 0.74) for (let i = -1; i <= 1; i++) add('urchin', s + R(-0.5, 0.5), clamp(lat + i * 1.9, -L, L), { yaw: R(0, 6), dy: 0, solid: solid(0.8, 1.2, 0.8, 'spikes') });
    else if (k < 0.87) add(ember || black ? 'tubeworms' : 'coral_tube', s, lat, { yaw, dy: -0.05, scale: 0.42, tint: ember || black ? 0xffffff : pick(CORAL), solid: solid(0.8, 1.8, 0.8, 'barrel') });
    else if (z >= 1) add('boulder_c', s, (lat < 0 ? -1 : 1) * (L - 1.5), { yaw: R(0, 6), scale: 1.05, solid: solid(2.6, 2, 2) });
  }

  // ── pickups ──
  let side = 1;
  for (let s = 330; s < FINISH - 120; s += R(185, 250)) { let lat = side * R(2.5, 7); side = -side; for (let i = 0; i < 12 && !free(s, lat, 9); i++) lat = R(-9, 9); P.pickups.push({ s, lat, kind: 'can', it: add('airbell', s, lat, { dy: 0.3, yaw: 0.6, scale: 1.25 }), y: 0, alive: true }); }
  for (let s = 240; s < FINISH - 60; s += R(95, 150)) { const lat0 = R(-8, 8), dl = R(-0.5, 0.5); for (let i = 0; i < 5; i++) { const q = s + i * 7, l = clamp(lat0 + dl * i * 2, -10, 10); if (free(q, l, 4)) P.pickups.push({ s: q, lat: l, kind: 'scrap', it: add('pearl', q, l, { dy: 0.25, scale: 1.15, yaw: Math.PI }), alive: true, y: 0 }); } }
  for (const [s, lat] of RAMPS) for (let i = 0; i < 6; i++) { const q = s + 20 + i * 9, y = height(q, lat) + 2.8 + 5.2 * Math.sin(((i + 0.6) / 6.6) * Math.PI); P.pickups.push({ s: q, lat, kind: 'scrap', it: add('pearl', q, lat, { y, scale: 1.3, yaw: Math.PI }), alive: true, y: y - height(q, lat) }); }
  for (let s = 560; s < FINISH - 200; s += R(430, 620)) { let lat = R(-7, 7); for (let i = 0; i < 14 && !free(s, lat, 9); i++) lat = R(-8, 8); P.pickups.push({ s, lat, kind: 'crate', it: add('trove', s, lat, { dy: 0, yaw: R(-0.4, 0.4), scale: 1.15 }), y: 0.5, alive: true }); }
  P.pickups.sort((a, b) => a.s - b.s);

  // ── small things underfoot ──
  for (let s = 40; s < FINISH - 20; s += R(2.4, 5.5)) { const t = typeAt(s), sd = coin(), l = sd * (t === 2 ? R(9.2, 10.4) : 8.6 + 22 * rnd() ** 1.7), k = rnd(); if (nearRamp(s, 0, 12) && Math.abs(l) < 12) continue;
    if (k < 0.34) add('ammonite_s', s, l, { yaw: R(0, 6), roll: R(1.0, 1.6), scale: R(0.05, 0.12), dy: 0.03 }); else if (k < 0.6) add('reef_s', s, l, { yaw: R(0, 6), scale: R(0.12, 0.34), dy: -0.03, tint: pick(CORAL) }); else if (k < 0.85 && t !== 2) add('tube_s', s, l, { yaw: R(0, 6), scale: R(0.14, 0.34), dy: -0.04, tint: pick(CORAL) }); else if (sea || black) add('anemone', s, l, { yaw: R(0, 6), scale: R(0.35, 0.8), dy: -0.05 }); }
  for (let i = 0; i < 150; i++) { const s = R(80, 6580); if (typeAt(s) % 3) continue; add(pick(['boulder_a', 'boulder_b', 'boulder_c']), s, coin() * R(20, 95), { yaw: R(0, 6), scale: R(0.8, 3), dy: -0.4 }); }

  // ── jellyfish: they have not noticed that the water is gone ──
  const jt = { sea: [0xffffff, 0xffb0a0, 0xffd9b0], frost: [0xffffff, 0xb0e8ff], ember: [0xffb080, 0xff90c0], black: [0xffffff, 0xc8a0ff, 0x90ffe8] }[mapId], every = { sea: 62, frost: 74, ember: 66, black: 26 }[mapId];
  for (let s = 100; s < FINISH - 40; s += every * R(0.6, 1.4)) { const t = typeAt(s), n = rnd() < 0.3 ? 3 : 1, l = coin() * (t === 1 ? R(9, 22) : R(12, 60)); for (let i = 0; i < n; i++) { const q = s + R(-9, 9), lat = l + R(-7, 7), sc = R(0.45, 1.5) * (t === 2 ? 0.7 : 1); P.jellies.push({ s: q, lat, y: terrain(q, lat) + R(9, 26) * (t === 2 ? 1.25 : 1) + sc * 6, sc, ph: R(0, 6), sp: R(0.8, 1.3), tint: new THREE.Color(pick(jt)) }); } }
}

/** Everything that moves by itself: jellyfish, lighthouse beams, black smoke from the vents. */
export function buildLife(scene, P, simplify, shallow) {
  const J = P.jellies, src = models.jelly.geometry, mk = (geo, n) => { const g = shallow(geo); g.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage)); const m = new THREE.InstancedMesh(g, propMaterial({ ...OPTS.jelly }), n); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
  const NH = 12, NL = 40, hi = mk(src, NH), lo = mk(simplify('jelly_l', src, 0.34), NL), pos = J.map((j) => toWorld(j.s, j.lat, j.y, new THREE.Vector3()));
  const bm = new THREE.ShaderMaterial({ uniforms: { ...G }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vU; varying vec3 vW; void main() { vU = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'varying vec2 vU; varying vec3 vW; uniform float uDusk; uniform sampler2D uNoise; uniform float uTime; void main() { vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); float rim = pow(abs(dot(n, normalize(vW - cameraPosition))), 1.6); float a = pow(1.0 - vU.y, 1.7) * smoothstep(0.0, 0.02, vU.y) * rim; a *= 0.7 + 0.5 * texture2D(uNoise, vW.xz * 0.006 + uTime * 0.01).r; gl_FragColor = vec4(vec3(1.0, 0.86, 0.58) * a * mix(0.07, 0.24, uDusk), 1.0); }' });
  const cone = new THREE.CylinderGeometry(11, 0.9, 150, 20, 1, true).translate(0, 75, 0).rotateX(Math.PI / 2 + 0.07); { const u = cone.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i)); }
  const beams = P.beams.map((b) => { const m = new THREE.Group(); for (const y of [0, Math.PI]) { const c = new THREE.Mesh(cone, bm); c.rotation.y = y; c.renderOrder = 5; m.add(c); } m.position.copy(b.p); m.scale.setScalar(b.k); scene.add(m); return m; });
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
  return (dt, time, camera, camS, near, fx) => {
    let h = 0, l = 0; const ta = hi.geometry.attributes.aTint, tb = lo.geometry.attributes.aTint;
    for (let i = 0; i < J.length && l < NL; i++) { const j = J[i], d = j.s - camS; if (d < -60 || d > 620) continue; const b = Math.sin(time * j.sp * 1.7 + j.ph), sq = 1 + 0.10 * b; _p.copy(pos[i]); _p.y += Math.sin(time * j.sp * 1.7 + j.ph - 1.2) * 0.5 * j.sc + Math.sin(time * 0.23 + j.ph) * 1.6; _p.x += Math.sin(time * 0.17 + j.ph * 2) * 2 + near * 6; _q.setFromEuler(_e.set(0.14 * Math.sin(time * 0.4 + j.ph), j.ph + time * 0.08, 0.14 * Math.cos(time * 0.33 + j.ph))); _m.compose(_p, _q, _s.set(j.sc * sq, j.sc * (2 - sq), j.sc * sq)); const near2 = _p.distanceTo(camera.position) < 85 && h < NH, M = near2 ? hi : lo, k = near2 ? h++ : l++; M.setMatrixAt(k, _m); j.tint.toArray((near2 ? ta : tb).array, k * 3); }
    hi.count = h; lo.count = l; hi.instanceMatrix.needsUpdate = lo.instanceMatrix.needsUpdate = ta.needsUpdate = tb.needsUpdate = true;
    P.beams.forEach((b, i) => { const m = beams[i]; m.visible = b.s > camS - 300 && b.s < camS + 1500; if (m.visible) m.rotation.y = b.a + time * b.w; });
    if (fx && dt > 0) for (const v of P.vents) { if (v.s < camS - 30) continue; if (v.s > camS + 420) break; if (Math.random() < dt * 11) fx.spawn(1, v.p.x + (Math.random() - 0.5), v.p.y, v.p.z + (Math.random() - 0.5), 2 + Math.random() * 2, 5 + Math.random() * 4, 1, 1.3 * v.k, 2.6 * v.k, 3 + Math.random() * 1.6, 0.8, 0.15, -0.4); if (Math.random() < dt * 5) fx.spawn(4, v.p.x, v.p.y, v.p.z, 2, 5 + Math.random() * 5, 1, 0.05, 0, 1.6, 1, 0.05, 0); }
  };
}
