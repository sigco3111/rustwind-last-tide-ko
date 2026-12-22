// Dev only: rides the current map with the autopilot. Open ?auto&manual&map=…, then: const { rides } = await import('/dev/balance.js'); rides()
export function rides(seeds = [11, 22, 33, 44], arms = ['scatter', 'nailer'], level = 'normal') {
  const g = __g.game, out = []; __g.S.level = level; g.setBike(g.bike, [], arms); const c = {}; let cur = c;
  if (!g.devHook) { g.devHook = true; for (const k of ['fury', 'twister', 'flung', 'elite', 'strike', 'crate', 'wipe', 'dry']) g.on(k, () => (window.__c[k] = (window.__c[k] || 0) + 1)); g.on('hurt', (e) => (window.__c['h:' + e.why] = (window.__c['h:' + e.why] || 0) + 1)); g.on('hauler', () => (window.__b = null)); }
  const rnd = Math.random; for (const seed of seeds) { let s = seed * 7919; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; window.__c = {}; __g.begin(); let boss = 'none'; const r = __g.sim(200, (q) => { if (q.haul) boss = q.haul.dead ? 'killed' : q.haul.hp.toFixed(1); return q.state !== 'ride'; }); out.push([r.st, r.s, r.t + 's', 'hp' + r.hp, 'k' + r.k, r.score, 'boss ' + boss, JSON.stringify(window.__c).replace(/["{}]/g, '')].join(' ')); } Math.random = rnd; return out.join('\n');
}
/** Average cost of one drawn frame (ms, GPU included) at a few places on the road. */
export function cost(at = [900, 2500, 4000, 5400], n = 24) {
  const gl = __g.renderer.getContext(), px = new Uint8Array(4), out = []; for (const s of at) { __g.begin(s); __g.sim(3); const t = performance.now(); for (let i = 0; i < n; i++) { __g.sim(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } out.push(`${s}: ${((performance.now() - t) / n).toFixed(1)} ms ${(__g.stats.tris / 1e6).toFixed(2)}M ${__g.stats.calls}`); } return out.join(' | ') + ' ' + gl.drawingBufferWidth + 'x' + gl.drawingBufferHeight;
}
