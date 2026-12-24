"""Puddle: the word in glass letters full of glitter, standing in dark water next to the lens."""

from kit import *
import warnings

warnings.filterwarnings('ignore')
from PIL import Image, ImageDraw

W, H, SPP, OUT = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
s = start(W, H, SPP, look='AgX - High Contrast', bounces=12)
s.cycles.transmission_bounces = 10
s.cycles.transparent_max_bounces = 16
r = np.random.default_rng(11)
rad = math.radians
CAMP, LOOK, LENS = Vector((0.35, -11.2, 3.3)), Vector((0.35, 0, 0.72)), 37.5
LP = Vector((3.72, -0.75, 0.44))  # camera, and where the lens floats
# ---- the web of light on the water, and its waves
cj = np.random.default_rng(3).uniform(0.12, 0.88, (64, 64, 2))


def edge(x, y, cs=1.9):
    x, y = x + 0.30 * np.sin(y * 1.3 + 1.0) + 0.16 * np.sin(y * 3.1 + x * 0.9), y + 0.30 * np.sin(
        x * 1.2 + 2.0
    ) + 0.15 * np.sin(x * 2.9 - y * 1.1)
    X, Y = x / cs, y / cs
    ix, iy = np.floor(X).astype(int), np.floor(Y).astype(int)
    f1 = np.full(X.shape, 9.0)
    f2 = f1.copy()
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            j = cj[(ix + a) % 64, (iy + b) % 64]
            d = np.hypot(ix + a + j[..., 0] - X, iy + b + j[..., 1] - Y)
            m = d < f1
            f2 = np.where(m, f1, np.minimum(f2, d))
            f1 = np.where(m, d, f1)
    return (f2 - f1) * cs


wv = [
    (r.uniform(0, 6.28), 2 * math.pi / r.uniform(0.7, 3.2), r.uniform(0, 6.28), r.uniform(0.002, 0.006))
    for _ in range(14)
]


def height(x, y):
    h = 0
    for a, k, p, A in wv:
        h = h + A * np.sin((x * math.cos(a) + y * math.sin(a)) * k + p)
    for cx, cy, A, L, w, r0 in ((LP.x, LP.y + 0.1, 0.050, 0.46, 2.3, 1.0), (-1.9, -2.6, 0.046, 0.50, 2.6, 0.0)):
        d = np.hypot(x - cx, y - cy)
        h = h + A * np.exp(-np.maximum(d - r0, 0) / w) * np.cos(2 * math.pi * d / L) * np.clip(d / 0.15, 0, 1)
    return h


def grid_mesh(n=760):
    t = np.linspace(-1, 1, n)
    gx = 26 * np.sinh(3.4 * t) / math.sinh(3.4)
    t2 = np.linspace(-1, 1, n)
    gy = np.where(t2 < 0, 10 * np.sinh(2.0 * t2) / math.sinh(2.0), 40 * np.sinh(3.6 * t2) / math.sinh(3.6)) - 1.0
    X, Y = np.meshgrid(gx, gy)
    Z = height(X, Y) * np.exp(-np.maximum(np.hypot(X, Y) - 9, 0) / 6)
    P = np.stack([X, Y, Z], 2).reshape(-1, 3)
    i = np.arange(n * n).reshape(n, n)
    F = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], 2).reshape(-1, 4)
    me = bpy.data.meshes.new('water')
    me.vertices.add(len(P))
    me.vertices.foreach_set('co', P.ravel().astype('f4'))
    me.loops.add(F.size)
    me.loops.foreach_set('vertex_index', F.ravel().astype('i4'))
    me.polygons.add(len(F))
    me.polygons.foreach_set('loop_start', (np.arange(len(F)) * 4).astype('i4'))
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    E = edge(X, Y).reshape(-1, 1)
    g = np.exp(-(E / 0.10)) * 0.55 + np.exp(-(E / 0.5)) * 0.28
    C = lin('#03262c') * (1 - g) + lin('#1d7d7c') * g
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.c_[C, np.ones(len(C))].ravel().astype('f4'))
    o = bpy.data.objects.new('water', me)
    s.collection.objects.link(o)
    me.materials.append(mat('water', rough=0.035, spec=0.6, coat=0.5, coat_rough=0.02, emit='attr', power=0.42))
    return o


grid_mesh()
# ---- glitter
GOLD = [lin(c) for c in ('#ffd27a', '#ffbd45', '#ffe9c0', '#f3a04e', '#ffdc93')]


def flakes(name, P, size, m, tilt=0.45, normal=None):
    n = len(P)
    a = r.uniform(0, 6.28, n)
    t = np.abs(r.normal(0, tilt, n))
    f = r.uniform(0, 6.28, n)
    N = np.stack([np.sin(t) * np.cos(f), np.sin(t) * np.sin(f), np.cos(t)], 1)
    if normal == 'any':
        N = r.normal(0, 1, (n, 3))
        N /= np.linalg.norm(N, axis=1, keepdims=True)
    U = np.cross(N, np.where(np.abs(N[:, 2:3]) < 0.9, [[0, 0, 1.0]], [[1.0, 0, 0]]))
    U /= np.linalg.norm(U, axis=1, keepdims=True)
    V = np.cross(N, U)
    k = 6
    ang = a[:, None] + np.arange(k) * 2 * math.pi / k
    Q = P[:, None] + size[:, None, None] * (np.cos(ang)[..., None] * U[:, None] + np.sin(ang)[..., None] * V[:, None])
    Q = Q.reshape(-1, 3)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(Q))
    me.vertices.foreach_set('co', Q.ravel().astype('f4'))
    me.loops.add(len(Q))
    me.loops.foreach_set('vertex_index', np.arange(len(Q)).astype('i4'))
    me.polygons.add(n)
    me.polygons.foreach_set('loop_start', (np.arange(n) * k).astype('i4'))
    me.update(calc_edges=True)
    C = np.array(GOLD)[r.integers(0, len(GOLD), n)] * r.uniform(0.7, 1.15, (n, 1))
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.repeat(np.c_[C, np.ones(n)], k, 0).ravel().astype('f4'))
    me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    s.collection.objects.link(o)
    return o


gm, sm = mat('glitter', rough=0.22, metal=0.85, emit='attr', power=0.42), mat('sparkle', emit='attr', power=16.0)
n = 900000
x, y = r.uniform(-12, 13, n), r.uniform(-9.5, 22, n)
keep = np.abs(x - 0.35) < (y + 11.2) * 0.50 + 1
x, y = x[keep], y[keep]
E = edge(x, y)
patch = 0.5 + 0.5 * np.sin(x * 0.55 + 1.7 * np.sin(y * 0.4) + 0.6) * np.sin(y * 0.62 + 0.9)
p = (
    0.003
    + 0.95 * np.exp(-((E / 0.055) ** 2)) * (0.12 + 0.88 * patch**1.5)
    + 0.12 * np.exp(-((E / 0.22) ** 2)) * patch
)
p = p * np.where(y > 0.6, 0.22 + 0.5 * np.clip((y - 9) / 9, 0, 1), 1.0)
ok = r.random(len(x)) < p
x, y = x[ok], y[ok]
ok = np.hypot(x - LP.x, y - LP.y) > 1.02
x, y = x[ok], y[ok]
P = np.stack([x, y, height(x, y) + 0.006], 1)
d = y + 11.2
sz = r.uniform(0.009, 0.024, len(x)) * np.clip(d / 11, 0.8, 2.2)
sp = r.random(len(x)) < 0.03
flakes('glitter', P[~sp], sz[~sp], gm)
flakes('sparkle', P[sp] + [0, 0, 0.01], sz[sp] * 0.8, sm)
print('flakes', len(x))
# ---- the word, in thick glass with glitter settling in it
ft = S + 'fonts/shoulders.ttf'
gl = mat('glass', '#e9fffb', rough=0.0, trans=1.0, ior=1.38, spec=0.7, attr=False)
T = text('PUDDLE', ft, 3.2, 0.30, (gl, gl), (0, 0, 0), (rad(90), 0, 0), bevel=0.055, spacing=1.12)
co = np.empty(len(T.data.vertices) * 3, 'f4')
T.data.vertices.foreach_get('co', co)
co = co.reshape(-1, 3)
lo, hi = co.min(0), co.max(0)
WD = 6.6
k = WD / (hi[0] - lo[0])
BASE = -0.22
T.matrix_world = (
    Matrix.Translation((-1.02 - (lo[0] + hi[0]) / 2 * k, 0.15, BASE - lo[1] * k))
    @ Matrix.Rotation(rad(90), 4, 'X')
    @ Matrix.Scale(k, 4)
)
for q in T.data.polygons:
    q.use_smooth = abs(q.normal.z) < 0.98
T.data.calc_loop_triangles()
px_ = 220
im = Image.new('L', (int((hi[0] - lo[0]) * px_) + 2, int((hi[1] - lo[1]) * px_) + 2))
dr = ImageDraw.Draw(im)
for t in T.data.loop_triangles:
    if t.normal.z > 0.95:
        dr.polygon([((co[v][0] - lo[0]) * px_, (hi[1] - co[v][1]) * px_) for v in t.vertices], fill=255)
M_ = np.array(im) > 0
n = 420000
u, v = r.uniform(0, hi[0] - lo[0], n), r.uniform(0, hi[1] - lo[1], n)
up = v / (hi[1] - lo[1])
ins = M_[
    np.clip(((hi[1] - lo[1] - v) * px_).astype(int), 0, M_.shape[0] - 1),
    np.clip((u * px_).astype(int), 0, M_.shape[1] - 1),
]
line = 0.46 + 0.07 * np.sin(u * 2.1 + 0.5) + 0.05 * np.sin(u * 5.3)
dens = np.where(up < line, 1.0, np.exp(-(up - line) / 0.16) * 0.5 + 0.02)
ok = ins & (r.random(n) < dens * 0.34)
L_ = np.stack([u[ok] + lo[0], v[ok] + lo[1], r.uniform(-0.27, 0.27, ok.sum())], 1)
P = L_ @ np.array(T.matrix_world.to_3x3()).T + np.array(T.matrix_world.translation)
sz = r.uniform(0.009, 0.020, len(P))
sp = r.random(len(P)) < 0.05
flakes('in', P[~sp], sz[~sp], gm, normal='any')
flakes('insp', P[sp], sz[sp] * 0.7, mat('sparkle2', emit='attr', power=11.0), normal='any')
print('inside', len(P))


# ---- the camera lens
def lathe(name, prof, m, MW, seg=160):
    P = []
    F = []
    n = len(prof)
    for i in range(seg):
        a = 2 * math.pi * i / seg
        P += [(q[0] * math.cos(a), q[0] * math.sin(a), q[1]) for q in prof]
    for i in range(seg):
        for j in range(n - 1):
            F.append((i * n + j, ((i + 1) % seg) * n + j, ((i + 1) % seg) * n + j + 1, i * n + j + 1))
    me = bpy.data.meshes.new(name)
    me.from_pydata(P, [], F)
    me.update()
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    o.matrix_world = MW
    s.collection.objects.link(o)
    md = o.modifiers.new('e', 'EDGE_SPLIT')
    md.split_angle = rad(28)
    return o


RL = 1.06
LM = (
    Matrix.Translation(LP)
    @ Matrix.Rotation(rad(-11), 4, 'Z')
    @ Matrix.Rotation(rad(60), 4, 'X')
    @ Matrix.Rotation(rad(6), 4, 'Y')
    @ Matrix.Scale(RL, 4)
)
rub, faceM, bron = (
    mat('rubber', '#2a231d', rough=0.55, attr=False),
    mat('face', '#1a1613', rough=0.32, spec=0.6, attr=False),
    mat('bronze', '#a8683c', rough=0.25, metal=1.0, attr=False),
)
ink = mat('ink', '#f4eee2', emit='#f4eee2', power=0.35, attr=False)
lathe('barrel', [(0.90, 0.0), (0.955, -0.015), (0.985, -0.05), (0.985, -0.62), (0.93, -0.66), (0.93, -1.5)], rub, LM)
lathe('line', [(0.868, -0.004), (0.872, 0.012), (0.898, 0.012), (0.902, -0.004)], bron, LM)
lathe('front', [(0.70, -0.10), (0.715, 0.0), (0.725, 0.008), (0.86, 0.008), (0.87, -0.004)], faceM, LM)
lathe(
    'cone',
    [(0.71, -0.03), (0.69, -0.05), (0.665, -0.20), (0.655, -0.21), (0.645, -0.34)],
    mat('inner', '#0c0a09', rough=0.45, attr=False),
    LM,
)
kn = [
    rowM_
    for i in range(96)
    for rowM_ in [
        (
            lambda M: [
                *M[0, :3],
                M[0, 3],
                *M[1, :3],
                M[1, 3],
                *M[2, :3],
                M[2, 3],
                0.05,
                0.034,
                0.46,
                *lin('#332a22'),
                0,
            ]
        )(
            np.array(
                Matrix.LocRotScale(None, LM.to_quaternion(), None).to_4x4()
                @ Matrix.Rotation(2 * math.pi * i / 96, 4, 'Z')
            )
            + np.pad(
                np.array(LM @ (Matrix.Rotation(2 * math.pi * i / 96, 4, 'Z') @ Vector((0.992, 0, -0.33))))[:, None],
                ((0, 1), (3, 0)),
            )
            * np.array([[1], [1], [1], [0]])
        )
    ]
]
boxes('knurl', np.array(kn), mat('knurlm', rough=0.5), ch=0.008, game=False)


def dome(name, R_, z, bulge, m):
    lathe(
        name,
        [
            (max(0.0001, R_ * math.sin(a)), z - bulge + bulge * math.cos(a) / 1.0)
            for a in np.linspace(0, math.pi / 2, 28)
        ],
        m,
        LM,
    )


co_ = mat('coating', '#0b0a14', rough=0.015, spec=1.0, coat=1.0, coat_rough=0.0, ior=1.7, attr=False)
pn = next(n for n in co_.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
pn.inputs['Thin Film Thickness'].default_value = 430.0
pn.inputs['Thin Film IOR'].default_value = 1.9
dome('glass', 0.66, -0.05, 0.17, co_)


def arc(txt, mid, size, m, rr=0.787):
    a = -mid
    W_ = []
    for ch in txt:
        W_.append(
            {
                '1': 0.42,
                ':': 0.30,
                '.': 0.30,
                'I': 0.34,
                ' ': 0.3,
                'm': 0.92,
                '–': 0.62,
                'X': 0.66,
                'O': 0.74,
                'T': 0.6,
                'C': 0.7,
                'Ø': 0.74,
            }.get(ch, 0.60)
            * size
            * 1.16
        )
    a = mid - sum(W_) / rr / 2
    for ch, w_ in zip(txt, W_):
        c_ = a + w_ / rr / 2
        a += w_ / rr
        if ch != ' ':
            q = text(ch, S + 'fonts/archivo600.ttf', size, 0.003, (m, m), (0, 0, 0), (0, 0, 0), bevel=0.0)
            q.matrix_world = LM @ Matrix.Rotation(-c_, 4, 'Z') @ Matrix.Translation((0, rr, 0.0105))


arc('XOTIC', 0, 0.105, ink)
arc('1:3.5–5.6', math.pi * 0.52, 0.088, ink)
arc('Ø58mm', math.pi * 1.0, 0.088, ink)
arc('18–55mm', math.pi * 1.48, 0.092, ink)
# ---- lights far away, light close by
B_ = []
for _ in range(120):
    y_ = r.uniform(16, 46)
    z_ = r.uniform(0.2, 5.5) ** 1.0
    B_.append(
        (
            (r.uniform(-1, 1) * (y_ + 11) * 0.56 + 0.35, y_, z_),
            r.uniform(0.02, 0.07) * (y_ / 16) ** 0.5,
            [0, 1, 1, 2][r.integers(4)],
        )
    )
for i, c in enumerate(('#ff9d3c', '#ffc873', '#38c9bf')):
    P = np.array([b[0] for b in B_ if b[2] == i])
    Z = np.array([b[1] for b in B_ if b[2] == i])
    Rw = [[1, 0, 0, a[0], 0, 1, 0, a[1], 0, 0, 1, a[2], z, z, z, *lin(c), 0] for a, z in zip(P, Z)]
    boxes('bk', np.array(Rw), mat('bk', emit='attr', power=26.0), ch=0.02, game=False)
area((-7.5, 7, 6.5), (-0.5, 0, 0.5), 2.6, 950, '#ffb765')
area((8, 6.5, 5), (1.5, 0, 0.5), 2.2, 420, '#46d6cc')
area((-3.5, -9, 6.5), (0, 0, 0.8), 3.4, 420, '#fff2df')
area((5.8, -7.5, 4.5), tuple(LP), 1.6, 200, '#ffe3bd').visible_glossy = False
area((0, 3.2, 5.5), (-1, 0, 0.6), 1.6, 210, '#bff5ee')


def glow_panel(loc, w, h, color, power):
    """a panel of light behind the letters that fades out to all sides; only seen through the glass"""
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=(rad(90), 0, 0))
    o = bpy.context.object
    o.scale = (w, h, 1)
    o.visible_camera = o.visible_glossy = o.visible_shadow = False
    m = bpy.data.materials.new('panel')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    xyz = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(nt.nodes.new('ShaderNodeTexCoord').outputs['Generated'], xyz.inputs[0])
    fade = power
    for axis, edge in ((0, 0.22), (1, 0.5)):
        near = nt.nodes.new('ShaderNodeMath')  # distance to the nearer edge, 0 to 0.5
        near.operation = 'PINGPONG'
        near.inputs[1].default_value = 0.5
        nt.links.new(xyz.outputs[axis], near.inputs[0])
        soft = nt.nodes.new('ShaderNodeMapRange')
        soft.interpolation_type = 'SMOOTHERSTEP'
        soft.inputs['From Max'].default_value = edge
        nt.links.new(near.outputs[0], soft.inputs['Value'])
        mul = nt.nodes.new('ShaderNodeMath')
        mul.operation = 'MULTIPLY'
        nt.links.new(soft.outputs['Result'], mul.inputs[0])
        if fade is power:
            mul.inputs[1].default_value = power
        else:
            nt.links.new(fade, mul.inputs[1])
        fade = mul.outputs[0]
    glow = nt.nodes.new('ShaderNodeEmission')
    glow.inputs[0].default_value = (*lin(color), 1)
    nt.links.new(fade, glow.inputs[1])
    nt.links.new(glow.outputs[0], nt.nodes.new('ShaderNodeOutputMaterial').inputs[0])
    o.data.materials.append(m)


glow_panel((-0.6, 3.2, 2.0), 13, 5.0, '#7fe9dc', 1.7)
rf = LM.to_3x3() @ Vector((0, 0, 1))
rf.normalize()
vw = (LP - CAMP).normalized()
rd = (vw - 2 * vw.dot(rf) * rf).normalized()
bpy.ops.mesh.primitive_plane_add(size=1, location=LP + rd * 9 + Vector((-1.6, 0, 1.2)))
cd = bpy.context.object
cd.rotation_euler = (-rd).to_track_quat('Z', 'Y').to_euler()
cd.scale = (5.2, 3.4, 1)
cd.visible_camera = cd.visible_diffuse = cd.visible_shadow = cd.visible_transmission = False
m = bpy.data.materials.new('card')
m.use_nodes = True
nt = m.node_tree
nt.nodes.clear()
N = nt.nodes.new
L = nt.links.new
tc = N('ShaderNodeTexCoord')
sx = N('ShaderNodeSeparateXYZ')
L(tc.outputs['Generated'], sx.inputs[0])
ramp = N('ShaderNodeValToRGB')
L(sx.outputs[0], ramp.inputs[0])
e = ramp.color_ramp.elements
e[0].color = (*lin('#5b8cff'), 1)
e[1].color = (*lin('#ffb27a'), 1)
q = e.new(0.5)
q.color = (*lin('#b58cff'), 1)
em = N('ShaderNodeEmission')
em.inputs[1].default_value = 3.4
L(ramp.outputs[0], em.inputs[0])
out = N('ShaderNodeOutputMaterial')
L(em.outputs[0], out.inputs[0])
cd.data.materials.append(m)
sky_gradient(
    [(-0.1, '#06262c'), (0, '#0a343a'), (0.12, '#06222a'), (0.4, '#031116'), (1, '#0b2a33')], None, power=0.8
)
cam = camera(
    tuple(CAMP),
    tuple(LOOK),
    LENS,
    focus=(LP + Vector((-0.3, 0.15, 0.6)) - CAMP).length,
    fstop=0.15,
)
render(OUT, bloom=0.13, bloom_at=1.6, vignette=0.34)
