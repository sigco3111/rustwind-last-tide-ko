# The drained sea: corals, creatures, reefs, ice, vents, and what people built down there.
# Game frame: X left, Y up, Z forward (along the road). Everything stands on y = 0 and reaches a little below it.
from kit import *
from reused import one

# ───────── materials ─────────
CORAL = Mat(0xe9dccb, .72, 0, paint=1)                 # tinted per instance
CORALD = Mat(0x9a8276, .85, 0, paint=1)                # its crevices
CORALP = Mat(0xf6ece0, .6, 0, paint=.35)               # pale growing edges
TIPS = Mat(0xffc9b0, .5, 0, emis=.42)                  # living light at the tips
LIME = Mat(0xc9bda8, .95)                              # reef limestone
LIMED = Mat(0x7f7566, .97)
ALGA = Mat(0x5f7f63, .95)
ALGAP = Mat(0xa7657a, .9)
OCHRE = Mat(0xc98a3a, .85)
VERM = Mat(0xd0432a, .6)
VIOL = Mat(0x7d5aa0, .75)
BONE1 = Mat(0xded5c0, .72)
BONE2 = Mat(0x8f8369, .9)
NACRE = Mat(0xf0e4ea, .22, .2)
SHELL = Mat(0xffe2bd, .5, .0, paint=.35)
SHELLB = Mat(0xb8643c, .6)
ICE = Mat(0x9fd0de, .12, .0, emis=.05)
ICED = Mat(0x1f6b8c, .08, .1, emis=.10)
ICEG = Mat(0x4fb7cc, .1, .0, emis=.20)
FOAM = Mat(0xf2f8fb, .85)
BASALT = Mat(0x2b2730, .92)
BASALTL = Mat(0x5a505c, .95)
SULPH = Mat(0xd9b53a, .9)
HOT = Mat(0xff6a14, .6, 0, emis=.68)
HOTL = Mat(0xffb045, .6, 0, emis=.69)
COPPER = Mat(0xb4653a, .34, .92, edge=.6, edgecol=0xf0b48a)
VERD = Mat(0x4d8a7c, .8, .25)
BRASS = Mat(0xc39544, .3, .95, edge=.6, edgecol=0xffe0a0)
IRON = Mat(0x59615f, .62, .7, edge=.4, edgecol=0x8f9896)
IVORY = Mat(0xe8dfca, .42, .05, paint=1, edge=.4, edgecol=0x7a6a52)
CABIN = Mat(0xf0e6d0, .5, .05, edge=.4, edgecol=0x8a7a62)
RED = Mat(0xc93a24, .42, .05, edge=.4, edgecol=0x6a3a2a)
PLANK = Mat(0xa08a6a, .92, edge=.35, edgecol=0xb5a386)
PLANKD = Mat(0x6d5c49, .95, edge=.3, edgecol=0x85765f)
STONE = Mat(0xb3aa98, .96, edge=.3, edgecol=0xcac1ae)
PANE = Mat(0xffb35c, .5, 0, emis=.46)
GLOWL = Mat(0xffd08a, .4, 0, emis=1.0)
CYAN = Mat(0x2fd6ff, .4, 0, emis=.52)
VIOLET = Mat(0xa050ff, .4, 0, emis=.52)
JELL = Mat(0x6fa8d8, .18, 0, emis=.16)
JELLD = Mat(0x3d3f9a, .25, 0, emis=.20)
ROPE = Mat(0xa89472, .95)
NET = Mat(0x4b6a66, .95)
SAILC = Mat(0xd8cdb4, .95, paint=1)


# ───────── helpers ─────────
def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def fn(P, f=1.0, seed=0.0):
    """Vectorised value noise, 0..1."""
    q = np.asarray(P, np.float64) * f + np.array([seed * 13.7, seed * 7.3, seed * 3.1])
    i = np.floor(q).astype(np.int64); t = q - i; t = t * t * (3 - 2 * t)
    def h(dx, dy, dz):
        k = (i[..., 0] + dx) * 374761393 + (i[..., 1] + dy) * 668265263 + (i[..., 2] + dz) * 2147483647
        k = (k ^ (k >> 13)) * 1274126177
        return ((k ^ (k >> 16)) & 0xffff) / 65535.0
    x, y, z = t[..., 0], t[..., 1], t[..., 2]
    a = h(0, 0, 0) * (1 - x) + h(1, 0, 0) * x; b = h(0, 1, 0) * (1 - x) + h(1, 1, 0) * x
    c = h(0, 0, 1) * (1 - x) + h(1, 0, 1) * x; d = h(0, 1, 1) * (1 - x) + h(1, 1, 1) * x
    return (a * (1 - y) + b * y) * (1 - z) + (c * (1 - y) + d * y) * z


def fbm(P, f=1.0, seed=0.0, o=3):
    return sum(fn(P, f * 2.03 ** k, seed + k) * .5 ** k for k in range(o)) / sum(.5 ** k for k in range(o))


def paintover(n, k0, *layers):
    """Blend further materials over everything added since part k0. layer: (Mat, f(P, N) -> mask)"""
    for i in range(k0, len(n.parts)):
        P, N, c, m = n.parts[i]
        c, m = c.copy(), m.copy()
        for mat, f in layers:
            w = np.clip(np.broadcast_to(f(P, N), (len(P),)), 0, 1)[:, None].astype(np.float32)
            c = c * (1 - w) + np.array(mat.c, np.float32) * w
            m = m * (1 - w) + np.array([mat.r, mat.m, mat.p, mat.e], np.float32) * w
        n.parts[i] = (P, N, c, m)


def surf(n, g, mat, cu=False, cv=False, capa=None, capb=None, smooth=60, flip=False, recalc=False, **k):
    """Mesh from a grid of points g[i][j]. cu/cv: closed along i/j. capa/capb: end point or True.
    flip: bool, 'out'/'in' (by enclosed volume) or f(point) -> a point on the inner side."""
    want = flip; flip = flip is True
    bm = bmesh.new(); g = [[bm.verts.new(p) for p in r] for r in g]
    I, J = len(g), len(g[0])
    def f(*v):
        try:
            bm.faces.new(v[::-1] if flip else v)
        except ValueError:
            pass
    for i in range(I if cu else I - 1):
        for j in range(J if cv else J - 1):
            f(g[i][j], g[i][(j + 1) % J], g[(i + 1) % I][(j + 1) % J], g[(i + 1) % I][j])
    for r, c, s in ((g[0], capa, 1), (g[-1], capb, 0)):
        if c is None:
            continue
        v = bm.verts.new(sum((x.co for x in r), V()) / J if c is True else c)
        for j in range(J):
            a, b = r[j], r[(j + 1) % J]
            f(*((v, b, a) if s else (v, a, b)))
    if want not in (True, False):
        bm.normal_update(); mid = sum((v.co for v in bm.verts), V()) / len(bm.verts)
        q = sum(x.calc_area() * x.normal.dot(x.calc_center_median() - (want(x.calc_center_median()) if callable(want) else mid)) for x in bm.faces)
        if (q < 0) != (want == 'in'):
            bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    n.__dict__.setdefault('own', set()).add(len(n.parts))
    return n.bm(bm, mat, smooth=smooth, recalc=recalc, **k)


def made(fn):
    """one(), then turn kit primitives the right way out: Blender's normal recalculation flips some thin cones at random."""
    ns = one(fn); n = ns[0]; own = n.__dict__.get('own', ())
    for i, (P, N, c, m) in enumerate(n.parts):
        if i in own or not len(P):
            continue
        T = P.reshape(-1, 3, 3).astype(np.float64); g = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); q = (g * (T.mean(1) - P.mean(0))).sum() / 6; A = np.linalg.norm(g, axis=1).sum() / 2
        if q < -.004 * A ** 1.5:
            o = np.arange(len(P)).reshape(-1, 3)[:, ::-1].reshape(-1); n.parts[i] = (P[o], -N[o], c[o], m[o])
    return ns


def curve(pts, rad, res=5):
    """Catmull-Rom through pts with matching radii."""
    P = [V(p) for p in pts]; R = list(rad) if hasattr(rad, '__len__') else [rad] * len(P); C, Q = [], []
    for i in range(len(P) - 1):
        p0, p1, p2, p3 = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
        for j in range(res):
            t = j / res
            C.append(.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)); Q.append(R[i] + (R[i + 1] - R[i]) * (3 * t * t - 2 * t ** 3))
    return C + [P[-1]], Q + [R[-1]]


def rings(C, R, m, shape=None, up=(0, 1, .01), flat=(1, 1)):
    ref = V(up); out = []; L = len(C)
    for i, c in enumerate(C):
        t = (C[min(i + 1, L - 1)] - C[max(i - 1, 0)]).normalized(); sx = ref.cross(t)
        if sx.length < 1e-3:
            sx = V((1, 0, 0)).cross(t)
        sx.normalize(); sy = t.cross(sx); ref = sy; r = []
        for j in range(m):
            a = 2 * PI * j / m; k = R[i] * (shape(i / (L - 1), a) if shape else 1)
            r.append(c + sx * (math.cos(a) * k * flat[0]) + sy * (math.sin(a) * k * flat[1]))
        out.append(r)
    return out


def stem(n, pts, rad, mat, m=8, res=5, shape=None, flat=(1, 1), tip=True, base=None, smooth=70, up=(0, 1, .01), **k):
    C, R = curve(pts, rad, res)
    return surf(n, rings(C, R, m, shape, up, flat), mat, cv=True, capa=base, capb=True if tip else None, smooth=smooth, **k)


def mouth(n, pts, rad, mat, inner, wall=.12, depth=.35, m=14, res=4, shape=None, flare=1.12, smooth=60):
    """Open-ended living tube with a lip and a visible inside."""
    C, R = curve(pts, rad, res); R[-1] *= flare
    o = rings(C, R, m, shape); L = len(C); d = max(2, int(L * depth))
    top = [C[-1] + (o[-1][j] - C[-1]) * (1 - wall * .5) + (C[-1] - C[-2]).normalized() * R[-1] * .10 for j in range(m)]
    surf(n, o + [top], mat, cv=True, smooth=smooth)
    ins = [top] + [[C[i] + (o[i][j] - C[i]) * (1 - wall) for j in range(m)] for i in range(L - 1, L - 1 - d, -1)]
    return surf(n, ins, inner, cv=True, capb=True, smooth=smooth)


def colonize(attr, roots, step, reach, kill, bias=V((0, 0, 0)), iters=200, wander=.0):
    """Space colonisation: branches grow towards free attractors."""
    N = [V(r[0]) for r in roots]; par = [-1] * len(N); dirs = [V(r[1]).normalized() for r in roots]; A = np.array(attr, np.float64); P = np.array([tuple(p) for p in N])
    for _ in range(iters):
        if not len(A):
            break
        d = np.linalg.norm(A[:, None] - P[None], axis=2); near = d.argmin(1); dm = d.min(1); new = []
        for i in np.unique(near[dm < reach]):
            v = A[(near == i) & (dm < reach)] - P[i]; v /= np.linalg.norm(v, axis=1)[:, None]
            g = V(v.sum(0)); g = g.normalized() if g.length > 1e-4 else dirs[i]
            g = (g + dirs[i] * .45 + bias + V((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-1, 1))) * wander).normalized(); new.append((N[i] + g * step, i, g))
        new = [q for q in new if np.linalg.norm(P - np.array(q[0]), axis=1).min() > step * .45]
        if not new:
            break
        for p, i, g in new:
            N.append(p); par.append(int(i)); dirs.append(g)
        P = np.array([tuple(p) for p in N]); A = A[np.linalg.norm(A[:, None] - P[None], axis=2).min(1) > kill]
    return N, par


def limbs(N, par, r0, p=2.4, rmax=9):
    """Pipe-model radii and chains (list of node indices) for a branching graph."""
    L = len(N); kids = [[] for _ in N]; R = [0.0] * L
    for i, q in enumerate(par):
        if q >= 0:
            kids[q].append(i)
    for i in range(L - 1, -1, -1):
        R[i] = min(rmax, sum(R[c] ** p for c in kids[i]) ** (1 / p)) if kids[i] else r0
    ch = []; todo = [([], i) for i in range(L) if par[i] < 0]
    while todo:
        c, i = todo.pop(); c = list(c) + [i]
        while kids[i]:
            ks = sorted(kids[i], key=lambda q: -R[q]); todo += [([i], q) for q in ks[1:]]; i = ks[0]; c.append(i)
        ch.append(c)
    return R, ch


def port(n, p, nr, r, lit=True, ring=BRASS, bolts=6, m=14, deep=.10):
    """Porthole with bolted ring."""
    p, nr = V(p), V(nr).normalized(); q = nr.orthogonal().normalized(); w = nr.cross(q)
    n.torus(p + nr * deep * .5, r, r * .17, ring, axis=nr, n=m, m=6)
    n.lathe([(r * .95, 0), (r * .6, r * .16), (0, r * .22)], p + nr * deep * .3, PANE if lit else GLASS, axis=nr, n=m, smooth=60)
    for i in range(bolts):
        a = 2 * PI * i / bolts; n.cyl(p + (q * math.cos(a) + w * math.sin(a)) * r * 1.0 + nr * deep * .5, p + (q * math.cos(a) + w * math.sin(a)) * r * 1.0 + nr * (deep * .5 + r * .26), r * .10, ring, n=5)


def lantern(n, p, r=.18, mat=GLOWL, hang=.5):
    p = V(p)
    if hang:
        n.cyl(p + V((0, r * 1.3, 0)), p + V((0, r * 1.3 + hang, 0)), r * .08, IRON, n=5)
    n.ball(p, (r * .72, r, r * .72), mat, sub=2 if r > .3 else 1, smooth=80); m = 10 if r > .3 else 7
    n.lathe([(r * .95, 0), (r * .5, r * .35), (0, r * .55)], p + V((0, r * .72, 0)), BRASS, n=m); n.lathe([(r * .6, 0), (r * .4, -r * .3), (0, -r * .35)], p - V((0, r * .78, 0)), BRASS, n=m)
    for i in range(4 if r > .3 else 3):
        a = PI / 4 + i * PI / (2 if r > .3 else 1.5); C = [p + V((math.cos(a) * r * k, r * h, math.sin(a) * r * k)) for k, h in ((.75, .8), (.95, .3), (.92, -.3), (.55, -.85))]; surf(n, rings(C, [r * .06] * 4, 3), BRASS, cv=True, smooth=80)


# ───────── corals ─────────
def coral_fan(n):
    random.seed(4); at = []
    while len(at) < 1500:  # a lobed fan outline
        x, y = random.uniform(-2.9, 2.9), random.uniform(.5, 5.7); a = math.atan2(x, y - .2); r = math.hypot(x, y - .2)
        if r < 5.15 * (1 - .20 * abs(a) ** 2) * (.90 + .10 * math.sin(a * 7 + 1)) and abs(a) < 1.25:
            at.append((x, y, 0))
    N, par = colonize(at, [((0, -.6, 0), (0, 1, 0)), ], .175, 1.2, .135, bias=V((0, .02, 0)))
    N = [V((p.x, p.y, .30 * math.sin(p.x * .9) - .05 * p.x ** 2 + .16 * math.sin(p.y * 1.4))) for p in N]
    R, ch = limbs(N, par, .034, p=2.5, rmax=.25); k0 = len(n.parts)
    for c in ch:
        if len(c) < 2:
            continue
        P = [N[i] for i in c]; Q = [R[i] for i in c]; Q[0] = min(Q[0], Q[1] * 1.15)
        surf(n, rings(P, Q, 3 if Q[0] < .10 else 7, up=(0, 0, 1), flat=(1, .8)), CORAL, cv=True, capb=True, smooth=80)
    leaf = [i for i in range(len(N)) if R[i] < .06]; done = 0  # cross links make it lace
    pairs = [(i, j) for i in leaf for j in leaf if j > i and abs(N[i].x - N[j].x) < .34 and abs(N[i].y - N[j].y) < .34]; random.shuffle(pairs)
    if pairs:
        for i, j in pairs:
            if j > i and .16 < (N[i] - N[j]).length < .33 and par[i] != j and par[j] != i and abs((N[i] - N[j]).normalized().x) > .45 and done < 260:
                surf(n, rings([N[i], N[j]], [.024, .024], 3), CORAL, cv=True); done += 1
    n.ball((0, -.1, 0), (.62, .35, .45), CORALD, sub=2, jitter=.10, jscale=3)
    paintover(n, k0, (CORALD, lambda P, N: .8 * (1 - ss(.3, 2.2, np.hypot(P[:, 0], P[:, 1])))), (CORALP, lambda P, N: .65 * ss(4.0, 5.4, np.hypot(P[:, 0], P[:, 1] - .2) / (1 - .05 * P[:, 0] ** 2 / 4))), (CORALD, lambda P, N: .4 * ss(.55, .7, fbm(P, 1.1, 3))))


def coral_table(n):
    random.seed(6); k0 = len(n.parts)
    stem(n, [(0, -1, 0), (.1, .4, 0), (-.05, 1.5, .1), (.15, 2.7, 0), (.2, 3.6, 0)], [1.35, .75, .58, .85, 1.9], CORALD, m=22, res=5, shape=lambda t, a: 1 + .13 * math.sin(a * 7 + t * 3) + .07 * math.sin(a * 13), tip=False)
    for (cx, cy, cz, Rr, sd, tilt) in ((.2, 4.05, 0, 3.9, 1, .05), (-1.1, 3.05, .9, 2.6, 2, -.10), (1.5, 2.35, -.8, 2.0, 3, .13)):
        J = 72 if Rr > 3 else 54; I = 6
        def edge(a):
            return Rr * (1 + .10 * math.sin(a * 2 + sd) + .07 * math.sin(a * 5 + sd * 2)) * (1 - .13 * (.5 + .5 * math.cos(a * J / 3)) - .05 * math.sin(a * 11 + sd))
        def pt(i, j, side):
            a = 2 * PI * j / J; t = i / I; r = (Rr * .16 + (edge(a) - Rr * .16) * t); d = V((math.cos(a) * r, 0, math.sin(a) * r))
            bowl = .34 * t ** 2 * Rr / 3.9 + .10 * math.sin(a * 3 + sd) * t; th = .20 * (1 - t) + .05
            q = V((cx + d.x, cy + bowl + tilt * d.x + (0 if side else -th - .45 * (1 - t) ** 2), cz + d.z)); q.y += (.05 * noise.noise(q * 2.6) if side else .05 * math.cos(a * J / 6) * t)
            return q
        top = [[pt(i, j, 1) for j in range(J)] for i in range(I + 1)]; bot = [[pt(i, j, 0) for j in range(J)] for i in range(I + 1)]
        surf(n, top + bot[::-1], CORAL, cv=True, capa=True, smooth=45, flip='out')
        for _ in range(int(120 * (Rr / 3.9) ** 2)):  # upright branchlets
            a = random.uniform(0, 6.283); t = random.uniform(.12, .97) ** .6; j = int(a / 6.283 * J) % J; p = pt(t * I, j, 1); h = random.uniform(.16, .40)
            n.cyl(p - V((0, .03, 0)), p + V((random.uniform(-.06, .06), h, random.uniform(-.06, .06))), .075, CORALP, r2=.035, n=4, smooth=80)
    def rim(P, N):
        return .85 * ss(.72, .98, np.minimum(1, np.minimum(np.hypot(P[:, 0] - .2, P[:, 2]) / 3.9 + (P[:, 1] < 3.6), np.minimum(np.hypot(P[:, 0] + 1.1, P[:, 2] - .9) / 2.6 + (P[:, 1] < 2.8) + (P[:, 1] > 3.55), np.hypot(P[:, 0] - 1.5, P[:, 2] + .8) / 2.0 + (P[:, 1] > 2.85))))) * (P[:, 1] > 1.9)
    paintover(n, k0, (CORALD, lambda P, N: .75 * ss(.1, -.6, N[:, 1])), (CORALP, rim))


def coral_tree(n):
    random.seed(11); k0 = len(n.parts); tips = []
    def grow(p, d, L, r, lv):
        pts = [p]; c = V(p); q = V(d)
        for i in range(3):
            q = (q + V((random.uniform(-1, 1), random.uniform(-.2, .7), random.uniform(-1, 1))) * .20).normalized(); c = c + q * (L / 3); pts.append(c)
        e = r * (.60 if lv < 3 else .45); stem(n, pts, [r, r * .88, r * .74, e], CORAL, m=7 if lv < 1 else 5 if lv < 3 else 4, res=2 if lv < 2 else 1, shape=lambda t, a: 1 + .05 * math.sin(a * 3 + t * 9))
        if lv >= 3 or L < .5:
            tips.append(tuple(c)); return
        k = 3 if lv < 2 else 2
        a0 = random.uniform(0, 6.28); s = q.orthogonal().normalized(); w = q.cross(s)
        for i in range(k):
            a = a0 + i * 2 * PI / k + random.uniform(-.3, .3); f = random.uniform(.45, .8)
            grow(c, (q + (s * math.cos(a) + w * math.sin(a)) * f + V((0, .28, 0))).normalized(), L * random.uniform(.68, .90), e, lv + 1)
        if lv < 2:  # side spur
            a = random.uniform(0, 6.28); g = pts[2]; dd = (q * .5 + (s * math.cos(a) + w * math.sin(a))).normalized(); stem(n, [g, g + dd * L * .22, g + (dd + V((0, .5, 0))).normalized() * L * .45], [e * .75, e * .6, e * .35], CORAL, m=5, res=2); tips.append(tuple(g + (dd + V((0, .5, 0))).normalized() * L * .45))
    for i in range(5):
        a = i * 2 * PI / 5 + random.uniform(-.3, .3); f = random.uniform(.35, .85)
        grow((math.cos(a) * .28, -.5, math.sin(a) * .28), (math.cos(a) * f, 1, math.sin(a) * f), random.uniform(2.0, 2.5), .34, 0)
    n.ball((0, -.15, 0), (.95, .5, .95), CORALD, sub=2, jitter=.2, jscale=1.8)
    T = np.array(tips); td = lambda P: np.concatenate([np.linalg.norm(p[:, None] - T[None], axis=2).min(1) for p in np.array_split(P, max(1, len(P) // 4000))])
    paintover(n, k0, (CORALD, lambda P, N: .8 * ss(1.6, 0, P[:, 1])), (CORALP, lambda P, N: .8 * ss(.75, .30, td(P))), (TIPS, lambda P, N: ss(.34, .10, td(P))))


def coral_tube(n):
    random.seed(8); k0 = len(n.parts)
    spots = [(0, 0, 4.6, .48), (.75, .25, 3.7, .42), (-.7, .35, 3.9, .44), (.15, -.8, 3.3, .40), (-.35, 1.0, 2.7, .37), (1.15, -.55, 2.6, .36), (-1.2, -.35, 2.9, .38), (1.35, .75, 1.9, .32), (-1.45, .75, 1.7, .30), (.6, 1.35, 1.6, .29), (-.75, -1.2, 2.0, .32), (.75, -1.5, 1.3, .27), (-1.9, .05, 1.1, .24), (1.95, .0, 1.0, .25)]
    for x, z, h, r in spots:
        lean = V((x * .30 + random.uniform(-.2, .2), 0, z * .30 + random.uniform(-.2, .2))); ph = random.uniform(0, 6)
        mouth(n, [(x * .55, -.5, z * .55), V((x * .8, h * .35, z * .8)) + lean * .2, V((x, h * .7, z)) + lean * .5, V((x, h, z)) + lean], [r * .75, r * .95, r * 1.12, r], CORAL, CORALD, wall=.24, depth=.35, m=16, res=3, shape=lambda t, a, p=ph: 1 + .10 * math.sin(a * 8 + p) * (1 - .5 * t) + .05 * math.sin(t * 34 + p), flare=1.10)
    for i in range(10):
        a = random.uniform(0, 6.28); n.ball((math.cos(a) * 1.5, .05, math.sin(a) * 1.5), (.5, .35, .45), CORALD, sub=1, jitter=.12, jscale=3)
    H = lambda P: P[:, 1]
    paintover(n, k0, (CORALD, lambda P, N: .7 * ss(1.3, 0, H(P))), (CORALP, lambda P, N: .45 * ss(.52, .72, fbm(P, 1.6, 5)) * ss(.5, 1.5, H(P))), (ALGAP, lambda P, N: .5 * ss(.60, .75, fbm(P, .8, 9)) * ss(2.2, .4, H(P))))


def coral_brain(n):
    I, J = 30, 104; g = []; k0 = len(n.parts)
    for i in range(I):
        t = i / (I - 1); el = -.32 + (PI / 2 + .32) * t * .985; row = []
        for j in range(J):
            a = 2 * PI * j / J; d = V((math.cos(el) * math.cos(a), math.sin(el), math.cos(el) * math.sin(a))); row.append(d)
        g.append(row)
    D = np.array(g); w = fbm(D, 1.7, 2, 2); gro = np.abs(np.sin(w * 36 + 2.2 * fn(D, 3.1, 7)))
    r = 1 + .16 * (fbm(D, .9, 4, 2) - .5) - .10 * (1 - gro) ** 1.5
    P = D * r[..., None] * np.array([2.45, 1.95, 2.3])
    surf(n, [[V(p) for p in row] for row in P], CORAL, cv=True, capb=True, smooth=80, flip=True)
    rr = lambda P: np.linalg.norm(P / np.array([2.45, 1.95, 2.3]), axis=1); q = lambda P: P / np.array([2.45, 1.95, 2.3]) / rr(P)[:, None]
    gr = lambda P: np.abs(np.sin(fbm(q(P), 1.7, 2, 2) * 36 + 2.2 * fn(q(P), 3.1, 7)))
    paintover(n, k0, (CORALD, lambda P, N: .92 * ss(.55, .1, gr(P))), (CORALP, lambda P, N: .5 * ss(.8, 1, gr(P))), (LIMED, lambda P, N: .7 * ss(.3, -.4, P[:, 1])))


def anemone(n):
    random.seed(2); k0 = len(n.parts); ends = []
    stem(n, [(0, -.4, 0), (0, .15, 0), (0, .55, 0), (0, .74, 0)], [.62, .42, .50, .66], CORALD, m=18, res=3, shape=lambda t, a: 1 + .08 * math.sin(a * 9))
    for i in range(84):
        f = math.sqrt((i + .5) / 84); a = i * 2.39996; o = V((math.cos(a) * f * .60, .70 + .10 * (1 - f), math.sin(a) * f * .60)); d = V((math.cos(a) * (.2 + f * .95), 1.25 - f * .85, math.sin(a) * (.2 + f * .95))).normalized(); L = random.uniform(.60, .98)
        s = V((random.uniform(-1, 1), 0, random.uniform(-1, 1))) * .22; e = o + d * L + V((0, .10 - .22 * f, 0)) + s; ends.append(tuple(e))
        stem(n, [o, o + d * L * .45 + s * .3, o + d * L * .8 - s * .4, e], [.066, .050, .030, .046], CORAL, m=3, res=2)
    E = np.array(ends); td = lambda P: np.concatenate([np.linalg.norm(p[:, None] - E[None], axis=2).min(1) for p in np.array_split(P, max(1, len(P) // 4000))])
    paintover(n, k0, (CORALP, lambda P, N: .7 * ss(.42, .2, td(P)) * (P[:, 1] > .72)), (CYAN, lambda P, N: ss(.17, .04, td(P))))


def clam(n):
    k0 = len(n.parts); I, J = 11, 61
    def valve(sgn, inner):
        g = []
        for i in range(I):
            v = i / (I - 1); row = []
            for j in range(J):
                u = j / (J - 1) * 2 - 1; fold = math.cos(u * PI * 4.5 + (0 if sgn > 0 else PI)); a = u * 1.28; r = v * (1.62 - .22 * u * u)
                bow = math.sin(v * PI * .55) * .78; op = .62 * v + .06; splay = .62 * v ** 1.3; lift = fold * .20 * v ** 1.6
                y = -.30 + r * math.cos(a) * 1.08; x = r * math.sin(a) * 1.18; z = sgn * (splay + bow * (1 - .55 * abs(u) ** 2.2) * .95 + .16 * op + lift * .8 - (.5 * v ** 5) * .7)
                row.append(V((x, y, z - sgn * (.09 if inner else 0) * (1 - v * .6))))
            g.append(row)
        return g
    for sgn in (1, -1):
        surf(n, valve(sgn, 0), SHELL, smooth=55, flip=sgn < 0); surf(n, valve(sgn, 1), NACRE, smooth=55, flip=sgn > 0)
    paintover(n, k0, (SHELLB, lambda P, N: .40 * ss(.45, .75, .5 + .5 * np.sin(np.hypot(P[:, 0], P[:, 1]) * 17))), (LIMED, lambda P, N: .7 * ss(.7, .0, P[:, 1])))
    k1 = len(n.parts)
    for sgn in (1, -1):  # frilled mantle along the lips
        g = valve(sgn, 1); lip = g[-1]; a = []
        for r, (dz, dy) in enumerate(((0, -.04), (.13, .05), (.25, .0), (.36, -.16))):
            a.append([p + V((0, dy + .055 * math.sin(j * 1.3 + r), -sgn * (dz + .05 * math.cos(j * .9 + r * 2)))) for j, p in enumerate(lip)])
        surf(n, a, CYAN, smooth=70, flip=sgn < 0); surf(n, a, VIOLET, smooth=70, flip=sgn > 0)
    paintover(n, k1, (Mat(0x123a6a, .3), lambda P, N: .75 * ss(.45, .7, fn(P, 6, 1))))
    k2 = len(n.parts); surf(n, [[V((u * 1.02, .40 + .07 * math.sin(u * 9 + w * 2) - .30 * u * u - .16 * w * w, w * .50 * (1 - u * u * .75))) for w in (-1, -.66, -.33, 0, .33, .66, 1)] for u in np.linspace(-1, 1, 19)], JELLD, smooth=80, flip=lambda c: V((c.x, -3, c.z))); paintover(n, k2, (VIOLET, lambda P, N: .9 * ss(.52, .72, fn(P, 7, 3))))
    n.ball((0, .66, 0), .30, Mat(0xfff2e6, .12, .1, emis=.35), sub=3)


def kelp(n):
    """Kelp turned to leather as the water left, still leaning with the last current (towards +X)."""
    random.seed(14); st = Mat(0x6d7a42, .8, paint=.5); bl = Mat(0xa9b45c, .6, paint=1); bd = Mat(0x5f7038, .75, paint=.7)
    for s in range(4):
        a = s * 1.7; x, z = math.cos(a) * .9, math.sin(a) * .9; H = (15.0, 12.5, 10, 13.6)[s]; ph = random.uniform(0, 6)
        f = lambda t: V((x * (1 + t * .8) + math.sin(t * 5 + ph) * .5 * t + 2.6 * t ** 2.2, -1 + (H + 1) * t - .8 * t ** 4, z * (1 + t * 1.3) + math.cos(t * 4 + ph) * .7 * t))
        stem(n, [f(i / 7) for i in range(8)], [.34, .20, .17, .15, .13, .11, .08, .04], st, m=6, res=2); n.ball((x, 0, z), (.55, .4, .55), bd, sub=1, jitter=.2, jscale=3)
        for i in range(13):
            t = .16 + .83 * i / 12; p = f(t); b = i * 2.4 + ph; d = (V((math.cos(b), .30, math.sin(b))) + V((.55, 0, 0))).normalized(); L = (2.7 + 2.9 * math.sin(PI * min(1, t * 1.02)) ** .7) * random.uniform(.85, 1.15); w = V((-d.z, 0, d.x)).normalized()
            n.ball(p + d * .22, (.17, .22, .17), st, sub=1, smooth=80); g = []
            for q in range(7):
                v = q / 6; c = p + d * (.25 + L * v * (1 - .22 * v)) + V((0, .35 * v - 2.6 * v * v * L / 4, 0)); hw = .50 * math.sin(PI * (.07 + .90 * v)) ** .65; r = .16 * math.sin(v * 15 + i) * (v > .1)
                g.append([c - w * hw + V((0, r, 0)), c - w * hw * .5 + V((0, .10, 0)), c + V((0, .02, 0)), c + w * hw * .5 + V((0, .10, 0)), c + w * hw - V((0, r, 0))])
            surf(n, g, bl if i % 3 else bd, smooth=80); surf(n, g, bd, smooth=80, flip=True)


def tubeworms(n):
    random.seed(5); W = Mat(0xe6e2d8, .55); W2 = Mat(0x9d998c, .8); S = Mat(0xd8202a, .55, emis=.30); S2 = Mat(0x7a0a18, .7, emis=.12)
    for i in range(13):
        f = math.sqrt(i / 13); a = i * 2.4; x, z = math.cos(a) * f * 1.1, math.sin(a) * f * 1.1; H = 3.0 - 1.7 * f + random.uniform(-.3, .35); r = random.uniform(.10, .145); l = V((x * .45 + random.uniform(-.15, .15), 0, z * .45 + random.uniform(-.15, .15)))
        k = len(n.parts); top = V((x, H, z)) + l
        stem(n, [(x * .7, -.4, z * .7), V((x, H * .4, z)) + l * .1 + V((random.uniform(-.14, .14), 0, random.uniform(-.14, .14))), V((x, H * .75, z)) + l * .5, top], [r * .85, r, r, r * 1.12], W, m=7, res=3, shape=lambda t, b: 1 + .09 * math.sin(t * 60))
        paintover(n, k, (W2, lambda P, N: .8 * ss(.8, 0, P[:, 1]) + .35 * ss(.55, .7, fn(P, 4, i))))
        d = (l * .5 + V((0, 1, 0))).normalized(); q = d.orthogonal().normalized(); w = d.cross(q); k = len(n.parts)
        stem(n, [top - d * .05, top + d * .12, top + d * .20], [r * .95, r * 1.2, r * .5], S2, m=8, res=1)
        for lay, (K, L, sp) in enumerate(((9, .98, .62), (5, .84, .22))):  # feathery plume: two whorls of curling barbs
            for j in range(K):
                b = 2 * PI * (j + .5 * lay) / K + i; o = q * math.cos(b) + w * math.sin(b); t2 = d.cross(o); g = []
                for u in range(4):
                    v = u / 3; c = top + d * (.05 + L * (v - .30 * v ** 3 * (1 - lay))) + o * (r * .6 + L * sp * v ** 1.6); hw = .15 * math.sin(PI * (.16 + .80 * v)) ** .8; g.append([c - t2 * hw - o * .03, c + o * .02, c + t2 * hw - o * .03])
                surf(n, g, S, smooth=80); surf(n, g, S, smooth=80, flip=True)
        paintover(n, k, (S2, lambda P, N, c=top, d=d: .8 * ss(.40, .05, (P - np.array(c)) @ np.array(d))), (Mat(0xff8a78, .5, emis=.4), lambda P, N, c=top, d=d: .7 * ss(.60, .85, (P - np.array(c)) @ np.array(d))))


# ───────── shells ─────────
def ammonite(n):
    """Fossil spiral, 11 m, facing along the road."""
    T, M = 230, 22; turns = 3.6; k0 = len(n.parts); g = []; b = math.log(2.15) / (2 * PI)
    for i in range(T + 1):
        th = turns * 2 * PI * i / T; R = 4.15 * math.exp(b * (th - turns * 2 * PI)); r = R * .46; rib = 1 + .075 * abs(math.sin(th * 13)) ** .5 - .03; ph = th - 1.05; c = V((math.cos(ph) * R, math.sin(ph) * R + 5.35, 0)); o = V((math.cos(ph), math.sin(ph), 0)); row = []
        for j in range(M):
            a = 2 * PI * j / M; ca, sa = math.cos(a), math.sin(a); k = r * (rib if ca > -.6 else 1) * (1 + .10 * max(0, ca) ** 6 * (1 + .6 * math.sin(th * 26)))
            row.append(c + o * (ca * k * 1.02) + V((0, 0, sa * k * .80)))
        g.append(row)
    surf(n, g, LIME, cv=True, capa=True, smooth=40, flip='out'); n.ball((0, 5.35, 0), (.42, .42, .5), LIMED, sub=2)
    c, end = sum(g[-1], V()) / M, g[-1]; dn = (sum(g[-1], V()) - sum(g[-4], V())).normalized()
    inn = [[c + (p - c) * k - dn * d for p in end] for k, d in ((1, 0), (1.05, -.18), (.90, -.10), (.80, .5), (.55, 1.4), (.2, 2.0))]
    k1 = len(n.parts); surf(n, inn, NACRE, cv=True, capb=True, smooth=60, flip='in'); paintover(n, k1, (Mat(0x40322c, .8), lambda P, N: ss(.4, 1.6, -((P - np.array(c)) @ np.array(dn)))))
    th = lambda P: np.arctan2(P[:, 1] - 5.35, P[:, 0])
    paintover(n, k0, (LIMED, lambda P, N: .6 * ss(.45, .7, fbm(P, .5, 3))), (OCHRE, lambda P, N: .35 * ss(.5, .75, fbm(P, .22, 8))), (NACRE, lambda P, N: .85 * ss(.62, .68, fbm(P, .30, 21)) * ss(3.2, 4.4, P[:, 1])), (ALGA, lambda P, N: .55 * ss(2.4, .2, P[:, 1] + 2 * fn(P, .8))))
    random.seed(3)
    for i in range(16):
        a = random.uniform(0, 6.28); n.ball((math.cos(a) * 3.2, .05, math.sin(a) * 1.7), (random.uniform(.4, 1.0), random.uniform(.3, .6), random.uniform(.4, .9)), LIMED, sub=2, jitter=.25, jscale=1.4)


def conch(n):
    """A 16 m whelk people moved into. The mouth of the shell (towards +X) is the front door."""
    k0 = len(n.parts); T, M = 300, 13; turns = 11.0; g = []
    q = .845  # shrink per turn
    for i in range(T + 1):
        th = 2 * PI * turns * i / T; u = i / T; sc = q ** (th / (2 * PI)); R = 3.5 * sc; y = 15.8 - 13.6 * sc; row = []; nod = .5 + .5 * math.cos(th * 9)
        for j in range(M):
            t = j / (M - 1)  # profile of one whorl: seam (top) → shoulder → belly → next seam
            pr = [(0.58, 2.55), (.80, 2.35), (1.02, 1.95), (1.10, 1.5), (1.08, 1.0), (1.02, .45), (.94, -.1), (.84, -.5)]
            f = t * (len(pr) - 1); a = min(int(f), len(pr) - 2); f -= a; rr = pr[a][0] * (1 - f) + pr[a + 1][0] * f; yy = pr[a][1] * (1 - f) + pr[a + 1][1] * f
            rr += .13 * nod ** 3 * math.exp(-((t - .33) / .12) ** 2) + .018 * math.cos(t * 60)
            d = V((math.cos(-th), 0, math.sin(-th))); row.append(d * (R * rr) + V((0, y + yy * sc - .55, 0)))
        g.append(row)
    surf(n, g, SHELL, smooth=45, flip=lambda c: V((0, c.y, 0)))
    n.lathe([(.42, -.7), (.34, 0), (.18, .6), (.0, 1.4)], (0, 14.0, 0), SHELL, n=12)
    paintover(n, k0, (SHELLB, lambda P, N: .6 * ss(.60, .66, fn(np.stack([np.arctan2(P[:, 2], P[:, 0]) * 2.2, P[:, 1] * 2.6, P[:, 0] * 0], 1), 1.0, 4))), (VERM, lambda P, N: .25 * ss(9, 15, P[:, 1])), (LIMED, lambda P, N: .75 * ss(1.4, 0, P[:, 1] + 1.0 * fn(P, .9))))
    # base body whorl closes to the ground
    k1 = len(n.parts); surf(n, [[V((math.cos(a) * r * (1 + .02 * math.sin(a * 18)), y, math.sin(a) * r)) for a in (2 * PI * j / 40 for j in range(40))] for r, y in ((2.7, 5.2), (3.45, 4.2), (3.95, 3.0), (4.05, 1.8), (3.75, .6), (3.3, -.8))], SHELL, cv=True, smooth=60, flip=lambda c: V((0, c.y, 0))); paintover(n, k1, (LIMED, lambda P, N: .8 * ss(1.6, .2, P[:, 1])))
    # flared lip = porch
    lip = []
    for r, ex in ((1.0, 2.9), (1.18, 3.7), (1.38, 4.5), (1.62, 5.1), (1.72, 5.25)):
        lip.append([V((ex + .5 * abs(math.sin(a)) * (r - 1) - .10 * math.cos(a * 9), 1.55 + math.cos(a) * 1.85 * r * (1.1 if math.cos(a) > 0 else .85), math.sin(a) * 1.45 * r)) for a in (2 * PI * j / 44 for j in range(44))])
    k2 = len(n.parts); surf(n, lip, SHELL, cv=True, smooth=60); surf(n, [[p - V((.10, 0, 0)) + (V((p.x, 1.55, 0)) - p) * .05 for p in r] for r in lip], Mat(0xf0a890, .3, .1), cv=True, smooth=60, flip=True); surf(n, [lip[-1], [p - V((.10, 0, 0)) + (V((p.x, 1.55, 0)) - p) * .05 for p in lip[-1]]], CORALP, cv=True)
    n.lathe([(1.35, 0), (1.35, .1), (0, .1)], (3.15, 1.5, 0), PLANKD, axis=(1, 0, 0), n=26); n.box((.12, 2.0, 1.05), (3.34, 1.0, 0), Mat(0x2f6f72, .6, edge=.5, edgecol=0xb9ae90), bevel=.03); port(n, (3.40, 1.45, 0), (1, 0, 0), .20, bolts=0)
    for i in range(3):
        n.box((.6, .16, 2.2 - .2 * i), (4.4 + .5 * i, .42 - .17 * i, 0), PLANK, bevel=.03)
    lantern(n, (4.6, 2.9, 0), .22, hang=.35)
    for th, wh, r in ((.75, 0, .42), (-.75, 0, .42), (0.05, 1, .40), (1.15, 1, .34), (-1.05, 1, .34), (.55, 2, .30), (-.5, 2, .30), (2.4, 1, .34), (2.0, 0, .4), (0.1, 3, .25), (-2.2, 1, .34), (.6, 4, .2)):  # round windows on the bellies of the whorls
        y = (3.6, 6.1, 8.2, 10.0, 11.4)[wh]; best = max((p for row in g for p in row if abs(p.y - y) < .30 and abs(((math.atan2(p.z, p.x) - th + PI) % (2 * PI)) - PI) < .10), key=lambda p: math.hypot(p.x, p.z), default=None)
        if best:
            port(n, best, (best.x, .8, best.z), r, bolts=0, m=16, deep=.16)


def jelly(n):
    k0 = len(n.parts); K = 16; J = 64; O = []
    prof = [(.35, 2.55), (1.2, 2.42), (2.1, 2.0), (2.85, 1.3), (3.30, .45), (3.45, -.35), (3.30, -.95), (3.42, -1.35)]
    for i, (r, y) in enumerate(prof):
        O.append([V((math.cos(a) * r * (1 + .035 * math.cos(a * K) * min(1, i / 3)), y + (.30 * abs(math.cos(a * K / 2)) - .16 if i == 7 else (.10 * abs(math.cos(a * K / 2)) if i == 6 else 0)), math.sin(a) * r * (1 + .035 * math.cos(a * K) * min(1, i / 3)))) for a in (2 * PI * j / J for j in range(J))])
    surf(n, O, JELL, cv=True, capa=V((0, 2.6, 0)), smooth=80, flip=True)
    ins = [[V((p.x * .93, p.y - .10 - .25 * (i < 5), p.z * .93)) for p in O[i]] for i in range(7, 1, -1)]
    surf(n, [O[-1]] + ins, JELLD, cv=True, capb=True, smooth=80, flip=True)
    ang = lambda P: np.arctan2(P[:, 2], P[:, 0]); rad = lambda P: np.hypot(P[:, 0], P[:, 2])
    paintover(n, k0, (JELLD, lambda P, N: .6 * ss(2.8, .5, rad(P)) * (P[:, 1] > 0)), (VIOLET, lambda P, N: .8 * ss(.86, .98, np.cos(ang(P) * K)) * ss(.4, 1.2, rad(P))), (CYAN, lambda P, N: ss(-.75, -1.25, P[:, 1])))
    n.ball((0, 1.0, 0), (1.25, .8, 1.25), VIOLET, sub=2, jitter=.25, jscale=1.5)
    for i in range(4):  # four-leafed glow under the crown
        a = i * PI / 2 + .4; n.torus((math.cos(a) * .95, 1.95, math.sin(a) * .95), .48, .10, CYAN, axis=(math.cos(a) * .4, 1, math.sin(a) * .4), n=16, m=5)
    random.seed(8)
    for i in range(5):  # ruffled oral arms
        a = i * 2 * PI / 5; g = []; L = 6.0 + (i % 2) * 1.2
        for s in range(20):
            t = s / 19; c = V((math.cos(a) * (.5 + .55 * t) + .3 * math.sin(t * 6 + i), .6 - L * t, math.sin(a) * (.5 + .55 * t) + .3 * math.cos(t * 5 + i))); w = .52 * (1 - t) ** .6 + .05; tw = a + t * 5
            g.append([c + V((math.cos(tw) * w * u, .13 * math.sin(s * 2.1 + u * 3), math.sin(tw) * w * u + .16 * math.sin(s * 1.9) * u)) for u in (-1, -.35, .35, 1)])
        k = len(n.parts); surf(n, g, JELL, smooth=80); surf(n, g, JELLD, smooth=80, flip=True); paintover(n, k, (VIOLET, lambda P, N: .6 * ss(-1, -5.5, P[:, 1])))
    for i in range(24):
        a = 2 * PI * (i + .5) / 24; L = random.uniform(6.2, 9.0); p = random.uniform(0, 6); k = len(n.parts)
        stem(n, [(math.cos(a) * 3.3, -1.0, math.sin(a) * 3.3)] + [(math.cos(a) * (3.3 - .5 * t) + .35 * math.sin(t * 7 + p) * t, -1.1 - L * t, math.sin(a) * (3.3 - .5 * t) + .35 * math.cos(t * 6 + p) * t) for t in (.2, .4, .6, .8, 1)], [.075, .06, .05, .045, .035, .02], JELL, m=3, res=2)
        paintover(n, k, (CYAN, lambda P, N: ss(.35, .8, np.sin(P[:, 1] * 3.2 + i)) * .9))


# ───────── bones ─────────
def bones(n, k0, dirt=.6):
    paintover(n, k0, (BONE2, lambda P, N: dirt * ss(.48, .68, fbm(P, .8, 3))), (BONE2, lambda P, N: .75 * ss(1.1, -.2, P[:, 1])), (ALGA, lambda P, N: .30 * ss(.58, .72, fbm(P, .45, 12))))


def vert_(n, c, d, r, wing=1.0, up=None, m=10):
    """One vertebra: waisted drum, neural spine, two side processes."""
    c, d = V(c), V(d).normalized(); u = V(up or (0, 1, 0)); u = (u - d * u.dot(d)).normalized(); s = u.cross(d)
    surf(n, rings([c - d * r * .75, c - d * r * .62, c, c + d * r * .62, c + d * r * .75], [r * .82, r, r * .74, r, r * .82], m), BONE1, cv=True, capa=True, capb=True, smooth=45)
    stem(n, [c + u * r * .6, c + u * r * 1.6 - d * r * .3, c + u * r * (1.6 + 1.3 * wing) - d * r * .8], [r * .42, r * .30, r * .22], BONE1, m=6, res=2, flat=(.45, 1.2), up=tuple(d))
    for q in (-1, 1):
        stem(n, [c + s * q * r * .6, c + s * q * r * (1.3 + .6 * wing) + u * r * .1, c + s * q * r * (1.5 + 1.3 * wing) - u * r * .15], [r * .40, r * .26, r * .20], BONE1, m=5, res=2, flat=(1.2, .5))


def whale(n):
    """Skeleton you ride through: same passage as the old `ribs`; skull ahead on the left, tail trailing off to the right."""
    k0 = len(n.parts)
    for i in range(11):
        z = i * 3.0; s = math.sin(PI * (i + 1.4) / 13) ** .7
        for sx in (-1, 1):
            j = .25 * math.sin(i * 2.3 + sx)
            stem(n, [(sx * .4, 8.7 * s + .5, z - .3), (sx * 2.2 * s, 9.0 * s + .1, z - .1), (sx * 5.0 * s, 7.7 * s, z + .2 + j), (sx * 7.25 * s, 4.9 * s, z + .5 + j), (sx * 7.55 * s, 2.2 * s, z + .5), (sx * 6.9 * s, -.9, z + .3)], [.30 * s + .10, .36 * s + .08, .34 * s + .08, .29 * s + .07, .25 * s + .06, .16], BONE1, m=12, res=5, flat=(1.30, .78), up=(0, 0, 1), shape=lambda t, a: 1 + .10 * math.sin(a * 2 + t * 4))
        vert_(n, (0, 8.7 * s + .55, z), (0, .06 * math.cos(i), 1), .78 * s + .1, wing=1.0 * s)
    p = V((-1.2, 4.4, -2.6)); h = V((-.35, -.42, -.84)).normalized()  # tail falls to the right and snakes away
    for i in range(12):
        r = .62 * (1 - i / 15); vert_(n, p, h, r, wing=.9 - .06 * i, m=8); p = p + h * (r * 2.05 + .12); h = (h + V((-.13 if i < 6 else .16, (.45 * (.35 - p.y) if p.y < 1.8 else -.18), 0))).normalized(); p.y = max(p.y, r * .75)
    # skull: 13 m, lying beside the road on the left, nose pointing away
    n.xf = Matrix.Translation((14.5, .1, 37.0)) @ Matrix.Rotation(.42, 4, 'Y') @ Matrix.Rotation(-.16, 4, 'Z')
    secs = [(-1.6, 2.3, .55, .5), (-1.1, 2.3, 1.7, 1.35), (0, 2.35, 2.45, 1.75), (1.1, 2.55, 2.75, 1.62), (2.2, 2.75, 2.15, 1.22), (3.4, 2.95, 1.75, .92), (5.5, 3.15, 1.35, .66), (8.0, 3.0, .98, .47), (10.4, 2.35, .62, .34), (12.4, 1.45, .28, .20), (13.0, 1.15, .08, .08)]
    C, Wd, Hh = zip(*[((0, y, z), w, h) for z, y, w, h in secs]); Cs, Ws = curve(C, Wd, 3); _, Hs = curve(C, Hh, 3); g = []
    for i, c in enumerate(Cs):
        row = []
        for j in range(26):
            a = 2 * PI * j / 26; x, y = math.cos(a), math.sin(a); k = 1 - .20 * max(0, y) * (1 - abs(x)) ** 1.5 * (c.z > 2.5) - .10 * math.exp(-((x / .16) ** 2)) * (y > 0) * (c.z > .8)
            q = V((c.x + x * Ws[i] * k, c.y + y * Hs[i] * k, c.z))
            e = math.exp(-(((abs(q.x) - 2.15) / .75) ** 2 + ((q.y - 2.1) / .55) ** 2 + ((q.z - 1.75) / .62) ** 2)); q.x -= math.copysign(1.15 * e, q.x)  # eye sockets
            b = math.exp(-((q.x / .55) ** 2 + ((q.z - 2.9) / .85) ** 2)) * (y > .2); q.y -= .75 * b  # blowhole
            row.append(q)
        g.append(row)
    surf(n, g, BONE1, cv=True, capa=True, capb=True, smooth=55)
    for sx in (-1, 1):
        stem(n, [(sx * 2.2, 2.5, 2.6), (sx * 3.05, 2.35, 1.9), (sx * 2.95, 2.0, .9), (sx * 2.4, 2.1, .1)], [.34, .30, .34, .5], BONE1, m=8, res=3)
        stem(n, [(sx * 2.3, 1.7, .3), (sx * 3.2, 1.1, 1.6), (sx * 3.4, .75, 4.5), (sx * 2.7, .55, 8.0), (sx * 1.3, .45, 11.2), (sx * .25, .5, 12.6)], [.62, .60, .52, .44, .34, .18], BONE1, m=10, res=4, flat=(.72, 1.25))  # jaw bows
    for i in range(26):  # a comb of baleen still hangs from the palate
        for sx in (-1, 1):
            z = 3.4 + i * .30; w = 1.62 - .115 * (z - 3.4); y = 2.55 + .15 * math.sin((z - 3) * .4); L = 1.25 * math.sin(PI * (i + 3) / 32) + .1
            if (i * 7 + (sx > 0) * 3) % 9 > 1:
                n.poly([(sx * w, y, z), (sx * (w - .55), y, z + .03), (sx * (w - .30), y - L, z + .08), (sx * w, y, z + .06), (sx * (w - .55), y, z + .09), (sx * (w - .30), y - L, z + .10)], [(0, 1, 2), (5, 4, 3), (0, 2, 5, 3), (2, 1, 4, 5)], Mat(0x4b4636, .85), smooth=0)
    n.xf = Matrix.Identity(4); bones(n, k0)


def angler(n):
    """Dried-out anglerfish, 18 m. Mouth towards -Z (oncoming riders), lure over the road side."""
    k0 = len(n.parts); random.seed(12); SK = Mat(0x5b5560, .7); SKL = Mat(0x9a8f92, .75)
    secs = [(-5.2, 5.4, 3.7, 3.5), (-3.6, 5.3, 4.6, 4.5), (-1.2, 5.2, 4.9, 4.85), (1.6, 5.0, 4.4, 4.5), (4.4, 4.5, 3.2, 3.5), (6.8, 3.9, 1.9, 2.4), (8.8, 3.5, .95, 1.5), (10.2, 3.4, .5, 1.1)]
    C, Wd, Hh = zip(*[((0, y, z), w, h) for z, y, w, h in secs]); Cs, Ws = curve(C, Wd, 4); _, Hs = curve(C, Hh, 4); g = []; M = 44
    for i, c in enumerate(Cs):
        row = []
        for j in range(M):
            a = 2 * PI * j / M; x, y = math.cos(a), math.sin(a); rib = .055 * math.sin(c.z * 4.2 + y * 1.5) * ss(-1.0, 1.5, c.z); q = V((c.x + x * Ws[i] * (1 + rib), c.y + y * Hs[i] * (1 + rib), c.z)); q += noise.noise_vector(q * .5) * .35
            if c.z < -2.8:
                gap = (1 - abs(y) ** 1.1) * (-(c.z + 2.8)) * 1.25; q.z += gap * .9 if abs(y) < .92 else 0; q.y += (.35 if y > 0 else -.25) * (-(c.z + 2.8))
            e = math.exp(-(((abs(q.x) - 3.7) / 1.1) ** 2 + ((q.y - 7.7) / .8) ** 2 + ((q.z + 1.8) / .9) ** 2)); q.x -= math.copysign(1.5 * e, q.x)
            row.append(q)
        g.append(row)
    surf(n, g, SK, cv=True, capb=True, smooth=60)
    surf(n, [[c.lerp(sum(r, V()) / M, k) + V((0, 0, d)) for c in r] for k, d, r in ((0, 0, g[0]), (.10, .35, g[0]), (.22, 2.0, g[0]), (.5, 4.5, g[0]))], Mat(0x3a1f2c, .6), cv=True, capb=True, smooth=60, flip=True)
    paintover(n, k0, (SKL, lambda P, N: .55 * ss(.45, .7, fbm(P, .5, 6))), (BONE2, lambda P, N: .45 * ss(2.4, .2, P[:, 1])), (SKL, lambda P, N: .6 * ss(.4, .8, np.sin(P[:, 2] * 4.2 + (P[:, 1] - 5) * .33)) * ss(0, 2, P[:, 2])))
    k1 = len(n.parts)
    for j in range(M):  # needle teeth, long and uneven
        for up in (0,):
            p = g[0][j]; y = math.sin(2 * PI * j / M); L = random.uniform(.9, 2.3) * (.45 + .55 * abs(y)); 
            if j % 2 == 0 or random.random() < .5:
                d = V((-p.x * .10, -1 if y > 0 else 1, -.38 + random.uniform(-.15, .15))).normalized(); stem(n, [p + V((0, .15 if y > 0 else -.15, .1)), p + d * L * .55 + V((0, 0, -.10)), p + d * L + V((0, 0, .15))], [.17, .11, .015], Mat(0xf0ead8, .25), m=5, res=2)
    for sx in (-1, 1):  # eyes, pectoral fins
        n.ball((sx * 3.15, 7.75, -1.9), .72, Mat(0x0a0f16, .08, .2), sub=3); n.torus((sx * 3.45, 7.75, -1.95), .78, .20, SK, axis=(sx, .1, -.3), n=20, m=7)
        fin(n, (sx * 4.3, 3.6, 1.0), (sx * .9, -.25, .55), (0, .9, .3), 3.4, 2.4, 9, SKL, SK)
    fin(n, (0, 3.4, 9.8), (0, .05, 1), (0, 1, 0), 4.6, 5.6, 11, SKL, SK, sym=True); fin(n, (0, 8.6, 3.6), (0, .85, .6), (0, .2, 1), 2.6, 3.2, 7, SKL, SK)
    stem(n, [(0, 9.4, -2.4), (0, 11.6, -3.6), (0, 13.6, -5.8), (.2, 13.9, -8.4), (.3, 12.4, -10.2), (.3, 10.9, -10.7)], [.42, .27, .20, .16, .12, .10], SK, m=8, res=5)
    n.ball((.3, 10.2, -10.8), (.62, .78, .62), Mat(0x7ff0ff, .3, 0, emis=1.0), sub=3)
    for i in range(7):
        a = i * .9; stem(n, [(.3, 9.6, -10.8), (.3 + math.cos(a) * .5, 9.0, -10.8 + math.sin(a) * .5), (.3 + math.cos(a) * .8, 8.0 - (i % 3) * .3, -10.8 + math.sin(a) * .7)], [.09, .06, .02], CYAN, m=4, res=3)


def fin(n, o, d, s, L, W, k, web, ray, sym=False, bend=.12):
    """Ribbed fin fan: rays with scalloped webbing between them."""
    o, d, s = V(o), V(d).normalized(), V(s); s = (s - d * s.dot(d)).normalized(); nr = d.cross(s); rows = []
    for i in range(2 * k - 1):
        u = i / (2 * k - 2) * 2 - 1; r = not i % 2; a = u * (W / L) * .62; l = L * (1 - .25 * abs(u) ** 2 if not sym else .72 + .28 * abs(u) ** 1.5) * (1 if r else .84)
        rows.append([o + (d * math.cos(a) + s * math.sin(a)) * (l * t) + s * (u * .10 * W) + nr * (bend * L * t * t * (1 if r else 1.1) + (0 if r else .02 * L * t)) for t in (0, .35, .7, 1)])
    surf(n, rows, web, smooth=70); surf(n, rows, web, smooth=70, flip=True)
    for i in range(0, 2 * k - 1, 2):
        surf(n, rings(rows[i], [L * .022, L * .018, L * .013, L * .006], 5), ray, cv=True, capb=True, smooth=70)


# ───────── reef rock ─────────
def lumps(n, spots, kinds='bbtps'):
    """Small sponges, brain lumps and plates growing on a surface. spots: [(point, normal, size)]"""
    for i, (p, nr, s) in enumerate(spots):
        p, nr = V(p), V(nr).normalized(); k = kinds[random.randrange(len(kinds))]; up = (nr * .6 + V((0, .8, 0))).normalized()
        if k == 'b':
            n.ball(p, (s * .8, s * .62, s * .8), random.choice((ALGAP, OCHRE, LIME, VIOL)), sub=1, jitter=s * .22, jscale=1.6 / s, smooth=80)
        elif k == 't':
            for q in range(random.randint(3, 5)):
                o = V((random.uniform(-.5, .5), 0, random.uniform(-.5, .5))) * s; h = s * random.uniform(.8, 1.9)
                C, R = curve([p + o * .5 - up * s * .2, p + o + up * h * .6, p + o * 1.4 + up * h], [s * .15, s * .18, s * .22], 1); r = rings(C, R, 7); m = OCHRE if i % 2 else VERM
                surf(n, r + [[c.lerp(C[-1], .35) for c in r[-1]], [c.lerp(C[-1], .5) - up * s * .3 for c in r[-1]]], m, cv=True, capb=True, smooth=50)
        elif k == 'p':
            R = s * 1.35; g = [[p + V((math.cos(a) * R * t * (1 + .12 * math.sin(a * 5 + i)), s * .22 * t * t + (0 if sd else -.14 * s * (1 - t)), math.sin(a) * R * t * (1 + .12 * math.sin(a * 5 + i)))) for a in (2 * PI * j / 14 for j in range(14))] for t, sd in ((.25, 1), (.7, 1), (1, 1), (.9, 0), (.2, 0))]
            surf(n, g, random.choice((ALGAP, CORALP, OCHRE, VIOL)), cv=True, capa=True, smooth=40, flip='out')
        else:  # little bush
            for q in range(5):
                d = (up + V((random.uniform(-1, 1), random.uniform(-.2, .4), random.uniform(-1, 1))) * .7).normalized(); stem(n, [p, p + d * s * .8, p + d * s * 1.5 + V((0, s * .25, 0))], [s * .15, s * .11, s * .07], VERM if i % 3 else CORALP, m=4, res=1)


def reef(n, R, H, seed, squash=1.0, steps=5, na=76, nh=44, top=.72, spots=34, size=1.1, deep=0.0, flute=.14, ledge=.30):
    """A reef buttress: overhanging growth terraces, each one flaring out at its lip."""
    random.seed(int(seed * 100)); g = []; k0 = len(n.parts); keep = []
    for j in range(nh + 1):
        t = j / nh; y = -deep + (H + deep) * t; row = []
        for i in range(na):
            a = 2 * PI * i / na; d = V((math.cos(a), 0, math.sin(a))); w = noise.noise(V((d.x * 1.4 + seed, t * 1.2, d.z * 1.4)))
            f = (t + .10 * w + .035 * math.sin(a * 2 + seed) * (1 - t) + .02 * noise.noise(V((d.x * 5, seed, d.z * 5)))) * steps; k = math.floor(f); u = f - k  # within a terrace: undercut below, lip on top
            amp = ledge * (.55 + .6 * noise.noise(V((k * 5.3 + d.x * 1.5, seed, d.z * 1.5))) + .35); r = 1 - (1 - top) * (k + u) / steps + amp * (u ** 2.2 - .45) * (1 if u < .93 else 1 - (u - .93) / .07 * .55)
            r += flute * noise.noise(V((d.x * 3 + seed, t * 1.6, d.z * 3))) + .06 * noise.noise(V((d.x * 8, y * .5, d.z * 8 + seed))) + .035 * noise.noise(V((d.x * 17, y * 1.1, d.z * 17 + seed))) + .28 * max(0, .16 - t) ** 1.2 * 4
            p = V((d.x * R * r, y + .5 * noise.noise(V((d.x * 6, d.z * 6, k + seed))), d.z * R * r * squash)); row.append(p)
            if .72 < u < .97 and t > .06:
                keep.append((p + V((0, .1, 0)), d + V((0, .5, 0))))
        g.append(row)
    surf(n, g, LIME, cv=True, smooth=38, flip=True, capb=V((0, H + .6, 0)))
    paintover(n, k0, (LIMED, lambda P, N: .85 * ss(.10, -.5, N[:, 1])), (LIMED, lambda P, N: .5 * ss(.5, .72, fbm(P, 3.2 / R, seed))), (ALGA, lambda P, N: .8 * ss(.48, .68, fbm(P, 2.2 / R, seed + 5)) * ss(-.3, .5, N[:, 1])), (ALGAP, lambda P, N: .9 * ss(.50, .62, fbm(P, 2.8 / R, seed + 9)) * ss(-.3, .3, N[:, 1])), (OCHRE, lambda P, N: .75 * ss(.62, .74, fbm(P, 4 / R, seed + 14))))
    random.shuffle(keep); lumps(n, [(p, d, size * random.uniform(.6, 1.5)) for p, d in keep[:spots]] + [(g[-1][random.randrange(na)] * 1 + V((0, .2, 0)), (random.uniform(-.4, .4), 1, random.uniform(-.4, .4)), size * random.uniform(.9, 1.9)) for _ in range(9)])
    return g


def reef_a(n): reef(n, 9.2, 33, 1.7, squash=.8, steps=5, deep=1, spots=70, size=1.5)
def reef_b(n): reef(n, 7.0, 26, 4.2, steps=4, na=66, nh=40, deep=1, spots=56, size=1.35)


def pinnacle(n):
    reef(n, 2.9, 22, 8.8, steps=7, na=40, nh=48, top=.42, deep=1, spots=34, size=.8, flute=.24, ledge=.42)
    n.xf = Matrix.Translation((.2, 20.5, 0)); random.seed(5)
    k = len(n.parts); reef(n, 3.3, 3.4, 3.1, steps=2, na=36, nh=12, top=1.0, spots=14, size=.6, ledge=.34); n.xf = Matrix.Identity(4)
    for i in range(3):
        stem(n, [(math.cos(i * 2.2) * .8, 23.5, math.sin(i * 2.2) * .8), (math.cos(i * 2.2) * 1.0, 25, math.sin(i * 2.2) * 1.0), (math.cos(i * 2.2) * 1.2, 26.8 - i * .6, math.sin(i * 2.2) * 1.2)], [.30, .26, .30], ALGAP, m=8, res=2)


def reef_arch(n):
    random.seed(7); N, K = 84, 30; g = []; k0 = len(n.parts); keep = []
    for i in range(N + 1):
        t = i / N; a = PI * t; c = V((math.cos(a) * 19, math.sin(a) ** .8 * 17.5 - 1.5, 0)); w = 4.6 + 4.8 * abs(math.cos(a)) ** 2.2 + noise.noise(V((t * 5, 1, 0))) * 1.4; h = 3.0 + 4.2 * abs(math.cos(a)) ** 2; nr = V((math.cos(a), math.sin(a), 0)); row = []
        for j in range(K):
            b = 2 * PI * j / K; q = nr * (math.cos(b) * h) + V((0, 0, math.sin(b) * w)); p = c + q; y = p.y * .42 + .5 * noise.noise(p * .2); u = y - math.floor(y)
            f = 1 + noise.fractal(p * .16, .8, 2.0, 3) * .24 + .16 * (u ** 2 - .4) * (1 if math.cos(b) > -.3 else .3) + .05 * noise.noise(p * .8)
            if math.cos(b) < -.2:
                f = min(f, 1.02)
            v = c + q * f; row.append(v)
            if math.cos(b) > -.1 and v.y > 1.5:
                keep.append((v, nr * math.cos(b) + V((0, .4, math.sin(b)))))
        g.append(row)
    surf(n, g, LIME, cv=True, smooth=45, recalc=True)
    paintover(n, k0, (LIMED, lambda P, N: .75 * ss(.05, -.55, N[:, 1])), (ALGA, lambda P, N: .6 * ss(.48, .66, fbm(P, .22, 3)) * ss(-.2, .5, N[:, 1])), (ALGAP, lambda P, N: .7 * ss(.54, .68, fbm(P, .28, 9)) * ss(-.2, .5, N[:, 1])), (OCHRE, lambda P, N: .5 * ss(.60, .72, fbm(P, .4, 14))))
    random.shuffle(keep); lumps(n, [(p, d, random.uniform(.7, 1.9)) for p, d in keep[:64]])
    for i in range(9):  # hanging growth under the crown
        t = .28 + .44 * i / 8 + random.uniform(-.02, .02); a = PI * t; c = V((math.cos(a) * 16.4, math.sin(a) ** .8 * 17.5 - 4.0, random.uniform(-3, 3))); L = random.uniform(.3, 1.1)
        stem(n, [c + V((0, .9, 0)), c - V((.1, L * .4, 0)), c - V((-.05, L, .1))], [.35, .22, .03], ALGA if i % 2 else VIOL, m=6, res=2)


def seamount(n, R, H, seed, squash, needles, na=110, nh=30):
    random.seed(int(seed * 10)); k0 = len(n.parts); g = []
    for j in range(nh + 1):
        t = j / nh; row = []
        for i in range(na):
            a = 2 * PI * i / na; d = V((math.cos(a), 0, math.sin(a))); r = (1 - t) ** 1.55 * .84 + .16 + .03 * math.sin(t * 25 + a * 2)
            aw = a + .55 * noise.noise(V((d.x * 1.3, t * 2.2 + seed, d.z * 1.3))); d2 = V((math.cos(aw), 0, math.sin(aw))); st = t * 7 + 1.2 * noise.noise(V((d.x * 2, seed, d.z * 2))); st = (st - math.floor(st)) ** 2 - .4
            f = .17 * st + noise.noise(V((d2.x * 2.4 + seed, t * 1.1, d2.z * 2.4))) * .34 - abs(noise.noise(V((d2.x * 6 + seed, t * 2.6, d2.z * 6)))) * .40 + .06 * noise.noise(V((d.x * 15, t * 5, d.z * 15 + seed)))
            rr = R * r * (1 + f * (.5 + 1.1 * t)); y = H * (t + .05 * noise.noise(V((d.x * 3, seed, d.z * 3))) * t) - (H * .07 * ss(.93, 1, t)); row.append(V((d.x * rr, y - 3 * (1 - t), d.z * rr * squash)))
        g.append(row)
    surf(n, g, LIME, cv=True, capb=V((0, H * .86, 0)), smooth=26, flip=True)
    for i in range(needles):
        a = random.uniform(0, 6.283); f = random.uniform(.22, .78); x, z = math.cos(a) * R * f, math.sin(a) * R * f * squash; y0 = H * max(0, 1 - ((f - .12) / .86) ** .62) - H * .10; h = H * random.uniform(.20, .52); r = h * random.uniform(.10, .15)
        stem(n, [(x, y0 - h * .2, z), (x + r * .3, y0 + h * .3, z), (x + r * random.uniform(-.6, .6), y0 + h * .7, z), (x + r * random.uniform(-.8, .8), y0 + h, z)], [r * 2.4, r * 1.25, r * .6, r * .06], LIME, m=9, res=4, smooth=25, shape=lambda t, b, s=i: 1 + .75 * noise.noise(V((math.cos(b) * 1.6 + s * 3.7, t * 4, math.sin(b) * 1.6))) + .22 * math.sin(t * 40 + s))
    paintover(n, k0, (LIMED, lambda P, N: .6 * ss(.45, .7, fbm(P, 6 / R, seed))), (LIMED, lambda P, N: .6 * ss(.4, -.1, N[:, 1])))


def seamount_a(n): seamount(n, 150, 108, 6.1, .68, 18)
def seamount_b(n): seamount(n, 96, 138, 2.9, 1.0, 14, na=100)


def boulder(n, r, seed, loc=(0, 0, 0), sub=4, grow=6):
    random.seed(int(seed * 10)); k0 = len(n.parts); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1); S = V((seed * 7.1, seed * 3.3, seed * 1.7)); keep = []
    for v in bm.verts:
        d = v.co.normalized(); f = 1 + .30 * noise.fractal(d * 1.3 + S, .9, 2.1, 3); c = noise.voronoi(d * 3.4 + S)[0]; pit = max(0, .30 - c[0]) * .35; f -= pit; y = d.y * 3 + .6 * noise.noise(d * 2 + S); u = .5 + .5 * math.sin(y * 5); f *= 1 + .07 * u
        p = V((d.x * r[0], d.y * r[1], d.z * r[2])) * f; p.y = max(p.y, -.3 * r[1]); v.co = p + V(loc)
        if d.y > .1:
            keep.append((p + V(loc), d))
    n.bm(bm, LIME, smooth=40); s = 1 / max(r)
    paintover(n, k0, (LIMED, lambda P, N: .8 * ss(.2, -.5, N[:, 1])), (LIMED, lambda P, N: .6 * ss(.5, .7, fbm(P, 2.4 * s, seed))), (ALGAP, lambda P, N: .95 * ss(.48, .60, fbm(P, 2.0 * s, seed + 4)) * ss(-.2, .4, N[:, 1])), (OCHRE, lambda P, N: .8 * ss(.58, .68, fbm(P, 3.4 * s, seed + 12))), (ALGA, lambda P, N: .8 * ss(.52, .66, fbm(P, 2.6 * s, seed + 8))))
    random.shuffle(keep); lumps(n, [(p, d, max(r) * random.uniform(.10, .22)) for p, d in keep[:grow]])


def boulder_a(n): boulder(n, (1.6, 1.15, 1.3), 1.0, grow=15)
def boulder_b(n): boulder(n, (1.05, 1.5, 1.15), 2.0, grow=14)
def boulder_c(n): boulder(n, (2.4, 1.35, 1.7), 3.0, grow=15); boulder(n, (1.1, .85, .95), 4.0, (2.2, -.05, 1.1), 3, 4); boulder(n, (.75, .55, .75), 5.0, (-2.1, -.05, 1.3), 3, 3)


# ───────── ice ─────────
def standing_wave(n):
    """A breaker frozen in the act. Back at +X, crest curls over towards -X, 34 m along Z."""
    random.seed(9); NZ, k0 = 88, len(n.parts); g = []
    prof = [(12.6, -1.0), (11.2, .8), (9.6, 3.0), (8.0, 5.8), (6.5, 8.6), (4.9, 11.0), (3.0, 12.6), (.9, 13.1), (-1.0, 12.5), (-2.5, 11.2), (-3.2, 9.7), (-3.0, 9.2), (-2.0, 10.0), (-.4, 10.6), (1.1, 10.3), (2.3, 9.1), (2.9, 7.3), (2.8, 5.2), (2.2, 3.2), (1.0, 1.4), (-.6, .3), (-1.8, -1.0)]
    C, _ = curve([(x, y, 0) for x, y in prof], 1, 3); L = len(C)
    for i in range(NZ + 1):
        z = -17 + 34 * i / NZ; e = max(0, 1 - abs(z / 17.6) ** 3.2) ** .62; e *= 1 + .10 * math.sin(z * .55 + 1); curl = .55 + .45 * e; row = []
        for j, c in enumerate(C):
            u = j / (L - 1); crest = math.exp(-((u - .46) / .13) ** 2); inner = ss(.50, .60, u)
            k = .10 * math.sin(z * 2.6 + math.sin(c.y * .5 + z * .3) * 1.4) + .06 * math.sin(z * 6.1 + c.y * .35)  # flutes drawn up the face
            x = 7 + (c.x - 7) * (curl if c.x < 3 else 1) + k * (1.0 if inner else 1.7); y = c.y * (e if c.y > 0 else 1)
            f = noise.noise(V((c.x * .7, y * .7, z * .55))); y += crest * (.9 * f + .35 * math.sin(z * 1.9 + f * 4)) * e; x += crest * .8 * noise.noise(V((z * .8, y * .3, 4)))
            row.append(V((x + .9 * math.sin(z * .16), y, z)))
        g.append(row)
    surf(n, g, ICE, smooth=42, capa=True, capb=True, recalc=True)
    crest = lambda P: ss(9.6, 12.2, P[:, 1] + 1.8 * (fbm(P, .55, 2) - .5)) * ss(6.5, 3.0, P[:, 0])
    paintover(n, k0, (ICED, lambda P, N: .85 * ss(-.1, -.7, N[:, 0]) * ss(10.5, 4, P[:, 1])), (ICEG, lambda P, N: .85 * ss(4.5, 9.5, P[:, 1]) * ss(-.0, -.6, N[:, 0]) + .5 * ss(-.2, -.8, N[:, 1])), (ICED, lambda P, N: .45 * ss(.52, .7, fn(P * np.array([.25, .16, 1.6]), 1, 3))), (FOAM, lambda P, N: .35 * ss(.66, .78, fn(P * np.array([.3, .14, 2.3]), 1, 7))), (FOAM, lambda P, N: crest(P)), (FOAM, lambda P, N: .8 * ss(1.4, .2, P[:, 1] + fn(P, 1.1))))
    for i in range(46):  # icicles along the lip
        z = -14.5 + 29 * i / 45 + random.uniform(-.2, .2); r = min(g[int((z + 17) / 34 * NZ)], key=lambda p: p.x); L2 = random.uniform(.6, 2.9) * (1 - (z / 17) ** 2) ** .5
        o = r + V((.35, .0, 0)); stem(n, [o + V((.1, .35, 0)), o + V((0, -L2 * .35, 0)), o + V((-.10, -L2, .02))], [.20, .12, .012], ICEG if i % 3 else FOAM, m=5, res=2)
    for i in range(18):  # frozen spray lumps at the foot
        z = random.uniform(-15, 15); n.ball((random.uniform(-3.4, -.6), .1, z), (random.uniform(.4, 1.1), random.uniform(.3, .7), random.uniform(.4, 1.2)), FOAM if i % 2 else ICE, sub=1, jitter=.3, jscale=1.3, smooth=30)


def berg(n):
    random.seed(4)
    for i in range(11):
        f = i / 10; a = i * 2.4; o = V((math.cos(a) * 1.9 * f, -1, math.sin(a) * 1.9 * f)); H = (6.2 - 4.2 * f) * random.uniform(.8, 1.1) + 1; d = V((o.x * .30 + random.uniform(-.2, .2), 1, o.z * .30 + random.uniform(-.2, .2))).normalized(); r = .30 + .11 * H; k0 = len(n.parts); m = 6; q = d.orthogonal().normalized(); w = d.cross(q); A = [2 * PI * (j + random.uniform(-.25, .25)) / m for j in range(m)]
        g = [[o + d * (H * t) + (q * math.cos(b) + w * math.sin(b)) * (r * s * (1 + .15 * math.sin(b * 2 + i))) + d * (H * .10 * math.sin(b + i) * (t > .6)) for b in A] for t, s in ((0, .9), (.35, 1.05), (.72, .85), (.9, .5))]
        surf(n, g, ICE, cv=True, capb=o + d * H + q * r * .2, smooth=0, flip='out')
        paintover(n, k0, (ICEG, lambda P, N: .85 * ss(H * .75, .2, P[:, 1])), (ICED, lambda P, N: .5 * ss(.55, .75, fn(P * np.array([1, .25, 1]), 1.3, i))), (FOAM, lambda P, N: .5 * ss(.45, .7, fn(P, .9, i))), (FOAM, lambda P, N: .85 * ss(.45, .85, N[:, 1])))
    for i in range(14):
        a = random.uniform(0, 6.28); r = random.uniform(1.8, 3.1); n.ball((math.cos(a) * r, 0, math.sin(a) * r), (random.uniform(.25, .7), random.uniform(.2, .45), random.uniform(.25, .7)), FOAM, sub=1, jitter=.18, jscale=2, smooth=30)


# ───────── fire ─────────
VENTS = []


def chimney(n, o, H, r, seed, lean=(0, 0), vent=True, na=26):
    k0 = len(n.parts); o = V(o); g = []; nh = int(H * 2.6) + 8
    for j in range(nh + 1):
        t = j / nh; y = -1 + (H + 1) * t; row = []; c = o + V((lean[0] * t ** 1.4 + .25 * math.sin(t * 7 + seed), y, lean[1] * t ** 1.4 + .25 * math.cos(t * 6 + seed)))
        fl = noise.noise(V((seed, y * .55, 3))); sk = 1.25 * max(0, .22 - t) ** 1.2 * 5
        for i in range(na):
            a = 2 * PI * i / na; d = V((math.cos(a), 0, math.sin(a))); v = noise.voronoi(V((d.x * 1.8 + seed, y * .55, d.z * 1.8)))[0]; kn = .42 * max(0, .62 - v[0]); sh = .30 * max(0, noise.noise(V((d.x * .8 + seed, y * 1.3, d.z * .8)))) ** 1
            row.append(c + d * (r * ((1 - .58 * t) * (1 + .35 * fl) + sk + kn + sh + .05 * noise.noise(V((d.x * 6, y * 3, d.z * 6 + seed))))) + V((0, .25 * noise.noise(V((d.x * 2, seed, d.z * 2))) * (t > .8), 0)))
        g.append(row)
    ce = sum(g[-1], V()) / na; R = sum((p - ce).length for p in g[-1]) / na
    surf(n, g, BASALT, cv=True, smooth=55, flip=True)
    paintover(n, k0, (BASALTL, lambda P, N: .55 * ss(.48, .68, fbm(P, .9, seed))), (SULPH, lambda P, N: .85 * ss(.50, .64, fbm(P * np.array([1, .45, 1]), .8, seed + 3)) * ss(H * .28, H * .8, P[:, 1])), (OCHRE, lambda P, N: .5 * ss(.56, .7, fbm(P, .7, seed + 6)) * ss(H * .7, H * .2, P[:, 1])), (HOT, lambda P, N: .95 * ss(.962, .995, 1 - np.abs(fbm(P * np.array([1, .35, 1]), .75, seed + 11) - .5) * 2) * ss(.3, 2.5, P[:, 1])))
    k1 = len(n.parts); s = [[ce + (p - ce) * k - V((0, d, 0)) for p in g[-1]] for k, d in ((1, 0), (.72, .02), (.60, .35), (.42, .9))]
    surf(n, s, HOT if vent else BASALT, cv=True, capb=True, smooth=60, flip=True)
    if vent:
        paintover(n, k1, (HOTL, lambda P, N: ss(H - .15, H - .7, P[:, 1])), (BASALT, lambda P, N: ss(-.10, .02, P[:, 1] - ce.y + .02)))
        VENTS.append((n.name, round(ce.x, 2), round(ce.y, 2), round(ce.z, 2)))


def smoker(n):
    chimney(n, (0, 0, 0), 15.2, 1.75, 1.3, (.8, .3), na=30); chimney(n, (2.5, 0, .9), 10.6, 1.30, 2.9, (1.0, .5)); chimney(n, (-2.3, 0, .7), 12.2, 1.35, 4.1, (-.9, .8)); chimney(n, (.7, 0, -2.4), 7.4, 1.15, 5.7, (.4, -1.1)); chimney(n, (-1.6, 0, -2.0), 5.2, .95, 7.7, (-.8, -.6), na=20); chimney(n, (3.7, 0, -1.2), 4.4, .85, 8.3, (.8, -.4), na=20)
    n.tube([(-1.3, 8.0, .4), (-.6, 8.9, .4), (.4, 8.6, .2)], [.45, .30, .5], BASALT, n=9, folds=.3, fscale=1.2)
    random.seed(1)
    for i in range(24):
        a = random.uniform(0, 6.28); r = random.uniform(2.6, 5.0); s = random.uniform(.35, 1.0); n.ball((math.cos(a) * r, 0, math.sin(a) * r), (s, s * .7, s), BASALT if i % 3 else SULPH, sub=2 if s > .7 else 1, jitter=.3 * s, jscale=1.2 / s)


def pillow(n):
    random.seed(6); k0 = len(n.parts)
    n.ball((0, -.3, 0), (2.15, 1.05, 2.0), Mat(0xff4a08, .8, emis=.55), sub=3)
    for ring, (K, R0, y, s) in enumerate(((12, 1.95, .08, .82), (9, 1.35, .50, .78), (5, .72, .86, .76), (1, .0, 1.05, .80))):
        for i in range(K):
            a = 2 * PI * (i + .5 * (ring % 2) + random.uniform(-.15, .15)) / K; o = V((math.cos(a), 0, math.sin(a))); L = random.uniform(1.15, 1.55); c = o * R0 + V((0, y + random.uniform(-.06, .06), 0)); b = a + random.uniform(-.5, .5); d = V((math.cos(b), -.38, math.sin(b))).normalized(); w = V((-d.z, 0, d.x)).normalized(); u = w.cross(d); k = len(n.parts); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3 if ring < 2 else 2, radius=1)
            for v in bm.verts:
                q = v.co; v.co = c + d * (q.x * s * L * .66) - w * (q.y * s * .72) + u * (q.z * s * .54) + V((0, .03 * math.sin(q.x * 16), 0))
            n.bm(bm, BASALT, smooth=80); D0, C0, W0, U0 = np.array(d), np.array(c), np.array(w), np.array(u)
            paintover(n, k, (BASALTL, lambda P, N: .75 * ss(.1, .9, np.sin(((P - C0) @ D0) / s * 13 + 1.5 * np.abs((P - C0) @ W0)))), (HOTL, lambda P, N: .9 * ss(.92, .985, 1 - np.abs(fn(P, 1.25, i + ring * 9) - .5) * 2) * ss(-.2, .4, (P - C0) @ U0 / s)), (HOT, lambda P, N: ss(-.12, -.42, (P - C0) @ U0 / s)))


# ───────── what people built ─────────
def rail(n, pts, h=1.0, mat=BRASS, post=IRON, r=.03):
    for p in pts:
        n.cyl(p, V(p) + V((0, h, 0)), r, post, n=5)
    for k in (.55, 1.0):
        for a, b in zip(pts, pts[1:]):
            n.cyl(V(a) + V((0, h * k, 0)), V(b) + V((0, h * k, 0)), r * (1 if k == 1 else .7), mat, n=5)


def ladder(n, a, b, w=.45, s=(0, 0, 1), mat=IRON, step=.34):
    a, b, s = V(a), V(b), V(s) * w * .5
    for q in (-1, 1):
        n.cyl(a + s * q, b + s * q, .03, mat, n=5)
    for i in range(int((b - a).length / step)):
        p = a.lerp(b, (i + .6) * step / (b - a).length); n.cyl(p - s, p + s, .02, mat, n=5)


def rivets(n, c, r, y, k, mat, s=.035, axis='y'):
    for i in range(k):
        a = 2 * PI * i / k; n.box((s, s, s), V(c) + V((math.cos(a) * r, y, math.sin(a) * r)), mat, rot=(0, -a, 0), bevel=0)


def weather(n, k0, f=.6, y=1.2, sd=0):
    """Verdigris in runs, barnacles and lime near the ground."""
    paintover(n, k0, (VERD, lambda P, N: f * ss(.50, .66, fbm(P * np.array([1.6, .45, 1.6]), .9, sd))), (LIME, lambda P, N: (y > 0) * .7 * ss(max(y, .01), 0, P[:, 1] + .8 * (fn(P, 3, sd) - .3))))


def bellhouse(n):
    k0 = len(n.parts)
    prof = [(2.25, 1.75), (2.45, 1.72), (2.5, 1.85), (2.42, 1.98), (2.22, 2.05), (2.16, 2.6), (2.12, 3.4), (2.05, 4.1), (1.82, 4.9), (1.40, 5.55), (.85, 5.95), (.4, 6.1), (.4, 6.35), (.3, 6.45), (0, 6.45)]
    n.lathe(prof, (0, 0, 0), COPPER, n=40, smooth=35); weather(n, k0, .65, .1, 3)
    for y, r in ((2.62, 2.17), (4.08, 2.07), (4.92, 1.83)):
        n.torus((0, y, 0), r, .06, BRASS, axis=(0, 1, 0), n=40, m=6); rivets(n, (0, 0, 0), r + .05, y + .13, 28, BRASS, .045)
    for i in range(8):
        a = 2 * PI * i / 8 + .2; n.tube([(math.cos(a) * 2.18, 2.62, math.sin(a) * 2.18), (math.cos(a) * 2.09, 4.08, math.sin(a) * 2.09), (math.cos(a) * 1.85, 4.92, math.sin(a) * 1.85), (math.cos(a) * .9, 5.98, math.sin(a) * .9)], .05, BRASS, n=4, res=3)
    n.torus((0, 6.75, 0), .26, .07, IRON, axis=(0, 0, 1), n=18, m=7)
    n.lathe([(2.3, 0), (2.3, .12), (0, .12)], (0, 1.72, 0), PLANKD, n=28)
    for i in range(4):  # splayed cast legs with claw feet
        a = PI / 4 + i * PI / 2; c, s = math.cos(a), math.sin(a); k = len(n.parts); stem(n, [(c * 1.8, 1.85, s * 1.8), (c * 2.5, 1.45, s * 2.5), (c * 2.55, .7, s * 2.55), (c * 2.75, -.4, s * 2.75)], [.26, .20, .14, .17], IRON, m=8, res=3); n.lathe([(.42, 0), (.40, .12), (.18, .24), (.16, .3)], (c * 2.68, -.02, s * 2.68), IRON, n=12)
        n.cyl((c * 2.6, .6, s * 2.6), (math.cos(a + PI / 2) * 2.6, .6, math.sin(a + PI / 2) * 2.6), .035, IRON, n=5); weather(n, k, .1, .8, i)
    # hatch door towards the road
    n.lathe([(.62, 0), (.62, .12), (0, .18)], (2.06, 3.0, 0), Mat(0x9c3a26, .5, .2, paint=.9, edge=.5, edgecol=0xe0b080), axis=(1, .04, 0), n=24); n.torus((2.14, 3.0, 0), .66, .08, BRASS, axis=(1, .04, 0), n=26, m=7); n.torus((2.30, 3.0, 0), .22, .03, BRASS, axis=(1, .04, 0), n=16, m=5)
    for i in range(3):
        a = i * PI / 3; n.cyl((2.30, 3 - math.sin(a) * .22, -math.cos(a) * .22), (2.30, 3 + math.sin(a) * .22, math.cos(a) * .22), .02, BRASS, n=5)
    for a, y, r in ((.62, 3.35, .34), (-.62, 3.35, .34), (1.25, 3.3, .3), (-1.25, 3.3, .3), (2.2, 3.3, .3), (-2.2, 3.3, .3), (.36, 4.62, .20), (-.36, 4.62, .20)):
        rr = 2.10 if y < 4 else 1.90; port(n, (math.cos(a) * rr, y, math.sin(a) * rr), (math.cos(a), .05 if y < 4 else .35, math.sin(a)), r)
    ladder(n, (3.2, 0, 0), (2.42, 2.1, 0), .55); n.box((.9, .08, 1.5), (2.6, 2.06, 0), PLANK, bevel=.02)
    # annex: a decompression chamber on a cradle
    k = len(n.parts); n.lathe([(0, 0), (.5, .06), (.86, .3), (.92, .6), (.92, 2.0), (.86, 2.3), (.5, 2.54), (0, 2.6)], (-.3, 1.15, 1.9), COPPER, axis=(0, .0, 1), n=26, smooth=40); weather(n, k, .8, .5, 9)
    for z in (2.6, 3.8):
        n.torus((-.3, 1.15, z), .94, .05, BRASS, axis=(0, 0, 1), n=26, m=5); n.box((1.7, .5, .2), (-.3, .2, z), PLANKD, bevel=.03)
    port(n, (.60, 1.35, 3.2), (1, .25, 0), .28); n.tube([(-.3, 1.9, 3.2), (-.3, 2.7, 3.1), (-.3, 3.0, 2.6), (-.25, 3.0, 2.0)], .12, BRASS, n=8)
    n.tube([(-1.2, 5.3, -.6), (-1.5, 6.2, -.9), (-1.5, 7.4, -.9), (-1.2, 7.7, -.9), (-.9, 7.55, -.9)], [.12, .12, .12, .13, .20], VERD, n=9); lantern(n, (2.75, 3.95, 1.0), .17, hang=.3); n.beam((1.9, 4.45, 1.0), (2.85, 4.42, 1.0), .05, IRON)
    n.box((.6, .5, .6), (2.7, .25, -2.2), PLANK, bevel=.03); n.ball((2.9, .28, 2.6), .3, Mat(0x9fc4b8, .15, .1, emis=.1), sub=2)


def hullhouse(n):
    """An upturned boat on a stone floor. Long side to the road."""
    random.seed(5)
    for y in range(4):  # rubble courses
        for sx, L in ((2.25, 8.4), (-2.25, 8.4)):
            z = -L / 2 + (y % 2) * .3
            while z < L / 2 - .3:
                w = random.uniform(.6, 1.1)
                if not (sx > 0 and abs(z + w / 2 + .1) < .75 and y < 4):
                    n.box((.5, .58, w - .04), (sx + random.uniform(-.05, .05), .27 + .58 * y, z + w / 2), STONE, bevel=.05)
                z += w
    n.box((4.4, 2.3, 8.2), (0, 1.15, 0), PLANKD, bevel=0)
    k0 = len(n.parts); g = []; NZ, S = 30, 9
    for i in range(NZ + 1):  # clinker hull, keel to the sky
        t = i / NZ * 2 - 1; z = t * 5.7; w = 2.75 * max(.004, 1 - abs(t) ** 2.4) ** .80; h = 3.5 * (1 - .10 * t * t) + 1.1 * abs(t) ** 5 - .35; sheer = -.45 * t * t; row = []
        for s in range(-S * 2, S * 2 + 1):
            u = abs(s) / (S * 2); step = (.055 if s % 2 else 0) * (u > .05); a = (1 - u) * PI / 2; x = w * math.cos(a) ** .75 * (1 if s > 0 else -1) if s else 0; y = 2.35 + sheer + h * math.sin(a) ** .9; row.append(V((x + step * (1 if s > 0 else -1), y + step * .3, z)))
        g.append(row)
    axis = lambda c: V((0, 2.2, c.z * .8)); surf(n, g, IVORY, smooth=20, flip=axis); surf(n, [[p - V((p.x * .05, .08, 0)) for p in r] for r in g], PLANKD, smooth=20, flip=lambda c: c * 2 - axis(c))
    paintover(n, k0, (PLANK, lambda P, N: .8 * ss(.58, .66, fbm(P * np.array([2, 2, .35]), .8, 5))), (VERM, lambda P, N: .9 * (P[:, 1] > 4.55)), (LIME, lambda P, N: .8 * ss(.60, .70, fn(P, 3.2, 8)) * ss(3.8, 5.2, P[:, 1])))
    n.tube([(0, 5.0 + .5, -5.75), (0, 5.78, -4.4), (0, 5.62, 0), (0, 5.78, 4.4), (0, 5.5, 5.75), (0, 3.2, 6.0)], [.12, .13, .13, .13, .12, .10], PLANKD, n=6, res=4, flat=(.8, 1.5))
    n.box((.10, 1.3, 1.6), (0, 5.55, -5.1), VERM, bevel=.03, taper=(1, .6)); n.lathe([(.08, 0), (.14, .05), (.05, .1)], (0, 4.7, -5.7), BRASS, axis=(0, 0, -1), n=8)
    for i in range(3):
        a = 2 * PI * i / 3; n.box((.42, .30, .05), (math.cos(a) * .32, 4.7 + math.sin(a) * .32, -5.92), BRASS, rot=(0, .5, a), bevel=.02)
    n.box((.14, 2.05, 1.1), (2.42, 1.05, 0), Mat(0x2f6f72, .6, edge=.5, edgecol=0xb9ae90), bevel=.03); port(n, (2.50, 1.5, 0), (1, 0, 0), .22, bolts=0); n.beam((2.5, 2.2, -.85), (2.5, 2.2, .85), .22, PLANK)
    for z in (-2.7, 2.7):
        n.box((.16, 1.15, 1.35), (2.44, 1.35, z), PLANK, bevel=.03); n.box((.10, .92, 1.12), (2.50, 1.35, z), PANE, bevel=.01); n.beam((2.58, .9, z), (2.58, 1.8, z), .05, PLANKD); n.beam((2.58, 1.35, z - .55), (2.58, 1.35, z + .55), .05, PLANKD); n.box((.3, .2, 1.4), (2.62, .68, z), PLANKD, bevel=.03)
        for q in range(5):
            n.ball((2.65, .85, z - .5 + q * .25), .13, ALGAP if q % 2 else VERM, sub=1)
    for z in (-3.4, -1.7, 0, 1.7, 3.4):
        w = 2.75 * (1 - abs(z / 5.7) ** 2.7) ** .75; port(n, (w * .96 + .02, 3.35 - .1 * abs(z / 3), z), (1, .30, 0), .26)
    # porch: deck, posts, a net drying over it
    n.box((1.7, .14, 5.4), (3.35, .16, 0), PLANK, bevel=.02)
    for z in (-2.6, 0, 2.6):
        n.cyl((4.05, 0, z), (4.05, 2.75, z), .07, PLANKD, n=7)
    n.beam((4.05, 2.75, -2.8), (4.05, 2.75, 2.8), .12, PLANK)
    for i in range(12):
        z = -2.7 + 5.4 * i / 11; n.tube([(2.75, 3.0, z), (3.45, 2.72 - .15 * math.sin(i), z), (4.1, 2.82, z), (4.2, 2.3 - .25 * math.sin(i * 1.3), z), (4.18, 1.9 - .5 * abs(math.sin(i * .8)), z)], .015, NET, n=3, res=2)
    for q in range(6):
        g2 = [(2.75, 3.0), (3.45, 2.65), (3.8, 2.72), (4.12, 2.80), (4.2, 2.4), (4.19, 2.05)][q]; n.tube([(g2[0], g2[1] - .10 * math.sin(i), -2.7 + 5.4 * i / 5) for i in range(6)], .015, NET, n=3, res=2)
    for z in (-2.2, -.9, 1.3, 2.4):
        n.ball((4.22, 2.0, z), .13, VERM if z < 0 else Mat(0x7fc0b0, .12, .1, emis=.12), sub=2)
    lantern(n, (3.4, 2.15, 1.3), .18, hang=.45); lantern(n, (3.4, 2.15, -1.3), .18, hang=.45)
    n.cyl((-1.0, 4.6, -2.2), (-1.0, 6.9, -2.2), .16, VERD, n=10); n.lathe([(.3, 0), (.2, .18), (0, .25)], (-1.0, 6.95, -2.2), COPPER, n=12)


def scallop(n, o, d, s, L, W, ribs=11, mat=SHELL, under=NACRE, dome=.32, thick=.10, seg=9, band=VERM):
    """Scallop shell: hinge at o, opening along d, spread along s, bulging along d×s."""
    o, d, s = V(o), V(d).normalized(), V(s); s = (s - d * s.dot(d)).normalized(); nr = d.cross(s); J = ribs * 4 + 1; k0 = len(n.parts)
    def g(off):
        out = []
        for i in range(seg + 1):
            v = .06 + .94 * i / seg; row = []
            for j in range(J):
                u = j / (J - 1) * 2 - 1; a = u * 1.22 * W; c = .5 + .5 * math.cos(j / 4 * 2 * PI); l = L * v * (1 - .10 * u * u) * (1 + .035 * c * v); h = L * dome * math.sin(v * PI * .62) * (1 - .55 * u * u) + L * .045 * v * c - off
                row.append(o + (d * math.cos(a) + s * math.sin(a)) * l + nr * h)
            out.append(row)
        return out
    A, B = g(0), g(thick); below = lambda c: c - nr; above = lambda c: c + nr; surf(n, A, mat, smooth=60, flip=below); surf(n, B, under, smooth=60, flip=above); surf(n, [A[-1], B[-1]], CORALP, smooth=0, flip=lambda c: o)
    if band:
        oo = np.array(o); paintover(n, k0, (band, lambda P, N: .55 * ss(.35, .75, np.sin(np.linalg.norm(P - oo, axis=1) / L * 26)) * ss(.2, .5, np.linalg.norm(P - oo, axis=1) / L)))
    for q in (-1, 1):  # hinge ears
        n.plate(o + s * q * L * .02, o + s * q * L * .22 - d * L * .02, o + s * q * L * .17 + d * L * .13, o + s * q * L * .02 + d * L * .12, mat, thick=thick)
    return A


def shellshop(n):
    random.seed(3)
    A = scallop(n, (-2.75, 2.95, 0), (1, .02, 0), (0, 0, -1), 5.9, 1.0, ribs=13, dome=.17, thick=.12)
    for x, z in ((2.3, -3.7), (2.3, 3.7), (-1.6, -2.0), (-1.6, 2.0)):
        n.tube([(x, -.3, z), (x + .05, 1.4, z), (x, 3.35 if x > 0 else 3.2, z * .97)], [.12, .10, .09], PLANKD, n=8, folds=.15, fscale=3)
    n.beam((2.3, 3.2, -4.0), (2.3, 3.2, 4.0), .14, PLANK); n.box((.12, 2.6, 4.6), (-2.2, 1.3, 0), PLANK, bevel=.02)
    for i in range(9):
        n.box((.06, 2.5, .46), (-2.12, 1.3, -2.1 + .53 * i), PLANK if i % 2 else PLANKD, bevel=.02)
    n.box((1.0, .12, 6.6), (1.7, 1.0, 0), PLANK, bevel=.03); n.box((.8, .95, 6.2), (1.7, .5, 0), Mat(0x3d7f80, .7, paint=.8, edge=.5, edgecol=0x8a7a62), bevel=.03)
    for i in range(7):
        n.box((.05, .85, .10), (2.12, .5, -2.9 + i * .97), PLANKD, bevel=.01)
    for i in range(22):  # goods: urchins, shells, bottles, pearls
        z = -3.0 + 6.0 * i / 21; x = 1.7 + random.uniform(-.3, .3); k = i % 4
        if k == 0:
            n.ball((x, 1.18, z), .15, VIOL, sub=1, jitter=.05, jscale=9, smooth=0)
        elif k == 1:
            n.lathe([(.09, 0), (.10, .2), (.04, .3), (.04, .4)], (x, 1.06, z), Mat(0x7fc0b0, .12, .1, emis=.14), n=8)
        elif k == 2:
            n.lathe([(.17, 0), (.12, .12), (.05, .26), (0, .34)], (x, 1.06, z), SHELL, n=9)
        else:
            n.ball((x, 1.14, z), .09, Mat(0xfff2e6, .12, .1, emis=.3), sub=1)
    for i in range(3):
        for q in range(3 - i):
            n.box((.7, .5, .8), (-1.2, .27 + .52 * i, 2.7 + .4 * i + .85 * q - .8), PLANK if q % 2 else PLANKD, rot=(0, random.uniform(-.1, .1), 0), bevel=.03)
    for z in (-3.1, -1.5, 0, 1.5, 3.1):
        lantern(n, (2.35, 2.45, z), .20, hang=.5)
    n.tube([(2.35, 3.05, -3.9), (2.45, 2.75, -2), (2.4, 2.95, 0), (2.45, 2.75, 2), (2.35, 3.05, 3.9)], .02, ROPE, n=4)
    for i in range(15):
        z = -3.6 + 7.2 * i / 14; m = (VERM, SULPH, Mat(0xe8e2d2, .9), Mat(0x2f7f90, .9))[i % 4]; n.poly([(2.46, 2.86, z - .2), (2.46, 2.86, z + .2), (2.50, 2.42, z), (2.44, 2.86, z - .2), (2.44, 2.86, z + .2), (2.48, 2.42, z)], [(0, 2, 1), (3, 4, 5)], m, smooth=0, recalc=False)


def masthouse(n):
    random.seed(8); n.cyl((0, -1, 0), (0, 11.5, 0), .30, PLANK, r2=.20, n=12); n.cyl((0, 11.3, 0), (0, 16.6, 0), .16, PLANKD, r2=.06, n=9); n.lathe([(.12, 0), (.16, .1), (0, .25)], (0, 16.6, 0), BRASS, n=9)
    for i, (y, ox, oz, w, L) in enumerate(((0, 0, 0, 3.0, 6.0), (3.0, .25, -.3, 2.7, 5.0), (5.8, -.05, .3, 2.4, 4.0))):  # cabins, each with tumblehome like a ship's stern
        k = len(n.parts); g = [[V((ox + sx * w / 2 * f, y + h, oz + sz * L / 2 * f)) for sx, sz in ((1, -1), (1, -.5), (1, 0), (1, .5), (1, 1), (-1, 1), (-1, -1))] for h, f in ((0, .94), (.3, 1.0), (1.3, 1.03), (2.2, .98), (2.55, .92))]
        surf(n, g, IVORY if i != 1 else Mat(0x2f6a70, .6, paint=.5, edge=.4, edgecol=0xb9ae90), cv=True, smooth=10, recalc=True)
        for h in (.08, .75, 1.95, 2.5):
            n.box((w * 1.07, .13, L * 1.05), (ox, y + h, oz), PLANK if h > .5 else PLANKD, bevel=.03)
        for sz in (-1, -.34, .34, 1):
            n.beam((ox + w * .515, y, oz + sz * L * .49), (ox + w * .50, y + 2.5, oz + sz * L * .47), .16, PLANKD)
        for sz in (-.66, 0, .66):
            if i == 0 and sz == 0:
                n.box((.12, 1.8, .95), (ox + w * .52, .95, oz), Mat(0x9c3a26, .6, edge=.4, edgecol=0xd8b48a), bevel=.03); port(n, (ox + w * .54 + .03, 1.35, oz), (1, 0, 0), .18, bolts=0)
            else:
                port(n, (ox + w * .518, y + 1.36, oz + sz * L * .5), (1, 0, 0), .34, lit=(i + int(sz * 2)) % 3 != 1)
        for sz in (-1, 1):
            port(n, (ox, y + 1.36, oz + sz * L * .515), (0, 0, sz), .36)
        rf = [[V((ox + x, y + 2.55 + (.55 if i == 2 else .22) * math.cos(x / (w * .62) * PI / 2), oz + z)) for x in np.linspace(-w * .62, w * .62, 7)] for z in (-L * .56, 0, L * .56)]; surf(n, rf, COPPER, smooth=40, flip=True, recalc=False); surf(n, [[p - V((0, .08, 0)) for p in r] for r in rf], PLANKD, smooth=40); weather(n, len(n.parts) - 2, .9, -3, i)
        if i:
            xs = ox + w * .52; n.box((.85, .10, L * .96), (xs + .42, y - .02, oz), PLANK, bevel=.02); rail(n, [(xs + .8, y + .03, oz + L * .46 * q) for q in (-1, -.5, 0, .5, 1)], .85)
            for q in (-.8, .8):
                n.tube([(xs + .7, y - .05, oz + L * .5 * q), (xs + .3, y - .3, oz + L * .5 * q), (xs, y - .85, oz + L * .5 * q)], .05, BRASS, n=5, res=2)
        weather(n, k, .0, .9, i)
    ladder(n, (1.9, 0, 2.2), (1.75, 3.0, 2.2), .5); ladder(n, (1.75, 3, -1.8), (1.45, 5.9, -1.8), .5)
    n.lathe([(.45, 0), (.75, .1), (.95, .9), (.88, .9), (.68, .18), (0, .14)], (0, 11.2, 0), PLANK, n=14, smooth=20); n.torus((0, 12.1, 0), .93, .06, BRASS, axis=(0, 1, 0), n=20, m=5); lantern(n, (0, 12.75, .75), .26, hang=0)
    n.cyl((0, 9.9, -3.3), (0, 10.0, 3.3), .09, PLANKD, n=7, r2=.07)
    stem(n, [(.12, 9.62, z) for z in (-3.1, -2, -1, 0, 1, 2, 3.1)], [.12, .30, .36, .30, .37, .29, .12], SAILC, m=11, res=3, shape=lambda t, a: 1 + .16 * math.sin(a * 4 + t * 9), base=True, up=(0, 1, 0), smooth=80, flip='out')
    for z in (-2.5, -1.5, -.5, .5, 1.5, 2.5):
        n.torus((.10, 9.68, z), .38, .03, ROPE, axis=(0, 0, 1), n=10, m=4)
    for sz in (-1, 1):
        n.cyl((0, 14.5, 0), (0, 9.95, sz * 3.2), .02, ROPE, n=4); n.cyl((0, 11.2, 0), (-.2, 2.7, sz * 3.1), .03, ROPE, n=4); lantern(n, (0, 9.45, sz * 3.2), .20, hang=.35)
        for i in range(8):
            p = V((0, 14.5, 0)).lerp(V((0, 9.95, sz * 3.2)), (i + 1) / 9); m = (VERM, SULPH, Mat(0xe8e2d2, .9), Mat(0x2f7f90, .9))[(i + (sz > 0)) % 4]
            n.poly([p, p + V((0, .06, sz * .42)) - V((0, .30, 0)), p - V((0, .5, 0)), p - V((.02, 0, 0)), p + V((-.02, -.24, sz * .42)), p - V((.02, .5, 0))], [(0, 1, 2), (5, 4, 3)], m, smooth=0, recalc=False)


def walker(n):
    """The walking lighthouse, 36 m. Four jointed crab legs; lens room centre at (0, 31.2, 0)."""
    k0 = len(n.parts); random.seed(2)
    # carapace that carries the tower
    g = []
    for i, (r, y) in enumerate(((1.2, 7.9), (3.0, 8.1), (4.6, 8.9), (5.35, 10.0), (5.05, 11.0), (4.0, 11.9), (3.1, 12.4))):
        g.append([V((math.cos(a) * r * (1 + .07 * abs(math.cos(a * 2)) ** 3 + .025 * math.cos(a * 24)), y + .25 * math.cos(a * 4) * (1 < i < 5), math.sin(a) * r * (1 + .07 * abs(math.cos(a * 2)) ** 3 + .025 * math.cos(a * 20)))) for a in (2 * PI * j / 40 for j in range(40))])
    surf(n, g, COPPER, cv=True, capa=True, smooth=45, flip=True); weather(n, k0, .75, -9, 4)
    n.torus((0, 10.0, 0), 5.42, .16, BRASS, axis=(0, 1, 0), n=48, m=6)
    for i in range(12):
        a = 2 * PI * (i + .5) / 12
        if i % 3 != 1:
            port(n, (math.cos(a) * 5.05, 9.35, math.sin(a) * 5.05), (math.cos(a), -.45, math.sin(a)), .42, m=14)
    # tower: ivory with vermilion bands, stone-coursed
    k1 = len(n.parts); T = [[V((math.cos(a) * r, y, math.sin(a) * r)) for a in (2 * PI * j / 30 for j in range(30))] for y, r in ((12.2, 3.25), (12.9, 3.0), (15, 2.70), (15.01, 2.70), (18.4, 2.38), (18.41, 2.38), (21.8, 2.12), (21.81, 2.12), (25.2, 1.94), (25.21, 1.94), (27.0, 1.90), (27.6, 2.3), (28.1, 3.0))]
    surf(n, T, IVORY, cv=True, smooth=35, flip=True); paintover(n, k1, (RED, lambda P, N: ((P[:, 1] > 15.005) & (P[:, 1] < 18.405) | (P[:, 1] > 21.805) & (P[:, 1] < 25.205)).astype(float)), (LIMED, lambda P, N: .55 * ss(.58, .72, fbm(P * np.array([2.2, .35, 2.2]), .8, 4))))
    for y, r in ((15, 2.72), (18.4, 2.40), (21.8, 2.14), (25.2, 1.96)):
        n.torus((0, y, 0), r, .09, BRASS, axis=(0, 1, 0), n=36, m=5)
    for i in range(9):  # windows climb in a spiral, as the stair does
        a = i * .9 - 1.2; y = 14 + i * 1.42; r = 3.0 - (y - 12.9) * .083; p = V((math.cos(a) * r, y, math.sin(a) * r)); port(n, p, (math.cos(a), .06, math.sin(a)), .30, bolts=0, deep=.16)
    # gallery + lens room
    n.lathe([(3.55, 0), (3.6, .12), (3.55, .26), (0, .26)], (0, 28.05, 0), BRASS, n=36); G = [V((math.cos(2 * PI * i / 20) * 3.42, 28.3, math.sin(2 * PI * i / 20) * 3.42)) for i in range(21)]; rail(n, G, 1.05, r=.045)
    for i in range(10):
        a = 2 * PI * i / 10; n.tube([(math.cos(a) * 3.4, 28.05, math.sin(a) * 3.4), (math.cos(a) * 2.5, 27.6, math.sin(a) * 2.5), (math.cos(a) * 1.95, 26.4, math.sin(a) * 1.95)], .08, BRASS, n=5, res=3)
    n.lathe([(1.95, 0), (1.95, .9), (0, .9)], (0, 28.3, 0), IVORY, n=24)
    lens = [(.62 + .75 * math.sin(PI * (i + .5) / 11) + (.10 if i % 2 else 0), 29.35 + 3.7 * i / 10) for i in range(11)]
    k = len(n.parts); n.lathe(lens, (0, 0, 0), Mat(0xffdf9a, .1, .1, emis=1.0), n=24, smooth=15); paintover(n, k, (Mat(0xffb45a, .1, .1, emis=.69), lambda P, N: ss(.0, .8, np.abs(N[:, 1]))))
    for i in range(12):
        a = 2 * PI * i / 12; q = 2 * PI * (i + 1) / 12; n.cyl((math.cos(a) * 1.85, 29.2, math.sin(a) * 1.85), (math.cos(a) * 1.85, 33.2, math.sin(a) * 1.85), .05, BRASS, n=5)
        for y0, y1 in ((29.2, 31.2), (31.2, 33.2)):
            n.cyl((math.cos(a) * 1.85, y0, math.sin(a) * 1.85), (math.cos(q) * 1.85, y1, math.sin(q) * 1.85), .03, BRASS, n=4)
    k = len(n.parts); D = [[V((math.cos(a) * r * (1 + .03 * math.cos(a * 12)), y, math.sin(a) * r * (1 + .03 * math.cos(a * 12)))) for a in (2 * PI * j / 36 for j in range(36))] for r, y in ((2.35, 33.0), (2.4, 33.25), (2.15, 33.9), (1.5, 34.7), (.7, 35.15), (.35, 35.3))]
    surf(n, D, COPPER, cv=True, capb=True, capa=True, smooth=50, flip=True); weather(n, k, .9, -9, 7); n.ball((0, 35.7, 0), .38, BRASS, sub=2); n.cyl((0, 36, 0), (0, 38, 0), .06, BRASS, r2=.01, n=6)
    n.poly([(0, 37.2, 0), (.05, 37.2, 1.3), (.05, 36.7, 1.1), (0, 36.7, 0), (-.05, 37.2, 0), (0, 37.2, 1.3), (0, 36.7, 1.1), (-.05, 36.7, 0)], [(0, 1, 2, 3), (7, 6, 5, 4)], BRASS, smooth=0)
    # legs: hip, high knee, long shin, spike — a spider crab standing on tiptoe
    for i, (a, kn, reach) in enumerate(((.72, 15.5, 1.0), (PI - .72, 14.6, 1.05), (PI + .70, 15.9, .98), (-.70, 15.0, 1.04))):
        c, s = math.cos(a), math.sin(a); f = lambda r, y, c=c, s=s: V((c * r * reach, y, s * r * reach)); k = len(n.parts)
        hip, kne, ank, toe = f(4.7, 10.1), f(9.6, kn), f(12.4, 6.0), f(13.6, -1.0)
        n.ball(hip, 1.25, BRASS, sub=2)
        seg = lambda A, B, r0, r1, bow: stem(n, [A, A.lerp(B, .18) + V((0, bow, 0)), A.lerp(B, .55) + V((0, bow * 1.3, 0)), A.lerp(B, .88) + V((0, bow * .5, 0)), B], [r0 * .7, r0, (r0 + r1) * .55, r1 * 1.1, r1 * .75], COPPER, m=11, res=3, shape=lambda t, b: 1 + .10 * math.cos(b * 2) + .05 * math.cos(b * 6), flat=(.85, 1.2))
        seg(hip, kne, 1.05, .78, .5); seg(kne, ank, .92, .55, .2); weather(n, k, .8, -9, i + 11)
        k2 = len(n.parts); stem(n, [ank, ank.lerp(toe, .3), ank.lerp(toe, .7), toe], [.52, .55, .34, .05], IRON, m=9, res=4, shape=lambda t, b: 1 + .08 * math.cos(b * 5)); paintover(n, k2, (LIME, lambda P, N: .75 * ss(2.6, .3, P[:, 1] + 1.5 * fn(P, 1.6))))
        for p, r in ((kne, .92), (ank, .62)):
            t = V((-s, 0, c)); n.cyl(p - t * r * .95, p + t * r * .95, r * .85, BRASS, n=18, bevel=.06); n.cyl(p - t * r * 1.08, p + t * r * 1.08, r * .40, IRON, n=10, bevel=.03)
        for q in range(5):  # spines along the thigh and shin
            u = (q + 1) / 6; p = hip.lerp(kne, u) + V((0, 1.35 - .3 * u, 0)); stem(n, [p, p + V((c * .1, .75 - .08 * q, s * .1))], [.17, .02], BRASS, m=5, res=1)
        n.cyl(f(5.6, 9.2), f(8.4, 12.7), .16, STEEL, n=7); n.cyl(f(5.2, 8.7), f(6.9, 10.8), .25, IRON, n=8)  # hydraulic ram
        n.cyl(f(9.7, 13.2), f(11.5, 8.0), .10, STEEL, n=6)
    # belly: boiler, hanging lamps, rope ladder
    n.lathe([(0, 6.2), (.7, 6.3), (1.15, 6.8), (1.25, 7.6), (1.2, 8.2)], (0, 0, 0), IRON, n=20); port(n, (0, 7.2, -1.2), (0, -.1, -1), .5); port(n, (0, 7.2, 1.2), (0, -.1, 1), .5)
    for a in (.0, PI / 2, PI, -PI / 2):
        lantern(n, (math.cos(a) * 3.7, 7.3, math.sin(a) * 3.7), .34, hang=1.0)
    ladder(n, (.0, .2, 2.2), (.0, 8.2, 2.2), .6, s=(1, 0, 0), mat=ROPE, step=.5)
    for sx in (-1, 1):
        n.tube([(sx * 3.2, 11.6, -2.2), (sx * 3.6, 13.6, -2.5), (sx * 3.6, 14.4, -2.9), (sx * 3.5, 14.5, -3.5)], [.35, .30, .32, .55], VERD, n=10)


def wreck_sub(n):
    """Submarine that broke its back. Nose towards +Z, torn end at -Z, listing."""
    random.seed(4); n.xf = Matrix.Translation((0, 1.0, 0)) @ Matrix.Rotation(-.22, 4, 'Z') @ Matrix.Rotation(-.035, 4, 'X'); k0 = len(n.parts); g = []; NZ, M = 74, 34
    for i in range(NZ + 1):
        t = i / NZ; z = -17 + 37 * t; r = 3.1 * min(1, (max(0, 1 - ((z - 10) / 10.2) ** 2) ** .55 if z > 10 else 1)) + .02; r *= 1 + .012 * (1 if (i // 3) % 2 else -1) - .10 * ss(-13, -17, z); row = []
        for j in range(M):
            a = 2 * PI * j / M; d = V((math.cos(a), math.sin(a), 0)); zz = z
            if i < 5:
                zz += (noise.noise(V((d.x * 2.2, d.y * 2.2, 5))) * 3.4 + noise.noise(V((d.x * 7, d.y * 7, 1))) * 1.4) * (1 - i / 5)
            dent = .55 * math.exp(-(((z - 2) / 3) ** 2 + ((a - 2.4) / .5) ** 2)); row.append(V((d.x * r * (1 - dent * .5), d.y * r * (1.06 - dent), zz)))
        g.append(row)
    surf(n, g, IRON, cv=True, capb=True, smooth=28)
    surf(n, [[V((p.x * .93, p.y * .93, p.z + .05)) for p in r] for r in g[:24]], PLANKD, cv=True, smooth=40, flip=True); surf(n, [g[0], [V((p.x * .93, p.y * .93, p.z + .05)) for p in g[0]]], COPPER, cv=True, smooth=0, flip=True)
    paintover(n, k0, (Mat(0x7a3f2a, .9, .2), lambda P, N: .7 * ss(.50, .66, fbm(P * np.array([1, 1, .5]), .55, 2))), (VERD, lambda P, N: .4 * ss(.60, .74, fbm(P, .4, 9))), (LIME, lambda P, N: .6 * ss(.68, .76, fbm(P, 2.6, 6)) + .7 * ss(.6, -1.4, P[:, 1] + 1.2 * fn(P, .7))))
    for i in range(6):  # bent frames sticking out of the wound
        a = .3 + i * 1.05; z = -16.0 + (i % 2); stem(n, [(math.cos(a) * 2.9, math.sin(a) * 3.0, z + 1), (math.cos(a) * 3.1, math.sin(a) * 3.2, z - 1.4), (math.cos(a) * (3.6 + .5 * (i % 3)), math.sin(a) * 3.7, z - 3.0)], [.14, .11, .05], IRON, m=5, res=3)
    for z in (-14.5, -11.5, -8.5):
        n.torus((0, 0, z), 2.78, .12, IRON, n=26, m=5, axis=(0, 0, 1))
    n.box((5.2, .14, 11), (0, -.7, -10), PLANKD, bevel=.02); n.lathe([(2.8, 0), (2.8, .15), (0, .15)], (0, 0, -5.6), COPPER, axis=(0, 0, -1), n=26); n.lathe([(.8, 0), (.8, .16), (0, .22)], (0, .3, -5.8), BRASS, axis=(0, 0, -1), n=18)
    for x, y, z in ((-1.3, 1.5, -15), (1.3, 1.6, -13.2), (0, 2.0, -11), (0, 2.1, -8)):
        n.ball((x, y, z), .24, GLOWL, sub=2); n.lathe([(.34, 0), (.1, .25), (0, .28)], (x, y + .1, z), BRASS, n=10)
    for i in range(3):
        n.box((1.2, .1, 2.2), (-1.7, -.1 + .8 * i, -11.5), PLANK, bevel=.02); n.cyl((1.6, -.6, -9 - i * 1.6), (1.6, 1.0, -9 - i * 1.6), .35, COPPER, n=12)
    k = len(n.parts)  # tower, planes, deck
    n.loft([((0, 3.2, -2.7), .1, .9), ((0, 3.9, -2.4), .75, 1.6), ((0, 4.1, -.8), 1.05, 2.0), ((0, 4.1, 1.6), 1.0, 2.0), ((0, 3.9, 3.0), .6, 1.7), ((0, 3.4, 3.5), .08, 1.2)], IRON, n=26, power=3.5, smooth=60); rail(n, [V((.95 * math.copysign(1, q), 6.05, -.8 + abs(q) * 1.1)) for q in (-2, -1, -.01)] + [V((.95, 6.05, -.8 + q * 1.1)) for q in (0, 1, 2)], .8)
    n.cyl((.2, 5.6, .8), (.2, 9.0, .8), .13, STEEL, n=9); n.cyl((-.3, 5.6, .2), (-.3, 8.0, .1), .09, STEEL, n=8); n.box((.3, .35, .45), (.2, 9.05, .9), STEEL, bevel=.05); port(n, (1.02, 4.6, .6), (1, 0, 0), .28); port(n, (-1.02, 4.6, .6), (-1, 0, 0), .28)
    n.box((1.5, .16, 26), (0, 3.22, 2), PLANKD, bevel=.03, maxedge=4)
    for sx in (-1, 1):
        n.plate((sx * 2.6, .5, 13.6), (sx * 5.2, .45, 13.1), (sx * 5.0, .40, 11.6), (sx * 2.8, .5, 11.2), IRON, thick=.22, bevel=.05)
        for i in range(3):
            port(n, (sx * 3.05, .9, -1 + 4 * i), (sx, .3, 0), .30, lit=False)
        for i in range(2):
            n.cyl((sx * 1.0, -.5 + i * 1.2, 18.2), (sx * 1.0, -.5 + i * 1.2, 18.9 - i * .2), .42, BRASS, n=14)
    paintover(n, k, (Mat(0x7a3f2a, .9, .2), lambda P, N: .5 * ss(.50, .66, fbm(P, .8, 3))), (LIME, lambda P, N: .6 * ss(.60, .70, fbm(P, 1.8, 6))))
    n.xf = Matrix.Identity(4); random.seed(6)
    lumps(n, [((random.choice((-1, 1)) * random.uniform(2.6, 3.4), random.uniform(.2, 1.4), random.uniform(-12, 16)), (0, 1, 0), random.uniform(.4, .9)) for _ in range(20)] + [((random.uniform(-1, 1.6), 4.1, z), (0, 1, 0), random.uniform(.3, .6)) for z in (-7, -5, 6, 8, 11, 13)])


def wreck_ship(n):
    """Steamer that went down by the stern: bow towards +Z, 31 m, hull paint is tintable."""
    random.seed(7); k0 = len(n.parts); g = []; NZ, K = 40, 12
    def sec(t):
        z = -15 + 30.5 * t; w = 4.75 * max(.012, 1 - max(0, (t - .42) / .58) ** 2.3) ** .8; H = 6.6 + 3.8 * t ** 2.4; return z, w, H
    for sd in (1, -1):
        g = []
        for i in range(NZ + 1):
            t = i / NZ; z, w, H = sec(t); row = []
            for j in range(K + 1):
                u = j / K; x = w * (.40 + .60 * u ** .55 + .16 * max(0, t - .5) * u ** 3) ; y = -1.2 + (H + 1.2) * u; zz = z + (2.6 * u ** 1.5) * max(0, (t - .72) / .28) ** 2; row.append(V((sd * (x + .035 * ((i // 4 + j // 3) % 2)), y, zz)))
            g.append(row)
        keel = lambda c: V((0, 5, min(c.z, 6))); surf(n, g, IVORY, smooth=20, flip=keel); surf(n, [[V((p.x * .96, p.y - .02, p.z)) for p in r] for r in g], IRON, smooth=20, flip=lambda c: c * 2 - keel(c))
        G = g if sd > 0 else G
    paintover(n, k0, (VERM, lambda P, N: (P[:, 1] < 2.6).astype(float) * .85), (Mat(0xe8dfca, .5), lambda P, N: ((P[:, 1] > 2.6) & (P[:, 1] < 3.1)).astype(float)), (Mat(0x6a3a28, .92, .1), lambda P, N: .6 * ss(.52, .74, fbm(P * np.array([1.6, .8, 1.6]), .9, 2, 4))), (LIME, lambda P, N: .8 * ss(1.6, -.6, P[:, 1] + 1.8 * fn(P, 1.6))))
    n.poly([V((s * r[-1].x * .97, r[-1].y - .55, r[-1].z)) for r in (G[0], G[8], G[16], G[24], G[31], G[37]) for s in (-1, 1)], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(5)], PLANK, maxedge=3)
    for sd in (-1, 1):  # portholes, rubbing strake, rails, anchor
        n.tube([V((sd * (r[-1].x + .05), r[-1].y, r[-1].z)) for r in G[::5]], .16, PLANKD, n=6, res=2)
        rail(n, [V((sd * r[-1].x * .97, r[-1].y, r[-1].z)) for r in G[::4]], .95, r=.035)
        for i in range(2, 34, 3):
            r = G[i]; p, q = r[8], G[i + 1][8]; port(n, (sd * (p.x + .04), p.y, p.z), (sd, -.05, (p.x - q.x) * .8), .30, lit=(i * 7 + sd) % 5 != 0, bolts=0)
            if i < 22:
                p = r[6]; port(n, (sd * (p.x + .04), p.y, p.z), (sd, -.08, 0), .26, lit=(i * 3 + sd) % 4 == 0, bolts=0)
        p = G[33][9]; n.cyl((sd * (p.x + .1), p.y - .2, p.z), (sd * (p.x + .25), p.y - 2.4, p.z), .12, IRON, n=7); n.tube([(sd * (p.x + .3), p.y - 1.8, p.z - .9), (sd * (p.x + .3), p.y - 2.45, p.z - .5), (sd * (p.x + .3), p.y - 2.6, p.z), (sd * (p.x + .3), p.y - 2.45, p.z + .5), (sd * (p.x + .3), p.y - 1.8, p.z + .9)], [.05, .13, .15, .13, .05], IRON, n=6, res=2)
    # superstructure: wheelhouse, leaning funnel, mast
    for (y, w, L, z, m) in ((6.4, 6.4, 9.0, -8, CABIN), (9.0, 4.8, 6.0, -7.4, CABIN)):
        n.box((w, 2.6, L), (0, y + 1.3, z), m, bevel=.12, seg=2); n.box((w + .9, .16, L + 1.1), (0, y + 2.65, z), PLANK, bevel=.04)
        for sd in (-1, 1):
            for i in range(int(L / 1.6)):
                port(n, (sd * w / 2, y + 1.5, z - L / 2 + 1.1 + i * 1.6), (sd, 0, 0), .30, lit=(i + (y > 8)) % 3 != 0, bolts=0)
    for x in (-1.5, -.5, .5, 1.5):
        n.box((.80, 1.0, .1), (x, 10.6, -4.38), PANE if x > -1 else GLASS, bevel=.02)
    k = len(n.parts); n.xf = Matrix.Translation((0, 11.5, -9.2)) @ Matrix.Rotation(-.20, 4, 'X') @ Matrix.Rotation(.06, 4, 'Z'); n.lathe([(1.45, 0), (1.42, 3.2), (1.42, 3.21), (1.40, 4.6), (1.40, 4.61), (1.38, 6.2), (1.52, 6.3), (1.48, 6.5), (1.25, 6.45), (1.2, 4.5)], (0, 0, 0), RED, n=26, smooth=30); paintover(n, k, (CABIN, lambda P, N: ((n_y(P) > 3.2) & (n_y(P) < 4.6)).astype(float)), (Mat(0x6a3a28, .92, .1), lambda P, N: .6 * ss(.55, .68, fbm(P, .8, 4)))); n.xf = Matrix.Identity(4)
    n.cyl((0, 7, 3.5), (.4, 18.6, 2.4), .22, PLANK, r2=.09, n=9); n.cyl((-2.2, 13.8, 3), (2.6, 14.2, 2.7), .09, PLANKD, n=6); n.lathe([(.4, 0), (.7, .1), (.8, .8), (0, .75)], (.2, 12.4, 2.95), PLANK, n=12); lantern(n, (.33, 13.6, 2.2), .3, hang=0)
    for a, b in (((.38, 18, 2.4), (0, 9.8, 16)), ((.38, 18, 2.4), (3.6, 7, -2)), ((.38, 18, 2.4), (-3.6, 7, -2))):
        n.cyl(a, b, .03, ROPE, n=4)
    lumps(n, [((random.choice((-1, 1)) * random.uniform(3.2, 5.0), random.uniform(-.1, .5), random.uniform(-13, 9)), (0, 1, 0), random.uniform(.5, 1.1)) for _ in range(18)])


def n_y(P):  # height along the tilted funnel
    return (P[:, 1] - 11.5) * math.cos(.20) - (P[:, 2] + 9.2) * math.sin(.20)


def skiff2(n):
    """Clinker dinghy, 6.5 m, bow +Z; tilt it with roll."""
    k0 = len(n.parts); g = []; NZ, S = 16, 6
    for i in range(NZ + 1):
        t = i / NZ; w = 1.35 * max(.03, math.sin(PI * (.16 + .82 * t)) ** .7 if t < .5 else max(.03, 1 - ((t - .45) / .55) ** 2.4)); H = 1.05 + .55 * (t - .4) ** 2 * 3; row = []
        for s in range(-S, S + 1):
            u = abs(s) / S; x = w * u ** .6 * (1 if s >= 0 else -1); row.append(V((x + (.04 if s % 2 else 0) * (1 if s > 0 else -1), .05 + H * u ** 1.9 + .25 * max(0, t - .8) * 3, -3.2 + 6.6 * t)))
        g.append(row)
    keel = lambda c: V((0, 1.1, c.z)); surf(n, g, IVORY, smooth=20, flip=keel); surf(n, [[p + V((-p.x * .05, .05, 0)) for p in r] for r in g], PLANK, smooth=20, flip=lambda c: c * 2 - keel(c)); paintover(n, k0, (PLANKD, lambda P, N: .8 * ss(.54, .64, fbm(P * np.array([2, 2, .5]), 1, 3))), (LIME, lambda P, N: .8 * ss(.62, .72, fn(P, 5, 8))))
    for sd in (0, -1):
        n.tube([r[sd] + V((0, .03, 0)) for r in g[::3]] + [g[-1][sd]], .055, PLANKD, n=5, res=2)
    for z, w in ((-1.6, 1.25), (0, 1.32), (1.5, 1.0)):
        n.box((w * 1.75, .07, .32), (0, .74, z), PLANK, bevel=.015)
    n.box((1.7, .85, .08), (0, .68, -3.2), PLANKD, bevel=.02); n.cyl((.5, .8, -2.2), (-.35, 1.0, 2.0), .035, PLANK, n=6); n.box((.05, .22, .7), (-.42, 1.02, 2.3), PLANK, bevel=.01); n.torus((.35, .85, .7), .28, .07, VERM, axis=(.2, 1, .2), n=16, m=6)


def bellbuoy(n):
    k0 = len(n.parts); n.lathe([(0, -.6), (.6, -.5), (1.15, -.1), (1.28, .25), (1.28, .26), (1.2, .60), (1.2, .61), (1.0, .85), (.5, .98), (0, 1.0)], (0, 0, 0), RED, n=28, smooth=35)
    paintover(n, k0, (IVORY, lambda P, N: ((P[:, 1] > .255) & (P[:, 1] < .605)).astype(float)), (LIME, lambda P, N: .85 * ss(.5, -.2, P[:, 1] + .5 * fn(P, 3))))
    for i in range(4):
        a = PI / 4 + i * PI / 2; c, s = math.cos(a), math.sin(a); n.tube([(c * .85, .88, s * .85), (c * .62, 2.0, s * .62), (c * .30, 3.05, s * .30)], .05, RED if i % 2 else IVORY, n=6, res=3)
    for y, r in ((1.6, .70), (2.4, .50)):
        n.torus((0, y, 0), r, .035, BRASS, axis=(0, 1, 0), n=20, m=5)
    n.lathe([(.44, 0), (.40, .06), (.28, .28), (.24, .50), (.12, .62), (0, .64), (0, .5)], (0, 1.62, 0), BRASS, n=20, smooth=40); n.ball((.05, 1.55, 0), .09, IRON, sub=1)
    n.lathe([(.40, 0), (.42, .06), (.2, .10)], (0, 3.02, 0), BRASS, n=16); lantern(n, (0, 3.42, 0), .28, hang=0); n.cyl((0, 3.7, 0), (0, 4.25, 0), .025, BRASS, n=5); n.ball((0, 4.3, 0), .07, BRASS, sub=1)
    n.torus((1.1, .0, .3), .22, .05, IRON, axis=(.3, 0, 1), n=12, m=5)


def bigbower(n, x, sx, H=8.6):
    """Admiralty anchor standing on its crown, shank up."""
    k0 = len(n.parts); n.tube([(x, .2, 0), (x, H * .5, 0), (x, H, 0)], [.62, .46, .36], IRON, n=8, res=3, flat=(1, 1.3))
    arc = [(x + math.cos(a) * 3.0, 3.1 + math.sin(a) * 3.35, 0) for a in np.linspace(PI * 1.06, PI * 1.94, 9)]; n.tube(arc, [.16, .34, .44, .52, .60, .52, .44, .34, .16], IRON, n=8, res=2, flat=(1.3, 1), up=(0, 0, 1))
    for e, q in ((arc[1], -1), (arc[-2], 1)):
        n.poly([(e[0] - q * .75, e[1] + .1, -.95), (e[0] - q * .75, e[1] + .1, .95), (e[0] + q * .55, e[1] + 1.9, 0), (e[0] - q * .25, e[1] - .15, 0)], [(0, 1, 2), (0, 2, 3), (1, 3, 2), (0, 3, 1)], IRON, bevel=.06)
    n.cyl((x, H - .9, -2.7), (x, H - .9, 2.7), .24, PLANKD, n=10); n.ball((x, H - .9, -2.75), .36, IRON, sub=2); n.ball((x, H - .9, 2.75), .36, IRON, sub=2); n.torus((x, H + .55, 0), .62, .15, IRON, axis=(1, 0, 0), n=20, m=7)
    paintover(n, k0, (Mat(0x7a3f2a, .9, .2), lambda P, N: .7 * ss(.45, .65, fbm(P, .7, 2))), (LIME, lambda P, N: .8 * ss(.62, .72, fbm(P, 1.5, 6)) + .7 * ss(1.8, .2, P[:, 1])), (VERD, lambda P, N: .5 * ss(.5, .7, fbm(P, .5, 9))))


def chain_arch(n):
    random.seed(1); X = 14.6; H = 9.0
    for sx in (-1, 1):
        bigbower(n, sx * X, sx, H)
    C = [V((X * math.cos(PI * t), H + .6 + 4.6 * math.sin(PI * t) ** .85, 0)) for t in np.linspace(0, 1, 400)]; d = [0]
    for a, b in zip(C, C[1:]):
        d.append(d[-1] + (b - a).length)
    N = 20; k0 = len(n.parts)
    for i in range(N):
        q = d[-1] * (i + .5) / N; j = min(range(400), key=lambda k: abs(d[k] - q)); p = C[j]; t = (C[min(j + 2, 399)] - C[max(j - 2, 0)]).normalized(); s = V((0, 0, 1)) if i % 2 else t.cross(V((0, 0, 1))); L = d[-1] / N * .74; W = .52
        path = [p + t * (math.copysign(abs(math.cos(a)) ** .75, math.cos(a)) * L) + s * (math.copysign(abs(math.sin(a)) ** .85, math.sin(a)) * W) for a in (2 * PI * k / 18 for k in range(18))]; nr = t.cross(s)
        g = [[c + ((c - p).normalized() * math.cos(b) + nr * math.sin(b)) * .175 for b in (2 * PI * m / 7 for m in range(7))] for c in path]; surf(n, g, IRON, cu=True, cv=True, smooth=60, recalc=True)
        if i % 2:
            n.cyl(p - s * W * .9, p + s * W * .9, .09, IRON, n=6)
        if i % 3 == 1:
            lantern(n, p - V((0, 1.55, 0)), .30, hang=.75)
    paintover(n, k0, (Mat(0x7a3f2a, .9, .2), lambda P, N: .55 * ss(.45, .65, fbm(P, .8, 2)) * (P[:, 1] > 9.4)), (LIME, lambda P, N: .5 * ss(.62, .72, fbm(P, 1.7, 6))), (VERD, lambda P, N: .4 * ss(.55, .7, fbm(P, .6, 9)) * (P[:, 1] > 9.4)))
    lumps(n, [((sx * X + random.uniform(-2.2, 2.6), .05, random.uniform(-1.4, 1.4)), (0, 1, 0), random.uniform(.35, .8)) for sx in (-1, 1) for _ in range(7)])
    for sx in (-1, 1):  # weed hanging off the stocks
        for i in range(6):
            z = -2.4 + i * .95; stem(n, [(sx * X, H - 1.0, z), (sx * X + .1, H - 1.9, z + .05), (sx * X, H - 2.6 - (i % 3) * .6, z)], [.07, .09, .015], ALGA, m=4, res=2, flat=(1.6, .5))


def lampline(n):
    """Street lamp after an anglerfish: arm reaches towards +X."""
    k0 = len(n.parts); stem(n, [(0, -.6, 0), (0, .5, 0), (.05, 2.4, 0), (0, 4.6, 0), (.25, 6.4, 0), (1.0, 7.25, 0), (1.75, 7.1, 0), (2.05, 6.5, 0)], [.34, .20, .13, .11, .10, .08, .06, .05], COPPER, m=8, res=3, shape=lambda t, a: 1 + .12 * math.cos(a * 4)); n.lathe([(.55, -.1), (.52, .12), (.30, .30), (.24, .7), (.18, .8)], (0, 0, 0), IRON, n=14); weather(n, k0, .8, .5, 3)
    for y in (1.6, 3.2, 4.9):
        n.torus((.03, y, 0), .16, .035, BRASS, axis=(0, 1, 0), n=12, m=5)
    fin(n, (.10, 5.6, 0), (-.75, .8, 0), (0, 0, 1), 1.0, .9, 4, VERD, BRASS, bend=.0); n.lathe([(.34, 0), (.30, .12), (.12, .30), (0, .34)], (2.05, 6.42, 0), COPPER, n=14); n.ball((2.05, 6.18, 0), (.23, .30, .23), GLOWL, sub=2)
    for i in range(5):
        a = i * 1.26; n.tube([(2.05 + math.cos(a) * .15, 5.95, math.sin(a) * .15), (2.05 + math.cos(a) * .24, 5.65, math.sin(a) * .24), (2.05 + math.cos(a) * .2, 5.35, math.sin(a) * .2)], [.03, .022, .008], BRASS, n=4, res=1)


def ramp2(n):
    """Slipway: long narrow boards, copper lips where wheels strike, brass rails, lamps at the top."""
    S = 9; prof = [(11 * i / S, 2.3 * (i / S) ** 1.7) for i in range(S + 1)]; random.seed(3); f = lambda q: float(np.interp(q, *zip(*prof)))
    for k in range(10):
        x0 = -3.5 + .7 * k; cut = random.choice((3, 4, 5, 6)); m = random.choice((PLANK, PLANK, PLANKD))
        for i, ((z0, y0), (z1, y1)) in enumerate(zip(prof, prof[1:])):
            if i == cut:
                m = PLANKD if m is PLANK else PLANK
            n.plate((x0 + .015, y0 + .02, z0), (x0 + .685, y0 + .02, z0), (x0 + .685, y1 + .02, z1), (x0 + .015, y1 + .02, z1), m, thick=.07)
    for z0, z1 in ((.05, 1.25), (9.9, 10.98)):  # copper lips
        for k in range(4):
            x0 = -3.5 + 1.75 * k; n.plate((x0 + .02, f(z0) + .10, z0), (x0 + 1.73, f(z0) + .10, z0), (x0 + 1.73, f(z1) + .10, z1), (x0 + .02, f(z1) + .10, z1), COPPER, thick=.03)
            for q in (.15, .6, 1.15, 1.6):
                for z in (z0 + .12, z1 - .12):
                    n.box((.07, .03, .07), (x0 + q, f(z) + .125, z), BRASS, bevel=0)
    for i in range(4):  # lit chevrons: this way up
        z = 2.4 + i * 1.9
        for sx in (-1, 1):
            n.poly([(sx * .05, f(z + 1.1) + .14, z + 1.1), (sx * 1.7, f(z) + .14, z), (sx * 1.7, f(z + .5) + .14, z + .5), (sx * .05, f(z + 1.6) + .14, z + 1.6)], [(0, 1, 2, 3) if sx < 0 else (3, 2, 1, 0)], Mat(0xffb02e, .5, .1, emis=.40), smooth=0, recalc=False)
    for x in (-3.4, -1.1, 1.1, 3.4):
        for z, y in prof[3::2]:
            n.cyl((x, -.2, z), (x, y - .04, z), .09, PLANKD, n=6)
        n.cyl((x, -.2, prof[-1][0]), (x, 2.25, prof[-1][0]), .12, PLANKD, n=7); n.beam((x, 0, 6.2), (x, 2.2, 10.9), .1, PLANK)
    for x in (-3.55, 3.55):
        n.tube([(x, y + .10, z) for z, y in prof], .08, BRASS, n=7, res=2); lantern(n, (x, 2.62, 11), .16, hang=0)


def seahorse(n, x, sx, H=11.4):
    """Bony-ringed seahorse column facing the road, tail curled at its foot."""
    k0 = len(n.parts); f = lambda a, y: (x - sx * a, y, 0); s = H / 11.4
    body = [f(.9, 1.05), f(.35, .55), f(-.35, .75), f(-.55, 1.5), f(-.05, 2.1), f(.55, 1.75), f(.75, 1.0), f(.1, .42), f(-.9, .55), f(-1.35, 1.7), f(-1.1, 3.3), f(-.45, 4.8), f(.25, 6.2), f(.35, 7.5), f(-.2, 8.6), f(-.55, 9.4), f(-.25, 10.15)]
    rad = [.14, .19, .23, .27, .31, .35, .40, .46, .55, .66, .82, 1.05, 1.28, 1.20, .85, .66, .62]
    C, R = curve(body, rad, 6); L = len(C); g = rings(C, R, 12, shape=lambda t, a: (1 + .13 * max(0, math.sin(t * 118)) ** 2) * (1 + .09 * math.cos(a * 6)), up=(0, 0, 1)); surf(n, g, COPPER, cv=True, capa=True, capb=True, smooth=40, recalc=True); weather(n, k0, .7, 1.2, 5)
    paintover(n, k0, (IVORY, lambda P, N: .85 * ss(.2, .8, N[:, 0] * -sx) * ss(3.0, 5.0, P[:, 1])))
    k = len(n.parts); stem(n, [f(-.65, 9.9), f(-.25, 10.45), f(.35, 10.35), f(1.0, 9.85), f(1.7, 9.35), f(2.25, 9.0), f(2.45, 8.9)], [.45, .72, .66, .42, .27, .25, .36], COPPER, m=14, res=4, shape=lambda t, a: 1 + .06 * math.cos(a * 6), recalc=True, base=True); weather(n, k, .5, -9, 2)
    for q in (-1, 1):
        n.torus(V(f(.25, 10.45)) + V((0, 0, q * .60)), .24, .07, BRASS, axis=(0, .1, q), n=18, m=6); n.ball(V(f(.25, 10.45)) + V((0, 0, q * .56)), .20, PANE, sub=2)
        fin(n, V(f(-.55, 6.6)) + V((0, 0, q * .7)), (sx * .75, .25, q * .9), (0, 1, 0), 1.7, 1.8, 5, VERD, BRASS)
    for i in range(6):  # coronet + crest
        a = -.55 + i * .24; b = V(f(-.10 - .22 * i, 10.95 - .10 * i * i * .5)); stem(n, [b, b + V((sx * math.sin(a) * .5, .75 - .06 * i, 0))], [.17, .02], BRASS, m=6, res=1)
    fin(n, f(-1.25, 6.0), (sx, .15, 0), (0, 1, 0), 1.9, 2.8, 7, VERD, BRASS, bend=.0)
    lantern(n, f(2.35, 8.0), .42, hang=.45); n.lathe([(1.9, -.6), (1.9, .25), (1.7, .4), (0, .45)], (x, 0, 0), STONE, n=20, smooth=15)
    return g


def gate(n):
    random.seed(2)
    for sx in (-1, 1):
        seahorse(n, sx * 12.4, sx)
    n.tube([(-13.0, 10.9, 0), (-8, 12.0, 0), (0, 12.5, 0), (8, 12.0, 0), (13.0, 10.9, 0)], .20, COPPER, n=9, res=6); n.tube([(-13.0, 10.2, 0), (-8, 10.9, 0), (0, 11.2, 0), (8, 10.9, 0), (13.0, 10.2, 0)], .12, BRASS, n=8, res=6)
    for i in range(-6, 7):
        x = i * 1.8; y = 12.5 - .012 * x * x; n.torus((x, y - .72, 0), .46, .06, BRASS, axis=(0, 0, 1), n=16, m=5)
    scallop(n, (0, 10.3, .28), (0, 1, 0), (1, 0, 0), 4.6, 1.02, ribs=11, dome=.12, thick=.25, seg=6); scallop(n, (0, 10.3, -.28), (0, 1, 0), (-1, 0, 0), 4.6, 1.02, ribs=11, dome=.12, thick=.25, seg=6)
    for q in (-1, 1):
        n.ball((0, 10.75, q * .62), .52, GLOWL, sub=3); n.torus((0, 10.75, q * .58), .60, .10, BRASS, axis=(0, 0, 1), n=22, m=6)
        for sx in (-1, 1):
            stem(n, [(sx * 3.4, 11.6, q * .1), (sx * 4.8, 12.9, q * .1), (sx * 6.2, 12.6, q * .1), (sx * 6.5, 11.9, q * .1), (sx * 5.9, 11.7, q * .1)], [.24, .20, .16, .12, .08], BRASS, m=6, res=4)
    for i in range(11):
        x = -8.4 + 1.68 * i; y = 10.95 - .010 * x * x
        if abs(x) > 1:
            lantern(n, (x, y - .75, 0), .22, hang=.45)
        else:
            continue
    for sx in (-1, 1):
        for i in range(4):
            n.cyl((sx * 12.4, .4, 0), (sx * (10.6 + i), -.1, 1.6 - (i % 2) * 3.2), .10, ROPE, n=4)


def lastlight(n):
    """The lock that will hold the sea back: twin lighthouses, colossal half-open gates, terraces of people's lights. 22 m road gap along Z."""
    random.seed(1)
    for sx in (-1, 1):
        n.xf = Matrix.Diagonal((sx, 1, 1, 1)); k0 = len(n.parts)
        g = []  # quay wall, battered, coursed
        for i in range(27):
            z = -8 + 78 * i / 26; g.append([V((11.4 + .10 * y * .35 + (.10 if (i + j) % 2 else 0) + (1.2 if y > 12.9 else 0), y, z)) for j, y in enumerate((-1, 1, 3.2, 5.4, 7.6, 9.8, 12.0, 13.0, 13.9))])
        surf(n, g, STONE, smooth=15, flip=lambda c: V((60, c.y, c.z))); n.poly([(12.9, 13.9, -8), (12.9, 13.9, 70), (22, 13.9, 70), (22, 13.9, -8)], [(3, 2, 1, 0)], STONE, maxedge=8); n.poly([(11.4, -1, -8), (13, 13.9, -8), (22, 13.9, -8), (26, -1, -8)], [(0, 1, 2, 3)], STONE, maxedge=4)
        n.poly([(22, 13.9, -8), (22, 13.9, 70), (30, -1, 70), (30, -1, -8)], [(0, 1, 2, 3)], STONE, maxedge=9)
        paintover(n, k0, (LIMED, lambda P, N: .6 * ss(.45, .65, fbm(P, .25, 3))), (ALGA, lambda P, N: .75 * ss(6, 1, P[:, 1] + 3 * fn(P, .3))), (VERD, lambda P, N: .5 * ss(.58, .7, fbm(P * np.array([1, .25, 1]), .4, 8))))
        for lv, (y, d) in enumerate(((4.2, 1.7), (8.8, 1.5))):  # terraces with railings and lit arches
            n.box((d, .3, 60), (11.6 - d / 2 + .4, y, 35), PLANK, bevel=.04, maxedge=12); rail(n, [V((12.0 - d + .08, y + .15, 6 + 5.8 * i)) for i in range(11)], 1.0, r=.05)
            for i in range(11):
                z = 8 + 5.6 * i; n.box((.35, 2.3, 1.7), (11.52 + .035 * y, y + 1.45, z), PANE if (i + lv) % 4 else PLANKD, bevel=.06); n.torus((11.40 + .035 * y, y + 2.55, z), .95, .13, BRASS, axis=(1, 0, 0), n=10, m=4)
                n.beam((11.8, y - 1.3, z + 2.8), (12.2 - d, y - .1, z + 2.8), .16, PLANKD)
                if i % 2:
                    lantern(n, (12.05 - d, y - .85, z + 2.8), .26, hang=.5)
        # the crowd: little domed hoods in rows
        for i in range(40):
            y = random.choice((4.35, 8.95, 13.95)); n.lathe([(.26, 0), (.24, .7), (.27, 1.15), (.14, 1.3), (.2, 1.5), (.15, 1.75), (0, 1.82)], (random.uniform(10.75, 11.3) if y < 13 else random.uniform(13.2, 14), y, random.uniform(5, 66)), random.choice((RED, SULPH, Mat(0x2f6a70, .8), IVORY, COPPER)), n=5, smooth=50)
        # lighthouse
        cx, cz = 17.5, -1.0; k1 = len(n.parts); T = [[V((cx + math.cos(a) * r, y, cz + math.sin(a) * r)) for a in (2 * PI * j / 32 for j in range(32))] for y, r in ((8, 5.6), (14.0, 5.0), (14.01, 4.5), (20, 3.9), (20.01, 3.9), (26, 3.4), (26.01, 3.4), (32, 3.05), (32.01, 3.05), (34.5, 3.0), (35.3, 3.6), (36, 4.5))]; surf(n, T, IVORY, cv=True, smooth=30, flip=True); paintover(n, k1, (RED, lambda P, N: (((P[:, 1] > 20.005) & (P[:, 1] < 26.005)) | (P[:, 1] > 32.005)).astype(float)), (LIMED, lambda P, N: .5 * ss(.58, .72, fbm(P * np.array([1.6, .3, 1.6]), .6, 4))))
        for i in range(8):
            a = -2.4 + i * .35; y = 16 + i * 2.2; r = 4.5 - (y - 14) * .083; port(n, (cx + math.cos(a) * r, y, cz + math.sin(a) * r), (math.cos(a), 0, math.sin(a)), .48, bolts=0, deep=.2)
        n.lathe([(5.2, 0), (5.3, .2), (5.2, .45), (0, .45)], (cx, 36, cz), BRASS, n=32); rail(n, [V((cx + math.cos(2 * PI * i / 18) * 5.0, 36.4, cz + math.sin(2 * PI * i / 18) * 5.0)) for i in range(19)], 1.2, r=.06)
        n.lathe([(1.0 + 1.3 * math.sin(PI * (i + .5) / 9) + (.15 if i % 2 else 0), 37.2 + 4.6 * i / 8) for i in range(9)], (cx, 0, cz), Mat(0xffdf9a, .1, .1, emis=1.0), n=20, smooth=15)
        for i in range(10):
            a = 2 * PI * i / 10; n.cyl((cx + math.cos(a) * 2.9, 36.4, cz + math.sin(a) * 2.9), (cx + math.cos(a) * 2.9, 42.2, cz + math.sin(a) * 2.9), .09, BRASS, n=5)
        k = len(n.parts); n.lathe([(3.6, 42), (3.7, 42.4), (3.2, 43.6), (2.1, 44.9), (.9, 45.6), (0, 45.8)], (cx, 0, cz), COPPER, n=28); weather(n, k, .9, -9, 7); n.ball((cx, 46.4, cz), .6, BRASS, sub=2); n.cyl((cx, 46.8, cz), (cx, 50, cz), .1, BRASS, r2=.02, n=6)
        # lock gate leaf, swung open along the approach: riveted copper, ribbed, with a scallop wheel
        A, B = V((11.7, 0, -6.5)), V((14.5, 0, -20.5)); d = (B - A).normalized(); nr = V((-d.z, 0, d.x)); nr = nr if nr.x < 0 else -nr; L = (B - A).length; k = len(n.parts)
        bow = lambda u: nr * (1.1 * math.sin(PI * u)); face = [[A + d * (L * u) + bow(u) + V((0, y, 0)) for y in np.linspace(-1, 24 + 1.6 * math.sin(PI * u), 7)] for u in np.linspace(0, 1, 13)]
        surf(n, face, COPPER, smooth=40, flip=lambda c: c - nr); surf(n, [[p - nr * .7 for p in r] for r in face], COPPER, smooth=40, flip=lambda c: c + nr)
        surf(n, [[r[-1], r[-1] - nr * .7] for r in face], COPPER, smooth=0, flip=lambda c: c - V((0, 1, 0))); surf(n, [[p, p - nr * .7] for p in face[-1]], COPPER, smooth=0, flip=lambda c: c - d); weather(n, k, .85, 5, 5)
        for y in (1.5, 6, 10.5, 15, 19.5, 23.6):
            n.tube([A + d * (L * u) + bow(u) + nr * .15 + V((0, y + (1.6 * math.sin(PI * u) if y > 23 else 0), 0)) for u in np.linspace(0, 1, 6)], .30, BRASS if y > 23 else IRON, n=6, res=2)
        for u in (0, .25, .5, .75, 1):
            n.beam(A + d * (L * u) + bow(u) + nr * .1 + V((0, -1, 0)), A + d * (L * u) + bow(u) + nr * .1 + V((0, 24, 0)), .42, IRON)
        c = A + d * (L * .5) + bow(.5) + nr * .7 + V((0, 12.8, 0)); n.torus(c, 2.6, .30, BRASS, axis=nr, n=32, m=8); n.torus(c, 1.0, .20, BRASS, axis=nr, n=22, m=7); q = nr.cross(V((0, 1, 0)))
        for i in range(8):
            a = PI * i / 4; e = V((0, math.cos(a), 0)) + q * math.sin(a); n.cyl(c + e * .9, c + e * 3.2, .14, BRASS, n=6); n.ball(c + e * 3.25, .26, BRASS, sub=1)
        n.cyl(A + V((0, -1, 0)), A + V((0, 25, 0)), .9, IRON, n=14)
    n.xf = Matrix.Identity(4)
    n.tube([(-13.5, 21, -1), (-7, 25.5, -1), (0, 27, -1), (7, 25.5, -1), (13.5, 21, -1)], .55, COPPER, n=10, res=6); n.tube([(-13.5, 18.5, -1), (-7, 22.6, -1), (0, 24, -1), (7, 22.6, -1), (13.5, 18.5, -1)], .35, BRASS, n=8, res=6)
    for i in range(-6, 7):
        x = i * 2.0; y = 27 - .033 * x * x; n.cyl((x, y, -1), (x, y - 2.9, -1), .14, BRASS, n=6)
        if i % 2:
            lantern(n, (x, y - 4.7, -1), .42, hang=1.2)
    scallop(n, (0, 23.8, -1.4), (0, 1, -.05), (-1, 0, 0), 7.5, 1.0, ribs=13, dome=.14, thick=.3); scallop(n, (0, 23.8, -.6), (0, 1, .05), (1, 0, 0), 7.5, 1.0, ribs=13, dome=.14, thick=.3); n.ball((0, 24.6, -2.2), .9, GLOWL, sub=3); n.ball((0, 24.6, .2), .9, GLOWL, sub=3)
    for sx in (-1, 1):  # signal flags from the arch to the towers
        for i in range(12):
            t = (i + .5) / 12; p = V((sx * (4 + 9.5 * t), 31 + 4.5 * t - 3.2 * math.sin(PI * t), -1.3)); m = (VERM, SULPH, Mat(0xe8e2d2, .9), Mat(0x2f7f90, .9))[i % 4]; n.poly([p, p + V((sx * .7, .1, 0)), p + V((sx * .35, -1.1, .1)), p + V((0, 0, .03)), p + V((sx * .7, .1, .03)), p + V((sx * .35, -1.1, .13))], [(0, 1, 2), (5, 4, 3)], m, smooth=0, recalc=False)


SMALL, MED, BIG = dict(ao=.9, rays=22), dict(ao=1.6, rays=22), dict(ao=5, rays=20)
_K = {
    'SMALL': [coral_brain, anemone, clam, tubeworms, boulder_a, boulder_b, boulder_c, pillow, skiff2, bellbuoy, lampline, ramp2],
    'MED': [coral_fan, coral_table, coral_tree, coral_tube, kelp, whale, bellhouse, hullhouse, shellshop, masthouse, berg, chain_arch, gate, conch, ammonite, jelly, smoker],
    'BIG': [angler, reef_a, reef_b, pinnacle, reef_arch, standing_wave, walker, wreck_sub, wreck_ship, lastlight, seamount_a, seamount_b]}
JOBS = {f.__name__: ((lambda f=f: made(f)), dict(globals()[k])) for k, L in _K.items() for f in L}
JOBS['coral_fan'][1].update(ao=.6); JOBS['anemone'][1].update(ao=.35); JOBS['jelly'][1].update(ground=False, ao=1.5); JOBS['kelp'][1].update(ao=1.0); JOBS['seamount_a'][1].update(ao=40); JOBS['seamount_b'][1].update(ao=40)
for k in ('bellhouse', 'hullhouse', 'shellshop', 'masthouse'):
    JOBS[k][1].update(ao=.9)
for k in ('walker', 'wreck_ship', 'wreck_sub'):
    JOBS[k][1].update(ao=2.2)
JOBS['lastlight'][1].update(ao=3)
