# 물가의 통나무집 — 통나무, 눈 덮인 지붕, 불 켜진 창, 나루터와 등불
import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE)
from common import *
class Kit:
    """상자·통나무를 모아 재질마다 한 덩어리로 만든다. 자리는 집 좌표(x 너비, y 깊이, 앞이 -y)"""
    def __init__(self, loc, yaw): self.g = {}; self.L = np.array(loc, float); c, s = math.cos(yaw), math.sin(yaw); self.R = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.]])
    def w(self, P): return np.asarray(P, float)@self.R.T+self.L
    def add(self, mat, V, F): v, f = self.g.setdefault(mat, ([], [])); b = len(v); v.extend(self.w(V).tolist()); f.extend([[b+i for i in q] for q in F])
    def box(self, mat, c, sz, rot=None):
        h = np.array(sz)/2; V = np.array([[x, y, z] for z in (-1, 1) for y in (-1, 1) for x in (-1, 1)])*h
        if rot is not None: V = V@np.array(rot).T
        self.add(mat, V+np.array(c), [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]])
    def log(self, mat, a, b, r, k=10):
        a, b = np.array(a, float), np.array(b, float); d = (b-a)/np.linalg.norm(b-a); u = np.cross(d, [.1, .2, 1.]); u /= np.linalg.norm(u); v = np.cross(d, u); t = np.arange(k)*2*math.pi/k; c = np.cos(t)[:, None]*u+np.sin(t)[:, None]*v
        self.add(mat, np.vstack([a+c*r, b+c*r]), [[i, (i+1) % k, k+(i+1) % k, k+i] for i in range(k)]+[list(range(k))[::-1], list(range(k, 2*k))])
    def grid(self, mat, X, Y, Z): h, w = X.shape; self.add(mat, np.stack([X, Y, Z], -1).reshape(-1, 3), [[j*w+i, j*w+i+1, (j+1)*w+i+1, (j+1)*w+i] for j in range(h-1) for i in range(w-1)])
    def done(self, s, mats, smooth=()):
        for k, (V, F) in self.g.items():
            me = bpy.data.meshes.new(k); me.from_pydata(V, [], F); me.materials.append(mats[k]); me.update(); o = bpy.data.objects.new(k, me); s.collection.objects.link(o)
            if k in smooth: me.polygons.foreach_set('use_smooth', [True]*len(me.polygons))
def glow_mat(name, col, k, pane=False):
    m, n = material(name); e = n('ShaderNodeEmission', Color=(*col, 1), Strength=k)
    if pane:   # 창 안쪽: 가운데가 밝고 위가 어두운 방 안의 불빛
        tc = n('ShaderNodeNewGeometry'); ns = n('ShaderNodeTexNoise', Vector=tc.outputs['Position'], Scale=1.7, Detail=3.); r = n.ramp(ns.outputs[0], [(.32, (col[0]*.35, col[1]*.25, col[2]*.2)), (.62, col)]); n.link(r.outputs[0], e.inputs[0])
    n('ShaderNodeOutputMaterial', Surface=e); return m
def wood_mat(name, a, b, scale=9.):
    m, n = material(name); g = n('ShaderNodeNewGeometry'); ns = n('ShaderNodeTexNoise', Vector=g.outputs['Position'], Scale=scale, Detail=5., Roughness=.7); c = n.ramp(ns.outputs[0], [(.3, a), (.7, b)]); n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfDiffuse', Color=c, Normal=n('ShaderNodeBump', Strength=.5, Distance=.02, Height=ns.outputs[0]))); return m
def cabin(s, loc, yaw, snow, KW=1.0):
    k = Kit(loc, yaw); W, D, Hw, r = 6.4, 7.0, 2.55, .13; hx, hy = W/2, D/2; sl = .86; ridge = Hw+hx*sl; n = 11; rng = np.random.default_rng(4)
    for i in range(n):
        z = .12+i*.235; e = .28
        for y in (-hy, hy): k.log('log', [-hx-e, y, z], [hx+e, y, z], r*(1+.06*rng.normal()))
        for x in (-hx, hx): k.log('log', [x, -hy-e, z+.115], [x, hy+e, z+.115], r*(1+.06*rng.normal()))
    z = Hw+.1
    while z < ridge-.2:
        w = (ridge-z)/sl; [k.log('log', [-w, y, z], [w, y, z], r) for y in (-hy, hy)]; z += .235
    ov, of, ob = .75, 1.35, .6                                                    # 처마와 앞 지붕
    th = math.atan(sl); L = (hx+ov)/math.cos(th)
    for q in (-1, 1): c, s_ = math.cos(th*q), math.sin(th*q); k.box('plank', [q*(hx+ov)/2, (ob-of)/2, ridge-(hx+ov)/2*sl+.09], [L+.06, D+of+ob, .11], [[c, 0, s_], [0, 1, 0], [-s_, 0, c]])
    for y in (-hy-of+.12, -hy-.2): k.log('log', [0, y, ridge-.12], [0, y+.2, ridge-.12], .1)
    for x in (-hx, hx): k.log('log', [x, -hy-of+.25, 0], [x, -hy-of+.25, Hw], .085); 
    k.log('log', [-hx-.2, -hy-of+.25, Hw], [hx+.2, -hy-of+.25, Hw], .09)
    u = np.linspace(-1, 1, 65); u = np.sign(u)*np.abs(u)**.8; x = u*(hx+ov+.07); y = np.linspace(-hy-of-.05, hy+ob+.05, 70); X, Y = np.meshgrid(x, y); e = np.minimum(np.minimum(hx+ov+.07-np.abs(X), Y-y[0]), y[-1]-Y); nz = sum(np.sin(X*a+Y*b+c)*d for a, b, c, d in ((1.1, .7, 0, .04), (.5, 1.9, 2, .035), (2.7, 1.3, 1, .02)))
    T = (.46+nz)*(1-np.exp(-np.maximum(e, 0)/.13)); k.grid('snow', X, Y, ridge+.12-np.sqrt(X*X+.16)*sl+.33*.4*sl+T)
    k.box('stone', [1.55, 1.1, ridge+.15], [.85, .75, 2.2]); k.grid('snow', *(lambda A, B: (A, B, ridge+1.25+.22*(1-np.exp(-np.minimum(.47-np.abs(A-1.55), .42-np.abs(B-1.1))/.1))))(*np.meshgrid(np.linspace(1.08, 2.02, 12), np.linspace(.68, 1.52, 12))))
    yf = -hy-r-.05
    def win(x, z, w, h, nx, nz_):
        k.box('pane', [x, yf+.05, z], [w, .04, h]); f = .085
        for q in (-1, 1): k.box('frame', [x+q*(w/2+f/2), yf, z], [f, .14, h+2*f]); k.box('frame', [x, yf, z+q*(h/2+f/2)], [w+2*f, .14, f])
        for i in range(1, nx): k.box('frame', [x-w/2+w*i/nx, yf+.01, z], [.04, .06, h])
        for i in range(1, nz_): k.box('frame', [x, yf+.01, z-h/2+h*i/nz_], [w, .06, .04])
        k.box('snow', [x, yf-.03, z-h/2-f+.05], [w+.22, .16, .09])
    win(-1.95, 1.45, 1.15, 1.05, 2, 2); win(1.95, 1.45, 1.15, 1.05, 2, 2); win(0, 3.55, .8, .8, 2, 2)
    k.box('door', [0, yf+.02, 1.03], [1.0, .1, 2.06]); k.box('pane', [0, yf-.035, 1.55], [.46, .02, .42]); k.box('frame', [0, yf-.05, 1.55], [.035, .03, .42]); [k.box('frame', [q*.56, yf, 1.06], [.11, .15, 2.2]) for q in (-1, 1)]; k.box('frame', [0, yf, 2.15], [1.25, .15, .12])
    hxs = hx+r+.05                                                                 # 옆 창
    k.box('pane', [hxs-.05, .4, 1.45], [.04, 1.15, 1.0]); [k.box('frame', [hxs, .4+q*.62, 1.45], [.14, .09, 1.18]) for q in (-1, 1)]; [k.box('frame', [hxs, .4, 1.45+q*.54], [.14, 1.33, .09]) for q in (-1, 1)]; k.box('frame', [hxs-.01, .4, 1.45], [.05, .04, 1.0]); k.box('frame', [hxs-.01, .4, 1.45], [.05, 1.15, .04])
    for i in range(6): k.box('plank', [-hx+.3+i*(W-.6)/5, -hy-of/2+.1, .02], [(W-.6)/5-.03, of-.1, .08])
    for i in range(5):                                                             # 장작더미
        for j in range(9-i): k.log('log', [hx+.45, -1.6+j*.2+i*.1, .15+i*.17], [hx+1.0, -1.6+j*.2+i*.1, .15+i*.17], .09, 7)
    k.box('snow', [hx+.72, -.75, 1.02], [.62, 1.5, .16])
    warm = (1., .50, .165); mats = dict(log=wood_mat('log', (.055, .032, .018), (.15, .088, .046)), plank=wood_mat('plank', (.045, .030, .020), (.11, .072, .045)), frame=wood_mat('frame', (.09, .06, .04), (.17, .12, .08)), door=wood_mat('door', (.10, .035, .022), (.16, .06, .035)), stone=wood_mat('stone', (.05, .05, .05), (.17, .16, .15), 3.), pane=glow_mat('pane', warm, 1.5*KW, True), snow=snow)
    k.done(s, mats, ('log', 'snow'))
    for x, y, z, e in ((-1.95, -hy-.6, 1.5, 1.0), (1.95, -hy-.6, 1.5, 1.0), (0, -hy-.75, 2.15, .7), (hx+.8, .4, 1.5, .8)):
        l = bpy.data.lights.new('w', 'POINT'); l.energy = e*9*KW; l.color = (1, .52, .20); l.shadow_soft_size = .3; o = bpy.data.objects.new('w', l); o.location = k.w([x, y, z]); s.collection.objects.link(o); o.visible_glossy = False
    return k.w([1.55, 1.1, ridge+1.35])
def dock(s, a, b, snow, KW=1.0, zt=.55):
    """물가 a에서 물 위 b까지의 나루터(높이 zt), 끝에 등불"""
    a, b = np.array(a, float), np.array(b, float); d = b-a; L = np.hypot(*d); yaw = math.atan2(d[1], d[0]); k = Kit((a[0], a[1], 0), yaw); wd = 1.5; rng = np.random.default_rng(8); n = int(L/.17)
    for i in range(n): k.box('plank', [(i+.5)*.17, 0, zt+.006*rng.normal()], [.15, wd+.05*rng.normal(), .05])
    for q in (-1, 1): k.box('plank', [L/2, q*(wd/2-.14), zt-.12], [L, .1, .18])
    for i in range(4):
        for q in (-1, 1): x = L-.15-i*(L-.6)/3; h = zt+(.55 if i else .62); k.log('log', [x, q*(wd/2+.07), -1.2], [x+.02*rng.normal(), q*(wd/2+.07), h], .075); k.log('snow', [x, q*(wd/2+.07), h-.005], [x, q*(wd/2+.07), h+.10], .082)
    X, Y = np.meshgrid(np.linspace(.02, L-.03, 90), np.linspace(-wd/2-.02, wd/2+.02, 26)); e = np.minimum(np.minimum(X, L-X), wd/2+.02-np.abs(Y)); k.grid('snow', X, Y, zt+.03+(.13+.02*np.sin(X*3.1)+.015*np.sin(Y*7+X)-.085*np.exp(-(Y/.28)**2)*(.8+.4*np.sin(X*9)))*(1-np.exp(-np.maximum(e, 0)/.05)))
    px, py = L-.15, -(wd/2+.07); k.log('log', [px, py, zt], [px, py, zt+2.05], .055); k.log('log', [px, py, zt+1.98], [px-.5, py, zt+1.98], .03); c = np.array([px-.44, py, zt+1.62]); k.box('metal', c+[0, 0, .17], [.2, .2, .03]); k.box('metal', c+[0, 0, .25], [.09, .09, .12]); k.box('metal', c-[0, 0, .15], [.2, .2, .03]); [k.box('metal', c+[i*.085, j*.085, 0], [.014, .014, .3]) for i in (-1, 1) for j in (-1, 1)]; k.log('flame', c-[0, 0, .1], c+[0, 0, .1], .055)
    k.done(s, dict(plank=wood_mat('dplank', (.05, .036, .026), (.13, .09, .06)), log=wood_mat('dlog', (.05, .035, .024), (.12, .08, .05)), metal=wood_mat('metal', (.01, .01, .01), (.02, .02, .02)), flame=glow_mat('flame', (1., .52, .18), 14*KW), snow=snow), ('log',))
    l = bpy.data.lights.new('lan', 'POINT'); l.energy = 4.2*KW; l.color = (1, .52, .20); l.shadow_soft_size = .07; o = bpy.data.objects.new('lan', l); o.location = k.w(c); s.collection.objects.link(o); o.visible_glossy = False
    return k.w(c)
if __name__ == '__main__':
    s = reset(); setup(s, 1100, 620, 24, 4); sm, n = material('snow'); n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfDiffuse', Color=(.8, .84, .9, 1))); g = grid_mesh('g', *np.meshgrid(np.linspace(-40, 40, 9), np.linspace(-40, 40, 9)), np.zeros((9, 9))); g.data.materials.append(sm)
    cabin(s, (0, 0, .1), math.radians(-32), sm); dock(s, (-5, -9), (-12, -11), sm); camera(s, (-7, -25, 2.4), (-2, 0, 2.2), lens=36); wd, n = world(s); n('ShaderNodeOutputWorld', Surface=n('ShaderNodeBackground', Color=(.25, .55, .6, 1), Strength=.02)); t = time.time()
    rgb, pos, al = render_exr(s, WORK + '/cabin.exr'); import post, PIL.Image as I; im = post.agx(post.bloom(rgb, .08), ev=3.2, slope=1.1, power=1.25, sat=1.2); I.fromarray((im*255).astype(np.uint8)).save(WORK + '/cabin.png'); print(round(time.time()-t, 1))
