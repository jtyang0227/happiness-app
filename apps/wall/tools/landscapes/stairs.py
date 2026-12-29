"""나선 계단 — 꼭대기 난간에서 내려다본 타원 계단통. 창으로 든 햇빛이 층마다 디딤판에 떨어진다."""
import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE)
from common import *; import post
W_, H_, spp, out, tall = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4], len(sys.argv) > 5 and sys.argv[5] == 'tall'
E = lambda k, v: float(os.environ.get(k, v))
s = reset(); setup(s, W_, H_, spp, 10); s.cycles.diffuse_bounces = 7
A_, B_, WD = 1.62, 1.02, 1.32          # 가운데 빈 곳의 긴 쪽·짧은 쪽 반지름, 계단 폭
NS, RISE, TURNS = 40, .158, E('TURNS', 4.35)
M = int(NS*TURNS); TH = NS*RISE; TOP = M*RISE
g = np.linspace(0, 2*np.pi, 4001); w0 = .62
def base(th, d):
    nx, ny = B_*np.cos(th), A_*np.sin(th); k = 1/np.hypot(nx, ny)
    return A_*np.cos(th)+nx*k*d, B_*np.sin(th)+ny*k*d
gx, gy = base(g, w0); arc = np.r_[0, np.cumsum(np.hypot(np.diff(gx), np.diff(gy)))]; arc /= arc[-1]
def th(t): f = np.asarray(t, float)/NS; k = np.floor(f); return np.interp(f-k, arc, g) + 2*np.pi*k
def P(t, d): return base(th(t), d)
zs = lambda t: (np.asarray(t, float)+.5)*RISE     # 디딤판 코를 이은 비탈

def sweep(name, t, prof, smooth=False, closed=True):
    """prof: (안쪽에서의 거리, 비탈에서의 높이) 점들을 계단을 따라 민다"""
    pr = np.array(prof + ([prof[0]] if closed else []), float); T, D = np.meshgrid(t, pr[:, 0], indexing='ij'); X, Y = P(T, D)
    return grid_mesh(name, X, Y, zs(T)+pr[:, 1][None], smooth)

# 디딤판·챌판
rows, F = [], []
for i in range(M):
    z0, z1, n = i*RISE, (i+1)*RISE, .11
    for t, z, f in [(i+.03, z0, -1), (i+.03, z1-.045, -1), (i-n, z1-.045, -.5), (i-n, z1-.007, 0), (i-n+.03, z1, .03), (i+.35, z1, .46), (i+.7, z1, .81), (i+1.03, z1, 1.14)]: rows.append((t, z)); F.append(f)
rows = np.array(rows); d = np.linspace(-.005, WD+.01, 12); T, D = np.meshgrid(rows[:, 0], d, indexing='ij'); X, Y = P(np.maximum(T, 0), D)
st = grid_mesh('steps', X, Y, np.repeat(rows[:, 1:2], len(d), 1), False)
attr(st, 'F', np.repeat(np.array(F)[:, None], len(d), 1)); attr(st, 'D', D/WD); attr(st, 'I', np.repeat(np.floor(rows[:, :1]+.2), len(d), 1))
m, n = material('stone'); f, dd, ii = (n('ShaderNodeAttribute', _attribute_name=k).outputs[2] for k in 'FDI'); geo = n('ShaderNodeNewGeometry').outputs[0]
chip = n('ShaderNodeTexVoronoi', Vector=geo, Scale=52); chip2 = n('ShaderNodeTexVoronoi', Vector=geo, Scale=120)
cc = n.ramp(n('ShaderNodeSeparateColor', i0=chip.outputs[1]).outputs[0], [(0, (.62, .55, .45)), (.45, (.74, .68, .58)), (.62, (.36, .30, .24)), (.72, (.80, .76, .68)), (.86, (.55, .33, .20)), (.93, (.16, .15, .14))], 'CONSTANT')
edge = n.math('LESS_THAN', chip.outputs[0], .52); terr = n('ShaderNodeMix', _data_type='RGBA', Factor=n.math('MULTIPLY', edge, .8), i6=(.70, .63, .53, 1), i7=cc.outputs[0])
wear = n.math('MULTIPLY', n('ShaderNodeTexNoise', Vector=geo, Scale=3.2, Detail=5).outputs[0], 1)
mid = n.ramp(dd, [(0, (.72, .70, .67)), (.12, (.9, .9, .89)), (.35, (1, 1, 1)), (.6, (1, 1, 1)), (.9, (.88, .87, .85)), (1, (.62, .60, .57))])
t1 = n('ShaderNodeMix', _data_type='RGBA', _blend_type='MULTIPLY', Factor=1.0, i6=terr.outputs[2], i7=mid.outputs[0])
bk = n.ramp(f, [(0, (1, 1, 1)), (.78, (1, 1, 1)), (1.0, (.70, .67, .63))]); t2 = n('ShaderNodeMix', _data_type='RGBA', _blend_type='MULTIPLY', Factor=1.0, i6=t1.outputs[2], i7=bk.outputs[0])
strip = n.math('MULTIPLY', n.math('GREATER_THAN', f, .055), n.math('LESS_THAN', f, .135)); t3 = n('ShaderNodeMix', _data_type='RGBA', Factor=strip, i6=t2.outputs[2], i7=(.045, .040, .036, 1))
isr = n.math('LESS_THAN', f, -.2); paint = n('ShaderNodeMix', _data_type='RGBA', Factor=isr, i6=t3.outputs[2], i7=(.80, .77, .70, 1))
ro = n.math('ADD', n.math('MULTIPLY', wear, .35), .22); bs = n('ShaderNodeBsdfPrincipled', Roughness=ro); n.link(paint.outputs[2], bs.inputs['Base Color'])
bp = n('ShaderNodeBump', Strength=.12, Distance=.004, Height=n('ShaderNodeTexNoise', Vector=geo, Scale=14, Detail=6).outputs[0]); n.link(bp.outputs[0], bs.inputs['Normal'])
n('ShaderNodeOutputMaterial', Surface=bs); st.data.materials.append(m)

def flat(name, col, rough=.6, noise=.05, scale=2.0, metal=0.0, bump=.0):
    m, n = material(name); q = n('ShaderNodeNewGeometry').outputs[0]; k = n('ShaderNodeTexNoise', Vector=q, Scale=scale, Detail=6).outputs[0]
    c = n.ramp(k, [(.3, tuple(x*(1-noise) for x in col)), (.7, tuple(min(1, x*(1+noise)) for x in col))]); b = n('ShaderNodeBsdfPrincipled', Roughness=rough, Metallic=metal); n.link(c.outputs[0], b.inputs['Base Color'])
    if bump: n.link(n('ShaderNodeBump', Strength=bump, Distance=.01, Height=n('ShaderNodeTexNoise', Vector=q, Scale=scale*9, Detail=7).outputs[0]).outputs[0], b.inputs['Normal'])
    n('ShaderNodeOutputMaterial', Surface=b); return m
white, iron, oak = flat('white', (.80, .765, .69), .5, .035, 1.4, 0, .10), flat('iron', (.018, .017, .017), .38, .2, 20), None
ts = np.linspace(0, M-.02, M*4)
o = sweep('string', ts, [(-.05, -.36), (-.05, .02), (-.035, .045), (.02, .045), (.035, .02), (.035, -.36)]); o.data.materials.append(white)
o = sweep('lip', ts, [(-.066, -.05), (-.066, -.02), (-.045, -.012), (-.045, -.058)]); o.data.materials.append(white)
o = sweep('soffit', ts, [(0, -.30), (WD+.02, -.30)], closed=False); o.data.materials.append(white)
# 난간: 가는 쇠창살, 위아래 가로대, 손때 묻은 호두나무 손잡이
def rods(name, t, d, z0, z1, r, sides=8):
    a = np.linspace(0, 2*np.pi, sides, endpoint=False); x, y = P(t, d); z = zs(t); n_ = len(t); V = []; Fc = []
    for h in (z0, z1): V.append(np.stack([x[:, None]+np.cos(a)*r, y[:, None]+np.sin(a)*r, np.repeat((z+h)[:, None], sides, 1)], -1))
    V = np.stack(V, 1).reshape(-1, 3); b = np.arange(n_)[:, None]*sides*2; k = np.arange(sides); q = np.stack([b+k, b+(k+1) % sides, b+sides+(k+1) % sides, b+sides+k], -1).reshape(-1, 4)
    me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], q.tolist()); me.polygons.foreach_set('use_smooth', np.ones(len(q), bool)); me.update(); o = bpy.data.objects.new(name, me); s.collection.objects.link(o); return o
tb = np.arange(.25, M-.1, .5); rods('bars', tb, .0, .04, .90, .0075).data.materials.append(iron)
rods('knots', tb[::2], .0, .47, .515, .017, 10).data.materials.append(iron); rods('posts', np.arange(5, M, 10.)+.0, .0, .04, .93, .017, 10).data.materials.append(iron)
for z in (.13, .80): o = sweep('rail%d' % (z*100), ts, [(-.007, z-.007), (.007, z-.007), (.007, z+.007), (-.007, z+.007)]); o.data.materials.append(iron)
a = np.linspace(0, 2*np.pi, 14, endpoint=False); o = sweep('hand', ts, [(float(np.cos(q)*.033), float(.93+np.sin(q)*.023)) for q in a], True)
m, n = material('walnut'); q = n('ShaderNodeNewGeometry').outputs[0]; wv = n('ShaderNodeTexNoise', Vector=n('ShaderNodeMapping', Vector=q, Scale=(3, 3, 26)).outputs[0], Scale=5, Detail=8)
b = n('ShaderNodeBsdfPrincipled', Roughness=.26, Coat__Weight=.5, Coat__Roughness=.16); n.link(n.ramp(wv.outputs[0], [(.3, (.075, .030, .013)), (.55, (.17, .072, .030)), (.75, (.26, .125, .055))]).outputs[0], b.inputs['Base Color']); n('ShaderNodeOutputMaterial', Surface=b); o.data.materials.append(m); oak = m
o = sweep('wallrail', ts, [(float(WD-.075+np.cos(q)*.021), float(.90+np.sin(q)*.021)) for q in a], True); o.data.materials.append(oak)
o = sweep('skirt', ts, [(WD-.022, -.25), (WD-.022, .15), (WD-.012, .165), (WD+.01, .165)], closed=False); o.data.materials.append(oak)

# 벽: 아래는 옅은 쑥색, 위는 크림색. 계단을 따라 난 긴 창
SIDE = [(E('W1', 3), E('WW', 1.25)), (E('W2', 23), E('WW', 1.25))]; WH, SILL = E('WH', 2.7), E('SILL', .55)
nt, nz = NS*14, int((TOP+9)/.05); tt = np.linspace(0, NS, nt+1); zz = np.linspace(-.4, TOP+8.6, nz+1); wa = np.interp(tt/NS, arc, g); wx, wy = base(wa, WD); step_ = np.hypot(np.gradient(wx), np.gradient(wy)); al = np.r_[0, np.cumsum(np.hypot(np.diff(wx), np.diff(wy)))]
wins = []
for tc, ww in SIDE:
    ac = np.interp(tc, tt, al)
    for k in range(-1, int(TURNS)+3):
        zb = float(zs(tc+NS*k))+SILL
        if zb < .3 or zb+WH > TOP+8.3: continue
        wins.append((ac-ww/2, ac+ww/2, zb, zb+WH))
T, Z = np.meshgrid(np.arange(nt+1), zz, indexing='ij'); X, Y = wx[T], wy[T]
wall = grid_mesh('wall', X, Y, Z); ca = (al[:-1]+al[1:])/2; cz = (zz[:-1]+zz[1:])/2; kill = np.zeros((nt, nz), bool)
for a0, a1, z0, z1 in wins: kill |= ((ca > a0) & (ca < a1))[:, None] & ((cz > z0) & (cz < z1))[None]
import bmesh
bm = bmesh.new(); bm.from_mesh(wall.data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.flatnonzero(kill.ravel())], context='FACES_ONLY'); bm.to_mesh(wall.data); bm.free()
S_ = np.mod(Z-zs(tt)[:, None], TH); S_ = np.where(Z-zs(tt)[:, None] > TOP, 3, S_); attr(wall, 'S', S_)
m, n = material('wall'); sv = n('ShaderNodeAttribute', _attribute_name='S').outputs[2]; q = n('ShaderNodeNewGeometry').outputs[0]
pn = n('ShaderNodeTexNoise', Vector=q, Scale=.9, Detail=7).outputs[0]; low = n.ramp(pn, [(.3, (.235, .315, .265)), (.7, (.285, .37, .31))]); up = n.ramp(pn, [(.3, (.76, .70, .59)), (.7, (.83, .78, .68))])
c1 = n('ShaderNodeMix', _data_type='RGBA', Factor=n.math('LESS_THAN', sv, 1.28), i6=up.outputs[0], i7=low.outputs[0]); ln = n.math('MULTIPLY', n.math('GREATER_THAN', sv, 1.28), n.math('LESS_THAN', sv, 1.325)); c2 = n('ShaderNodeMix', _data_type='RGBA', Factor=ln, i6=c1.outputs[2], i7=(.12, .055, .028, 1))
b = n('ShaderNodeBsdfPrincipled', Roughness=.62); n.link(c2.outputs[2], b.inputs['Base Color']); n.link(n('ShaderNodeBump', Strength=.16, Distance=.008, Height=n('ShaderNodeTexNoise', Vector=q, Scale=16, Detail=8).outputs[0]).outputs[0], b.inputs['Normal']); n('ShaderNodeOutputMaterial', Surface=b); wall.data.materials.append(m)
# 창틀과 창밖의 빛
frame = flat('frame', (.74, .71, .64), .4, .02)
def box(name, c, ex, ey, ez, sx, sy, sz, mat):
    v = [Vector(c)+ex*(i*sx/2)+ey*(j*sy/2)+ez*(k*sz/2) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(x) for x in v], [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); me.update(); o = bpy.data.objects.new(name, me); s.collection.objects.link(o); o.data.materials.append(mat); return o
SKY = E('SKY', 18)
out_, n = material('out'); gz = n('ShaderNodeSeparateXYZ', Vector=n('ShaderNodeTexCoord').outputs[0]).outputs[2]; q = n('ShaderNodeNewGeometry').outputs[0]
lf = n('ShaderNodeTexNoise', Vector=q, Scale=2.6, Detail=9, Roughness=.62).outputs[0]; tr = n.ramp(n.math('SUBTRACT', n.math('MULTIPLY', lf, 1.5), gz), [(.12, (0, 0, 0)), (.30, (1, 1, 1))]).outputs[0]
gc = n.ramp(lf, [(.35, (.16, .26, .08)), (.62, (.62, .78, .30))]).outputs[0]; sc = n.ramp(gz, [(.2, (.90, .95, 1)), (.95, (.52, .74, 1))]).outputs[0]
mx = n('ShaderNodeMixRGB', Fac=tr, Color1=sc, Color2=gc).outputs[0]; n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeEmission', Color=mx, Strength=E('OUT', 2.6)))
for i, (a0, a1, z0, z1) in enumerate(wins):
    ac = (a0+a1)/2; tc = np.interp(ac, al, tt); an = np.interp(tc/NS, arc, g); x, y = base(an, WD); x2, y2 = base(an, WD+1); nx = Vector((x2-x, y2-y, 0)).normalized(); tx = Vector((-nx.y, nx.x, 0)); up_ = Vector((0, 0, 1)); ww, hh = a1-a0, z1-z0; c = Vector((float(x), float(y), (z0+z1)/2)); dp = .34
    for sg in (-1, 1):
        box('jamb', c+nx*(dp/2-.03)+tx*sg*(ww/2+.03), tx, nx, up_, .07, dp+.08, hh+.12, frame); box('sill', c+nx*(dp/2-.045*(sg < 0))+up_*sg*(hh/2+.03), tx, nx, up_, ww+.12, dp+.08+.09*(sg < 0), .07, frame)
        box('stile', c+nx*.26+tx*sg*(ww/2-.025), tx, nx, up_, .055, .05, hh, frame)
    box('mull', c+nx*.26, tx, nx, up_, .045, .05, hh, frame)
    for k in range(5): box('bar', c+nx*.26+up_*(hh*(k/4-.5)), tx, nx, up_, ww, .04, .045 if k in (0, 4) else .028, frame)
    sk = box('out', c+nx*.62, tx, nx, up_, ww*2.2, .01, hh*1.8, out_); sk.visible_shadow = sk.visible_diffuse = sk.visible_glossy = False
    L = bpy.data.lights.new('win', 'AREA'); L.shape = 'RECTANGLE'; L.size, L.size_y = ww, hh; L.energy = SKY; L.color = (.70, .84, 1.0); lo = bpy.data.objects.new('win', L); s.collection.objects.link(lo); lo.location = c+nx*.46; lo.rotation_euler = (-nx).to_track_quat('-Z', 'Y').to_euler(); lo.visible_shadow = False if hasattr(lo, 'visible_shadow') else True
# 햇빛
EL, AZ = E('EL', 40), E('AZ', 70); L = bpy.data.lights.new('sun', 'SUN'); L.energy = E('SUN', 34); L.angle = math.radians(.6); L.color = (1, .80, .56); lo = bpy.data.objects.new('sun', L); s.collection.objects.link(lo)
sd = Vector((math.cos(math.radians(AZ))*math.cos(math.radians(EL)), math.sin(math.radians(AZ))*math.cos(math.radians(EL)), math.sin(math.radians(EL)))); lo.rotation_euler = sd.to_track_quat('Z', 'Y').to_euler()
box('roof', (0, 0, TOP+8.7), Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)), 6.6, 5.4, .1, white)
L = bpy.data.lights.new('sky', 'AREA'); L.shape = 'ELLIPSE'; L.size, L.size_y = 4.6, 3.4; L.energy = E('TOPL', 90); L.color = (.80, .90, 1.0); lo = bpy.data.objects.new('sky', L); s.collection.objects.link(lo); lo.location = (0, 0, TOP+8)
# 바닥: 흰 돌·검은 돌, 문으로 든 따뜻한 빛
X, Y = np.meshgrid(np.linspace(-6, 6, 9), np.linspace(-6, 6, 9), indexing='ij'); fl = grid_mesh('floor', X, Y, X*0); m, n = material('floor'); q = n('ShaderNodeNewGeometry').outputs[0]
ck = n('ShaderNodeTexChecker', Vector=n('ShaderNodeMapping', Vector=q, Rotation=(0, 0, .785)).outputs[0], Scale=2.6, Color1=(.70, .65, .56, 1), Color2=(.05, .045, .042, 1)); b = n('ShaderNodeBsdfPrincipled', Roughness=.2); n.link(ck.outputs[0], b.inputs['Base Color']); n('ShaderNodeOutputMaterial', Surface=b); fl.data.materials.append(m)
L = bpy.data.lights.new('door', 'AREA'); L.shape = 'RECTANGLE'; L.size, L.size_y = 1.1, 2.0; L.energy = E('DOOR', 230); L.color = (1, .62, .30); lo = bpy.data.objects.new('door', L); s.collection.objects.link(lo); lo.location = (-2.5, -.5, 1.2); lo.rotation_euler = Vector((1, .25, -.15)).to_track_quat('-Z', 'Y').to_euler()
# 벽등: 층마다 하나
for k in range(int(TURNS)+1):
    t = 20.5+NS*k
    if t > M-6: break
    x, y = P(t, WD-.16); z = float(zs(t))+1.95; bpy.ops.mesh.primitive_uv_sphere_add(radius=.085, location=(float(x), float(y), z), segments=24, ring_count=16); o = bpy.context.object; mm, n = material('lamp'); n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeEmission', Color=(1, .60, .28, 1), Strength=E('LAMP', 60))); o.data.materials.append(mm)
# 내려가는 사람
tp = M-NS*E('WHO', .70); x, y = P(tp, .52); x2, y2 = P(tp-.6, .52); hd = math.atan2(float(x2-x), float(y2-y))
from common import capsules
B = [((0, 0, .90), (0, .02, 1.36), .15, .15), ((-.13, .02, 1.36), (.13, .02, 1.36), .085, .085), ((0, .04, 1.40), (0, .05, 1.56), .06, .055), ((0, .06, 1.62), (0, .07, 1.68), .10, .10),
     ((.07, .02, .92), (.08, .16, .48), .08, .06), ((.08, .16, .48), (.08, .15, .07), .055, .045), ((.08, .14, .05), (.08, .30, .04), .042, .034),
     ((-.07, 0, .92), (-.08, -.02, .52), .08, .06), ((-.08, -.02, .52), (-.08, -.12, .22), .055, .045), ((-.08, -.13, .20), (-.08, .01, .17), .042, .034),
     ((.21, .02, 1.34), (.27, .06, 1.10), .055, .045), ((.27, .06, 1.10), (.30, .24, 1.00), .042, .034), ((-.21, .02, 1.34), (-.25, -.05, 1.08), .055, .045), ((-.25, -.05, 1.08), (-.22, .04, .88), .042, .034)]
wk = capsules('walker', B, .01); wk.location = (float(x), float(y), math.floor(tp+1)*RISE); wk.rotation_euler = (0, 0, -hd)
m, n = material('coat'); wz = n('ShaderNodeSeparateXYZ', Vector=n('ShaderNodeTexCoord').outputs[3]).outputs[2]; cc = n.ramp(n.math('DIVIDE', wz, 1.8), [(0, (.03, .03, .04)), (.40, (.42, .028, .018)), (.84, (.30, .17, .10))], 'CONSTANT')
oc = n('ShaderNodeTexCoord').outputs[3]; fo = n('ShaderNodeTexNoise', Vector=n('ShaderNodeMapping', Vector=oc, Scale=(1, 1, .35)).outputs[0], Scale=11, Detail=5, Distortion=.8).outputs[0]; wo = n('ShaderNodeTexNoise', Vector=oc, Scale=260, Detail=2).outputs[0]
hs = n('ShaderNodeHueSaturation', Value=n('ShaderNodeMapRange', Value=fo, i1=.3, i2=.7, i3=.55, i4=1.25).outputs[0], Color=cc.outputs[0]).outputs[0]
n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfPrincipled', Roughness=.85, i0=hs, Normal=n('ShaderNodeBump', Strength=.55, Distance=.02, Height=n.math('ADD', fo, n.math('MULTIPLY', wo, .08))).outputs[0])); wk.data.materials.append(m)
m, n = material('straw'); oc = n('ShaderNodeTexCoord').outputs[3]; wv = n('ShaderNodeTexWave', _wave_type='RINGS', _rings_direction='Z', Vector=oc, Scale=26, Distortion=.6, Detail=3).outputs[1]; an_ = n('ShaderNodeTexNoise', Vector=oc, Scale=120, Detail=3).outputs[0]
st = n.ramp(n.math('ADD', n.math('MULTIPLY', wv, .7), n.math('MULTIPLY', an_, .5)), [(.2, (.40, .27, .12)), (.8, (.80, .62, .36))]).outputs[0]; n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfPrincipled', Roughness=.75, i0=st, Normal=n('ShaderNodeBump', Strength=.5, Distance=.004, Height=wv).outputs[0]))
rb, n = material('ribbon'); n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfPrincipled', Roughness=.5, i0=(.02, .02, .03, 1)))
for r, h0, dz, m in ((.165, .010, 1.70, m), (.100, .035, 1.722, rb), (.095, .10, 1.75, m)):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h0, vertices=48); o = bpy.context.object; o.location = wk.location+Vector((math.sin(hd)*.065, math.cos(hd)*.065, dz)); o.rotation_euler = (.12, .05, 0); o.data.materials.append(m)
cz_ = TOP+E('EYE', 1.25); c = camera(s, (E('CX', -.2), E('CY', 0), cz_), (E('TX', -.02), E('TY', .02), 0), lens=E('LENS', 16) if not tall else E('LENS', 16), fstop=5.6, focus=8)
from mathutils import Matrix
fw = (Vector((E('TX', -.02), E('TY', .02), 0))-c.location).normalized(); ro_ = math.radians(E('ROLL', -30)+(90 if tall else 0)); u0 = Vector((math.sin(ro_), math.cos(ro_), 0)); rt = fw.cross(u0).normalized(); uu = rt.cross(fw)
c.rotation_euler = Matrix((rt, uu, -fw)).transposed().to_euler()
if os.environ.get('BLEND'): bpy.ops.wm.save_as_mainfile(filepath=out + '.blend')
rgb, P3, a = render_exr(s, out + '.exr'); np.savez(out + '.npz', rgb=rgb.astype(np.float16))
def done(rgb):
    rgb = post.bloom(rgb.astype(np.float32), .07); return post.agx(rgb, ev=E('EV', .2), slope=1.08, power=1.22, sat=1.12)
post.finish(done(rgb), out + '.jpg', grain=.005); post.finish(done(rgb), out + '.png', grain=.005)
