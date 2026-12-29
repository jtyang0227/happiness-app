"""벚꽃 핀 개울 — 돌담 사이로 흐르는 개울 위에 벚나무 가지가 맞닿아 굴을 이룬다. 물에는 꽃잎이 떠 있고 나무다리 위에 우산 쓴 사람이 서 있다."""
import os, sys, math, time, numpy as np, bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scipy.spatial import cKDTree
from mathutils import Vector
import post
from common import *
from trees import tri_mesh, plant
from cabin import Kit
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rain_people.py')).read())  # person()
E = lambda k, d: type(d)(os.environ.get(k, d))
W, H, SPP, out = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]; tall = 'tall' in sys.argv; t0 = time.time()
s = reset(); setup(s, W, H, SPP, bounces=14); s.cycles.diffuse_bounces = 11; rng = np.random.default_rng(E('SEED', 7)); LINK = s.collection.objects.link
unit = lambda v: v/np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
TOP, HALF, FAR = 2.45, E('HALF', 2.75), 58.                    # 담 높이 · 개울 반 너비 · 끝

# ── 꽃 ──────────────────────────────────────────────
def petal(nu=4, nv=3):
    u, v = np.meshgrid(np.linspace(0, 1, nu+1), np.linspace(-1, 1, nv), indexing='ij'); w = .58*np.sin(np.pi*u**.72*.93)**.75+.05
    y = u*(1-.14*(1-np.abs(v))*u**6); P = np.stack([w*v, y, .30*u**2+.22*(w*v)**2*2], -1).reshape(-1, 3); F = []
    for i in range(nu):
        for j in range(nv-1): a = i*nv+j; F += [[a, a+1, a+nv+1], [a, a+nv+1, a+nv]]
    return P, np.array(F), u.ravel()
def flower(size, *g):
    P, F, c = petal(*g); V, T, C = [], [], []
    for k in range(5):
        a = k*2*np.pi/5+rng.normal(0, .06); ca, sa = math.cos(a), math.sin(a); Q = P*[1, 1, rng.uniform(.5, 1.3)]; b = len(V)*len(P)
        V.append(np.stack([Q[:, 0]*ca-Q[:, 1]*sa, Q[:, 0]*sa+Q[:, 1]*ca, Q[:, 2]], 1)*size); T.append(F+b); C.append(c)
    V, T, C = np.vstack(V), np.vstack(T), np.hstack(C); n = 9; a = np.arange(n)*2*np.pi/n+rng.random(); r = rng.uniform(.22, .42, n)*size; b = len(V); S = []
    for i in range(n): d = np.array([math.cos(a[i]), math.sin(a[i]), 0]); e = np.array([-d[1], d[0], 0])*size*.022; tip = d*r[i]+[0, 0, size*.42]; S += [e, -e, tip, tip+[size*.05, 0, 0], tip+[0, size*.05, 0], tip+[0, 0, size*.05]]
    I = np.arange(n)[:, None]*6+b; T = np.vstack([T, I+[0, 1, 2], I+[3, 4, 5]]); return np.vstack([V, S]), T, np.hstack([C, np.tile([-.5, -.5, -.5, 2, 2, 2], n)])
def turn(d):
    d = unit(np.asarray(d, float)); a = unit(np.cross(d, [.31, .77, .55])); b = np.cross(d, a); q = rng.random()*6.283; return np.stack([a*math.cos(q)+b*math.sin(q), b*math.cos(q)-a*math.sin(q), d])
def bunch(name, m, n, size, R, g=(4, 3), buds=3):
    V, T, C, b = [], [], [], 0
    for i in range(n):
        d = unit(rng.normal(0, 1, 3)*[1, 1, .9]); v, t, c = flower(size*rng.uniform(.85, 1.12), *g); v = v@turn(d+rng.normal(0, .25, 3))+d*R*rng.uniform(.72, 1.1); V.append(v); T.append(t+b); C.append(c); b += len(v)
    for i in range(buds):
        d = unit(rng.normal(0, 1, 3)); v = np.array([[1, 0, 0], [-.5, .87, 0], [-.5, -.87, 0], [0, 0, 1.8], [0, 0, -1.2]])*size*.28; V.append(v@turn(d)+d*R*1.15); T.append(np.array([[0, 1, 3], [1, 2, 3], [2, 0, 3], [1, 0, 4], [2, 1, 4], [0, 2, 4]])+b); C.append(np.full(5, -.25)); b += 5
    o = tri_mesh(name, np.vstack(V), np.vstack(T), [m]); attr(o, 'c', np.hstack(C)); o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool)); return o
def petal_mat(name, pale=0.):
    m, n = material(name); c = n('ShaderNodeAttribute', _attribute_name='c').outputs[2]; r = n('ShaderNodeObjectInfo').outputs['Random']
    q = n.ramp(n.math('MULTIPLY_ADD', c, .4, .2), [(0, (.33, .16, .07)), (.10, (.62, .10, .20)), (.21, (.76, .22, .36)), (.30, (.94, .66, .74)), (.46, (.975, .87, .905)), (.62, (.985, .93, .95)), (.9, (.90, .66, .16))]).outputs[0]
    q = n('ShaderNodeHueSaturation', Saturation=n('ShaderNodeMapRange', Value=r, i3=.55, i4=E('PINK', 1.35)).outputs[0], Value=n('ShaderNodeMapRange', Value=n.math('FRACT', n.math('MULTIPLY', r, 7.3)), i3=.90, i4=1.03).outputs[0], Color=q).outputs[0]
    mx = n('ShaderNodeMixShader', i0=.52, i1=n('ShaderNodeBsdfDiffuse', Color=q), i2=n('ShaderNodeBsdfTranslucent', Color=q)); n('ShaderNodeOutputMaterial', Surface=mx); return m
PET = petal_mat('petal'); BUNCH = [bunch('bn%d' % i, PET, 13, .0195, .040) for i in range(7)]

# ── 나무 ─────────────────────────────────────────────
def grow(p, d, L, n, wob, up, sag):
    P = np.zeros((len(p), n+1, 3)); P[:, 0] = p; d = unit(d)
    for i in range(n): d = d+rng.normal(0, wob, d.shape); d[:, 2] += up*(1-i/n)-sag*i/n; d = unit(d); P[:, i+1] = P[:, i]+d*(np.asarray(L)/n)[:, None]
    return P
def tubes(P, R, k):
    K, n, _ = P.shape; T = unit(np.gradient(P, axis=1)); u = unit(np.cross(T, unit(np.array([.35, .25, .9])))); v = np.cross(T, u); a = np.arange(k)*2*np.pi/k
    V = P[:, :, None]+(np.cos(a)[None, None, :, None]*u[:, :, None]+np.sin(a)[None, None, :, None]*v[:, :, None])*R[:, :, None, None]; i = np.arange(K*n*k).reshape(K, n, k); A, B, C, D = i[:, :-1], np.roll(i, -1, 2)[:, :-1], np.roll(i, -1, 2)[:, 1:], i[:, 1:]
    return V.reshape(-1, 3), np.concatenate([np.stack([A, B, C], -1).reshape(-1, 3), np.stack([A, C, D], -1).reshape(-1, 3)])
def along(P, m, lo, hi=1.):
    K, n, _ = P.shape; k = np.repeat(np.arange(K), m); t = ((np.tile(np.arange(m), K)+rng.uniform(.1, .9, K*m))/m*(hi-lo)+lo); f = t*(n-1); i = np.minimum(f.astype(int), n-2); w = (f-i)[:, None]
    return k, t, P[k, i]*(1-w)+P[k, i+1]*w, unit(P[k, i+1]-P[k, i])
def side(T, lo, hi): q = unit(np.cross(T, rng.normal(0, 1, T.shape))); a = rng.uniform(lo, hi, len(T))[:, None]; return T*np.cos(a)+q*np.sin(a)
def cherry(name, bark):
    """+x(개울) 쪽으로 기운 왕벚나무 한 그루 — 껍질 메시와 꽃송이 자리"""
    tr = grow(np.zeros((1, 3)), np.array([[E('LEAN', .42), rng.normal(0, .12), 1.]]), np.array([2.3]), 9, .07, .02, .0); fork = tr[0, -1]; r0 = rng.uniform(.21, .27); G = [(tr, np.interp(np.linspace(0, 1, 10), [0, .12, 1], [r0*1.7, r0*1.08, r0*.80])[None], 14)]
    n = 8; az = np.arange(n)*2*np.pi/n+rng.normal(0, .22, n); toward = np.cos(az); el = np.radians(46-E('LOW', 20.)*toward+rng.normal(0, 6, n)); L = 4.6+E('REACH', 3.4)*np.maximum(toward, 0)+rng.normal(0, .5, n)
    l1 = grow(tr[0, rng.integers(6, 10, n)], np.stack([np.cos(az)*np.cos(el), np.sin(az)*np.cos(el), np.sin(el)], 1), L, 15, .095, .05, .16); R1 = np.linspace(1, .16, 16)[None]*(r0*rng.uniform(.38, .56, n))[:, None]; G.append((l1, R1, 9))
    k, t, p, T = along(l1, 17, .16); d = side(T, .6, 1.15); l2 = grow(p, d, (1-t)*1.15+rng.uniform(.75, 1.55, len(t)), 7, .13, .09, .22); G.append((l2, np.linspace(1, .22, 8)[None]*(.030-.014*t)[:, None], 5))
    k, t, p, T = along(l2, 9, .10); l3 = grow(p, side(T, .5, 1.2), rng.uniform(.30, .85, len(t))*(1.1-.45*t), 4, .16, .05, .20); G.append((l3, np.linspace(.0065, .0026, 5)[None].repeat(len(l3), 0), 3))
    V, F, b = [], [], 0
    for P, R, kk in G: v, f = tubes(P, R, kk); V.append(v); F.append(f+b); b += len(v)
    o = tri_mesh(name, np.vstack(V), np.vstack(F), [bark]); o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool))
    C = [along(l3, E('DENS', 13), .08)[2], along(l2, 11, .30)[2], along(l1, 26, .35)[2]]; return o, np.vstack(C)
BARK, n = material('bark'); oc = n('ShaderNodeTexCoord').outputs[3]; ln = n('ShaderNodeTexNoise', Vector=n('ShaderNodeMapping', Vector=oc, Scale=(3, 3, 26)).outputs[0], Scale=2.2, Detail=7).outputs[0]; bl = n('ShaderNodeTexNoise', Vector=oc, Scale=5, Detail=6).outputs[0]
bc = n.ramp(n.math('ADD', n.math('MULTIPLY', ln, .6), n.math('MULTIPLY', bl, .4)), [(.32, (.014, .010, .009)), (.50, (.050, .036, .032)), (.62, (.10, .078, .068)), (.74, (.17, .16, .13))]).outputs[0]
n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfPrincipled', Roughness=.8, i0=bc, Normal=n('ShaderNodeBump', Strength=.7, Distance=.02, Height=ln)))
KINDS = [cherry('ch%d' % i, BARK) for i in range(5)]; print('tree', len(KINDS[0][0].data.polygons), len(KINDS[0][1]), round(time.time()-t0, 1))
PTS = []; y = -7.
row = [(sd, y0+rng.normal(0, .5)) for sd in (-1, 1) for y0 in np.arange(-6.5+(sd > 0)*2.6, FAR, E('GAP', 5.4))]
for i, (sd, ty) in enumerate(row):
    o0, C = KINDS[rng.integers(5)]; o = bpy.data.objects.new('tree%d' % i, o0.data); LINK(o); a = (0 if sd < 0 else np.pi)+rng.normal(0, .30); sc = rng.uniform(.88, 1.14); at = np.array([sd*(HALF+.75+rng.uniform(0, .35)), ty, TOP-.05])
    o.location = at; o.rotation_euler = (0, 0, a); o.scale = (sc,)*3; ca, sa = math.cos(a), math.sin(a); Q = C*sc; Q = np.stack([Q[:, 0]*ca-Q[:, 1]*sa, Q[:, 0]*sa+Q[:, 1]*ca, Q[:, 2]], 1)+at
    keep = rng.random(len(Q)) < np.clip(1.15-ty/90, .5, 1); PTS.append(Q[keep])
C = np.vstack(PTS); cam_y = E('CY', -3.); C = C[C[:, 1] > cam_y+E('NEAR', 1.1)]
# 다리 위 사람이 꽃에 묻히지 않게 — 카메라에서 볼 때 그 앞을 가리는 꽃송이만 뺀다(다리는 y=BY, 등 높이 TOP+.74)
q_ = (E('BY', 14.)-cam_y)/(C[:, 1]-cam_y); hx = E('CX', .15)+(C[:, 0]-E('CX', .15))*q_-E('PX', .35); hz = E('CZ', 1.95)+(C[:, 2]-E('CZ', 1.95))*q_-TOP-.74-1.2
C = C[~((C[:, 1] < E('BY', 14.)+.5) & ((hx/(.80+.16*q_))**2+(hz/(1.30+.16*q_))**2 < 1))]; far = np.clip(C[:, 1]/60, 0, 1)
plant('blossom', C, rng.uniform(.85, 1.3, len(C))*(1+.35*far), rng.random(len(C))*6.283, rng.integers(0, 7, len(C)), BUNCH); print('bunches', len(C), round(time.time()-t0, 1))

# ── 돌담 ─────────────────────────────────────────────
from scipy.ndimage import gaussian_filter
def stone(yy, zz, seed):
    r = np.random.default_rng(seed); gy, gz = np.meshgrid(np.arange(-9, FAR+2, .46), np.arange(-.2, TOP+.6, .30), indexing='ij'); gy = gy+(np.round(gz/.30) % 2)*.23; S = np.stack([gy+r.normal(0, .075, gy.shape), (gz+r.normal(0, .045, gz.shape))*1.5], -1).reshape(-1, 2)
    d, i = cKDTree(S).query(np.stack([yy.ravel(), zz.ravel()*1.5], 1), k=2); g = np.clip((d[:, 1]-d[:, 0])/.060, 0, 1); g = g*g*(3-2*g); v = r.random(len(S))[i[:, 0]]; tilt = r.normal(0, .10, (len(S), 2))[i[:, 0]]; q = np.stack([yy.ravel(), zz.ravel()*1.5], 1)-S[i[:, 0]]
    rough = sum(a*gaussian_filter(r.normal(0, 1, yy.shape), k)*k*3.5 for a, k in ((.0036, .8), (.0050, 2.), (.0060, 5.)))
    return (g**.42*(.060+.065*v)+g*(tilt*q).sum(1)).reshape(yy.shape)+rough*g.reshape(yy.shape), g.reshape(yy.shape), v.reshape(yy.shape)
ys = np.concatenate([np.arange(-6, 14, .028), np.arange(14, FAR, .07)]); zs = np.arange(.0, TOP+.02, .028); yy, zz = np.meshgrid(ys, zs, indexing='ij'); rock, n = material('stone')
gv = n('ShaderNodeAttribute', _attribute_name='g').outputs[2]; cv = n('ShaderNodeAttribute', _attribute_name='v').outputs[2]; mv = n('ShaderNodeAttribute', _attribute_name='m').outputs[2]; oc = n('ShaderNodeTexCoord').outputs[3]; f1 = n('ShaderNodeTexNoise', Vector=oc, Scale=9, Detail=9, Roughness=.68).outputs[0]
sc = n.ramp(n.math('ADD', n.math('MULTIPLY', cv, .55), n.math('MULTIPLY', f1, .5)), [(.18, (.115, .105, .095)), (.42, (.23, .21, .185)), (.62, (.34, .315, .275)), (.85, (.47, .44, .39))]).outputs[0]; mo = n.math('SUBTRACT', n.math('ADD', mv, n.math('MULTIPLY', f1, .9)), .78, clamp=True)
sc = n('ShaderNodeMix', _data_type='RGBA', i0=n.math('MULTIPLY', mo, 3., clamp=True), i6=sc, i7=(.085, .125, .030, 1)).outputs[2]; sc = n('ShaderNodeMix', _data_type='RGBA', i0=n.math('SUBTRACT', 1., gv), i6=sc, i7=(.030, .034, .018, 1)).outputs[2]
# 이끼 낀 자리, 희끗한 지의류, 갓돌에서 흘러내린 물 자국
f2 = n('ShaderNodeTexNoise', Vector=oc, Scale=46, Detail=8, Roughness=.72).outputs[0]; f3 = n('ShaderNodeTexNoise', Vector=oc, Scale=5.5, Detail=6, Roughness=.62, Distortion=.6).outputs[0]
wet = n('ShaderNodeTexNoise', Vector=n('ShaderNodeVectorMath', _operation='MULTIPLY', i0=oc, i1=(0., 5.5, .42)), Scale=1., Detail=5, Roughness=.6).outputs[0]; hi = n('ShaderNodeSeparateXYZ', Vector=oc).outputs[2]
lich = n.math('MULTIPLY', n.math('SUBTRACT', n.math('ADD', f3, n.math('MULTIPLY', f2, .30)), .735, clamp=True), 9., clamp=True)
sc = n('ShaderNodeMix', _data_type='RGBA', i0=n.math('MULTIPLY', lich, .55), i6=sc, i7=(.46, .47, .38, 1)).outputs[2]
st = n.math('MULTIPLY', n.math('MULTIPLY', n.math('SUBTRACT', wet, .50, clamp=True), 6., clamp=True), n.math('MULTIPLY', hi, .42, clamp=True), clamp=True)
sc = n('ShaderNodeMix', _data_type='RGBA', i0=n.math('MULTIPLY', st, .72), i6=sc, i7=(.055, .052, .046, 1)).outputs[2]
b1 = n('ShaderNodeBump', Strength=.8, Distance=.022, Height=f1); n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfPrincipled', Roughness=.9, i0=sc, Normal=n('ShaderNodeBump', Strength=.7, Distance=.006, Height=f2, Normal=b1)))
for sd in (-1, 1):
    h, g, v = stone(yy, zz, 5+sd); x = sd*(HALF+.10+zz*.045-h) ; o = grid_mesh('wall%d' % sd, x, yy, zz); o.data.materials.append(rock); attr(o, 'g', g); attr(o, 'v', v); attr(o, 'm', np.clip(1-zz/1.5, 0, 1)*.55+(1-g)*.25)

# ── 담 위 길 · 난간 · 다리 ─────────────────────────────────
def plain(name, stops, sc, rough=.85, bump=.4, stretch=(1, 1, 1)):
    m, n = material(name); oc = n('ShaderNodeTexCoord').outputs[3]; f = n('ShaderNodeTexNoise', Vector=n('ShaderNodeMapping', Vector=oc, Scale=stretch).outputs[0], Scale=sc, Detail=8, Roughness=.6).outputs[0]
    n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfPrincipled', Roughness=rough, i0=n.ramp(f, stops).outputs[0], Normal=n('ShaderNodeBump', Strength=bump, Distance=.02, Height=f))); return m
cap = plain('cap', [(.3, (.20, .185, .165)), (.7, (.42, .39, .345))], 6); wood = plain('wood', [(.3, (.060, .034, .020)), (.52, (.145, .085, .048)), (.72, (.25, .155, .092))], 3.2, .7, .5, (6, .7, 6)); woodx = plain('woodx', [(.3, (.075, .043, .025)), (.52, (.17, .10, .058)), (.72, (.28, .175, .105))], 3.2, .7, .5, (.7, 6, 6))
path = plain('path', [(.3, (.30, .24, .20)), (.6, (.46, .39, .33)), (.75, (.62, .46, .46))], 3.); soil = plain('soil', [(.3, (.030, .036, .014)), (.55, (.075, .085, .030)), (.75, (.16, .13, .075))], 5.)
K = Kit((0, 0, 0), 0); BY = E('BY', 14.)
for sd in (-1, 1):
    q = -6.
    while q < FAR: L = rng.uniform(.9, 1.5); K.box('cap', (sd*(HALF+.30), q+L/2, TOP+.05+rng.normal(0, .006)), (.52, L-.022, .13)); q += L
    for q in np.arange(-5.4, FAR, 1.8):
        if abs(q-BY) < 1.3: continue
        K.box('wood', (sd*(HALF+.34), q, TOP+.52), (.10, .10, .86)); K.box('wood', (sd*(HALF+.34), q, TOP+.97), (.13, .13, .04))
        if abs(q+.9-BY) > 1.7: K.box('wood', (sd*(HALF+.34), q+.9, TOP+.84), (.055, 1.8, .085)); K.box('wood', (sd*(HALF+.34), q+.9, TOP+.46), (.045, 1.8, .07))
    X, Y = np.meshgrid(np.linspace(HALF+.5, 26, 24), np.linspace(-8, FAR+4, 60)); K.grid('path', sd*X, Y, np.full(X.shape, TOP))
AR = lambda x: TOP+.12+.62*(1-(x/(HALF+1.2))**2)              # 다리 등
for x in np.arange(-HALF-1.1, HALF+1.11, .165): K.box('wood', (x, BY, AR(x)), (.150, 2.0, .055), None)
for sd in (-1, 1):
    xs = np.linspace(-HALF-1.1, HALF+1.1, 15)
    for a, b in zip(xs[:-1], xs[1:]):
        for dz, r_ in ((-.17, .10), (.52, .032), (.98, .048)): K.log('woodx', (a-.01, BY+sd*.96, AR(a)+dz), (b+.01, BY+sd*.96, AR(b)+dz), r_)
    for x in xs[::2]: K.box('wood', (x, BY+sd*.96, AR(x)+.45), (.10, .10, 1.10)); K.box('wood', (x, BY+sd*.96, AR(x)+1.02), (.13, .13, .05))
    for x in xs[1::2]: K.log('woodx', (x, BY+sd*.96, AR(x)), (x, BY+sd*.96, AR(x)+.98), .020)
px = E('PX', .35); person(K, (px, BY-.05), E('YW', .12), 'umb', 1.0); g = K.g
for m_ in ('coat', 'pants', 'hair', 'skin', 'shoe', 'umb', 'rib'):
    if m_ in g: g[m_] = ([[v[0], v[1], v[2]+AR(px)+.02] for v in g[m_][0]], g[m_][1])
def cloth(name, col, trans=0., rough=.8):
    m, n = material(name); f = n('ShaderNodeTexNoise', Vector=n('ShaderNodeTexCoord').outputs[3], Scale=9, Detail=5).outputs[0]; q = n('ShaderNodeHueSaturation', Value=n('ShaderNodeMapRange', Value=f, i1=.3, i2=.7, i3=.75, i4=1.15).outputs[0], Color=(*col, 1)).outputs[0]; b = n('ShaderNodeBsdfPrincipled', Roughness=rough, i0=q)
    n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeMixShader', i0=trans, i1=b, i2=n('ShaderNodeBsdfTranslucent', Color=q)) if trans else b); return m
K.done(s, dict(cap=cap, wood=wood, woodx=woodx, path=path, coat=cloth('coat', (.10, .30, .42)), pants=cloth('pants', (.05, .075, .13)), hair=cloth('hair', (.012, .009, .008), 0, .45), skin=cloth('skin', (.72, .47, .36), 0, .5), shoe=cloth('shoe', (.12, .05, .03), 0, .4), umb=cloth('umb', (.10, .34, .62), .45), rib=cloth('rib', (.05, .05, .05), 0, .3)), ('coat', 'pants', 'hair', 'skin', 'shoe', 'umb'))

# ── 물가 · 유채 · 풀 ─────────────────────────────────────
edge = lambda y, sd: E('WATER', 1.55)+.22*np.sin(y*.55+sd)+.13*np.sin(y*1.7+2*sd)
for sd in (-1, 1):
    yv = np.concatenate([np.arange(-6, 16, .05), np.arange(16, FAR, .15)]); u = np.linspace(0, 1, 34); Y, U = np.meshgrid(yv, u, indexing='ij'); X = edge(Y, sd)-.35+U*(HALF+.35-edge(Y, sd)+.30); Z = -.16+.46*np.clip(U*1.25, 0, 1)**.8+.035*np.sin(Y*7.3+X*5)*np.cos(X*9+Y*3.1); o = grid_mesh('bank%d' % sd, sd*X, Y, Z); o.data.materials.append(soil)
def blades(name, m, n, h, w, bend, fl=0):
    V, F, C = [], [], []
    for i in range(n):
        a = rng.random()*6.283; d = np.array([math.cos(a), math.sin(a), 0]); q = np.array([-d[1], d[0], 0]); p = rng.normal(0, .045, 3)*[1, 1, 0]; hh = h*rng.uniform(.55, 1.1); b = len(V); bb = bend*rng.uniform(.3, 1.2)
        for j, t in enumerate(np.linspace(0, 1, 5)): c = p+d*bb*t*t*hh+[0, 0, hh*(t-.25*bb*t*t)]; ww = w*(1-t**1.6)*(.5+1.2*t*(1-t)*2); V += [c-q*ww, c+q*ww]; C += [t*.5]*2
        for j in range(4): k = b+2*j; F += [[k, k+1, k+3], [k, k+3, k+2]]
    for i in range(fl):                                            # 유채 꽃대
        a = rng.random()*6.283; d = np.array([math.cos(a), math.sin(a), 0]); hh = h*rng.uniform(1.5, 2.5); lean = rng.uniform(.05, .30); b = len(V); q = np.array([-d[1], d[0], 0])*.0035
        for t in (0, .5, 1): c = d*lean*t*t*hh+[0, 0, hh*t]; V += [c-q, c+q]; C += [.2, .2]
        F += [[b, b+1, b+3], [b, b+3, b+2], [b+2, b+3, b+5], [b+2, b+5, b+4]]; tip = d*lean*hh+np.array([0, 0, hh])
        for f_ in range(30): z = rng.random()**.7*.17; e = unit(rng.normal(0, 1, 3)*[1, 1, .3]); c = tip-[0, 0, z]+e*(.014+z*.24); r = .0115; b = len(V); A = turn(e+[0, 0, .6]); V += [c+A[0]*r, c+A[1]*r, c-A[0]*r, c-A[1]*r]; C += [2.]*4; F += [[b, b+1, b+2], [b, b+2, b+3]]
    o = tri_mesh(name, V, F, [m]); attr(o, 'c', C); return o
GR, n = material('green'); c = n('ShaderNodeAttribute', _attribute_name='c').outputs[2]; r = n('ShaderNodeObjectInfo').outputs['Random']; q = n.ramp(n.math('MULTIPLY', c, .5), [(0, (.022, .055, .008)), (.24, (.12, .24, .030)), (.5, (.60, .40, .02)), (.9, (.92, .66, .03))]).outputs[0]; q = n('ShaderNodeHueSaturation', Hue=n('ShaderNodeMapRange', Value=r, i3=.485, i4=.51).outputs[0], Value=n('ShaderNodeMapRange', Value=r, i3=.8, i4=1.15).outputs[0], Color=q).outputs[0]
n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeMixShader', i0=.42, i1=n('ShaderNodeBsdfDiffuse', Color=q), i2=n('ShaderNodeBsdfTranslucent', Color=q)))
GK = [blades('gr%d' % i, GR, 26, .20, .0050, .8) for i in range(3)]+[blades('ra%d' % i, GR, 24, .25, .017, .8, 3) for i in range(4)]
n_ = E('GRASS', 9000); gy = rng.random(n_)**1.35*(FAR+4)-4; sd = np.where(rng.random(n_) < .5, -1, 1); u = rng.random(n_)**1.15; e_ = edge(gy, sd); gx = e_-.04+u*(HALF-.02-e_); gz = -.16+.46*np.clip((gx-e_+.35)/(HALF+.65-e_)*1.25, 0, 1)**.8; dens = np.sin(gy*.9+sd*2)+np.sin(gy*2.3+1)*.6+rng.normal(0, .5, n_)
ix = np.where((dens > -.1) & (u > .10), rng.integers(3, 7, n_), rng.integers(0, 3, n_)); plant('greens', np.stack([sd*gx, gy, gz], 1), rng.uniform(.7, 1.25, n_), rng.random(n_)*6.283, ix, GK)

# ── 물 · 꽃잎 ───────────────────────────────────────────
wm, n = material('water'); oc = n('ShaderNodeTexCoord').outputs[3]; w1 = n('ShaderNodeTexNoise', Vector=n('ShaderNodeMapping', Vector=oc, Scale=(1.6, .55, 1)).outputs[0], Scale=2.6, Detail=4).outputs[0]; w2 = n('ShaderNodeTexNoise', Vector=oc, Scale=17, Detail=3).outputs[0]
n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfPrincipled', Roughness=.03, IOR=E('IOR', 1.9), i0=(.020, .046, .040, 1), Normal=n('ShaderNodeBump', Strength=E('RIP', .30), Distance=.05, Height=n.math('ADD', w1, n.math('MULTIPLY', w2, .08)))))
X, Y = np.meshgrid(np.linspace(-HALF, HALF, 6), np.linspace(-8, FAR, 40)); o = grid_mesh('water', X, Y, X*0); o.data.materials.append(wm)
LP = petal_mat('loose'); FL = []
for i in range(6):
    P_, F_, c_ = petal(4, 3); T_ = turn([0, 0, 1])if i < 3 else turn(rng.normal(0, 1, 3)); P_ = (P_-[0, .5, 0])*[1, 1, .7 if i < 3 else 1.3]*.0185; o = tri_mesh('lp%d' % i, P_@T_+[0, 0, .003], F_, [LP]); attr(o, 'c', c_); o.data.polygons.foreach_set('use_smooth', np.ones(len(F_), bool)); FL.append(o)
f_ = fbm(512, 512, 1.9, np.random.default_rng(11), 1., 1.); f_ = (f_-f_.min())/(f_.max()-f_.min()); M_ = E('FLOAT', 170000); fy = -3+rng.random(M_)**1.9*(FAR-6); fx = rng.uniform(-1, 1, M_)*2.0
fl = f_[((fx+4)*64).astype(int) % 512, ((fy+20+.6*np.sin(fx*2))*13).astype(int) % 512]; e_ = edge(fy, np.sign(fx)); near = np.clip((np.abs(fx)-e_+.75)/.75, 0, 1); keep = (np.abs(fx) < e_+.05) & (rng.random(M_) < np.clip((fl-E('RAFT', .60))*9, .010, 1)*.85+near**3*.6)
P1 = np.stack([fx, fy, rng.uniform(0, .002, M_)], 1)[keep]
m2 = 26000; gx = rng.uniform(HALF+.05, 9, m2); gy = rng.random(m2)**1.4*(FAR+3)-3; P2 = np.stack([np.where(rng.random(m2) < .5, -1, 1)*gx, gy, np.where(gx < HALF+.55, TOP+.118, TOP+.002)], 1); m3 = 700; P3 = np.stack([rng.uniform(-HALF-.2, HALF+.2, m3), BY+rng.uniform(-.95, .95, m3), np.zeros(m3)], 1); P3[:, 2] = AR(P3[:, 0])+.03
m4 = E('AIR', 900); P4 = np.stack([rng.uniform(-4, 4, m4), cam_y+1.2+rng.random(m4)**1.3*34, rng.uniform(.1, 6, m4)], 1); A_ = np.vstack([P1, P2, P3, P4]); nf = len(A_)-m4
plant('petals', A_, rng.uniform(.8, 1.25, len(A_)), rng.random(len(A_))*6.283, np.r_[rng.integers(0, 3, nf), rng.integers(3, 6, m4)], FL); print('petals', len(A_), round(time.time()-t0, 1))

# ── 빛 · 카메라 ──────────────────────────────────────────
w, n = world(s); dz = n('ShaderNodeSeparateXYZ', Vector=n('ShaderNodeTexCoord').outputs[0]).outputs[2]; n('ShaderNodeOutputWorld', Surface=n('ShaderNodeBackground', Strength=E('SKY', 1.7), Color=n.ramp(dz, [(0, (.95, .90, .90)), (.06, (.70, .81, .96)), (.24, (.27, .50, .92)), (1, (.13, .32, .74))]).outputs[0]))
l = bpy.data.lights.new('sun', 'SUN'); l.energy = E('SUN', 8.); l.angle = .02; l.color = (1, .90, .76); o = bpy.data.objects.new('sun', l); LINK(o); az, el = math.radians(E('AZ', -40)), math.radians(E('EL', 46)); o.rotation_euler = Vector((math.sin(az)*math.cos(el), math.cos(az)*math.cos(el), math.sin(el))).to_track_quat('Z', 'Y').to_euler()
camera(s, (E('CX', .15), cam_y, E('CZ', 1.95)), (E('TX', -.05), 14, E('TZ', 2.75 if not tall else 3.4)), lens=E('LENS', 26 if not tall else 27), fstop=E('FST', 3.2), focus=E('FOC', 9.))
if os.environ.get('BLEND'): bpy.ops.wm.save_as_mainfile(filepath=out+'.blend')
D = cam_rays(s, W, H); rgb, P3, a = render_exr(s, out+'.exr'); np.savez(out+'.npz', rgb=rgb.astype(np.float16), pos=P3.astype(np.float16)); print('all', round(time.time()-t0, 1))
def done(rgb, P3):
    # 꽃은 서로 비추면서 실제보다 짙은 자홍이 된다. 하늘빛의 푸른 기를 덜고, 분홍인 자리만 희고 밝게 되돌린다
    rgb = rgb*np.array([1.06, 1., .90]); L = rgb@np.array([.2126, .7152, .0722]); mx = rgb.max(-1)+1e-5; r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    lav = np.clip((b-g)/mx*7-.3, 0, 1)*np.clip((r-g)/mx*7+.1, 0, 1); rgb = np.stack([r, g, b+(np.minimum(b, r*.93+g*.02)-b)*lav], -1); b = rgb[..., 2]  # 그늘의 꽃잎이 보랏빛이 되지 않게
    pink = (np.clip((r-g)/mx*5-.35, 0, 1)*np.clip((b-g)/mx*8+.15, 0, 1))[..., None]; rgb = rgb*(1-pink)+(L[..., None]+(rgb-L[..., None])*E('PALE', .72))*E('LIFT', 1.95)*pink
    d = np.linalg.norm(P3-[E('CX', .15), cam_y, E('CZ', 1.95)], axis=-1); sky = np.abs(P3).sum(-1) < 1e-6; d = np.where(sky, 90, d); f = 1-np.exp(-np.maximum(d-9, 0)/E('FOG', 240.)); f = np.where(sky, E('HAZE', .6)*np.exp(-np.maximum(D[..., 2], 0)*9.), f); rgb = rgb*(1-f[..., None])+np.array([1., .905, .885])*E('FC', 1.05)*f[..., None]
    rgb = post.bloom(rgb.astype(np.float32), .10); return post.agx(rgb, ev=E('EV', .75), slope=1.10, power=1.18, sat=1.18)
post.finish(done(rgb.astype(np.float32), P3), out+'.jpg', grain=.005); post.finish(done(rgb.astype(np.float32), P3), out+'.png', grain=.005)
