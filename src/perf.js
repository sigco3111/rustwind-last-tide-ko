// Safety net for slow or very busy machines: watches real frame times and only steps in when the ride stays slow for seconds. Everybody else always gets the full picture.
// GPU timer queries are not used on purpose: laptop GPUs lower their clock when they have time to spare, so those numbers look slow on a perfectly smooth ride.
import { DoubleSide, MeshDepthMaterial } from 'three';
const LOW = 0.55;
export class Governor {
  constructor(apply) { this.apply = apply; this.reset(); }
  reset() { this.scale = 1; this.tier = 0; this.n = this.t = this.late = 0; this.rest = 4; this.good = this.slow = 0; this.wait = 4; this.trial = null; this.hold = 0; this.back = 20; this.raised = 99; }
  set(scale, tier) { this.scale = Math.round(Math.min(1, Math.max(LOW, scale)) * 20) / 20; this.tier = tier; this.rest = 0.5; this.n = this.t = this.late = 0; this.good = 0; this.apply(this.scale, this.tier); }
  /** dt: real seconds since the last frame. Decides once per second of frames. */
  update(dt) {
    if (dt > 0.25) { this.rest = Math.max(this.rest, 1); this.n = this.t = this.late = 0; return; } // tab switch or a loading stall
    if (this.hold > 0) this.hold -= dt; if (this.rest > 0) { this.rest -= dt; return; }
    this.n++; this.t += dt; this.raised += dt; if (dt > 0.0215) this.late++; if (this.t < 1) return;
    const fps = this.n / this.t, bad = fps < 54 || this.late / this.n > 0.2; this.n = this.t = this.late = 0;
    if (this.trial) { // did the last cut help?
      const t = this.trial; this.trial = null; if (bad && fps < t.fps * 1.06) { if (++this.dud >= 1 && this.tier < 3) { const d = this.dud; this.set(Math.max(this.scale, 0.85), this.tier < 2 ? 2 : 3); this.trial = { fps: Math.min(fps, t.fps) }; this.dud = d; return; } if (this.dud >= 3) { this.hold = this.back; this.back = Math.min(300, this.back * 2); const o = this.from; this.set(o.scale, o.tier); return; } } else this.dud = 0; // fewer pixels did not help: the processor is the limit, so draw fewer things. If that does not help either, the limit is elsewhere (battery saver, a 30 Hz screen): give the picture back
    }
    if (bad) {
      this.good = 0; if (this.hold > 0 || ++this.slow < (this.scale < 1 || this.tier ? 2 : 3)) return; // one rough moment is no reason to touch the picture
      this.slow = 0; if (this.raised < 6) this.wait = Math.min(120, this.wait * 2); // the last step up was too much: try again later
      if (!this.dud) this.from = { scale: this.scale, tier: this.tier }; this.trial = { fps }; this.dud ||= 0; const cut = fps < 42 ? 0.2 : 0.1;
      if (this.scale > LOW + 0.01 && (this.scale > 0.86 || this.tier >= 3)) this.set(this.scale - cut, this.tier); else if (this.tier < 3) this.set(0.85, this.tier + 1); else this.trial = null;
    } else if ((this.slow = 0), ++this.good >= this.wait && (this.scale < 1 || this.tier > 0)) { this.raised = 0; if (this.scale < 1) this.set(this.scale + 0.05, this.tier); else this.set(0.85, this.tier - 1); }
  }
}

const twoSided = new MeshDepthMaterial({ side: DoubleSide }); // three.js shares one shadow material between one- and two-sided things, so which shader it builds depends on the drawing order; with their own material nothing is left to be built mid-ride
/** Draw everything once, tiny and off screen, so no shader or buffer has to be prepared in the middle of a ride. */
export function warmUp({ scene, camera, renderer, post, lod, size }) {
  scene.traverse((o) => { if (o.castShadow && o.material?.side === DoubleSide && !o.customDepthMaterial) o.customDepthMaterial = twoSided; });
  const hidden = [], culled = []; lod.warm(true); scene.traverse((o) => { if (!o.visible) { o.visible = true; hidden.push(o); } if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
  const rays = post.rays, px = new Uint8Array(4), gl = renderer.getContext(); post.setSize(64, 36); post.rays = 0.3; for (let i = 0; i < 2; i++) post.render(scene, camera, 0, 0.5, 0.5); // twice: in the very first frame the shadow pass does not know the lights yet, and three.js then builds its shaders again
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  hidden.forEach((o) => (o.visible = false)); culled.forEach((o) => (o.frustumCulled = true)); lod.warm(false); post.rays = rays; post.setSize(...size);
}
