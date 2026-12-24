"""Silver lining: a mirror panel rides an updraft under a half-patched sky. Needs export-silver.js first."""

from kit import *
import warnings

warnings.filterwarnings('ignore')
from mathutils.bvhtree import BVHTree

W, H, SPP, OUT = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
s = start(W, H, SPP, bounces=10)
r = np.random.default_rng(4)
rad = math.radians
D = json.load(open(S + 'silver/scene.json'))
for name in [n for n in D if n.startswith('ad')]:
    for post in D[name][:2]:
        post['M'][14] = -0.17  # behind the board: in the game the posts poke through the text a little
TX = json.load(open(S + 'silver/tex.json'))
R0 = 64.0
lin1 = lambda c: tuple(np.where(np.array(c) <= 0.04045, np.array(c) / 12.92, ((np.array(c) + 0.055) / 1.055) ** 2.4))
G = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # y up to z up


# ---- materials taken from the game, foil made real
def crinkle(nt, p, k=0.25, sc=6.0):
    v = nt.nodes.new('ShaderNodeTexVoronoi')
    v.inputs['Scale'].default_value = sc
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = sc * 0.6
    co = nt.nodes.new('ShaderNodeTexCoord')
    nt.links.new(co.outputs['Object'], n.inputs['Vector'])
    nt.links.new(n.outputs['Color'], v.inputs['Vector'])
    b = nt.nodes.new('ShaderNodeBump')
    b.inputs['Strength'].default_value = k
    b.inputs['Distance'].default_value = 0.06
    nt.links.new(v.outputs['Distance'], b.inputs['Height'])
    nt.links.new(b.outputs[0], p.inputs['Normal'])


foilm = mat('foil', '#dfe5ec', rough=0.17, metal=1.0, attr=False)
crinkle(foilm.node_tree, next(n for n in foilm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), 0.35, 5.0)
cache = {}


def gmat(m):
    k = json.dumps(m)
    if k in cache:
        return cache[k]
    if m['t'] == 'MeshBasicMaterial' and m['o'] < 1:
        cache[k] = None
        return None  # light columns and blob shadows: made anew below
    if m['sh'] >= 100 and m['map'] is None:
        cache[k] = foilm
        return foilm
    q = mat('g', lin1(m['c']) if m['c'] else (1, 1, 1), rough=0.75, attr=False)
    nt = q.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    if m['map']:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(S + 'silver/' + TX[m['map']], check_existing=True)
        uv = nt.nodes.new('ShaderNodeTexCoord')
        mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (*(m['rep'] or (1, 1)), 1)
        nt.links.new(uv.outputs['UV'], mp.inputs[0])
        nt.links.new(mp.outputs[0], t.inputs[0])
        mu = nt.nodes.new('ShaderNodeMix')
        mu.data_type = 'RGBA'
        mu.blend_type = 'MULTIPLY'
        mu.inputs[0].default_value = 1.0
        mu.inputs[7].default_value = (*lin1(m['c'] or (1, 1, 1)), 1)
        nt.links.new(t.outputs[0], mu.inputs[6])
        nt.links.new(mu.outputs[2], p.inputs['Base Color'])
        if m['e'] and m['e'][0]:
            nt.links.new(t.outputs[0], p.inputs['Emission Color'])
            p.inputs['Emission Strength'].default_value = m['e'][3] * 1.1
        if m['sh'] >= 100:
            p.inputs['Metallic'].default_value = 1.0
            p.inputs['Roughness'].default_value = 0.16
            crinkle(nt, p, 0.3, 3.0)
    elif m['t'] == 'MeshBasicMaterial':
        if m['o'] < 1:
            cache[k] = None
            return None
        p.inputs['Emission Color'].default_value = (*lin1(m['c']), 1)
        p.inputs['Emission Strength'].default_value = 1.0 if m['c'][0] == 1 and 0.6 < m['c'][1] < 0.7 else 3.0
    cache[k] = q
    return q


def tri(name, pos, nor=None, idx=None, uv=None, M=None, mats=(), mi=None, col=None, smooth=True):
    P = np.array(pos, float).reshape(-1, 3)
    F = np.array(idx).reshape(-1, 3) if idx else np.arange(len(P)).reshape(-1, 3)
    if M is not None:
        m = np.array(M)
        P = P @ m[:3, :3].T + m[:3, 3]
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(P))
    me.vertices.foreach_set('co', P.ravel().astype('f4'))
    me.loops.add(F.size)
    me.loops.foreach_set('vertex_index', F.ravel().astype('i4'))
    me.polygons.add(len(F))
    me.polygons.foreach_set('loop_start', (np.arange(len(F)) * 3).astype('i4'))
    me.update(calc_edges=True)
    if uv:
        u = me.uv_layers.new()
        u.data.foreach_set('uv', np.array(uv, float).reshape(-1, 2)[F.ravel()].ravel().astype('f4'))
    if col is not None:
        a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.c_[col, np.ones(len(col))].ravel().astype('f4'))
    if nor and smooth:
        N = np.array(nor, float).reshape(-1, 3)
        m3 = np.linalg.inv(np.array(M)[:3, :3]) if M is not None else np.eye(3)
        N = N @ m3
        N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
        me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
        me.normals_split_custom_set_from_vertices(N.astype('f4'))
    for m in mats:
        me.materials.append(m)
    if mi is not None:
        me.polygons.foreach_set('material_index', np.array(mi, 'i4'))
    o = bpy.data.objects.new(name, me)
    s.collection.objects.link(o)
    return o


def model(name, M, skip=lambda d: False, swap=None, drop=()):
    for i_, d in enumerate(D[name]):
        if skip(d) or i_ in drop:
            continue
        ms = [gmat(m) for m in d['mats']]
        if any(m is None for m in ms):
            continue
        n = (len(d['idx']) if d['idx'] else len(d['pos']) // 3) // 3
        mi = np.zeros(n, int)
        for st, ct, k in d['groups'] if len(ms) > 1 else []:
            mi[st // 3 : (st + ct) // 3] = k
        L = Matrix(np.array(d['M']).reshape(4, 4).T.tolist())
        L = swap(i_) @ L if swap and swap(i_) else L
        tri(name, d['pos'], d['nor'], d['idx'], d['uv'], M @ G @ L, ms, mi)


# ---- the planet: burnt where the sky is open, green where it is covered
PP = np.array(D['planet']['pos']).reshape(-1, 3)
LEN = np.linalg.norm(PP, axis=1)
Dn = PP / LEN[:, None]
hh = LEN - R0
top = Vector((0.35, 0.62, -0.70)).normalized()
turn = Matrix.Rotation(rad(20), 3, 'Z') @ top.rotation_difference(Vector((0, 0, 1))).to_matrix()
T3 = np.array(turn)
X = PP @ T3.T
FT = np.arange(len(X)).reshape(-1, 3)
near = X[:, 2] > 20
keep = near.reshape(-1, 3).any(1)
bvh = BVHTree.FromPolygons(
    [tuple(v) for v in X[FT[keep]].reshape(-1, 3)], [tuple(t) for t in np.arange(keep.sum() * 3).reshape(-1, 3)]
)


def ground(x, y):  # x to the right, y ahead, measured along the ground
    q = Matrix.Rotation(-y / R0, 3, 'X') @ Matrix.Rotation(x / R0, 3, 'Y') @ Vector((0, 0, 1))
    hit = bvh.ray_cast(q * 200, -q)
    p = hit[0] or q * R0
    return p, q


def at(x, y, yaw=0, sc=1.0, lift=0.0):
    p, q = ground(x, y)
    return (
        Matrix.Translation(p + q * lift)
        @ Vector((0, 0, 1)).rotation_difference(q).to_matrix().to_4x4()
        @ Matrix.Rotation(rad(yaw), 4, 'Z')
        @ Matrix.Scale(sc, 4)
    )


def life(p):
    return np.clip((p[:, 0] * 0.9 + p[:, 1] * 0.12 - 3.0) / 13.0 + 0.15, 0, 1)  # greener to the right


ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
SCc, LCc = np.array([[0.82, 0.63, 0.46], [0.68, 0.29, 0.13], [0.36, 0.17, 0.12]]), np.array(
    [[0.5, 0.62, 0.34], [0.34, 0.6, 0.25], [0.44, 0.47, 0.37]]
)
lo = 1 - ss(-1.1, -0.4, hh)
hi = ss(0.9, 1.6, hh)
mi_ = np.clip(1 - lo - hi, 0, None)
wgt = np.stack([lo, mi_, hi], 1)
jt = np.repeat(1 + r.uniform(-0.09, 0.09, len(X) // 3), 3)[:, None]
lf = np.repeat(life(X.reshape(-1, 3, 3).mean(1)), 3)[:, None]
CC = lin1(np.clip((wgt @ SCc * jt) * (1 - lf) + (wgt @ LCc * jt) * lf, 0, 1))
gm = mat('ground', rough=0.85)
tri('planet', X.ravel(), col=np.array(CC), mats=[gm], smooth=False)
# ---- trees: bare trunks in the heat, green in the shade
tk, lm = mat('trunk', '#33221a', rough=0.8, attr=False), [
    mat('leaf', c, rough=0.7, attr=False) for c in ('#3f8f3a', '#4fa345', '#2f7a34')
]
UX, UY = 2.0, 17.0
KEEP = [(3.6, 0, 4.6), (UX, UY, 6), (0, -7, 6)]
for k in range(230):
    x, y = r.uniform(-46, 46), r.uniform(-4, 62)
    if any(math.hypot(x - a, y - b) < c for a, b, c in KEEP) or abs(x) < 4 and y < 9:
        continue
    M = at(x, y, r.uniform(0, 360), r.uniform(0.9, 1.7), -0.1)
    p, _ = ground(x, y)
    g = float(life(np.array([p]))[0]) + r.normal(0, 0.08)
    L = M @ G
    tri('trunk', D['trunk']['pos'], D['trunk']['nor'], D['trunk']['idx'], M=L, mats=[tk])
    if g > 0.42:
        tri(
            'leaf',
            D['leaf']['pos'],
            D['leaf']['nor'],
            D['leaf']['idx'],
            M=L @ Matrix.Scale(min(1, 0.45 + g * 0.65), 4),
            mats=[lm[r.integers(3)]],
            smooth=False,
        )
rk = []
for _ in range(420):
    x, y = r.uniform(-24, 24), r.uniform(-7, 26)
    k = r.uniform(0.05, 0.22) * (1.5 if r.random() < 0.08 else 1)
    M = np.array(at(x, y, r.uniform(0, 360), 1.0, k * 0.2) @ Matrix.Rotation(r.uniform(-0.4, 0.4), 4, 'X'))
    c = lin(['#8a4a30', '#6d3526', '#a8653f', '#54301f'][r.integers(4)])
    if math.hypot(x - 4.1, y + 0.9) < 1.1:
        continue
    rk.append([*M[0, :3], M[0, 3], *M[1, :3], M[1, 3], *M[2, :3], M[2, 3], k * 1.4, k * 1.1, k, *c, 0])
boxes('stones', np.array(rk), mat('stone', rough=0.9), ch=0.05, frac=0.42, game=False)
sc_ = []
for _ in range(26):
    x, y = r.uniform(-9, 9), r.uniform(-5, 15)
    M = np.array(
        at(x, y, r.uniform(0, 360), 1.0, 0.04)
        @ Matrix.Rotation(r.uniform(-0.3, 0.3), 4, 'X')
        @ Matrix.Rotation(r.uniform(-0.3, 0.3), 4, 'Y')
    )
    k = r.uniform(0.2, 0.5)
    sc_.append([*M[0, :3], M[0, 3], *M[1, :3], M[1, 3], *M[2, :3], M[2, 3], k, k * 0.7, 0.015, 0.8, 0.8, 0.8, 0])
boxes('scraps', np.array(sc_), foilm, ch=0.004, game=False)
for x, y, a_ in ((-3.4, 1.5, 20), (-4.6, 2.4, 80), (7.4, 1.2, 10)):
    tri(
        'tire',
        D['tire']['pos'],
        D['tire']['nor'],
        D['tire']['idx'],
        M=at(x, y, a_, 1.1, 0.16) @ G,
        mats=[mat('tire', '#1d1a1b', rough=0.6, attr=False)],
    )
# ---- cities, ads, the wanderer
model('city0', at(-17, 37, 35))
model('city1', at(24, 48, -20))
model('city2', at(-40, 40, 0))
model('city3', at(-4, 58, 10))
model('ad3', at(11.6, 6.4, -30, 1.0, -0.2))
model('ad1', at(-8.6, 8.4, 26, 1.0, -0.2))
model('ad5', at(15, 21, -14, 1.0, -0.2))
model('ad2', at(-15.5, 19, 20, 1.0, -0.2))
Pm = at(4.1, -0.9, -40, 1.8, -0.02)
ARM = [0, -150, 20]
NK = Matrix.Translation((0, 1.72, 0))
HEAD = NK @ Matrix.Rotation(rad(-24), 4, 'Y') @ Matrix.Rotation(rad(-13), 4, 'X') @ NK.inverted()


def lift(i):
    k = {6: 0, 7: 0, 8: 1, 9: 1}.get(i)
    if 10 <= i <= 21 and i != 16:
        return HEAD
    if k is None:
        return None
    piv = Matrix.Translation(((-0.33, 0.33)[k], 1.56, 0))
    a_ = (ARM[1], ARM[2]) if k == ARM[0] else (-18, 0)
    return piv @ Matrix.Rotation(rad(a_[0]), 4, 'X') @ Matrix.Rotation(rad(a_[1]), 4, 'Z') @ piv.inverted()


model('player', Pm, swap=lift, drop=(12, 13, 14, 26))


def part(add, m, M, smooth=True):  # goggles with a rim, orange glass and a strap
    add()
    o = bpy.context.object
    o.data.transform(M)
    o.matrix_world = Matrix()
    o.data.materials.append(m)
    o.data.polygons.foreach_set('use_smooth', np.full(len(o.data.polygons), smooth))
    return o


rim_, glass, strap = (
    mat('rim', '#2a2324', rough=0.35, metal=0.6, attr=False),
    mat('lens', '#ff8a1c', rough=0.08, coat=1.0, emit='#ff7a10', power=0.55, attr=False),
    mat('strap', '#2b2022', rough=0.7, attr=False),
)
HM = Pm @ G @ HEAD
for x in (-0.105, 0.105):
    q = HM @ Matrix.Translation((x, 1.955, 0.232)) @ Matrix.Rotation(rad(x * 150), 4, 'Y')
    part(
        lambda: bpy.ops.mesh.primitive_torus_add(
            major_radius=0.083, minor_radius=0.021, major_segments=40, minor_segments=12
        ),
        rim_,
        q,
    )
    part(
        lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.08),
        glass,
        q @ Matrix.Diagonal((1, 1, 0.34, 1)),
    )
part(
    lambda: bpy.ops.mesh.primitive_torus_add(
        major_radius=0.275, minor_radius=0.024, major_segments=60, minor_segments=8
    ),
    strap,
    HM @ Matrix.Translation((0, 1.955, -0.035)) @ Matrix.Rotation(rad(90), 4, 'X') @ Matrix.Diagonal((1, 1, 1.6, 1)),
)
# ---- the updraft and the panel riding it
lot = tri(
    'lot',
    *(
        lambda n=40, q=4.2: (
            [
                c
                for i in range(n)
                for c in (
                    0,
                    0,
                    0,
                    q * math.cos(6.283 * i / n),
                    q * math.sin(6.283 * i / n),
                    0,
                    q * math.cos(6.283 * (i + 1) / n),
                    q * math.sin(6.283 * (i + 1) / n),
                    0,
                )
            ],
        )
    )(),
    M=at(UX, UY, 0, 1.0, 0.12),
    mats=[mat('lot', '#2a211f', rough=0.6, attr=False)]
)


def beam(M, r0, r1, h, color, power):
    n = 48
    P = []
    F = []
    for i in range(n + 1):
        a = 6.28318 * i / n
        P += [(r0 * math.cos(a), r0 * math.sin(a), 0), (r1 * math.cos(a), r1 * math.sin(a), h)]
    for i in range(n):
        F.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
    me = bpy.data.meshes.new('beam')
    me.from_pydata(P, [], F)
    o = bpy.data.objects.new('beam', me)
    o.matrix_world = M
    s.collection.objects.link(o)
    m = bpy.data.materials.new('beam')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    L = nt.links.new
    tc = N('ShaderNodeTexCoord')
    sp = N('ShaderNodeSeparateXYZ')
    L(tc.outputs['Object'], sp.inputs[0])
    mr = N('ShaderNodeMapRange')
    mr.inputs[1].default_value = 0
    mr.inputs[2].default_value = h
    mr.inputs[3].default_value = 1
    mr.inputs[4].default_value = 0
    L(sp.outputs[2], mr.inputs[0])
    pw = N('ShaderNodeMath')
    pw.operation = 'POWER'
    pw.inputs[1].default_value = 1.8
    L(mr.outputs[0], pw.inputs[0])
    lw = N('ShaderNodeLayerWeight')
    lw.inputs[0].default_value = 0.5
    iv = N('ShaderNodeMath')
    iv.operation = 'SUBTRACT'
    iv.inputs[0].default_value = 1
    L(lw.outputs['Facing'], iv.inputs[1])
    p2 = N('ShaderNodeMath')
    p2.operation = 'POWER'
    p2.inputs[1].default_value = 1.5
    L(iv.outputs[0], p2.inputs[0])
    ml = N('ShaderNodeMath')
    ml.operation = 'MULTIPLY'
    L(pw.outputs[0], ml.inputs[0])
    L(p2.outputs[0], ml.inputs[1])
    m2 = N('ShaderNodeMath')
    m2.operation = 'MULTIPLY'
    m2.inputs[1].default_value = power
    L(ml.outputs[0], m2.inputs[0])
    em = N('ShaderNodeEmission')
    em.inputs[0].default_value = (*lin(color), 1)
    L(m2.outputs[0], em.inputs[1])
    tr = N('ShaderNodeBsdfTransparent')
    ad = N('ShaderNodeAddShader')
    L(tr.outputs[0], ad.inputs[0])
    L(em.outputs[0], ad.inputs[1])
    out = N('ShaderNodeOutputMaterial')
    L(ad.outputs[0], out.inputs[0])
    me.materials.append(m)
    o.visible_shadow = False
    return o


Bm = at(UX, UY, 0, 1.0, 0.1)
beam(Bm, 3.2, 5.6, 50, '#ff7a14', 0.42)
beam(Bm, 1.5, 3.0, 44, '#ffb52e', 0.42)
sp = []
Bi = np.array(Bm)
for _ in range(130):
    t = r.random() ** 1.3
    a = r.random() * 6.283
    q = (1.2 + 3.6 * t + 1.2) * math.sqrt(r.random())
    d = r.uniform(0.04, 0.13)
    w_ = Bi @ [q * math.cos(a), q * math.sin(a), t * 34, 1]
    sp.append([1, 0, 0, w_[0], 0, 1, 0, w_[1], 0, 0, 1, w_[2], d, d, d, *lin('#ffb45a'), 0])
boxes('sparks', np.array(sp), mat('spark', emit='attr', power=22.0), ch=0.01, game=False)
model(
    'panel9',
    Bm
    @ Matrix.Translation((0.5, -1, 9.0))
    @ Matrix.Rotation(rad(-30), 4, 'Z')
    @ Matrix.Rotation(rad(80), 4, 'X')
    @ Matrix.Rotation(rad(0), 4, 'Y')
    @ Matrix.Rotation(rad(17), 4, 'Z')
    @ Matrix.Scale(2.1, 4),
)
model(
    'panel2',
    Bm
    @ Matrix.Translation((-2.2, 8, 25))
    @ Matrix.Rotation(rad(60), 4, 'Z')
    @ Matrix.Rotation(rad(52), 4, 'X')
    @ Matrix.Scale(2.0, 4),
)
# ---- the sky, tiled with foil: printed on this side
SA, SE = rad(-10), rad(6.5)
SUN = Vector((math.sin(SA) * math.cos(SE), math.cos(SA) * math.cos(SE), math.sin(SE)))
pal = ['#f0402f', '#ffc21f', '#2773e6', '#12b597', '#fff3df', '#33c4ee', '#ff7430']
pane = []
for c in pal:
    m = bpy.data.materials.new('pane')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    L = nt.links.new
    q = (*lin(c), 1)
    tr = N('ShaderNodeBsdfTransparent')
    tr.inputs[0].default_value = (*(lin(c) * 0.85 + 0.05), 1)
    tl = N('ShaderNodeBsdfTranslucent')
    tl.inputs[0].default_value = q
    gl = N('ShaderNodeBsdfGlossy')
    gl.inputs['Roughness'].default_value = 0.18
    gl.inputs[0].default_value = (0.8, 0.84, 0.9, 1)
    em = N('ShaderNodeEmission')
    em.inputs[0].default_value = q
    em.inputs[1].default_value = 0.16
    a = N('ShaderNodeMixShader')
    a.inputs[0].default_value = 0.56
    L(tr.outputs[0], a.inputs[1])
    L(tl.outputs[0], a.inputs[2])
    b = N('ShaderNodeMixShader')
    b.inputs[0].default_value = 0.1
    L(a.outputs[0], b.inputs[1])
    L(gl.outputs[0], b.inputs[2])
    d = N('ShaderNodeAddShader')
    L(b.outputs[0], d.inputs[0])
    L(em.outputs[0], d.inputs[1])
    out = N('ShaderNodeOutputMaterial')
    L(d.outputs[0], out.inputs[0])
    pane.append(m)
SP = np.array(Matrix.Rotation(rad(12), 3, 'Z') @ Matrix.Rotation(rad(8), 3, 'X'))
CL0 = np.array(D['cells']).reshape(-1, 3, 3) @ T3.T @ SP.T
CL = []
for v in CL0:
    m_ = [(v[i] + v[(i + 1) % 3]) / 2 for i in range(3)]
    m_ = [q * np.linalg.norm(v[0]) / np.linalg.norm(q) for q in m_]
    c_ = v.mean(0)
    for q in ([v[0], m_[0], m_[2]], [m_[0], v[1], m_[1]], [m_[2], m_[1], v[2]], m_):
        q = np.array(q)
        CL.append(q.mean(0) + (q - q.mean(0)) * 0.965)
CL = np.array(CL)
eye = np.array([0.2, -8.6, ground(0, 0)[0].z + 1.7])
groups = {k: [] for k in range(7)}
rim = []
for i, v in enumerate(CL):
    c = v.mean(0)
    d = c - eye
    d /= np.linalg.norm(d)
    az = math.degrees(math.atan2(d[0], d[1]))
    el = math.degrees(math.asin(d[2]))
    score = (az - 9) / 15 + (el - 27) / 24 + r.normal(0, 0.3)
    if c[2] < 10:
        continue
    if score > 0 or (d[1] < 0 and d[0] > -0.2):
        groups[int(r.integers(7))].append(v)
    else:
        rim.append(v)
for k, vs in groups.items():
    if vs:
        tri('pane', np.array(vs).ravel(), mats=[pane[k]], smooth=False)
wire = bpy.data.curves.new('grid', 'CURVE')
wire.dimensions = '3D'
wire.bevel_depth = 0.045
for v in list(CL):
    if v.mean(0)[2] < 10:
        continue
    sl = wire.splines.new('POLY')
    sl.points.add(2)
    sl.use_cyclic_u = True
    for k in range(3):
        sl.points[k].co = (*(v[k] * 1.001), 1)
wo = bpy.data.objects.new('grid', wire)
wo.data.materials.append(mat('gridm', '#fff1e0', emit='#ffe3c0', power=0.35, attr=False))
s.collection.objects.link(wo)
wo.visible_shadow = False
# ---- light and sky
d = SUN
l = bpy.data.lights.new('sun', 'SUN')
l.energy = 7.5
l.color = lin('#ffc68a')
l.angle = rad(1.2)
o = bpy.data.objects.new('sun', l)
o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
s.collection.objects.link(o)
sky_gradient(
    [(-0.1, '#ffb765'), (0, '#ffc06a'), (0.07, '#ff9f4a'), (0.2, '#e4632f'), (0.42, '#9c3524'), (0.9, '#3c1418')],
    d,
    '#ffd48a',
    2.6,
    130.0,
    power=1.0,
)
bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=46, location=Vector((0, 0, R0)) + d * 1000)
so = bpy.context.object
so.data.materials.append(mat('sunball', '#fff4c8', emit='#fff0c0', power=7.0, attr=False))
so.visible_shadow = False
so.visible_diffuse = False
for o_ in (
    area((-9, -14, eye[2] + 10), (1, 4, eye[2]), 9, 2600, '#c3d6ff'),
    area((8, -8, eye[2] + 2), (3, 0, eye[2] - 0.8), 3, 300, '#ffd9b0'),
    area((-3, -7, eye[2] + 3), (3, 0, eye[2] + 0.6), 2.5, 260, '#fff0dc'),
):
    o_.visible_glossy = False
bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=300, location=tuple(eye))
cd = bpy.context.object
cd.visible_camera = cd.visible_diffuse = cd.visible_shadow = cd.visible_transmission = cd.visible_volume_scatter = (
    False
)
m = bpy.data.materials.new('card')
m.use_nodes = True
nt = m.node_tree
nt.nodes.clear()
N = nt.nodes.new
L = nt.links.new
tc = N('ShaderNodeTexCoord')
sx = N('ShaderNodeSeparateXYZ')
L(tc.outputs['Object'], sx.inputs[0])
mr = N('ShaderNodeMapRange')
mr.inputs[1].default_value = -300
mr.inputs[2].default_value = 300
L(sx.outputs[2], mr.inputs[0])
ramp = N('ShaderNodeValToRGB')
L(mr.outputs[0], ramp.inputs[0])
e = ramp.color_ramp.elements
while len(e) > 1:
    e.remove(e[0])
for i, (t, c, k_) in enumerate(
    [
        (0, '#24110d', 0.5),
        (0.42, '#4a2116', 0.7),
        (0.49, '#ff9b4d', 1.0),
        (0.53, '#fff3dd', 1.5),
        (0.62, '#e6eefb', 1.35),
        (0.74, '#8fb4e8', 0.8),
        (1, '#1d2c52', 0.5),
    ]
):
    if i:
        q = e.new(t)
    else:
        q = e[0]
        q.position = t
    q.color = (*(lin(c) * k_), 1)
em = N('ShaderNodeEmission')
em.inputs[1].default_value = 1.0
L(ramp.outputs[0], em.inputs[0])
tr = N('ShaderNodeBsdfTransparent')
gm_ = N('ShaderNodeNewGeometry')
ycmp = N('ShaderNodeMath')
ycmp.operation = 'LESS_THAN'
ycmp.inputs[1].default_value = 40.0
L(sx.outputs[1], ycmp.inputs[0])
mx = N('ShaderNodeMixShader')
L(ycmp.outputs[0], mx.inputs[0])
L(tr.outputs[0], mx.inputs[1])
L(em.outputs[0], mx.inputs[2])
out = N('ShaderNodeOutputMaterial')
L(mx.outputs[0], out.inputs[0])
cd.data.materials.append(m)
# ---- camera and the name in mirror foil
cam = camera(tuple(eye), (0.4, eye[1] + 20, eye[2] + 20 * math.tan(rad(7))), 21)
bpy.context.view_layer.update()
asp = W / H
hw = 18 / 21


def screen(u, v, dist):
    return cam.matrix_world @ Vector(((u - 0.5) * 2 * hw * dist, (0.5 - v) * 2 * hw / asp * dist, -dist))


ft = S + 'fonts/archivo-black.ttf'
sf = mat('silverf', '#eef2f7', rough=0.13, metal=1.0, attr=False, emit='#ffffff', power=0.10)
crinkle(sf.node_tree, next(n for n in sf.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), 0.18, 2.6)
sd = mat('sides', '#7a2413', rough=0.5, attr=False)
for t, u, v, sz in (('SILVER', 0.272, 0.16, 3.0), ('LINING', 0.272, 0.318, 3.0)):
    o = text(t, ft, sz, 0.26, (sf, sd), (0, 0, 0), (0, 0, 0), bevel=0.05, spacing=0.98)
    wd = max(v_.co.x for v_ in o.data.vertices) - min(v_.co.x for v_ in o.data.vertices)
    k = 0.375 * 2 * hw * 22 / wd
    o.matrix_world = (
        Matrix.Translation(screen(u, v, 22))
        @ cam.matrix_world.to_3x3().to_4x4()
        @ Matrix.Rotation(rad(7), 4, 'Y')
        @ Matrix.Scale(k, 4)
    )
render(OUT, bloom=0.14, bloom_at=1.6, vignette=0.25)
