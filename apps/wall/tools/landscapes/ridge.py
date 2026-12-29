# 새벽 능선 — 구름바다 위로 솟은 산. 사용: ridge.py <너비> <높이> <샘플> <나갈 경로> [tall]
import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE)
from common import *; import post, clouds, fog, trees, ridge_plan as rp
from sea_sky import base_pano, look
W, H, SPP, out = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]; TALL = 'tall' in sys.argv; t0 = time.time()
VS = float(os.environ.get('VS', .50)); Hm = rp.land(4); Hm = (900+(Hm-900)*VS).astype(np.float32); n0 = Hm.shape[0]; dx0 = rp.SIZE/n0
EYE = np.array([1650, 12962, 900+567*VS+float(os.environ.get('UP', 34))], np.float32); HD = 4.462 if not TALL else 4.60; LENS = 30 if not TALL else 34; PITCH = float(os.environ.get('PI', -.055 if not TALL else -.08)); ZF = 900.
az = HD+.60 if not TALL else HD+.52; EL = 3.2
SUN = np.array([math.sin(az)*math.cos(math.radians(EL)), math.cos(az)*math.cos(math.radians(EL)), math.sin(math.radians(EL))], np.float32)
from numba import njit, prange
@njit(parallel=True, fastmath=True)
def many(Hm, n, dx, X, Y, O):
    for k in prange(X.size): O[k] = rp.hat(Hm, n, dx, X[k], Y[k])
from scipy.ndimage import zoom, gaussian_filter
F = zoom(Hm, 2, order=3).astype(np.float32); nF = F.shape[0]; dF = rp.SIZE/nF
n1 = Noise(2.05, 5, 420., 1024, 2, 300); n2 = Noise(1.7, 9, 60., 1024, 2, 300)
def height(X, Y):
    X = np.asarray(X, np.float64); O = np.zeros(X.size, np.float32); many(F, nF, dF, X.ravel(), np.asarray(Y, np.float64).ravel(), O); O = O.reshape(X.shape); d = np.hypot(X-EYE[0], Y-EYE[1])
    return O + n1(X, Y)*5.0*np.clip(1.2-d/5000, 0, 1) + n2(X, Y)*.9*np.clip(1.2-d/1200, 0, 1)
base = base_pano(WORK + '/ridge_base2.exr', 2.2, 0., aerosol=2.4, air=1.0, ozone=1.1)
s = reset(); setup(s, W, H, SPP, 3)
half = math.atan(18/LENS*(1 if W > H else W/H))+.12
cam = camera(s, EYE, EYE+np.array([math.sin(HD), math.cos(HD), PITCH]), lens=LENS)
o, X, Y, Z = polar_mesh('land', EYE[0], EYE[1], HD, half, 30., 52000., 1500, 1700, 160, height)
d = np.hypot(X-EYE[0], Y-EYE[1]); print('land', Z.shape, round(time.time()-t0, 1))
# 산 겉: 숲 바닥·바위·먼 숲의 나무결
m, n = material('land'); geo = n('ShaderNodeNewGeometry'); up = n('ShaderNodeSeparateXYZ', i0=geo.outputs['Normal']).outputs[2]; P = geo.outputs['Position']
nz = n('ShaderNodeTexNoise', Vector=P, Scale=.011, Detail=6., Roughness=.6); vo = n('ShaderNodeTexVoronoi', Vector=P, Scale=.13)
wood = n.ramp(nz.outputs[0], [(.3, (.020, .032, .018, 1)), (.7, (.050, .060, .028, 1))]); rock = n.ramp(n('ShaderNodeTexNoise', Vector=P, Scale=.06, Detail=8.).outputs[0], [(.3, (.040, .040, .030, 1)), (.7, (.105, .092, .072, 1))])
st = n.math('SMOOTHSTEP' if 0 else 'SUBTRACT', n.math('MULTIPLY_ADD', nz.outputs[0], .22, .52), up); st = n.math('MULTIPLY', st, 9., clamp=True)
col = n('ShaderNodeMix', _data_type='RGBA', i0=st, i6=wood, i7=rock); bp = n('ShaderNodeBump', Strength=.9, Distance=5.0, Height=n.math('SUBTRACT', 1., vo.outputs['Distance'])); n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfDiffuse', Color=col.outputs[2], Normal=bp)); o.data.materials.append(m)
# 나무 심기: 구름 위로 나온 비탈에만
rng = np.random.default_rng(11); cell = 6.6; R1 = 6200.
g = np.arange(-R1, R1, cell); GX, GY = np.meshgrid(g, g); GX = (GX+(rng.random(GX.shape)-.5)*cell*.95).ravel(); GY = (GY+(rng.random(GY.shape)-.5)*cell*.95).ravel(); r = np.hypot(GX, GY); a = np.angle(np.exp(1j*(np.arctan2(GX, GY)-HD))); k = (r < R1) & (r > 45) & (np.abs(a) < half+.02); GX, GY, r = GX[k]+EYE[0], GY[k]+EYE[1], r[k]
GZ = height(GX, GY); e = 6.; allk = GX.size; sl = np.hypot(height(GX+e, GY)-height(GX-e, GY), height(GX, GY+e)-height(GX, GY-e))/(2*e); den = n1(GX*.35, GY*.35); bush = (GZ > ZF-60) & (sl < 2.1) & (rng.random(GX.size) < .8) & (r < 2600); BX = GX[bush]+rng.normal(size=bush.sum())*2.4; BY = GY[bush]+rng.normal(size=bush.sum())*2.4; print('cand', allk, 'above', int((GZ > ZF-70).sum()), 'slope', np.percentile(sl[GZ > ZF-70], [5, 25, 50, 75, 95]).round(2)); keep = (GZ > ZF-70) & (sl+den*.12 < 1.36) & (rng.random(GX.size) < np.clip(1.3-(GZ-1250)/700-sl*.2, .4, 1)); GX, GY, GZ, r, sl = [v[keep] for v in (GX, GY, GZ, r, sl)]
print('sl', np.percentile(sl, [5, 25, 50, 75, 95]).round(2), 'z', np.percentile(GZ, [5, 50, 95]).round(0)) if GX.size else 0; print('trees', GX.size, round(time.time()-t0, 1)); mats = [trees.needle_mat(), trees.bark_mat()]; dead = trees.bark_mat('dead', (.26, .24, .22))
near = [trees.conifer('a%d' % i, 17, np.random.default_rng(30+i), 58, 8, mats, wide=w, bare=b) for i, (w, b) in enumerate([(.17, .0), (.13, .08), (.20, .15), (.15, .3), (.18, .04)])]+[trees.snag('z%d' % i, 13, np.random.default_rng(50+i), [dead]) for i in range(2)]
hero = [trees.conifer('h%d' % i, 17, np.random.default_rng(130+i), 84, 17, mats, wide=w, bare=b) for i, (w, b) in enumerate([(.17, .0), (.13, .08), (.20, .12), (.15, .28), (.18, .04)])]+near[5:] if 0 else [trees.conifer('h%d' % i, 17, np.random.default_rng(130+i), 84, 17, mats, wide=w, bare=b) for i, (w, b) in enumerate([(.17, .0), (.13, .08), (.20, .12), (.15, .28), (.18, .04)])]+[trees.snag('y%d' % i, 13, np.random.default_rng(150+i), [dead]) for i in range(2)]
farr = [trees.conifer('b%d' % i, 17, np.random.default_rng(70+i), 24, 2, mats, wide=w) for i, w in enumerate((.19, .16, .22))]
sc = np.exp(rng.normal(size=GX.size)*.24)*np.clip(1.08-(GZ-1000)/1300, .5, 1.1)*.92; q = r < 1500; P3 = np.stack([GX, GY, GZ-.4], -1); ix = rng.choice(7, GX.size, p=[.24, .22, .2, .14, .16, .02, .02])
q0 = r < 480; q1 = q & ~q0; trees.plant('hero', P3[q0], sc[q0], rng.random(q0.sum())*6.28, ix[q0], hero); trees.plant('near', P3[q1], sc[q1], rng.random(q1.sum())*6.28, ix[q1], near); trees.plant('far', P3[~q], sc[~q], rng.random((~q).sum())*6.28, rng.integers(0, 3, (~q).sum()), farr)
BZ = height(BX, BY); br = np.hypot(BX-EYE[0], BY-EYE[1]); bk = br > 40; trees.plant('bush', np.stack([BX, BY, BZ-.3], -1)[bk], np.exp(rng.normal(size=bk.sum())*.35)*.20, rng.random(bk.sum())*6.28, rng.integers(0, 3, bk.sum()), [trees.conifer('s%d' % i, 17, np.random.default_rng(90+i), 22, 5, mats, wide=.42) for i in range(3)]); print('bush', bk.sum())
# 하늘과 빛
D = cam_rays(s, W, H)
def sky_of(D):
    c, s_ = math.cos(az), math.sin(az); L = np.stack([D[..., 0]*c-D[..., 1]*s_, D[..., 0]*s_+D[..., 1]*c, D[..., 2]], -1); return look(base, np.stack([L[..., 0], L[..., 1], np.maximum(L[..., 2], .004)], -1))
KS = float(os.environ.get('KS', .10)); wd, n = world(s); img = bpy.data.images.load(WORK + '/ridge_base2.exr'); tc = n('ShaderNodeTexCoord'); mp = n('ShaderNodeMapping', Vector=tc.outputs['Generated']); mp.inputs['Rotation'].default_value = (0, 0, az)
n('ShaderNodeOutputWorld', Surface=n('ShaderNodeBackground', Color=n('ShaderNodeTexEnvironment', Vector=mp, _image=img).outputs[0], Strength=KS*1.75))
s.render.film_transparent = True; l = bpy.data.lights.new('sun', 'SUN'); l.energy = 3.1; l.color = (1, .55, .33); l.angle = .009; so = bpy.data.objects.new('sun', l); so.rotation_euler = Vector(SUN).to_track_quat('Z', 'Y').to_euler(); s.collection.objects.link(so)
if os.environ.get('CROP'): b = [float(v) for v in os.environ['CROP'].split(',')]; s.render.use_border = True; s.render.border_min_x, s.render.border_min_y, s.render.border_max_x, s.render.border_max_y = b
rgb, pos, al = render_exr(s, out+'.exr'); print('t', round(time.time()-t0, 1))
np.savez(out+'.npz', rgb=rgb, pos=pos, a=al, D=D, sky=sky_of(D)*KS, eye=EYE, sun=SUN, hd=HD, az=az, hz=sky_of(np.stack([D[..., 0], D[..., 1], np.full_like(D[..., 0], .035)], -1)/np.sqrt(1+0*D[..., :1]))*KS)
exec(open(HERE + '/ridge_post.py').read()); print('all', round(time.time()-t0, 1))
