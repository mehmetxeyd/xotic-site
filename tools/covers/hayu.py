"""Hayu: the heart in front of a pixel sun, with swords coming from every side. Needs export-hayu.py first."""

from kit import *
import warnings

warnings.filterwarnings('ignore')
from PIL import Image

W, H, SPP, OUT = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
I = S + 'hayu/'
s = start(W, H, SPP, look='AgX - High Contrast', bounces=6)
r = np.random.default_rng(7)
rad = math.radians
Id = Matrix()


def px(n):
    return np.array(Image.open(I + n).convert('RGBA')).astype(int)


def rowM(M, w, h, d, c):
    M = np.array(M)
    return [
        *M[0, :3],
        M[0, 3],
        *M[1, :3],
        M[1, 3],
        *M[2, :3],
        M[2, 3],
        w,
        h,
        d,
        *c,
        0,
    ]  # box in Blender space: w along x, h along y, d along z


hexc = lambda p: lin('#%02x%02x%02x' % tuple(int(v) for v in p[:3]))


# ---- the factories, cut out of thick card in three rows
def skyline(n, y, u, x0, copies, depth, haze, back=0.0, z0=0.0):
    a = px(n)
    al = a[..., 3] > 128
    tone = np.where(al, 1 + (a[..., 0] < 156), 0)
    hh, ww = tone.shape
    done = []
    live = {}
    for j in range(hh):
        t = tone[j]
        e = np.flatnonzero(np.diff(np.r_[-1, t, -1]))
        now = {}
        for p, q in zip(e[:-1], e[1:]):
            if t[p]:
                k = (p, q, t[p])
                now[k] = live.pop(k, j)
        done += [(k, j0, j) for k, j0 in live.items()]
        live = now
    done += [(k, j0, hh) for k, j0 in live.items()]
    col = {1: hexc(a[tone == 1][0]), 2: hexc(a[tone == 2][0]) if (tone == 2).any() else 0}
    R = []
    for c in range(copies):
        for (p, q, t), j0, j1 in done:
            R.append(
                [
                    1,
                    0,
                    0,
                    x0 + (c * ww + (p + q) / 2) * u,
                    0,
                    1,
                    0,
                    y + (back if t == 2 else 0) + depth / 2,
                    0,
                    0,
                    1,
                    z0 + (hh - (j0 + j1) / 2) * u,
                    (q - p) * u,
                    depth,
                    (j1 - j0) * u,
                    *col[t],
                    0,
                ]
            )
    boxes(n, np.array(R), mat(n, rough=0.8, haze=haze), ch=0.012, frac=0.2, game=False)
    return len(R)


skyline('sky1_3.png', 0, 0.0625, -30, 2, 1.0, None, 0.3, -8.2)
skyline('sky1_2.png', 13, 0.1, -52, 2, 1.4, ('#ff7a78', 0.012, 0.9), 0.0, -14.5)
skyline('sky1_1.png', 30, 0.15, -80, 2, 2.0, ('#ffa294', 0.02, 1.0), 0.0, -20.0)
# ---- a sun made of pixels
SX, SZ, SR = 14.5, 12.5, 16
R = []
q = 1.75
for i in range(-SR, SR + 1):
    k = int(math.sqrt(max(0, (SR + 0.5) ** 2 - i * i)))
    R.append([1, 0, 0, SX, 0, 1, 0, 75, 0, 0, 1, SZ + i * q, (2 * k + 1) * q, 0.1, q * 1.001, *lin('#ffe3c4'), 0])
sb = boxes('sun', np.array(R), mat('sunm', emit='attr', power=1.9), ch=0.001, game=False)
sb.visible_diffuse = sb.visible_shadow = sb.visible_glossy = False


# ---- puffy things out of pixels
def dist(m):
    m = np.pad(m, 1)
    d = np.zeros(m.shape)
    cur = m.copy()
    k = 0
    while cur.any():
        k += 1
        d[cur] = k
        c = cur.copy()
        cur = c & np.roll(c, 1, 0) & np.roll(c, -1, 0) & np.roll(c, 1, 1) & np.roll(c, -1, 1)
    return d[1:-1, 1:-1]


def puff(g, M, u, thick, m, name, ch=0.035, colour=None):
    """g: pixels (h, w, rgba). Cubes only where they can be seen."""
    al = g[..., 3] > 40
    d = dist(al)
    hh, ww = al.shape
    hz = np.where(al, thick(d), -1).astype(int)
    R = []
    for j in range(hh):
        for i in range(ww):
            if hz[j, i] < 0:
                continue
            nb = min(
                (hz[b, a] if 0 <= b < hh and 0 <= a < ww else -1)
                for a, b in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1))
            )
            c = colour(g[j, i]) if colour else hexc(g[j, i])
            for z in range(-hz[j, i], hz[j, i] + 1):
                if abs(z) < hz[j, i] and abs(z) <= nb:
                    continue
                R.append(
                    rowM(
                        M @ Matrix.Translation(((i - (ww - 1) / 2) * u, -z * u, ((hh - 1) / 2 - j) * u)),
                        u,
                        u,
                        u,
                        c * (1 if z >= 0 else 0.8),
                    )
                )
    return boxes(name, np.array(R), m, ch=u * 0.13, frac=0.3, game=False)


heart = px('main_heart.png')[155:320:10, 115:290:10]
sword = px('sword.png')[125:280:10, 15:350:10]
HC = Vector((2.7, -9.5, 8.9))
HU = 0.29
hm = mat('heart', rough=0.2, coat=1.0, coat_rough=0.05, sub=0.1, emit='attr', power=0.22)
dk = lambda p: hexc(p) * (np.array([0.80, 0.5, 0.86]) if p[1] < 60 else 1.0)
hp = puff(
    heart,
    Matrix.Translation(HC)
    @ Matrix.Rotation(rad(-13), 4, 'Z')
    @ Matrix.Rotation(rad(6), 4, 'X')
    @ Matrix.Rotation(rad(-5), 4, 'Y'),
    HU,
    lambda d: np.round(np.sqrt(np.clip(1 - (1 - np.minimum(d, 6) / 6.0) ** 2, 0, 1)) * 4.4),
    hm,
    'heart',
    colour=dk,
)
steel = mat('steel', rough=0.26, metal=0.35, coat=0.8, emit='attr', power=0.20)


def fly(g, m, tip, frm, u, roll=0.0, trail=9):
    """A sword whose point is at tip and which comes from frm."""
    tip, frm = Vector(tip), Vector(frm)
    x = (frm - tip).normalized()
    up = Vector((0, 0, 1))
    y = up.cross(x).normalized()
    z = x.cross(y)
    Rm = Matrix((x, y, z)).transposed().to_4x4() @ Matrix.Rotation(rad(roll), 4, 'X')
    L = g.shape[1] * u
    M = Matrix.Translation(tip + x * L / 2) @ Rm
    puff(
        g,
        M,
        u,
        lambda d: np.where(d >= 3, 1, np.where(d >= 2, 1, 0)),
        m,
        'sword',
        colour=lambda p: np.clip((hexc(p) - 0.27) * 1.9 + 0.33, 0.1, 1) * [0.80, 0.95, 1.12] * 1.25,
    )
    T = []
    for _ in range(trail):
        l = r.uniform(2.5, 8.0)
        T.append(
            rowM(
                M
                @ Matrix.Translation(
                    (
                        L / 2 + l / 2 + r.uniform(-0.8, 1.5),
                        r.uniform(-0.1, 0.1),
                        r.uniform(-0.36, 0.36) * g.shape[0] * u,
                    )
                ),
                l,
                0.025,
                0.035,
                lin('#ffe0d6'),
            )
        )
    b = boxes('trail', np.array(T), TR_, ch=0.004, game=False)
    b.visible_shadow = b.visible_diffuse = False


TR_ = mat('trail', emit='attr', power=1.1)
c = HC


def ray(deg, near, u=0.168, d0=3.15, g=sword, m=steel, roll=0.0, back=0.0):
    a = rad(deg)
    q = Vector((math.cos(a), 0, math.sin(a)))
    fly(g, m, c + q * d0 + Vector((0, back, 0)), c + q * (d0 + 8) + Vector((0, back - near, 0)), u, roll)


ray(14, 4.2, 0.178, 3.2, roll=16)
ray(50, -2.0, 0.165, 3.3, roll=-14)
ray(93, 1.5, 0.15, 3.3, roll=20)
ray(205, 4.6, 0.185, 3.1, roll=12)
ray(243, 1.0, 0.16, 3.6, roll=-16)
ray(292, 3.0, 0.165, 3.6, roll=18)
ray(330, 1.0, 0.165, 3.2, roll=-10)
# ---- sparks of the heart
P = []
for _ in range(90):
    a, b, d = r.uniform(0, 6.28), r.normal(0, 0.5), r.uniform(3.2, 7.5)
    k = r.choice([0.06, 0.09, 0.13])
    P.append(
        rowM(
            Matrix.Translation(c + Vector((math.cos(a) * d, r.uniform(-2, 2), math.sin(a) * d * 0.9)))
            @ Matrix.Rotation(r.uniform(0, 1.5), 4, 'Y'),
            k,
            k,
            k,
            lin(['#ff3b78', '#ffd0d6', '#ff7aa5'][r.integers(3)]),
        )
    )
boxes('sparks', np.array(P), mat('sparkm', emit='attr', power=2.2), ch=0.01, game=False)
# ---- the name, in the lettering of the game's own title
A = px('HAYUSGAME.png')[189::18, 117::18][:9, :33]
pink = (A[..., 3] > 128) & (A[..., 1] > 80)
pink[:, 32:] = False
pad = np.pad(pink, 1)
edge = np.zeros_like(pad)
for a in (-1, 0, 1):
    for b in (-1, 0, 1):
        edge |= np.roll(np.roll(pad, a, 0), b, 1)
edge = edge[1:-1, 1:-1]
cam = camera((0, -27, 8.2), (0, 0, 10.4), 28)
bpy.context.view_layer.update()
hw = 18 / 28
asp = W / H


def screen(u, v, dist):
    return cam.matrix_world @ Vector(((u - 0.5) * 2 * hw * dist, (0.5 - v) * 2 * hw / asp * dist, -dist))


TD = 14.0
TU = 0.40 * 2 * hw * TD / 33
TM = Matrix.Translation(screen(0.292, 0.235, TD)) @ Matrix.Rotation(rad(9), 4, 'Z') @ Matrix.Rotation(rad(4), 4, 'X')
R1, R2 = [], []
for j in range(9):
    for i in range(33):
        T = lambda y: TM @ Matrix.Translation(((i - 16) * TU, y * TU, (4 - j) * TU))
        if edge[j, i]:
            R1.append(rowM(T(1.0), TU, TU * 2, TU, lin('#ce0047')))
        if pink[j, i]:
            R2.append(rowM(T(-0.55), TU, TU * 1.1, TU, lin('#ff6ea2')))
boxes('edge', np.array(R1), mat('edge', rough=0.25, coat=0.8, emit='attr', power=0.18), ch=TU * 0.1, game=False)
boxes('letters', np.array(R2), mat('letters', rough=0.22, coat=1.0, emit='attr', power=0.42), ch=TU * 0.1, game=False)
# ---- light
d = sun(math.degrees(math.atan2(75 + 27, SX - 0)), 6, 5.5, '#ffc7a8', 2.0)
sky_gradient(
    [(-0.1, '#ffb7a0'), (0, '#ff9f8d'), (0.1, '#ff7f7a'), (0.22, '#f94e5c'), (0.4, '#c9234f'), (1, '#5c0c30')],
    None,
    power=0.95,
)
area((-8, -25, 18), tuple(HC), 5, 820, '#fff0f2')
area((10, -20, 2), tuple(HC), 4, 260, '#ff8fb0')
area((-6, -20, 12), tuple(screen(0.29, 0.235, TD)), 3, 160, '#ffffff')
h = bpy.data.lights.new('heartglow', 'POINT')
h.energy = 900
h.color = lin('#ff2f6a')
h.shadow_soft_size = 2.0
o = bpy.data.objects.new('hg', h)
o.location = HC + Vector((0, 3.4, -0.5))
s.collection.objects.link(o)
render(OUT, bloom=0.10, bloom_at=1.5, vignette=0.3, sat=1.2)
