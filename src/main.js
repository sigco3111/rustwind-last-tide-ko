// RUSTWIND — wiring: renderer, loop, camera, game flow.
import * as THREE from 'three';
import { G, loadModels } from './gfx.js';
import { buildWorld } from './world.js';
import { Game, LEVELS, autopilot } from './game.js';
import { Debris, Particles, Scarf } from './fx.js';
import { PostChain } from './fx/post.js';
import { Audio2 } from './audio.js';
import { Hud } from './hud.js';
import { T, load, save } from './text.js';
import { MAP, MAPS, ORDER, mapId } from './maps.js';
import { BIKES, G2, paintOf, WEAPONS, award, cycle, store, touchArm, touchGear, wipe } from './garage.js';
import { S, SECTIONS, bind, keysOf, onSettings, resetKeys, resetS, setHand, setS } from './settings.js';
import { Weather } from './weather.js';
import { Governor, warmUp } from './perf.js';
import { FINISH, LENGTH, ZONES, height, theta, toWorld, terrain, limitAt } from './route.js';
import { clamp, damp, lerp, smoothstep, wrapAngle } from './math.js';

const params = new URLSearchParams(location.search), AUTO = params.has('auto');
const loadEl = document.getElementById('load'), bar = loadEl.querySelector('u');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMappingExposure = 0.92; renderer.info.autoReset = false;
document.getElementById('app').append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.12, 9000);
const post = new PostChain(renderer, { samples: 4 });
Object.assign(post, { bloomStrength: 0.62, bloomThreshold: 1.05, radialBlur: 0.026, vignette: 0.44, contrast: 0.42, splitTone: 0.15, saturation: 1.08, grain: 0.04, chroma: 0.0028, streaks: 0.10 });
post.shadowTint.setRGB(0.42, 0.49, 0.56); post.highTint.setRGB(0.545, 0.50, 0.43);

await loadModels((k) => (bar.style.width = k * 70 + '%'));
await new Promise((r) => setTimeout(r, 30));
const world = buildWorld(scene, renderer); bar.style.width = '90%';
const fx = (world.fx = new Particles(scene)), debris = new Debris(scene), scarf = new Scarf(scene);
const game = new Game(scene, world, fx, debris), audio = new Audio2(), weather = new Weather(scene);
const lamp = new THREE.SpotLight(0xffd9a8, 0, 75, 0.5, 0.6, 1.3); scene.add(lamp, lamp.target);
const WIND = new THREE.Vector3(-11, 2.4, -5);
const fill = new THREE.PointLight(new THREE.Color(...MAP.fill.slice(0, 3)), MAP.fill[3], 11, 1.2); scene.add(fill); // keeps rider and machine readable against the sun
const blast = new THREE.PointLight(0xff7a2a, 0, 60, 1.6); scene.add(blast);

// ───────── input ─────────
const keys = new Set(), once = new Set(), inp = { throttle: 0, brake: 0, steer: 0, boost: false, drift: false, kick: false, harpoon: false, special: false, flame: false, fire: false, fury: false, swap: 0, slot: null };
const take = (code) => { if (!hud.capture) return false; const a = hud.capture; hud.capture = null; if (code !== 'Escape') { bind(a, code); audio.play('buy'); } hud.build(); keys.clear(); once.clear(); return true; }; // the controls screen is waiting for a key
addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey && e.code !== 'ControlLeft') return; if (/^(Space|Tab|Arrow|Enter|Alt)/.test(e.code)) e.preventDefault(); if (e.repeat || take(e.code)) return; keys.add(e.code); once.add(e.code); if (mode === 'ride') whichHand(e.code); });
/** Arrows leave the left hand free, WASD the right one; a click means the mouse is in use until a right-hand key says otherwise. */
let aHand = 1; function whichHand(c) { const h = c.startsWith('Arrow') ? 0 : /^Key[JKLIUHO]$/.test(c) ? (aHand === 0 ? 0 : 1) : /^Key[WASD]$/.test(c) && aHand === 0 ? 1 : c.startsWith('Mouse') ? 2 : aHand; aHand = h; if (setHand(h)) hud.keys(); }
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); if (mode === 'ride' && !AUTO && !params.has('manual')) pause(true); });
addEventListener('mousedown', (e) => { if (hud.capture) { if (!e.target.closest?.('.f')) take('Mouse' + e.button); return; } if (mode === 'ride') { keys.add('Mouse' + e.button); once.add('Mouse' + e.button); whichHand('Mouse' + e.button); } });
addEventListener('mouseup', (e) => keys.delete('Mouse' + e.button)); addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => { if (mode === 'ride' && Math.abs(e.deltaY) > 4 && performance.now() > wheelT) { wheelT = performance.now() + 180; inp.swap = Math.sign(e.deltaY); } }, { passive: true });
let padB = [], padN = 0, wheelT = 0;
const held = (a) => keysOf(a).some((c) => keys.has(c)), tap = (a) => keysOf(a).some((c) => once.has(c));
function readInput() {
  const gp = navigator.getGamepads?.()[0], b = (i) => !!gp?.buttons[i]?.pressed, hit = (i) => b(i) && !padB[i], ride = mode === 'ride';
  inp.throttle = Math.max(held('throttle') ? 1 : 0, gp?.buttons[7]?.value || 0); inp.brake = Math.max(held('brake') ? 1 : 0, gp?.buttons[6]?.value || 0);
  const ax = gp?.axes[0] || 0, ay = gp?.axes[1] || 0; inp.steer = clamp((held('right') ? 1 : 0) - (held('left') ? 1 : 0) + (Math.abs(ax) > 0.12 ? ax : 0), -1, 1);
  inp.boost = held('boost') || b(5); inp.drift = held('drift') || b(0); inp.fire = ride && (held('fire') || b(2));
  if (ride) { if (tap('kick') || hit(1)) inp.kick = true; if (tap('harpoon') || hit(4) || hit(11)) inp.harpoon = true; if (tap('special') || hit(3)) inp.special = true; if (tap('flame') || hit(13)) inp.flame = true; if (tap('fury') || hit(12)) inp.fury = true; if (tap('swap') || hit(15)) inp.swap = 1; for (let i = 1; i <= 5; i++) if (once.has('Digit' + i)) inp.slot = i - 1; if (tap('camera') || hit(8)) camMode = (camMode + 1) % 3; if (once.has('Escape') || hit(9)) pause(true); }
  else {
    const t = performance.now(), dx = (once.has('ArrowRight') || once.has('KeyD') || hit(15) ? 1 : 0) - (once.has('ArrowLeft') || once.has('KeyA') || hit(14) ? 1 : 0), dy = (once.has('ArrowDown') || once.has('KeyS') || hit(13) ? 1 : 0) - (once.has('ArrowUp') || once.has('KeyW') || hit(12) ? 1 : 0), sx = Math.abs(ax) > 0.6 && t > padN ? Math.sign(ax) : 0, sy = Math.abs(ay) > 0.6 && t > padN ? Math.sign(ay) : 0; if (sx || sy) padN = t + 220;
    if (dx || sx) hud.nav(dx || sx, 0); else if (dy || sy) hud.nav(0, dy || sy); if (once.has('Enter') || once.has('Space') || hit(0)) hud.press(); if (once.has('Escape') || hit(1) || (hit(9) && mode === 'pause')) goBack();
  }
  if (tap('mute')) mute(); once.clear(); padB = gp ? gp.buttons.map((x) => x.pressed) : [];
}
function goBack() { if (hud.stack.length) { audio.play('back'); hud.capture = null; hud.back(); } else if (mode === 'pause') pause(false); }

// ───────── flow ─────────
let mode = 'title', endT = 0, lost = null, shakeV = 0, flashV = 0, camMode = 0, introT = 0, hitstop = 0, continued = false, wheel = null;
const go = (id) => { save('rustwind:map', id); const u = new URL(location.href); u.searchParams.delete('map'); location.replace(u); };
const toTitle = () => { mode = 'title'; hud.stack = []; hud.endArgs = null; game.reset(); fx.clear(); scarf.fresh = true; hud.scr = 'title'; hud.build(); };
const click = () => { audio.init(); audio.play('ui'); };
const hud = new Hud(document.getElementById('hud'), {
  start: () => begin(), again: () => begin(), cont: () => begin(ZONES[game.zone].s + 12, true), resume: () => pause(false), hover: () => audio.play('hover'), tab: () => { click(); hud.build(); },
  settings: () => { click(); hud.open('settings'); }, controls: () => { click(); hud.open('controls'); }, back: () => goBack(), no: () => goBack(), yes: () => { click(); hud.stack.pop(); const f = hud.yes; hud.yes = null; f?.(); },
  restart: () => { click(); hud.confirm('이 경로를 다시 시작할까요?', () => begin()); }, quit: () => { click(); hud.confirm('질주를 끝낼까요? 이번 진행은 저장되지 않습니다.', toTitle); }, garage: () => { click(); toTitle(); },
  wipe: () => { click(); hud.confirm('진주, 무기, 장착 장비와 메달을 모두 지울까요?', () => { wipe(); for (const m of ORDER) for (const l in LEVELS) save('rustwind:best:' + m + ':' + l, '0'); go('sea'); }); },
  defaults: () => { click(); resetS(); hud.build(); }, defkeys: () => { click(); resetKeys(); hud.build(); }, rebind: (a) => { click(); hud.capture = a; hud.build(); },
  set: (k, d) => { const r = SECTIONS.flatMap((x) => x[1]).find((x) => x[0] === k), o = r[3]; click(); if (r[2] === 'full') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); return; } setS(k, r[2] === 'bool' ? !S[k] : r[2] === 'pick' ? o[(o.indexOf(S[k]) + d + o.length) % o.length] : clamp(S[k] + d * o[2], o[0], o[1])); hud.build(); },
  range: (k, v) => { audio.init(); setS(k, v); },
  map: (id) => { audio.init(); if (id === mapId) return; go(id); },
  bike: (d) => { G2.bike = cycle(BIKES, G2.bike, +d || 1); store(); fit(); audio.init(); audio.play('land', 0.5); },
  paint: (i) => { G2.paint[G2.bike] = +i; store(); fit(); audio.init(); audio.play('swap'); },
  gear: (id) => { const r = touchGear(id); audio.init(); audio.play(r === 'poor' ? 'deny' : r === 'bought' ? 'buy' : 'hit'); hud.note = r === 'poor' ? '진주가 부족합니다. 질주해서 모아 오세요.' : ''; fit(); },
  arm: (id) => { const r = touchArm(id); audio.init(); audio.play({ poor: 'deny', bought: 'buy', on: 'swap' }[r]); hud.note = r === 'poor' ? '진주가 부족합니다. 질주해서 모아 오세요.' : ''; fit(); if (game.guns.includes(id)) game.setGun(id); },
}); fit(); hud.show('title');
document.addEventListener('fullscreenchange', () => hud.scr === 'settings' && hud.build());
onSettings((k) => { audio.volumes(); if (k === 'quality' || k === '*') { gov.reset(); quality = 0; rs = 1; applyQuality(); } if (k === 'hud' || k === '*') hud.root.classList.toggle('nohud', !S.hud); if (k === 'units') hud.build(); });
function fit() { const g = game.gun; game.setBike({ ...BIKES[G2.bike], tint: paintOf(G2.bike) }, G2.on, G2.arms); if (game.guns.includes(g)) game.setGun(g); scarf.fresh = true; hud.build(); }
function mute() { audio.setMuted(!audio.muted); hud.pop(audio.muted ? 'SOUND OFF' : 'SOUND ON', ''); }
function begin(from, cont = false) { from = +from || +params.get('s') || 0; audio.init(); audio.play('ui'); fx.clear(); game.level = LEVELS[S.level]; const keep = cont ? { score: Math.round(game.score * 0.5), time: game.time } : null; continued = cont; hud.stack = []; hud.endArgs = null; game.reset(from || 24); game.start(); if (keep) Object.assign(game, keep); if (from) game.p.v = 40; scarf.fresh = true; mode = 'ride'; lost = null; endT = 0; introT = from ? 0 : 2.6; hud.disp = 0; hud.show('ride'); hud.zone(game.zone); snap = true; if (!from) setTimeout(() => mode === 'ride' && audio.say(mapId), 900); }
function pause(on) { if (on && mode === 'ride' && endT <= 0) { mode = 'pause'; keys.clear(); audio.play('back'); hud.stack = []; hud.scr = 'pause'; hud.focusKey = null; hud.build(); } else if (!on && mode === 'pause') { mode = 'ride'; hud.stack = []; keys.clear(); hud.show('ride'); } }
function finish(won, why) {
  const key = 'rustwind:best:' + mapId + ':' + S.level, best = +load(key) || 0, rec = !continued && game.score > best && game.score > 0; if (rec) save(key, Math.round(game.score)); const nx = ORDER[ORDER.indexOf(mapId) + 1];
  const fresh = award(mapId, [won, game.kills >= MAP.goal, won && !continued && game.wipes === 0]), earned = game.scrap + game.kills * 4 + (won ? 60 : 0) + fresh.length * 40; G2.scrap += earned; store(); mode = 'end'; const next = won && nx ? nx : null; if (next) audio.play('unlock');
  hud.end(game, won, why, best, rec, earned, fresh, next, !won && game.zone > 0 ? game.zone : null);
}
const shake = (k) => (shakeV = Math.min(1.5, Math.max(shakeV, k)));
game.on('score', ({ v, label, k }) => { const L = T.pop[label]; if (!L) return; if (label === 'surf') { hud.pop(`${L} ${k.toFixed(1)} S`, '+' + v.toLocaleString('ko-KR'), true); return; } const big = label === 'takedown' || label === 'hauler' || label === 'flip' || label === 'bounty' || label === 'pinball'; hud.pop(label === 'air' ? `${L} ${k.toFixed(1)} S` : label === 'flip' && k > 1 ? `${L} ×${k}` : L, '+' + v.toLocaleString('ko-KR'), big); });
game.on('hurt', ({ n }) => { hud.hurt(n / 40); shake(0.25 + n / 45); }); game.on('crash', (k) => { audio.play('crash', k); shake(k); }); game.on('clash', () => { audio.play('hit'); shake(0.4); }); game.on('hit', () => { audio.play('hit'); shake(0.45); hitstop = 0.045; }); game.on('kick', () => audio.play('kick'));
game.on('boom', ({ d, k, at }) => { blast.position.copy(at); blast.position.y += 3; const q = clamp(1.15 - d / 130, 0.1, 1) * Math.min(1.5, k); audio.play('boom', q); shake(q * 0.9); flashV = q; }); game.on('land', ({ hard }) => { if (hard > 3) { audio.play('land', clamp(hard / 12, 0.2, 1.1)); shake(hard / 26); } });
game.on('mark', (t) => audio.play(t === 'bolt' ? 'aim' : 'near')); game.on('strike', (at) => { weather.bolts.strike(at.x, at.y, at.z, camera.position, 1.3); weather.flash = 1; audio.play('strike', clamp(1.2 - at.distanceTo(camera.position) / 130, 0.3, 1)); }); weather.on('bolt', (d) => setTimeout(() => audio.play('thunder', clamp(0.8 - d / 1000, 0.12, 0.6)), Math.min(1600, d * 2.6)));
game.on('shot', (id) => { audio.play(id); shake({ scatter: 0.36, nailer: 0.10, rockets: 0.3, arc: 0.3, mines: 0.05 }[id]); }); game.on('arc', ([a, b]) => { weather.bolts.arc(a, b, 0.05, 0.16, camera.position, 0.16, 1); weather.bolts.arc(a, b, 0.025, 0.1, camera.position, 0.26, 0.7); }); game.on('ping', () => audio.play('ping')); game.on('dry', () => audio.play('dry')); game.on('swap', () => audio.play('swap')); game.on('crate', () => { audio.play('crate'); hud.pop('탄약', ''); });
game.on('aim', () => audio.play('aim')); game.on('foeshot', ({ d }) => audio.play('foegun', clamp(1.1 - d / 80, 0.2, 1))); game.on('whiz', () => audio.play('whiz')); game.on('twister', () => audio.play('thunder', 0.3)); game.on('flung', () => { shake(0.8); audio.play('crash', 0.5); }); game.on('slide', () => audio.play('slide'));
game.on('elite', (on) => { if (on) { audio.play('horn'); hud.card('현상금', MAP.elite); } }); game.on('furyready', () => { audio.play('furyready'); hud.pop('불빛을 밝힐 준비가 됐다', ''); }); game.on('fury', () => { audio.play('fury'); shake(0.7); hud.pop('빛을 밝혀라', '', true); }); game.on('furyend', () => audio.play('furyend'));
game.on('flame', () => { audio.play('boom', 0.35); shake(0.3); }); game.on('fuel', () => { audio.play('fuel'); hud.pop(T.fuel, '+30'); }); game.on('scrap', () => audio.play('scrap')); game.on('near', () => audio.play('near')); game.on('windup', () => audio.play('horn')); game.on('zone', (z) => { hud.zone(z); audio.play('zone'); }); game.on('hauler', () => { audio.play('horn'); hud.card('그것이 깨어났다', MAP.boss.name); }); game.on('scrape', () => shake(0.2)); game.on('wipe', () => audio.play('crash', 1));
game.on('harpoon', () => audio.play('harpoon')); game.on('latch', () => { audio.play('latch'); shake(0.25); }); game.on('fling', () => { audio.play('fling'); shake(0.35); }); game.on('surge', () => { audio.play('surge'); shake(0.45); }); game.on('surf', (on) => on && audio.play('slide'));
game.on('fail', (w) => { hud.reticle(null); lost = w; endT = 2.6; audio.play('thunder', 1); }); game.on('win', () => { endT = 4.2; audio.play('win'); setTimeout(() => audio.say('win'), 900); });
document.addEventListener('visibilitychange', () => document.hidden && !AUTO && !params.has('manual') && pause(true));

// ───────── camera ─────────
let snap = true, camYaw = 0, fov = 62, roll = 0, camY = 0, orbit = 0;
const cp = new THREE.Vector3(), look = new THREE.Vector3(), pw = new THREE.Vector3(), tmp = new THREE.Vector3();
const CAMS = [{ d: 4.9, h: 2.5, a: 1.45 }, { d: 7.2, h: 3.4, a: 1.7 }, { d: 3.1, h: 1.95, a: 1.4 }]; // d behind, h above the bike, a: height of the point it looks at, down the road
function moveCamera(dt, time) {
  const p = game.p, sp = clamp(p.v / 60, 0, 1.25); toWorld(p.s, p.lat, p.y, pw);
  if (mode === 'title') { // slow drift around the parked bike, storm wall behind it
    orbit += dt * 0.045; const a = theta(p.s) + 0.55 + 0.28 * Math.sin(orbit * 1.7), d = 4.9 + 0.4 * Math.sin(orbit); cp.set(pw.x + Math.sin(a) * d, 0, pw.z + Math.cos(a) * d); cp.y = pw.y + 0.72 + 0.2 * Math.sin(orbit * 1.3);
    const asp = camera.aspect > 1.05 ? 1 : 0; look.set(pw.x + Math.cos(a) * 1.72 * asp * -1, pw.y + 1.12, pw.z - Math.sin(a) * 1.72 * asp * -1); camera.position.copy(cp); camera.lookAt(look); camera.fov = 46; camera.updateProjectionMatrix(); snap = true; return;
  }
  if (mode === 'end' || game.state === 'won') { orbit += dt * 0.35; const a = theta(p.s) + Math.PI + 0.5 + orbit, d = 7.5; tmp.set(pw.x + Math.sin(a) * d, pw.y + 2.4, pw.z + Math.cos(a) * d); cp.lerp(tmp, 1 - Math.exp(-2.2 * dt)); look.lerp(tmp.copy(pw).setY(pw.y + 1), 1 - Math.exp(-5 * dt)); camera.position.copy(cp); camera.lookAt(look); return; }
  const c = CAMS[camMode], want = theta(p.s) + p.phi * 0.75 + (theta(p.s + 16) - theta(p.s)) * 0.5;
  if (snap) { camYaw = want; camY = pw.y; roll = 0; } camYaw += wrapAngle(want - camYaw) * (1 - Math.exp(-6.5 * dt)); camY = snap ? pw.y : damp(camY, pw.y, p.grounded ? 13 : 5, dt); snap = false;
  let yaw = camYaw, d = c.d + sp * 0.75 + (p.boost ? 0.55 : 0), h = c.h + S.camh / 100 - sp * 0.08, foc = 1;
  if (introT > 0) { introT -= dt; const q = smoothstep(0, 2.6, introT); yaw += q * 2.5; d += q * 1.2; h -= q * 0.8; foc = 1 - q; }
  if (held('back')) yaw += Math.PI;
  const lag = -p.steer * 0.35 * sp; cp.set(pw.x - Math.sin(yaw) * d - Math.cos(yaw) * lag, camY + h, pw.z - Math.cos(yaw) * d + Math.sin(yaw) * lag);
  const gy = terrain(p.s - d, clamp(p.lat, -limitAt(p.s), limitAt(p.s))) + 0.55; if (cp.y < gy) cp.y = gy;
  shakeV = Math.max(0, shakeV - dt * 1.9); const near = clamp(1 - (p.s - game.storm) / 170, 0, 1), sh = (S.shake / 100) * (shakeV * shakeV * 0.30 + (p.grounded ? sp * sp * 0.009 : 0) + (p.boost ? 0.014 : 0) + near * near * 0.05), n = (k) => Math.sin(time * 37 * k + k * 9) * 0.6 + Math.sin(time * 61 * k + 2) * 0.4;
  camera.position.set(cp.x + n(1) * sh, cp.y + n(1.13) * sh, cp.z + n(0.91) * sh);
  look.set(pw.x + Math.sin(yaw) * 7 * foc, camY + c.a + S.camh / 250 + (pw.y - camY) * 0.35, pw.z + Math.cos(yaw) * 7 * foc); camera.lookAt(look.x + n(1.3) * sh * 1.5, look.y + n(0.8) * sh * 1.5, look.z);
  roll = damp(roll, p.wipe > 0 ? 0 : p.lean * 0.20, 5, dt); camera.rotateZ(roll + n(0.7) * sh * 0.08);
  fov = damp(fov, 60 + S.fov + sp * 19 + (p.boost ? 11 : 0) + (camMode === 2 ? 8 : 0) - (game.slow < 1 ? 7 : 0), 4.5, dt); camera.fov = camera.aspect < 1 ? fov + 12 : fov; camera.updateProjectionMatrix();
}

// ───────── sizing ─────────
let pr = 1, avg = 1 / 60, quality = 0, rs = 1; // auto: gov lowers rs (internal resolution) first, then quality (scene detail)
const gov = new Governor((s, t) => { rs = s; try { sessionStorage.setItem('rustwind:q', s + ',' + t); } catch { /* storage blocked */ } if (t !== quality) { quality = t; applyQuality(); } else resize(); });
const prMax = () => Math.min(devicePixelRatio || 1, 1.5, Math.max(0.8, Math.sqrt(1.9e6 / (innerWidth * innerHeight))));
const shadows = (n) => { const sh = world.sun.shadow; if (sh.mapSize.x === n) return; sh.mapSize.set(n, n); sh.map?.dispose(); sh.map = null; };
function applyQuality() {
  const q = S.quality === 'low' ? 3 : S.quality === 'medium' ? 1 : S.quality === 'high' ? 0 : quality; if (S.quality !== 'auto') rs = 1; world.detail = [1, 0.9, 0.75, 0.6][q]; pr = S.quality === 'low' ? Math.min(0.75, prMax()) : S.quality === 'medium' ? Math.min(1, prMax()) : prMax(); post.setSamples(S.quality === 'low' ? 2 : 4); shadows(S.quality === 'low' ? 1536 : S.quality === 'medium' ? 2048 : 3072); /* never on its own during a ride: a new sample count makes the graphics driver rebuild every shader, a freeze of a second */ weather.q = [1, 0.85, 0.6, 0.4][q]; post.rayOn = q < 3; resize();
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(pr); renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); post.setSize(w * pr * rs, h * pr * rs); world.lamps.m.uniforms.uPx.value = h * pr * rs * 0.9; }
addEventListener('resize', () => applyQuality()); applyQuality();
try { const [s, t] = (sessionStorage.getItem('rustwind:q') || '').split(',').map(Number); if (S.quality === 'auto' && s && (s < 1 || t)) gov.set(s, t); } catch { /* storage blocked */ } // another road: start from what worked on the last one

// ───────── loop ─────────
let last = performance.now() / 1000, acc = 0, time = 0, thunderT = 0; const STEP = 1 / 120, stats = { fps: 60, calls: 0, tris: 0 }, prevP = new THREE.Vector3(), vel = new THREE.Vector3(), rgt = new THREE.Vector3(), anchor = new THREE.Vector3();
let glowK = 0, skipDraw = false; const sunV = new THREE.Vector3(), tv = new THREE.Vector3(), fires = world.fires.map((f) => ({ s: f.s, k: f.k, p: toWorld(f.s, f.lat, terrain(f.s, f.lat) + f.y) })).sort((a, b) => a.s - b.s);
const track = new Float32Array(7600).fill(999);
function frame(_, fixed) {
  const now = performance.now() / 1000, raw = now - last, dt = fixed || Math.min(0.08, raw); last = now; time += dt; readInput();
  const run = mode !== 'pause'; let gd = 0;
  if (run) {
    if (AUTO && mode === 'ride') autopilot(game, inp); if (introT > 0.9) { inp.throttle = Math.max(inp.throttle, 0.0); }
    if (hitstop > 0) hitstop -= dt; acc += hitstop > 0 ? dt * 0.05 : dt * game.slow; let n = 0; while (acc >= STEP && n < 14) { game.step(STEP, inp); inp.kick = inp.flame = inp.fury = inp.harpoon = inp.special = false; acc -= STEP; n++; gd += STEP; } if (n === 14) acc = 0;
    if (endT > 0 && mode === 'ride') { endT -= dt; if (endT <= 0) finish(game.state === 'won', lost); }
    game.draw(dt); const gy = terrain(game.p.s, game.p.lat); fx.update(dt * game.slow); debris.update(dt * game.slow, gy);
  }
  const p = game.p; { // the track behind the wheels, resampled every 2 m from the last metre-by-metre record
    if (mode === 'title' || game.state === 'idle') track.fill(999); const i = Math.max(0, Math.floor(p.s) + 200); for (let k = Math.max(0, i - 3); k <= i + 1; k++) if (k > i - 1 || track[k] > 500) track[k] = p.grounded && p.wipe <= 0 && game.state !== 'idle' ? p.lat : 999;
    const T = G.uTrail.value; for (let k = 0; k < 64; k++) { const q = Math.max(0, p.s + 200 - k * 2), a = Math.floor(q); T[k] = track[a] > 500 || track[a + 1] > 500 ? 999 : lerp(track[a], track[a + 1], q - a); } G.uHero.value.set(p.s, p.lat, p.v, p.boost ? 1 : 0); }
  moveCamera(run ? dt : 0, time);
  // scarf
  const T = game.rig.tip; T.updateWorldMatrix(true, true); anchor.set(0, 1.40, -0.115).applyMatrix4(T.matrixWorld); rgt.set(1, 0, 0).transformDirection(T.matrixWorld); if (run && dt > 0) { vel.subVectors(anchor, prevP).divideScalar(Math.max(dt, 1e-3)); if (vel.length() > 120) scarf.fresh = true; const calm = mode === 'title' || game.state === 'idle'; if (calm) vel.set(-9, 0, -5); prevP.copy(anchor); scarf.update(dt, anchor, rgt, vel, time, calm ? WIND : null); }
  const gap = p.s - game.storm, near = game.state === 'idle' ? 0 : smoothstep(200, 5, gap); weather.update(run ? dt : 0, time, camera, p.s, near, game); world.update(run ? dt : 0, time, camera, p.s, game.storm, near, tmp.copy(game.rig.root.position).lerp(camera.position, 0.2).addScaledVector(rgt.set(Math.sin(theta(p.s)), 0, Math.cos(theta(p.s))), 34), weather.now);
  // ambient dust in the air
  if (run) { const k = (mode === 'title' ? 0.35 : 0.5) + near * 5 + p.v * 0.012; for (let i = 0; i < 3; i++) if (Math.random() < k * dt * 60 * 0.33) { const h = theta(p.s), a = 6 + Math.random() * 46, l = (Math.random() - 0.5) * 46; toWorld(clamp(p.s + a, 0, LENGTH), l, 0, tmp); fx.spawn(0, tmp.x, height(clamp(p.s + a, 0, LENGTH), l) + 0.3 + Math.random() * (2 + near * 5), tmp.z, 5 + 10 * near + Math.sin(h) * 14 * near, 0.4, 3 + Math.cos(h) * 20 * near, 1.4 + Math.random() * 2, 1.2, 1.6 + Math.random() * 1.6, 0.05 + near * 0.30, 0.2, 0); } }
  if (run && MAP.flake) { const hot = MAP.lava, n = hot ? 3 : 7; for (let i = 0; i < n; i++) { const h = theta(p.s), a = 2 + Math.random() * 34, l = (Math.random() - 0.5) * 30, q = clamp(p.s + a, 0, LENGTH); toWorld(q, p.lat + l, 0, tmp); const y0 = p.y + (hot ? Math.random() * 3 : 2 + Math.random() * 11); fx.spawn(4, tmp.x, y0, tmp.z, (hot ? 1 : 3) + Math.sin(h) * near * 18, hot ? 1.5 + Math.random() * 3 : -2.2 - Math.random() * 2, (hot ? 0.5 : 2) + Math.cos(h) * near * 18, hot ? 0.022 + Math.random() * 0.03 : 0.022 + Math.random() * 0.025, 0, 1.6 + Math.random() * 1.6, hot ? 1 : 0.75, 0.05, 0); } }
  if (run) for (const f of fires) { if (f.s < p.s - 30) continue; if (f.s > p.s + 260) break; if (Math.random() < 0.5 * dt * 60) { fx.spawn(2, f.p.x + (Math.random() - 0.5) * 0.35, f.p.y, f.p.z + (Math.random() - 0.5) * 0.35, 1.2 + Math.random(), 2.2 + Math.random() * 2, 0.6, 0.30 * f.k + 0.1, 0.25, 0.35 + Math.random() * 0.4, 1, 0.4, -1); if (Math.random() < 0.12) fx.spawn(3, f.p.x, f.p.y + 0.4, f.p.z, 2 + Math.random() * 2, 3 + Math.random() * 3, Math.random() * 2, 0.02, 0, 0.8 + Math.random(), 1, 0.3, 1); if (Math.random() < 0.10) fx.spawn(1, f.p.x + 0.4, f.p.y + 1.6, f.p.z, 3, 2.4, 1.4, 0.4, 1.1, 2.2, 0.28, 0.2, 0); } }
  for (const f of world.flares) { const d = f.distanceTo(camera.position); if (d < 620 && Math.random() < 0.55) { fx.spawn(2, f.x + (Math.random() - 0.5) * 0.6, f.y + Math.random(), f.z, 3 + Math.random() * 2, 6 + Math.random() * 5, 1.5, 1.1, 1.6, 0.7 + Math.random() * 0.5, 1, 0.3, 0); if (Math.random() < 0.18) fx.spawn(1, f.x + 2, f.y + 5, f.z + 1, 6, 5, 3, 2, 3.5, 3.4, 0.5, 0.2, 0); } }
  // headlamp and explosion light
  const dusk = G.uDusk.value; lamp.intensity = lerp(0, 260, Math.max(dusk, near)); anchor.set(0, 0.95, 0.75).applyMatrix4(T.matrixWorld); lamp.position.copy(anchor); lamp.target.position.set(0, 0.0, 16).applyMatrix4(T.matrixWorld);
  fill.position.copy(camera.position); fill.position.y += 0.9; flashV = Math.max(0, flashV - dt * 2.6); blast.intensity = Math.min(1.3, flashV * flashV) * 480; { const h = theta(game.p.s), v = game.p.v * 0.7 * dt; blast.position.x += Math.sin(h) * v; blast.position.z += Math.cos(h) * v; }
  if (world.storm.flash > 0.95 && now > thunderT) { thunderT = now + 3; setTimeout(() => audio.play('thunder', clamp(1 - gap / 520, 0.12, 0.9)), clamp(gap * 3, 0, 1100)); }
  audio.update(dt, game, { paused: mode === 'pause', near, title: mode === 'title', wx: weather.now, gust: weather.gust }); hud.update(game, dt, stats.fps);
  const cb = game.combat, ht = mode === 'ride' && cb.hTarget?.bell && cb.hcd < 0.5 ? cb.hTarget : null, tg = mode === 'ride' && cb.target; if (ht && !tg) { toWorld(ht.s, ht.lat, ht.y, tv); const d = tv.distanceTo(camera.position); tv.project(camera); if (tv.z < 1 && Math.abs(tv.x) < 1.1) hud.reticle((tv.x * 0.5 + 0.5) * innerWidth, (0.5 - tv.y * 0.5) * innerHeight, clamp(2.4 * innerHeight / Math.max(d, 3) * 0.8, 30, 120), false, true); else hud.reticle(null); } else if (tg && !tg.dead) { tv.copy(tg.rig?.root.position || game.haulRig.root.position); tv.y += tg.isHaul ? 2 : 0.9; const d = tv.distanceTo(camera.position); tv.project(camera); if (tv.z < 1 && Math.abs(tv.x) < 1.1) hud.reticle((tv.x * 0.5 + 0.5) * innerWidth, (0.5 - tv.y * 0.5) * innerHeight, clamp((tg.isHaul ? 3.4 : tg.kind === 'buggy' ? 2 : 1.4) * innerHeight / Math.max(d, 3) * 0.8, 26, 190), game.combat.cd > 0); else hud.reticle(null); } else hud.reticle(null);
  { const k = mode === 'ride' && game.p.wipe <= 0 && game.p.kickCd <= 0 ? game.p.kickable : null; if (k) { tv.copy(k.rig?.root.position || game.haulRig.root.position); tv.y += k.isHaul ? 2.6 : 2.1; tv.project(camera); } if (k && tv.z < 1 && Math.abs(tv.x) < 0.95 && Math.abs(tv.y) < 0.95) hud.kickAt((tv.x * 0.5 + 0.5) * innerWidth, (0.5 - tv.y * 0.5) * innerHeight); else hud.kickAt(null); }
  camera.updateMatrixWorld(); sunV.copy(G.uSunDir.value).multiplyScalar(1000).add(camera.position).project(camera); const face = sunV.z < 1 ? clamp(1.5 - Math.max(Math.abs(sunV.x), Math.abs(sunV.y)) * 0.75, 0, 1) : 0; post.sun.set(sunV.x * 0.5 + 0.5, sunV.y * 0.5 + 0.5); post.rays = post.rayOn && world.sun ? face * lerp(0.55, 0.30, G.uCover.value) * (1 - near) : 0;
  post.hurt = damp(post.hurt, game.state === 'ride' && p.hp < 30 ? 0.55 + 0.25 * Math.sin(time * 6) : 0, 5, dt); glowK = damp(glowK, game.combat.furyT > 0 ? 1 : 0, 5, dt); G.uBio.value = MAP.bio + glowK * 1.4; post.fury = damp(post.fury, game.combat.furyT > 0 ? 1 : 0, 8, dt); post.grain = S.grain ? 0.04 : 0;
  const black = p.wipe > 0 && p.wipe < 0.35 && game.state === 'ride' ? 1 - p.wipe / 0.35 : p.inv > 1.85 && game.state === 'ride' ? (p.inv - 1.85) / 0.35 : 0; hud.e.black.style.opacity = black;
  renderer.info.reset(); post.saturation = 1.08 - near * 0.25; const spf = (S.blur / 100) * (mode === 'ride' ? smoothstep(26, 70, p.v) * (p.grounded ? 1 : 0.8) : 0); if (!skipDraw) post.render(scene, camera, time, spf, mode === 'ride' && p.boost ? 1 : 0);
  stats.calls = renderer.info.render.calls; stats.tris = renderer.info.render.triangles; avg += (dt - avg) * 0.05; stats.fps = 1 / avg; stats.scale = rs; stats.tier = quality; if (!fixed && S.quality === 'auto') gov.update(raw);
}
bar.style.width = '100%'; game.reset(); weather.update(0, 0, camera, 24, 0, game); world.update(0, 0, camera, 24, game.storm, 0, new THREE.Vector3(), weather.now);
camera.updateMatrixWorld(); warmUp({ scene, camera, renderer, post, lod: world.lod, size: [innerWidth * pr, innerHeight * pr] }); last = performance.now() / 1000;
const MANUAL = params.has('manual'); if (!MANUAL) renderer.setAnimationLoop((t) => frame(t)); setTimeout(() => { loadEl.style.opacity = 0; setTimeout(() => loadEl.remove(), 900); }, 250);
/** Dev: advance `sec` of game time in fixed 60 Hz frames (or until(game) is true), drawing only the last one. */
function sim(sec, until) { let n = Math.round(sec * 60); skipDraw = true; while (n-- > 1 && !until?.(game)) frame(0, 1 / 60); skipDraw = false; frame(0, 1 / 60); return { s: Math.round(game.p.s), v: Math.round(game.p.v * 3.6), hp: Math.round(game.p.hp), fuel: Math.round(game.p.fuel), gap: Math.round(game.p.s - game.storm), t: +game.time.toFixed(1), k: game.kills, score: Math.round(game.score), st: game.state, foes: game.foes.length }; }
if (params.has("manual")) hud.root.classList.add("now");
window.__g = { sim, weather, S, G2, finish, pause, game, world, camera, scene, renderer, post, audio, G, stats, begin, hud, THREE, gov, get mode() { return mode; } };
