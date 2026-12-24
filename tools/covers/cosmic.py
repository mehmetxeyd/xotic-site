"""Cosmic Hide & Seek: a planet cut open, Miso with a lamp on top and Sansa in a cave below."""

from kit import *
import warnings

warnings.filterwarnings('ignore')
from PIL import Image, ImageDraw, ImageFont

W, H, SPP, OUT = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
s = start(W, H, SPP, bounces=9)
r = np.random.default_rng(11)
rad = math.radians
block = mat('block', rough=0.72)
soft = mat('soft', rough=0.5)
glow = mat('glow', emit='attr', power=.28, rough=0.5)
lampg = mat('lampg', emit='attr', power=16.0, rough=0.5)
cry = mat('cry', emit='attr', power=0.75, rough=0.2)
titleA = mat('ta', rough=0.35, coat=0.4, emit='attr', power=0.55)
metal = mat('metal', '#c9d1dc', rough=0.25, metal=1.0)


def noise3(P, f, seed):
    q = np.random.default_rng(seed)
    g = q.random((32, 32, 32))
    p = P * f + 100
    i = np.floor(p).astype(int)
    t = p - i
    t = t * t * (3 - 2 * t)
    v = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                v = v + g[(i[..., 0] + a) % 32, (i[..., 1] + b) % 32, (i[..., 2] + c) % 32] * np.where(
                    a, t[..., 0], 1 - t[..., 0]
                ) * np.where(b, t[..., 1], 1 - t[..., 1]) * np.where(c, t[..., 2], 1 - t[..., 2])
    return v


# ---- the planet, cut open like in the game
PC = np.array([9.6, -12.5, 0.0])
RAD = 16.5
b = 0.55
n = int(RAD / b) + 4
k = np.arange(-n, n + 1)
gx, gy, gz = np.meshgrid(k, k, np.arange(-n, 1), indexing='ij')
P = np.stack([gx, gy, gz], -1) * b
R = np.linalg.norm(P, axis=-1) + 1e-6
D = P / R[..., None]
hill = (noise3(D, 2.6, 1) - 0.5) * 1.5 + (noise3(D, 6.0, 2) - 0.5) * 0.5
surf = RAD + hill
depth = surf - R
solid = depth > 0


def carve(x, y, z, a, bb, c, ang=0):
    dx, dy = P[..., 0] - x, P[..., 1] - y
    ca, sa = math.cos(ang), math.sin(ang)
    u = dx * ca + dy * sa
    v = -dx * sa + dy * ca
    return (u / a) ** 2 + (v / bb) ** 2 + ((P[..., 2] - z) / c) ** 2 < 1


CAVE = (-7.9, 9.3)  # Sansa's hiding place, seen from the planet's middle
solid &= ~carve(CAVE[0], CAVE[1], 0, 3.7, 2.75, 4.6, 0.5)
for a in [
    (-3.6, 9.4, 0, 2.6, 0.85, 2.2, -0.15),
    (1.6, 10.6, 0, 2.3, 1.2, 2.6, 0.1),
    (6.6, 9.6, 0, 1.9, 1.3, 2.4, -0.7),
    (-9.6, 3.6, 0, 1.2, 2.2, 2.2, 0.3),
    (4.2, 8.2, 0, 1.6, 0.7, 1.7, -0.3),
]:
    solid &= ~carve(*a)
core = R < 6.1
solid &= ~(R < 6.6)
pad = np.pad(solid, 1)
ex = np.zeros_like(solid)
for ax in range(3):
    for d in (-1, 1):
        ex |= ~np.roll(pad, d, ax)[1:-1, 1:-1, 1:-1]
idx = solid & ex
Q = P[idx]
dp = depth[idx]
DD = D[idx]
m = len(Q)
q = r.random(m)
nz = noise3(Q, 0.55, 5) + r.normal(0, 0.06, m)
pick = lambda cs: np.array([lin(c) for c in cs])
dirt, stone_, grass = (
    pick(['#7a4a2b', '#8f5a35', '#5e3820']),
    pick(['#6f7280', '#858999', '#555866']),
    pick(['#4cbb47', '#5fcc52', '#3da23b']),
)
i3 = np.where(q < 0.55, 0, np.where(q < 0.8, 1, 2))
C = stone_[i3]
dl = dp + (nz - 0.5) * 2.6
isd = dl < 3.6
C[isd] = dirt[i3[isd]]
g_ = dp < 0.62
C[g_] = grass[i3[g_]]
inner = R[idx] < 7.4
C[inner] = pick(['#8c3a1c', '#b04a1e', '#6d2a16'])[i3[inner]]
ore = noise3(Q, 0.9, 21)
cu = (ore > 0.74) & ~isd & ~inner & ~g_
C[cu] = pick(['#e07b39', '#ffb27a', '#c96a2f'])[i3[cu]]
ory = noise3(Q, 0.95, 33)
gem = (ory > 0.765) & ~isd & ~inner & ~g_ & ~cu
rows_ = np.zeros((m, 19))
rows_[:, 0] = rows_[:, 5] = rows_[:, 10] = 1
rows_[:, [3, 7, 11]] = Q + PC
rows_[:, 12:15] = b * 1.002
rows_[:, 15:18] = C
boxes('planet', rows_[~gem], block, ch=0.045)
ge = rows_[gem].copy()
ge[:, 15:18] = pick(['#8a55ff', '#b18cff', '#6d38e0'])[i3[gem]]
boxes('gems', ge, cry, ch=0.06)
ci = core & (np.linalg.norm(P, axis=-1) > 4.6) | (core & (gz == 0))
Qc = P[ci]
h = noise3(Qc, 0.7, 8)
cc = np.where((h > 0.58)[:, None], lin('#ffc800'), np.where((h > 0.45)[:, None], lin('#ff9a00'), lin('#e06000')))
a = np.zeros((len(Qc), 19))
a[:, 0] = a[:, 5] = a[:, 10] = 1
a[:, [3, 7, 11]] = Qc + PC
a[:, 12:15] = b
a[:, 15:18] = cc
boxes('core', a, glow, ch=0.04)
l = bpy.data.lights.new('core', 'POINT')
l.energy = 2100
l.color = lin('#ff8a30')
l.shadow_soft_size = 5.0
o = bpy.data.objects.new('core', l)
o.location = B(*(PC + [0, 0, 7.5]))
s.collection.objects.link(o)


# ---- things standing on the ground: up = away from the middle
def stand(ang, z=0.0, lift=0.0):
    d = np.array([math.sin(ang), math.cos(ang), 0])
    d = np.array([d[0] * math.cos(z), d[1] * math.cos(z), math.sin(z)])
    h = RAD + float((noise3(d[None], 2.6, 1)[0] - 0.5) * 1.5 + (noise3(d[None], 6.0, 2)[0] - 0.5) * 0.5)
    up = Vector(d)
    q0 = Vector((0, 1, 0)).rotation_difference(up)
    return Matrix.Translation(Vector(PC + d * (h + lift))) @ q0.to_matrix().to_4x4()


G2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def put(name, rows, mt, M, ch=0.03):
    return boxes(name, np.array(rows, float), mt, ch=ch, game=False, M=G2B @ M)


def tree(ang, z, sc, seed):
    q = np.random.default_rng(seed)
    rw = [row(0, 0.5 * i + 0.2, 0, 0.5, 0.52, 0.5, ['#7d522b', '#6b4423'][i % 2]) for i in range(6)]
    for x in range(-3, 4):
        for y in range(-2, 4):
            for zz in range(-3, 4):
                e = (x / 3.1) ** 2 + ((y - 0.3) / 2.7) ** 2 + (zz / 3.1) ** 2
                if e < 1 + q.normal(0, 0.12) and e > 0.25:
                    rw.append(
                        row(
                            x * 0.55,
                            3.7 + y * 0.55,
                            zz * 0.55,
                            0.55,
                            0.55,
                            0.55,
                            ['#2f8f3a', '#3fae46', '#257a33', '#57c257'][q.integers(4)],
                        )
                    )
    put('tree', rw, block, stand(ang, z) @ Matrix.Scale(sc, 4))


for a in [
    (-0.50, -0.16, 0.8, 1),
    (-0.74, -0.10, 0.8, 2),
    (-0.30, -0.42, 0.75, 3),
    (0.24, -0.30, 0.8, 4),
    (0.62, -0.24, 0.85, 5),
    (0.80, -0.05, 0.8, 6),
    (0.02, -0.55, 0.7, 7),
    (-0.95, -0.05, 0.75, 9),
]:
    tree(*a)
fl = []
for kf in range(70):
    a, zz = r.uniform(-1.2, 1.2), -r.random() * 0.7
    M = stand(a, zz)
    c = ['#ff5c8a', '#ffd23f', '#ffffff', '#c86bfa', '#7be06a', '#7be06a'][r.integers(6)]
    h = 0.25 + r.random() * 0.3
    put('flower', [row(0, h / 2, 0, 0.1, h, 0.1, '#3da23b'), row(0, h, 0, 0.22, 0.2, 0.22, c)], block, M, 0.02)
# ---- characters: the game's own sprites, given depth
HB = [
    "....gggggggg....",
    "..ggGwwGGwwGgg..",
    ".ghGGwpGGpwGGGg.",
    ".ghGGwpGGpwGGGg.",
    "gGGGGwpGGpwGGGGg",
    "gGGGGwwGGwwGGGGg",
    "gGGGwwwwwwwwGGGg",
    "gGGwwwwwwwwwwGGg",
    "gGGwwkwwwwkwwGGg",
    "gGGwwwwppwwwwGGg",
    "gGGGwwwwwwwwGGGg",
    ".gGGGwwwwwwGGGg.",
]
HK = [
    "....ggggggggrr..",
    "..ggGGGGGGGGggr.",
    ".ghGGGGGGGGGGGg.",
    ".ghGfGGGGGGfGGg.",
    "gGGGffGGGGffGGGg",
    "gGGGfpffffpfGGGg",
    "gGGffffffffffGGg",
    "gGGffkffffkffGGg",
    "gGGfffwwwwfffGGg",
    "gGGGffwppwffGGGg",
    ".gGGGffffffGGGg.",
]


def head(rows, base, pal, ears_until, front_y):
    out = []
    for y, line in enumerate(rows):
        for x, ch in enumerate(line):
            if ch not in pal or ch in 'gGhr':
                continue
            X, Y = x - 7.5, front_y - y
            if y < ears_until:
                half = 1
            else:
                half = max(
                    1,
                    int(
                        round(
                            4.6
                            * math.sqrt(max(0, 1 - (X / 6.2) ** 2))
                            * math.sqrt(max(0.12, 1 - ((y - (ears_until + 2.6)) / 4.0) ** 2))
                        )
                    ),
                )
            for zz in range(-half, half + 1):
                c = pal[ch] if zz == half or ch == base else pal[base]
                out.append(row(X, Y, zz, 1.0, 1.0, 1.0, c))
    return out


def helmet(M, y, rad_, tint='#dff6ff'):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=64, radius=rad_)
    o = bpy.context.object
    o.matrix_world = G2B @ M @ Matrix.Translation((0, y, 0)) @ G2B.inverted()
    for p in o.data.polygons:
        p.use_smooth = True
    m = bpy.data.materials.new('visor')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    L = nt.links.new
    tr = N('ShaderNodeBsdfTransparent')
    tr.inputs[0].default_value = (*lin(tint), 1)
    gl = N('ShaderNodeBsdfGlossy')
    gl.inputs['Roughness'].default_value = 0.02
    em = N('ShaderNodeEmission')
    em.inputs[0].default_value = (*lin('#9fe8ff'), 1)
    em.inputs[1].default_value = 0.42
    fr = N('ShaderNodeFresnel')
    fr.inputs[0].default_value = 1.5
    lw = N('ShaderNodeLayerWeight')
    lw.inputs[0].default_value = 0.22
    pw = N('ShaderNodeMath')
    pw.operation = 'POWER'
    pw.inputs[1].default_value = 3.2
    L(lw.outputs['Facing'], pw.inputs[0])
    m1 = N('ShaderNodeMixShader')
    L(fr.outputs[0], m1.inputs[0])
    L(tr.outputs[0], m1.inputs[1])
    L(gl.outputs[0], m1.inputs[2])
    m2 = N('ShaderNodeMixShader')
    L(pw.outputs[0], m2.inputs[0])
    L(m1.outputs[0], m2.inputs[1])
    L(em.outputs[0], m2.inputs[2])
    out = N('ShaderNodeOutputMaterial')
    L(m2.outputs[0], out.inputs[0])
    o.data.materials.append(m)
    o.visible_shadow = False
    return o


def ring(M, y, r0, r1, m):
    bpy.ops.mesh.primitive_torus_add(major_radius=r0, minor_radius=r1, major_segments=64, minor_segments=16)
    o = bpy.context.object
    o.matrix_world = G2B @ M @ Matrix.Translation((0, y, 0)) @ G2B.inverted()
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True


def body(suit, dark, badge, paw, boots, arm=(0, 0), legs=True, tail=None):
    o = []
    for y in range(7):
        for x in range(-4, 5):
            for z in range(-2, 3):
                if abs(x) == 4 and abs(z) == 2 or (y in (0, 6) and abs(x) == 4):
                    continue
                c = suit if y != 1 else dark
                if z == 2 and y in (3, 4) and x in (-1, 0, 1):
                    c = badge
                o.append(row(x, y + 3.5, z, 1, 1, 1, c))
    for y in range(6):
        for x in range(-3, 4):
            for z in (-4, -3):
                o.append(row(x, y + 4.0, z, 1, 1, 1, '#3d405b'))
    for sd, lift in zip((-1, 1), arm):
        for t in range(5):
            a = lift
            o.append(
                row(
                    sd * (4.6 + math.cos(a) * t * 0.95),
                    8.2 + math.sin(a) * t * 0.95,
                    0.3,
                    1.7,
                    1.7,
                    1.9,
                    suit if t < 4 else paw,
                    rz=sd * a,
                )
            )
    if legs:
        for sd in (-1, 1):
            o.append(row(sd * 2.2, 2.4, 0, 2.4, 2.4, 2.6, suit))
            o.append(row(sd * 2.3, 0.7, 0.5, 2.8, 1.5, 3.8, boots))
    if tail:
        for t in range(16):
            o.append(row(-4.6 - t * 0.5, 4.0 + (t * 0.22) ** 2 * 0.8, -1.5, 1.5, 1.5, 1.5, tail))
    return o


pb = {'w': '#f7f1e8', 'p': '#f4a6b8', 'k': '#17172b'}
pk = {'f': '#a3a4b8', 'w': '#f4f4f4', 'p': '#f4a6b8', 'k': '#15151f'}
eyes = lambda y, x=2.5, z=4.0: [row(sd * x - 0.22, y + 0.24, z + 0.62, 0.3, 0.3, 0.2, '#ffffff') for sd in (-1, 1)]
M = stand(-0.03, 0.0, -0.1) @ Matrix.Rotation(rad(-16), 4, 'Y') @ Matrix.Scale(0.315, 4)
put('miso', body('#ff8a3d', '#d0612a', '#ffe066', '#f7f1e8', '#3d405b', arm=(0.75, -0.75)), soft, M, 0.12)
HM = M @ Matrix.Translation((0, 10.6, 0.4)) @ Matrix.Rotation(rad(-5), 4, 'Z')
put('misohead', head(HB, 'w', pb, 6, 10.5) + eyes(2.5, 2.5, 4.0), soft, HM, 0.12)
helmet(HM, 5.6, 8.4)
ring(M, 9.75, 4.9, 0.62, metal)
SM = (
    Matrix.Translation(Vector((PC[0] + CAVE[0] + 0.35, PC[1] + CAVE[1] - 2.35, -1.3)))
    @ Matrix.Rotation(rad(20), 4, 'Y')
    @ Matrix.Scale(0.205, 4)
)
put(
    'sansa',
    body('#8a6be0', '#6247b8', '#ffe066', '#a3a4b8', '#3d405b', arm=(-0.9, -0.9), tail='#a3a4b8'),
    soft,
    SM,
    0.12,
)
KM = SM @ Matrix.Translation((0, 10.4, 0.4)) @ Matrix.Rotation(rad(7), 4, 'Z')
put(
    'sansahead',
    head(HK, 'f', pk, 5, 9.5)
    + eyes(2.5, 2.5, 4.0)
    + [
        row(3.6 + a, 10.6 + c, 1.5, 1.7, 1.7, 1.2, '#e63946', rz=0.5 * d)
        for a, c, d in ((0, 0, 0), (1.5, 0.6, 1), (-1.5, 0.6, -1))
    ],
    soft,
    KM,
    0.12,
)
helmet(KM, 4.6, 7.8)
ring(SM, 9.75, 4.9, 0.62, metal)


# lamp in Miso's paw, and one in the cave
def lamp(M, power, r0):
    put(
        'lampf',
        [
            row(0, 0.95, 0, 1.5, 0.4, 1.5, '#8d99ae'),
            row(0, -0.95, 0, 1.5, 0.4, 1.5, '#8d99ae'),
            row(0, 1.5, 0, 0.3, 0.9, 0.3, '#8d99ae'),
        ],
        soft,
        M,
        0.05,
    )
    put('lampg', [row(0, 0, 0, 1.2, 1.5, 1.2, '#ffe08a')], lampg, M, 0.1)
    l = bpy.data.lights.new('lamp', 'POINT')
    l.energy = power
    l.color = lin('#ffc46a')
    l.shadow_soft_size = r0
    o = bpy.data.objects.new('lamp', l)
    o.matrix_world = G2B @ M @ Matrix.Translation((0, 0, 1.8))
    s.collection.objects.link(o)


lamp(M @ Matrix.Translation((-8.9, 9.6, 2.4)) @ Matrix.Scale(1.5, 4), 130, 0.3)
lamp(Matrix.Translation(Vector((PC[0] + CAVE[0] - 1.9, PC[1] + CAVE[1] - 1.6, 0.1))) @ Matrix.Scale(0.4, 4), 75, 0.15)
area(
    B(PC[0] + CAVE[0] - 1, PC[1] + CAVE[1] + 0.5, 7),
    B(PC[0] + CAVE[0] + 0.3, PC[1] + CAVE[1] - 0.3, -1),
    1.2,
    90,
    '#ffd9a8',
)


# ---- rocket
def rocket(M):
    o = []
    for y in range(0, 17):
        rr = 3.2 if y < 11 else 3.2 - (y - 10) * 0.5
        for x in range(-4, 5):
            for z in range(-4, 5):
                d = math.hypot(x, z)
                if d <= rr + 0.25 and d > rr - 1.2 or (d <= rr and y in (0, 16)):
                    c = '#ffd04d' if y > 10 else ('#e63946' if y == 2 else '#f2f4f8')
                    if 5 <= y <= 8 and z > 1 and abs(x) <= 1.5:
                        c = '#59c8ff' if abs(x) < 1.5 and y in (6, 7) else '#8d99ae'
                    o.append(row(x, y + 2.5, z, 1, 1, 1, c))
    for kf in range(4):
        a = kf * math.pi / 2 + 0.5
        for t in range(3):
            for y in range(4 - t):
                o.append(
                    row(
                        math.cos(a) * (3.8 + t),
                        y + 1.2 - t * 0.5 + 1,
                        math.sin(a) * (3.8 + t),
                        1.1,
                        1.05,
                        1.1,
                        '#ff8a3d',
                        ry=-a,
                    )
                )
    put('rocket', o, soft, M, 0.1)


rocket(stand(0.45, -0.03, -0.25) @ Matrix.Rotation(0.5, 4, 'Y') @ Matrix.Scale(0.31, 4))


# ---- sky: a ringed planet, a moon, stars and the kitty's paw print
def ball(c, R0, bs, cols, mt, tilt=0, ringc=None, seed=0, crater=False):
    n = int(R0 / bs) + 2
    k = np.arange(-n, n + 1)
    x, y, z = np.meshgrid(k, k, k, indexing='ij')
    p = np.stack([x, y, z], -1) * bs
    d = np.linalg.norm(p, axis=-1)
    q = p[(d < R0) & (d > R0 - 1.9 * bs) & (p[..., 2] > -R0 * 0.3)]
    band = (
        noise3(
            np.stack([np.zeros(len(q)), q[:, 1] * 2.4, np.zeros(len(q))], -1) + noise3(q, 0.5, seed)[:, None] * 0.7,
            1.0 / R0 * 2,
            seed + 1,
        )
        if not crater
        else noise3(q, 1.5 / R0 * 1.6, seed)
    )
    cs = pick(cols)
    C = cs[np.clip(((band - 0.2) * 1.7 * len(cs)).astype(int), 0, len(cs) - 1)]
    a = np.zeros((len(q), 19))
    a[:, 0] = a[:, 5] = a[:, 10] = 1
    a[:, [3, 7, 11]] = q
    a[:, 12:15] = bs
    a[:, 15:18] = C
    if ringc:
        rr = []
        for R1 in np.arange(R0 * 1.4, R0 * 2.25, bs):
            m_ = int(6.283 * R1 / bs)
            if abs(R1 / R0 - 1.86) < 0.06:
                continue
            for t in range(m_):
                f = t / m_ * 6.283
                rr.append(
                    row(
                        math.cos(f) * R1,
                        0,
                        math.sin(f) * R1,
                        bs * 0.98,
                        bs * 0.35,
                        bs * 0.98,
                        ringc[int(R1 / bs) % len(ringc)],
                        ry=-f,
                    )
                )
        a = np.r_[a, np.array(rr)]
    boxes(
        'ball',
        a,
        mt,
        ch=bs * 0.1,
        game=False,
        M=G2B @ Matrix.Translation(Vector(c)) @ Matrix.Rotation(tilt, 4, 'Z') @ Matrix.Rotation(0.42, 4, 'X'),
    )


ball(
    (-30, -13.5, -46),
    6.4,
    0.58,
    ['#c9a25b', '#e3c77d', '#f2dc9f', '#dcb873'],
    block,
    rad(20),
    ['#d6e6f2', '#b4c9da', '#c8b08a'],
    3,
)
ball((13, 26.5, -74), 4.2, 0.6, ['#8fe3e0', '#6fcfd0', '#5a8cf0', '#3d6fd6'], block, 0.3, None, 5)
st = []
for _ in range(900):
    x, y = r.uniform(-120, 120), r.uniform(-60, 80)
    d = r.lognormal(-1.75, 0.55)
    c = ['#ffffff', '#cfe3ff', '#ffe9c4', '#ffd0ea'][r.integers(4)]
    st.append(row(x, y, -130, d, d, 0.1, c))
starm = mat('stars', emit='attr', power=5.0)
boxes('stars', np.array(st), starm, ch=0.01)
paw = [
    row(x, y, -24, d, d, 0.3, '#fff0a8')
    for x, y, d in ((23.6, 15.3, 0.6), (25.2, 16.7, 0.6), (27.3, 16.8, 0.6), (29.0, 15.6, 0.6), (26.4, 13.4, 1.0))
]
pawm = mat('paw', emit='attr', power=14.0)
boxes('paw', np.array(paw), pawm, ch=0.05)


# the air around the planet
def halo(c, R0, color, power, z):
    bpy.ops.mesh.primitive_plane_add(size=2)
    o = bpy.context.object
    o.matrix_world = G2B @ Matrix.Translation(Vector((c[0], c[1], z))) @ Matrix.Scale(R0, 4)
    m = bpy.data.materials.new('halo')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    L = nt.links.new
    tc = N('ShaderNodeTexCoord')
    ln = N('ShaderNodeVectorMath')
    ln.operation = 'LENGTH'
    L(tc.outputs['Object'], ln.inputs[0])
    mr = N('ShaderNodeMapRange')
    mr.interpolation_type = 'SMOOTHERSTEP'
    mr.inputs[1].default_value = 0.42
    mr.inputs[2].default_value = 1.0
    mr.inputs[3].default_value = 1.0
    mr.inputs[4].default_value = 0.0
    L(ln.outputs['Value'], mr.inputs[0])
    pw = N('ShaderNodeMath')
    pw.operation = 'POWER'
    pw.inputs[1].default_value = 1.7
    L(mr.outputs[0], pw.inputs[0])
    em = N('ShaderNodeEmission')
    em.inputs[0].default_value = (*lin(color), 1)
    ml = N('ShaderNodeMath')
    ml.operation = 'MULTIPLY'
    ml.inputs[1].default_value = power
    L(pw.outputs[0], ml.inputs[0])
    L(ml.outputs[0], em.inputs[1])
    tr = N('ShaderNodeBsdfTransparent')
    ad = N('ShaderNodeAddShader')
    L(tr.outputs[0], ad.inputs[0])
    L(em.outputs[0], ad.inputs[1])
    out = N('ShaderNodeOutputMaterial')
    L(ad.outputs[0], out.inputs[0])
    o.data.materials.append(m)
    o.visible_shadow = False
    o.visible_diffuse = False
    o.visible_glossy = False
    o.rotation_euler = (o.rotation_euler[0], o.rotation_euler[1], o.rotation_euler[2])
    return o


halo(PC, RAD * 2.05, '#2f7dff', 0.85, -19)
w = sky_gradient([(-0.1, '#1a1f57'), (0.05, '#1a1e5e'), (0.35, '#0d1040'), (0.9, '#05061c')], None, power=0.9)
# ---- the name, in the game's own letters
f8 = ImageFont.truetype(S + 'fonts/press.ttf', 8)


def pix(t):
    im = Image.new('L', (8 * len(t), 9), 0)
    d = ImageDraw.Draw(im)
    d.fontmode = '1'
    d.text((0, 0), t, font=f8, fill=255)
    a = np.array(im) > 127
    ys, xs = np.where(a)
    return a[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]


def word(t, x, y, u, front, side, z=0.0, tilt=0.0):
    a = pix(t)
    fr, bk = [], []
    for j in range(a.shape[0]):
        for i in range(a.shape[1]):
            if a[j, i]:
                fr.append(row((i + 0.5) * u, -(j + 0.5) * u, 0, u, u, u * 0.8, front))
                bk.append(row((i + 0.5) * u, -(j + 0.5) * u, -u * 1.15, u, u, u * 1.5, side))
    M = Matrix.Translation(Vector((x, y, z))) @ Matrix.Rotation(rad(9), 4, 'Y')
    put('t', fr, titleA, M, u * 0.07)
    put('tb', bk, block, M, u * 0.07)
    return a.shape[1] * u


U = 0.335
TXL = -17.0
word('COSMIC', TXL, 10.9, U, '#9fe8ff', '#2b4fae')
word('HIDE &', TXL, 7.3, U, '#ffd04d', '#9a5a1c')
word('SEEK', TXL, 3.7, U, '#ffd04d', '#9a5a1c')
# ---- light
sun(-128, 36, 2.9, '#fff0dc', 2.0)
area(B(-10, 2, 26), B(6, -3, 0), 16, 3800, '#a9bcff')
area(B(28, 14, -12), B(9, 6, 0), 9, 9000, '#ff8ac4')
area(B(-6, 16, -14), B(9, 6, 0), 9, 5000, '#6fb0ff')
camera(B(0, 1.6, 33.0), B(0, 1.6, 0), 30)
render(OUT, bloom=0.16, bloom_at=1.3, vignette=0.25)
