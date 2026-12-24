"""Shared toolbox for the game pictures: blocks, materials, light, render and finishing."""

import bpy, json, math, sys, os, time
import numpy as np
from mathutils import Matrix, Vector, Euler

S = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', '')  # what the export scripts write
R2B = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)  # game space (y up) to Blender (z up)


def B(x, y, z):
    return Vector((x, -z, y))  # a point in game space


def lin(h):
    h = h.lstrip('#')
    c = np.array([int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def start(w, h, spp=64, look='AgX - Medium High Contrast', exposure=0.0, bounces=7):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    c = s.cycles
    c.device = 'CPU'
    c.samples = spp
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.015
    c.use_denoising = True
    c.denoiser = 'OPENIMAGEDENOISE'
    c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    c.max_bounces = bounces
    c.diffuse_bounces = 3
    c.glossy_bounces = 4
    c.transmission_bounces = 6
    c.transparent_max_bounces = 12
    c.sample_clamp_indirect = 6
    c.sample_clamp_direct = 0
    c.caustics_reflective = False
    c.caustics_refractive = False
    c.blur_glossy = 0.6
    s.render.resolution_x = w
    s.render.resolution_y = h
    s.render.resolution_percentage = 100
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = look
    s.view_settings.exposure = exposure
    s.render.threads_mode = 'AUTO'
    if os.environ.get('CROP'):
        a = [float(v) for v in os.environ['CROP'].split(',')]
        q = s.render
        q.use_border = q.use_crop_to_border = True
        q.border_min_x, q.border_max_y, q.border_max_x, q.border_min_y = a[0], 1 - a[1], a[2], 1 - a[3]
    return s


# ---------------------------------------------------------------- blocks
_corner = np.array([[sx, sy, sz] for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)], float)


def _faces():
    idx = lambda sx, sy, sz, a: ((sx > 0) * 4 + (sy > 0) * 2 + (sz > 0)) * 3 + a
    q, t = [], []

    def orient(ids, n):
        P = np.array([_corner[i // 3] * 1.0 + 0 for i in ids])
        for k, i in enumerate(ids):
            P[k] = np.where(np.arange(3) == i % 3, _corner[i // 3], _corner[i // 3] * 0.8)
        nn = np.cross(P[1] - P[0], P[2] - P[0])
        return ids if nn @ n > 0 else ids[::-1]

    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3
        for s in (-1, 1):
            ring = []
            for sb, sc in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                v = [0, 0, 0]
                v[a] = s
                v[b] = sb
                v[c] = sc
                ring.append(idx(*v, a))
            n = np.zeros(3)
            n[a] = s
            q.append(orient(ring, n))
    for a in range(3):  # the twelve edges run along axis a
        b, c = (a + 1) % 3, (a + 2) % 3
        for sb in (-1, 1):
            for sc in (-1, 1):

                def V(sa, ax):
                    v = [0, 0, 0]
                    v[a] = sa
                    v[b] = sb
                    v[c] = sc
                    return idx(*v, ax)

                n = np.zeros(3)
                n[b] = sb
                n[c] = sc
                q.append(orient([V(-1, b), V(1, b), V(1, c), V(-1, c)], n))
    for k in range(8):
        t.append(orient([k * 3, k * 3 + 1, k * 3 + 2], _corner[k]))
    return np.array(q), np.array(t)


QF, TF = _faces()


def load_boxes(folder, name):
    return np.fromfile(f'{S}{folder}/{name}.f64').reshape(-1, 19)


def boxes(name, a, mat, ch=0.03, frac=0.22, M=None, game=True, coll=None, col=None):
    """a: rows of [3x4 matrix, w, h, d, r, g, b, tag]. One mesh, every block with softly rounded edges."""
    n = len(a)
    if not n:
        return None
    Rm = a[:, [0, 1, 2, 4, 5, 6, 8, 9, 10]].reshape(-1, 3, 3)
    T = a[:, [3, 7, 11]]
    half = np.abs(a[:, 12:15]) / 2
    c = np.minimum(np.full(n, ch), half.min(1) * frac * 2)[:, None, None]
    sg = np.repeat(_corner, 3, 0)[None]
    ax = np.tile(np.eye(3), (8, 1))[None]
    P = sg * (half[:, None, :] - c * (1 - ax))
    N = sg * ax
    P = np.einsum('nij,nkj->nki', Rm, P) + T[:, None]
    N = np.einsum('nij,nkj->nki', Rm, np.broadcast_to(N, (n, 24, 3)))
    P = P.reshape(-1, 3)
    N = N.reshape(-1, 3)
    if game:
        P = P @ R2B.T
        N = N @ R2B.T
    if M is not None:
        m = np.array(M)
        P = P @ m[:3, :3].T + m[:3, 3]
        N = N @ np.linalg.inv(m[:3, :3])
        N /= np.linalg.norm(N, axis=1, keepdims=True)
    off = (np.arange(n) * 24)[:, None, None]
    q = (QF[None] + off).reshape(-1, 4)
    t = (TF[None] + off).reshape(-1, 3)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(P))
    me.vertices.foreach_set('co', P.ravel().astype('f4'))
    loops = np.concatenate([q.ravel(), t.ravel()])
    me.loops.add(len(loops))
    me.loops.foreach_set('vertex_index', loops.astype('i4'))
    st = np.concatenate([np.arange(len(q)) * 4, len(q) * 4 + np.arange(len(t)) * 3])
    me.polygons.add(len(st))
    me.polygons.foreach_set('loop_start', st.astype('i4'))
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.ones(len(st), bool))
    C = np.repeat(np.c_[a[:, 15:18] if col is None else np.broadcast_to(col, (n, 3)), np.ones(n)], 24, 0)
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', C.ravel().astype('f4'))
    me.normals_split_custom_set_from_vertices(N.astype('f4'))
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    (coll or bpy.context.scene.collection).objects.link(o)
    return o


def row(x, y, z, w, h, d, color, rx=0, ry=0, rz=0, tag=0):
    r = Euler((rx, ry, rz)).to_matrix()
    c = lin(color) if isinstance(color, str) else color
    return [*r[0], x, *r[1], y, *r[2], z, w, h, d, *c, tag]


# ---------------------------------------------------------------- materials
def mat(
    name,
    color=None,
    rough=0.6,
    metal=0.0,
    spec=0.5,
    coat=0.0,
    emit=None,
    power=0.0,
    attr=True,
    sub=0.0,
    bump=0.0,
    bscale=4.0,
    trans=0.0,
    ior=1.45,
    coat_rough=0.08,
    haze=None,
):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    I = p.inputs
    I['Roughness'].default_value = rough
    I['Metallic'].default_value = metal
    I['Specular IOR Level'].default_value = spec
    I['IOR'].default_value = ior
    I['Coat Weight'].default_value = coat
    I['Coat Roughness'].default_value = coat_rough
    I['Transmission Weight'].default_value = trans
    if sub:
        I['Subsurface Weight'].default_value = sub
        I['Subsurface Radius'].default_value = (1, 0.5, 0.3)
        I['Subsurface Scale'].default_value = 0.2
    if color is not None:
        I['Base Color'].default_value = (*(lin(color) if isinstance(color, str) else color), 1)
    elif attr:
        a = nt.nodes.new('ShaderNodeVertexColor')
        a.layer_name = 'Col'
        src = a.outputs['Color']
        nt.links.new(src, I['Base Color'])
        if emit == 'attr':
            nt.links.new(src, I['Emission Color'])
            I['Emission Strength'].default_value = power
    if emit and emit != 'attr':
        I['Emission Color'].default_value = (*lin(emit), 1)
        I['Emission Strength'].default_value = power
    if bump:
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = bscale
        n.inputs['Detail'].default_value = 6
        co = nt.nodes.new('ShaderNodeTexCoord')
        nt.links.new(co.outputs['Object'], n.inputs['Vector'])
        b = nt.nodes.new('ShaderNodeBump')
        b.inputs['Strength'].default_value = bump
        b.inputs['Distance'].default_value = 0.05
        nt.links.new(n.outputs[0], b.inputs['Height'])
        nt.links.new(b.outputs[0], I['Normal'])
    if haze:
        add_haze(m, *haze)
    return m


def add_haze(m, color, density, strength=1.0, start=0.0):
    """Evening air: the further away, the more of the sky's colour. Only for what the camera sees directly."""
    nt = m.node_tree
    N = nt.nodes.new
    L = nt.links.new
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    old = out.inputs[0].links[0].from_socket
    cd = N('ShaderNodeCameraData')
    a = N('ShaderNodeMath')
    a.operation = 'SUBTRACT'
    a.inputs[1].default_value = start
    L(cd.outputs['View Distance'], a.inputs[0])
    b = N('ShaderNodeMath')
    b.operation = 'MULTIPLY'
    b.inputs[1].default_value = -density
    L(a.outputs[0], b.inputs[0])
    e = N('ShaderNodeMath')
    e.operation = 'EXPONENT'
    L(b.outputs[0], e.inputs[0])
    f = N('ShaderNodeMath')
    f.operation = 'SUBTRACT'
    f.inputs[0].default_value = 1
    f.use_clamp = True
    L(e.outputs[0], f.inputs[1])
    lp = N('ShaderNodeLightPath')
    g = N('ShaderNodeMath')
    g.operation = 'MULTIPLY'
    L(f.outputs[0], g.inputs[0])
    L(lp.outputs['Is Camera Ray'], g.inputs[1])
    em = N('ShaderNodeEmission')
    em.inputs[0].default_value = (*lin(color), 1)
    em.inputs[1].default_value = strength
    mx = N('ShaderNodeMixShader')
    L(g.outputs[0], mx.inputs[0])
    L(old, mx.inputs[1])
    L(em.outputs[0], mx.inputs[2])
    L(mx.outputs[0], out.inputs[0])


def sun(az, el, power, color, size=1.5):
    """az: compass direction the light comes FROM in Blender's ground plane, degrees from +x."""
    l = bpy.data.lights.new('sun', 'SUN')
    l.energy = power
    l.color = lin(color) if isinstance(color, str) else color
    l.angle = math.radians(size)
    o = bpy.data.objects.new('sun', l)
    a, e = math.radians(az), math.radians(el)
    d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
    o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)
    return d


def area(loc, look, size, power, color, vis=False):
    l = bpy.data.lights.new('area', 'AREA')
    l.energy = power
    l.color = lin(color)
    l.shape = 'DISK'
    l.size = size
    o = bpy.data.objects.new('area', l)
    o.location = loc
    o.rotation_euler = (Vector(loc) - Vector(look)).to_track_quat('Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)
    if not vis:
        o.visible_camera = False
    return o


def camera(loc, look, lens, roll=0.0, focus=None, fstop=4.0, shift=(0, 0)):
    c = bpy.data.cameras.new('cam')
    c.lens = lens
    c.clip_end = 6000
    c.shift_x, c.shift_y = shift
    o = bpy.data.objects.new('cam', c)
    o.location = loc
    q = (Vector(loc) - Vector(look)).to_track_quat('Z', 'Y')
    o.rotation_euler = (q @ Euler((0, 0, math.radians(roll))).to_quaternion()).to_euler()
    if focus is not None:
        c.dof.use_dof = True
        c.dof.focus_distance = focus if isinstance(focus, (int, float)) else (Vector(focus) - Vector(loc)).length
        c.dof.aperture_fstop = fstop
    bpy.context.scene.collection.objects.link(o)
    bpy.context.scene.camera = o
    return o


def sky_gradient(stops, sun_dir=None, glow='#ffd9a0', gpow=3.0, gsize=6.0, disc=None, power=1.0):
    """World colour by height above the horizon, with a glow around the sun."""
    w = bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs[1].default_value = power
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -0.1
    mr.inputs['From Max'].default_value = 1.0
    nt.links.new(sep.outputs[2], mr.inputs[0])
    nt.links.new(mr.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    ramp.color_ramp.interpolation = 'B_SPLINE'
    while len(e) > 1:
        e.remove(e[0])
    for i, (h, c) in enumerate(stops):
        t = (h + 0.1) / 1.1
        if i == 0:
            e[0].position = t
            k = e[0]
        else:
            k = e.new(t)
        k.color = (*lin(c), 1)
    src = ramp.outputs[0]
    if sun_dir is not None:
        dot = nt.nodes.new('ShaderNodeVectorMath')
        dot.operation = 'DOT_PRODUCT'
        dot.inputs[1].default_value = sun_dir
        nt.links.new(tc.outputs['Generated'], dot.inputs[0])
        mx = nt.nodes.new('ShaderNodeMath')
        mx.operation = 'MAXIMUM'
        mx.inputs[1].default_value = 0.0
        nt.links.new(dot.outputs['Value'], mx.inputs[0])
        pw = nt.nodes.new('ShaderNodeMath')
        pw.operation = 'POWER'
        pw.inputs[1].default_value = gsize
        nt.links.new(mx.outputs[0], pw.inputs[0])
        mul = nt.nodes.new('ShaderNodeVectorMath')
        mul.operation = 'SCALE'
        mul.inputs[0].default_value = lin(glow) * gpow
        nt.links.new(pw.outputs[0], mul.inputs['Scale'])
        add = nt.nodes.new('ShaderNodeVectorMath')
        add.operation = 'ADD'
        nt.links.new(src, add.inputs[0])
        nt.links.new(mul.outputs[0], add.inputs[1])
        src = add.outputs[0]
    nt.links.new(src, bg.inputs[0])
    nt.links.new(bg.outputs[0], out.inputs[0])
    return w


def text(body, font, size, depth, mats, loc, rot, bevel=0.02, align='CENTER', spacing=1.0, side=None):
    f = bpy.data.fonts.load(font)
    c = bpy.data.curves.new('t', 'FONT')
    c.body = body
    c.font = f
    c.size = size
    c.extrude = depth
    c.bevel_depth = bevel
    c.bevel_resolution = 3
    c.align_x = align
    c.align_y = 'CENTER'
    c.space_character = spacing
    c.resolution_u = 8
    o = bpy.data.objects.new('t', c)
    o.location = loc
    o.rotation_euler = rot
    bpy.context.scene.collection.objects.link(o)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    m = bpy.data.objects.new(body, me)
    m.matrix_world = Matrix.LocRotScale(Vector(loc), Euler(rot), None)
    bpy.context.scene.collection.objects.link(m)
    bpy.data.objects.remove(o)
    me.materials.clear()
    me.materials.append(mats[0])
    me.materials.append(mats[1])
    nz = np.empty(len(me.polygons) * 3, 'f4')
    me.polygons.foreach_get('normal', nz)
    front = nz.reshape(-1, 3)[:, 2] > 0.95
    me.polygons.foreach_set('material_index', np.where(front, 0, 1).astype('i4'))
    me.update()
    return m


# ---------------------------------------------------------------- render and finish
def render(out, bloom=0.10, bloom_at=1.2, vignette=0.18, grain=0.010, sat=1.0):
    s = bpy.context.scene
    t = time.time()
    s.render.image_settings.file_format = 'OPEN_EXR'
    s.render.image_settings.color_depth = '16'
    s.render.filepath = out + '.exr'
    bpy.ops.render.render(write_still=True)
    print(f'rendered {os.path.basename(out)} in {time.time() - t:.0f}s', flush=True)
    finish(out, bloom, bloom_at, vignette, grain, sat)


def finish(out, bloom=0.10, bloom_at=1.2, vignette=0.18, grain=0.010, sat=1.0):
    s = bpy.context.scene
    im = bpy.data.images.load(out + '.exr', check_existing=False)
    w, h = im.size
    a = np.empty(w * h * 4, 'f4')
    im.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)[..., :3].astype('f8')

    def blur(x, r):
        k = np.exp(-0.5 * (np.arange(-3 * r, 3 * r + 1) / r) ** 2)
        k /= k.sum()
        f = np.fft.rfft(k, 2048)
        for ax in (0, 1):
            n = x.shape[ax]
            pad = [(0, 0)] * 3
            pad[ax] = (3 * r, 3 * r)
            y = np.pad(x, pad, 'edge')
            L = y.shape[ax] + len(k)
            X = np.fft.rfft(y, L, axis=ax)
            K = np.fft.rfft(k, L)
            sh = [1, 1, 1]
            sh[ax] = -1
            y = np.fft.irfft(X * K.reshape(sh), L, axis=ax)
            sl = [slice(None)] * 3
            sl[ax] = slice(6 * r, 6 * r + n)
            x = y[tuple(sl)]
        return x

    hot = np.clip(a - bloom_at, 0, 30)
    u = h / 900
    if bloom:
        a = a + bloom * (
            blur(hot, max(1, int(5 * u))) * 1.2
            + blur(hot, max(2, int(22 * u))) * 1.6
            + blur(hot, max(4, int(80 * u))) * 1.8
        )
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.hypot((xx - w / 2) / (w / 2), (yy - h / 2) / (h / 2)) / math.sqrt(2)
    a *= (1 - vignette * np.clip(d, 0, 1) ** 2.4)[..., None]
    if sat != 1:
        g = (a @ [0.2126, 0.7152, 0.0722])[..., None]
        a = np.clip(g + (a - g) * sat, 0, None)
    g = np.random.default_rng(1).normal(0, 1, (h, w, 1))
    a = np.clip(a * (1 + grain * 2.2 * g) + grain * 0.02 * g, 0, None)
    b = bpy.data.images.new('out', w, h, float_buffer=True)
    b.pixels.foreach_set(np.concatenate([a, np.ones((h, w, 1))], 2).astype('f4').ravel())
    b.update()
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_depth = '8'
    s.render.image_settings.color_mode = 'RGB'
    b.save_render(out + '.png', scene=s)
