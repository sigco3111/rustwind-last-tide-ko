# The courier and the five machines. Sea creatures crossed with diving-bell engineering (see ART.md).
# Frame of reference: +X left, +Y up, +Z forward. Rider contact points: hips (0,.80,-.32), hands (±.345,1.045,.25), pegs (±.25,.30,.07).
# A bike is four nodes: body, fork (steers around its origin), wheel_f, wheel_r.
from kit import *
import kit


class Node(kit.Node):
    """Segment counts follow the size of the part, so detail goes where it can be seen; open lathes always face outwards."""
    def bm(s, bm, mat, recalc=True, **k):
        if recalc:  # the stock recalculation can settle on inside-out for rings facing backwards
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            if all(len(e.link_faces) == 2 for e in bm.edges) and bm.calc_volume(signed=True) < 0:
                bmesh.ops.reverse_faces(bm, faces=bm.faces)
        return super().bm(bm, mat, recalc=False, **k)

    def ball(s, loc, r, mat, sub=3, **k):
        m = max(r) if hasattr(r, '__len__') else r
        return super().ball(loc, r, mat, sub=min(sub, 1 if m < .021 else 2 if m < .07 else 4), **k)

    def cyl(s, a, b, r, mat, r2=None, n=16, **k):
        return super().cyl(a, b, r, mat, r2=r2, n=min(n, max(6, int(7 + max(r, r2 or 0) * 140))), **k)

    def tube(s, pts, r, mat, n=10, res=6, **k):
        m = max(r) if hasattr(r, '__len__') else r
        return super().tube(pts, r, mat, n=min(n, max(5, int(4.5 + m * 150))), res=min(res, 4) if m < .012 else min(res, 6) if m < .04 else res, **k)

    def torus(s, loc, R, r, mat, axis=(1, 0, 0), n=40, m=12, **k):
        return super().torus(loc, R, r, mat, axis=axis, n=n, m=min(m, 5 if r < .012 else 7), **k)

    def lathe(s, prof, loc, mat, axis=(0, 1, 0), n=32, closed=False, arc=2 * PI, start=0.0, **k):
        R = max(p[0] for p in prof); n = min(n, max(7, int(8 + R * 140)))
        if closed:
            return super().lathe(prof, loc, mat, axis=axis, n=n, closed=True, arc=arc, start=start, **k)
        bm = bmesh.new(); rings = [[bm.verts.new((q[0] * math.cos(2 * PI * i / n), q[0] * math.sin(2 * PI * i / n), q[1])) for q in prof] for i in range(n)]
        for i in range(n):
            A, B = rings[i], rings[(i + 1) % n]
            for j in range(len(prof) - 1):
                bm.faces.new((A[j], B[j], B[j + 1], A[j + 1]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges); bm.normal_update()
        ref = V((0, 0, max(prof, key=lambda q: q[0])[1] if prof[0][0] > 1e-6 and prof[-1][0] > 1e-6 else (prof[0] if prof[0][0] > prof[-1][0] else prof[-1])[1]))
        if sum(f.normal.dot(f.calc_center_median() - ref) * f.calc_area() for f in bm.faces) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.transform(Matrix.Translation(loc) @ V((0, 0, 1)).rotation_difference(V(axis)).to_matrix().to_4x4())
        return s.bm(bm, mat, recalc=False, **k)


def studs(n, L, r, h, mat, sides=6):
    """Many small rivet heads in one go: L is a list of (point, normal)."""
    bm = bmesh.new()
    for p, d in L:
        x, y, z = basis(d); A = [[bm.verts.new(V(p) + (x * math.cos(2 * PI * i / sides) + y * math.sin(2 * PI * i / sides)) * q + z * w) for i in range(sides)] for q, w in ((r, -r * .5), (r * .72, h))]
        for i in range(sides):
            bm.faces.new((A[0][i], A[0][(i + 1) % sides], A[1][(i + 1) % sides], A[1][i]))
        bm.faces.new(A[1])
    n.bm(bm, mat, smooth=35, recalc=False)

COPPER = Mat(0xb4683a, .34, .95, edge=.6, edgecol=0xf2b88a)
COPPERD = Mat(0x7c4428, .46, .85, edge=.5, edgecol=0xd08a5a)
BRASS = Mat(0xc4923f, .27, 1.0, edge=.5, edgecol=0xffe2a0)
BRASSD = Mat(0x7d5c2a, .42, .9, edge=.5, edgecol=0xd8b060)
VERDI = Mat(0x4f9484, .68, .3, edge=.5, edgecol=0xc08a50)
ENAMEL = Mat(0xf2eee6, .24, .10, paint=1.0, edge=.55, edgecol=0xc4923f)
IVORY = Mat(0xe9dfc8, .26, .05, edge=.4, edgecol=0xc4923f)
VERM = Mat(0xc8371d, .30, .08, edge=.45, edgecol=0xe89a50)
PETROL = Mat(0x12323c, .42, .15, edge=.4, edgecol=0x4c8490)
OIL = Mat(0x184552, .47, .0, edge=.3, edgecol=0x4f8a92)
OILD = Mat(0x133440, .50, .0, edge=.3, edgecol=0x3a6a74)
IRON = Mat(0x22282b, .48, .7, edge=.5, edgecol=0x7f8f92)
IRONL = Mat(0x5c666a, .36, .9, edge=.5, edgecol=0xc8d4d4)
TYRE = Mat(0x161d20, .50, .0)
WALL = Mat(0xd6cbb2, .46, .0)
WALLD = Mat(0x243236, .42, .0)
WALLC = Mat(0x7a3524, .46, .0)
PAD = Mat(0x1b2426, .58, .0, edge=.3, edgecol=0x51686c)
PEARL = Mat(0xd9d2d6, .20, .35, edge=.4, edgecol=0xc4923f)
BONEW = Mat(0xd8ccb0, .58, .0, edge=.4, edgecol=0xf4ead2)
SHELLP = Mat(0xcf8f78, .42, .05)
BIO = Mat(0x0f9fc8, .25, .0, emis=.46)
BIOD = Mat(0x128aa8, .3, .0, emis=.40)
VIOLET = Mat(0x7440e0, .3, .0, emis=.44)
WARM = Mat(0xe88a2e, .12, .1, emis=.36)
LENS = Mat(0xf0a040, .10, .1, emis=.40)
LAMPW = Mat(0xffdca8, .2, .0, emis=1.0)
TAIL = Mat(0xff3418, .3, .0, emis=.72)


# ───────────────────────── helpers ─────────────────────────
def thicken(bm, th):
    """Give an open sheet a constant thickness (no even-offset spikes on slivers)."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.normal_update(); vs = list(bm.verts); fs = list(bm.faces); es = [e for e in bm.edges if len(e.link_faces) == 1]
    side = [(e.link_faces[0], e.verts[0], e.verts[1]) for e in es]; cp = {v: bm.verts.new(v.co - v.normal * th) for v in vs}
    for f, a, b in side:
        L = list(f.verts); i = L.index(a); fw = L[(i + 1) % len(L)] == b
        bm.faces.new((b, a, cp[a], cp[b]) if fw else (a, b, cp[b], cp[a]))
    for f in fs:
        bm.faces.new([cp[v] for v in reversed(f.verts)])


def mirror(node, fn):
    keep = node.xf.copy(); fn(node); node.xf = keep @ Matrix.Diagonal((-1, 1, 1, 1)); fn(node); node.xf = keep


def cat(pts, k):
    """k+1 points along a Catmull-Rom curve through pts."""
    P = [V(p) for p in pts]; out = []
    for i in range(k + 1):
        f = min(i / k * (len(P) - 1), len(P) - 1 - 1e-6); j = int(f); t = f - j
        a, b, c, d = P[max(j - 1, 0)], P[j], P[j + 1], P[min(j + 2, len(P) - 1)]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out


def basis(axis, up=(0, 1, 0)):
    z = V(axis).normalized(); u = V(up)
    if abs(z.dot(u.normalized())) > .97:
        u = V((0, 0, 1))
    x = (u - z * u.dot(z)).normalized()
    return x, z.cross(x), z


def bolts(n, c, axis, R, count, r=.007, mat=BRASS, h=None, start=0.0, sides=6):
    x, y, z = basis(axis); c = V(c); h = h or r * 1.1
    studs(n, [(c + (x * math.cos(a) + y * math.sin(a)) * R, z) for a in [start + 2 * PI * i / count for i in range(count)]], r, h, mat, sides)


def shell(n, c, axis, R, g, turns, t, T, mats, bands=28, sub=3, rib=.07, ax=1.0, K=16, up=(0, 0, 1), phase=0.0, lip=BRASS):
    """Spiral shell. R: radius of the outer centre line, g: size ratio per turn, t: tube radius / R, T: rise along the axis."""
    X, Y, Z = basis(axis, up); c = V(c); tot = turns * 2 * PI; steps = bands * sub
    def ring(i, bump):
        a = tot * i / steps; r = R * g ** (a / (2 * PI)); e = X * math.cos(phase + a) + Y * math.sin(phase + a)
        cen = c + e * r + Z * (T * (R - r)); tr = t * r * (1 + rib * bump)
        return [cen + e * (tr * math.cos(2 * PI * j / K)) + Z * (tr * ax * math.sin(2 * PI * j / K)) for j in range(K)]
    for b in range(bands):
        bm = bmesh.new(); prev = None
        for q in range(sub + 1):
            vs = [bm.verts.new(p) for p in ring(b * sub + q, math.sin(PI * q / sub) * 2 - 1)]
            if prev:
                for j in range(K):
                    bm.faces.new((prev[j], prev[(j + 1) % K], vs[(j + 1) % K], vs[j]))
            elif b == 0:
                bm.faces.new(vs)
            prev = vs
        if b == bands - 1:
            bm.faces.new(prev)
        n.bm(bm, mats[b % len(mats)], smooth=70)
    e = X * math.cos(phase) + Y * math.sin(phase); tan = -(Y * math.cos(phase) - X * math.sin(phase)); cen = c + e * R
    if lip:
        n.torus(cen, t * R * .98, t * R * .12, lip, axis=tan, n=26, m=7)
    return cen, tan


def fin(n, rays, mem, rmat, r=.007, thick=.005, scallop=.10, k=8, s=4, bulge=.006, tip=.35, two=None):
    """Membrane stretched between rays (each a list of points from root to tip)."""
    C = [cat(p, k * 2) for p in rays]
    def at(c, t):
        f = min(t * (len(c) - 1), len(c) - 1 - 1e-6); j = int(f); return c[j].lerp(c[j + 1], f - j)
    for q, (A, B) in enumerate(zip(C, C[1:])):
        bm = bmesh.new(); prev = None
        nr = (A[-1] - A[0]).cross(B[len(B) // 2] - A[0]); nr = nr.normalized() if nr.length > 1e-6 else V((1, 0, 0))
        for i in range(k + 1):
            row = []
            for j in range(s + 1):
                u = j / s; t = i / k * (1 - scallop * 4 * u * (1 - u))
                row.append(bm.verts.new(at(A, t).lerp(at(B, t), u) + nr * (bulge * math.sin(PI * u))))
            if prev:
                for j in range(s):
                    bm.faces.new((prev[j], prev[j + 1], row[j + 1], row[j]))
            prev = row
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        thicken(bm, thick); n.bm(bm, (two if two and q % 2 else mem), smooth=50)
    for p in rays:
        n.tube(p, [r * (1 + (tip - 1) * i / (len(p) - 1)) for i in range(len(p))], rmat, n=7, res=max(2, 8 // (len(p) - 1)))


def pipe(n, pts, r, mat, rings=(), ring=BRASS, nn=12, res=6, **k):
    """Tube with collars at the given parameters 0..1."""
    n.tube(pts, r, mat, n=nn, res=res, **k); C = cat(pts, 60); R = list(r) if hasattr(r, '__len__') else [r] * len(pts)
    for t in rings:
        i = min(int(t * 60), 59); f = t * (len(R) - 1); j = min(int(f), len(R) - 2); rr = R[j] + (R[j + 1] - R[j]) * (f - j)
        n.torus(C[i], rr * 1.04, max(.004, rr * .20), ring, axis=C[i + 1] - C[max(i - 1, 0)], n=max(12, nn + 4), m=6)


def spring(n, a, b, R, r, turns, mat, rod=IRONL):
    a, b = V(a), V(b); x, y, z = basis(b - a); L = (b - a).length; k = int(turns * 9)
    n.tube([a + (b - a) * (.1 + .8 * i / k) + (x * math.cos(2 * PI * turns * i / k) + y * math.sin(2 * PI * turns * i / k)) * R for i in range(k + 1)], r, mat, n=6, res=1)
    n.cyl(a, b, R * .42, rod, n=10); n.cyl(a, a + z * L * .12, R * 1.15, BRASS, n=14, bevel=.003); n.cyl(b, b - z * L * .30, R * .72, IRON, n=12, bevel=.003); n.cyl(b, b - z * L * .10, R * 1.15, BRASS, n=14, bevel=.003)


def porthole(n, c, axis, r, glass=WARM, rim=BRASS, nb=8, depth=.02, dome=.18):
    x, y, z = basis(axis); c = V(c)
    n.lathe([(r * 1.30, -depth), (r * 1.34, 0), (r * 1.22, .010), (r * 1.04, .014), (r * .98, .004), (r * .98, -depth)], c, rim, axis=z, n=30, closed=True)
    n.lathe([(r * 1.0, .002), (r * .8, r * dome * .5), (r * .45, r * dome * .85), (0, r * dome)], c, glass, axis=z, n=26, smooth=70)
    bolts(n, c + z * .008, z, r * 1.20, nb, r=max(.0035, r * .085), mat=rim)


def fresnel(n, c, axis, r, glow=LAMPW, rim=BRASS, nb=10, back=.12, can=COPPER):
    """Lighthouse lamp: stepped lens in a bolted ring."""
    x, y, z = basis(axis); c = V(c)
    n.lathe([(0, -back), (r * .35, -back * .96), (r * .75, -back * .68), (r * 1.02, -back * .25), (r * 1.06, 0)], c, can, axis=z, n=32, smooth=60)
    n.lathe([(r * 1.04, -.02), (r * 1.26, -.016), (r * 1.28, .008), (r * 1.14, .020), (r * 1.0, .022), (r * .97, .004)], c, rim, axis=z, n=36, closed=True)
    n.lathe([(r * .36, .030), (r * .22, .042), (0, .047)], c, glow, axis=z, n=16, smooth=70)
    for i in range(4):  # prisms
        a = .97 - i * .155; n.lathe([(r * a, .006 + i * .003), (r * (a - .035), .026 + i * .005), (r * (a - .15), .010 + i * .005)], c, LENS, axis=z, n=26, smooth=25)
    bolts(n, c + z * .012, z, r * 1.17, nb, r=r * .07, mat=rim)


def dial(n, c, axis, r, mat=BRASS):
    x, y, z = basis(axis); c = V(c)
    n.lathe([(0, -r * .9), (r * .75, -r * .8), (r, -r * .2), (r * 1.06, .002), (r * .92, .006), (r * .90, 0)], c, mat, axis=z, n=24); n.cyl(c - z * .002, c + z * .0015, r * .9, WARM, n=22)
    for i in range(9):
        a = -.75 * PI + i * PI * 1.5 / 8; d = x * math.cos(a) + y * math.sin(a); n.beam(c + d * r * .68 + z * .002, c + d * r * .82 + z * .002, .003, IRON)
    d = x * .8 + y * .5; n.beam(c - d * r * .15 + z * .003, c + d * r * .62 + z * .003, .0035, VERM); n.cyl(c, c + z * .006, r * .10, BRASS, n=8)


def tyre(n, c, R, w, K=30, depth=.010, chev=.9, mat=TYRE, sq=2.4, wall=.62, bead=None, m=19, band=None):
    """Ribs run round the crown and ripple sideways, like sand after the tide or the edge of a scallop. Pale side walls."""
    c = V(c); K = max(14, K // 2); N = K * 4; h = w * wall; cy = R - h; rows = []
    for i in range(N):
        a = 2 * PI * i / N; row = []; wob = .055 * math.sin(K * a)
        for j in range(m):
            b = PI * (-.16 + 1.32 * j / (m - 1)); x, y = math.cos(b), math.sin(b); q = (abs(x) ** sq + abs(y) ** sq) ** (-1 / sq); u = x * q; v = y * q
            crown = max(0, min(1, (v - .45) * 3)); g = (.5 + .5 * math.cos((u + wob * (1 - u * u)) * PI * 5)) ** .7; d = depth * (1 - g) * crown + depth * .35 * crown * (.5 + .5 * math.cos(K * a)) * abs(u) ** 2
            row.append((c.x + u * w / 2, c.y + math.sin(a) * (cy + v * (h - d)), c.z + math.cos(a) * (cy + v * (h - d))))
        rows.append(row)
    e = 4
    for lo, hi, mt in ((0, e, band or WALL), (e, m - 1 - e, mat), (m - 1 - e, m - 1, band or WALL)):
        bm = bmesh.new(); vs = [[bm.verts.new(row[j]) for j in range(lo, hi + 1)] for row in rows[::1 if mt is mat else 2]]
        for i in range(len(vs)):
            A, B = vs[i], vs[(i + 1) % len(vs)]
            for q in range(hi - lo):
                bm.faces.new((A[q], B[q], B[q + 1], A[q + 1]))
        bm.normal_update()
        if sum(f.normal.dot(f.calc_center_median() - c) for f in bm.faces) < 0 and mt is mat:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        if mt is not mat and sum(f.normal.x for f in bm.faces) * (1 if lo == 0 else -1) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        n.bm(bm, mt, smooth=50, recalc=False)
    for sx in (-1, 1):
        n.torus(c + V((sx * w * .488, 0, 0)), cy + h * .40, w * .030, bead or BRASS, axis=(1, 0, 0), n=38, m=5)
    return cy


def rim(n, c, ri, w, mat=BRASS, sec=48):
    n.lathe([(ri + .012, -w * .5), (ri + .018, -w * .42), (ri - .006, -w * .30), (ri - .014, 0), (ri - .006, w * .30), (ri + .018, w * .42), (ri + .012, w * .5), (ri - .010, w * .46), (ri - .030, w * .24), (ri - .034, 0), (ri - .030, -w * .24), (ri - .010, -w * .46)], c, mat, axis=(1, 0, 0), n=34, closed=True, smooth=40)


def hub(n, c, w, r=.055, mat=BRASS, nb=6):
    c = V(c)
    n.lathe([(0, -w * .5 - .018), (r * .35, -w * .5 - .014), (r * .62, -w * .5), (r, -w * .42), (r * 1.0, -w * .30), (r * .7, -w * .20), (r * .7, w * .20), (r, w * .30), (r, w * .42), (r * .62, w * .5), (r * .35, w * .5 + .014), (0, w * .5 + .018)], c, mat, axis=(1, 0, 0), n=26, smooth=40)
    for sx in (-1, 1):
        bolts(n, c + V((sx * w * .44, 0, 0)), (sx, 0, 0), r * .78, nb, r=.006, mat=IRONL)


def vanes(n, c, r0, r1, w, count, sweep, mat, x=0.0, r=.017, taper=.7, wide=1.0):
    """Curved spokes, like the septa of a nautilus."""
    c = V(c)
    for i in range(count):
        a = 2 * PI * i / count; P = [c + V((x * (1 - t * .6), math.sin(a + sweep * t * t) * (r0 + (r1 - r0) * t), math.cos(a + sweep * t * t) * (r0 + (r1 - r0) * t))) for t in (0, .33, .66, 1)]
        n.tube(P, [r, r * .9, r * .8, r * taper], mat, n=6, res=2, up=(1, 0, 0))


def rotor(n, c, r0, r1, mat=IRONL, holes=9, th=.005):
    c = V(c); n.lathe([(r0, -th / 2), (r1, -th / 2), (r1, th / 2), (r0, th / 2)], c, mat, axis=(1, 0, 0), n=30, closed=True, smooth=20)
    for i in range(holes):
        for q, f in ((0, .36), (.5, .72)):
            a = 2 * PI * (i + q) / holes; rr = r0 + (r1 - r0) * f; p = c + V((0, math.sin(a) * rr, math.cos(a) * rr)); n.cyl(p - V((th * .7, 0, 0)), p + V((th * .7, 0, 0)), (r1 - r0) * .11, IRON, n=5)


def caliper(n, c, a, r, sx):
    """Brake caliper riding a rotor at angle a (from +z)."""
    c = V(c); p = c + V((0, math.sin(a) * r, math.cos(a) * r)); n.box((.040, .055, .090), p, VERM, rot=(PI / 2 - a, 0, 0), bevel=.012, seg=2)
    for q in (-.022, .022):
        d = V((0, math.cos(a), -math.sin(a))) * q; n.cyl(p + d + V((sx * .016, 0, 0)), p + d + V((sx * .027, 0, 0)), .012, BRASS, n=12, bevel=.002)


def fender(n, c, R, hw, a0, a1, mat, trim=BRASS, k=14, th=.008, crown=.030, rib=True, point=0.0):
    c = V(c); bm = bmesh.new(); prev = None; E = [[], []]; mid = []
    X = (-1, -.8, -.45, 0, .45, .8, 1)
    for i in range(k + 1):
        t = i / k; a = math.radians(a0 + (a1 - a0) * t); w = hw * (1 - point * max(0, t - .55) ** 1.5 * 2.2) * (1 - .25 * max(0, .12 - t) / .12)
        ring = []
        for x in X:
            rr = R - abs(x) ** 2.6 * crown; ring.append(bm.verts.new(c + V((x * w, math.sin(a) * rr, math.cos(a) * rr))))
        E[0].append(ring[0].co.copy()); E[1].append(ring[-1].co.copy()); mid.append(ring[3].co.copy() + V((0, math.sin(a), math.cos(a))) * .004)
        if prev:
            for j in range(6):
                bm.faces.new((prev[j], prev[j + 1], ring[j + 1], ring[j]))
        prev = ring
    thicken(bm, th); n.bm(bm, mat, smooth=50)
    for e in E:
        n.tube(e, .0055, trim, n=6, res=1)
    if rib:
        n.tube(mid, .007, trim, n=6, res=1, flat=(1.6, .8))


def bars(k, y=1.05, mat=BRASS, bend=.0):
    """Handlebar with grips, levers, bar-end weights, a bell and cables."""
    k.tube([(.375, 1.030, .195), (.27, y + .025, .30), (.12, y + .01, .375), (0, y, .385), (-.12, y + .01, .375), (-.27, y + .025, .30), (-.375, 1.030, .195)], .0135, mat, n=10, res=5)
    def side(n):
        n.cyl((.298, 1.064, .277), (.392, 1.020, .180), .021, PAD, n=14, bevel=.004)
        for i in range(5):
            p = V((.298, 1.064, .277)).lerp(V((.392, 1.020, .180)), .12 + i * .19); n.torus(p, .021, .0028, IRON, axis=(.094, -.044, -.097), n=16, m=5)
        n.ball((.402, 1.0155, .170), .024, mat, sub=2); n.torus((.396, 1.018, .176), .021, .005, mat, axis=(.094, -.044, -.097), n=16, m=6)
        n.box((.03, .034, .034), (.272, y + .024, .300), IRON, bevel=.007); n.tube([(.275, y + .022, .325), (.33, 1.050, .305), (.395, 1.015, .235)], [.007, .006, .005], IRONL, n=7, res=4, flat=(1.4, .7))
        n.tube([(.262, y + .03, .325), (.21, y - .03, .47), (.12, .86, .56)], .0055, IRON, n=6, res=5)
    mirror(k, side)


def pegs(b, x0=.14, y=.29, z=.12, mat=BRASS):
    def side(n):
        n.tube([(x0, y + .005, z - .06), (.19, y + .005, z - .01), (.22, .292, .07)], .013, IRON, n=8, res=4); n.box((.10, .014, .055), (.262, .270, .07), mat, bevel=.004)
        for i in range(4):
            n.box((.090, .007, .006), (.262, .279, .052 + i * .012), IRON, bevel=0)
        n.beam((.205, .30, .13), (.225, .315, .245), .010, IRONL, bevel=.002); n.cyl((.215, .315, .248), (.262, .315, .248), .009, PAD, n=8)
    mirror(b, side)


def seat(b, secs, mat=PAD, piping=BRASS, ribs=5):
    """secs: [(y, z, half width, half height)] front to back."""
    b.loft([((0, y, z), w, h) for y, z, w, h in secs], mat, n=26, power=2.7, smooth=70)
    I = secs[1:-1]
    for i in range(ribs):
        t = (i + .5) / ribs * (len(I) - 1); j = min(int(t), len(I) - 2); f = t - j; y, z, w, h = [I[j][q] + (I[j + 1][q] - I[j][q]) * f for q in range(4)]
        b.tube([(-w * .93, y + h * .25, z), (-w * .6, y + h * .90, z), (0, y + h * 1.03, z), (w * .6, y + h * .90, z), (w * .93, y + h * .25, z)], .0045, piping if i in (0, ribs - 1) else IRON, n=6, res=3)


def frame(b, mat, pts_down, pts_up, r=.017):
    mirror(b, lambda n: (n.tube(pts_down, r, mat, n=9, res=5), n.tube(pts_up, r * .95, mat, n=9, res=5)))
    b.cyl((0, .835, .432), (0, 1.0, .375), .036, BRASS, n=20, bevel=.006)
    for t in (.12, .88):
        p = V((0, .835, .432)).lerp(V((0, 1.0, .375)), t); b.torus(p, .037, .006, BRASSD, axis=(0, .165, -.057), n=20, m=6)


def chain(b, x, RR, B, cz, cy, R1=.095, R2=.05):
    """Toothed belt on two pulleys."""
    b.torus((x, RR, B), R1, .010, BRASS, n=32, m=6, squash=1.4); b.torus((x, cy, cz), R2, .010, BRASS, n=20, m=6, squash=1.4)
    for s in (-1, 1):
        b.beam((x, RR + s * R1, B), (x, cy + s * R2, cz), .022, IRON, h=.008)
    vanes(b, (x, RR, B), .02, R1, .02, 6, .5, BRASSD, r=.007)


def sample(sec, z):
    for a, b in zip(sec, sec[1:]):
        if (a[0] - z) * (b[0] - z) <= 0:
            t = (z - a[0]) / (b[0] - a[0]); return [a[i] + (b[i] - a[i]) * t for i in range(4)]
    return sec[-1]


def band(n, sec, z0, z1, mat, grow=.004, power=2.5, k=2, nn=24, power_same=True):
    """Hoop hugging a lofted body between z0 and z1. sec: [(z, y, w, h)]"""
    S = [sample(sec, z0 + (z1 - z0) * i / k) for i in range(k + 1)]
    n.loft([((0, y, z), w + grow, h + grow) for z, y, w, h in S], mat, n=nn, power=power, smooth=60)


def rivets(n, sec, z, count, r=.005, mat=BRASS, power=2.5, grow=.003, a0=0.0, a1=2 * PI):
    _, y, w, h = sample(sec, z); L = []
    for i in range(count):
        a = a0 + (a1 - a0) * (i + .5) / count; x, yy = math.cos(a), math.sin(a); q = (abs(x) ** power + abs(yy) ** power) ** (-1 / power); p = V((x * q * (w + grow), y + yy * q * (h + grow), z)); d = V((x / w, yy / h, 0)).normalized(); L.append((p, d))
    studs(n, L, r, r * .8, mat, 5)


def smoothsec(sec, k=3):
    P = [V((s[0], s[1], 0)) for s in sec]; Q = [V((s[2], s[3], 0)) for s in sec]; A, B = cat(P, k * (len(sec) - 1)), cat(Q, k * (len(sec) - 1)); return [(a.x, a.y, max(.004, b.x), max(.004, b.y)) for a, b in zip(A, B)]


def body(n, sec, mat, power=2.5, nn=30, smooth=70):
    n.loft([((0, y, z), w, h) for z, y, w, h in sec], mat, n=nn, power=power, smooth=smooth)


# ───────────────────────── the courier ─────────────────────────
def courier():
    n = Node('rider', origin=(0, .82, -.30)); random.seed(4)
    # oilskin coat
    n.tube([(0, .79, -.335), (0, .90, -.335), (0, 1.03, -.275), (0, 1.19, -.175), (0, 1.31, -.10), (0, 1.385, -.06)], [.165, .172, .172, .200, .196, .13], OIL, n=34, res=7, flat=(1.0, .74), folds=.07, fscale=9)
    n.tube([(0, .865, -.337), (0, .895, -.337), (0, .925, -.330)], [.183, .190, .184], BRASSD, n=30, flat=(1, .78), up=(0, 0, 1), res=2)
    n.box((.075, .060, .018), (0, .905, -.188), BRASS, bevel=.008, seg=2, rot=(-.2, 0, 0)); n.box((.040, .030, .022), (0, .905, -.186), IRON, bevel=.004, rot=(-.2, 0, 0))
    for sx in (-1, 1):  # lead weights on the belt
        for i in range(2):
            a = .75 + i * .62; n.box((.055, .062, .034), (sx * math.sin(a) * .192, .895, -.337 + math.cos(a) * .150), IRONL, rot=(0, sx * a, 0), bevel=.009, seg=2)
        # skirts, split at the back and over the thighs
        P = [(sx * .015, .885, -.485), (sx * .11, .885, -.475), (sx * .195, .885, -.38), (sx * .03, .74, -.605), (sx * .17, .715, -.585), (sx * .272, .715, -.43), (sx * .05, .60, -.70), (sx * .205, .555, -.68), (sx * .315, .565, -.49)]
        n.poly(P, [(0, 1, 4, 3), (1, 2, 5, 4), (3, 4, 7, 6), (4, 5, 8, 7)], OIL, thick=.010, smooth=80, maxedge=.07, jitter=.014, jscale=9)
        n.tube([(sx * .05, .60, -.70), (sx * .205, .555, -.68), (sx * .315, .565, -.49)], .006, BRASSD, n=6, res=5)
    # storm flap with brass toggles
    n.poly([(-.012, .93, -.198), (.085, .93, -.205), (.092, 1.10, -.092), (.085, 1.25, .012), (.075, 1.335, .062), (-.020, 1.335, .072), (-.015, 1.25, .030), (-.012, 1.10, -.078)], [(0, 1, 2, 7), (7, 2, 3, 6), (6, 3, 4, 5)], OILD, thick=.012, smooth=70, maxedge=.06)
    for y, z in ((.985, -.155), (1.085, -.082), (1.185, -.008)):
        n.cyl((-.03, y, z + .010), (.045, y - .006, z + .012), .0085, BRASS, n=8, bevel=.002); n.tube([(-.055, y, z - .004), (-.02, y + .004, z + .018), (.03, y + .004, z + .018)], .0045, PAD, n=6, res=3)
    # corselet: breastplate and shoulders in polished copper
    secs = [(1.305, .235, .135, -.075), (1.335, .238, .150, -.066), (1.368, .205, .145, -.052), (1.392, .155, .138, -.035), (1.408, .142, .138, -.018)]
    bm = bmesh.new(); prev = None; N = 44
    for y, w, d, z in secs:
        ring = []
        for j in range(N):
            a = 2 * PI * j / N; x, q = math.cos(a), math.sin(a); s = (abs(x) ** 2.3 + abs(q) ** 2.3) ** (-1 / 2.3); ring.append(bm.verts.new((x * s * w, y - (.050 * abs(q) ** 2 if y < 1.34 else 0) - (.035 * abs(x) ** 3 if y < 1.36 else 0), z + q * s * d)))
        if prev:
            for j in range(N):
                bm.faces.new((prev[j], prev[(j + 1) % N], ring[(j + 1) % N], ring[j]))
        prev = ring
    n.bm(bm, COPPER, smooth=60)
    for y, r, z, m in ((1.402, .150, -.020, BRASS), (1.418, .146, -.012, BRASSD), (1.432, .148, -.006, BRASS)):
        n.torus((0, y, z), r, .010, m, axis=(0, 1, .30), n=36, m=6)
    bolts(n, (0, 1.402, -.020), (0, 1, .30), .163, 12, r=.0095, mat=BRASS, h=.012)
    for a in (-.75, -.25, .25, .75):
        n.ball((math.sin(a) * .205, 1.300 - .04 * math.cos(a) ** 2, -.070 + math.cos(a) * .142), .010, BRASS, sub=1)
    # helmet
    H = V((0, 1.560, .012)); R = .152
    n.ball(H, (R, R * 1.03, R * 1.02), COPPER, sub=4, smooth=80)
    n.tube([H + V((0, math.sin(a) * R * 1.045, math.cos(a) * R * 1.03)) for a in [math.radians(x) for x in range(48, 205, 12)]], .0085, BRASS, n=8, res=2, flat=(1.8, .8))
    fin(n, [[H + V((0, math.sin(a) * R * 1.03, math.cos(a) * R * 1.02)), H + V((0, math.sin(a - .10) * R * (1.12 + .16 * s), math.cos(a - .10) * R * (1.12 + .16 * s) - .012)), H + V((0, math.sin(a - .16) * R * (1.18 + .34 * s) , math.cos(a - .16) * R * (1.18 + .34 * s) - .035))] for a, s in [(math.radians(62 + 14 * i), math.sin(PI * (i + 1.0) / 8.2) ** .8) for i in range(8)]], VERM, BRASS, r=.0050, thick=.006, k=4, s=3, scallop=.12)
    f = V((0, -.10, 1)).normalized(); p = H + f * R * .90
    n.lathe([(.098, -.040), (.100, .020), (.094, .034), (.084, .036), (.080, .024), (.080, -.03)], p, BRASS, axis=f, n=40, closed=True)
    n.lathe([(.081, .010), (.070, .021), (.060, .027)], p, Mat(0xb4521a, .10, .1, emis=.34), axis=f, n=34, smooth=80); n.lathe([(.060, .027), (.040, .034), (0, .038)], p, Mat(0xe88c34, .10, .1, emis=.37), axis=f, n=34, smooth=80); bolts(n, p + f * .026, f, .0905, 12, r=.0060, mat=BRASSD, start=.26)
    n.box((.022, .030, .020), p + V((.100, .0, .006)), BRASSD, bevel=.004); n.cyl(p + V((-.098, -.012, .015)), p + V((-.098, .012, .015)), .010, BRASSD, n=10); n.box((.034, .006, .012), p + V((-.112, .0, .018)), BRASS, bevel=.002)
    def win(m):
        d = V((1, .06, .30)).normalized(); q = H + d * R * .93; m.lathe([(.060, -.020), (.063, .012), (.056, .020), (.049, .018), (.047, -.01)], q, BRASS, axis=d, n=30, closed=True); m.lathe([(.048, .004), (.03, .012), (0, .015)], q, WARM, axis=d, n=24, smooth=80)
        x, y, z = basis(d)
        for o in (-.024, 0, .024):
            L = math.sqrt(.052 ** 2 - o * o); m.tube([q + y * o - x * L + z * .012, q + y * o + z * .032, q + y * o + x * L + z * .012], .0042, BRASS, n=6, res=4)
        bolts(m, q + z * .014, d, .0565, 8, r=.0042, mat=BRASSD)
    mirror(n, win)
    d = V((0, .62, .78)).normalized(); q = H + d * R * .97; n.lathe([(.040, -.02), (.042, .010), (.036, .016), (.031, .012), (.030, -.01)], q, BRASS, axis=d, n=24, closed=True); n.lathe([(.031, .004), (.015, .010), (0, .012)], q, WARM, axis=d, n=18, smooth=80)
    # air: valve at the back of the helmet, hose down into the tank cap
    pipe(n, [H + V((.055, .010, -.128)), H + V((.078, .012, -.175)), (.088, 1.520, -.285), (.062, 1.450, -.375), (.028, 1.415, -.430)], [.017, .017, .015, .015, .015], PAD, rings=(.02, .98), nn=10, res=6, folds=.0)
    for i in range(12):
        c = cat([H + V((.078, .012, -.175)), (.088, 1.520, -.285), (.062, 1.450, -.375)], 13); n.torus(c[i + 1], .0165, .0035, IRON, axis=c[i + 2 if i < 12 else i] - c[i], n=12, m=5)
    n.cyl(H + V((-.055, .010, -.128)), H + V((-.075, .014, -.178)), .020, BRASS, n=16, bevel=.003); n.cyl(H + V((-.075, .014, -.178)), H + V((-.079, .015, -.190)), .027, BRASSD, n=12, bevel=.004)
    # ── the passenger: glass bell with the last jellyfish ──
    ax = V((0, 1, .20)).normalized(); T = V((0, 1.165, -.500)); x, y, z = basis(ax, (0, 0, 1)); hh = .150; rr = .122
    lo, hi = T - z * hh, T + z * hh
    n.lathe([(0, -.050), (.07, -.048), (.105, -.036), (.128, -.018), (.136, 0), (.136, .014), (.122, .020), (0, .020)], lo, BRASS, axis=z, n=36, smooth=40); n.lathe([(.130, -.010), (.137, 0), (.137, .014), (.126, .024), (.105, .050), (.070, .070), (.030, .080), (0, .082)], hi, COPPER, axis=z, n=36, smooth=50)
    n.torus(lo + z * .008, .135, .008, BRASSD, axis=z, n=36, m=7); n.torus(hi + z * .004, .137, .009, BRASS, axis=z, n=36, m=7); n.torus(T, rr * 1.02, .0045, BRASS, axis=z, n=36, m=6)
    bolts(n, hi + z * .018, z, .118, 10, r=.0065); n.torus(hi + z * .108, .028, .007, BRASS, axis=(1, 0, 0), n=20, m=7)
    for i in range(8):
        a = 2 * PI * (i + .5) / 8; e = x * math.cos(a) + y * math.sin(a); n.cyl(lo + e * rr, hi + e * rr, .0052, BRASS, n=7)
    J = T + z * .045; K = [(.084, -.012), (.088, .000), (.086, .020), (.074, .046), (.052, .066), (.026, .077), (0, .080)]
    bm = bmesh.new(); prev = None  # scalloped bell
    for i in range(7):
        ring = []
        for j in range(48):
            a = 2 * PI * j / 48; r0, h0 = K[i]; w = 1 + .055 * math.cos(8 * a) * (1 - i / 6); ring.append(bm.verts.new(J + (x * math.cos(a) + y * math.sin(a)) * max(r0, .002) * w + z * (h0 - .012 * math.cos(8 * a) * (1 - i / 6) ** 2)))
        if prev:
            for j in range(48):
                bm.faces.new((prev[j], prev[(j + 1) % 48], ring[(j + 1) % 48], ring[j]))
        prev = ring
    n.bm(bm, VIOLET, smooth=80); n.torus(J + z * -.006, .080, .006, BIO, axis=z, n=36, m=6)
    n.ball(J + z * .010, (.034, .030, .034), Mat(0xff7ad0, .3, 0, emis=.6), sub=2)
    for i in range(8):  # trailing tentacles
        a = 2 * PI * i / 8; e = x * math.cos(a) + y * math.sin(a); g = x * -math.sin(a) + y * math.cos(a); n.tube([J + e * .074 - z * .01, J + e * .080 - z * .055 + g * .012, J + e * .060 - z * .105 - g * .014, J + e * .072 - z * .150 + g * .010], [.0052, .0045, .0036, .0016], BIO, n=5, res=3)
    for i in range(4):  # frilled arms
        a = 2 * PI * (i + .5) / 4; e = x * math.cos(a) + y * math.sin(a); g = x * -math.sin(a) + y * math.cos(a); n.tube([J - z * .005 + e * .012, J - z * .05 + e * .026 + g * .012, J - z * .10 + e * .018 - g * .012, J - z * .145 + e * .028], [.013, .014, .010, .003], VIOLET, n=7, res=5, folds=.7, fscale=60, flat=(1.5, .7))
    # harness
    def strap(m):
        m.tube([(.115, 1.385, -.175), (.135, 1.372, -.10), (.135, 1.330, .015), (.120, 1.22, .028), (.135, 1.08, -.065), (.165, .96, -.175), (.183, .92, -.26)], .012, PAD, n=8, res=6, flat=(2.0, .5), up=(1, 0, 0)); m.box((.046, .040, .014), (.122, 1.215, .034), BRASS, rot=(-.55, 0, 0), bevel=.005)
        m.tube([(.115, 1.385, -.175), (.112, 1.375, -.30), (.095, 1.325, -.425)], .011, PAD, n=8, res=4, flat=(1.9, .5), up=(1, 0, 0)); m.tube([(.180, .935, -.36), (.150, .985, -.46), (.110, 1.01, -.50)], .011, PAD, n=8, res=4, flat=(.6, 1.7))
    mirror(n, strap)
    def mantle(m):
        def pt(t, a):
            e = math.sin(t * PI / 2); d = 1 - math.cos(t * PI / 2); sa, ca = math.sin(a), math.cos(a); q = 1 + .10 * math.sin(2 * a) ** 2
            R = .168 + (.215 * ca * q + (.045 if sa > 0 else .0) * abs(sa)) * e; zc = -.035 - .035 * e; rz = .150 + (.075 if sa > 0 else .055) * e
            return V((max(.03, R * ca), 1.392 - (.150 + .050 * abs(sa)) * d - .012 * t * (.5 + .5 * math.cos(9 * a)), zc + sa * rz * q))
        A = [math.radians(-68 + 122 * j / 20) for j in range(21)]; bm = bmesh.new(); prev = None
        for i in range(8):
            row = [bm.verts.new(pt(i / 7, a) + V((math.cos(a), 0, math.sin(a))) * (.007 * math.cos(9 * a) * (i / 7) ** 2)) for a in A]
            if prev:
                for j in range(20):
                    bm.faces.new((prev[j], prev[j + 1], row[j + 1], row[j]))
            prev = row
        bm.normal_update()
        if sum(f.normal.y for f in bm.faces) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        E = [v.co.copy() for v in prev]; F0 = [pt(i / 7, A[-1]) for i in range(8)]; F1 = [pt(i / 7, A[0]) for i in range(8)]; thicken(bm, .009); m.bm(bm, OILD, smooth=70)
        m.tube(E, .0070, BRASS, n=6, res=1); m.tube(F0, .0060, BRASS, n=6, res=1); m.tube(F1, .0060, BRASS, n=6, res=1)
        q = pt(.30, A[-1] - .16); m.lathe([(.020, -.004), (.020, .006), (.012, .011), (0, .012)], q + V((0, .004, .004)), BRASS, axis=(.3, .7, .6), n=16, smooth=50)
    mirror(n, mantle)
    n.box((.17, .30, .030), (0, 1.155, -.352), IRON, rot=(.42, 0, 0), bevel=.012, seg=2)
    for y0, z0 in ((1.03, -.41), (1.30, -.345)):
        n.box((.15, .030, .11), (0, y0, z0), BRASSD, rot=(.2, 0, 0), bevel=.006)
    def arm(m):
        m.ball((.205, 1.300, -.082), (.090, .080, .088), OIL, sub=3)
        m.tube([(.195, 1.315, -.08), (.290, 1.220, .0), (.345, 1.120, .070), (.358, 1.078, .135), (.352, 1.056, .175)], [.080, .073, .062, .054, .050], OIL, n=16, res=7, folds=.24, fscale=21)
        m.lathe([(.064, -.010), (.069, 0), (.064, .010), (.055, .0)], (.338, 1.138, .056), BRASSD, axis=(.45, -.75, .5), n=22, closed=True)
        m.lathe([(.056, -.016), (.061, -.008), (.061, .008), (.056, .016), (.047, 0)], (.355, 1.066, .160), BRASS, axis=(-.08, -.40, .85), n=24, closed=True)
        # rubber gauntlet
        m.loft([((.350, 1.058, .165), .044, .042), ((.347, 1.056, .200), .050, .044), ((.345, 1.054, .240), .054, .042), ((.342, 1.046, .275), .050, .036), ((.341, 1.032, .295), .036, .026)], VERM, n=16, power=2.6, smooth=70)
        for i in range(4):
            u = .304 + i * .0265; o = -.0095 * i; m.tube([(u, 1.080 + o * .5, .262 + o), (u + .001, 1.066 + o * .5, .303 + o), (u + .002, 1.026 + o * .5, .306 + o), (u + .003, 1.010 + o * .5, .272 + o)], [.0145, .0150, .0145, .0125], VERM, n=7, res=3)
        m.tube([(.306, 1.056, .215), (.288, 1.040, .245), (.292, 1.022, .272)], [.017, .0155, .0125], VERM, n=9, res=4)
    mirror(n, arm)

    def leg(name, sx):
        g = Node(name, origin=(sx * .10, .82, -.30)); g.xf = Matrix.Diagonal((sx, 1, 1, 1))
        g.tube([(.095, .83, -.32), (.17, .82, -.18), (.225, .77, .02), (.245, .72, .125), (.25, .64, .145), (.25, .50, .08), (.25, .42, .03)], [.104, .108, .092, .077, .072, .068, .060], OILD, n=18, res=6, folds=.26, fscale=17)
        # brass knee cup
        d = V((.05, .45, .9)).normalized(); c = V((.247, .712, .158)); g.lathe([(.072, -.030), (.070, -.006), (.056, .018), (.030, .032), (0, .036)], c, COPPER, axis=d, n=26, smooth=70); g.torus(c - d * .022, .073, .007, BRASS, axis=d, n=28, m=7); bolts(g, c + d * .010, d, .060, 5, r=.0055, h=.008)
        g.tube([(.172, .69, .115), (.178, .69, .07), (.225, .66, .055)], .010, PAD, n=6, res=3, flat=(.6, 1.6))
        # weighted boots
        g.tube([(.25, .56, .102), (.25, .45, .052), (.25, .37, .012), (.25, .325, .0)], [.080, .077, .068, .066], IRON, n=22, res=6, folds=.05, fscale=16)
        g.torus((.25, .562, .104), .080, .010, BRASS, axis=(0, 1, .42), n=28, m=8)
        g.loft([((.25, .330, -.082), .036, .034), ((.25, .336, -.058), .054, .050), ((.25, .342, .03), .060, .056), ((.252, .328, .10), .061, .044)], IRON, n=20, power=2.8, smooth=70)
        g.loft([((.252, .325, .095), .064, .046), ((.253, .322, .15), .063, .042), ((.254, .315, .20), .050, .032), ((.254, .310, .222), .026, .018)], BRASS, n=22, power=2.7, smooth=60)
        g.box((.128, .030, .315), (.252, .288, .068), IRONL, bevel=.009, seg=2)
        for y, z, r in ((.50, .074, .083), (.415, .034, .078)):
            g.torus((.25, y, z), r, .0085, PAD, axis=(0, 1, .42), n=24, m=6, squash=1.6); g.box((.014, .034, .040), (.25 + r + .004, y, z), BRASS, bevel=.004)
        return g
    return [n, leg('leg_l', 1), leg('leg_r', -1)]


# ───────────────────────── 1. PILOTFISH ─────────────────────────
def pilotfish():
    F, B, RF, RR = .96, -.80, .365, .37
    b = Node('body'); random.seed(1)
    # crankcase
    b.loft([((0, .42, -.27), .085, .10), ((0, .42, -.22), .115, .135), ((0, .43, .10), .115, .15), ((0, .45, .42), .105, .15), ((0, .45, .50), .07, .10)], COPPERD, n=24, power=3.2, smooth=50)
    for i in range(7):
        b.box((.235, .012, .036), (0, .568, -.150 + i * .036), BRASSD if i % 2 else IRON, bevel=.004)
    # ammonite engine covers
    def ammonite(n):
        cen, tan = shell(n, (.135, .455, .335), (1, 0, 0), .172, .47, 2.9, .41, .34, [IVORY, PEARL, IVORY, ENAMEL, IVORY, PEARL, IVORY, IVORY, PEARL, IVORY, ENAMEL], bands=66, sub=2, rib=.055, ax=.98, K=12, up=(0, 0, 1), phase=-PI / 2 - .25)
        n.ball((.198, .455, .335), .020, BRASS, sub=2)
        pipe(n, [cen, cen + tan * .10, (.150, .222, .02), (.150, .215, -.18), (.185, .290, -.42), (.205, .385, -.66), (.212, .455, -.90)], [.055, .047, .038, .036, .038, .044, .046], COPPER, rings=(.10, .36, .55, .74), nn=16, res=7)
        n.lathe([(.042, -.02), (.049, .03), (.058, .085), (.063, .10), (.057, .104), (.044, .04), (.036, .0)], (.2125, .455, -.90), BRASS, axis=(.03, .27, -1), n=28, closed=True, smooth=60); n.cyl((.2127, .458, -.905), (.2130, .461, -.920), .043, IRON, n=16)
        n.beam((.200, .392, -.665), (.150, .384, -.60), .018, IRON, bevel=.003)
    mirror(b, ammonite)
    # cradle and subframe
    frame(b, COPPERD, [(.035, .90, .39), (.085, .76, .43), (.095, .60, .53), (.105, .30, .52), (.105, .245, .30), (.115, .245, -.20), (.115, .40, -.36), (.110, .682, -.42)], [(.03, .88, .37), (.10, .755, .20), (.115, .690, -.10), (.110, .680, -.42), (.120, .735, -.70), (.075, .80, -.95)])
    mirror(b, lambda n: (n.tube([(.12, .40, -.33), (.150, .385, -.50), (.150, RR, B)], [.028, .026, .022], COPPERD, n=12, res=6), n.lathe([(.0, 0), (.030, .002), (.034, .012), (.024, .020), (0, .022)], (.150, RR, B), BRASS, axis=(1, 0, 0), n=20),
                         spring(n, (.150, .425, -.70), (.135, .725, -.60), .030, .0065, 7, VERM), n.cyl((.110, .725, -.60), (.155, .725, -.60), .012, IRON, n=10), n.beam((.150, .385, -.70), (.150, .43, -.70), .022, IRON, bevel=.003)))
    b.cyl((-.165, RR, B), (.165, RR, B), .020, IRONL, n=12); chain(b, .122, RR, B, -.14, .43)
    pegs(b)
    # teardrop tank with the pilot fish's bars
    S = smoothsec([(-.20, .772, .035, .020), (-.16, .782, .080, .045), (-.05, .808, .122, .080), (.08, .835, .150, .108), (.20, .855, .155, .118), (.30, .870, .132, .105), (.375, .885, .080, .070), (.405, .890, .03, .03)], 3)
    body(b, S, ENAMEL, nn=24)
    for z0, z1 in ((.245, .285), (.105, .150), (-.020, .015)):
        band(b, S, z0, z1, PETROL, grow=.0025, nn=24)
    for z in (.240, .290, .100, .155, -.025, .020):
        band(b, S, z - .003, z + .003, BRASS, grow=.004, nn=24, k=1)
    b.lathe([(.046, -.012), (.048, .006), (.040, .014), (.034, .012), (.020, .022), (0, .024)], (0, .950, .195), BRASS, axis=(0, 1, -.10), n=30, smooth=40); bolts(b, (0, .962, .195), (0, 1, -.10), .041, 8, r=.0042, mat=BRASSD)
    b.lathe([(.030, -.01), (.031, .006), (.025, .010), (0, .011)], (.0, .925, .055), WARM, axis=(0, 1, -.22), n=22); b.torus((0, .934, .053), .029, .005, BRASS, axis=(0, 1, -.22), n=24, m=6)
    def gills(n):
        for i in range(4):
            z = .335 - i * .022; n.tube([(.095 + .010 * i, .935 - .006 * i, z), (.128 + .008 * i, .875, z - .012), (.108 + .009 * i, .800, z + .002)], [.004, .0065, .004], BRASS, n=6, res=4)
    mirror(b, gills)
    seat(b, [(.765, -.135, .05, .02), (.778, -.185, .115, .040), (.762, -.32, .150, .042), (.778, -.46, .135, .048), (.820, -.545, .105, .040), (.832, -.575, .05, .02)])
    # tail cone and caudal fin
    S2 = smoothsec([(-.44, .745, .110, .040), (-.55, .770, .118, .062), (-.70, .805, .095, .062), (-.86, .845, .062, .052), (-1.00, .880, .034, .040), (-1.06, .895, .016, .028)], 3)
    body(b, S2, ENAMEL, nn=24)
    for z0, z1 in ((-.60, -.57), (-.76, -.73), (-.90, -.875)):
        band(b, S2, z0, z1, PETROL, grow=.0025); band(b, S2, z0 - .005, z0, BRASS, grow=.004, k=1); band(b, S2, z1, z1 + .005, BRASS, grow=.004, k=1)
    R0 = V((0, .895, -1.03)); rays = []
    for i in range(9):
        a = math.radians(78 - i * 15.5); u = abs(i - 4.2) / 4.2; L = .175 + .185 * u ** 1.3 * (1 if i < 5 else .62); d = V((0, math.sin(a), -math.cos(a) * 1.0)); q = R0 + V((0, .026 * (4 - i) / 4, 0)); rays.append([q, q + d * L * .55 + V((0, 0, -.015)), q + d * L + V((0, 0, -.05 * u))])
    fin(b, rays, ENAMEL, BRASS, r=.0075, thick=.007, scallop=.09, two=IVORY)
    porthole(b, (0, .800, -1.005), (0, -.35, -1), .030, glass=TAIL, nb=6); b.beam((0, .85, -.95), (0, .81, -.99), .02, IRON)
    mirror(b, lambda n: fin(n, [[(.108, .745, -.47), (.165, .735 + .02 * i, -.55 - .012 * i), (.215 - .012 * i, .715 + .055 * i, -.66 - .012 * i)] for i in range(4)], ENAMEL, BRASS, r=.005, thick=.005, scallop=.10, k=5, s=3))
    fender(b, (0, RR, B), RR + .055, .085, 62, 168, ENAMEL)
    mirror(b, lambda n: n.tube([(.150, RR + .01, B), (.112, .56, -1.02), (.084, .66, -1.06)], .0085, BRASSD, n=7, res=4))
    b.plate((-.10, .225, .46), (.10, .225, .46), (.10, .215, -.22), (-.10, .215, -.22), BRASSD, thick=.010)
    # ── fork ──
    k = Node('fork', origin=(0, .90, .395))
    def side(n):
        n.cyl((.100, 1.015, .392), (.100, .665, .676), .024, BRASS, n=16); n.cyl((.100, .70, .648), (.100, RF + .02, F - .055), .032, COPPER, n=18, bevel=.004)
        n.torus((.100, .70, .648), .034, .007, BRASS, axis=(0, -.8, .65), n=20, m=6); n.torus((.100, .50, .81), .034, .006, BRASS, axis=(0, -.8, .65), n=20, m=6)
        n.lathe([(0, -.03), (.024, -.026), (.030, .0), (.022, .018), (0, .022)], (.100, RF, F), BRASS, axis=(1, 0, 0), n=20); n.beam((.100, RF + .05, F - .06), (.100, RF - .01, F), .040, COPPERD, h=.032, bevel=.006)
        n.tube([(.108, .52, .800), (.100, .665, .845), (.080, .742, .905)], .0085, BRASSD, n=7, res=4)
    mirror(k, side)
    for y, z, w in ((.985, .418, .27), (.838, .537, .265)):
        k.box((w, .032, .088), (0, y, z), BRASSD, rot=(-.68, 0, 0), bevel=.013, seg=2); bolts(k, (0, y + .016, z + .010), (0, .78, .62), .030, 6, r=.006, mat=BRASS)
    k.cyl((-.125, RF, F), (.125, RF, F), .017, IRONL, n=12)
    caliper(k, (.072, RF, F), 2.35, .130, 1); k.beam((.100, .50, .81), (.085, .465, .865), .02, IRON)
    bars(k, 1.045)
    fresnel(k, (0, .905, .655), (0, -.05, 1), .098, nb=12, back=.17, can=ENAMEL); k.lathe([(.101, -.085), (.108, -.075), (.106, -.065)], (0, .905, .655), BRASS, axis=(0, -.05, 1), n=32)
    mirror(k, lambda n: n.tube([(.100, .905, .53), (.112, .915, .575), (.108, .908, .628)], .012, BRASSD, n=8, res=3))
    # brow: a small dorsal crest over the lamp
    fin(k, [[(0, 1.000 - .004 * i, .640 - .030 * i), (0, 1.045 + .010 * i, .612 - .034 * i), (0, 1.070 + .022 * i, .575 - .038 * i)] for i in range(5)], ENAMEL, BRASS, r=.005, thick=.006, k=4, s=3)
    dial(k, (-.050, 1.082, .400), (0, .80, -.60), .040); dial(k, (.045, 1.076, .405), (0, .80, -.60), .030); k.beam((-.05, 1.055, .392), (.045, 1.055, .392), .018, IRON)
    k.lathe([(.034, 0), (.032, .012), (.020, .026), (.010, .030), (0, .036)], (.165, 1.078, .352), BRASS, axis=(0, 1, 0), n=20, smooth=60)
    fender(k, (0, RF, F), RF + .042, .066, 40, 158, ENAMEL, point=.35)
    wf = Node('wheel_f', origin=(0, RF, F)); c = (0, RF, F); ty = tyre(wf, c, RF, .130, K=34); rim(wf, c, ty - .030, .100); hub(wf, c, .120, r=.050); vanes(wf, c, .040, ty - .055, .1, 11, .75, BRASS, r=.0135)
    for sx in (-1, 1):
        rotor(wf, (sx * .070, RF, F), .085, .148); vanes(wf, (sx * .066, RF, F), .035, .090, .1, 5, .4, IRONL, r=.008)
    wr = Node('wheel_r', origin=(0, RR, B)); c = (0, RR, B); ty = tyre(wr, c, RR, .195, K=32); rim(wr, c, ty - .040, .150); hub(wr, c, .150, r=.062); vanes(wr, c, .050, ty - .065, .1, 11, .75, BRASS, r=.0165)
    rotor(wr, (-.098, RR, B), .075, .135); vanes(wr, (-.094, RR, B), .035, .080, .1, 5, .4, IRONL, r=.008); caliper(b, (-.098, RR, B), 1.05, .118, -1); b.beam((-.098, RR + .13, B + .09), (-.145, .385, -.52), .016, IRON)
    return [b, k, wf, wr]


# ───────────────────────── shared running gear ─────────────────────────
def telefork(k, RF, F, x=.10, up=COPPER, low=BRASS, top=(1.015, .392), r=.024, clamp=BRASSD, w=.27):
    """Telescopic fork: stanchion, slider, clamps, axle."""
    T = V((x, *top)); A = V((x, RF, F)); M = T.lerp(A, .52)
    def side(n):
        n.cyl(T, M + (A - T) * .02, r, low, n=16); n.cyl(M, A - (A - T).normalized() * .03, r * 1.34, up, n=16, bevel=.004)
        for t in (.0, .55):
            n.torus(M.lerp(A, t), r * 1.42, .007, BRASS, axis=A - T, n=18, m=6)
        n.lathe([(0, -.032), (.024, -.028), (.031, .0), (.022, .018), (0, .022)], A, BRASS, axis=(1, 0, 0), n=18)
    mirror(k, side); d = (A - T).normalized(); an = math.atan2(d.z, -d.y)
    for t in (.03, .245):
        p = T.lerp(A, t); k.box((w, .032, .088), (0, p.y, p.z + .004), clamp, rot=(-an, 0, 0), bevel=.013, seg=2); bolts(k, (0, p.y + .015 * math.cos(an), p.z + .004 + .015 * math.sin(an)), (0, math.cos(an), math.sin(an)), .030, 6, r=.006)
    k.cyl((-x - .025, RF, F), (x + .025, RF, F), .017, IRONL, n=12)


def swingarm(b, RR, B, x=.150, pz=-.36, py=.40, mat=COPPERD, sp=VERM, top=(.725, -.60), xs=None):
    xs = xs or x
    mirror(b, lambda n: (n.tube([(.115, py, pz + .03), (x, py - .015, pz - .14), (x, RR, B)], [.030, .028, .022], mat, n=10, res=5), n.lathe([(0, 0), (.030, .002), (.034, .012), (.024, .020), (0, .022)], (x, RR, B), BRASS, axis=(1, 0, 0), n=18),
                         spring(n, (xs, py + .025, B + .10), (xs * .9, *top), .030, .0065, 6, sp), n.cyl((xs * .7, *top), (xs + .005, *top), .012, IRON, n=8), n.beam((xs, py - .02, B + .10), (xs, py + .03, B + .10), .024, IRON, bevel=.003)))
    b.cyl((-x - .015, RR, B), (x + .015, RR, B), .020, IRONL, n=12)


def wing(n, secs, top, bot, batten=BRASS, K=12, c=10, fr=(.0, .30, .58), rb=.007, ribs=6):
    """Aerofoil between span sections (leading edge, trailing edge, thickness)."""
    L, Tn = cat([s[0] for s in secs], K), cat([s[1] for s in secs], K); H = [v.x for v in cat([(s[2], 0, 0) for s in secs], K)]
    def pt(i, u, sd):
        a, b = L[i], Tn[i]; j = max(0, min(K, i + 1)); q = max(0, i - 1); up = (b - a).cross(L[j] - L[q]); up = up.normalized() if up.length > 1e-7 else V((0, 1, 0)); up = up if up.y > 0 else -up
        return a.lerp(b, u) + up * (H[i] * (math.sin(PI * min(1, u ** .55)) * (1.0 if sd > 0 else -.45) + .12 * sd * (1 - u)) * .5)
    for sd, m in ((1, top), (-1, bot)):
        bm = bmesh.new(); prev = None
        for i in range(K + 1):
            row = [bm.verts.new(pt(i, j / c, sd)) for j in range(c + 1)]
            if prev:
                for j in range(c):
                    q = (prev[j], prev[j + 1], row[j + 1], row[j]); bm.faces.new(q if sd > 0 else q[::-1])
            prev = row
        nrm = None; bm.normal_update()
        if sum(f.normal.y for f in bm.faces) * sd < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        n.bm(bm, m, smooth=70, recalc=False)
    n.tube([L[i] for i in range(0, K + 1, 2)], [rb * 1.7 * (1 - .6 * i / K) for i in range(0, K + 1, 2)], batten, n=7, res=2); n.tube([Tn[i] for i in range(0, K + 1, 2)], rb * .7, batten, n=5, res=2)
    for q in range(ribs):  # chordwise ribs fanning back
        i = 1 + q * (K - 2) / max(1, ribs - 1); i0 = int(i); n.tube([pt(i0, u, 1) + V((0, .001, 0)) for u in (.02, .25, .5, .75, .98)], [rb * .8, rb * .9, rb * .8, rb * .6, rb * .4], batten, n=5, res=2)
    return pt


# ───────────────────────── 2. MANTA ─────────────────────────
def manta():
    F, B, RF, RR = .93, -.76, .38, .365
    b = Node('body'); random.seed(2)
    # spherical pearl engine in brass meridians
    E = V((0, .435, .170)); b.ball(E, (.150, .165, .165), PEARL, sub=4, smooth=80)
    for a in (0, .5, -.5):
        b.torus(E, .167, .0075, BRASS, axis=(math.sin(a), 0, math.cos(a)) if a else (0, 0, 1), n=32, m=5)
    b.torus(E, .167, .010, BRASS, axis=(0, 1, 0), n=40, m=7)
    for sx in (-1, 1):
        porthole(b, E + V((sx * .143, 0, .0)), (sx, 0, 0), .050, nb=8, glass=BIOD)
    b.loft([((0, .43, -.30), .065, .085), ((0, .43, -.24), .095, .115), ((0, .43, -.05), .10, .12), ((0, .43, .05), .08, .10)], COPPERD, n=22, power=3, smooth=50)
    for i in range(5):
        b.torus((0, .43, -.22 + i * .045), .108, .009, BRASSD, axis=(0, 0, 1), n=26, m=6)
    # frame of curved ribs, thin as fish bone
    frame(b, IVORY, [(.03, .90, .385), (.085, .74, .43), (.105, .52, .40), (.110, .262, .26), (.110, .235, .05), (.108, .27, -.22), (.105, .44, -.36)], [(.03, .88, .37), (.085, .76, .18), (.105, .705, -.12), (.100, .690, -.40), (.085, .75, -.62), (.05, .83, -.86)], r=.0145)
    mirror(b, lambda n: (n.tube([(.105, .44, -.36), (.105, .58, -.40), (.100, .69, -.40)], .014, IVORY, n=8), n.tube([(.108, .27, -.20), (.098, .40, -.26)], .012, IVORY, n=7), n.tube([(.106, .50, .395), (.095, .62, .25), (.095, .735, .10)], .010, IVORY, n=7)))
    swingarm(b, RR, B, x=.128, mat=IVORY, sp=BRASS, top=(.70, -.52)); chain(b, .108, RR, B, -.17, .43, R1=.085)
    pegs(b, x0=.10, y=.27)
    # back: one flowing manta body from nose to tail root
    S = smoothsec([(-.20, .770, .040, .022), (-.14, .785, .085, .042), (.0, .822, .108, .066), (.14, .858, .118, .078), (.27, .885, .115, .072), (.36, .900, .085, .050), (.41, .905, .04, .025)], 3); body(b, S, ENAMEL, nn=28, power=2.3)
    b.tube([(0, .800 + .0, -.17), (0, .8905, .0), (0, .938, .14), (0, .960, .27), (0, .952, .36), (0, .93, .41)], .0075, BRASS, n=7, res=4, flat=(1.5, .8))
    b.lathe([(.040, -.01), (.042, .006), (.034, .013), (.026, .012), (.012, .020), (0, .021)], (0, .948, .20), BRASS, axis=(0, 1, -.16), n=26, smooth=40)
    # the wings: over the knees, under the hands, out and back past the elbows
    def w(n):
        secs = [((.050, .912, .440), (.080, .838, -.080), .080), ((.200, .940, .440), (.200, .893, .005), .066), ((.370, .938, .365), (.345, .903, -.010), .050), ((.560, .945, .215), (.505, .905, -.130), .036), ((.720, .995, .010), (.655, .955, -.270), .022), ((.840, 1.110, -.270), (.800, 1.080, -.365), .007)]
        wing(n, secs, ENAMEL, IVORY, K=15, c=10, ribs=8)
        n.ball((.842, 1.112, -.285), .014, BRASS, sub=1)
        # gill slits on the shoulder, lit from inside
        for i in range(4):
            z = .300 - i * .045; n.tube([(.095 + i * .003, .952 - i * .004, z + .012), (.135, .957 - i * .004, z), (.180, .952 - i * .003, z - .020)], [.003, .0075, .003], BIOD, n=6, res=3); n.tube([(.095 + i * .003, .954 - i * .004, z + .021), (.135, .961 - i * .004, z + .010), (.182, .954 - i * .003, z - .010)], .0042, BRASS, n=5, res=3)
        n.tube([(.090, .765, .16), (.170, .825, .215), (.270, .905, .215)], .009, BRASSD, n=7, res=4)
    mirror(b, w)
    seat(b, [(.768, -.13, .045, .02), (.780, -.18, .100, .036), (.765, -.32, .130, .038), (.785, -.47, .108, .040), (.822, -.58, .075, .030), (.830, -.61, .03, .012)], ribs=4)
    # pelvic fins and the whip
    S2 = smoothsec([(-.44, .752, .090, .030), (-.58, .785, .090, .046), (-.74, .830, .058, .040), (-.90, .868, .034, .030), (-1.04, .888, .023, .022)], 3); body(b, S2, ENAMEL, nn=22, power=2.3)
    mirror(b, lambda n: fin(n, [[(.045 + .010 * i, .815 - .008 * i, -.72 + .045 * i), (.115 + .015 * i, .820 - .006 * i, -.86 + .030 * i), (.150 + .022 * i, .838 - .008 * i, -1.00 + .05 * i)] for i in range(5)], ENAMEL, BRASS, r=.0055, thick=.006, k=5, s=3))
    W = [(0, .888, -1.02), (0, .905, -1.18), (0, .955, -1.36), (0, 1.045, -1.54), (0, 1.165, -1.68), (0, 1.300, -1.76)]; Rr = [.022, .018, .0145, .0115, .009, .007]
    b.tube(W, Rr, IVORY, n=12, res=8)
    C = cat(W, 30)
    for i in range(1, 30):
        f = i / 30 * 5; j = min(int(f), 4); rr = Rr[j] + (Rr[j + 1] - Rr[j]) * (f - j); b.torus(C[i], rr * 1.02, rr * .22, BRASS if i % 5 == 0 else ENAMEL, axis=C[i + 1] - C[i - 1], n=12, m=5)
    b.lathe([(0, -.05), (.012, -.03), (.018, .0), (.012, .035), (0, .085)], (0, 1.318, -1.768), TAIL, axis=(0, .95, -.32), n=14, smooth=80); b.torus((0, 1.302, -1.762), .014, .004, BRASS, axis=(0, .95, -.32), n=14, m=6)
    fin(b, [[(0, .905 - .004 * i, -1.00 - .035 * i), (0, .955 + .002 * i, -1.05 - .040 * i), (0, .985 - .010 * i, -1.10 - .045 * i)] for i in range(4)], VERM, BRASS, r=.005, thick=.005, k=4, s=3)
    # steam from under the wings
    mirror(b, lambda n: (pipe(n, [(.085, .50, .02), (.120, .56, -.10), (.120, .62, -.32), (.105, .690, -.58), (.095, .745, -.86)], [.026, .024, .026, .031, .034], COPPER, rings=(.15, .5, .72), nn=14), n.lathe([(.030, -.01), (.036, .03), (.044, .05), (.038, .054), (.028, .02)], (.095, .745, -.86), BRASS, axis=(-.02, .20, -1), n=22, closed=True), n.cyl((.095, .746, -.868), (.095, .748, -.880), .031, IRON, n=14)))
    fender(b, (0, RR, B), RR + .055, .070, 78, 160, ENAMEL, point=.4); mirror(b, lambda n: n.tube([(.128, RR + .01, B), (.095, .62, -.98), (.062, .66, -.99)], .0075, BRASSD, n=6, res=4))
    b.loft([((0, .245, .34), .05, .012), ((0, .222, .22), .10, .018), ((0, .215, .0), .105, .018), ((0, .235, -.22), .08, .014)], ENAMEL, n=20, power=2.6)
    # fork with the head: two horns curling round twin lamps
    k = Node('fork', origin=(0, .90, .395)); telefork(k, RF, F, x=.092, r=.021, up=IVORY, w=.245); bars(k, 1.05)
    k.loft([((0, .905, .500), .060, .040), ((0, .905, .545), .100, .055), ((0, .895, .610), .112, .050), ((0, .885, .650), .095, .036), ((0, .880, .672), .05, .018)], ENAMEL, n=26, power=2.5, smooth=70)
    def horn(n):
        n.loft([((.100, .905, .560), .026, .040), ((.128, .905, .620), .030, .044), ((.150, .900, .700), .026, .040), ((.150, .888, .780), .020, .034), ((.128, .872, .850), .013, .026), ((.098, .860, .892), .006, .012)], ENAMEL, n=16, power=2.2, smooth=75)
        n.tube([(.122, .945, .590), (.154, .944, .660), (.170, .930, .740), (.158, .914, .815), (.120, .888, .880)], .0055, BRASS, n=6, res=4)
        fresnel(n, (.055, .888, .655), (.04, -.05, 1), .036, nb=8, back=.06)
        n.tube([(.09, .83, .53), (.105, .86, .57), (.105, .885, .60)], .010, BRASSD, n=7, res=3)
    mirror(k, horn); dial(k, (0, 1.082, .402), (0, .80, -.60), .036)
    k.tube([(-.075, .955, .535), (0, .972, .520), (.075, .955, .535)], .008, BRASS, n=7, res=4)
    fender(k, (0, RF, F), RF + .040, .058, 48, 142, ENAMEL, point=.5); mirror(k, lambda n: n.tube([(.095, .56, .745), (.082, .68, .80), (.055, .785, .865)], .0075, BRASSD, n=6, res=4))
    caliper(k, (.062, RF, F), 2.35, .125, 1); k.beam((.092, .53, .775), (.075, .48, .838), .018, IRON)
    wf = Node('wheel_f', origin=(0, RF, F)); c = (0, RF, F); ty = tyre(wf, c, RF, .112, K=38, band=WALLD); rim(wf, c, ty - .026, .084, IVORY); hub(wf, c, .11, r=.042); vanes(wf, c, .034, ty - .048, .1, 16, .55, IVORY, r=.0095, taper=.55); rotor(wf, (.062, RF, F), .085, .142); vanes(wf, (.058, RF, F), .035, .090, .1, 5, .4, IRONL, r=.007)
    wr = Node('wheel_r', origin=(0, RR, B)); c = (0, RR, B); ty = tyre(wr, c, RR, .160, K=34, band=WALLD); rim(wr, c, ty - .034, .125, IVORY); hub(wr, c, .13, r=.052); vanes(wr, c, .042, ty - .056, .1, 16, .55, IVORY, r=.0115, taper=.55); rotor(wr, (-.082, RR, B), .070, .125); vanes(wr, (-.078, RR, B), .035, .075, .1, 5, .4, IRONL, r=.007); caliper(b, (-.082, RR, B), .95, .110, -1); b.beam((-.082, RR + .115, B + .09), (-.120, .385, -.52), .014, IRON)
    return [b, k, wf, wr]


# ───────────────────────── 3. HERMIT ─────────────────────────
def claw(n, A, D, L, W, H, open_=.30, side=1, mat=ENAMEL):
    """Crab claw: palm, fixed finger, hinged finger, teeth. A: wrist, D: direction, L length."""
    z = V(D).normalized(); x = V((0, 1, 0)).cross(z).normalized(); y = z.cross(x); keep = n.xf.copy(); n.xf = keep @ Matrix.Translation(A) @ Matrix((x, y, z)).transposed().to_4x4()
    n.loft([((0, 0, -.05 * L), W * .32, H * .30), ((0, 0, .02 * L), W * .55, H * .55), ((0, .0, .16 * L), W * .95, H * .95), ((0, .0, .30 * L), W * 1.02, H * 1.02), ((0, -.01, .44 * L), W * .85, H * .86), ((0, -.02, .52 * L), W * .55, H * .55)], mat, n=26, power=2.3, smooth=75, jitter=.004, jscale=14)
    low = [((side * .010, -H * .42, .42 * L), W * .60, H * .50), ((side * .018, -H * .50, .58 * L), W * .48, H * .38), ((side * .014, -H * .42, .78 * L), W * .33, H * .25), ((-side * .002, -H * .16, .95 * L), W * .16, H * .13), ((-side * .010, H * .02, 1.0 * L), W * .05, H * .05)]
    n.loft(low, mat, n=18, power=2.2, smooth=75)
    o = open_ * H
    up = [((0, H * .42 + o * .1, .38 * L), W * .42, H * .34), ((side * .006, H * .66 + o * .7, .54 * L), W * .42, H * .34), ((side * .010, H * .72 + o, .72 * L), W * .32, H * .26), ((0, H * .50 + o * .9, .90 * L), W * .18, H * .17), ((-side * .006, H * .20 + o * .7, .985 * L), W * .05, H * .06)]
    n.loft(up, mat, n=18, power=2.2, smooth=75)
    n.cyl((-W * .62, H * .42, .42 * L), (W * .62, H * .42, .42 * L), H * .17, BRASS, n=18, bevel=.004)
    for i in range(5):
        t = i / 4; n.ball((side * .012 * (1 - t), -H * (.16 - .02 * t) - .0, L * (.60 + .28 * t)), (W * .13, H * .13, H * .11), IVORY, sub=1); n.ball((side * .008 * (1 - t), H * (.40 - .02 * t) + o * (.75 + .1 * t), L * (.62 + .26 * t)), (W * .11, H * .12, H * .10), IVORY, sub=1)
    for i, (t, a) in enumerate(((.12, .9), (.20, 1.5), (.30, .7), (.26, 2.2), (.36, 1.5))):
        n.lathe([(.0, .028), (.008, .020), (.018, 0)], (math.cos(a) * W * .98, math.sin(a) * H * .98, t * L), BRASS, axis=(math.cos(a), math.sin(a), 0), n=8)
    n.xf = keep


def hermit():
    F, B, RF, RR = 1.02, -.86, .375, .385
    b = Node('body'); random.seed(3)
    # diving-bell boiler
    b.lathe([(.158, .235), (.172, .240), (.172, .262), (.160, .270), (.155, .36), (.150, .48), (.138, .57), (.112, .635), (.070, .672), (.045, .682), (.045, .71), (0, .71)], (0, 0, .175), BRASS, axis=(0, 1, 0), n=36, smooth=45)
    for y, r in ((.285, .163), (.40, .156), (.545, .146)):
        b.torus((0, y, .175), r, .009, COPPER, axis=(0, 1, 0), n=36, m=7)
    bolts(b, (0, .264, .175), (0, 1, 0), .166, 16, r=.0065, mat=COPPER)
    porthole(b, (0, .47, .318), (0, .06, 1), .055, nb=8)
    b.loft([((0, .44, -.32), .10, .12), ((0, .44, -.26), .135, .155), ((0, .44, -.02), .14, .16), ((0, .44, .06), .10, .13)], COPPERD, n=24, power=3.4, smooth=50)
    for i in range(6):
        b.box((.295, .28, .014), (0, .44, -.25 + i * .042), BRASSD if i % 2 else IRON, bevel=.018)
    mirror(b, lambda n: (n.lathe([(.075, 0), (.078, .02), (.060, .040), (.028, .048), (0, .050)], (.142, .44, -.12), BRASS, axis=(1, 0, 0), n=28, smooth=50), bolts(n, (.150, .44, -.12), (1, 0, 0), .062, 8, r=.006, mat=COPPER)))
    frame(b, IRON, [(.035, .90, .39), (.10, .76, .47), (.150, .56, .45), (.170, .28, .36), (.170, .225, .15), (.165, .225, -.24), (.150, .42, -.42), (.132, .695, -.46)], [(.03, .88, .37), (.11, .77, .20), (.135, .70, -.10), (.130, .69, -.44), (.150, .76, -.74), (.13, .80, -1.02)], r=.022)
    swingarm(b, RR, B, x=.205, mat=IRON, sp=VERM, top=(.735, -.62)); chain(b, .165, RR, B, -.16, .44, R1=.11, R2=.055); pegs(b, x0=.165, y=.28)
    # heavy plated tank, like a crab's back
    S = smoothsec([(-.20, .775, .05, .025), (-.14, .79, .115, .060), (.0, .825, .150, .098), (.14, .855, .165, .112), (.27, .872, .155, .104), (.36, .885, .11, .070), (.40, .89, .05, .03)], 3); body(b, S, ENAMEL, nn=22, power=2.8)
    for i, z in enumerate((.29, .20, .11, .02, -.07)):
        band(b, S, z - .006, z + .050, ENAMEL, grow=.010 - .001 * i, power=2.8, k=1, nn=22); band(b, S, z - .011, z - .005, BRASS, grow=.012 - .001 * i, power=2.8, k=1, nn=22); rivets(b, S, z + .020, 9, r=.0055, grow=.010, power=2.8, a0=.25, a1=PI - .25)
    seat(b, [(.768, -.14, .06, .025), (.780, -.19, .145, .048), (.762, -.33, .185, .050), (.785, -.48, .175, .062), (.850, -.575, .140, .065), (.875, -.61, .07, .03)])
    # abdomen: overlapping plates from the saddle back to the shell
    S2 = smoothsec([(-.42, .765, .150, .050), (-.54, .800, .195, .080), (-.70, .850, .205, .072), (-.88, .885, .190, .062), (-1.06, .890, .150, .054), (-1.20, .870, .080, .036)], 3); body(b, S2, ENAMEL, nn=22, power=2.6)
    for i, z in enumerate((-.54, -.66, -.78, -.90, -1.02)):
        band(b, S2, z - .055, z + .006, ENAMEL, grow=.012 - .001 * i, power=2.6, k=2, nn=22); band(b, S2, z + .005, z + .012, BRASS, grow=.014 - .001 * i, power=2.6, k=1, nn=22)
    # the borrowed house: a giant turban shell
    X = V((-.42, .52, -.74)).normalized(); C0 = V((.035, 1.085, -1.010))
    cen, tan = shell(b, C0, X, .225, .60, 3.6, .56, 1.02, [IVORY, IVORY, SHELLP, IVORY, PEARL, IVORY, ENAMEL], bands=60, sub=2, rib=.045, ax=1.05, K=15, up=(0, 0, 1), phase=.55, lip=None)
    x_, y_, z_ = basis(X, (0, 0, 1))
    for i in range(20):  # knobs along the shoulder
        a = i * .52 + .3; r = .225 * .60 ** (a / (2 * PI)); e = x_ * math.cos(.55 + a) + y_ * math.sin(.55 + a); p = C0 + e * r * 1.42 + z_ * (1.02 * (.225 - r) + r * .36); b.lathe([(r * .15, -.02), (r * .11, r * .06), (r * .05, r * .16), (0, r * .20)], p, IVORY, axis=(e * .8 + z_ * .6), n=9, smooth=60)
    apex = C0 + z_ * (1.02 * .225) * .99; b.lathe([(.030, -.03), (.026, 0), (.012, .03), (0, .065)], apex, BRASS, axis=z_, n=16, smooth=60)
    b.torus(C0 - z_ * .092, .255, .016, BRASS, axis=z_, n=40, m=8)
    for sx in (-1, 1):  # saddle posts under the shell
        b.tube([(sx * .12, .90, -.80), (sx * .16, .97, -.86), (sx * .17, 1.03, -.94)], [.022, .017, .020], BRASS, n=10, res=4); b.tube([(sx * .10, .92, -1.06), (sx * .13, .98, -1.10), (sx * .12, 1.02, -1.12)], [.022, .017, .020], BRASS, n=10, res=4)
    b.cyl((-.14, .80, -1.02), (.14, .80, -1.02), .018, IRON, n=10); b.cyl((-.14, .775, -.72), (.14, .775, -.72), .018, IRON, n=10)
    porthole(b, (.0, .745, -1.215), (0, -.1, -1), .036, glass=TAIL, nb=8); b.beam((0, .80, -1.02), (0, .75, -1.20), .03, IRON)
    # snorkel stacks
    def stack(n):
        pipe(n, [(.120, .56, .02), (.205, .56, -.16), (.245, .52, -.34), (.262, .56, -.54), (.262, .72, -.66), (.262, .92, -.70)], [.032, .034, .036, .038, .040, .040], COPPER, rings=(.12, .45, .66, .84), nn=14); n.tube([(.262, .92, -.70), (.262, .985, -.705), (.268, 1.030, -.735), (.274, 1.040, -.785)], [.040, .043, .048, .056], COPPER, n=16, res=5); n.torus((.274, 1.040, -.787), .056, .007, BRASS, axis=(.1, .1, -1), n=22, m=6); n.cyl((.274, 1.040, -.780), (.274, 1.040, -.788), .050, IRON, n=16); n.beam((.262, .74, -.665), (.15, .76, -.70), .016, IRON)
    mirror(b, stack)
    # folded walking legs as crash bars
    def legs(n):
        for (a, c, d, e) in (((.14, .33, .40), (.285, .50, .47), (.325, .30, .545), (.265, .130, .60)), ((.14, .30, -.34), (.300, .47, -.42), (.345, .27, -.50), (.290, .115, -.56))):
            for p, q, r0, r1 in ((a, c, .030, .036), (c, d, .034, .026)):
                P, Q = V(p), V(q); n.tube([P, P.lerp(Q, .25), P.lerp(Q, .6), Q], [r0 * .75, r0 * 1.12, r0, r1], ENAMEL, n=12, res=3, flat=(1, .8))
            n.tube([d, V(d).lerp(V(e), .4) + V((.012, 0, .012)), e], [.024, .018, .004], BONEW, n=10, res=4)
            for p, r in ((c, .036), (d, .028)):
                n.ball(p, r, BRASS, sub=2)
    mirror(b, legs)
    # the ram: one big claw, one small
    for sx, L, W, H, o in ((-1, .60, .085, .105, .30), (1, .50, .066, .080, .42)):
        s0, s1, s2 = V((sx * .15, .50, .42)), V((sx * .310, .575, .545)), V((sx * .312, .505, .700)); b.tube([s0, s0.lerp(s1, .5) + V((0, .015, 0)), s1], [.034, .044, .040], ENAMEL, n=14, res=4); b.ball(s1, .050, BRASS, sub=2); b.tube([s1, s1.lerp(s2, .5), s2], [.038, .050, .040], ENAMEL, n=14, res=4); b.torus(s2, .042, .010, BRASS, axis=(s2 - s1), n=20, m=7)
        claw(b, s2 + V((0, 0, .015)), (-sx * .035, -.06, 1), L, W, H, o, side=sx); b.tube([(sx * .16, .30, .38), (sx * .255, .40, .50), (sx * .312, .47, .66)], .013, IRON, n=8, res=4)
    fender(b, (0, RR, B), RR + .060, .130, 70, 165, ENAMEL, crown=.045); mirror(b, lambda n: n.tube([(.205, RR + .02, B), (.165, .58, -1.10), (.128, .66, -1.13)], .011, BRASSD, n=7, res=4))
    b.plate((-.165, .205, .34), (.165, .205, .34), (.16, .195, -.28), (-.16, .195, -.28), IRON, thick=.014)
    k = Node('fork', origin=(0, .90, .395)); telefork(k, RF, F, x=.128, r=.030, up=IRON, low=BRASS, w=.33); bars(k, 1.05)
    # eyes on stalks, and a carapace brow between them
    def eye(n):
        n.tube([(.055, .955, .530), (.095, .985, .570), (.118, 1.030, .600), (.122, 1.070, .615)], [.024, .020, .018, .022], ENAMEL, n=12, res=5)
        for i in range(4):
            c = cat([(.055, .955, .530), (.095, .985, .570), (.118, 1.030, .600), (.122, 1.070, .615)], 8); n.torus(c[2 + i * 1], .0215, .0045, BRASS, axis=c[3 + i] - c[1 + i], n=16, m=5)
        fresnel(n, (.122, 1.095, .640), (.05, -.04, 1), .050, nb=9, back=.085, can=ENAMEL)
        n.tube([(.075, .895, .620), (.120, .870, .72), (.150, .905, .83), (.175, .985, .92)], [.008, .006, .0045, .0025], BRASS, n=6, res=5)
    mirror(k, eye)
    k.loft([((0, .905, .470), .075, .05), ((0, .910, .520), .128, .066), ((0, .895, .590), .138, .060), ((0, .872, .650), .115, .044), ((0, .860, .690), .06, .02)], ENAMEL, n=28, power=2.6, smooth=70); rivets(k, [(.470, .905, .075, .05), (.520, .910, .128, .066), (.590, .895, .138, .060), (.650, .872, .115, .044)], .60, 11, r=.007, power=2.6, a0=.1, a1=PI - .1)
    for i in range(5):  # mouth grille
        k.tube([(-.052 + .026 * i, .866, .680), (-.056 + .028 * i, .830, .678), (-.048 + .024 * i, .795, .655)], [.009, .009, .004], BRASS, n=7, res=3)
    dial(k, (-.045, 1.085, .400), (0, .80, -.60), .036); dial(k, (.045, 1.085, .400), (0, .80, -.60), .036)
    fender(k, (0, RF, F), RF + .050, .092, 45, 160, ENAMEL, crown=.04); mirror(k, lambda n: n.tube([(.128, .54, .815), (.105, .68, .860), (.088, .775, .93)], .010, BRASSD, n=7, res=4))
    for sx in (-1, 1):
        caliper(k, (sx * .098, RF, F), 2.4, .130, sx); k.beam((sx * .128, .53, .82), (sx * .105, .47, .90), .02, IRON)
    wf = Node('wheel_f', origin=(0, RF, F)); c = (0, RF, F); ty = tyre(wf, c, RF, .175, K=28, depth=.014, sq=2.8, band=WALLC); rim(wf, c, ty - .040, .135, COPPER); hub(wf, c, .16, r=.062)
    wr = Node('wheel_r', origin=(0, RR, B)); d = (0, RR, B); ty2 = tyre(wr, d, RR, .275, K=28, depth=.017, sq=3.0, wall=.50, band=WALLC); rim(wr, d, ty2 - .045, .22, COPPER); hub(wr, d, .24, r=.080, nb=8)
    for w, cc, t, x in ((wf, c, ty, .045), (wr, d, ty2, .085)):  # hatch-cover discs
        for sx in (-1, 1):
            w.lathe([(.05, x * .9), (t * .42, x * 1.10), (t * .72, x * .95), (t - .055, x * .55)] if sx > 0 else [(.05, -x * .9), (t * .42, -x * 1.10), (t * .72, -x * .95), (t - .055, -x * .55)], cc, ENAMEL, axis=(1, 0, 0), n=36, smooth=60)
            for i in range(6):
                a = i * PI / 3 + .2; p = V(cc) + V((sx * x * 1.00, math.sin(a) * t * .56, math.cos(a) * t * .56)); w.torus(p, t * .145, t * .022, BRASS, axis=(sx, 0, 0), n=11, m=4); w.cyl(p - V((sx * .008, 0, 0)), p + V((sx * .001, 0, 0)), t * .125, IRON, n=14)
    for sx in (-1, 1):
        rotor(wf, (sx * .098, RF, F), .085, .148, holes=10)
    return [b, k, wf, wr]


# ───────────────────────── 4. SWORDFISH ─────────────────────────
def swordfish():
    F, B, RF, RR = 1.10, -.98, .345, .375
    b = Node('body'); random.seed(4)
    # one long copper torpedo carries everything
    S = smoothsec([(.62, .905, .020, .020), (.56, .902, .062, .062), (.46, .893, .105, .105), (.30, .872, .140, .132), (.10, .838, .150, .138), (-.08, .795, .148, .122), (-.24, .735, .142, .085), (-.44, .735, .140, .082), (-.62, .790, .135, .104), (-.84, .850, .120, .112), (-1.06, .888, .095, .095), (-1.28, .908, .062, .064), (-1.42, .915, .040, .042)], 2)
    body(b, S, COPPER, nn=26, power=2.15)
    for z in (.50, .34, .02, -.60, -.80, -1.02, -1.24):
        band(b, S, z - .009, z + .009, BRASS, grow=.004, power=2.15, k=1, nn=26); rivets(b, S, z - .020, 16, r=.0050, power=2.15); rivets(b, S, z + .020, 16, r=.0050, power=2.15)
    for z0, z1 in ((.355, .485), (-1.225, -1.035)):
        band(b, S, z0, z1, ENAMEL, grow=.0035, power=2.15, nn=26, k=5)
    for y0 in (-.35, .35):  # weld seam rails
        mirror(b, lambda n: n.tube([(sample(S, z)[2] * math.cos(y0) * 1.01, sample(S, z)[1] + sample(S, z)[3] * math.sin(y0) * 1.01, z) for z in (.48, .30, .10, -.08)], .005, BRASS, n=6, res=3))
    b.lathe([(.040, -.012), (.043, .008), (.034, .016), (.028, .014), (.012, .024), (0, .025)], (0, .982, .14), BRASS, axis=(0, 1, -.17), n=26, smooth=40); bolts(b, (0, .990, .14), (0, 1, -.17), .036, 8, r=.004, mat=COPPERD)
    mirror(b, lambda n: [porthole(n, (.127, .876, .300 - i * .115), (1, .25, .08), .023, nb=6) for i in range(2)])
    seat(b, [(.792, -.125, .05, .015), (.795, -.18, .125, .030), (.790, -.33, .150, .034), (.812, -.47, .150, .040), (.862, -.565, .125, .040), (.885, -.60, .06, .02)])
    # engine: long finned cylinder slung under the hull
    b.tube([(0, .43, .50), (0, .43, .46), (0, .43, .30), (0, .43, -.30), (0, .43, -.42), (0, .43, -.45)], [.03, .095, .125, .125, .085, .03], COPPERD, n=28, res=3)
    for i in range(12):
        b.torus((0, .43, .285 - i * .047), .130, .0110, BRASSD if i % 4 else BRASS, axis=(0, 0, 1), n=26, m=5)
    porthole(b, (0, .43, .490), (0, 0, 1), .052, nb=8)
    for z in (.20, .02, -.16):
        b.tube([(0, .55, z), (0, .62, z), (0, .72, z)], [.034, .028, .034], COPPER, n=14, res=3); b.torus((0, .575, z), .036, .008, BRASS, axis=(0, 1, 0), n=18, m=6)
        mirror(b, lambda n: n.tube([(.115, .47, z), (.150, .54, z), (.125, .66, z - .02), (.10, .74, z - .03)], .013, BRASS, n=9, res=5))
    frame(b, IRON, [(.035, .885, .40), (.07, .74, .50), (.085, .55, .555), (.10, .30, .46), (.110, .275, .20), (.110, .275, -.26), (.110, .42, -.42), (.105, .68, -.46)], [(.035, .87, .38), (.09, .80, .30), (.11, .74, .10), (.115, .67, -.20), (.115, .66, -.44), (.11, .72, -.60)], r=.0155)
    swingarm(b, RR, B, x=.150, pz=-.40, mat=IRON, sp=BRASS, top=(.745, -.66)); chain(b, .125, RR, B, -.26, .43, R1=.10); pegs(b, x0=.108, y=.283)
    # dorsal sail
    rays = []
    for i in range(9):
        t = i / 8; z = -.700 - .040 * i; h = .50 * (1 - t) ** 1.15 + .075; y0 = .955 + .012 * t; rays.append([(0, y0, z), (0, y0 + h * .55, z - .075 - .05 * t), (0, y0 + h, z - .225 - .10 * (1 - t))])
    fin(b, rays, ENAMEL, BRASS, r=.0095, thick=.008, scallop=.07, k=7, s=3, two=None, tip=.3)
    b.loft([((0, .950, -.660), .012, .012), ((0, .962, -.72), .030, .022), ((0, .972, -.90), .030, .020), ((0, .972, -1.06), .016, .012)], BRASS, n=16, smooth=70)
    # keel fins, crescent tail, twin screws
    mirror(b, lambda n: fin(n, [[(.115 - .010 * i, .835 + .004 * i, -.80 - .045 * i), (.215 - .012 * i, .800, -.93 - .035 * i), (.330 - .045 * i, .765 + .006 * i, -1.11 - .010 * i)] for i in range(5)], ENAMEL, BRASS, r=.006, thick=.006, k=6, s=3))
    R0 = V((0, .912, -1.300))
    for sg, L in ((1, 1.0), (-1, .62)):
        fin(b, [[R0 + V((0, sg * (.030 + .010 * i) , .045 - .030 * i)), R0 + V((0, sg * (.165 - .028 * i) * L, -.045 - .030 * i)), R0 + V((0, sg * (.345 - .072 * i) * L, -.215 + .030 * i - .0 * i))] for i in range(5)], ENAMEL, BRASS, r=.0085, thick=.008, scallop=.05, k=7, s=3)
    for j, (z, sg, rr) in enumerate(((-1.445, 1, .120), (-1.500, -1, .100))):
        c = V((0, .917, z)); b.lathe([(.0, .024), (.030, .020), (.034, -.012), (.026, -.026), (0, -.030)], c, BRASS, axis=(0, 0, 1), n=20)
        for i in range(4):
            a = i * PI / 2 + j * .6; pts = []; bm = bmesh.new(); prev = None
            for q in range(7):
                t = q / 6; r = .022 + (rr - .022) * t; w = .040 * math.sin(PI * (.18 + .74 * t)) ** .8; tw = sg * (1.0 - .55 * t); row = []
                for u in (-1, -.33, .33, 1):
                    al = a + sg * .30 * t * t; e = V((math.cos(al), math.sin(al), 0)); f = V((-math.sin(al), math.cos(al), 0)); row.append(bm.verts.new(c + e * r + (f * math.cos(tw) + V((0, 0, 1)) * math.sin(tw)) * u * w))
                if prev:
                    for m in range(3):
                        bm.faces.new((prev[m], prev[m + 1], row[m + 1], row[m]))
                prev = row
            thicken(bm, .006); b.bm(bm, BRASS, smooth=50)
    b.lathe([(0, 0), (.016, .004), (.018, .03), (.010, .055), (0, .060)], (0, .917, -1.522), TAIL, axis=(0, 0, -1), n=16, smooth=60)
    mirror(b, lambda n: (n.tube([(.085, .858, -1.08), (.105, .855, -1.18), (.100, .870, -1.30)], [.020, .024, .026], BRASS, n=14, res=4), n.cyl((.100, .869, -1.296), (.100, .8705, -1.304), .021, IRON, n=14)))
    fender(b, (0, RR, B), RR + .050, .080, 118, 172, ENAMEL, point=.3); mirror(b, lambda n: (n.tube([(.150, RR + .01, B), (.110, .52, -1.27), (.076, .54, -1.36)], .0085, BRASSD, n=7, res=4), n.tube([(.075, .725, -1.16), (.095, .78, -1.13), (.085, .835, -1.10)], .008, BRASSD, n=6, res=3)))
    # fork: the head and the sword
    k = Node('fork', origin=(0, .90, .395)); telefork(k, RF, F, x=.100, top=(1.0, .400), r=.022, up=ENAMEL, w=.26); bars(k, 1.04)
    H = smoothsec([(.44, .985, .050, .022), (.50, .985, .105, .050), (.60, .960, .128, .080), (.72, .930, .112, .076), (.86, .905, .074, .052), (1.02, .890, .040, .030), (1.20, .882, .024, .018)], 3); body(k, H, ENAMEL, nn=22, power=2.2)
    band(k, H, .985, 1.03, BRASS, grow=.004, power=2.2, nn=22); rivets(k, H, .965, 14, r=.004, power=2.2)
    k.loft([((0, .885, 1.10), .031, .014), ((0, .880, 1.30), .026, .012), ((0, .872, 1.60), .017, .009), ((0, .866, 1.82), .008, .006), ((0, .864, 1.90), .002, .002)], IRONL, n=12, power=1.4, smooth=30); k.tube([(0, .895, 1.05), (0, .891, 1.30), (0, .880, 1.60), (0, .8715, 1.80)], [.006, .006, .005, .002], BRASS, n=6, res=3)
    k.loft([((0, .862, .70), .060, .018), ((0, .848, .82), .048, .016), ((0, .848, .96), .022, .010), ((0, .852, 1.06), .008, .004)], IVORY, n=16, power=2.2)
    def eye(n):
        fresnel(n, (.098, .950, .665), (.62, -.02, .78), .044, nb=9, back=.05); n.tube([(.055, 1.022, .60), (.098, 1.010, .640), (.128, .975, .665)], [.006, .009, .005], BRASS, n=7, res=4)
        for i in range(3):
            z = .565 - i * .022; n.tube([(.075, 1.024, z), (.122, .985, z - .006), (.118, .925, z)], [.0035, .006, .0035], BRASS, n=6, res=4)
        n.tube([(.09, .84, .52), (.105, .90, .55), (.100, .935, .57)], .010, BRASSD, n=7, res=3)
    mirror(k, eye); fin(k, [[(0, 1.030 - .004 * i, .575 - .022 * i), (0, 1.075 - .002 * i, .545 - .026 * i), (0, 1.105 + .004 * i, .490 - .024 * i)] for i in range(4)], BRASSD, BRASS, r=.005, thick=.005, k=4, s=2)
    dial(k, (0, 1.085, .405), (0, .80, -.60), .034)
    fender(k, (0, RF, F), RF + .034, .060, 62, 150, ENAMEL, point=.3); mirror(k, lambda n: n.tube([(.100, .52, .90), (.082, .62, .93), (.057, .700, .975)], .0075, BRASSD, n=6, res=4)); caliper(k, (.066, RF, F), 2.35, .120, 1); k.beam((.100, .50, .92), (.080, .435, .99), .018, IRON)
    wf = Node('wheel_f', origin=(0, RF, F)); c = (0, RF, F); ty = tyre(wf, c, RF, .118, K=40, band=WALLD); rim(wf, c, ty - .026, .09); hub(wf, c, .115, r=.046)
    wr = Node('wheel_r', origin=(0, RR, B)); d = (0, RR, B); ty2 = tyre(wr, d, RR, .215, K=36, band=WALLD); rim(wr, d, ty2 - .042, .165); hub(wr, d, .165, r=.062)
    for w, cc, t, x, rr in ((wf, c, ty, .0, .026), (wr, d, ty2, .0, .034)):  # broad propeller blades for spokes
        for i in range(5):
            bm = bmesh.new(); prev = None
            for q in range(7):
                u = q / 6; r = .035 + (t - .075) * u; al = 2 * PI * i / 5 + .55 * u * u; ww = rr * (1.0 + .55 * math.sin(PI * u)); e = V((0, math.sin(al), math.cos(al))); f = V((0, math.cos(al), -math.sin(al))); tw = .95 - .55 * u; row = [bm.verts.new(V(cc) + e * r + (f * math.cos(tw) + V((1, 0, 0)) * math.sin(tw)) * v * ww) for v in (-1, -.4, .4, 1)]
                if prev:
                    for m in range(3):
                        bm.faces.new((prev[m], prev[m + 1], row[m + 1], row[m]))
                prev = row
            thicken(bm, .010); w.bm(bm, BRASS, smooth=60)
    rotor(wf, (.066, RF, F), .080, .136); vanes(wf, (.062, RF, F), .035, .085, .1, 5, .4, IRONL, r=.007); rotor(wr, (-.108, RR, B), .070, .130); vanes(wr, (-.104, RR, B), .035, .075, .1, 5, .4, IRONL, r=.007); caliper(b, (-.108, RR, B), .95, .115, -1); b.beam((-.108, RR + .115, B + .09), (-.142, .385, -.60), .015, IRON)
    return [b, k, wf, wr]


# ───────────────────────── 5. EEL ─────────────────────────
SKIN = Mat(0x1b2f33, .20, .25, paint=.0, edge=.4, edgecol=0x6fa0a0)


def eel():
    F, B, RF, RR = .94, -.80, .37, .375
    b = Node('body'); random.seed(5)
    # the animal: overlapping segments along one S-curve
    P = [(0, .915, .430), (0, .915, .310), (0, .890, .170), (0, .830, .000), (0, .735, -.160), (0, .700, -.330), (0, .735, -.520), (0, .815, -.700), (0, .905, -.880), (0, .985, -1.060), (0, 1.075, -1.230), (0, 1.195, -1.330), (0, 1.310, -1.310), (0, 1.350, -1.210), (0, 1.310, -1.130), (0, 1.250, -1.145)]
    W = [.070, .100, .122, .118, .104, .104, .104, .098, .088, .076, .062, .050, .040, .031, .023, .012]
    K = 62; C = cat(P, K); Wd = [v.x for v in cat([(w, 0, 0) for w in W], K)]
    def sec(i, g=1.0, n=22):
        t = (C[min(i + 1, K)] - C[max(i - 1, 0)]).normalized(); x = V((1, 0, 0)); y = t.cross(x).normalized(); y = y if y.dot(V((0, 1, 0))) > 0 or i > 42 else -y
        return C[i], x, y, t, Wd[i] * g
    yprev = None; Fr = []
    for i in range(K + 1):
        c, x, y, t, w = sec(i)
        if yprev and y.dot(yprev) < 0:
            y = -y
        yprev = y; Fr.append((c, x, y, t, w))
    for q in range(0, K - 1, 2):  # each plate slides under the one in front
        bm = bmesh.new(); prev = None
        for i, g in ((q, .90), (q, .985), (q + 1, 1.035), (q + 2, 1.045), (min(q + 2, K), .95)):
            c, x, y, t, w = Fr[min(i, K)]; ring = []
            for j in range(16):
                a = 2 * PI * j / 16; ca, sa = math.cos(a), math.sin(a); r = w * g; ring.append(bm.verts.new(c + x * ca * r * .94 + y * (sa * r * (1.10 if sa > 0 else .95))))
            if prev:
                for j in range(16):
                    bm.faces.new((prev[j], prev[(j + 1) % 16], ring[(j + 1) % 16], ring[j]))
            prev = ring
        n_ = ENAMEL if (q // 2) % 2 == 0 else SKIN; b.bm(bm, n_, smooth=45)
    c = Fr[K]; b.ball(c[0], c[4] * 1.4, BIO, sub=2)
    # living batteries down both flanks
    for q in list(range(7, 17, 2)) + list(range(29, 50, 2)):
        c, x, y, t, w = Fr[q]
        for sx in (-1, 1):
            d = (x * sx * .97 - y * .22).normalized(); p = c + d * w * .955; s_ = min(1, w / .10); xx, yy, zz = basis(d, t); keep = b.xf.copy(); b.xf = keep @ Matrix.Translation(p) @ Matrix((xx, yy, zz)).transposed().to_4x4(); b.ball((0, 0, .002), (.0175 * s_, .030 * s_, .013 * s_), BIO, sub=2); b.xf = keep
            R = [p + xx * math.cos(a) * .021 * s_ + yy * math.sin(a) * .035 * s_ + d * .004 for a in [2 * PI * k_ / 9 for k_ in range(10)]]; b.tube(R, .0042 * s_ + .001, BRASS, n=5, res=1, caps=False)
    # ribbon fin along the back of the tail
    rays = []
    for q in range(28, 58, 3):
        c, x, y, t, w = Fr[q]; h = .075 * math.sin(PI * min(1, (q - 25) / 36)) ** .7 + .012; rays.append([c + y * w * .95, c + y * (w + h * .6) - t * .000 + t * .018, c + y * (w + h) + t * .040])
    fin(b, rays, ENAMEL, BRASS, r=.0045, thick=.005, k=4, s=3, scallop=.12, bulge=.003)
    seat(b, [(.790, -.120, .04, .012), (.795, -.18, .115, .030), (.780, -.32, .150, .034), (.792, -.45, .135, .040), (.835, -.555, .095, .034), (.850, -.585, .04, .012)], ribs=4)
    # voltaic pile: discs of copper and zinc between glass end bells
    for i in range(17):
        z = .325 - i * .036; r = .148 + .010 * math.sin(PI * i / 16); b.lathe([(.10, -.012), (r - .006, -.012), (r, -.005), (r, .005), (r - .006, .012), (.10, .012)], (0, .440, z), COPPER if i % 2 == 0 else IRONL, axis=(0, 0, 1), n=22, smooth=35)
        if i % 2 == 0 and i < 16:
            b.lathe([(r - .010, -.006), (r - .006, 0), (r - .010, .006)], (0, .440, z - .018), BIO, axis=(0, 0, 1), n=22)
    for z, sg in ((.355, 1), (-.285, -1)):
        b.lathe([(.158, -.012), (.162, .0), (.150, .016), (.110, .034), (.055, .046), (.055, .062), (0, .062)], (0, .440, z), BRASS, axis=(0, 0, sg), n=34, smooth=45); bolts(b, (0, .440, z), (0, 0, sg), .135, 10, r=.0065, mat=COPPERD, h=.030)
    porthole(b, (0, .440, .418), (0, 0, 1), .040, glass=BIOD, nb=6)
    for a in (.75, 2.39, 3.9, 5.5):
        b.cyl((math.cos(a) * .160, .440 + math.sin(a) * .160, .350), (math.cos(a) * .160, .440 + math.sin(a) * .160, -.280), .0075, BRASS, n=8)
    # coils and insulators up to the spine
    def cond(n):
        for z in (.16, -.10):
            n.cyl((.060, .575, z), (.060, .70, z), .016, IVORY, n=12)
            for i in range(5):
                n.lathe([(.014, -.009), (.030, -.002), (.014, .007)], (.060, .600 + i * .021, z), IVORY, axis=(0, 1, 0), n=16)
        n.tube([(.030, .52, -.325), (.105, .56, -.40), (.120, .62, -.55), (.090, .70, -.68)], .011, COPPER, n=8, res=5); n.tube([(.050, .46, -.33), (.130, .42, -.46), (.142, .39, -.62), (.120, RR, B)], .010, VERM, n=8, res=5)
        n.tube([(.135, .52, .33), (.115, .66, .40), (.075, .80, .41)], .010, COPPER, n=8, res=4)
    mirror(b, cond)
    frame(b, IRON, [(.035, .885, .40), (.085, .74, .455), (.120, .60, .425), (.165, .36, .40), (.150, .262, .28), (.150, .262, -.22), (.140, .44, -.36), (.090, .66, -.42)], [(.035, .875, .38), (.080, .80, .28), (.095, .74, .05), (.090, .655, -.18), (.090, .625, -.36), (.085, .70, -.58)], r=.016)
    swingarm(b, RR, B, x=.142, mat=IRON, sp=BRASS, top=(.700, -.63), xs=.120); pegs(b, x0=.148, y=.275)
    for i in range(3):  # tail lamp: three red cells
        b.ball((-.024 + .024 * i, .825, -.985), .0125, TAIL, sub=2)
    b.box((.090, .034, .022), (0, .825, -.972), BRASS, bevel=.009, seg=2); b.beam((0, .87, -.90), (0, .83, -.968), .018, IRON)
    fender(b, (0, RR, B), RR + .050, .078, 80, 160, ENAMEL, point=.35); mirror(b, lambda n: (n.tube([(.142, RR + .01, B), (.105, .57, -1.05), (.070, .62, -1.09)], .008, BRASSD, n=6, res=4), n.tube([(.060, .775, -.88), (.068, .80, -.86), (.060, .835, -.82)], .008, BRASSD, n=6, res=3)))
    # discharge points for the boost
    mirror(b, lambda n: (n.tube([(.090, .70, -.68), (.125, .72, -.86), (.120, .755, -1.02)], [.012, .013, .010], COPPER, n=9, res=5), [n.torus((.1235 - .0008 * i, .722 + .0052 * i, -.87 - .021 * i), .020, .0055, BRASS, axis=(0, .25, -1), n=16, m=5) for i in range(6)], n.ball((.120, .758, -1.035), .024, BRASS, sub=2)))
    # fork: moray head with the lamp in its jaws
    k = Node('fork', origin=(0, .90, .395)); telefork(k, RF, F, x=.100, r=.022, up=IRON, w=.26); bars(k, 1.05)
    U = smoothsec([(.440, .965, .055, .035), (.500, .970, .100, .062), (.590, .968, .112, .070), (.690, .958, .100, .058), (.790, .942, .078, .040), (.860, .925, .050, .024), (.885, .918, .022, .010)], 3); body(k, U, ENAMEL, nn=22, power=2.2)
    L = smoothsec([(.500, .870, .060, .030), (.580, .850, .092, .034), (.680, .815, .084, .026), (.780, .792, .062, .020), (.850, .786, .036, .014), (.875, .786, .014, .007)], 3); body(k, L, ENAMEL, nn=18, power=2.2)
    mirror(k, lambda n: (n.loft([((.080, .915, .500), .024, .060), ((.092, .905, .550), .024, .075), ((.090, .895, .610), .014, .052), ((.082, .890, .645), .005, .020)], SKIN, n=14, smooth=70), n.ball((.072, .990, .735), (.018, .024, .026), BIO, sub=2), n.torus((.074, .990, .735), .026, .0055, BRASS, axis=(.85, .45, .15), n=18, m=6),
                         [n.lathe([(.0065, 0), (.004, .016), (0, .030)], (.085 - .0095 * i - (.012 if i > 3 else 0), .918 - .003 * i, .700 + .028 * i), IVORY, axis=(-.1, -1, .15), n=7) for i in range(6)], [n.lathe([(.006, 0), (.004, .013), (0, .025)], (.078 - .0095 * i, .828 - .0065 * i, .690 + .030 * i), IVORY, axis=(-.1, 1, .15), n=7) for i in range(6)],
                         [n.ball((.105 - .004 * i, .955 + .004 * i, .52 + .042 * i), .0095, BIO, sub=1) for i in range(4)], n.tube([(.040, .935, .872), (.052, .950, .905)], [.008, .006], ENAMEL, n=8, res=2), n.tube([(.09, .83, .53), (.080, .86, .56), (.070, .88, .57)], .012, BRASSD, n=7, res=3)))
    fresnel(k, (0, .880, .668), (0, -.05, 1), .048, nb=10, back=.10, can=COPPERD); fin(k, [[(0, 1.030 + .001 * i, .640 - .035 * i), (0, 1.065 + .008 * i, .615 - .036 * i), (0, 1.080 + .016 * i, .580 - .038 * i)] for i in range(5)], ENAMEL, BRASS, r=.0045, thick=.005, k=4, s=2)
    dial(k, (0, 1.085, .400), (0, .80, -.60), .032)
    fender(k, (0, RF, F), RF + .036, .062, 55, 148, ENAMEL, point=.35); mirror(k, lambda n: n.tube([(.100, .54, .765), (.085, .66, .80), (.058, .755, .865)], .0075, BRASSD, n=6, res=4)); caliper(k, (.072, RF, F), 2.35, .125, 1); k.beam((.100, .51, .79), (.082, .46, .85), .018, IRON)
    wf = Node('wheel_f', origin=(0, RF, F)); wr = Node('wheel_r', origin=(0, RR, B))
    for w, cc, R, wd, kk, x in ((wf, (0, RF, F), RF, .125, 36, .040), (wr, (0, RR, B), RR, .190, 34, .066)):
        t = tyre(w, cc, R, wd, K=kk, band=WALLD); rim(w, cc, t - .032, wd * .76, IRONL); hub(w, cc, wd * .95, r=.058, mat=COPPER, nb=8)
        for sx in (-1, 1):
            q = [(.045, .85), (t * .40, 1.0), (t * .74, .92), (t - .050, .60)]; w.lathe([(r, sx * x * h) for r, h in q], cc, ENAMEL, axis=(1, 0, 0), n=30, smooth=60)
            for i in range(9):
                a = 2 * PI * i / 9; pts = [V(cc) + V((sx * x * 1.02, math.sin(a + .75 * u) * t * (.40 + .38 * u), math.cos(a + .75 * u) * t * (.40 + .38 * u))) for u in (0, .33, .66, 1)]; w.tube(pts, [.004, .0095, .0095, .004], BIO, n=5, res=2, flat=(1, .8), up=(1, 0, 0)); w.tube([p + V((0, math.sin(a + 1.9) * .013, math.cos(a + 1.9) * .013)) for p in pts], .0045, BRASS, n=5, res=1)
            w.torus(V(cc) + V((sx * x * 1.02, 0, 0)), t * .33, .007, COPPER, axis=(1, 0, 0), n=32, m=6)
    rotor(wf, (.072, RF, F), .085, .142); vanes(wf, (.068, RF, F), .040, .090, .1, 5, .4, IRONL, r=.007)
    return [b, k, wf, wr]


HERO = dict(ao=.32, rays=36)
JOBS = {
    'courier': (courier, dict(ao=.28, rays=40, ground=False)),
    'pilotfish': (pilotfish, HERO), 'manta': (manta, HERO), 'hermit': (hermit, HERO), 'swordfish': (swordfish, HERO), 'eel': (eel, HERO),
}
