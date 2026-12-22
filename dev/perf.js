// Dev only: where the frame time goes. Open ?auto&manual&map=…, then: const { perf } = await import('/dev/perf.js'); perf()
const gl = () => __g.renderer.getContext(), px = new Uint8Array(4);
const ms = (n = 20) => { const c = gl(), v = []; for (let i = 0; i < n; i++) { const t = performance.now(); __g.post.render(__g.scene, __g.camera, 1 + i / 60, 0.5, 0); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); v.push(performance.now() - t); } v.sort((a, b) => a - b); return v[n >> 1]; };
export function perf(at = [900, 2500, 4000, 5400]) {
  const { renderer, scene, post, world, weather, fx } = __g, out = [];
  for (const s of at) {
    __g.begin(s); __g.sim(3); ms(6); const r = { s, all: ms() }; const W = post._width, H = post._height;
    const cpu = performance.now(); __g.sim(1); r.cpuStep = (performance.now() - cpu) / 60; ms(4);
    renderer.shadowMap.autoUpdate = false; r.noShadowPass = ms(); renderer.shadowMap.autoUpdate = true;
    post.setSize(W / 2, H / 2); ms(4); r.half = ms(); post.setSize(W, H); ms(4);
    const sm = post.samples; post.setSamples(0); ms(4); r.msaa0 = ms(); post.setSamples(2); ms(4); r.msaa2 = ms(); post.setSamples(sm); ms(4);
    const ov = scene.overrideMaterial; scene.overrideMaterial = new __g.THREE.MeshBasicMaterial({ color: 0x888888 }); ms(4); r.flat = ms(); scene.overrideMaterial = ov; ms(4);
    const trs = []; scene.traverse((o) => { if (o.visible && o.material?.transparent) trs.push(o); }); trs.forEach((o) => (o.visible = false)); r.noTransp = ms(); trs.forEach((o) => (o.visible = true));
    const b = post.bloomStrength; post.bloomStrength = 0; r.noBloom = ms(); post.bloomStrength = b;
    renderer.info.reset(); post.render(scene, __g.camera, 1, 0.5, 0); r.calls = renderer.info.render.calls; r.Mtri = renderer.info.render.triangles / 1e6;
    out.push(Object.entries(r).map(([k, v]) => k + ' ' + (+v).toFixed(k === 's' || k === 'calls' ? 0 : 1)).join('  '));
  }
  return out.join('\n') + '\n' + post._width + 'x' + post._height;
}
/** Rides the whole road, draws every 4th frame and reports the spread and the worst frames (hitches). */
export function hitches(from = 0, step = 4) {
  const c = gl(), g = __g.game, v = [], pg = () => __g.renderer.info.programs.length; __g.begin(from); let n0 = pg();
  while (g.state === 'ride' && v.length < 3000) { const t = performance.now(); __g.sim(step / 60); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); const n = pg(); v.push([performance.now() - t, Math.round(g.p.s), n - n0]); n0 = n; g.p.hp = 100; }
  const s = v.map((x) => x[0]).sort((a, b) => a - b), q = (k) => s[Math.floor((s.length - 1) * k)].toFixed(1);
  return `frames ${v.length}  p50 ${q(0.5)}  p95 ${q(0.95)}  p99 ${q(0.99)}  max ${q(1)}  programs ${pg()}\n` + v.slice().sort((a, b) => b[0] - a[0]).slice(0, 14).map((x) => `${x[0].toFixed(0)}ms@${x[1]}${x[2] ? ' +' + x[2] + 'prog' : ''}`).join('  ');
}
