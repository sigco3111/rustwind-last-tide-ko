# The Drowned: deep-sea predators on wheels, plus weapons, bolt-ons, pickups and road hazards.
# Game frame: +X left, +Y up, +Z forward, metres. See ART.md for the shape language.
from kit import *
from reused import mirror

WET = Mat(0x0d2029, .20, .15, edge=.35, edgecol=0x4a6470)       # wet black skin
WET2 = Mat(0x1b3540, .32, .1, edge=.3, edgecol=0x58707a)        # paler skin between the plates
BELLY = Mat(0x55686a, .42, .0)
SLATE = Mat(0x26343b, .46, .25, edge=.45, edgecol=0x7d929a)
MEMB = Mat(0x24383e, .40, .0)                                  # fin membrane
PALE = Mat(0xbdb296, .62, .0, edge=.45, edgecol=0xf2ead2)       # carapace, bone
PALED = Mat(0x877b64, .75, .0, edge=.3, edgecol=0xc9bd9f)
SHELLP = Mat(0xd8d0bc, .48, .05, paint=1.0, edge=.5, edgecol=0xf4ecd8)  # carapace that takes the unit's colour
TOOTH = Mat(0xe9dfc2, .22, .0)
BARN = Mat(0xb9b6a6, .9, .0)
KELP = Mat(0x27331a, .55, .0)
KELPL = Mat(0x4d5a24, .5, .0)
SUIT = Mat(0x12222b, .5, .05, edge=.3, edgecol=0x3c4d55)
GLOVE = Mat(0x3a2f27, .6, .0)
COPPER = Mat(0x8f4f2c, .34, .9, edge=.55, edgecol=0xf0b184)
BRASS = Mat(0xa9762c, .30, .95, edge=.5, edgecol=0xffdf9a)
VERD = Mat(0x3c7a6c, .72, .35, edge=.5, edgecol=0xb98a54)
IVORY = Mat(0xe8dfc8, .35, .05, edge=.5, edgecol=0xa9762c)
VERM = Mat(0xb8341c, .38, .1, edge=.5, edgecol=0xf0b184)
PETROL = Mat(0x17424c, .4, .15, edge=.4, edgecol=0xa9762c)
ROPE = Mat(0xa08c62, .95, .0)
WOODS = Mat(0x5a4632, .8, .0, edge=.35, edgecol=0x9a8260)
PEARL = Mat(0xf0dcd8, .16, .25)
COLD = Mat(0x0a86ac, .3, 0, emis=.88)
CYAN = Mat(0x0a86ac, .3, 0, emis=.69)
GILL = Mat(0xb80c18, .4, 0, emis=.62)
AMBER = Mat(0xd8660a, .3, 0, emis=.66)
RED = Mat(0xc80404, .4, 0, emis=.74)
WARM = Mat(0xffb84a, .4, 0, emis=1.0)
VIOLET = Mat(0x7a1fe0, .4, 0, emis=.66)

U = random.uniform


# ───────── helpers ─────────
def cr(keys, per):
    """Catmull-Rom through rows of numbers."""
    out = []
    for i in range(len(keys) - 1):
        a, b, c, d = keys[max(i - 1, 0)], keys[i], keys[i + 1], keys[min(i + 2, len(keys) - 1)]
        for j in range(per):
            t = j / per
            out.append(tuple(.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t ** 3) for p, q, r, s in zip(a, b, c, d)))
    out.append(tuple(keys[-1]))
    return out


def dye(n, fn, k=1):
    """Recolour the last k parts added to a node: fn(x, y, z, noise) -> (colour, amount)."""
    for i in range(len(n.parts) - k, len(n.parts)):
        P, N, C, M = n.parts[i]; C = C.copy(); memo = {}
        for j, q in enumerate(P):
            key = (round(float(q[0]), 3), round(float(q[1]), 3), round(float(q[2]), 3))
            if key not in memo:
                memo[key] = fn(*key, lambda f, o=0: noise.noise(V((key[0] * f + o, key[1] * f, key[2] * f))))
            c, t = memo[key]; t = min(max(t, 0), 1); C[j] = C[j] * (1 - t) + np.array(c) * t
        n.parts[i] = (P, N, C, M)


def outward(nodes):
    """Turn closed parts whose faces ended up pointing inwards (the automatic guess fails on some rings and bells)."""
    for n in nodes:
        for i, (P, N, C, M) in enumerate(n.parts):
            T = P.reshape(-1, 3, 3).astype(float); T = T - T.reshape(-1, 3).mean(0)
            g = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); area = np.linalg.norm(g, axis=1).sum()
            if area < 1e-12 or np.linalg.norm(g.sum(0)) > .02 * area: continue      # an open sheet: leave it
            if (T.mean(1) * g).sum() < 0:
                o = np.arange(len(P)).reshape(-1, 3)[:, ::-1].ravel(); n.parts[i] = (P[o], -N[o], C[o], M[o]); outward.count += 1
    return nodes


outward.count = 0
DUSKY, BRUISE, CREAM, ABYSS = lin(0x34303c), lin(0x6a3d3a), lin(0xd9cfb4), lin(0x0a171d)


class Hull:
    """A body lofted along z from keys (z, y, half width, half height) that can be asked for surface points."""
    def __init__(s, keys, per=4, power=2.3):
        s.rows, s.p = cr(keys, per), power

    def at(s, z):
        R = s.rows
        inc = R[-1][0] > R[0][0]
        for a, b in zip(R, R[1:]):
            lo, hi = (a, b) if inc else (b, a)
            if lo[0] <= z <= hi[0]:
                t = (z - lo[0]) / max(hi[0] - lo[0], 1e-6)
                return tuple(p + (q - p) * t for p, q in zip(lo, hi))
        return R[0] if abs(z - R[0][0]) < abs(z - R[-1][0]) else R[-1]

    def pt(s, z, deg, k=1.0):
        """deg: 0 = left side (+X), 90 = top."""
        a = math.radians(deg)
        _, y, w, h = s.at(z)
        c, d = math.cos(a), math.sin(a)
        q = (abs(c) ** s.p + abs(d) ** s.p) ** (-1 / s.p) * k
        return V((c * q * w, y + d * q * h, z))

    def nrm(s, z, deg):
        a, b = s.pt(z, deg - 3), s.pt(z, deg + 3)
        c, d = s.pt(z - .02, deg), s.pt(z + .02, deg)
        n = (b - a).cross(d - c)
        if n.length < 1e-9:
            return V((0, 1, 0))
        n.normalize()
        return n if n.dot(s.pt(z, deg) - V((0, s.at(z)[1], z))) > 0 else -n

    def skin(s, n, mat, seg=0.0, each=2, a=None, b=None, k=1.0, res=24, **kw):
        """seg: depth of the creases every `each` rows. a..b limits z."""
        S = []
        for i, (z, y, w, h) in enumerate(s.rows):
            if a is not None and not (a <= z <= b):
                continue
            m = k * (1 - seg * (1 if i % each == 0 else 0))
            S.append(((0, y, z), max(w * m, .001), max(h * m, .001)))
        n.loft(S, mat, n=res, power=s.p, **kw)


def spike(n, p, d, L, r, mat=TOOTH, curl=(0, 0, 0), m=5, res=2):
    """Tooth or spine: a thin horn from p along d, bending by curl."""
    p, d, c = V(p), V(d).normalized(), V(curl)
    n.tube([p - d * r * .6, p + d * L * .45 + c * L * .18, p + d * L + c * L * .75], [r, r * .66, r * .06], mat, n=m, res=res, smooth=70)


def barnacle(n, p, nr, r):
    n.lathe([(r, -r * .2), (r * .62, r * .75), (r * .38, r * .8), (r * .28, r * .35), (0, r * .3)], p, BARN, axis=nr, n=5, smooth=0)


def barnacles(n, hull, count, z0, z1, a0, a1, r=(.012, .03)):
    for _ in range(count):
        z, a = U(z0, z1), U(a0, a1)
        for _ in range(random.randint(1, 3)):
            q, b = z + U(-1, 1) * r[1] * 2.2, a + U(-1, 1) * 6
            barnacle(n, hull.pt(q, b), hull.nrm(q, b), U(*r))


def fin(n, root, tips, mat=MEMB, rib=PALE, r=.008, thick=.006, notch=.16):
    """Rayed fin: bony rays from root points to tips, membrane with a scalloped edge between them."""
    root, tips = [V(p) for p in root], [V(p) for p in tips]
    vs, fs = [], []
    for i, (a, b) in enumerate(zip(root, tips)):
        vs += [a, a.lerp(b, .55), b]
        if i + 1 < len(root):
            m0, m1 = (a + root[i + 1]) / 2, (b + tips[i + 1]) / 2
            vs += [m0, m0.lerp(m1, .55), m0.lerp(m1, 1 - notch)]
    for i in range((len(vs) // 3) - 1):
        o = i * 3
        fs += [(o, o + 3, o + 4, o + 1), (o + 1, o + 4, o + 5, o + 2)]
    n.poly(vs, fs, mat, thick=thick, smooth=60)
    for a, b in zip(root, tips):
        d = b - a
        n.tube([a - d * .04, a + d * .5, b + d * .05], [r * 1.5, r, r * .25], rib, n=5, res=2)


def ring_teeth(n, c, R, count, L, r, z, inward=.75, phase=0.0, mat=TOOTH, fwd=.55, sq=1.0):
    """Teeth round a circular mouth facing +Z, leaning in."""
    for i in range(count):
        a = 2 * PI * (i + phase) / count
        o = V((math.cos(a), math.sin(a) * sq, 0))
        spike(n, V(c) + V((o.x * R, o.y * R, z)), -o * inward + V((0, 0, fwd)), L * U(.8, 1.15), r, mat, curl=-o * .35)


def tyre(n, c, R, w, count=22, hooks=True, spokes=9, rim=PALED, hub=COPPER, twist=.5, sp=PALE, seg=36):
    """Sealskin tyre with hooked tread; curved cartilage spokes."""
    c = V(c); r = w * .5
    n.torus(c, R - r * .95, r, Mat(0x12181b, .7, 0), n=seg, m=11, flat=.25)
    for i in range(count):  # overlapping scales, swept like a fish's flank
        a = 2 * PI * i / count
        for u, ph in ((-.36, 0), (0, .5), (.36, 0)):
            b = a + ph * 2 * PI / count; e = V((0, math.cos(b), math.sin(b))); t = V((0, -math.sin(b), math.cos(b))); L = PI * R / count
            q = c + e * (R - .012 - abs(u) * w * .16) + V((u * w, 0, 0)); x = V((w * .19, 0, 0)); up = e * .020
            n.poly([q - x - t * L, q + x - t * L, q + x + t * L * .3, q + t * L * 1.15, q - x + t * L * .3, q - x - t * L + up * .1, q + x - t * L + up * .1, q + x + t * L * .3 + up * .8, q + t * L * 1.15 + up, q - x + t * L * .3 + up * .8],
                   [(5, 6, 7, 8, 9), (0, 1, 6, 5), (1, 2, 7, 6), (2, 3, 8, 7), (3, 4, 9, 8), (4, 0, 5, 9)], WET2, smooth=0)
    ri = R - w * .92
    n.lathe([(ri + .025, -w * .32), (ri - .012, -w * .26), (ri - .022, 0), (ri - .012, w * .26), (ri + .025, w * .32)], c, rim, axis=(1, 0, 0), n=seg)
    n.lathe([(0, -w * .55), (.03, -w * .53), (.055, -w * .3), (.06, 0), (.055, w * .3), (.03, w * .53), (0, w * .55)], c, hub, axis=(1, 0, 0), n=16)
    for i in range(spokes):
        a = 2 * PI * i / spokes
        P = [c + V(((1 - t) * w * .18 * (1 if i % 2 else -1), math.cos(a + twist * t) * (.045 + (ri - .045) * t), math.sin(a + twist * t) * (.045 + (ri - .045) * t))) for t in (0, .4, .75, 1)]
        n.tube(P, [R * .062, R * .036, R * .03, R * .05], sp, n=7, res=3)


# ───────── 1. lamprey: the raiders' bike ─────────
F, B, WR = .86, -.74, .355


def lamprey():
    random.seed(11)
    b = Node('body', )
    body = Hull([(-1.52, 1.13, .012, .03), (-1.36, 1.03, .035, .07), (-1.14, .93, .065, .085), (-.90, .875, .092, .088), (-.66, .83, .118, .085), (-.42, .74, .135, .090),
                 (-.20, .70, .15, .13), (.02, .695, .165, .195), (.20, .735, .150, .19), (.34, .80, .115, .145), (.43, .85, .09, .11)], per=3, power=2.2)
    body.skin(b, WET, seg=.075, each=2, res=22, smooth=60)
    dye(b, lambda x, y, z, f: (lin(0x4d6a70), .9 if f(16, 5) > .34 else max(0, f(5)) * .9))
    # belly plates below, one per segment
    for i in range(7):
        z = -.36 + i * .105; _, y, w, h = body.at(z)
        b.loft([((0, y - h * .55, z - .05), w * .80, h * .52), ((0, y - h * .62, z - .01), w * .92, h * .60), ((0, y - h * .60, z + .055), w * .86, h * .55)], BELLY if i % 2 else PALED, n=16, power=2.2)
    # dorsal ridge of small plates, then the long tail fin
    for i in range(8):
        z = .30 - i * .055; p = body.pt(z, 90)
        b.loft([((0, p.y - .01, z - .035), .012, .008), ((0, p.y + .006, z - .012), .034, .022), ((0, p.y - .004, z + .03), .03, .012)], SHELLP, n=8, power=2)
    zs = [-.56 - i * .105 for i in range(10)]
    fin(b, [body.pt(z, 90) - V((0, .01, 0)) for z in zs], [body.pt(z, 90) + V((0, .09 + .22 * math.sin(PI * min(1, (i + 1) / 8.5)) ** 1.0, -.10 - .012 * i)) for i, z in enumerate(zs)], r=.007)
    fin(b, [body.pt(z, 270) + V((0, .01, 0)) for z in (-1.14, -1.24, -1.34, -1.44)], [body.pt(z, 270) + V((0, -.11 - .02 * i, -.13)) for i, z in enumerate((-1.14, -1.24, -1.34, -1.44))], r=.006)

    def side(n):
        # gills: seven slits, each with a lip of skin over a red glow
        for i in range(6):
            z = .245 - i * .062
            P = [body.pt(z - .010 * abs(t), a, 1.0) for t, a in ((-2, -34), (-1, -14), (0, 6), (1, 26), (2, 42))]
            n.tube([p + V((.001, 0, 0)) for p in P], [.003, .0105, .013, .0105, .003], GILL, n=4, res=2)
            n.tube([p + V((.010, 0, .014)) for p in P], [.004, .012, .015, .012, .004], WET2, n=4, res=2)
        # rib cage that is also the frame: from the spine round the belly to the foot pegs
        for i, (z0, z1) in enumerate(((.33, .25), (.18, .11), (.03, -.02), (-.13, -.16))):
            y1 = .27 + .012 * i
            n.tube([(.05, .56, z0 - .08), (.135, .50, z0 - .02), (.155, .39, (z0 + z1) / 2), (.115, y1, z1), (.0, y1 - .035, z1 - .02)], [.016, .019, .018, .015, .013], PALE, n=7, res=3)
        n.tube([(.0, .235, .27), (.03, .222, .10), (.03, .23, -.20)], .02, PALED, n=8)
        # swing arm: a jawbone holding the rear axle, teeth along its lower edge
        n.tube([(.07, .47, -.22), (.145, .44, -.36), (.165, .395, -.56), (.158, WR, B)], [.05, .040, .030, .034], PALE, n=10, res=5, flat=(.7, 1.15))
        n.tube([(.075, .74, -.55), (.150, .62, -.66), (.158, WR + .03, B)], [.022, .018, .02], PALED, n=8, res=5)
        for i in range(6):
            t = i / 6; p = V((.155, .425, -.38)).lerp(V((.166, .355, -.64)), t)
            spike(n, p - V((0, .015, 0)), (.1, -1, -.25), .055 - .004 * i, .0085, m=5)
        n.lathe([(0, .02), (.03, .018), (.042, 0), (.03, -.02)], (.175, WR, B), COPPER, axis=(1, 0, 0), n=14)
        # foot pegs: hooked claws
        spike(n, (.13, .30, .10), (1, .05, .12), .21, .021, PALED, curl=(0, .25, .1), m=8)
        # pectoral fins behind the rider's knee, swept back
        r0 = [body.pt(z, -8) for z in (-.02, -.08, -.14, -.20, -.26)]
        fin(n, r0, [p + V(d) for p, d in zip(r0, ((.16, .10, -.34), (.19, .04, -.42), (.19, -.03, -.47), (.16, -.09, -.48), (.10, -.13, -.44)))], r=.009)
        # siphon exhaust: fleshy funnel with a brass lip
        n.tube([(.06, .43, -.05), (.10, .33, -.18), (.115, .30, -.40), (.21, .37, -.60), (.245, .46, -.86), (.25, .50, -1.0)], [.04, .038, .034, .036, .043, .055], WET2, n=12, res=5, folds=.12, fscale=26)
        n.torus((.25, .502, -1.005), .053, .009, COPPER, axis=(0, .25, -1), n=18, m=6); n.ball((.25, .500, -.992), (.044, .044, .012), GILL, sub=2)
    mirror(b, side)
    b.cyl((-.17, WR, B), (.17, WR, B), .02, COPPER, n=12)
    barnacles(b, body, 5, -1.0, -.4, 30, 75, (.007, .015)); barnacles(b, body, 5, -1.0, -.4, 105, 150, (.007, .015))
    # tail lamp: one ember eye under the fin
    for sg in (-1, 1):
        for z, q in ((-1.20, .020), (-1.29, .014)):
            p = body.pt(z, 90 - sg * 62); b.ball(p, q, RED, sub=2); b.torus(p, q * 1.15, q * .32, PALED, axis=body.nrm(z, 90 - sg * 62), n=12, m=5)

    # ── head: turns with the fork ──
    k = Node('fork', origin=(0, .90, .395))
    head = Hull([(.36, .86, .085, .10), (.42, .885, .12, .135), (.50, .915, .150, .165), (.58, .93, .160, .172), (.66, .935, .168, .176), (.735, .935, .196, .200)], per=3, power=2.0)
    head.skin(k, WET, seg=.05, each=2, res=26, caps=False, smooth=60)
    k.lathe([(.196, 0), (.212, .012), (.205, .032), (.18, .030), (.150, -.02), (.118, -.10), (.085, -.15), (0, -.155)], (0, .935, .735), Mat(0x5a1418, .3, 0), axis=(0, 0, 1), n=32, smooth=60)
    k.torus((0, .935, .752), .200, .017, BELLY, axis=(0, 0, 1), n=32, m=8, jitter=.004, jscale=30)
    ring_teeth(k, (0, .935, .752), .186, 18, .095, .0115, 0, inward=.62, fwd=.75)
    ring_teeth(k, (0, .935, .705), .150, 14, .070, .010, 0, inward=.7, phase=.5, fwd=.6)
    ring_teeth(k, (0, .935, .655), .112, 10, .050, .008, 0, inward=.7, fwd=.6)
    k.lathe([(.082, -.02), (.078, .01), (.05, .028), (0, .036)], (0, .935, .605), COLD, axis=(0, 0, 1), n=24, smooth=70)
    k.torus((0, .935, .600), .086, .012, COPPER, axis=(0, 0, 1), n=24, m=7)

    def hside(n):
        # fork legs: two long mandibles
        n.tube([(.09, .92, .46), (.135, .78, .60), (.128, .58, .74), (.105, WR, F)], [.036, .034, .028, .032], PALE, n=9, res=4, flat=(.8, 1.2))
        n.tube([(.08, .80, .42), (.115, .62, .60), (.108, .44, .79)], [.02, .017, .014], PALED, n=8, res=5)
        for i in range(5):
            p = V((.137, .74, .632)).lerp(V((.115, .46, .806)), i / 5)
            spike(n, p, (.25, .1, 1), .075 - .007 * i, .010, curl=(0, .3, 0), m=5)
        n.lathe([(0, .022), (.03, .02), (.042, 0), (.03, -.02)], (.115, WR, F), COPPER, axis=(1, 0, 0), n=14)
        # bars: a pair of horns
        n.tube([(.05, 1.02, .42), (.17, 1.09, .36), (.29, 1.075, .295), (.385, 1.022, .185)], [.028, .021, .016, .013], PALE, n=10, res=5)
        n.cyl((.295, 1.066, .28), (.392, 1.018, .178), .021, SUIT, n=12, bevel=.004)
        # row of blind eye pits + pale cheek plate
        for i in range(3):
            p = head.pt(.62 - i * .065, 38 + i * 3); n.torus(p, .015, .005, PALED, axis=head.nrm(.62 - i * .065, 38 + i * 3), n=10, m=5); n.ball(p, .011, WET, sub=1)
        r0 = [head.pt(z, 12) for z in (.60, .54, .48, .43)]
        fin(n, r0, [p + V(d) for p, d in zip(r0, ((.13, .12, -.10), (.165, .05, -.17), (.155, -.04, -.21), (.11, -.11, -.21)))], r=.008)
    mirror(k, hside)
    k.cyl((-.12, WR, F), (.12, WR, F), .018, COPPER, n=12)
    k.cyl((0, .80, .43), (0, 1.03, .375), .04, COPPER, n=14, bevel=.006)
    k.box((.22, .035, .10), (0, 1.02, .405), PALED, rot=(-.3, 0, 0), bevel=.014, seg=2)
    # brow crest and the lure
    k.loft([((0, 1.045, .40), .03, .03), ((0, 1.075, .47), .07, .045), ((0, 1.10, .57), .085, .04), ((0, 1.105, .66), .07, .028), ((0, 1.115, .735), .02, .012)], SHELLP, n=14, power=2.2)
    for x, z, L in ((-.05, .62, .07), (.05, .62, .07), (-.045, .52, .09), (.045, .52, .09), (0, .69, .05)):
        spike(k, (x, 1.125, z), (x * 4, 1, -.5), L, .012, PALE)
    k.tube([(0, 1.10, .50), (0, 1.36, .36), (0, 1.68, .36), (0, 1.90, .56), (0, 1.92, .78), (0, 1.80, .895)], [.026, .017, .013, .010, .008, .010], WET2, n=7, res=5)
    for i, t in enumerate((1.45, 1.60, 1.74)):
        k.torus((0, t, .352 + i * .012), .016, .005, PALED, axis=(0, 1, .1), n=10, m=5)
    k.lathe([(0, .075), (.018, .07), (.034, .045), (.040, .015), (.030, -.012), (.012, -.03), (0, -.032)], (0, 1.735, .90), COLD, axis=(0, 1, 0), n=18, smooth=70)
    k.lathe([(.010, .10), (.026, .078), (.038, .050), (.034, .050), (.014, .085)], (0, 1.735, .90), PALE, axis=(0, 1, 0), n=12)
    for i in range(6):
        a = i * PI / 3; c, s = math.cos(a), math.sin(a)
        k.tube([(c * .026, 1.725, .90 + s * .026), (c * .05, 1.68, .90 + s * .05), (c * .038, 1.60 - .02 * (i % 2), .90 + s * .038)], [.005, .0035, .001], CYAN if i % 2 else WET2, n=5, res=3)

    wf = Node('wheel_f', origin=(0, WR, F)); tyre(wf, (0, WR, F), WR, .135, 20, spokes=8, seg=30)
    wr = Node('wheel_r', origin=(0, WR, B)); tyre(wr, (0, WR, B), WR, .20, 20, spokes=7, seg=30)
    return [b, k, wf, wr]


# ───────── 2. the drowned rider ─────────
def kelp(n, P, w, mat, thick=.006):
    """Strap of kelp: a flat wavy ribbon through P, ragged and pointed at the end."""
    pts = cr([tuple(p) for p in P], 3); N = len(pts); vs, fs = [], []
    for i, p in enumerate(pts):
        t = i / (N - 1); p = V(p); d = (V(pts[min(i + 1, N - 1)]) - V(pts[max(i - 1, 0)])).normalized()
        sx = d.cross(V((0, .35, -1))).normalized()
        ww = w * (1 - t ** 3) * (1 + .28 * math.sin(i * 2.1 + w * 90)) + .004
        fr = V((0, 0, .014 * math.sin(i * 2.6 + w * 50)))
        vs += [p - sx * ww + fr, p + V((0, 0, -.008)), p + sx * ww - fr]
        if i:
            o = i * 3; fs += [(o - 3, o - 2, o + 1, o), (o - 2, o - 1, o + 2, o + 1)]
    n.poly(vs, fs, mat, thick=thick, smooth=70)


def drowned():
    random.seed(12)
    n = Node('rider', origin=(0, .82, -.30))
    n.tube([(0, .80, -.33), (0, .90, -.33), (0, 1.03, -.27), (0, 1.20, -.17), (0, 1.33, -.09), (0, 1.41, -.05)], [.150, .155, .155, .185, .18, .10], SUIT, n=16, res=3, flat=(1.0, .72), folds=.1, fscale=13)
    # ribs of a dead thing strapped over the chest and back
    for i in range(4):
        y, z = 1.29 - i * .085, -.10 - i * .045; w = .19 - .012 * i
        for sx in (-1, 1):
            n.tube([(sx * .02, y - .01, z - .155), (sx * w * .8, y + .02, z - .10), (sx * w, y, z), (sx * w * .72, y - .03, z + .115), (sx * .035, y - .055, z + .145)], [.013, .015, .014, .012, .006], PALE, n=6, res=2)
    n.tube([(0, 1.37, -.215), (0, 1.22, -.32), (0, 1.05, -.42), (0, .90, -.46)], [.022, .024, .022, .018], PALED, n=6, res=2)
    for i in range(6):
        t = i / 5; p = V((0, 1.36, -.225)).lerp(V((0, .93, -.455)), t); spike(n, p, (0, .5, -1), .085 - .03 * t, .013, PALE, curl=(0, .3, 0))
    # belt + weights
    n.tube([(0, .845, -.335), (0, .90, -.33)], [.172, .172], GLOVE, n=20, flat=(1, .76), up=(0, 0, 1), res=2)
    for a in (-60, -20, 20, 60, 120, 160, 200, 240):
        q = math.radians(a); n.box((.05, .055, .03), (math.cos(q) * .175, .872, -.332 - math.sin(q) * .135), COPPER, rot=(0, -q + PI / 2, 0), bevel=.007)

    def arm(m):
        m.tube([(.17, 1.33, -.08), (.29, 1.23, .0), (.345, 1.12, .07), (.36, 1.08, .13), (.355, 1.05, .19)], [.075, .064, .052, .045, .040], SUIT, n=12, res=3, folds=.18, fscale=22)
        m.tube([(.31, 1.185, .035), (.345, 1.12, .075), (.36, 1.075, .14), (.352, 1.045, .205)], [.074, .064, .054, .047], GLOVE, n=12, res=3, folds=.12, fscale=26)   # long glove
        m.torus((.31, 1.187, .034), .070, .009, COPPER, axis=(.4, -.8, .45), n=14, m=5)
        m.loft([((.345, 1.045, .18), .035, .035), ((.345, 1.045, .215), .048, .036), ((.342, 1.045, .255), .046, .034), ((.34, 1.03, .285), .036, .026)], GLOVE, n=12, power=3)
        for i in range(4):
            x = .312 + i * .022; m.tube([(x, 1.075 - .006 * i, .262 - .012 * i), (x, 1.06 - .008 * i, .30 - .013 * i), (x, 1.02 - .008 * i, .285 - .013 * i)], [.0115, .0115, .005], GLOVE, n=5, res=1)
        # limpet shoulder: overlapping carapace plates with spines
        for i, (x, y, z, r, tl) in enumerate(((.195, 1.365, -.085, .125, .25), (.255, 1.325, -.055, .108, .65), (.30, 1.265, -.02, .088, .95))):
            ax = V((math.sin(tl), math.cos(tl), -.1))
            m.lathe([(r, -r * .42), (r * .96, -r * .12), (r * .74, r * .22), (r * .40, r * .42), (0, r * .50)], (x, y, z), SHELLP if i != 1 else PALE, axis=ax, n=16, smooth=50, jitter=.006, jscale=18)
        R0 = [V((.15 + .045 * k, 1.40 - .022 * k, -.12 - .012 * k)) for k in range(5)]   # shoulder fin: spines joined by skin
        fin(m, R0, [q + V((.05 + .035 * k, .20 - .040 * k, -.10 - .015 * k)) for k, q in enumerate(R0)], r=.010, thick=.007)
        for _ in range(5):
            p = V((.20 + U(-.05, .07), 1.41 + U(-.02, .01), -.09 + U(-.07, .07))); barnacle(m, p, V((p.x - .17, .25, p.z + .08)), U(.009, .018))
    mirror(n, arm)

    # hood of wet skin, then the skull of something that lived without light
    n.tube([(0, 1.34, -.06), (0, 1.44, -.02), (0, 1.50, .0)], [.085, .078, .08], SUIT, n=16, res=3)
    n.ball((0, 1.535, -.005), (.108, .122, .118), WET, sub=2)
    sk = Hull([(-.165, 1.575, .030, .030), (-.13, 1.60, .085, .062), (-.06, 1.622, .125, .072), (.03, 1.625, .138, .066), (.11, 1.605, .126, .052), (.19, 1.582, .100, .038), (.255, 1.565, .068, .026), (.285, 1.558, .030, .014)], per=2, power=2.4)
    sk.skin(n, PALE, res=18, smooth=55, jitter=.004, jscale=22)
    n.loft([((0, 1.675, -.13), .008, .012), ((0, 1.70, -.05), .016, .035), ((0, 1.692, .06), .014, .022), ((0, 1.65, .16), .01, .010)], PALE, n=8, power=2)
    for i in range(5):  # torn crest rays
        spike(n, (0, 1.69 - .012 * i, .02 - .04 * i), (0, 1, -.75), .13 - .014 * i, .008, PALE)
    vs = [V((0, 1.69 - .012 * i, .02 - .04 * i)) for i in range(5)]; fin(n, vs, [v + V((0, .8, -.6)) * (.12 - .012 * i) for i, v in enumerate(vs)], r=.004, thick=.004)

    def sside(m):
        # cheek arch, socket, long upper fangs, and the hinge of the jaw
        m.tube([(.118, 1.61, .10), (.132, 1.565, .07), (.130, 1.52, .0), (.112, 1.50, -.06), (.09, 1.53, -.12)], [.020, .017, .018, .024, .026], PALE, n=9, res=4)
        m.torus((.128, 1.622, .055), .031, .010, PALE, axis=(1, .35, .35), n=16, m=7); m.ball((.118, 1.618, .053), .029, WET, sub=2)
        for i in range(7):
            z = .265 - i * .032; p = sk.pt(z, -38); L = (.075, .11, .06, .095, .055, .07, .045)[i]; spike(m, p, (-.10, -1, .22), L, .0088, curl=(0, 0, -.35), m=5)
        # lower jaw
        m.tube([(.112, 1.50, -.055), (.128, 1.435, .03), (.116, 1.405, .13), (.075, 1.402, .215), (.0, 1.408, .25)], [.026, .024, .020, .018, .018], PALE, n=10, res=5, flat=(1, 1.15))
        for i, (x, z, L) in enumerate(((.026, .247, .10), (.062, .225, .075), (.092, .185, .105), (.110, .140, .065), (.119, .095, .085), (.124, .05, .05))):
            spike(m, (x, 1.415, z), (.12, 1, .28), L, .0085, curl=(-.1, 0, -.35), m=5)
        m.tube([(.10, 1.46, .02), (.07, 1.425, .12), (.0, 1.42, .18)], [.03, .024, .02], WET2, n=8, res=3)
    mirror(n, sside)
    # the one light, deep in the mouth, slightly off centre
    n.lathe([(.050, -.03), (.050, .008), (.040, .016)], (.012, 1.512, .098), COPPER, axis=(0, -.05, 1), n=20)
    n.lathe([(.040, .008), (.026, .024), (0, .030)], (.012, 1.512, .098), COLD, axis=(0, -.05, 1), n=20, smooth=70)
    for i in range(4):
        a = i * PI / 2 + .4; n.cyl((.012 + math.cos(a) * .045, 1.512 + math.sin(a) * .045, .112), (.012 + math.cos(a) * .045, 1.512 + math.sin(a) * .045, .120), .005, BRASS, n=6)
    # breathing hose, dead
    n.tube([(-.07, 1.43, .02), (-.16, 1.33, .06), (-.17, 1.18, .02), (-.10, 1.06, -.16)], .018, GLOVE, n=9, res=5, folds=.4, fscale=70)
    # kelp cloak
    for i in range(11):
        a = -1.25 + i * .25; x = math.sin(a) * .22; L = U(.62, .95)
        P = [(x * .75, 1.385 - abs(x) * .15, -.13 - .03 * math.cos(a)), (x * 1.15, 1.20, -.30 - .05 * math.cos(a)), (x * 1.35 + U(-.03, .03), 1.20 - L * .45, -.48 - .08 * (i % 2)), (x * 1.5 + U(-.05, .05), 1.22 - L * .72, -.66 - U(0, .10)), (x * 1.6 + U(-.06, .06), 1.22 - L * .9, -.84 - U(0, .14))]
        kelp(n, P, U(.038, .058), KELP if i % 3 else KELPL)
    n.tube([(-.17, 1.385, -.14), (-.08, 1.415, -.165), (0, 1.42, -.17), (.08, 1.415, -.165), (.17, 1.385, -.14)], [.026, .03, .032, .03, .026], KELP, n=9, res=3, folds=.35, fscale=40)

    def leg(name, sx):
        g = Node(name, origin=(sx * .10, .82, -.30)); g.xf = Matrix.Diagonal((sx, 1, 1, 1))
        g.tube([(.095, .83, -.32), (.17, .82, -.18), (.225, .77, .02), (.245, .72, .135), (.25, .64, .15), (.25, .50, .08), (.25, .40, .02)], [.098, .10, .084, .070, .064, .060, .054], SUIT, n=12, res=3, folds=.14, fscale=18)
        g.lathe([(.075, -.03), (.066, .01), (.040, .042), (.012, .055), (0, .05)], (.248, .705, .175), SHELLP, axis=(0, .35, 1), n=12, smooth=0)   # limpet knee
        for i in range(3):
            y = .60 - i * .075; g.loft([((.25, y - .02, .165 - i * .042), .045, .05), ((.25, y - .01, .185 - i * .042), .040, .038), ((.25, y - .015, .20 - i * .042), .018, .02)], PALE, n=10, power=2.2)
        g.tube([(.25, .50, .08), (.25, .40, .03), (.25, .315, .0)], [.070, .062, .062], WET2, n=13, res=3, folds=.06, fscale=20)
        g.loft([((.25, .325, -.075), .035, .03), ((.25, .33, -.04), .05, .047), ((.25, .335, .05), .056, .052), ((.254, .322, .14), .058, .036), ((.258, .312, .21), .060, .022), ((.26, .305, .27), .050, .010)], WET2, n=14, power=3)
        g.box((.115, .024, .34), (.254, .287, .09), COPPER, bevel=.008)  # lead sole
        g.torus((.25, .40, .03), .066, .009, COPPER, axis=(0, 1, .4), n=16, m=5)
        for i in range(3):
            spike(g, (.215 + i * .036, .315, .262), (0, -.15, 1), .06, .011, PALE, curl=(0, -.4, 0), m=5)
        return g
    return [n, leg('leg_l', 1), leg('leg_r', -1)]


# ───────── 3. crab: the pursuit buggy ─────────
def limb(n, P, R, mat=SHELLP, joint=PALED, spines=2, m=7, flat=(1, 1)):
    """Jointed crab leg: tapered shell segments with swollen, darker joints."""
    P = [V(p) for p in P]
    for i, (a, b) in enumerate(zip(P, P[1:])):
        d = b - a; r0, r1 = R[i], R[i + 1]
        up = V((0, 1, 0)) if abs(d.normalized().y) < .8 else V((0, 0, 1))
        bow = up * d.length * .06
        n.tube([a, a.lerp(b, .14) + bow * .5, a.lerp(b, .5) + bow, a.lerp(b, .88) + bow * .4, b], [r0 * .72, r0 * 1.06, (r0 + r1) * .5, r1 * 1.10, r1 * .72], mat, n=m, res=2, flat=flat, smooth=60)
        dye(n, lambda x, y, z, f, a=a, d=d: (DUSKY, 1.25 * math.exp(-((((V((x, y, z)) - a).dot(d) / d.length_squared) - .5) / .24) ** 2) + .5 * max(0, f(9))))
        n.ball(a, r0 * .90, joint, sub=1)
        for k in range(spines if i < len(P) - 2 else 0):
            t = .3 + .45 * k / max(spines - 1, 1); q = a.lerp(b, t) + bow; o = (up + d.normalized() * .5)
            spike(n, q + up * (r0 + (r1 - r0) * t) * .7, o, r0 * 2.0, r0 * .26, PALE, res=1)


def claw(n, w, d, s, mat=SHELLP):
    """Pincer at the wrist w pointing along d. s: length."""
    w, d = V(w), V(d).normalized(); x = V((0, 1, 0)).cross(d).normalized(); y = d.cross(x)
    P = lambda a, b, c: w + d * a * s + x * b * s + y * c * s
    n.tube([P(-.04, 0, 0), P(.10, 0, 0), P(.30, .0, .01), P(.52, .03, .0), P(.62, .05, .0)], [.10 * s, .17 * s, .235 * s, .19 * s, .10 * s], mat, n=12, res=3, flat=(1, .72), smooth=60)
    dye(n, lambda x, y, z, f: (BRUISE, .55 + 1.4 * f(7)))
    for sg, L, c in ((1, .62, .16), (-1, .56, .20)):   # fixed finger and thumb, hooked towards each other
        n.tube([P(.44, sg * .10, 0), P(.62, sg * .20, .01), P(.62 + L * .5, sg * .19, .01), P(.52 + L * .92, sg * (.19 - c), .0)], [.105 * s, .085 * s, .062 * s, .008 * s], WET2 if sg < 0 else mat, n=9, res=4, flat=(1, .85))
        for i in range(5):
            t = .62 + i * .085; spike(n, P(t, sg * (.155 - .01 * i), .0), -x * sg + d * .35, .085 * s, .021 * s, TOOTH, m=4)
    for i in range(4):
        spike(n, P(.14 + i * .11, .10 - .02 * i, .15), y + d * .4 + x * .3, .13 * s, .026 * s, PALE)


def crab():
    random.seed(13)
    b = Node('body')
    # ── carapace: a broad heart-shaped dome with a rolled, spined rim ──
    K, M = 44, 11
    rim = []
    for i in range(K):
        a = 2 * PI * i / K; c, s = math.cos(a), math.sin(a)      # a = 0 left, 90 front
        w = .98 * (1 - .20 * max(s, 0) ** 2 + .05 * math.sin(a * 2) ** 2); L = 1.50 if s > 0 else 1.52 - .10 * (abs(c) < .35)
        z = s * L * (1 - .10 * abs(c)) - .05; rim.append((c * w, z))
    def top(x, z, t):   # height of the dome, t = 0 centre .. 1 rim
        h = .80 + .76 * (1 - t ** 2.6) * (1 - .22 * max(0, z) ** 1.2 / 1.4) - .10 * max(0, z) * (1 - t)
        h += .055 * math.exp(-((abs(x) - .34) / .13) ** 2) * (1 - t) ** .5 - .05 * math.exp(-(x / .06) ** 2) * (1 - t)       # paired bosses, a groove down the middle
        h -= .045 * math.exp(-((z + .18 + .30 * abs(x)) / .07) ** 2) * (1 - t ** 3)                                        # the groove across, as on a real crab
        return h + .022 * noise.noise(V((x * 5, 3, z * 5)))
    bm = bmesh.new(); mid = bm.verts.new((0, top(0, -.05, 0), -.05)); prev = None
    for j in range(1, M + 1):
        t = (j / M) ** .85; ring = [bm.verts.new((x * t, top(x * t, -.05 + (z + .05) * t, t), -.05 + (z + .05) * t)) for x, z in rim]
        for i in range(K):
            q = (i + 1) % K
            bm.faces.new((mid, ring[i], ring[q]) if prev is None else (prev[i], ring[i], ring[q], prev[q]))
        prev = ring
    for k, (u, dy) in enumerate(((1.035, -.045), (1.0, -.095), (.90, -.075), (.70, -.02))):   # rolled edge, underside
        ring = [bm.verts.new((x * u, .80 + dy, -.05 + (z + .05) * u)) for x, z in rim]
        for i in range(K):
            q = (i + 1) % K; bm.faces.new((prev[i], ring[i], ring[q], prev[q]))
        prev = ring
    b.bm(bm, SHELLP, smooth=75)
    def back(x, y, z, f):
        e = math.hypot(x / .98, (z + .05) / 1.5); spots = f(6, 3) > .30
        return (CREAM if spots else BRUISE if f(2.2) > .12 else DUSKY), (.9 if spots else .94) * (1 - min(1, max(0, (e - .80) / .16))) + (.25 if f(9) > .2 else 0)
    dye(b, back)
    def dome(x, z):
        a = math.atan2((z + .05) / 1.5, x / .98); i = int((a % (2 * PI)) / (2 * PI) * K) % K; R = math.hypot(rim[i][0], rim[i][1] + .05)
        t = min(1, math.hypot(x, z + .05) / R); return V((x, top(x, z, t), z))
    # rim spines, long at the shoulders
    for i in range(K):
        x, z = rim[i]
        if (i % 2 and z > -.9) or (abs(x) < .30 and z > 0): continue
        o = V((x, .22, (z + .05) * .8)).normalized(); spike(b, (x * 1.0, .765, z), o, (.13 if i % 4 else .22) + .10 * max(0, z) + .07 * (z < -.9), .036, PALE, curl=(0, .15, .35), m=6)
    # warts and blunt thorns on the back
    for x, z, L in ((0, .62, .16), (0, .20, .18), (0, -.42, .20), (0, -.95, .17), (.34, .40, .20), (.36, -.05, .15), (.42, -.55, .20), (.30, -1.05, .15), (.66, .15, .13), (.70, -.40, .13)):
        for sg in ((-1, 1) if x else (1,)):
            p = dome(sg * x, z); spike(b, p - V((0, .02, 0)), (sg * x * .55, 1, -.42), L, .047, PALE, m=7)
    for _ in range(30):
        x, z = U(-.8, .8), U(-1.2, 1.1)
        if math.hypot(x / .85, z / 1.3) > .95: continue
        p = dome(x, z); e = V((x * .5, 1, 0))
        if random.random() < .45: barnacle(b, p, e, U(.018, .042))
        else: b.lathe([(.032, -.012), (.022, .014), (0, .022)], p, PALED, axis=e, n=7)
    # ── under the shell: a wet black tub, copper boiler and glowing gill rows ──
    tub = Hull([(-1.42, .66, .30, .12), (-1.1, .60, .44, .19), (-.4, .57, .52, .22), (.5, .58, .50, .20), (1.15, .62, .40, .17), (1.45, .66, .28, .12)], per=3, power=3)
    tub.skin(b, WET, seg=.05, each=2, res=18)
    for z in (-1.12, 1.02):
        b.cyl((-.80, .44, z), (.80, .44, z), .045, COPPER, n=12)
        mirror(b, lambda n: (n.tube([(.36, .66, z - .10), (.58, .60, z - .06), (.74, .45, z)], [.05, .042, .05], PALE, n=8, res=3), n.lathe([(0, .03), (.07, .025), (.09, 0), (.07, -.03)], (.70, .44, z), VERD, axis=(1, 0, 0), n=14)))
    def under(n):
        for i in range(7):   # gills behind the front legs, seen from the side and from behind
            z = .42 - i * .13; n.tube([(.47, .50, z), (.555, .60, z - .015), (.545, .71, z - .02)], [.006, .017, .006], GILL, n=5, res=2); n.tube([(.48, .49, z + .045), (.58, .60, z + .03), (.56, .73, z + .025)], [.010, .028, .010], WET2, n=5, res=2)
        # boiler and twin funnels at the back
        n.tube([(.18, .74, -1.18), (.24, .80, -1.45), (.27, .98, -1.66), (.29, 1.20, -1.74)], [.055, .06, .058, .075], COPPER, n=14, res=4)
        n.torus((.29, 1.20, -1.74), .078, .013, BRASS, axis=(.02, .22, -.08), n=18, m=6); n.ball((.29, 1.188, -1.736), (.066, .012, .066), GILL, sub=2)
        n.lathe([(0, 0), (.055, .012), (.07, 0)], (.40, .70, -1.485), RED, axis=(0, .1, -1), n=16); n.ball((.40, .70, -1.47), (.062, .062, .034), RED, sub=2); n.torus((.40, .70, -1.475), .07, .017, PALED, axis=(0, 0, 1), n=16, m=6)
        # folded walking legs: up over the wheels and down outside them
        for z0, z1, z2, yk in ((.62, 1.06, 1.42, 1.32), (.18, .42, .66, 1.46), (-.30, -.42, -.30, 1.48), (-.72, -1.14, -1.44, 1.34)):
            limb(n, [(.55, .70, z0), (.86, .98, (z0 + z1) / 2), (1.16, yk, z1), (1.34, .82, (z1 + z2) / 2 + .02), (1.27, .20, z2)], [.085, .098, .085, .066, .006], spines=2)
        # claws, held low and forward, with elbows
        limb(n, [(.42, .70, 1.02), (.80, .74, 1.36), (.70, .66, 1.80)], [.10, .125, .10], spines=2)
        claw(n, (.68, .65, 1.82), (-.18, -.05, 1), .62)
        # stalk eyes: brass-ringed diving lamps on necks
        n.tube([(.20, 1.02, 1.12), (.25, 1.22, 1.24), (.27, 1.42, 1.30), (.26, 1.50, 1.40)], [.052, .034, .030, .044], WET2, n=9, res=4)
        n.lathe([(0, -.10), (.055, -.085), (.088, -.03), (.092, .02), (.080, .03)], (.26, 1.52, 1.44), COPPER, axis=(0, 0, 1), n=20)
        n.lathe([(.082, .02), (.06, .055), (0, .072)], (.26, 1.52, 1.44), COLD, axis=(0, 0, 1), n=20, smooth=70); n.torus((.26, 1.52, 1.462), .088, .013, BRASS, axis=(0, 0, 1), n=20, m=6)
        n.tube([(.36, 1.0, 1.10), (.46, 1.14, 1.45), (.60, 1.18, 1.95), (.86, 1.34, 2.35)], [.022, .013, .008, .002], WET2, n=6, res=4)   # feelers
        # headlights where the mouth is
        n.lathe([(0, -.09), (.07, -.07), (.10, 0), (.098, .03)], (.36, .74, 1.42), COPPER, axis=(0, 0, 1), n=20); n.lathe([(.092, .02), (.06, .045), (0, .055)], (.36, .74, 1.42), COLD, axis=(0, 0, 1), n=20, smooth=70)
        for i in range(4):   # mouth parts, like a row of folded fingers
            x = .045 + i * .062; n.tube([(x, .83, 1.36 - .02 * i), (x, .72, 1.52 - .025 * i), (x * .8, .54, 1.44 - .02 * i)], [.026, .034, .006], PALED if i % 2 else PALE, n=7, res=3)
    mirror(b, under)
    b.lathe([(0, 0), (.16, .02), (.20, .07), (.20, .36), (.16, .42), (0, .44)], (0, .80, -1.60), COPPER, axis=(0, 0, 1), n=22, smooth=45)
    for z in (-1.50, -1.30):
        b.torus((0, .80, z), .203, .014, BRASS, axis=(0, 0, 1), n=22, m=6)
    b.lathe([(0, .02), (.07, .016), (.085, 0)], (0, .80, -1.602), GILL, axis=(0, 0, -1), n=16); b.ball((0, .80, -1.60), (.078, .078, .018), GILL, sub=2)
    # a slit in the shell: something looks out
    b.tube([(-.24, 1.115, 1.10), (0, 1.135, 1.19), (.24, 1.115, 1.10)], [.02, .045, .02], WET, n=8, res=5); b.ball((.0, 1.13, 1.215), .022, RED, sub=2)
    # torn net dragging from the rim
    for i in range(6):
        x = -.62 + i * .25; b.tube([(x, .78, -1.34 - .1 * (1 - abs(x))), (x + U(-.05, .05), .62, -1.60), (x + U(-.1, .1), .44, -1.78 - U(0, .15))], [.010, .009, .004], ROPE, n=5, res=2)
    for y, z in ((.66, -1.56), (.53, -1.70)):
        b.tube([(-.60, y + .02, z + .06), (-.25, y - .03, z - .02), (.15, y + .01, z - .03), (.62, y, z + .05)], .008, ROPE, n=5, res=2)
    w = Node('wheel', origin=(0, .44, 0)); tyre(w, (0, .44, 0), .44, .30, 20, spokes=8, twist=.6)
    return [b, w]


# ───────── 4. leviathan: the boss ─────────
def leviathan():
    random.seed(14)
    b = Node('body')
    hull = Hull([(-6.75, 3.52, .13, .15), (-6.2, 3.28, .26, .30), (-5.3, 2.86, .54, .58), (-4.3, 2.50, 1.06, .98), (-3.0, 2.30, 1.58, 1.30), (-1.2, 2.25, 1.86, 1.42), (.8, 2.30, 1.92, 1.50),
                 (2.6, 2.42, 1.96, 1.58), (4.0, 2.60, 1.94, 1.56), (5.2, 2.80, 1.86, 1.42), (6.1, 2.94, 1.74, 1.24), (6.72, 3.02, 1.46, .98), (7.02, 3.05, 1.02, .68), (7.16, 3.06, .50, .34), (7.20, 3.06, .02, .02)], per=3, power=2.7)
    hull.skin(b, SLATE, res=32, smooth=60)
    def hide(x, y, z, f):   # dark back, pale grooved throat, old scars
        t = (2.15 - y) / .7 + f(1.1) * .8
        if z > 4 and abs(f(2.6, 9)) < .035: return CREAM, .55
        return (lin(0x7c8a88), t * .8) if t > 0 else (ABYSS, .55 + f(.8))
    dye(b, hide)
    # armour: overlapping copper-edged belts of plate, each a little proud of the last, with rivets
    zs = [3.1, 2.1, 1.1, .1, -.9, -1.9, -2.9, -3.75, -4.5, -5.2, -5.8]
    for i, z in enumerate(zs):
        d = .95 if z > -3.5 else .72 if z > -5 else .56
        k0, k1 = 1.030, 1.055
        S = []
        for q, k in ((z - d * .5, .985), (z - d * .5 + .03, k1), (z + d * .35, k0), (z + d * .5, .985)):
            _, y, w, h = hull.at(q); S.append(((0, y + .02, q), w * k, h * k))
        b.loft(S, SHELLP if i in (2, 5) else SLATE, n=32, power=2.7, caps=False, smooth=40)
        dye(b, lambda x, y, z, f, i=i: ((lin(0x2f5f56), .75) if f(1.7, i) > .18 else (ABYSS, .72 + .5 * f(3, i))))
        b.tube([hull.pt(z - d * .5 + .015, a, 1.056) for a in range(-34, 215, 12)], .030, COPPER if i % 2 else VERD, n=5, res=1)
        for a in range(-15, 196, 30):
            q = z - d * .5 + .10; p = hull.pt(q, a, 1.058); b.ball(p, (.045, .045, .045), COPPER, sub=1)
    # belly keel, dark, to hide the axles
    b.loft([((0, 1.75, -6.0), .10, .10), ((0, 1.42, -5.75), .42, .24), ((0, 1.05, -5.35), .68, .34), ((0, .95, -4.8), .74, .38), ((0, .92, 0), .76, .40), ((0, .95, 4.9), .76, .42), ((0, 1.05, 6.0), .60, .34)], WET, n=20, power=4)
    for z in (4.9, .2, -3.6, -5.0):
        b.cyl((-1.0, .62, z), (1.0, .62, z), .09, COPPER, n=12)
    # ── head: lower jaw hung open, baleen, teeth ──
    jaw = Hull([(3.2, 1.34, .9, .30), (4.6, 1.16, 1.18, .30), (5.8, 1.10, 1.16, .27), (6.7, 1.16, .92, .23), (7.25, 1.24, .52, .17), (7.42, 1.28, .22, .09)], per=4, power=2.6)
    jaw.skin(b, WET, res=20)
    b.loft([((0, 1.62, 3.6), 1.1, .5), ((0, 1.70, 5.4), 1.30, .55), ((0, 1.75, 6.3), 1.12, .52), ((0, 1.80, 6.72), .80, .40)], Mat(0x4a1016, .35, 0), n=24, power=2.4)   # inside of the mouth
    def head(n):
        for i in range(13):   # baleen: bristling plates between the jaws
            t = i / 12; z = 6.86 - 1.75 * t ** 1.35; x = .10 + 1.52 * t ** .62
            y1 = 2.18 + .05 * math.sin(i); n.box((.045, .86 - .22 * t, .15), (x, y1 - .34 + .06 * t, z), PALED if i % 2 else PALE, rot=(0, .55 * t + .1, .05), bevel=.012, taper=(1.0, 1.0))
        for i in range(8):   # lower teeth: a working row of spikes
            t = i / 7; z = 7.30 - 2.3 * t; x = .20 + .92 * t ** .55; spike(n, (x, jaw.at(z)[1] + .12, z), (.22, 1, .25 - .3 * t), .46 - .16 * t, .072, TOOTH, curl=(-.15, 0, -.35), m=7, res=3)
        for i in range(6):
            t = i / 5; z = 6.95 - 1.5 * t; x = .55 + 1.02 * t ** .6; spike(n, (x, 2.34, z), (.10, -1, .22), .50 - .12 * t, .070, TOOTH, curl=(0, 0, -.3), m=7, res=3)
        # lips
        n.tube([(0, 1.40, 7.36), (.50, 1.36, 7.16), (.98, 1.34, 6.5), (1.22, 1.42, 5.6), (1.34, 1.72, 4.6), (1.48, 2.06, 4.1)], [.07, .085, .095, .10, .10, .06], BELLY, n=7, res=3)
        n.tube([(0, 2.34, 7.02), (.72, 2.36, 6.90), (1.30, 2.34, 6.40), (1.62, 2.24, 5.5), (1.66, 2.14, 4.7), (1.52, 2.06, 4.1)], [.09, .10, .11, .11, .10, .06], BELLY, n=7, res=3)
        # small cold eyes in heavy brass sockets
        for z, a, r in ((5.35, 6, .17), (4.88, 2, .10)):
            p, o = hull.pt(z, a), hull.nrm(z, a); o = (o + V((0, 0, .45))).normalized()
            n.lathe([(r * 1.9, -r * .7), (r * 1.7, r * .1), (r * 1.25, r * .42), (r * 1.05, r * .35), (r * .95, 0)], p, COPPER, axis=o, n=22, smooth=40); n.lathe([(r, r * .02), (r * .7, r * .30), (0, r * .42)], p, COLD, axis=o, n=20, smooth=70)
            for j in range(8):
                q = j * PI / 4; t = o.orthogonal().normalized(); u = o.cross(t); n.ball(p + (t * math.cos(q) + u * math.sin(q)) * r * 1.52 + o * r * .24, r * .14, BRASS, sub=1)
            n.tube([p + V((.02, r * 1.6, -.32)), p + V((.10, r * 2.0, .0)), p + V((.02, r * 1.3, .34))], [r * .3, r * .62, r * .2], WET2, n=8, res=4)   # brow
        # head lamps bolted to the lower jaw
        n.lathe([(0, -.22), (.14, -.18), (.19, 0), (.185, .05)], (.80, 1.02, 6.95), COPPER, axis=(0, 0, 1), n=20); n.lathe([(.17, .03), (.10, .08), (0, .10)], (.80, 1.02, 6.95), COLD, axis=(0, 0, 1), n=20, smooth=70); n.torus((.80, 1.02, 6.99), .185, .026, BRASS, axis=(0, 0, 1), n=20, m=6)
        # ── flank: air tanks in their cradles: the weak points ──
        for z in (1.75, -.35, -2.45):
            x = 2.02 if z > -2 else 1.84; y = 1.86
            n.tube([(x - .10, y, z - .88), (x, y, z - .74), (x, y, z), (x, y, z + .74), (x - .10, y, z + .88)], [.12, .30, .325, .30, .12], AMBER, n=16, res=3, smooth=80)
            for q in (-.78, -.30, .30, .78):
                n.torus((x, y, z + q), .335 if abs(q) < .5 else .30, .040, COPPER, axis=(0, 0, 1), n=15, m=4)
            for a in (-60, -10, 40, 90):
                c, s = math.cos(math.radians(a)) * .355, math.sin(math.radians(a)) * .355; n.cyl((x + c, y + s, z - .78), (x + c, y + s, z + .78), .017, BRASS, n=6)
            for q in (-.55, .55):
                n.tube([(x - .55, y + .52, z + q), (x - .12, y + .44, z + q), (x + .34, y + .20, z + q), (x + .30, y - .28, z + q), (x - .40, y - .46, z + q)], [.07, .06, .055, .06, .07], PALE, n=7, res=2)   # ribs that hold it
            n.cyl((x, y, z + .86), (x, y, z + 1.0), .05, BRASS, n=10); n.torus((x, y, z + 1.0), .12, .02, VERM, axis=(0, 0, 1), n=16, m=6); n.cyl((x - .12, y, z + 1.0), (x + .12, y, z + 1.0), .013, VERM, n=5); n.cyl((x, y - .12, z + 1.0), (x, y + .12, z + 1.0), .013, VERM, n=5)   # the valve
            n.tube([(x, y + .20, z + .84), (x - .02, y + .62, z + .92), (x - .22, y + .92, z + .98), (x - .5, y + 1.05, z + 1.0)], .05, COPPER, n=9, res=4)
        # pectoral fins, trailing
        r0 = [V((1.80, 1.40, 3.50 - .20 * i)) for i in range(7)]
        fin(n, r0, [p + V((.62 - .045 * i, -.40 + .05 * i, -1.0 - .16 * i)) for i, p in enumerate(r0)], mat=WET2, r=.035, thick=.05, notch=.10)
        # gills: tall slits glowing low red behind the head
        for i in range(5):
            z = 3.98 - i * .17; P = [hull.pt(z - .05 * abs(j - 2), -30 + j * 17, 1.012) for j in range(5)]
            n.tube(P, [.01, .040, .050, .040, .01], GILL, n=5, res=2); n.tube([p + V((.03, 0, .065)) for p in P], [.02, .055, .070, .055, .02], WET2, n=5, res=2)
        # wheel skirts: baleen fringe
        for z in [x * .36 - 5.2 for x in range(29)]:
            if abs(z - 1.2) < .2: continue
            _, y, w, h = hull.at(z); n.tube([(min(w, 1.62) * .92, 1.22, z), (min(w, 1.62) * .93 + .03, .98, z - .02), (min(w, 1.62) * .90, .74, z - .09)], [.05, .040, .008], PALED if int(z * 10) % 2 else WET2, n=5, res=1)
        # tail lamps
        p = hull.pt(-5.35, 12); n.ball(p, (.09, .15, .15), RED, sub=2); n.torus(p, .15, .035, COPPER, axis=hull.nrm(-5.35, 12), n=16, m=6)
        p = hull.pt(-5.75, 14); n.ball(p, (.05, .08, .08), RED, sub=2)
        # fluke
        r1 = [V((.03 + .015 * i, 3.52 + .008 * i, -6.44 - .065 * i)) for i in range(8)]
        fin(n, r1, [V((x, y, z)) for x, y, z in ((2.28, 4.42, -7.02), (2.12, 4.22, -7.30), (1.80, 4.02, -7.36), (1.45, 3.88, -7.30), (1.10, 3.76, -7.22), (.76, 3.66, -7.12), (.44, 3.58, -7.02), (.16, 3.50, -6.92))], mat=WET2, rib=SLATE, r=.050, thick=.07, notch=.06)
        n.tube([(.0, 3.36, -6.10), (.62, 3.66, -6.42), (1.45, 4.06, -6.74), (2.30, 4.44, -7.04)], [.19, .14, .085, .02], SLATE, n=10, res=4)
        # breath funnels over the shoulders
        n.tube([(.62, 3.62, 2.7), (.70, 3.98, 2.62), (.74, 4.24, 2.42)], [.13, .12, .15], COPPER, n=14, res=4); n.torus((.74, 4.24, 2.42), .155, .025, BRASS, axis=(.03, .8, -.55), n=18, m=6); n.ball((.738, 4.225, 2.43), (.13, .03, .13), GILL, sub=2)
    mirror(b, head)
    # dorsal plates down the spine, tallest amidships
    for i, z in enumerate([3.9 - .68 * j for j in range(14)]):
        y = hull.pt(z, 90)[1]; h = .24 + .92 * math.sin(PI * (i + 1.2) / 15.5); L = .62
        b.poly([(-.05, y - .15, z + L * .55), (-.05, y - .15, z - L * .45), (-.02, y + h, z - L * .72), (-.03, y + h * .55, z + L * .05), (.05, y - .15, z + L * .55), (.05, y - .15, z - L * .45), (.02, y + h, z - L * .72), (.03, y + h * .55, z + L * .05)],
               [(0, 3, 2, 1), (4, 5, 6, 7), (0, 4, 7, 3), (3, 7, 6, 2), (2, 6, 5, 1)], PALE if i % 2 else SHELLP, smooth=0)
        b.loft([((0, y - .02, z - L * .5), .12, .10), ((0, y + .02, z), .20, .14), ((0, y - .02, z + L * .55), .10, .08)], WET2, n=12, power=2)
    b.loft([((0, 3.44, -6.3), .20, .20), ((0, 3.54, -6.6), .24, .17), ((0, 3.60, -6.9), .17, .10), ((0, 3.62, -7.05), .03, .03)], SLATE, n=16, power=2.2)
    # scars: harpoons and their cut lines
    for z, a, d, L in ((2.3, 58, (.30, 1, .55), 1.7), (.3, 118, (-.5, .9, -.5), 1.9), (-1.6, 50, (.7, .8, -.35), 1.6), (-3.3, 105, (-.15, 1, -.7), 1.5), (3.4, 128, (-.6, .8, .2), 1.3), (-2.2, 142, (-1, .5, .3), 1.4)):
        p = hull.pt(z, a); d = V(d).normalized(); e = p + d * L
        b.cyl(p - d * .2, e, .028, WOODS, n=7); b.cyl(p - d * .1, p + d * .34, .036, COPPER, n=8); b.torus(e - d * .05, .055, .014, COPPER, axis=d.orthogonal(), n=12, m=5)
        q = hull.pt(z - .9, a + (12 if a > 90 else -12), 1.05); b.tube([e, e.lerp(q, .4) + V((0, -.30, 0)), q, hull.pt(z - 1.7, a + (26 if a > 90 else -26), 1.05)], .020, ROPE, n=5, res=3)
    barnacles(b, hull, 24, 3.9, 6.4, 20, 160, (.05, .13)); barnacles(b, hull, 10, -5.2, -3.4, 20, 160, (.04, .09))
    # brow plate with old tally marks
    b.loft([((0, hull.pt(z, 90)[1] - .06, z), w, .11) for z, w in ((4.4, .5), (4.9, 1.0), (5.6, 1.05), (6.2, .8), (6.55, .4))], VERD, n=18, power=2.4)
    for i in range(7):
        x = -.45 + .15 * i; b.tube([(x, hull.pt(5.2, 90)[1] + .045, 5.18), (x + .03, hull.pt(5.6, 90)[1] + .04, 5.62)], .012, PALE, n=5, res=1)
    # stern: a grille of bone over the rear axle, two low lamps
    for i in range(7):
        x = -.60 + .20 * i; b.tube([(x * .8, 1.52, -5.62), (x, 1.22, -5.86), (x * 1.02, .86, -5.70), (x, .62, -5.42)], [.05, .06, .05, .02], PALED if i % 2 else PALE, n=6, res=2)
    for sg in (-1, 1):
        b.lathe([(.17, -.12), (.18, .02), (.15, .04)], (sg * .80, 1.22, -5.60), COPPER, axis=(0, 0, -1), n=16); b.ball((sg * .80, 1.22, -5.61), (.14, .14, .06), RED, sub=2)
    w = Node('wheel', origin=(0, .62, 0)); tyre(w, (0, .62, 0), .62, .42, 18, spokes=7, twist=.7, sp=PALED)
    return [b, w]


# ───────── weapons: in the bike's frame, right where the old ones were ─────────
def arm_mount(n, x, y, z):
    n.tube([(x * .35, y - .10, .36), (x * .75, y - .12, (z + .36) / 2), (x, y - .04, z)], [.018, .016, .022], BRASS, n=8, res=3)
    n.torus((x, y - .01, z), .034, .010, COPPER, axis=(0, 1, 0), n=14, m=6)


def conch(n, o, L, r, mat, flare=1.0, m=20, knobs=7):
    """Spiral shell lying along +Z: spire at the back, mouth at the front."""
    o = V(o); prof = [(0, -.02)]
    for i in range(7):   # stepped whorls growing forwards
        t = i / 7; q = r * (.16 + .84 * t ** 1.15); prof += [(q * .86, L * t * .80 + .004), (q * 1.06, L * (t + .10) * .80)]
    prof += [(r * .98, L * .84), (r * .94, L * .93), (r * .98 * flare, L * .975), (r * .90, L), (r * .5, L * .99), (0, L * .98)]
    n.lathe([(a, z) for a, z in prof], o, mat, axis=(0, 0, 1), n=m, smooth=50)
    for i in range(knobs * 2):   # horns winding round the whorls
        a = i * .95; t = .30 + .45 * i / (knobs * 2); q = r * (.16 + .84 * t ** 1.15); e = V((math.cos(a), math.sin(a), 0)); spike(n, o + e * q * .95 + V((0, 0, L * t * .84)), e + V((0, 0, .25)), r * .46, r * .13, mat, m=5)


CONCH = Mat(0xd9b79a, .34, .0, edge=.4, edgecol=0xfff0dc)
CONCHR = Mat(0xb4563c, .32, .0)


def w_shell(n):
    x, y = .30, .93; arm_mount(n, x, y, .52)
    for s in (-1, 1):
        c = (x + s * .050, y + .055, .30)
        conch(n, c, .60, .062, CONCH if s > 0 else CONCHR, m=18)
        n.lathe([(0, 0), (.030, 0), (.034, .05), (.036, .12), (.046, .17), (.066, .20), (.070, .205), (.060, .20), (.038, .165), (.026, .10), (0, .09)], (c[0], c[1], .87), BRASS, axis=(0, 0, 1), n=20, smooth=60)
        for z in (.46, .80):
            n.torus((c[0], c[1], z), .029 if z < .6 else .063, .007, BRASS, axis=(0, 0, 1), n=18, m=6)
        n.ball((c[0], c[1], 1.02), (.020, .020, .006), AMBER, sub=1)
    n.box((.17, .035, .16), (x, y - .005, .54), COPPER, bevel=.010, seg=2)
    n.tube([(x, y + .05, .30), (x, y + .01, .21), (x, y - .06, .16)], [.026, .024, .028], PETROL, n=11, res=4)
    for i in range(4):
        n.cyl((x + .128, y - .01, .44 + i * .045), (x + .128, y + .075, .44 + i * .045), .015, VERM, n=9); n.cyl((x + .128, y - .022, .44 + i * .045), (x + .128, y, .44 + i * .045), .016, BRASS, n=9)


def w_urchin(n):
    x, y = .30, .90; arm_mount(n, x, y, .50)
    n.loft([((x, y + .05, .30), .035, .04), ((x, y + .05, .36), .058, .064), ((x, y + .05, .58), .055, .060), ((x, y + .05, .66), .034, .036)], PETROL, n=18, power=2.4)
    for i in range(6):
        a = i * PI / 3; dx, dy = math.cos(a) * .036, math.sin(a) * .036; n.cyl((x + dx, y + .05 + dy, .62), (x + dx * .85, y + .05 + dy * .85, 1.08), .0095, BRASS, n=7); n.cyl((x + dx * .85, y + .05 + dy * .85, 1.05), (x + dx * .8, y + .05 + dy * .8, 1.17), .006, WET, r2=.001, n=6)
    for z in (.70, .88, 1.03):
        n.lathe([(.020, -.008), (.055, -.010), (.058, 0), (.055, .010), (.020, .008)], (x, y + .05, z), COPPER, axis=(0, 0, 1), n=18)
    # the drum is a live urchin in a brass cradle
    c = V((x + .125, y - .04, .47)); n.ball(c, (.070, .078, .078), WET, sub=2)
    for i in range(58):
        k = (i + .5) / 58; ph = math.acos(1 - 2 * k); th = i * 2.399; d = V((math.sin(ph) * math.cos(th), math.cos(ph), math.sin(ph) * math.sin(th)))
        if d.x < -.45: continue
        n.cyl(c + d * .068, c + d * (.125 + .03 * (i % 3)), .0050, WET2, r2=.0006, n=4, caps=False)
        if i % 5 == 0: n.ball(c + d * .074, .0085, VIOLET, sub=1)
    n.torus(c, .088, .007, BRASS, axis=(0, 0, 1), n=22, m=6); n.torus(c, .088, .007, BRASS, axis=(0, 1, 0), n=22, m=6)
    n.tube([c + V((-.05, .04, 0)), (x + .05, y + .06, .47), (x, y + .06, .47)], .022, COPPER, n=9)
    n.tube([(x - .02, y + .09, .33), (.14, 1.0, .22), (.06, .92, .05)], .009, SUIT, n=6)


def dcharge(n, p, r, h):
    """Small standing depth charge."""
    p = V(p); n.lathe([(0, 0), (r * .8, 0), (r, h * .10), (r, h * .38), (r * 1.08, h * .42), (r * 1.08, h * .56), (r, h * .60), (r, h * .88), (r * .8, h), (0, h)], p, VERM, n=16, smooth=35)
    n.torus(p + V((0, h * .49, 0)), r * 1.06, r * .10, BRASS, axis=(0, 1, 0), n=16, m=5); n.cyl(p + V((0, h, 0)), p + V((0, h * 1.18, 0)), r * .34, BRASS, n=9); n.ball(p + V((0, h * 1.24, 0)), r * .22, RED, sub=1)


def w_charge(n):
    for s in (-1, 1):
        x = s * .33; n.box((.15, .018, .48), (x, .655, -.98), COPPER, bevel=.005)
        for z in (-.80, -1.05):
            n.tube([(s * .12, .72, z + .03), (s * .22, .66, z), (x, .645, z - .02)], [.016, .013, .013], BRASS, n=7, res=3)
        for sx in (-1, 1):
            n.tube([(x + sx * .072, .67, -.76), (x + sx * .076, .74, -.80), (x + sx * .076, .74, -1.16), (x + sx * .072, .67, -1.20)], .007, BRASS, n=6, res=3)
        for i in range(3):
            dcharge(n, (x, .665, -.83 - i * .15), .058, .13)


def brassfish(n, o, k, glow=True, fins=True):
    """Clockwork fish pointing +Z, k = scale (1 = the 0.78 m projectile)."""
    o = V(o); P = lambda x, y, z: o + V((x, y, z)) * k
    n.loft([(tuple(P(0, 0, z)), max(w * k, .0004), max(h * k, .0004)) for z, w, h in ((.42, .004, .004), (.38, .030, .034), (.28, .050, .062), (.12, .058, .078), (-.06, .046, .062), (-.20, .026, .036), (-.29, .014, .022))], BRASS, n=14, power=2.1, smooth=60)
    for z, w, h in ((.22, .055, .070), (.06, .056, .074), (-.08, .045, .060)):
        n.torus(P(0, 0, z), h * k * .93, .006 * k, COPPER, axis=(0, 0, 1), n=14, m=4)
    if fins:
        for sg in (-1, 1):
            n.poly([P(0, sg * .010, -.26), P(0, sg * .15, -.41), P(0, sg * .09, -.36), P(0, sg * .03, -.33)], [(0, 1, 2, 3)], VERM, thick=.010 * k)
            n.poly([P(sg * .050, 0, .10), P(sg * .16, -.03, -.06), P(sg * .10, -.01, -.05), P(sg * .045, 0, -.02)], [(0, 1, 2, 3)], VERM, thick=.008 * k)
        n.poly([P(0, .070, .14), P(0, .135, -.02), P(0, .085, -.02), P(0, .055, -.06)], [(0, 1, 2, 3)], VERM, thick=.008 * k)
    for sg in (-1, 1):
        n.torus(P(sg * .040, .022, .30), .015 * k, .005 * k, COPPER, axis=(1, 0, .35 * sg), n=10, m=4); n.ball(P(sg * .041, .022, .302), .012 * k, AMBER, sub=1)
    if glow:
        n.ball(P(0, 0, -.305), (.022 * k, .022 * k, .03 * k), CYAN, sub=1)


def w_shoal(n):
    x, y = .33, .88; arm_mount(n, x, y, .48)
    cs = [(-.058, .0), (.058, .0), (0, .100), (0, -.100)]
    for dx, dy in cs:   # honeycomb cells
        c = V((x + dx, y + .06 + dy, .30)); n.lathe([(.046, 0), (.066, .02), (.066, .52), (.058, .55), (.050, .55), (.050, .30), (0, .28)], c, PETROL if dx else IVORY, axis=(0, 0, 1), n=6, smooth=0)
        n.lathe([(.062, .535), (.070, .54), (.070, .56), (.052, .56)], c, BRASS, axis=(0, 0, 1), n=6, smooth=0); n.lathe([(.062, .14), (.070, .145), (.070, .165), (.062, .17)], c, BRASS, axis=(0, 0, 1), n=6, smooth=0)
        brassfish(n, c + V((0, 0, .46)), .56, glow=False, fins=False)
    n.box((.05, .03, .30), (x, y - .06, .50), COPPER, bevel=.008)
    n.tube([(x, y + .1, .30), (.15, 1.0, .20), (.05, .93, .05)], .009, SUIT, n=6)


def w_eel(n):
    x, y = .30, .92; arm_mount(n, x, y, .50)
    # an electric eel wound round a brass lance, head forward
    n.cyl((x, y + .04, .30), (x, y + .04, 1.02), .017, BRASS, n=12); n.lathe([(0, -.03), (.04, -.02), (.05, .02), (.03, .06)], (x, y + .04, .32), COPPER, axis=(0, 0, 1), n=16)
    P, R = [], []
    for i in range(19):
        t = i / 18; a = t * 15.5; q = .052 if t < .92 else .03; P.append((x + math.cos(a) * q, y + .04 + math.sin(a) * q, .34 + .58 * t)); R.append(.007 + .018 * min(1, t * 2.4))
    P += [(x, y + .085, .98), (x, y + .075, 1.05), (x, y + .060, 1.11)]; R += [.029, .031, .012]
    n.tube(P, R, PETROL, n=8, res=3, smooth=70)
    for i in range(2, 18, 1):   # charged spots along the flank
        q = V(P[i]) + (V(P[i]) - V((x, y + .04, P[i][2]))).normalized() * R[i] * .86; n.ball(q, .0095, CYAN, sub=1)
    for sg in (-1, 1):
        n.ball((x + sg * .022, y + .092, 1.055), .0085, COLD, sub=1)
        n.tube([(x + sg * .012, y + .055, 1.09), (x + sg * .055, y + .05, 1.13), (x + sg * .030, y + .045, 1.20)], [.008, .006, .002], BRASS, n=6, res=3)
    n.ball((x, y + .045, 1.135), .021, COLD, sub=2)
    for z in (.44, .60, .76):
        n.torus((x, y + .04, z), .084, .006, BRASS, axis=(0, 0, 1), n=20, m=5); n.cyl((x, y - .044, z), (x, y - .02, z), .008, BRASS, n=6)
    n.beam((x, y - .046, .40), (x, y - .046, .80), .016, BRASS)


def spear(n, o, L, k=1.0):
    o = V(o); n.cyl(o, o + V((0, 0, L * .80)), .014 * k, WOODS, n=9); n.cyl(o + V((0, 0, L * .62)), o + V((0, 0, L * .88)), .017 * k, BRASS, r2=.013 * k, n=9)
    t = o + V((0, 0, L)); n.lathe([(.013 * k, 0), (.030 * k, .015 * k), (.022 * k, .07 * k), (0, L * .14)], t - V((0, 0, L * .14)), PALE, axis=(0, 0, 1), n=8, smooth=30)
    for i in range(3):   # barbs
        a = i * 2 * PI / 3 + .5; e = V((math.cos(a), math.sin(a), 0)); b = t - V((0, 0, L * .12))
        n.poly([b + e * .015 * k + V((0, 0, .05 * k)), b + e * .085 * k - V((0, 0, .085 * k)), b + e * .040 * k - V((0, 0, .02 * k)), b + e * .014 * k - V((0, 0, .025 * k))], [(0, 1, 2, 3)], STEEL, thick=.010 * k)
    n.torus(o + V((0, 0, .03)), .022 * k, .006 * k, BRASS, axis=(1, 0, 0), n=12, m=5)


def w_harpoon(n):
    x, y = .30, .93; arm_mount(n, x, y, .52)
    n.lathe([(0, -.02), (.034, -.015), (.044, .02), (.042, .10), (.034, .13), (.030, .40), (.040, .43), (.046, .46), (.032, .47), (.018, .46)], (x, y + .05, .36), COPPER, axis=(0, 0, 1), n=18, smooth=40)
    for z in (.48, .60, .72):
        n.torus((x, y + .05, z), .035, .006, BRASS, axis=(0, 0, 1), n=16, m=5)
    spear(n, (x, y + .05, .60), .62, .95)
    for s in (-1, 1):   # whalebone bow: the spring that throws it
        n.tube([(x, y + .035, .78), (x + s * .09, y + .03, .76), (x + s * .155, y + .03, .66)], [.018, .013, .007], PALE, n=8, res=4); n.tube([(x + s * .155, y + .03, .66), (x + s * .05, y + .045, .46)], .0035, ROPE, n=4, res=1)
    # rope drum below, line running to the head
    c = V((x + .02, y - .085, .50)); n.cyl(c - V((.055, 0, 0)), c + V((.055, 0, 0)), .046, ROPE, n=16)
    for i in range(6):
        n.torus(c + V((-.045 + i * .018, 0, 0)), .050, .009, ROPE, axis=(1, .04, .06), n=16, m=5)
    for s in (-1, 1):
        n.lathe([(0, 0), (.070, 0), (.074, .006), (.070, .012), (0, .012)], c + V((s * .062 - .006, 0, 0)), VERM, axis=(1, 0, 0), n=18)
    n.tube([c + V((.07, 0, 0)), c + V((.105, 0, 0)), c + V((.105, -.045, .01)), c + V((.135, -.045, .01))], .007, BRASS, n=6, res=2)
    n.tube([c + V((0, .05, .03)), (x - .01, y - .005, .70), (x, y + .02, .92), (x, y + .045, 1.02)], .006, ROPE, n=5, res=4)
    n.tube([(x, y + .05, .34), (x, y + .01, .25), (x, y - .05, .20)], [.024, .022, .026], PETROL, n=10, res=4)


# ───────── projectiles ─────────
def charge(n):
    """Dropped depth charge: a squat horned mine on three flipper feet."""
    n.lathe([(0, .02), (.22, .03), (.31, .09), (.33, .15), (.28, .22), (.16, .27), (0, .285)], (0, 0, 0), VERM, n=24, smooth=50); n.torus((0, .14, 0), .325, .028, BRASS, axis=(0, 1, 0), n=26, m=7)
    for i in range(8):
        a = i * PI / 4; n.ball((math.cos(a) * .345, .14, math.sin(a) * .345), .020, COPPER, sub=1)
    for i in range(6):
        a = i * PI / 3 + .3; e = V((math.cos(a), .75, math.sin(a))); p = V((math.cos(a) * .215, .225, math.sin(a) * .215)); n.cyl(p, p + e * .075, .026, BRASS, r2=.018, n=8); n.ball(p + e * .08, .019, GILL, sub=1)
    for i in range(3):
        a = i * 2 * PI / 3; c, s = math.cos(a), math.sin(a); r = lambda u, v, y: V((c * u - s * v, y, s * u + c * v))
        n.poly([r(.26, -.05, .07), r(.55, -.11, .012), r(.50, 0, .02), r(.55, .11, .012), r(.26, .05, .07)], [(0, 1, 2, 3, 4)], PETROL, thick=.018)
    n.lathe([(.085, 0), (.075, .025), (.05, .03)], (0, .28, 0), BRASS, n=16); n.ball((0, .305, 0), .058, RED, sub=2)


def fish(n):
    brassfish(n, (0, 0, 0), 1.0)


def harpoon(n):
    spear(n, (0, 0, 0), 1.4, 1.5)


# ───────── bolt-ons ─────────
def g_fins(n):
    for sx in (-1, 1):
        c = V((sx * .385, .36, -.76)); n.cyl((sx * .19, .36, -.76), (sx * .40, .36, -.76), .026, COPPER, n=12, bevel=.004)
        n.lathe([(0, -.012), (.13, -.012), (.15, 0), (.13, .012), (0, .03)], c, VERD, axis=(sx, 0, 0), n=22, smooth=30)
        for i in range(9):   # saw-edged fins, raked like a circular current
            a = 2 * PI * i / 9; e, t = V((0, math.cos(a), math.sin(a))), V((0, -math.sin(a), math.cos(a)))
            pts = [e * .11 - t * .035, e * .20 - t * .025, e * .215 + t * .002, e * .245 + t * .006, e * .250 + t * .034, e * .285 + t * .044, e * .315 + t * .110, e * .22 + t * .075, e * .12 + t * .045]
            n.poly([c + q for q in pts], [tuple(range(9))], IVORY if i % 3 else VERM, thick=.014)
            n.tube([c + e * .10 + V((sx * .012, 0, 0)), c + e * .20 + t * .025 + V((sx * .012, 0, 0)), c + e * .30 + t * .095], [.010, .008, .002], BRASS, n=5, res=2)
        spike(n, c + V((sx * .02, 0, 0)), (sx, 0, 0), .11, .034, BRASS, m=9)


def g_jets(n):
    for sx in (-1, 1):
        x = sx * .27; n.lathe([(0, 0), (.030, .006), (.056, .035), (.066, .09), (.066, .30), (.055, .37), (.030, .41), (.024, .44)], (x, .885, -1.00), PETROL, axis=(0, 0, 1), n=20, smooth=60)
        n.lathe([(0, -.01), (.026, 0), (.034, .02), (.050, .085), (.054, .09), (.046, .085), (.026, .02), (0, .015)], (x, .885, -.99), BRASS, axis=(0, 0, -1), n=18, smooth=60); n.ball((x, .885, -1.035), (.034, .034, .010), CYAN, sub=1)
        for z in (-.88, -.70):
            n.torus((x, .885, z), .069, .008, BRASS, axis=(0, 0, 1), n=20, m=6)
        n.box((.016, .035, .12), (x + sx * .066, .885, -.79), CYAN, bevel=.006)   # water gauge
        n.torus((x, .885, -.545), .030, .007, VERM, axis=(0, 0, 1), n=14, m=5)
        n.tube([(x, .885, -.57), (sx * .22, .85, -.42), (sx * .19, .64, -.12), (sx * .12, .60, .06)], .011, COPPER, n=7, res=5); n.box((.035, .08, .30), (sx * .24, .81, -.79), COPPER, bevel=.010)


def g_plates(n):
    LOB, RIM = Mat(0x9c2f1a, .32, .05, edge=.6, edgecol=0xf0b48a), Mat(0xd98a5c, .4, 0)
    def shell(m, f, K=7, J=3):   # f(s -1..1 across, t 0..1 towards the free edge)
        vs = [f(-1 + 2 * i / K, j / J) for i in range(K + 1) for j in range(J + 1)]
        m.poly(vs, [(i * (J + 1) + j, (i + 1) * (J + 1) + j, (i + 1) * (J + 1) + j + 1, i * (J + 1) + j + 1) for i in range(K) for j in range(J)], LOB, thick=.012, smooth=60)
        dye(m, lambda x, y, z, g: (lin(0x4a1420), .35 + .9 * g(14)))
        m.tube([f(-1 + 2 * i / 6, 1) for i in range(7)], [.005, .010, .012, .013, .012, .010, .005], RIM, n=5, res=2)
    def side(m):
        for i in range(4):   # four belly segments, each lapping over the one below
            y, zc = .90 - i * .155, .42 - .012 * i; w = .125 - .010 * i
            shell(m, lambda q, t: V((.335 + (.030 + .030 * t ** 2) - .085 * abs(q) ** 2.2, y - .195 * t + .035 * q * q, zc + w * q)))
            spike(m, (.385, y - .13, zc), (1, -.2, -.5), .065, .014, PALE)
        for i in range(4):   # and the tail, lapping backwards and narrowing
            z, h = -.52 - i * .135, .180 - .018 * i
            shell(m, lambda q, t: V((.345 + (.026 + .026 * t ** 2) - .075 * abs(q) ** 2.2, .60 + h * q, z - .175 * t + .04 * q * q)))
            spike(m, (.392, .60 + h * .45, z - .12), (1, .5, -.8), .06, .013, PALE)
        m.tube([(.16, .42, .30), (.28, .50, .38), (.33, .52, .38)], .013, BRASS, n=7, res=3); m.tube([(.14, .78, .30), (.27, .80, .36), (.34, .80, .34)], .013, BRASS, n=7, res=3)
        m.tube([(.13, .66, -.56), (.28, .62, -.60), (.365, .60, -.62)], .013, BRASS, n=7, res=3); m.tube([(.13, .70, -.98), (.28, .64, -1.0), (.365, .60, -1.0)], .013, BRASS, n=7, res=3)
    mirror(n, side)


def g_lung(n):
    n.lathe([(0, 0), (.07, .008), (.12, .045), (.135, .09), (.135, .35), (.12, .395), (.07, .432), (0, .44)], (-.22, .94, -1.24), IVORY, axis=(1, 0, 0), n=26, smooth=60)
    for x in (-.12, .12):
        n.torus((x, .94, -1.24), .140, .012, BRASS, axis=(1, 0, 0), n=26, m=6); n.beam((x, .86, -.98), (x, .82, -1.30), .024, COPPER)
    n.lathe([(.055, 0), (.055, .02), (.046, .028)], (0, .94, -1.375), BRASS, axis=(0, 0, -1), n=20); n.ball((0, .94, -1.385), (.045, .045, .016), CYAN, sub=2)   # pressure porthole
    n.torus((0, 1.115, -1.24), .034, .008, VERM, axis=(0, 1, 0), n=16, m=6); n.cyl((0, 1.07, -1.24), (0, 1.125, -1.24), .013, BRASS, n=9)
    n.tube([(-.20, .94, -1.24), (-.272, .93, -1.21), (-.285, .87, -1.06), (-.22, .76, -.86), (-.15, .70, -.56), (-.12, .74, -.20)], .015, SUIT, n=9, res=6, folds=.5, fscale=90)


def g_siren(n):  # authored in the bike frame, parented to the fork
    P, R = [], []
    for i in range(17):   # a ram's-horn shell that opens towards the road
        t = i / 16; a = -2.1 + t * 7.4; q = .022 + .072 * t; P.append((.012 - .03 * t, 1.36 + math.sin(a) * q, .55 + math.cos(a) * q)); R.append(.010 + .030 * t)
    P += [(-.02, 1.335, .69), (-.02, 1.35, .77), (-.02, 1.365, .815)]; R += [.042, .060, .080]
    n.tube(P, R, IVORY, n=14, res=3, caps=False, smooth=70)
    n.lathe([(0, -.10), (.076, -.03), (.087, -.006), (.097, .004), (.089, .012), (.066, -.022), (.040, -.07), (0, -.09)], (-.02, 1.366, .818), BRASS, axis=(0, .2, 1), n=24, smooth=60)
    for i in (6, 9, 12, 15):
        d = (V(P[i + 1]) - V(P[i - 1])).normalized(); n.torus(P[i], R[i] * 1.06, .005, BRASS, axis=d, n=16, m=5)
    n.tube([(0, 1.06, .42), (0, 1.18, .47), (0, 1.29, .51)], [.018, .013, .018], BRASS, n=9, res=3); n.ball((-.02, 1.350, .775), .018, AMBER, sub=1)


def g_ink(n):
    INK = Mat(0x34204a, .22, .1, edge=.3, edgecol=0x9a7ac0)
    n.lathe([(0, 0), (.045, .01), (.078, .05), (.092, .13), (.088, .24), (.060, .32), (.028, .37), (0, .385)], (0, .56, -1.16), INK, axis=(0, 0, 1), n=22, smooth=70)
    for z in (-1.06, -.92):
        n.torus((0, .56, z), .093, .009, BRASS, axis=(0, 0, 1), n=20, m=6)
    for sg in (-1, 1):   # squid eyes, and the two siphons
        n.torus((sg * .080, .585, -1.115), .024, .007, BRASS, axis=(sg, .2, -.5), n=14, m=5); n.ball((sg * .078, .584, -1.113), .021, VIOLET, sub=1)
        n.tube([(sg * .045, .56, -.90), (sg * .125, .575, -1.02), (sg * .135, .56, -1.20), (sg * .13, .55, -1.36), (sg * .13, .55, -1.46)], [.014, .022, .024, .030, .044], INK, n=12, res=4, caps=False)
        n.lathe([(0, -.075), (.042, -.03), (.053, .008), (.050, .020), (.034, .008), (.020, -.05), (0, -.06)], (sg * .13, .55, -1.45), BRASS, axis=(0, 0, -1), n=18)
    for i in range(5):   # trailing arms
        x = -.05 + .025 * i; n.tube([(x * .6, .52, -1.12), (x, .47, -1.26), (x * 1.5, .46 - .02 * (i % 2), -1.40), (x * 1.9, .49, -1.50)], [.016, .012, .008, .002], INK, n=6, res=3)


# ───────── pickups and things in the road ─────────
AIRG = Mat(0x3fa8b4, .12, .0, emis=.50)
AIRB = Mat(0x5fd0dc, .10, .0, emis=.80)


def airbell(n):
    """A bell of breathable air: the thing you must not miss."""
    n.lathe([(.30, .0), (.38, .02), (.40, .07), (.35, .11), (.30, .12)], (0, 0, 0), BRASS, n=28, smooth=35)
    n.lathe([(0, .09), (.30, .10), (.315, .30), (.30, .52), (.24, .70), (.14, .81), (0, .85)], (0, 0, 0), AIRG, n=26, smooth=80)
    for i in range(6):
        a = i * PI / 3; c, s = math.cos(a), math.sin(a); n.tube([(c * .33, .10, s * .33), (c * .345, .30, s * .345), (c * .33, .53, s * .33), (c * .26, .72, s * .26), (c * .11, .87, s * .11)], [.022, .017, .016, .017, .022], BRASS, n=7, res=3)
    n.torus((0, .42, 0), .335, .015, COPPER, axis=(0, 1, 0), n=28, m=6)
    n.lathe([(.12, .86), (.13, .89), (.09, .93), (.05, .95), (0, .955)], (0, 0, 0), BRASS, n=18); n.torus((0, 1.04, 0), .085, .020, BRASS, axis=(0, 0, 1), n=20, m=7)
    for i, (a, y, r) in enumerate(((.5, .22, .065), (1.6, .34, .045), (2.6, .20, .05), (3.4, .52, .06), (4.4, .30, .07), (5.4, .56, .05), (.9, .60, .045), (2.1, .58, .055), (4.9, .17, .04), (3.9, .68, .035), (5.9, .38, .04))):
        q = .295 if y < .45 else .27 if y < .6 else .235; n.ball((math.cos(a) * q, y, math.sin(a) * q), r, AIRB, sub=1 if r < .042 else 2)
    n.cyl((.0, .955, 0), (.0, 1.0, 0), .03, COPPER, n=8)


PEARLG = Mat(0xc06f9a, .14, .15, emis=.60)


def pearl(n):
    n.lathe([(.19 * math.cos(PI * (k / 12 - .5)), .19 * math.sin(PI * (k / 12 - .5))) for k in range(13)], (0, .47, .04), PEARLG, n=22, smooth=90)
    dye(n, lambda x, y, z, f: ((lin(0xd9b0a0), (y - .46) * 4) if y > .46 else (lin(0x6a4fb0), (.46 - y) * 4)))
    n.lathe([(0, .13), (.15, .15), (.17, .22), (.12, .28), (0, .30)], (0, 0, .03), Mat(0xb0524e, .3, 0), n=10, smooth=90)   # the soft part it sits in
    K, T = 18, (.12, .42, .72, 1.0)
    for up in (0, 1):   # two ribbed halves of a scallop meeting at one hinge
        vs = []
        for i in range(K + 1):
            a = PI * (.06 + .88 * i / K); k = (.90 if i % 2 else 1.0) * (.70 + .30 * math.sin(a))
            for t in T:
                u, v = math.cos(a) * .52 * t * k, math.sin(a) * .60 * t * k; d = math.sin(PI * (.08 + .84 * t)) * .11 + (0 if i % 2 else .026 * t)
                vs.append((u, .19 + v * .97, -.24 - d - v * .08) if up else (u, .19 - d + v * .22, -.24 + v * .97))
        L = len(T); n.poly(vs, [(i * L + j, (i + 1) * L + j, (i + 1) * L + j + 1, i * L + j + 1) for i in range(K) for j in range(L - 1)], Mat(0xf2ddd0, .35, 0, edge=.4, edgecol=0xffffff), thick=.016, smooth=62)
        dye(n, lambda x, y, z, f, up=up: (lin(0xd97f92), .85 * (1 - min(1, math.hypot(x / .41, ((y - .19) if up else (z + .24)) / .6)))))


def trove(n):
    """Sea chest with something useful in it; the buoy light on top says so."""
    n.box((1.0, .42, .62), (0, .25, 0), PETROL, bevel=.02, seg=2)
    n.tube([(-.49, .47, 0), (-.485, .47, 0), (.485, .47, 0), (.49, .47, 0)], [.29, .308, .308, .29], PETROL, n=26, res=1, smooth=40)
    for x in (-.42, 0, .42):
        n.box((.075, .47, .66), (x, .25, 0), BRASS, bevel=.012)
        n.torus((x, .47, 0), .305, .035, BRASS, axis=(1, 0, 0), n=26, m=5, squash=1.1)
        for z in (-.335, .335):
            for y in (.10, .40): n.ball((x, y, z), .020, COPPER, sub=1)
    n.box((1.03, .05, .65), (0, .475, 0), COPPER, bevel=.010)
    for z in (-1, 1):
        n.lathe([(0, .02), (.07, .018), (.085, 0)], (.21, .42, z * .325), BRASS, axis=(0, 0, z), n=16); n.ball((.21, .42, z * .335), (.042, .042, .02), CYAN, sub=2)
        n.lathe([(0, .02), (.07, .018), (.085, 0)], (-.21, .42, z * .325), BRASS, axis=(0, 0, z), n=16); n.ball((-.21, .42, z * .335), (.042, .042, .02), CYAN, sub=2)
        n.tube([(z * .515, .20, -.12), (z * .60, .17, -.09), (z * .60, .17, .09), (z * .515, .20, .12)], .018, ROPE, n=7, res=3)
    n.lathe([(.12, .72), (.13, .76), (.09, .79), (.05, .80)], (0, 0, 0), BRASS, n=16); n.lathe([(.075, .79), (.105, .88), (.10, .98), (.06, 1.06), (0, 1.09)], (0, 0, 0), COLD, n=18, smooth=80)
    for i in range(4):
        a = i * PI / 2 + .78; c, s = math.cos(a), math.sin(a); n.tube([(c * .10, .77, s * .10), (c * .135, .90, s * .135), (c * .10, 1.05, s * .10), (0, 1.14, 0)], .012, BRASS, n=6, res=3)
    n.ball((0, 1.15, 0), .026, BRASS, sub=1)


def navalmine(n):
    n.lathe([(0, .02), (.17, .05), (.31, .17), (.375, .36), (.375, .46), (.31, .63), (.17, .75), (0, .78)], (0, 0, 0), WET2, n=16, smooth=60)
    n.torus((0, .41, 0), .378, .024, COPPER, axis=(0, 1, 0), n=16, m=4)
    for i in range(5):
        a = i * 2 * PI / 5; 
        for y, k, o in ((.60, .31, 0), (.22, .32, .6)):
            e = V((math.cos(a + o), .6 if y > .4 else -.35, math.sin(a + o))).normalized(); p = V((math.cos(a + o) * k, y, math.sin(a + o) * k)); n.cyl(p - e * .02, p + e * .11, .042, BRASS, r2=.026, n=6)
    n.lathe([(.12, .75), (.11, .80), (.07, .82)], (0, 0, 0), BRASS, n=10); n.ball((0, .83, 0), .072, RED, sub=2)
    for i in range(6):
        a = i * PI / 3; n.ball((math.cos(a) * .372, .41, math.sin(a) * .372), .030, RED if i % 2 else BRASS, sub=1)


def urchin(n):
    c = V((0, .42, 0)); n.ball(c, (.40, .34, .40), WET, sub=2)
    N = 86
    for i in range(N):
        k = (i + .5) / N; ph = math.acos(1 - 1.72 * k); th = i * 2.39996; d = V((math.sin(ph) * math.cos(th), math.cos(ph), math.sin(ph) * math.sin(th)))
        L = (.46 if i % 3 else .30) * (1 if d.y > -.2 else .55); q = c + V((d.x * .37, d.y * .31, d.z * .37)); n.cyl(q, q + d * L, .021, WET2 if i % 4 else Mat(0x3a2358, .35, .1), r2=.001, n=4, caps=False)
    for i in range(18):
        th = i * PI * 2 / 6 + (.35 if i % 3 else 0); y = (.62, .42, .55)[i % 3]; r = math.sqrt(max(0, 1 - ((y - .42) / .34) ** 2)) * .40; n.ball((math.cos(th + i * .11) * r, y, math.sin(th + i * .11) * r), .036, VIOLET, sub=1)


COAT = Mat(0xd8d2c4, .5, .05, paint=1.0)


def bystander(n):
    """Harbour folk: oilskin cape, brass helmet, a lantern held up to see who is coming."""
    n.lathe([(.0, .10), (.35, .10), (.31, .32), (.245, .66), (.205, .93), (.24, 1.18), (.13, 1.40)], (0, 0, 0), COAT, n=11, smooth=60)
    n.torus((0, .93, 0), .212, .026, VERM, axis=(0, 1, 0), n=11, m=3)
    n.lathe([(.20, 1.06), (.35, 1.04), (.32, 1.20), (.24, 1.34), (.13, 1.41)], (0, 0, 0), COAT, n=11, smooth=60)
    for sx in (-1, 1): n.box((.14, .09, .28), (sx * .11, .045, .05), SUIT, bevel=0)
    n.torus((0, 1.40, 0), .15, .030, COPPER, axis=(0, 1, 0), n=12, m=4)
    n.lathe([(.14, 1.41), (.175, 1.50), (.178, 1.60), (.13, 1.71), (.05, 1.755), (0, 1.76)], (0, 0, 0), BRASS, n=14, smooth=80)
    n.torus((0, 1.575, .165), .085, .018, COPPER, axis=(0, 0, 1), n=12, m=4); n.lathe([(.078, 0), (.05, .022), (0, .03)], (0, 1.575, .165), Mat(0xd88a30, .3, 0, emis=.5), axis=(0, 0, 1), n=10, smooth=80)
    for sx in (-1, 1): n.lathe([(.05, 0), (.045, .02), (0, .026)], (sx * .17, 1.58, .0), GLASS, axis=(sx, 0, 0), n=7)
    n.tube([(.20, 1.22, .05), (.33, 1.10, .22), (.34, 1.24, .40)], [.075, .06, .045], COAT, n=6, res=2); n.tube([(-.20, 1.27, 0), (-.28, 1.0, .06), (-.24, .80, .16)], [.075, .06, .045], COAT, n=6, res=2)
    n.cyl((.34, 1.26, .40), (.34, 1.17, .40), .008, BRASS, n=4); n.cyl((.34, 1.17, .40), (.34, 1.11, .40), .03, BRASS, r2=.07, n=7); n.cyl((.34, 1.11, .40), (.34, .97, .40), .052, WARM, n=7); n.cyl((.34, .97, .40), (.34, .94, .40), .065, BRASS, n=7)


JOBS = {
    'lamprey': (lamprey, dict(ao=.35, rays=24)),
    'drowned': (drowned, dict(ao=.30, rays=24, ground=False)),
    'crab': (crab, dict(ao=.7, rays=24)),
    'leviathan': (leviathan, dict(ao=1.6, rays=22)),
}


def _one(fn):
    n = Node(fn.__name__)
    random.seed(fn.__name__)
    fn(n)
    return [n]


for _fn in (w_shell, w_urchin, w_charge, w_shoal, w_eel, w_harpoon, charge, fish, harpoon, g_fins, g_jets, g_plates, g_lung, g_siren, g_ink):
    JOBS[_fn.__name__] = ((lambda f=_fn: _one(f)), dict(ao=.2, rays=24, ground=False))
for _fn in (airbell, pearl, trove, navalmine, urchin, bystander):
    JOBS[_fn.__name__] = ((lambda f=_fn: _one(f)), dict(ao=.4, rays=24))


def _facing(make):
    return lambda: outward(make())


JOBS = {k: (_facing(mk), kw) for k, (mk, kw) in JOBS.items()}
