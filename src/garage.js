// Machines, bolt-on gear and the pearls that pay for it (called scrap in the code).
import { load, save } from './text.js';
import { ORDER } from './maps.js';

export const BIKES = {
  pilotfish: { name: '파일럿피시', line: '무슨 일이든 묵묵히 해내는 만능 기종.', model: 'pilotfish', tint: 0xc8452a, vmax: 56, acc: 1, steer: 1, dmg: 1, ram: 1, burn: 1, flip: 1, note: 1, bars: [3, 3, 3, 2], lamp: [0.905, 0.70], pipes: [[0.215, 0.48, -1.00], [-0.215, 0.48, -1.00]] },
  manta: { name: '만타', line: '가볍고 민첩하다. 공중에서 날개를 펴고 오래 떠 있는다.', model: 'manta', tint: 0x2f7f86, vmax: 61, acc: 1.18, steer: 1.3, dmg: 1.4, ram: 0.7, burn: 0.95, flip: 1.3, glide: 1, note: 1.45, bars: [5, 5, 1, 1], lamp: [0.89, 0.70], pipes: [[0.095, 0.755, -0.91], [-0.095, 0.755, -0.91]] },
  hermit: { name: '허밋', line: '등에 집을 졌다. 익사자가 부딪혀도 튕겨 나간다.', model: 'hermit', tint: 0xb5502c, vmax: 53, acc: 0.88, steer: 0.84, dmg: 0.62, ram: 2, burn: 0.9, flip: 0.85, note: 0.72, bars: [2, 1, 5, 5], lamp: [1.095, 0.69], pipes: [[0.274, 1.04, -0.79], [-0.274, 1.04, -0.79]] },
  swordfish: { name: '소드피시', line: '핸들이 달린 어뢰. 앞으로만 내달린다.', model: 'swordfish', tint: 0x1f4f73, vmax: 66, acc: 1.3, steer: 0.76, dmg: 1.12, ram: 1.35, burn: 1.35, flip: 0.7, note: 0.86, bars: [5, 1, 3, 3], lamp: [0.95, 0.70], pipes: [[0.10, 0.87, -1.305], [-0.10, 0.87, -1.305]] },
  eel: { name: '일', line: '스스로 전기를 만든다. 공기를 아껴 쓰고 달라붙는 적을 물어뜯는다.', model: 'eel', tint: 0xd8a21e, vmax: 57, acc: 1.22, steer: 1.12, dmg: 1.12, ram: 0.85, burn: 0.58, flip: 1.1, note: 2.15, shock: 1, bars: [3, 4, 2, 2], lamp: [0.88, 0.715], pipes: [[0.12, 0.758, -1.06], [-0.12, 0.758, -1.06]] },
};
/** Paint shop: the machine's own enamel first, then the pots on the shelf. */
export const CANS = [0xb8351f, 0xc9b48c, 0x1d3f58, 0xd8a21e, 0x54376e, 0x10171b, 0x1c6a66, 0xc46a74];
export const paintOf = (id) => CANS[G2.paint[id]] ?? BIKES[id].tint;
export const GEAR = {
  blades: { name: '칼날 지느러미', line: '몸에 닿는 적을 베어 버린다.', cost: 90, model: 'g_fins' },
  nitro: { name: '쌍발 제트', line: '공기를 덜 쓰고 더 빠르게 가속한다.', cost: 80, model: 'g_jets' },
  armour: { name: '비늘 장갑', line: '받는 피해가 3분의 1 줄어든다.', cost: 100, model: 'g_plates' },
  tank: { name: '보조 폐', line: '공기 용량이 50% 늘어난다.', cost: 60, model: 'g_lung' },
  magnet: { name: '세이렌 종', line: '울리면 진주와 공기 방울이 모여든다.', cost: 70, model: 'g_siren' },
  flamer: { name: '먹물 분사', line: '뜨거운 먹물로 뒤쫓는 적의 눈을 가린다.', cost: 140, model: 'g_ink' },
};
/** heavy: fired with its own key, without switching to it. core: always fitted, has its own key. */
export const WEAPONS = {
  harpoon: { name: '작살', line: '익사자를 걸어 던진다. 공기 방울을 걸면 오히려 자신이 튕겨 나간다.', cost: 40, core: 1, ammo: 1, cd: 2.4, dmg: 1, range: 48, model: 'w_harpoon' },
  scatter: { name: '소라 산탄총', line: '소라 껍데기로 만든 산탄총. 방향에 관계없이 근거리에서 쓴다.', cost: 0, ammo: 8, cd: 0.8, dmg: 1.2, range: 16, model: 'w_shell' },
  nailer: { name: '성게 기관총', line: '누르고 있으면 앞길을 가시로 뒤덮는다.', cost: 110, ammo: 140, cd: 0.075, dmg: 0.17, range: 95, model: 'w_urchin' },
  mines: { name: '폭뢰', line: '뒤쫓아 오는 적의 길목에 폭뢰를 떨어뜨린다.', cost: 130, ammo: 6, cd: 0.45, dmg: 3, range: 0, heavy: 1, model: 'w_charge' },
  rockets: { name: '어군 로켓', line: '표적을 잡고 물고기 떼를 날려 보낸다.', cost: 0, ammo: 6, cd: 0.8, dmg: 3, range: 130, heavy: 1, model: 'w_shoal' },
  arc: { name: '전기뱀장어 창', line: '한 적에서 다음 적으로 번개가 옮겨 간다.', cost: 320, ammo: 12, cd: 0.6, dmg: 1.2, range: 28, heavy: 1, model: 'w_eel' },
};
export const mk = (id) => G2.mk[id] || 1; // upgrade level 1..3
export const upCost = (id) => Math.round((80 + WEAPONS[id].cost * 0.5) * mk(id) / 10) * 10;
const read = (k, d) => { try { return JSON.parse(load(k)) ?? d; } catch { return d; } };
export const G2 = { bike: BIKES[load('rustwind:bike')] ? load('rustwind:bike') : 'pilotfish', scrap: read('rustwind:scrap', 120), owned: read('rustwind:owned', []).filter((g) => GEAR[g]), on: read('rustwind:on', []).filter((g) => GEAR[g]),
  arms: [...new Set(['harpoon', 'scatter', 'rockets', ...read('rustwind:arms', [])])].filter((w) => WEAPONS[w]), mk: read('rustwind:mk', {}), gun: 'scatter', medals: read('rustwind:medals', {}), paint: read('rustwind:paint', {}) };
export function store() { save('rustwind:bike', G2.bike); save('rustwind:scrap', JSON.stringify(G2.scrap)); save('rustwind:owned', JSON.stringify(G2.owned)); save('rustwind:on', JSON.stringify(G2.on)); save('rustwind:arms', JSON.stringify(G2.arms)); save('rustwind:mk', JSON.stringify(G2.mk)); save('rustwind:medals', JSON.stringify(G2.medals)); save('rustwind:paint', JSON.stringify(G2.paint)); }
/** Click on a piece of gear: buy it, or fit / remove it. Returns 'bought' | 'on' | 'off' | 'poor'. */
export function touchGear(id) {
  if (!G2.owned.includes(id)) { if (G2.scrap < GEAR[id].cost) return 'poor'; G2.scrap -= GEAR[id].cost; G2.owned.push(id); G2.on = [...G2.on, id].slice(-2); store(); return 'bought'; }
  const was = G2.on.includes(id); G2.on = was ? G2.on.filter((x) => x !== id) : [...G2.on, id].slice(-2); store(); return was ? 'off' : 'on';
}
/** Buy a weapon, or raise one you own to the next mark. */
export function touchArm(id) {
  const w = WEAPONS[id], own = G2.arms.includes(id); if (own && mk(id) >= 3) return 'on';
  const c = own ? upCost(id) : w.cost; if (G2.scrap < c) return 'poor'; G2.scrap -= c; if (own) G2.mk[id] = mk(id) + 1; else G2.arms.push(id); store(); return 'bought';
}
// ───────── the campaign: every road is open, three medals on each ─────────
/** Returns the indexes of newly earned medals. m: [finished, takedowns, clean]. */
export function award(id, m) { const old = G2.medals[id] || [0, 0, 0], fresh = m.map((v, i) => (v && !old[i] ? i : -1)).filter((i) => i >= 0); G2.medals[id] = old.map((v, i) => (v || m[i] ? 1 : 0)); store(); return fresh; }
export function wipe() { Object.assign(G2, { bike: 'pilotfish', scrap: 120, owned: [], on: [], arms: ['harpoon', 'scatter', 'rockets'], mk: {}, medals: {}, paint: {} }); store(); }
export const cycle = (obj, cur, d = 1) => { const k = Object.keys(obj); return k[(k.indexOf(cur) + d + k.length) % k.length]; };
