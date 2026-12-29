import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE)
# 풍경 장면 공통 — Blender(Cycles)로 직접 만든 것만 쓴다. 바깥 그림·모형 없음
import bpy, sys, os, math, time
import numpy as np
from mathutils import Vector

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.render.threads_mode = 'AUTO'
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'None'
    return s

def setup(s, w, h, spp, bounces=6, denoise=True):
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    c = s.cycles
    c.samples = spp; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.01
    c.max_bounces = bounces; c.diffuse_bounces = min(4, bounces); c.glossy_bounces = min(4, bounces); c.transmission_bounces = bounces; c.volume_bounces = 1; c.transparent_max_bounces = 24
    c.caustics_reflective = False; c.caustics_refractive = False
    c.sample_clamp_indirect = 6
    c.use_denoising = denoise
    if denoise:
        c.denoiser = 'OPENIMAGEDENOISE'
        try: c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
        except Exception as e: print(e)
    s.render.use_persistent_data = False

def camera(s, loc, look, lens=35, fstop=None, focus=None, shift_y=0):
    d = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', d); s.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    d.lens = lens; d.sensor_width = 36; d.shift_y = shift_y; d.clip_end = 100000; d.clip_start = 0.01
    if fstop:
        d.dof.use_dof = True; d.dof.aperture_fstop = fstop; d.dof.focus_distance = focus
    s.camera = o
    return o

def grid_mesh(name, X, Y, Z, smooth=True):
    n, m = Z.shape
    me = bpy.data.meshes.new(name)
    co = np.stack([X, Y, Z], -1).reshape(-1, 3).astype(np.float32)
    i = np.arange(n * m).reshape(n, m)
    f = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4).astype(np.int32)
    me.vertices.add(len(co)); me.vertices.foreach_set('co', co.ravel())
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, 4, dtype=np.int32))
    if smooth: me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    me.update(); me.validate()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o

def attr(o, name, a):
    at = o.data.attributes.new(name, 'FLOAT', 'POINT'); at.data.foreach_set('value', np.asarray(a, np.float32).ravel())

class N:
    """노드 짧게 쓰기: n('ShaderNodeX', 입력이름=값 또는 소켓, _속성=값)"""
    def __init__(self, tree): self.t = tree; tree.nodes.clear()
    def __call__(self, kind, **kw):
        nd = self.t.nodes.new(kind)
        for k, v in kw.items():
            if k.startswith('_'): setattr(nd, k[1:], v)
        for k, v in kw.items():
            if k.startswith('_'): continue
            key = int(k[1:]) if k[0] == 'i' and k[1:].isdigit() else k.replace('__', ' ')
            sock = nd.inputs[key]
            if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, sock)
            elif isinstance(v, bpy.types.Node): self.t.links.new(v.outputs[0], sock)
            else: sock.default_value = v
        return nd
    def link(self, a, b): self.t.links.new(a, b)
    def math(self, op, a, b=0.5, c=0.5, clamp=False): return self('ShaderNodeMath', _operation=op, _use_clamp=clamp, i0=a, i1=b, i2=c).outputs[0]
    def ramp(self, fac, stops, interp='LINEAR'):
        nd = self('ShaderNodeValToRGB', Fac=fac); r = nd.color_ramp; r.interpolation = interp
        while len(r.elements) > 1: r.elements.remove(r.elements[-1])
        for i, (p, c) in enumerate(stops):
            e = r.elements[0] if i == 0 else r.elements.new(p)
            e.position = p; e.color = (*c, 1) if len(c) == 3 else c
        return nd

def material(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    return m, N(m.node_tree)

def world(s):
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    return w, N(w.node_tree)

def fbm(h, w, slope, rng, sx=1.0, sy=1.0):
    fy = np.fft.fftfreq(h)[:, None] * h * sy; fx = np.fft.rfftfreq(w)[None] * w * sx
    f = np.sqrt(fx * fx + fy * fy); f[0, 0] = 1e9
    x = np.fft.irfft2(np.fft.rfft2(rng.normal(size=(h, w))) / f ** slope, (h, w))
    return ((x - x.mean()) / x.std()).astype(np.float32)

def render(s, path, exr=False):
    t = time.time()
    s.render.filepath = path
    f = s.render.image_settings
    if exr: f.file_format = 'OPEN_EXR'; f.color_depth = '16'
    else: f.file_format = 'JPEG' if path.endswith('.jpg') else 'PNG'; f.quality = 92
    bpy.ops.render.render(write_still=True)
    print('render', path, round(time.time() - t, 1), 's')

def args():
    a = sys.argv[1:]
    w = int(a[0]) if a else 480; spp = int(a[1]) if len(a) > 1 else 16; out = a[2] if len(a) > 2 else WORK + '/x.png'
    return w, round(w / 1.5), spp, out

def render_exr(s, path, position=True):
    """선형 HDR + 위치 값을 함께 저장. 돌려주는 값: rgb(H,W,3), pos(H,W,3) 또는 None, alpha"""
    import OpenEXR
    vl = s.view_layers[0]
    vl.use_pass_position = position
    f = s.render.image_settings
    if hasattr(f, 'media_type'): f.media_type = 'MULTI_LAYER_IMAGE'
    f.file_format = 'OPEN_EXR_MULTILAYER'; f.color_depth = '32'
    n = int(os.environ.get('BANDS', 0))
    if n: return _bands(s, path, n, position)
    t = time.time(); s.render.filepath = path
    if not (os.environ.get('REUSE') and os.path.exists(path)): bpy.ops.render.render(write_still=True)  # REUSE=1이면 그려 둔 것으로 마무리만
    ch = {k: v.pixels for part in OpenEXR.File(path).parts for k, v in part.channels.items()}
    def pick(tag, comps):
        ks = {k: v for k, v in ch.items() if tag in k}
        for k, v in ks.items():
            if v.ndim == 3 and v.shape[2] >= len(comps): return v[..., :len(comps)]
        out = []
        for c in comps:
            m = [v for k, v in ks.items() if k.split('.')[-1].upper() == c]
            if not m: return None
            out.append(m[0])
        return np.stack(out, -1)
    rgb = pick('Combined', 'RGB'); pos = pick('Position', 'XYZ') if position else None
    a = [v for k, v in ch.items() if 'Combined' in k and k.endswith('.A')]
    a = a or [v[..., 3] for k, v in ch.items() if 'Combined' in k and v.ndim == 3 and v.shape[2] == 4]
    print('render', os.path.basename(path), round(time.time()-t, 1), 's', list(ch)[:3])
    return rgb, pos, (a[0] if a else None)

def _bands(s, path, n, position, lap=48):
    """BANDS=n이면 가로 띠 n개로 나눠 그린다. 다 그린 띠는 파일로 남아, 도중에 꺼져도 다음 띠부터 이어 간다. 겹친 곳은 서서히 섞는다"""
    os.environ.pop('BANDS'); keep = os.environ.get('REUSE'); os.environ['REUSE'] = '1'
    r = s.render; W, H = r.resolution_x, r.resolution_y; r.use_border = r.use_crop_to_border = True; r.use_persistent_data = True
    r.border_min_x, r.border_max_x = 0, 1
    rgb = np.zeros((H, W, 3), np.float32); wt = np.zeros((H, 1, 1), np.float32); pos = np.zeros((H, W, 3), np.float32) if position else None; al = np.zeros((H, W), np.float32)
    for i in range(n):
        a, b = H*i//n, H*(i+1)//n; y0, y1 = max(a-lap, 0), min(b+lap, H)
        r.border_max_y, r.border_min_y = (H-y0+.25)/H if y0 else 1, (H-y1+.25)/H if y1 < H else 0
        part = '%s.b%d-%d.exr' % (path, n, i); tmp = part+'.part.exr'
        if not os.path.exists(part): os.path.exists(tmp) and os.remove(tmp); render_exr(s, tmp, position); os.rename(tmp, part)
        c, p, k = render_exr(s, part, position); assert c.shape[0] == y1-y0, (c.shape, y0, y1)
        y = np.arange(y0, y1); w = np.clip((y-y0+1)/(2*lap) if y0 else np.ones(len(y)), 0, 1)*np.clip((y1-y)/(2*lap) if y1 < H else np.ones(len(y)), 0, 1)
        rgb[y0:y1] += c*w[:, None, None]; wt[y0:y1, 0, 0] += w; al[a:b] = k[a-y0:b-y0] if k is not None else 1
        if position: pos[a:b] = p[a-y0:b-y0]
    if keep is None: os.environ.pop('REUSE')
    return rgb/wt, pos, al

def polar_mesh(name, cx, cy, heading, half, r0, r1, nr, nin, nout, height):
    """카메라를 가운데 둔 원판 땅: 가까울수록 촘촘하고 화면 안 각도에 칸을 몰아준다. heading은 라디안(+y가 0, 시계 방향)"""
    r = r0*(r1/r0)**np.linspace(0, 1, nr)
    tin = np.linspace(-half, half, nin); tout = np.linspace(half, 2*math.pi-half, nout+2)[1:-1]
    th = np.concatenate([tin, tout]) + heading
    R, T = np.meshgrid(r, th, indexing='ij'); X = cx + R*np.sin(T); Y = cy + R*np.cos(T)
    Z = height(X, Y); n, m = Z.shape
    me = bpy.data.meshes.new(name); co = np.stack([X, Y, Z], -1).reshape(-1, 3).astype(np.float32)
    i = np.arange(n*m).reshape(n, m); j = np.roll(i, -1, 1)
    f = np.stack([i[:-1], i[1:], j[1:], j[:-1]], -1).reshape(-1, 4).astype(np.int32)
    me.vertices.add(len(co)); me.vertices.foreach_set('co', co.ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, 4, dtype=np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o, X, Y, Z

class Noise:
    """되풀이되는 부드러운 잡음을 아무 점에서나 읽는다(한 바퀴 = size 미터)"""
    def __init__(self, slope, seed, size, n=1024, lo=0, hi=1e9):
        rng = np.random.default_rng(seed); f = np.sqrt(np.fft.fftfreq(n)[:, None]**2 + np.fft.rfftfreq(n)[None]**2)*n; f[0, 0] = 1e9
        a = np.where((f >= lo) & (f <= hi), f**-slope, 0); x = np.fft.irfft2(np.fft.rfft2(rng.normal(size=(n, n)))*a, (n, n)); self.f = ((x-x.mean())/x.std()).astype(np.float32); self.s = size; self.n = n
        from scipy.ndimage import spline_filter
        self.c = spline_filter(self.f, order=3, mode='grid-wrap', output=np.float32)
    def __call__(self, X, Y):
        from scipy.ndimage import map_coordinates
        return map_coordinates(self.c, [np.asarray(Y)/self.s*self.n, np.asarray(X)/self.s*self.n], order=3, mode='grid-wrap', prefilter=False, output=np.float32)

def cam_rays(s, W, H):
    """화면 칸마다 카메라에서 나가는 방향(단위 벡터) — 하늘에 구름·별을 그릴 때 쓴다"""
    c = s.camera; bpy.context.view_layer.update(); M = np.array(c.matrix_world)[:3, :3]
    d = c.data; f = d.lens/d.sensor_width*max(W, H)
    x = (np.arange(W)+.5-W/2)/f + d.shift_x*max(W, H)/f; y = -(np.arange(H)+.5-H/2)/f + d.shift_y*max(W, H)/f
    X, Y = np.meshgrid(x, y); D = np.stack([X, Y, -np.ones_like(X)], -1); D /= np.linalg.norm(D, axis=-1, keepdims=True)
    return (D @ M.T).astype(np.float32)

def capsules(name, bones, voxel=.012, smooth=6):
    """뼈마디(시작점, 끝점, 시작 굵기, 끝 굵기)를 이어 붙인 작은 사람·새 같은 것"""
    import bmesh
    bm = bmesh.new()
    for a, b, ra, rb in bones:
        a, b = Vector(a), Vector(b); L = max((b-a).length, 1e-4); q = (b-a).to_track_quat('Z', 'Y')
        r = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=1.0)
        for v in r['verts']:
            z = v.co.z; t = (z > 0); rr = rb if t else ra
            v.co = a + q @ Vector((v.co.x*rr, v.co.y*rr, (L if t else 0) + z*rr))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = voxel; r.use_smooth_shade = True
    sm = o.modifiers.new('s', 'SMOOTH'); sm.iterations = smooth; sm.factor = .5
    return o

def walker(loc, heading, h=1.75, coat=(.12, .035, .02)):
    """모래 위를 걷는 사람 하나(멀리서 보는 크기)"""
    B = [((0, 0, .92), (0, .03, 1.38), .135, .165), ((0, .03, 1.36), (0, .05, 1.52), .10, .06), ((0, .06, 1.62), (0, .075, 1.70), .095, .09),
         ((.09, 0, .92), (.10, .20, .50), .085, .062), ((.10, .20, .50), (.10, .24, .09), .06, .045), ((.10, .22, .05), (.10, .40, .045), .045, .035),
         ((-.09, 0, .92), (-.10, -.05, .50), .085, .062), ((-.10, -.05, .50), (-.10, -.36, .16), .06, .045), ((-.10, -.38, .12), (-.10, -.26, .03), .042, .035),
         ((.19, .03, 1.36), (.26, -.12, 1.10), .055, .045), ((.26, -.12, 1.10), (.24, -.02, .88), .043, .036),
         ((-.19, .03, 1.36), (-.26, .16, 1.12), .055, .045), ((-.26, .16, 1.12), (-.20, .34, 1.02), .043, .036),
         ((0, -.17, 1.02), (0, -.16, 1.36), .115, .11)]
    o = capsules('walker', B); k = h/1.78; o.scale = (k, k, k); o.location = loc; o.rotation_euler = (0, 0, -heading)
    m, n = material('coat'); z = n('ShaderNodeSeparateXYZ', Vector=n('ShaderNodeTexCoord').outputs[3]).outputs[2]
    c = n.ramp(n.math('DIVIDE', z, 1.8), [(0, (.035, .03, .03)), (.5, (.04, .035, .035)), (.52, coat), (.86, coat), (.88, (.05, .035, .03))], 'CONSTANT')
    n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfPrincipled', Roughness=.8, i0=c.outputs[0])); o.data.materials.append(m)
    return o

def cirrus(D, seed=3, scale=1.0, ang=.5, stretch=5.0, cover=.35, soft=.9, far=9.0):
    """높은 하늘의 얇은 새털구름(0~1). D는 화면 칸마다의 방향"""
    z = np.maximum(D[..., 2], .012); k = np.minimum(1/z, 70)*scale; x = D[..., 0]*k; y = D[..., 1]*k
    c, s = math.cos(ang), math.sin(ang); u = x*c+y*s; v = -x*s+y*c
    W1 = Noise(2.0, seed, 14); W2 = Noise(1.75, seed+1, 9); W3 = Noise(1.6, seed+2, 3.1)
    wu, wv = W1(u*.6, v*.6)*.9, W1(u*.6+5, v*.6+9)*.45
    a = W2((u+wu)/stretch, v+wv)*.75 + W3((u+wu)/stretch*1.6, v+wv*1.4)*.38 + W1(u*.5+3, v*.5)*.55
    d = np.clip((a-(1-cover*2))/soft, 0, 1); d = d*d*(3-2*d)
    return (d*np.clip((D[..., 2]-.01)/.09, 0, 1)).astype(np.float32)
