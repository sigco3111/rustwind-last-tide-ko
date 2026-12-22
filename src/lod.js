// Level of detail. Every placed model is drawn with the coarsest version whose error stays about a pixel on screen, and not at all when the camera cannot see it.
// (Cost on a laptop is mostly the number of triangles, not the number of pixels: see dev/ and HANDOFF.md.)
import * as THREE from 'three';
import { models, propMaterial } from './gfx.js';

/** Same vertex buffers, but room for a per-mesh instanced attribute. */
export function shallow(src) {
  const g = new THREE.BufferGeometry(); g.setIndex(src.index);
  for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a);
  g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox;
  return g;
}

/** Snap vertices to a grid and drop the triangles that collapse, until at most `goal` of them are left. Returns { geo, cell, err, tris }; err = how far the surface really moved, in metres (all but the worst tenth of the vertices). */
function cluster(src, goal, cell) {
  const p = src.attributes.position, n = src.attributes.normal, m = src.attributes._mat, c = src.attributes.color, I = src.index.array, N = p.count, size = src.boundingSphere.radius, want = I.length / 3 * goal;
  const grid = new Float64Array(N), look = new Uint8Array(N), id = new Uint32Array(N), rep = new Uint32Array(N);
  for (let i = 0; i < N; i++) { // merging per facing direction and material keeps the shading crisp; positions are shared through the grid
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i), ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z), dir = ax > ay && ax > az ? (x > 0 ? 0 : 1) : ay > az ? (y > 0 ? 2 : 3) : z > 0 ? 4 : 5;
    look[i] = dir * 28 + (m.getW(i) > 0.3 ? 14 : 0) + (m.getZ(i) > 0.5 ? 7 : 0) + Math.min(6, (c.getX(i) * 6) | 0);
  }
  for (let pass = 0; pass < 24; pass++) {
    const seen = new Map(); for (let i = 0; i < N; i++) { const k = ((Math.round(p.getX(i) / cell) + 2048) * 4096 + Math.round(p.getY(i) / cell) + 2048) * 4096 + Math.round(p.getZ(i) / cell) + 2048; let v = seen.get(k); if (v === undefined) seen.set(k, (v = i)); grid[i] = k; id[i] = v; }
    let left = 0; for (let t = 0; t < I.length; t += 3) { const a = id[I[t]], b = id[I[t + 1]], d = id[I[t + 2]]; if (a !== b && b !== d && a !== d) left++; }
    if (left > want && cell < size / 5) { cell *= Math.min(1.8, Math.max(1.1, Math.sqrt(left / want))); continue; }
    const sum = new Map(); for (let i = 0; i < N; i++) { const k = id[i]; let m = sum.get(k); if (!m) sum.set(k, (m = [0, 0, 0, 0, i, 1e9])); m[0] += p.getX(i); m[1] += p.getY(i); m[2] += p.getZ(i); m[3]++; } // the vertex nearest the middle of a cell stands for all of it
    for (let i = 0; i < N; i++) { const m = sum.get(id[i]), d = (p.getX(i) - m[0] / m[3]) ** 2 + (p.getY(i) - m[1] / m[3]) ** 2 + (p.getZ(i) - m[2] / m[3]) ** 2; if (d < m[5]) { m[5] = d; m[4] = i; } }
    const off = new Float32Array(N); for (let i = 0; i < N; i++) { id[i] = sum.get(id[i])[4]; const j = id[i]; off[i] = Math.abs((p.getX(j) - p.getX(i)) * n.getX(i) + (p.getY(j) - p.getY(i)) * n.getY(i) + (p.getZ(j) - p.getZ(i)) * n.getZ(i)); } off.sort();
    const first = new Map(); for (let i = 0; i < N; i++) { const k = grid[i] * 168 + look[i], v = first.get(k); if (v === undefined) first.set(k, i); rep[i] = v ?? i; }
    const slot = new Int32Array(N).fill(-1), used = [], idx = []; const put = (v) => { const r = rep[v]; if (slot[r] < 0) { slot[r] = used.length; used.push(r); } idx.push(slot[r]); };
    for (let t = 0; t < I.length; t += 3) { const a = id[I[t]], b = id[I[t + 1]], d = id[I[t + 2]]; if (a !== b && b !== d && a !== d) { put(I[t]); put(I[t + 1]); put(I[t + 2]); } }
    const g = new THREE.BufferGeometry(); g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox; g.setIndex(used.length > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    for (const [k, a] of Object.entries(src.attributes)) { // only the vertices that are left; all of a cell sit on one shared point, so there are no cracks
      const S = a.itemSize, A = new a.array.constructor(used.length * S), get = [a.getX, a.getY, a.getZ, a.getW], out = new THREE.BufferAttribute(A, S, a.normalized), set = [out.setX, out.setY, out.setZ, out.setW];
      for (let i = 0; i < used.length; i++) { const v = k === 'position' ? id[used[i]] : used[i]; for (let j = 0; j < S; j++) set[j].call(out, i, get[j].call(a, v)); } g.setAttribute(k, out); }
    return { geo: g, cell, err: Math.max(off[(N * 0.9) | 0], cell * 0.15), tris: idx.length / 3 };
  }
}

const cache = new Map();
/** One coarse version of a model. */
export function simplify(name, src = models[name].geometry, goal = 0.2) {
  if (cache.has(name)) return cache.get(name);
  const out = src.index.count / 3 > 900 ? cluster(src, goal, src.boundingSphere.radius / 60).geo : src; cache.set(name, out); return out;
}
/** All versions of a model, finest first: [{ geo, err }] with err = how far a surface may be off, in metres. thin: leaves, where the outline moves more than the surface does. */
function levels(name, thin) {
  const src = models[name].geometry, tris = src.index.count / 3, out = [{ geo: src, err: 0, tris }]; let cell = src.boundingSphere.radius / 90;
  for (const goal of [0.45, 0.18, 0.06, 0.02]) { if (tris * goal < 60) break; const l = cluster(src, goal, cell); if (l.tris > out.at(-1).tris * 0.75) continue; cell = l.cell; out.push({ geo: l.geo, err: thin ? cell * 0.4 : l.err, tris: l.tris }); }
  return out;
}

const NEAR = 60, _m = new THREE.Matrix4(), _f = new THREE.Frustum(), _d = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _c = new THREE.Vector3(), _l = new THREE.Vector3();
const hullF = new THREE.MeshBasicMaterial(), hullD = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
/** One growing list of instances with one shape and one material. The buffers are only sent to the GPU when the list changes. */
class Slot {
  constructor(geo, mat, max, order) {
    this.geo = shallow(geo); this.tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); this.geo.setAttribute('aTint', this.tint);
    const m = (this.mesh = new THREE.InstancedMesh(this.geo, mat, max)); m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true; m.renderOrder = order; m.count = 0; m.visible = false; this.now = []; this.next = [];
  }
  commit(force) {
    const a = this.next, b = this.now, n = a.length; let same = !force && n === b.length; for (let i = 0; same && i < n; i++) same = a[i] === b[i];
    if (!same && n) { const M = this.mesh.instanceMatrix, T = this.tint; for (let i = 0; i < n; i++) { a[i].mat.toArray(M.array, i * 16); a[i].tint.toArray(T.array, i * 3); } M.clearUpdateRanges(); M.addUpdateRange(0, n * 16); T.clearUpdateRanges(); T.addUpdateRange(0, n * 3); M.needsUpdate = T.needsUpdate = true; }
    this.now = a; this.next = b; b.length = 0; this.n = n; this.mesh.visible = n > 0; if (!this.hull) this.mesh.count = n;
  }
}

export class Lod {
  constructor(scene) { this.root = new THREE.Group(); this.root.matrixAutoUpdate = false; this.root.updateMatrixWorld = () => {}; scene.add(this.root); this.kinds = []; this.tick = 0; this.last = new THREE.Vector3(0, 0, 0); this.lastS = -1e9; this.dirty = true; }
  /** items: [{ mat, tint, s, lat, back? }] */
  add(name, items, opts, range, shadow) {
    const L = levels(name, opts.double), sph = models[name].geometry.boundingSphere, n = items.length, near = propMaterial(opts), far = propMaterial({ ...opts, far: true }); items.sort((a, b) => a.s - b.s);
    for (const it of items) { it.c = sph.center.clone().applyMatrix4(it.mat); it.k = it.mat.getMaxScaleOnAxis(); it.r = sph.radius * it.k; it.lv = -1; it.far = false; it.hide = false; it.kind = null; }
    const mk = (g, m, o) => { const s = new Slot(g.geo, m, n, o); this.root.add(s.mesh); return s; };
    const kind = { name, items, range, L, near: L.map((g, i) => mk(g, near, i - 9)), far: L.map((g, i) => mk(g, far, i - 5)), hull: null, dirty: true, from: 0, big: items.reduce((m, it) => Math.max(m, it.r), 0) };
    if (shadow) kind.hull = L.map((g) => { const s = mk(g, opts.double ? hullD : hullF, 0); s.hull = true; s.mesh.receiveShadow = false; s.mesh.castShadow = true; s.mesh.onBeforeShadow = () => { s.mesh.count = s.n; }; s.mesh.onAfterShadow = () => { s.mesh.count = 0; }; return s; }); // drawn into the shadow map only
    for (const it of items) it.kind = kind; this.kinds.push(kind);
  }
  touch(it) { it.kind.dirty = true; this.dirty = true; }
  /** detail 1 … 0.6; focus: centre of the shadow map, sun: direction towards the light, px: picture height / (2 tan(fov/2)). */
  update(camera, camS, detail, focus, sun, half = 75) {
    camera.updateMatrixWorld(); camera.getWorldDirection(_d); const cut = _d.dot(this.last) < 0.985 || Math.abs(camS - this.lastS) > 12, T = ++this.tick; this.last.copy(_d); this.lastS = camS;
    _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const P = _f.planes, eye = camera.position, px = 780, slack = 1.5 / (detail * detail);
    _r.set(sun.z, 0, -sun.x).normalize(); _u.crossVectors(sun, _r).normalize();
    for (let q = 0; q < this.kinds.length; q++) {
      const K = this.kinds[q]; if (!cut && !K.dirty && (T + q) % 4) continue; const force = K.dirty; K.dirty = false;
      const wide = K.range > 1200, back = wide ? 500 : 130, ahead = K.range * (wide ? 1 : detail), I = K.items; let i = K.from; const lo = camS - back - K.big; while (i > 0 && I[i - 1].s > lo) i--; while (i < I.length && I[i].s < lo) i++; K.from = i;
      for (; i < I.length; i++) {
        const it = I[i], ds = it.s - camS; if (ds > ahead) break; if (it.hide) continue;
        const c = it.c, r = it.r, dist = Math.max(0.5, _c.subVectors(c, eye).length() - r), pad = r + 5 + dist * 0.05; let see = true; for (let k = 0; k < 4 && see; k++) see = P[k].distanceToPoint(c) > -pad; // (left, right, bottom, top)
        const e = it.k / dist * px * (it.back ? 0.5 : 1); let lv = 0; while (lv < K.L.length - 1 && K.L[lv + 1].err * e < slack) lv++;
        if (lv !== it.lv && it.lv >= 0 && it.lv < K.L.length) { const o = it.lv; if (lv > o ? K.L[o + 1].err * e > slack * 0.85 : K.L[o].err * e < slack * 1.15) lv = o; } it.lv = lv; it.far = dist > (it.far ? NEAR - 4 : NEAR + 2);
        if (see && r / dist * px > 1.2) (it.far ? K.far : K.near)[lv].next.push(it);
        if (K.hull && dist < 190) { _l.subVectors(c, focus); if (Math.abs(_l.dot(_r)) < half + r + 5 && Math.abs(_l.dot(_u)) < half + r + 5) K.hull[see ? lv : Math.min(lv + 1, K.L.length - 1)].next.push(it); }
      }
      for (let l = 0; l < K.L.length; l++) { K.near[l].commit(force); K.far[l].commit(force); K.hull?.[l].commit(force); }
    }
  }
  /** Before the first frame: draw one of everything, so that no buffer has to be sent in the middle of a ride. */
  warm(on) { for (const K of this.kinds) for (const S of [K.near, K.far, K.hull || []]) for (const s of S) { if (on) { K.items[0].mat.toArray(s.mesh.instanceMatrix.array); s.mesh.instanceMatrix.needsUpdate = s.tint.needsUpdate = true; s.n = 1; s.mesh.visible = true; if (!s.hull) s.mesh.count = 1; } else { s.now.length = 0; s.n = 0; if (!s.hull) s.mesh.count = 0; s.mesh.visible = false; } } if (!on) { for (const K of this.kinds) K.dirty = true; } }
}
