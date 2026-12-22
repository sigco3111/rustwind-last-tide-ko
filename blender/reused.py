# Two models carried over from the first version, plus helpers the other modules share.
from kit import *




def mirror(node, fn):
    """Build a part on the left (+X) and mirrored on the right."""
    keep = node.xf.copy()
    fn(node)
    node.xf = keep @ Matrix.Diagonal((-1, 1, 1, 1))
    fn(node)
    node.xf = keep


def one(fn):
    n = Node(fn.__name__)
    random.seed(fn.__name__)
    fn(n)
    return [n]


def anchor(n):
    n.tube([(0, 6.2, 0), (0, .8, 0)], .22, RUST, n=12, res=2)
    n.tube([(-2.3, 2.6, 0), (-1.7, 1.0, 0), (0, .3, 0), (1.7, 1.0, 0), (2.3, 2.6, 0)], [.12, .26, .32, .26, .12], RUST, n=12)
    n.cyl((-1.5, 5.4, 0), (1.5, 5.4, 0), .13, RUST, n=10, bevel=.03); n.torus((0, 6.7, 0), .5, .11, RUST, axis=(0, 0, 1), n=24, m=8)
    for i in range(9):
        n.torus((.5 + i * .55, max(.12, 6.2 - i * .95), .2 * math.sin(i)), .26, .07, RUSTD, axis=((1, 0, 0) if i % 2 else (.3, .3, 1)), n=14, m=6)


def rig(n):
    """Offshore platform standing on the dry seabed; the road passes under the deck (30 × 30 m, 19 m clear)."""
    for x in (-15, 15):
        for z in (-14, 14):
            n.cyl((x, -1, z), (x * .92, 20, z * .92), 1.25, CONC, r2=1.0, n=22, maxedge=5); n.torus((x, 6, z), 1.35, .16, RUST, axis=(0, 1, 0), n=22, m=6)
            n.cyl((x, 0, z), (x, 1.6, z), 2.2, CONC, n=22, bevel=.12)
    for z in (-14, 14):
        n.cyl((-14.5, 8, z), (14, 17.5, z), .38, RUST, n=10) if z < 0 else None
    for x in (-15, 15):
        n.cyl((x * .98, 4, -13.6), (x * .94, 17, 13), .38, RUST, n=10); n.cyl((x * .98, 4, 13.6), (x * .94, 17, -13), .38, RUST, n=10)
    n.box((34, 1.6, 32), (0, 20.5, 0), RUST, bevel=.15, maxedge=4)
    for x in range(-15, 16, 5):
        n.beam((x, 19.5, -15.5), (x, 19.5, 15.5), .5, RUSTD, h=.9)
    n.box((14, 5, 9), (-8, 23.8, -9), PAINT, bevel=.12, maxedge=2.5); n.box((10, 4, 8), (9, 23.3, 9), CONC, bevel=.12, maxedge=2.5)
    n.box((8, 3.4, 7), (-8, 28.0, -9), PAINT, bevel=.12, maxedge=2.5)
    for i in range(6):
        n.box((1.4, 1.1, .1), (-13 + i * 2.1, 24.3, -4.45), WINDOW if i % 3 else GLASS); n.box((1.2, 1.1, .1), (5.5 + 1.5 * i, 23.8, 4.95), WINDOW if i % 2 else GLASS)
    n.lattice((3, 21.3, -3), (3, 47, -3), 7.5, 2.0, 9, .34, RUST); n.box((3, 1, 3), (3, 47.3, -3), RUSTD, bevel=.1); n.ball((3, 48.4, -3), .4, LAMPR, sub=2)
    n.lattice((14, 21.3, -12), (31, 34, -20), 1.8, .9, 9, .16, RUST); n.cyl((31, 34, -20), (32.4, 35, -20.7), .4, DARK, n=12)
    for x, z in ((-12, 9), (-7, 11)):
        n.cyl((x, 21.3, z), (x, 27.5, z), 1.9, PAINT, n=26, bevel=.08); n.torus((x, 25, z), 1.95, .08, RUST, axis=(0, 1, 0), n=26, m=5)
    for i in range(5):
        n.tube([(-15 + i * .55, 21, 15.4), (-15 + i * .55, 19.4, 16.2), (-15 + i * .55, 3 + i, 16.4), (-15.4 + i * .5, .2, 18 + i)], .22, RUST if i % 2 else STEEL, n=9, res=4)
    for x in (-16.8, 16.8):
        for z in range(-15, 16, 3):
            n.cyl((x, 21.3, z), (x, 22.5, z), .05, HAZ, n=5)
        n.cyl((x, 22.5, -15.5), (x, 22.5, 15.5), .06, HAZ, n=5)
    for x, z in ((-10, -15.6), (0, -15.6), (10, -15.6), (-10, 15.6), (0, 15.6), (10, 15.6), (0, 0), (-8, 0), (8, 0)):
        n.lathe([(.5, -.1), (.2, .2), (0, .22)], (x, 18.9, z), RUST, n=14); n.ball((x, 18.78, z), .26, LAMP, sub=2)


JOBS = {fn.__name__: ((lambda f=fn: one(f)), dict(ao=ao, rays=22)) for fn, ao in ((anchor, .8), (rig, 7))}
