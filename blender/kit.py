# Modelling kit for RUSTWIND. Runs inside Blender (bpy).
#
# Everything is authored directly in the GAME frame: +X = left, +Y = up, +Z = forward, metres.
# Each asset becomes one mesh per node with these vertex attributes (written to a plain .glb):
#   POSITION, NORMAL
#   COLOR_0  rgb = linear albedo, a = ambient occlusion baked here by ray casting
#   _MAT     x = roughness, y = metalness, z = paint (1 = tinted by the instance colour), w = emissive
# so the game can draw any prop with a single shared material and one draw call per instanced asset.
import bpy, bmesh, math, random, struct, json, os
import numpy as np
from mathutils import Vector as V, Matrix, Quaternion, noise
from mathutils.bvhtree import BVHTree

PI = math.pi


def lin(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


class Mat:
    def __init__(s, hexcol, rough=0.7, metal=0.0, paint=0.0, emis=0.0, edge=0.0, edgecol=0x9a8f80):
        s.c, s.r, s.m, s.p, s.e, s.edge, s.ec = lin(hexcol), rough, metal, paint, emis, edge, lin(edgecol)


RUST = Mat(0x6b4530, 0.88, 0.25, edge=0.4, edgecol=0xa5643a)
RUSTD = Mat(0x443026, 0.92, 0.2, edge=0.35, edgecol=0x85502f)
STEEL = Mat(0x6d6a64, 0.42, 0.9, edge=0.5, edgecol=0xc9c2b4)
DARK = Mat(0x24221f, 0.6, 0.6, edge=0.45, edgecol=0x8a8378)
BLACK = Mat(0x121110, 0.75, 0.1)
CHROME = Mat(0xa8a49a, 0.2, 1.0, edge=0.3, edgecol=0xffffff)
PAINT = Mat(0xd8d2c4, 0.55, 0.15, paint=1.0, edge=0.6, edgecol=0x6b4a35)
RUBBER = Mat(0x171614, 0.93, 0.0)
RUBBERD = Mat(0x3a332a, 0.97, 0.0)
LEATHER = Mat(0x3b2418, 0.62, 0.0, edge=0.3, edgecol=0x7a5236)
LEATHERL = Mat(0x6a4527, 0.66, 0.0, edge=0.35, edgecol=0xa57a4c)
CLOTH = Mat(0x54493a, 0.96, 0.0)
CLOTHD = Mat(0x2c2824, 0.96, 0.0)
CLOTHR = Mat(0x8c2a1c, 0.95, 0.0)
CANVAS = Mat(0x9a8560, 0.97, 0.0)
WOOD = Mat(0x6e553b, 0.92, 0.0, edge=0.35, edgecol=0xa58a66)
WOODD = Mat(0x43342a, 0.94, 0.0, edge=0.3, edgecol=0x7a6350)
CONC = Mat(0x8d8272, 0.95, 0.0, edge=0.3, edgecol=0xb8ab96)
BONE = Mat(0xcfc3a6, 0.8, 0.0)
SKIN = Mat(0x8a5a3e, 0.7, 0.0)
GLASS = Mat(0x0d1214, 0.12, 0.6)
LAMP = Mat(0xffd9a0, 0.4, 0.0, emis=1.0)
LAMPR = Mat(0xff2a12, 0.4, 0.0, emis=0.75)
WINDOW = Mat(0xffa751, 0.6, 0.0, emis=0.42)
HAZ = Mat(0xb98a24, 0.7, 0.1, edge=0.5, edgecol=0x5d3a22)


class Node:
    """One exported mesh. `parts` hold triangle soup with per-corner normal, colour and material."""

    def __init__(s, name, origin=(0, 0, 0)):
        s.name, s.origin, s.parts = name, V(origin), []
        s.xf = Matrix.Identity(4)

    # ── adding geometry ──
    def bm(s, bm, mat, bevel=0.0, seg=1, smooth=38, jitter=0.0, jscale=1.0, maxedge=0.0, recalc=True):
        if recalc:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bev = None
        if bevel > 0:
            es = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.5]
            if es:
                r = bmesh.ops.bevel(bm, geom=es, offset=bevel, offset_type='OFFSET', segments=seg,
                                    profile=0.5, affect='EDGES', clamp_overlap=True)
                bev = set(f.index for f in [] )
                layer = bm.faces.layers.int.new('bev')
                for f in r['faces']:
                    if f.is_valid:
                        f[layer] = 1
        if maxedge > 0:
            for _ in range(6):
                es = [e for e in bm.edges if e.calc_length() > maxedge]
                if not es:
                    break
                bmesh.ops.subdivide_edges(bm, edges=es, cuts=1, use_grid_fill=True)
                bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        if jitter:
            for v in bm.verts:
                v.co += noise.noise_vector(v.co * jscale) * jitter
        bm.transform(s.xf)
        if s.xf.determinant() < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        layer = bm.faces.layers.int.get('bev')
        flags = [f[layer] if layer else 0 for f in bm.faces]
        me = bpy.data.meshes.new('tmp')
        bm.to_mesh(me)
        bm.free()
        if smooth:
            me.shade_smooth()
            me.set_sharp_from_angle(angle=math.radians(smooth))
        n = len(me.loops)
        if n:
            idx = np.empty(n, np.int32); me.loops.foreach_get('vertex_index', idx)
            co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
            if smooth:
                nr = np.empty(n * 3, np.float32); me.corner_normals.foreach_get('vector', nr)
                nr = nr.reshape(-1, 3)
            else:
                fn = np.empty(len(me.polygons) * 3, np.float32); me.polygons.foreach_get('normal', fn)
                nr = np.repeat(fn.reshape(-1, 3), 3, axis=0)
            f = np.repeat(np.array(flags, np.float32), 3)[:, None] * mat.edge
            col = np.array(mat.c, np.float32)[None] * (1 - f) + np.array(mat.ec, np.float32)[None] * f
            m = np.tile(np.array([mat.r, mat.m, mat.p, mat.e], np.float32), (n, 1))
            m[:, 2:3] *= (1 - f)
            s.parts.append((co.reshape(-1, 3)[idx], nr, col, m))
        bpy.data.meshes.remove(me)
        return s

    def box(s, size, loc, mat, rot=None, bevel=0.012, seg=1, taper=None, **k):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            if taper and v.co.y > 0:
                v.co.x *= taper[0]; v.co.z *= taper[1]
            v.co = V((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        M = Matrix.Translation(loc)
        if rot:
            M = M @ euler(rot)
        bm.transform(M)
        return s.bm(bm, mat, bevel=min(bevel, min(size) * 0.45), seg=seg, **k)

    def cyl(s, a, b, r, mat, r2=None, n=16, bevel=0.0, caps=True, **k):
        a, b = V(a), V(b)
        d = b - a
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=caps, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=d.length)
        bm.transform(Matrix.Translation((a + b) / 2) @ V((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4())
        return s.bm(bm, mat, bevel=bevel, **k)

    def ball(s, loc, r, mat, sub=3, **k):
        r = (r, r, r) if not hasattr(r, '__len__') else r
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
        bm.transform(Matrix.Translation(loc) @ Matrix.Diagonal((*r, 1)))
        return s.bm(bm, mat, **k)

    def torus(s, loc, R, r, mat, axis=(1, 0, 0), n=40, m=12, squash=1.0, flat=0.0, **k):
        prof = []
        for j in range(m):
            t = 2 * PI * j / m
            c, d = math.cos(t), math.sin(t)
            if flat:  # squared-off tread
                e = 1 - flat
                c = math.copysign(abs(c) ** e, c); d = math.copysign(abs(d) ** e, d)
            prof.append((R + r * c, r * squash * d))
        return s.lathe(prof, loc, mat, axis=axis, n=n, closed=True, **k)

    def lathe(s, prof, loc, mat, axis=(0, 1, 0), n=32, closed=False, arc=2 * PI, start=0.0, **k):
        """prof: [(radius, height along axis)]"""
        bm = bmesh.new()
        full = abs(arc - 2 * PI) < 1e-6
        rings = []
        cnt = n if full else n + 1
        for i in range(cnt):
            a = start + arc * i / n
            rings.append([bm.verts.new((p[0] * math.cos(a), p[0] * math.sin(a), p[1])) for p in prof])
        for i in range(n):
            A, B = rings[i], rings[(i + 1) % cnt]
            for j in range(len(prof) if closed else len(prof) - 1):
                q = [A[j], B[j], B[(j + 1) % len(prof)], A[(j + 1) % len(prof)]]
                try:
                    bm.faces.new(q)
                except ValueError:
                    pass
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bm.transform(Matrix.Translation(loc) @ V((0, 0, 1)).rotation_difference(V(axis)).to_matrix().to_4x4())
        return s.bm(bm, mat, **k)

    def tube(s, pts, r, mat, n=10, res=6, caps=True, flat=(1, 1), folds=0.0, fscale=9.0, up=(0, 1, 0), smooth=60, **k):
        """Swept tube through control points (Catmull-Rom). r: radius or list per control point."""
        P = [V(p) for p in pts]
        R = list(r) if hasattr(r, '__len__') else [r] * len(P)
        C, Q = [], []
        for i in range(len(P) - 1):
            p0, p1, p2, p3 = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
            for j in range(res):
                t = j / res
                C.append(0.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
                Q.append(R[i] + (R[i + 1] - R[i]) * (3 * t * t - 2 * t ** 3))
        C.append(P[-1]); Q.append(R[-1])
        bm = bmesh.new()
        rings = []
        ref = V(up)
        for i, c in enumerate(C):
            t = (C[min(i + 1, len(C) - 1)] - C[max(i - 1, 0)]).normalized()
            sx = ref.cross(t)
            if sx.length < 1e-3:
                sx = V((1, 0, 0)).cross(t)
            sx.normalize()
            sy = t.cross(sx)
            ref = sy
            ring = []
            for j in range(n):
                a = 2 * PI * j / n
                rr = Q[i]
                p = c + sx * (math.cos(a) * rr * flat[0]) + sy * (math.sin(a) * rr * flat[1])
                if folds:
                    p += (p - c) * folds * noise.noise(V((p.x * fscale * .5, p.y * fscale, p.z * fscale)))
                ring.append(bm.verts.new(p))
            rings.append(ring)
        for A, B in zip(rings, rings[1:]):
            for j in range(n):
                bm.faces.new((A[j], A[(j + 1) % n], B[(j + 1) % n], B[j]))
        if caps:
            bm.faces.new(rings[0]); bm.faces.new(rings[-1])
        return s.bm(bm, mat, smooth=smooth, **k)

    def loft(s, secs, mat, n=20, power=2.4, caps=True, smooth=50, shape=None, **k):
        """secs: [(centre, half width x, half height y)] stacked along z; superellipse cross-sections.
        shape(theta, i) optionally scales the radius."""
        bm = bmesh.new()
        rings = []
        for i, (c, w, h) in enumerate(secs):
            ring = []
            for j in range(n):
                a = 2 * PI * j / n
                x, y = math.cos(a), math.sin(a)
                q = (abs(x) ** power + abs(y) ** power) ** (-1 / power)
                if shape:
                    q *= shape(a, i)
                ring.append(bm.verts.new((c[0] + x * q * w, c[1] + y * q * h, c[2])))
            rings.append(ring)
        for A, B in zip(rings, rings[1:]):
            for j in range(n):
                bm.faces.new((A[j], A[(j + 1) % n], B[(j + 1) % n], B[j]))
        if caps:
            bm.faces.new(rings[0]); bm.faces.new(rings[-1])
        return s.bm(bm, mat, smooth=smooth, **k)

    def poly(s, verts, faces, mat, thick=0.0, **k):
        bm = bmesh.new()
        vs = [bm.verts.new(v) for v in verts]
        for f in faces:
            bm.faces.new([vs[i] for i in f])
        if thick:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bmesh.ops.solidify(bm, geom=bm.faces[:] + bm.edges[:] + bm.verts[:], thickness=thick)
        return s.bm(bm, mat, **k)

    def plate(s, a, b, c, d, mat, thick=0.03, bevel=0.0, **k):
        a, b, c, d = map(V, (a, b, c, d))
        n = (b - a).cross(d - a).normalized() * thick
        vs = [a, b, c, d, a - n, b - n, c - n, d - n]
        return s.poly(vs, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], mat, bevel=bevel, **k)

    def corr(s, o, u, v, waves, amp, mat, thick=0.02, rows=1, **k):
        """Corrugated sheet from corner o spanned by u (across the waves) and v."""
        o, u, v = V(o), V(u), V(v)
        nrm = u.cross(v).normalized()
        prof = [(0, 0), (0.3, 0), (0.5, 1), (0.8, 1)]
        us = [((w + p[0]) / waves, p[1]) for w in range(waves) for p in prof] + [(1, 0)]
        bm = bmesh.new()
        front = [[bm.verts.new(o + u * a + v * (r / rows) + nrm * (h * amp)) for a, h in us] for r in range(rows + 1)]
        back = [[bm.verts.new(o + u * a + v * (r / rows) + nrm * (h * amp - thick)) for a, h in us] for r in range(rows + 1)]
        for r in range(rows):
            for i in range(len(us) - 1):
                bm.faces.new((front[r][i], front[r][i + 1], front[r + 1][i + 1], front[r + 1][i]))
                bm.faces.new((back[r][i + 1], back[r][i], back[r + 1][i], back[r + 1][i + 1]))
        for i in range(len(us) - 1):
            bm.faces.new((back[0][i], back[0][i + 1], front[0][i + 1], front[0][i]))
            bm.faces.new((front[rows][i], front[rows][i + 1], back[rows][i + 1], back[rows][i]))
        for r in range(rows):
            bm.faces.new((back[r + 1][0], back[r][0], front[r][0], front[r + 1][0]))
            bm.faces.new((front[r + 1][-1], front[r][-1], back[r][-1], back[r + 1][-1]))
        return s.bm(bm, mat, smooth=20, recalc=False, **k)

    def beam(s, a, b, w, mat, h=None, bevel=0.0):
        """Square beam between two points."""
        a, b = V(a), V(b)
        d = b - a
        h = h or w
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        up = V((0, 1, 0)) if abs(d.normalized().y) < 0.95 else V((0, 0, 1))
        z = d.normalized(); x = up.cross(z).normalized(); y = z.cross(x)
        M = Matrix((x, y, z)).transposed().to_4x4()
        bm.transform(Matrix.Translation((a + b) / 2) @ M @ Matrix.Diagonal((w, h, d.length, 1)))
        return s.bm(bm, mat, bevel=bevel, smooth=0)

    def lattice(s, a, b, wa, wb, bays, bar, mat, diag=0.6):
        """Four-legged lattice mast/boom from a to b, widths wa → wb."""
        a, b = V(a), V(b)
        d = (b - a).normalized()
        up = V((0, 0, 1)) if abs(d.z) < 0.9 else V((1, 0, 0))
        x = up.cross(d).normalized(); y = d.cross(x)
        C = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        def P(i, k):
            t = i / bays
            w = (wa + (wb - wa) * t) / 2
            return a + (b - a) * t + x * (C[k][0] * w) + y * (C[k][1] * w)
        for k in range(4):
            s.beam(P(0, k), P(bays, k), bar, mat)
        for i in range(bays + 1):
            for k in range(4):
                s.beam(P(i, k), P(i, (k + 1) % 4), bar * diag, mat)
        for i in range(bays):
            for k in range(4):
                q = (k + 1) % 4
                s.beam(P(i, k) if i % 2 else P(i, q), P(i + 1, q) if i % 2 else P(i + 1, k), bar * diag, mat)
        return s

    def wheel(s, c, R, w, tyre=RUBBER, rim=STEEL, spokes=0, blocks=26, side=0, hub=CHROME, n=44):
        """Wheel around the X axis."""
        c = V(c)
        r = w * 0.5
        s.torus(c, R - r * 0.95, r, tyre, n=n, m=14, squash=1.0, flat=0.35)
        rows = [(-0.55, 0.0), (0.0, 0.5), (0.55, 0.0)] if w > 0.18 else [(-0.4, 0), (0.4, 0.5)]
        for i in range(blocks):
            for u, ph in rows:
                a = 2 * PI * (i + ph) / blocks
                rr = R + 0.006 - abs(u) * w * 0.07
                p = c + V((u * w * 0.62, math.cos(a) * rr, math.sin(a) * rr))
                s.box((w * 0.27, 0.035, 2 * PI * R / blocks * 0.55), p, tyre, rot=(a, 0, u * -0.5), bevel=0.006)
        ri = R - w * 0.95
        s.lathe([(ri, -w * .36), (ri + .03, -w * .40), (ri + .03, w * .40), (ri, w * .36), (ri - .03, w * .2), (ri - .03, -w * .2)], c, rim, axis=(1, 0, 0), n=n, closed=True)
        if spokes:
            s.cyl(c - V((w * .42, 0, 0)), c + V((w * .42, 0, 0)), 0.05, hub, bevel=0.008)
            for i in range(spokes):
                a = 2 * PI * i / spokes
                sgn = 1 if i % 2 else -1
                a2 = a + 0.35 * (1 if (i // 2) % 2 else -1)
                s.cyl(c + V((sgn * w * .3, math.cos(a) * .045, math.sin(a) * .045)),
                      c + V((sgn * w * .08, math.cos(a2) * (ri - .01), math.sin(a2) * (ri - .01))), 0.0045, rim, n=5)
        else:
            s.lathe([(0.0, -w * .1), (ri * .45, -w * .1), (ri * .6, -w * .2), (ri, -w * .2), (ri, w * .2), (ri * .6, w * .2), (ri * .45, w * .1), (0.0, w * .1)], c, rim, axis=(1, 0, 0), n=24)
            for sd in (-1, 1):
                s.cyl(c + V((sd * w * .08, 0, 0)), c + V((sd * w * .22, 0, 0)), ri * .28, hub, bevel=.01)
                for i in range(6):
                    a = 2 * PI * i / 6
                    q = c + V((sd * w * .1, math.cos(a) * ri * .42, math.sin(a) * ri * .42))
                    s.cyl(q, q + V((sd * w * .08, 0, 0)), .016, hub, n=6)
        return s

    def soup(s):
        return [np.concatenate([p[i] for p in s.parts]) for i in range(4)]


def euler(r):
    return Quaternion((0, 1, 0), r[1]).to_matrix().to_4x4() @ Quaternion((1, 0, 0), r[0]).to_matrix().to_4x4() @ Quaternion((0, 0, 1), r[2]).to_matrix().to_4x4()


# ───────────────────────── baking + export ─────────────────────────

def hemi(n):
    out = []
    for i in range(n):  # cosine-weighted Hammersley
        u = (i + .5) / n
        b, x, f = i, 0.0, .5
        while b:
            x += f * (b & 1); b >>= 1; f *= .5
        r = math.sqrt(u)
        out.append((r * math.cos(2 * PI * x), r * math.sin(2 * PI * x), math.sqrt(1 - u)))
    return out


def export(path, nodes, ao=0.8, rays=28, ground=True, strength=1.0, preview=None):
    """nodes: list of Node. AO is computed against all nodes together (in their assembled pose)."""
    soups = [n.soup() for n in nodes]
    allp = np.concatenate([s[0] for s in soups]).astype(np.float64)
    tree = BVHTree.FromPolygons([tuple(p) for p in allp], [(i, i + 1, i + 2) for i in range(0, len(allp), 3)], all_triangles=True)
    H = hemi(rays)
    gltf = {'asset': {'version': '2.0', 'generator': 'rustwind blender kit'}, 'scene': 0, 'scenes': [{'nodes': []}],
            'nodes': [], 'meshes': [], 'materials': [{'name': 'props'}], 'accessors': [], 'bufferViews': [], 'buffers': []}
    blob = bytearray()

    def acc(arr, ctype, typ, norm=False, target=34962, mm=False):
        while len(blob) % 4:
            blob.append(0)
        d = arr.tobytes()
        gltf['bufferViews'].append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(d), 'target': target})
        blob.extend(d)
        a = {'bufferView': len(gltf['bufferViews']) - 1, 'componentType': ctype, 'count': len(arr) if arr.ndim > 1 else arr.size, 'type': typ}
        if norm:
            a['normalized'] = True
        if mm:
            a['min'] = [float(x) for x in arr.min(0)]; a['max'] = [float(x) for x in arr.max(0)]
        gltf['accessors'].append(a)
        return len(gltf['accessors']) - 1

    tris = 0
    for node, (p, n, c, m) in zip(nodes, soups):
        key = np.concatenate([np.round(p * 2000), np.round(n * 60), np.round(c * 400), np.round(m * 100)], axis=1).astype(np.int32)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        P, N, C, Mx = p[first], n[first], c[first], m[first]
        A = np.ones(len(P), np.float32)
        cache = {}
        for i in range(len(P)):
            k = (*np.round(P[i] * 200).astype(int), *np.round(N[i] * 6).astype(int))
            if k in cache:
                A[i] = cache[k]; continue
            nn = V(N[i])
            if nn.length < .1:
                continue
            nn.normalize()
            t = nn.orthogonal().normalized(); bt = nn.cross(t)
            o = V(P[i]) + nn * 0.004
            occ = 0.0
            for h in H:
                d = t * h[0] + bt * h[1] + nn * h[2]
                hit = tree.ray_cast(o, d, ao)
                if hit[0] is not None:
                    occ += 1 - (hit[3] / ao) ** 1.2
                elif ground and d.y < -0.02:
                    g = -o.y / d.y
                    if 0 <= g < ao:
                        occ += (1 - g / ao) * .8
            A[i] = cache[k] = max(0.04, 1 - occ / rays * strength)
        # Cavities collect dust and grime: darken + roughen a touch
        col = np.concatenate([np.clip(C, 0, 1), A[:, None]], 1)
        idx = inv.reshape(-1).astype(np.uint32)
        prim = {'attributes': {
            'POSITION': acc((P - np.array(node.origin)).astype(np.float32), 5126, 'VEC3', mm=True),
            'NORMAL': acc(np.concatenate([np.round(np.clip(N, -1, 1) * 127).astype(np.int8), np.zeros((len(N), 1), np.int8)], 1), 5120, 'VEC3', norm=True),
            'COLOR_0': acc(np.round(col * 65535).astype(np.uint16), 5123, 'VEC4', norm=True),
            '_MAT': acc(np.round(np.clip(Mx, 0, 1) * 255).astype(np.uint8), 5121, 'VEC4', norm=True)},
            'indices': acc(idx if len(P) > 65535 else idx.astype(np.uint16), 5125 if len(P) > 65535 else 5123, 'SCALAR', target=34963), 'material': 0}
        gltf['bufferViews'][gltf['accessors'][prim['attributes']['NORMAL']]['bufferView']]['byteStride'] = 4
        gltf['meshes'].append({'name': node.name, 'primitives': [prim]})
        gltf['nodes'].append({'name': node.name, 'mesh': len(gltf['meshes']) - 1, 'translation': list(map(float, node.origin))})
        gltf['scenes'][0]['nodes'].append(len(gltf['nodes']) - 1)
        tris += len(idx) // 3
        if preview is not None:
            add_preview(preview, node, P, C, idx, A)
    while len(blob) % 4:
        blob.append(0)
    gltf['buffers'].append({'byteLength': len(blob)})
    js = json.dumps(gltf, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)))
        f.write(struct.pack('<I4s', len(js), b'JSON') + js)
        f.write(struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))
    print('ASSET %-16s %6d tris %5d KB' % (os.path.basename(path), tris, os.path.getsize(path) // 1024), flush=True)


def add_preview(collection, node, P, C, idx, A):
    """Keep the mesh in the .blend too (rotated to Blender's Z-up) so it can be opened and edited."""
    me = bpy.data.meshes.new(node.name)
    me.from_pydata([tuple(p - np.array(node.origin)) for p in P], [], [tuple(t) for t in idx.reshape(-1, 3).tolist()])
    at = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.concatenate([C * A[:, None], np.ones((len(C), 1))], 1).astype(np.float32).ravel())
    ob = bpy.data.objects.new(node.name, me)
    ob.matrix_world = Matrix.Rotation(PI / 2, 4, 'X') @ Matrix.Translation(node.origin)
    collection.objects.link(ob)
