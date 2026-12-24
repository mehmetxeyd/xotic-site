"""Canal Escape: an orca leaps out of the canal at sunset. Needs export-canal.mjs first."""

from kit import *
import warnings

warnings.filterwarnings('ignore')
W, H, SPP, OUT, MODE = (
    int(sys.argv[1]),
    int(sys.argv[2]),
    int(sys.argv[3]),
    sys.argv[4],
    (sys.argv[5] if len(sys.argv) > 5 else 'back'),
)
s = start(W, H, SPP)
r = np.random.default_rng(5)
ZW = -501.0  # where the whale jumps
man = json.load(open(S + 'canal/boxes/manifest.json'))
TAG = lambda h: int(h, 16)
HZ = ('#ff9f6b', 0.0062, 1.15, 22.0)
stone = mat('stone', rough=0.75, bump=0.25, bscale=6, haze=HZ)
wet = mat('wet', rough=0.32, coat=0.7, coat_rough=0.12, spec=0.5)
wood = mat('things', rough=0.5)
lit = mat('lit', '#ffb454', emit='#ff9d3c', power=9.0, haze=HZ)
glass = mat('glass', '#1b2f47', rough=0.08, spec=0.8, haze=HZ)
lampm = mat('lampm', '#ffe7a8', emit='#ffcf73', power=22.0)
for i in range(12, 34):
    for k in 'gp':
        a = load_boxes('canal/boxes', f'{k}{i}')
        if k == 'g':
            a = a[
                ~np.isin(a[:, 18], [TAG(x) for x in ('45b4e7', '4dbbec', '86d6f7', 'e8f8ff')])
            ]  # the water is made below
        t = a[:, 18]
        win = t == TAG('2e4c6f')
        lam = t == TAG('ffe48a')
        rest = ~(win | lam)
        on = win & (r.random(len(a)) < 0.42)
        boxes(f'{k}{i}', a[rest], stone)
        boxes(f'{k}{i}l', a[on], lit, ch=0.01)
        boxes(f'{k}{i}w', a[win & ~on], glass, ch=0.01)
        boxes(f'{k}{i}p', a[lam], lampm, ch=0.02)
# ---- the orca, bent like it is mid-jump
rad = math.radians


def bend(a, R, zc=0.0):
    a = a.copy()
    c = a[:, [3, 7, 11]]
    f = np.maximum(0, c[:, 2] - zc) / R
    cs, sn = np.cos(f), np.sin(f)
    n = len(a)
    back = c[:, 2] > zc
    a[back, 7] = ((R + c[:, 1]) * cs - R)[back]
    a[back, 11] = (zc + (R + c[:, 1]) * sn)[back]
    M = a[:, [0, 1, 2, 4, 5, 6, 8, 9, 10]].reshape(n, 3, 3)
    Q = np.zeros((n, 3, 3))
    Q[:, 0, 0] = 1
    Q[:, 1, 1] = cs
    Q[:, 1, 2] = -sn
    Q[:, 2, 1] = sn
    Q[:, 2, 2] = cs
    a[:, [0, 1, 2, 4, 5, 6, 8, 9, 10]] = np.einsum('nij,njk->nik', Q, M).reshape(n, 9)
    return a


def whale(kind, pos, scale, yaw, pitch, roll, R=3.4, mat_=None):
    b = load_boxes('canal/boxes', f'whale-{kind}-body')
    t = load_boxes('canal/boxes', f'whale-{kind}-tail').copy()
    t[:, [3, 7, 11]] += man[f'whale-{kind}-body']['pivot']
    ey = (np.abs(np.abs(b[:, 3]) - 0.6) < 0.03) & (np.abs(b[:, 7] - 0.48) < 0.02) & (b[:, 12] < 0.05)
    b = b.copy()
    b[ey, 12:15] = [0.05, 0.12, 0.12]
    gl = b[ey].copy()
    gl[:, 3] += np.sign(gl[:, 3]) * 0.03
    gl[:, 7] += 0.03
    gl[:, 11] -= 0.028
    gl[:, 12:15] = [0.012, 0.042, 0.042]
    gl[:, 15:18] = 1.0
    gm_ = globals().setdefault('GLINT', mat('glint', '#ffffff', emit='#ffffff', power=2.5, attr=False))
    a = bend(np.r_[b, t], R, -0.45)
    G = (
        Matrix.Translation(Vector(pos))
        @ Matrix.Rotation(yaw, 4, 'Y')
        @ Matrix.Rotation(pitch, 4, 'X')
        @ Matrix.Rotation(roll, 4, 'Z')
        @ Matrix.Scale(scale, 4)
    )
    C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    boxes('glint', gl, gm_, ch=0.004, game=False, M=C @ G)
    return boxes('whale', a, mat_ or wet, ch=0.045, game=False, M=C @ G)


rad = math.radians
PO = [60, 16, 3, 3.6, 1.86]
wh = whale('orca', (-0.5, 3.0, ZW), PO[4], rad(PO[0]), rad(PO[1]), rad(PO[2]), R=PO[3])
co = np.empty(len(wh.data.vertices) * 3, 'f4')
wh.data.vertices.foreach_get('co', co)
co = co.reshape(-1, 3)
low = co[co[:, 2] < co[:, 2].min() + 0.5].mean(0)
wh.location.z -= co[:, 2].min() - 0.15
SP = (float(low[0]) - 0.1, float(-low[1]))
print('tail at', SP)


# ---- water: real waves near the camera, with rings around the splash
def heights(x, z):
    h = np.zeros_like(x)
    rr = np.random.default_rng(3)
    for n in range(22):
        ang = rr.normal(math.pi / 2, 0.9)
        L = 4.6 * 0.82**n
        k = 2 * math.pi / L
        h += 0.017 * L**0.9 * np.sin(k * (math.cos(ang) * x + math.sin(ang) * z) + rr.random() * 6.3) * 0.55
    d = np.hypot(x - SP[0], z - SP[1])
    return h + 0.16 * np.sin(d * 3.1) * np.exp(-d * 0.33) * np.clip(d / 1.2, 0, 1)


nx, nz = 260, 900
X = np.linspace(-5.7, 5.7, nx)
q = np.linspace(0, 1, nz)
Z = -517 + 210 * (q * 0.25 + 0.75 * q**3)
gx, gz = np.meshgrid(X, Z, indexing='ij')
gy = heights(gx, gz) - 0.02
P = np.stack([gx, -gz, gy], -1).reshape(-1, 3)
ii = np.arange(nx * nz).reshape(nx, nz)
F = np.stack([ii[:-1, :-1], ii[:-1, 1:], ii[1:, 1:], ii[1:, :-1]], -1).reshape(-1, 4)
me = bpy.data.meshes.new('water')
me.vertices.add(len(P))
me.vertices.foreach_set('co', P.ravel().astype('f4'))
me.loops.add(F.size)
me.loops.foreach_set('vertex_index', F.ravel().astype('i4'))
me.polygons.add(len(F))
me.polygons.foreach_set('loop_start', (np.arange(len(F)) * 4).astype('i4'))
me.update(calc_edges=True)
me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
wm = mat('water', '#1583b0', rough=0.045, ior=1.33, spec=0.6, sub=0.0, bump=0.12, bscale=2.2)
me.materials.append(wm)
wo = bpy.data.objects.new('water', me)
s.collection.objects.link(wo)
if me.polygons[0].normal.z < 0:
    me.flip_normals()


# ---- rubbish
def thing(kind, x, z, ry, y=-0.1, sc=1.15, tilt=(0, 0)):
    a = load_boxes('canal/boxes', f'obs-{kind}')
    C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    y += float(heights(np.array([x]), np.array([z]))[0])
    boxes(
        kind,
        a,
        wood,
        ch=0.035,
        game=False,
        M=C @ Matrix.LocRotScale(Vector((x, y, z)), Euler((tilt[0], ry, tilt[1])), Vector((sc,) * 3)),
    )


for a in [
    ('log2', 0.2, ZW - 0.3, 0.16),
    ('duck', 4.05, ZW + 0.1, 2.45),
    ('tire', -3.7, ZW + 0.3, 0.3),
    ('bottles', -2.0, ZW + 3.2, 0.5),
    ('crate', -3.9, ZW + 5.6, 0.5),
    ('drum', 2.0, ZW + 6.5, 0.9),
    ('cart', 3.6, ZW + 10, 0.4),
    ('barrel', -1.2, ZW + 11, 0.2),
    ('bag', 0.9, ZW + 16, 0.6),
    ('cone', -3.4, ZW + 18, 0.2),
    ('weeds', 3.6, ZW + 21, 0.2),
    ('log', -0.4, ZW + 27, 0.1),
    ('crate', 2.6, ZW + 32, 0.6),
]:
    thing(*a)
# ---- splash
white = mat('foam', '#f4fbff', rough=0.25, spec=0.6, sub=0.3)
drops = []
for _ in range(620):
    an = r.random() * 6.283
    sp = r.gamma(3.0, 1.25)
    up = 3.2 + r.random() * 4.6
    tt = r.random() ** 0.8 * 1.0
    x = SP[0] + math.cos(an) * (0.55 + sp * tt * 0.55)
    z = SP[1] + math.sin(an) * (0.55 + sp * tt * 0.55)
    y = up * tt - 5.5 * tt * tt
    if y < -0.05:
        continue
    d = float(np.clip(r.lognormal(-2.35, 0.55), 0.03, 0.3)) * (1.15 - 0.5 * tt)
    e = r.random(3) * 6
    drops.append(row(x, y, z, d, d, d, '#ffffff', *e))
for _ in range(150):  # water running off the body
    u = r.random()
    q0 = co[r.integers(len(co))]
    x = float(q0[0]) + r.normal(0, 0.12)
    z = float(-q0[1]) + r.normal(0, 0.12)
    y = float(q0[2] + wh.location.z) - 0.1 - r.random() ** 2 * 2.4
    d = float(np.clip(r.lognormal(-2.9, 0.5), 0.02, 0.15))
    drops.append(row(x, max(y, 0.02), z, d, d, d, '#ffffff', *(r.random(3) * 6)))
for _ in range(260):  # foam lying on the water
    an = r.random() * 6.283
    rr = 0.4 + r.gamma(2.2, 0.62)
    x = SP[0] + math.cos(an) * rr
    z = SP[1] + math.sin(an) * rr
    if abs(x) > 5.3:
        continue
    d = 0.08 + r.random() * 0.38 * math.exp(-rr * 0.22)
    y = float(heights(np.array([x]), np.array([z]))[0])
    drops.append(row(x, y, z, d * (1 + r.random()), 0.06, d, '#ffffff', 0, r.random() * 3, 0))
for sx in (-1, 1):
    for z in np.arange(-516, -400, 0.55):
        drops.append(
            row(
                sx * (5.42 - r.random() * 0.25),
                0.02,
                z,
                0.25 + r.random() * 0.3,
                0.06,
                0.3 + r.random() * 0.5,
                '#ffffff',
            )
        )
boxes('foam', np.array(drops), white, ch=0.02)
# ---- sky, clouds, light
cl = mat('cloud', '#fff6f2', rough=1.0, spec=0.0, emit='#ffa99a', power=0.45)
cs = []


def cloud(cx, cy, cz, sc, seed, n=13):
    q = np.random.default_rng(seed)
    for k in range(n):
        u = q.normal(0, 0.42)
        w = (1.05 - abs(u)) * q.uniform(0.7, 1.15)
        cs.append(
            row(
                cx + u * 2.4 * sc,
                cy + max(0, q.normal(0.25, 0.25)) * sc * max(0.2, 1 - abs(u)),
                cz + q.normal(0, 0.35) * sc,
                max(0.4, w) * sc * 1.25,
                max(0.3, w) * sc * q.uniform(0.45, 0.75),
                max(0.4, w) * sc,
                '#ffffff',
            )
        )


for a in [
    (-78, 88, -250, 15, 1),
    (84, 96, -240, 17, 2),
    (20, 124, -250, 18, 3),
    (-150, 120, -240, 20, 4),
    (170, 140, -250, 24, 5),
    (-34, 60, -230, 9, 6),
    (38, 52, -230, 8, 8),
]:
    cloud(*a)
boxes('clouds', np.array(cs), cl, ch=1.4, frac=0.3)
if MODE == 'back':
    d = sun(-98, 8.5, 6.5, '#ffb066', 2.0)
    sky_gradient(
        [
            (-0.1, '#c9774a'),
            (0, '#ffba6a'),
            (0.1, '#ff9f5f'),
            (0.24, '#f2828a'),
            (0.42, '#a07fca'),
            (0.6, '#5f74c4'),
            (0.95, '#365bb0'),
        ],
        d,
        '#ffcf8a',
        5.0,
        90.0,
        power=1.05,
    )
    area(B(3.5, 6.5, ZW - 14), B(0, 2.5, ZW), 8, 900, '#cfe4ff')
    area(B(-5, 3, ZW - 9), B(0, 3, ZW), 4, 260, '#ffd9b5')
else:
    d = sun(62, 17, 6.2, '#ffc27d', 1.2)
    sky_gradient(
        [(-0.1, '#e8a27a'), (0, '#ffc79a'), (0.08, '#f7b3a4'), (0.2, '#b9a5d6'), (0.42, '#5f97dc'), (0.9, '#2f6cc4')],
        None,
        power=1.1,
    )
gu = []


def gull(x, y, z, sc, yaw, flap):
    c, q = math.cos(yaw), math.sin(yaw)
    P = lambda a, b, d: (x + (a * c + d * q) * sc, y + b * sc, z + (-a * q + d * c) * sc)
    gu.append(row(*P(0, 0, 0), 0.3 * sc, 0.26 * sc, 0.9 * sc, '#ffffff', ry=yaw))
    gu.append(row(*P(0, 0.06, -0.58), 0.22 * sc, 0.2 * sc, 0.26 * sc, '#ffffff', ry=yaw))
    gu.append(row(*P(0, 0.02, -0.8), 0.1 * sc, 0.08 * sc, 0.2 * sc, '#ff9d2e', ry=yaw))
    for k in (-1, 1):
        gu.append(
            row(
                *P(k * 0.5, 0.06 + flap * 0.14, 0.0),
                0.8 * sc,
                0.07 * sc,
                0.38 * sc,
                '#f3f6f8',
                ry=yaw,
                rz=k * flap * 0.5,
            )
        )
        gu.append(
            row(
                *P(k * 1.1, 0.16 + flap * 0.3, 0.05),
                0.5 * sc,
                0.06 * sc,
                0.28 * sc,
                '#7d8792',
                ry=yaw,
                rz=k * flap * 0.12,
            )
        )


for a in [
    (-7.4, 9.3, ZW + 6, 0.62, 2.3, 1.0),
    (-9.0, 11.0, ZW + 11, 0.6, 2.0, 0.3),
    (7.6, 9.6, ZW + 8, 0.6, -2.4, 0.8),
]:
    gull(*a)
boxes('gulls', np.array(gu), mat('gull', rough=0.6), ch=0.03)
# ---- the name
wf = mat('wf', '#fffdf6', rough=0.32, coat=0.5, emit='#fff4e6', power=0.95)
yf = mat('yf', '#ffcb2e', rough=0.32, coat=0.5, emit='#ffb81c', power=0.8)
nv = mat('nv', '#12324d', rough=0.4, coat=0.3)
F1 = S + 'fonts/lilita.ttf'
t1 = text('CANAL', F1, 5.0, 0.5, (wf, nv), B(0.2, 14.6, ZW + 12), (rad(90), 0, rad(180)), bevel=0.07, spacing=1.03)
t2 = text('ESCAPE', F1, 5.0, 0.5, (yf, nv), B(-0.2, 10.7, ZW + 12), (rad(90), 0, rad(180)), bevel=0.07, spacing=1.03)
for t in (t1, t2):
    t.rotation_euler[1] = rad(4)
camera(B(0.5, 3.1, ZW - 13.4), B(0, 5.0, ZW), 24)
render(OUT, bloom=0.12, bloom_at=1.6)
