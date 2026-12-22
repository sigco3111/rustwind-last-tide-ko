// The four roads, in the order they open up: each one is deeper than the last. A map picks the order of the terrain types,
// the palette, the weather and one hazard of its own. Colours are linear RGB; pairs are [start of the ride, end of the ride].
// Types: 0 open seabed, 1 trench, 2 harbour town, 3 anchor fields. The world is built once per page load for the chosen map.
import { load } from './text.js';

export const MAPS = {
  sea: {
    name: '산호 대륙붕', line: '어제까지 수심 40미터였다. 산호는 아직 눈치채지 못했다.', storm: '밀물', depth: [40, 310], seed: 20261222, phase: [0.4, 2.1, 0], types: [0, 1, 2, 3],
    zones: [['I', '산호 대륙붕'], ['II', '급경사'], ['III', '낮은 항구'], ['IV', '닻의 벌판']], dusk: [0.12, 1], flora: 1, fill: [1.0, 0.92, 0.86, 3], grip: 1, hazard: null, elite: '늙은 바늘이빨', boss: { name: '레비아탄', hint: '작살을 걸거나, 빛나는 아가미를 쏘거나, 옆구리를 차세요.', drop: 'navalmine', tint: 0x7d9ca4 },
    weather: [{ dust: 0.35, fog: 1, twist: 1 }, { dust: 0.2, fog: 1.1 }, { dust: 0.4, fog: 1.7 }, { dust: 0.3, fog: 1.4, rain: 0.8, wet: 0.9, bolt: 0.5 }], cover: [0.42, 0.8], goal: 22,
    sand: [0.455, 0.345, 0.385], salt: [0.66, 0.60, 0.66], rockC: [0.46, 0.37, 0.41], rock: [1, 1, 1], dust: [0.55, 0], lava: 0, ice: 0, bio: 0, aurora: 0, stars: 0.6, pool: [0.02, 0.30, 0.32, 1], caus: 0.85, track: [0.27, 0.22, 0.27, 0],
    fog: [[0.44, 0.60, 0.60], [0.36, 0.23, 0.29]], fsun: [[1.02, 0.86, 0.72], [1.10, 0.46, 0.33]], sun: [[1.0, 0.90, 0.76], [1.0, 0.50, 0.32]], int: [4.6, 3.6], env: [1.0, 1.5], dens: [0.00085, 0.00125], el: [0.62, 0.10], az: [0.62, 0.16],
    zen: [[0.012, 0.150, 0.250], [0.022, 0.040, 0.125]], mid: [[0.20, 0.47, 0.52], [0.40, 0.17, 0.235]], cloud: [[0.98, 0.93, 0.88], [0.98, 0.46, 0.36]], stormD: [[0.004, 0.060, 0.080], [0.006, 0.030, 0.060]], stormL: [[0.06, 0.52, 0.46], [0.30, 0.34, 0.36]], near: [0.10, 0.26, 0.28], flake: null,
  },
  frost: {
    name: '멈춰 선 파도', line: '바닷물이 물러나던 중 얼어붙었다. 파도는 하나도 떠나지 않았다.', storm: '밀물', depth: [900, 1450], seed: 77031, phase: [2.9, 0.6, 1.2], types: [3, 0, 1, 2],
    zones: [['I', '얼어붙은 닻'], ['II', '멈춰 선 파도'], ['III', '푸른 얼음 틈'], ['IV', '등불 항구']], dusk: [0.35, 1], flora: 0, fill: [0.78, 0.90, 1.0, 9], grip: 0.42, hazard: 'ice', disc: 0.16, elite: '서리 어미', boss: { name: '쇄빙수', hint: '폭뢰를 뿌립니다. 작살을 걸거나 빛나는 아가미를 쏘세요.', drop: 'charge', tint: 0x7fa6b8 },
    weather: [{ dust: 0.35, fog: 1, snow: 0.5 }, { dust: 0.8, fog: 1.7, snow: 0.9, twist: 1 }, { dust: 0.25, fog: 1.2, snow: 0.35 }, { dust: 0.6, fog: 1.5, snow: 0.8 }], cover: [0.35, 0.3], goal: 26,
    sand: [0.62, 0.71, 0.80], salt: [0.030, 0.105, 0.150], rockC: [0.17, 0.28, 0.36], rock: [0.80, 1.05, 1.25], dust: [1.5, 0.85], lava: 0, ice: 1, bio: 0, aurora: 1, stars: 1, pool: [0.01, 0.09, 0.13, 0.4], caus: 0, track: [0.12, 0.28, 0.38, 0],
    fog: [[0.26, 0.40, 0.50], [0.040, 0.085, 0.140]], fsun: [[0.72, 0.72, 0.80], [0.14, 0.28, 0.40]], sun: [[1.0, 0.90, 0.88], [0.50, 0.72, 1.0]], int: [3.2, 2.3], env: [1.1, 2.3], dens: [0.0013, 0.0012], el: [0.30, 0.42], az: [-0.55, -0.35],
    zen: [[0.06, 0.15, 0.30], [0.008, 0.018, 0.050]], mid: [[0.30, 0.45, 0.58], [0.030, 0.075, 0.130]], cloud: [[0.80, 0.80, 0.88], [0.10, 0.16, 0.24]], stormD: [[0.010, 0.060, 0.090], [0.004, 0.022, 0.045]], stormL: [[0.20, 0.56, 0.62], [0.08, 0.30, 0.38]], near: [0.16, 0.30, 0.38], flake: [1.1, 1.25, 1.4],
  },
  ember: {
    name: '검은 열수 분출구', line: '여기서는 해저 지각이 얇다. 생명들은 10억 년 동안 이 열에 기대어 살았다.', storm: '밀물', depth: [2600, 3400], seed: 990417, phase: [5.0, 3.7, 2.4], types: [1, 2, 0, 3],
    zones: [['I', '굴뚝'], ['II', '유황 마을'], ['III', '분출구 지대'], ['IV', '용광로']], dusk: [0.7, 1], flora: 0, grip: 1, hazard: 'meteor', disc: 0.2, elite: '잿빛 아가리', boss: { name: '용광로 고래', hint: '불을 내뿜습니다. 작살을 걸거나 빛나는 아가미를 쏘세요.', drop: 'bomb', tint: 0x9c6f96 },
    weather: [{ dust: 0.4, fog: 1.1 }, { dust: 0.5, fog: 1.6 }, { dust: 0.6, fog: 1.2, twist: 2 }, { dust: 0.6, fog: 1.6, bolt: 0.5 }], cover: [0.7, 0.85], goal: 30,
    fill: [0.95, 0.74, 1.0, 26], sand: [0.092, 0.078, 0.112], salt: [0.30, 0.235, 0.060], rockC: [0.105, 0.082, 0.125], rock: [0.85, 0.80, 1.0], dust: [0.6, 0], lava: 1, ice: 0, bio: 0, aurora: 0, stars: 0.25, pool: [0.30, 0.22, 0.02, 0.35], caus: 0, track: [1.0, 0.24, 0.03, 0.7],
    fog: [[0.115, 0.070, 0.165], [0.082, 0.044, 0.130]], fsun: [[0.86, 0.30, 0.20], [0.70, 0.20, 0.16]], sun: [[1.0, 0.56, 0.44], [1.0, 0.46, 0.40]], int: [3.4, 2.9], env: [3.2, 4.0], dens: [0.00125, 0.0015], el: [0.24, 0.14], az: [0.30, -0.12],
    zen: [[0.020, 0.012, 0.056], [0.010, 0.006, 0.034]], mid: [[0.150, 0.066, 0.190], [0.100, 0.038, 0.140]], cloud: [[0.42, 0.17, 0.26], [0.34, 0.11, 0.20]], stormD: [[0.010, 0.016, 0.044], [0.006, 0.010, 0.030]], stormL: [[0.46, 0.17, 0.24], [0.36, 0.11, 0.20]], near: [0.055, 0.035, 0.085], flake: [5.5, 1.5, 0.25],
  },
  black: {
    name: '영원한 밤의 심해', line: '수심 11킬로미터. 여기선 모든 것이 스스로 빛을 낸다. 당신도 그렇다.', storm: '밀물', depth: [10200, 10935], seed: 41277, phase: [1.3, 5.2, 0.4], types: [0, 2, 1, 3],
    zones: [['I', '떠도는 불빛'], ['II', '가라앉은 길'], ['III', '목구멍'], ['IV', '마지막 해저']], dusk: [0.9, 1], flora: 0, fill: [0.60, 0.86, 1.0, 20], grip: 0.8, hazard: 'bolt', disc: 0.03, city: 1, elite: '창백한 왕',
    boss: { name: '역류', hint: '번개를 부릅니다. 작살을 걸거나 빛나는 아가미를 쏘세요.', drop: 'bolt', tint: 0x86a2d8 },
    weather: [{ snow: 0.45, wet: 0.7, fog: 1.2 }, { snow: 0.3, wet: 0.8, fog: 1.7, bolt: 0.6 }, { snow: 0.4, wet: 0.7, fog: 1.5, bolt: 0.4 }, { snow: 0.5, wet: 0.9, fog: 1.3, twist: 1, bolt: 1 }], cover: [0.55, 0.65], goal: 34,
    sand: [0.052, 0.060, 0.092], salt: [0.030, 0.048, 0.092], rockC: [0.046, 0.058, 0.100], rock: [0.42, 0.52, 0.85], dust: [0.3, 0], lava: 0, ice: 0, bio: 1, aurora: 0, stars: 1, pool: [0.004, 0.030, 0.060, 0.9], caus: 0, track: [0.05, 0.95, 1.0, 1],
    fog: [[0.018, 0.052, 0.112], [0.014, 0.036, 0.092]], fsun: [[0.10, 0.20, 0.36], [0.09, 0.16, 0.32]], sun: [[0.46, 0.68, 1.0], [0.42, 0.62, 1.0]], int: [1.5, 1.4], env: [3.4, 3.8], dens: [0.0014, 0.0014], el: [0.52, 0.46], az: [0.45, -0.30],
    zen: [[0.003, 0.007, 0.028], [0.002, 0.005, 0.022]], mid: [[0.016, 0.046, 0.108], [0.013, 0.034, 0.092]], cloud: [[0.05, 0.10, 0.20], [0.05, 0.08, 0.18]], stormD: [[0.002, 0.012, 0.030], [0.002, 0.009, 0.026]], stormL: [[0.03, 0.22, 0.34], [0.05, 0.16, 0.34]], near: [0.010, 0.040, 0.080], flake: [0.35, 1.7, 2.1],
  },
};
export const ORDER = ['sea', 'frost', 'ember', 'black'];
const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('map') : null;
export const mapId = MAPS[q] ? q : MAPS[load('rustwind:map')] ? load('rustwind:map') : 'sea';
export const MAP = MAPS[mapId];
