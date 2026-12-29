# 겨울밤 호수 — 눈 덮인 산, 오로라, 물가의 불 켜진 집. 사용: lake.py <너비> <높이> <샘플> <나갈 경로> [tall]
import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE)
from common import *; import post, trees, cabin as cb, aurora, lake_plan as lp, ridge_plan as rp
from numba import njit, prange
W, H, SPP, out = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]; TALL = 'tall' in sys.argv; t0 = time.time(); E = lambda k, d: float(os.environ.get(k, d))
Hm = rp.land(1); dxm = rp.SIZE/Hm.shape[0]; OX, OY, MH, BASE, VS = 5991.19, 13596.056, .248, 349.16, E('VS', .62)
EYE = np.array([0., 0., E('UP', 2.3)], np.float32); HD = 0. if not TALL else E('HD', .13); LENS = 24; PITCH = E('PI', .16 if not TALL else .20)
@njit(parallel=True, fastmath=True)
def mount(H, dx, X, Y, O):
    c, s = math.cos(MH), math.sin(MH)
    for k in prange(X.size):
        r = math.sqrt(X[k]**2+Y[k]**2); w = min(1., max(0., (r-880)/1000.)); w = w*w*(3-2*w); O[k] = max(0., lp.h_at(H, H.shape[0], dx, OX+s*Y[k]+c*X[k], OY+c*Y[k]-s*X[k])-BASE)*w
n1 = Noise(2.1, 5, 460., 1024, 2, 300); n2 = Noise(1.9, 9, 44., 1024, 2, 300); n3 = Noise(1.7, 3, 5.5, 1024, 2, 300)
HOUSE = np.array([17.6, 62.]); YAW = math.radians(-33); QB = np.array([11.6, 54.5]); QE = np.array([4.6, 51.2])
def shore(X, Y):
    """물가에서 뭍 쪽으로 몇 미터인지(물은 음수)"""
    r = np.hypot(X, Y); xr = np.interp(Y, [-20, 5, 14, 30, 46, 60, 76, 110, 190, 420, 900], [15, 12.5, 11.8, 12.6, 11.8, 10.6, 13, 30, 95, 330, 620]); yn = np.interp(X, [-60, -16, -9, -5, -1, 3, 8, 14], [16, 11, 9.4, 7.3, 4.6, 3.6, 4.4, 8]); xl = np.interp(Y, [-20, 10, 40, 120, 420, 900], [26, 30, 48, 120, 360, 640])
    yf = 872+58*np.sin(X/173+1)+24*np.sin(X/57)+10*np.sin(X/19); f = np.stack([yn-Y, X-xr, Y-yf, -X-xl]); k = np.clip(.02*r, .5, 14); m = f.max(0); m = m+k*np.log(np.exp((f-m)/k).sum(0)); return m+n2(X, Y)*np.clip(r/60, .12, 2.6)+n1(X, Y)*np.clip((r-90)/60, 0, 9)
def height(X, Y):
    X = np.asarray(X, np.float64); Y = np.asarray(Y, np.float64); s = shore(X, Y); p = np.maximum(s, 0); M = np.zeros(X.size, np.float32); mount(Hm, dxm, X.ravel(), Y.ravel(), M); r = np.hypot(X, Y)
    z = np.where(s > 0, .42*(1-np.exp(-p/.55))+.050*np.minimum(p, 40)+.022*np.clip(p-40, 0, 2500), s*.5)+M.reshape(X.shape)*VS*np.clip(p/60, 0, 1)
    z = z+np.clip(p/3, 0, 1)*(n2(X, Y)*.16+n3(X, Y)*.035*np.clip(1.4-r/90, 0, 1)+n1(X, Y)*np.clip(p/80, 0, 1)*4.5)
    q = HOUSE-np.array([math.sin(-YAW), math.cos(YAW)])*4.6; u = np.clip(((X-QB[0])*(q[0]-QB[0])+(Y-QB[1])*(q[1]-QB[1]))/((q-QB)**2).sum(), 0, 1); d = np.hypot(X-QB[0]-u*(q[0]-QB[0])+.5*np.sin(u*5), Y-QB[1]-u*(q[1]-QB[1])); z = z-np.clip(p/1.5, 0, 1)*.20*np.exp(-(d/.34)**2)*(1+.3*np.sin(Y*7))
    w = np.exp(-(np.maximum(np.hypot(X-HOUSE[0], Y-HOUSE[1])-6.2, 0)/3.5)**2); return z*(1-w)+(1.12+.02*n3(X, Y))*w
s = reset(); setup(s, W, H, SPP, 4); half = math.atan(18/LENS*(1 if W > H else W/H))+.10; cam = camera(s, EYE, EYE+np.array([math.sin(HD), math.cos(HD), PITCH]), lens=LENS)
o, X, Y, Z = polar_mesh('land', 0., 0., HD, half, 3., 15000., 1700, 1500, 160, height); print('land', Z.shape, 'peak', np.degrees(np.arctan2(Z, np.hypot(X, Y))).max().round(1), round(time.time()-t0, 1))
sm, n = material('snow'); g = n('ShaderNodeNewGeometry'); P = g.outputs['Position']; b1 = n('ShaderNodeTexNoise', Vector=P, Scale=5., Detail=6., Roughness=.6); n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfDiffuse', Color=(.80, .84, .90, 1), Normal=n('ShaderNodeBump', Strength=.35, Distance=.05, Height=b1.outputs[0])))
m, n = material('land'); g = n('ShaderNodeNewGeometry'); P = g.outputs['Position']; up = n('ShaderNodeSeparateXYZ', i0=g.outputs['Normal']).outputs[2]; r = n('ShaderNodeVectorMath', _operation='LENGTH', i0=P).outputs['Value']
big = n('ShaderNodeTexNoise', Vector=P, Scale=.012, Detail=9., Roughness=.62).outputs[0]; far = n.math('MULTIPLY', n.math('SUBTRACT', r, 900.), 1/900., clamp=True)
st = n.math('MULTIPLY', n.math('SUBTRACT', n.math('MULTIPLY_ADD', big, .62, E('RK', .36)), up), 5.5, clamp=True); st = n.math('MULTIPLY', st, far)                      # 가파른 곳은 바위
rk = n.ramp(n('ShaderNodeTexNoise', Vector=P, Scale=.05, Detail=8., Roughness=.7).outputs[0], [(.3, (.022, .024, .030)), (.7, (.085, .085, .092))]); col = n('ShaderNodeMix', _data_type='RGBA', i0=st, i6=(.80, .84, .90, 1), i7=rk)
fine = n('ShaderNodeTexNoise', Vector=P, Scale=3.2, Detail=5., Roughness=.6).outputs[0]; bf = n('ShaderNodeBump', Strength=.45, Distance=.06, Height=fine); bb = n('ShaderNodeBump', Strength=.75, Distance=16., Height=big, Normal=bf); nm = n('ShaderNodeMix', _data_type='VECTOR', i0=far, i4=bf, i5=bb)
n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfDiffuse', Color=col.outputs[2], Normal=nm.outputs[1])); o.data.materials.append(m)
# 물: 잔물결이 아주 얕게, 군데군데 바람이 스친 자리
wa = grid_mesh('water', *np.meshgrid(np.linspace(-3000, 3000, 3), np.linspace(-200, 3000, 3)), np.zeros((3, 3))); m, n = material('water'); g = n('ShaderNodeNewGeometry'); P = g.outputs['Position']; mp = n('ShaderNodeMapping', Vector=P); mp.inputs['Scale'].default_value = (.55, 1, 1)
r = n('ShaderNodeVectorMath', _operation='LENGTH', i0=P).outputs['Value']; w1 = n('ShaderNodeTexNoise', Vector=mp, Scale=1.1, Detail=3., Roughness=.45).outputs[0]; w2 = n('ShaderNodeTexNoise', Vector=mp, Scale=.22, Detail=2.).outputs[0]; pt = n.ramp(n('ShaderNodeTexNoise', Vector=mp, Scale=.021, Detail=3.).outputs[0], [(.40, (.25, .25, .25)), (.66, (1, 1, 1))]).outputs[0]
hh = n.math('ADD', n.math('MULTIPLY', w1, .030), n.math('MULTIPLY', w2, .085)); bu = n('ShaderNodeBump', Strength=n.math('MULTIPLY', pt, E('WV', .55), clamp=True), Distance=1., Height=hh)
fr = n('ShaderNodeFresnel', IOR=1.33, Normal=bu); gl = n('ShaderNodeBsdfGlossy', Color=(.96, .98, 1, 1), Roughness=n.math('MULTIPLY_ADD', pt, .035, .012), Normal=bu); df = n('ShaderNodeBsdfDiffuse', Color=(.004, .009, .012, 1)); mx = n('ShaderNodeMixShader', i0=fr); n.link(df.outputs[0], mx.inputs[1]); n.link(gl.outputs[0], mx.inputs[2]); n('ShaderNodeOutputMaterial', Surface=mx); wa.data.materials.append(m)
# 집과 나루터
KW = E('KW', .55); top = cb.cabin(s, (HOUSE[0], HOUSE[1], 1.08), YAW, sm, KW); lan = cb.dock(s, QB+(QB-QE)*.12, QE, sm, KW)
# 눈 덮인 나무
rng = np.random.default_rng(11); mats = [trees.needle_mat('fir', (.016, .024, .016), .10, .4, snow=E('SN', .50)), trees.bark_mat('bark', (.05, .04, .034))]
def scatter(cell, r0, r1):
    a = np.arange(-r1, r1, cell); A, B = np.meshgrid(a, a); A = (A+(rng.random(A.shape)-.5)*cell*.95).ravel(); B = (B+(rng.random(B.shape)-.5)*cell*.95).ravel(); r = np.hypot(A, B); t = np.abs(np.angle(np.exp(1j*(np.arctan2(A, B)-HD)))); k = (r > r0) & (r < r1) & (t < half+.05); return A[k], B[k], r[k]
A, B, r = scatter(4.6, 26., 330.); sh = shore(A, B); hd = np.hypot(A-HOUSE[0], B-HOUSE[1]); ld = np.abs(A*HOUSE[1]-B*HOUSE[0])/np.hypot(*HOUSE); vis = (r < 72) & (ld < 9.5); den = np.clip(.62+.55*n1(A*1.7, B*1.7), 0, 1); k = (sh > 2.6) & (hd > 9.8) & ~vis & (rng.random(A.size) < den*np.clip((sh-1)/9, .12, 1)); A, B, r = A[k], B[k], r[k]
near = [trees.conifer('a%d' % i, 17, np.random.default_rng(30+i), 58, 9, mats, wide=w, bare=b) for i, (w, b) in enumerate([(.15, .0), (.12, .06), (.18, .12), (.14, .2), (.165, .04)])]
sc = np.exp(rng.normal(size=A.size)*.30)*.72; P3 = np.stack([A, B, height(A, B)-.25], -1); hero = [trees.fir_hero('h%d' % i, 14, np.random.default_rng(130+i), [trees.needle_mat('fir2', (.018, .028, .018), .10, .4, snow=E('SN', .50)*.72), mats[1], sm], wide=w) for i, w in enumerate((.17, .145, .19))]; c = r < 60
trees.plant('hero', P3[c], sc[c]*1.2, rng.random(c.sum())*6.28, rng.integers(0, 3, c.sum()), hero); trees.plant('near', P3[~c], sc[~c], rng.random((~c).sum())*6.28, rng.integers(0, 5, (~c).sum()), near); nn = (int(c.sum()), A.size); print('hero', round(time.time()-t0, 1))
A, B, r = scatter(7.2, 330., 3600.); sh = shore(A, B); z = height(A, B); e = 9.; sl = np.hypot(height(A+e, B)-height(A-e, B), height(A, B+e)-height(A, B-e))/(2*e); den = np.clip(1.05+.62*n1(A*.4, B*.4)-np.clip((z-70)/210, 0, 3), 0, 1); k = (sh > 3) & (sl < 1.0) & (rng.random(A.size) < den); A, B, z, r = A[k], B[k], z[k], r[k]
farr = [trees.conifer('b%d' % i, 17, np.random.default_rng(70+i), 26, 3, mats, wide=w) for i, w in enumerate((.17, .14, .20))]; trees.plant('far', np.stack([A, B, z-.4], -1), np.exp(rng.normal(size=A.size)*.26)*np.clip(1.05-(z-60)/420, .45, 1), rng.random(A.size)*6.28, rng.integers(0, 3, A.size), farr); print('trees', nn, A.size, round(time.time()-t0, 1))
# 앞쪽 물가의 돌: 눈을 이고 있다
m, n = material('boulder'); g = n('ShaderNodeNewGeometry'); P = g.outputs['Position']; ns = n('ShaderNodeTexNoise', Vector=P, Scale=2.6, Detail=8., Roughness=.65).outputs[0]; up = n('ShaderNodeSeparateXYZ', i0=g.outputs['Normal']).outputs[2]; f = n.math('MULTIPLY', n.math('SUBTRACT', n.math('MULTIPLY_ADD', ns, .5, up), .62), 7., clamp=True)
n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfDiffuse', Color=n('ShaderNodeMix', _data_type='RGBA', i0=f, i6=n.ramp(ns, [(.3, (.012, .013, .016)), (.7, (.055, .054, .056))]), i7=(.80, .84, .90, 1)).outputs[2], Normal=n('ShaderNodeBump', Strength=.6, Distance=.05, Height=ns))); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5); ico = bpy.context.object; V0 = np.zeros(len(ico.data.vertices)*3, np.float32); ico.data.vertices.foreach_get('co', V0); V0 = V0.reshape(-1, 3)
for i, (x, y, q) in enumerate([(-5.6, 8.9, .62), (-4.5, 9.0, .36), (-6.9, 10.6, .85), (-3.7, 8.1, .25), (-8.4, 11.9, .7), (-2.6, 7.4, .2), (9.3, 19., .7), (10.4, 22., .95), (8.6, 21., .4), (9.8, 33., .8), (9.5, 44., .9), (8.7, 46., .5), (-11., 14.5, .9), (4.9, 7.4, .3)]):
    a = np.random.default_rng(200+i); k = [(a.normal(size=3)*f_, a.random()*6.28, .17/f_**.8) for f_ in (1.1, 1.7, 2.6, 4., 6.5, 10.) for _ in range(3)]; d = 1+sum(am*np.sin(V0@w_+ph) for w_, ph, am in k); V = V0*d[:, None]*np.array([1.25, .95, .72])*q; z = float(height(np.array([x]), np.array([y]))[0]); me = ico.data.copy(); me.vertices.foreach_set('co', V.astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth', [True]*len(me.polygons)); me.materials.append(m); me.update(); ob = bpy.data.objects.new('rock', me); ob.location = (x, y, max(z, -.12)+.10*q); s.collection.objects.link(ob)
bpy.data.objects.remove(ico)
# 하늘: 오로라 장막을 셈해 빛과 배경으로 쓴다
BAND = os.environ.get('AU', 'd'); KA = E('KA', .0030); AH = E('AH', 0.); T = aurora.curtains(int(E('AS', 3)), aurora.BANDS[BAND]); ca, sa = math.cos(AH), math.sin(AH); turn = lambda D: np.stack([D[..., 0]*ca-D[..., 1]*sa, D[..., 0]*sa+D[..., 1]*ca, D[..., 2]], -1)
w_, h_ = 3072, 1536; ph = np.pi-(np.arange(w_)+.5)/w_*2*np.pi; th = np.pi/2-(np.arange(h_)+.5)/h_*np.pi; PH, TH = np.meshgrid(ph, th); De = np.stack([np.cos(TH)*np.cos(PH), np.cos(TH)*np.sin(PH), np.sin(TH)], -1); env = aurora.glow(turn(De), T, 120)*KA+aurora.night(De); env[De[..., 2] < 0] = .001; post.write(WORK + '/lake_env.exr', env.astype(np.float32))
wd, n = world(s); im = bpy.data.images.load(WORK + '/lake_env.exr'); tc = n('ShaderNodeTexCoord'); n('ShaderNodeOutputWorld', Surface=n('ShaderNodeBackground', Color=n('ShaderNodeTexEnvironment', Vector=n('ShaderNodeMapping', Vector=tc.outputs['Generated']), _image=im).outputs[0], Strength=1.)); s.render.film_transparent = True
l = bpy.data.lights.new('moon', 'SUN'); l.energy = E('MO', .040); l.color = (.60, .76, 1.0); l.angle = .009; mo = bpy.data.objects.new('moon', l); a = math.radians(E('MZ', -118)); el = math.radians(27); mo.rotation_euler = Vector((math.sin(a)*math.cos(el), math.cos(a)*math.cos(el), math.sin(el))).to_track_quat('Z', 'Y').to_euler(); s.collection.objects.link(mo)
if os.environ.get('CROP'): b = [float(v) for v in os.environ['CROP'].split(',')]; s.render.use_border = True; s.render.border_min_x, s.render.border_min_y, s.render.border_max_x, s.render.border_max_y = b
D = cam_rays(s, W, H); rgb, pos, al = render_exr(s, out+'.exr'); print('t', round(time.time()-t0, 1)); M = np.array(cam.matrix_world.to_3x3() if hasattr(cam, 'matrix_world') else s.camera.matrix_world.to_3x3(), np.float32); fx = LENS/36*max(W, H)
sky = aurora.glow(turn(D), T, 200)*KA+aurora.night(D); np.savez(out+'.npz', rgb=rgb, pos=pos, a=al, D=D, sky=sky.astype(np.float32), M=M, fx=fx, eye=EYE, top=top, lan=lan, house=HOUSE, hd=HD)
exec(open(HERE + '/lake_post.py').read()); print('all', round(time.time()-t0, 1))
