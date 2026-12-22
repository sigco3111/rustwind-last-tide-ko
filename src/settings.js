// Player settings and key bindings. Everything is saved in localStorage and read live by the game.
import { load, save } from './text.js';

const DEF = { master: 85, music: 70, sfx: 90, voice: 90, quality: 'auto', fov: 0, shake: 100, blur: 100, grain: true, camh: 0, units: 'km', hud: true, fps: false, level: 'normal' };
const read = (k, d) => { try { return { ...d, ...JSON.parse(load(k) || '{}') }; } catch { return { ...d }; } };
export const S = read('rustwind:settings', { ...DEF, level: load('rustwind:level') || 'normal' });
const subs = [];
export const onSettings = (f) => subs.push(f);
export function setS(k, v) { S[k] = v; save('rustwind:settings', JSON.stringify(S)); for (const f of subs) f(k, v); }
export function resetS() { for (const [k, v] of Object.entries(DEF)) S[k] = v; save('rustwind:settings', JSON.stringify(S)); for (const f of subs) f('*'); }

/** What the settings screen shows: [key, label, kind, options, help] by section. */
export const SECTIONS = [
  ['소리', [['master', '전체 음량', 'range', [0, 100, 5]], ['music', '음악', 'range', [0, 100, 5]], ['sfx', '효과음', 'range', [0, 100, 5]]]],
  ['화면', [['quality', '그래픽 품질', 'pick', ['auto', 'low', 'medium', 'high']], ['fov', '시야각', 'range', [-10, 20, 2]], ['camh', '카메라 높이', 'range', [-50, 100, 10]], ['shake', '카메라 흔들림', 'range', [0, 150, 10]], ['blur', '속도 흐림 효과', 'range', [0, 150, 10]], ['grain', '필름 입자', 'bool'], ['full', '전체 화면', 'full']]],
  ['게임', [['level', '난이도', 'pick', ['easy', 'normal', 'hard']], ['units', '속도 단위', 'pick', ['km', 'mi']], ['hud', '정보 표시', 'bool'], ['fps', '프레임률 표시', 'bool']]],
];

// ───────── keys ─────────
// Order of the default keys: left hand, right hand, mouse. Steer with one hand and everything else is under the other.
export const ACTIONS = {
  throttle: ['가속', ['KeyW', 'ArrowUp']], brake: ['브레이크', ['KeyS', 'ArrowDown']], left: ['왼쪽 조향', ['KeyA', 'ArrowLeft']], right: ['오른쪽 조향', ['KeyD', 'ArrowRight']],
  boost: ['부스트', ['ShiftLeft', 'ShiftRight']], drift: ['드리프트 / 공중제비', ['Space']], fire: ['발사', ['KeyF', 'KeyJ', 'Mouse0']], kick: ['발차기', ['KeyQ', 'KeyK']], harpoon: ['작살', ['KeyE', 'KeyL', 'Mouse2']], special: ['로켓 / 중화기', ['KeyR', 'KeyI']], fury: ['빛을 밝혀라', ['KeyG', 'KeyU']],
  swap: ['다음 무기', ['Tab', 'KeyH']], flame: ['먹물 분사', ['KeyC', 'KeyO']], back: ['뒤돌아보기', ['KeyX']], camera: ['카메라 전환', ['KeyV']], mute: ['음소거', ['KeyM']],
};
let own = {}; try { own = JSON.parse(load('rustwind:keys2') || '{}'); } catch { own = {}; }
export const keysOf = (a) => own[a] || ACTIONS[a][1];
/** Give `code` to an action; whoever had it loses it. */
export function bind(a, code) {
  for (const b of Object.keys(ACTIONS)) if (b !== a && keysOf(b).includes(code)) own[b] = keysOf(b).filter((c) => c !== code);
  own[a] = [code, ...keysOf(a).filter((c) => c !== code)].slice(0, 3); save('rustwind:keys2', JSON.stringify(own));
}
export function resetKeys() { own = {}; save('rustwind:keys2', '{}'); }
const NAMES = { ShiftLeft: 'SHIFT', ShiftRight: 'R SHIFT', ControlLeft: 'CTRL', ControlRight: 'R CTRL', AltLeft: 'ALT', AltRight: 'R ALT', Space: 'SPACE', Tab: 'TAB', Mouse0: '왼쪽 클릭', Mouse1: '휠 클릭', Mouse2: '오른쪽 클릭', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: 'ENTER', Backspace: 'BKSP', CapsLock: 'CAPS' };
/** The key to show for an action: the one under the hand that is free (0 left, 1 right, 2 mouse). */
let hand = 1; export const hint = (a) => { const k = keysOf(a); return k[hand] || k[0]; };
export function setHand(h) { if (h === hand) return false; hand = h; return true; }
export const keyName = (c) => (c ? NAMES[c] || c.replace(/^(Key|Digit|Numpad)/, '').toUpperCase() : '—');
