# 비 오는 거리 — 젖은 길에 번지는 불빛과 우산 든 사람. 사용: rain.py <너비> <높이> <샘플> <나갈 경로> [tall]
import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE)
from common import *; import post; from cabin import Kit, wood_mat
W, H, SPP, out = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]; TALL = 'tall' in sys.argv; t0 = time.time(); E = lambda k, d: float(os.environ.get(k, d)); rng = np.random.default_rng(int(E('SEED', 7)))
s = reset(); setup(s, W, H, SPP, 5); LENS = 85; FD = E('FD', 20.); SW = E('SW', 4.5 if not TALL else 3.5); EYE = np.array([0, 0, E('EZ', .88)]); PITCH = math.radians(E('PI', 1.75 if not TALL else 4.3)); PX = E('PX', .85 if not TALL else .25)
cam = camera(s, EYE, EYE+np.array([E('YA', 0.), 1, math.tan(PITCH)]), lens=LENS, fstop=E('FS', .50 if not TALL else .60), focus=FD)
def emit(name, col, k, mode=0):
    m, n = material(name); g = n('ShaderNodeNewGeometry').outputs['Position']; c = (*col, 1); e = n('ShaderNodeEmission', Color=c, Strength=k)
    if mode == 1:   # 가게 안: 선반과 물건처럼 얼룩진 빛
        mp = n('ShaderNodeMapping', Vector=g); mp.inputs['Scale'].default_value = (1.6, 1.6, 3.2); v = n('ShaderNodeTexVoronoi', Vector=mp, Scale=1.5); h = n('ShaderNodeHueSaturation', Saturation=.55, Value=1., Color=v.outputs['Color']); a = n('ShaderNodeMix', _data_type='RGBA', _blend_type='MULTIPLY', i0=.75, i6=c, i7=h.outputs[0]); ns = n('ShaderNodeTexNoise', Vector=g, Scale=.8, Detail=2.).outputs[0]
        n.link(a.outputs[2], e.inputs[0]); n.link(n.math('MULTIPLY', n.math('POWER', ns, 2.2), k*4.5), e.inputs[1])
    if mode == 2:   # 간판: 글자 없이 칸마다 밝기가 다른 빛 상자
        sx = n('ShaderNodeSeparateXYZ', i0=g); bd = n.math('POWER', n.math('ABSOLUTE', n.math('SINE', n.math('MULTIPLY', sx.outputs[2], 8.3))), 1.5); ns = n('ShaderNodeTexNoise', Vector=g, Scale=.55, Detail=1.).outputs[0]; n.link(n.math('MULTIPLY', n.math('MULTIPLY_ADD', bd, .55, .55), n.math('MULTIPLY', n.math('MULTIPLY_ADD', ns, 2.4, -.35, clamp=False), k)), e.inputs[1])
    n('ShaderNodeOutputMaterial', Surface=e); return m
def wall_mat(name, a, b, sc):
    m, n = material(name); g = n('ShaderNodeNewGeometry').outputs['Position']; ns = n('ShaderNodeTexNoise', Vector=g, Scale=sc, Detail=6., Roughness=.65).outputs[0]; d = n('ShaderNodeBsdfDiffuse', Color=n.ramp(ns, [(.3, a), (.7, b)])); gl = n('ShaderNodeBsdfGlossy', Roughness=.35, Normal=n('ShaderNodeBump', Strength=.4, Distance=.02, Height=ns)); mx = n('ShaderNodeMixShader', i0=.05); n.link(d.outputs[0], mx.inputs[1]); n.link(gl.outputs[0], mx.inputs[2]); n('ShaderNodeOutputMaterial', Surface=mx); return m
def cloth(name, col, rough=.45, trans=None):
    m, n = material(name); g = n('ShaderNodeNewGeometry').outputs['Position']; ns = n('ShaderNodeTexNoise', Vector=g, Scale=70., Detail=3.).outputs[0]; bu = n('ShaderNodeBump', Strength=.25, Distance=.01, Height=ns); a = n('ShaderNodeBsdfDiffuse', Color=(*col, 1))
    if trans: q = n('ShaderNodeBsdfTranslucent', Color=(*trans, 1)); x = n('ShaderNodeMixShader', i0=.72); n.link(a.outputs[0], x.inputs[1]); n.link(q.outputs[0], x.inputs[2]); a = x
    gl = n('ShaderNodeBsdfGlossy', Roughness=rough, Normal=bu); lw = n('ShaderNodeLayerWeight', Blend=.5, Normal=bu).outputs['Facing']; f = n.math('MULTIPLY_ADD', n.math('POWER', lw, 5.), .55 if trans else .85, .025 if trans else .035); mx = n('ShaderNodeMixShader', i0=f); n.link(a.outputs[0], mx.inputs[1]); n.link(gl.outputs[0], mx.inputs[2]); n('ShaderNodeOutputMaterial', Surface=mx); return m
warm = [(1, .50, .17), (1, .60, .28), (1, .42, .12), (1, .70, .42)]; neon = [(1, .06, .05), (.05, .75, 1), (1, .20, .55), (.12, 1, .45), (1, .62, .08), (.30, .32, 1), (1, .9, .75), (.95, .30, .05)]
mats = {'shop%d' % i: emit('shop%d' % i, c, 1.5*E('KS', 1), 1) for i, c in enumerate(warm)}; mats.update({'neon%d' % i: emit('neon%d' % i, c, 1.15*E('KN', 1), 2) for i, c in enumerate(neon)}); mats.update({'lit%d' % i: emit('lit%d' % i, c, .9*E('KL', 1)) for i, c in enumerate([(1, .62, .30), (.75, .88, 1), (1, .75, .5)])})
mats.update({'tube%d' % i: emit('tube%d' % i, c, 9.*E('KT', 1)) for i, c in enumerate(neon)}); mats.update({'item%d' % i: cloth('item%d' % i, c, .3) for i, c in enumerate([(.30, .05, .03), (.03, .12, .10), (.35, .28, .10), (.25, .25, .24), (.02, .02, .025), (.05, .07, .20)])}); mats.update(leaf=cloth('leaf', (.018, .050, .014), .35, (.06, .16, .03)), clay=wall_mat('clay', (.10, .04, .025), (.20, .09, .05), 6), cold=emit('cold', (.80, .92, 1), 1.9)); mats.update(bulb=emit('bulb', (1, .58, .22), 42*E('KB', 1)), head=emit('head', (.92, .96, 1), 210*E('KH', 1)), tail=emit('tail', (1, .03, .015), 26), lamp=emit('lamp', (1, .78, .52), 34*E('KP', 1)), wire=wall_mat('wire', (.004, .004, .004), (.008, .008, .008), 5), metal=wall_mat('metal', (.03, .032, .035), (.09, .09, .095), 3), frame=wall_mat('frame', (.02, .02, .022), (.06, .06, .06), 4), glass=cloth('glass', (.004, .006, .009), .05), car=cloth('car', (.012, .013, .017), .10))
WL = [((.045, .020, .014), (.12, .050, .034), 3.), ((.06, .06, .058), (.16, .155, .15), 1.2), ((.10, .088, .070), (.22, .19, .15), .9), ((.025, .028, .034), (.07, .075, .085), 1.5), ((.07, .055, .042), (.15, .115, .085), 2.)]; mats.update({'wall%d' % i: wall_mat('wall%d' % i, *w) for i, w in enumerate(WL)}); AW = [(.30, .03, .025), (.02, .10, .07), (.03, .05, .16), (.34, .26, .16), (.05, .05, .055)]; mats.update({'awn%d' % i: cloth('awn%d' % i, c, .5, tuple(min(1, 1.6*v) for v in c)) for i, c in enumerate(AW)})
k = Kit((0, 0, 0), 0.); R = lambda: rng.random(); BEND = E('BE', .00125)
def bx(m, side, y, off, z, sy, sx, sz): k.box(m, [side*(SW+off)+BEND*max(0, y-26)**2, y, z], [sx, sy, sz])
def sign(side, y, off, z, sy, sz, c, kind):
    """글자 없는 간판: 0 빛 상자 + 알 수 없는 도형, 1 어두운 판에 네온 관"""
    F = -.09; c2 = 'tube%d' % rng.integers(8); d2 = 'item4'
    if kind == 0:
        bx('frame', side, y, off, z, sy+.10, .15, sz+.10); bx('neon%d' % c, side, y, off, z, sy, .19, sz); a = -sz/2+.12
        while a < sz/2-.12:
            h = .06+.13*R(); ww = sy*(.25+.5*R()); bx(d2 if R() < .7 else c2, side, y+(R()-.5)*(sy-ww)*.8, off, z+a+h/2, ww, .21, h); a += h+.07+.10*R()
    else:
        bx('frame', side, y, off, z, sy, .12, sz); t_ = 'tube%d' % c; q = .035; Y, Z = sy/2-.07, sz/2-.07
        for s1 in (-1, 1): bx(t_, side, y+s1*Y, off+F, z, q, .03, 2*Z); bx(t_, side, y, off+F, z+s1*Z, 2*Y, .03, q)
        r_ = min(Y, Z)*.62
        for u in np.arange(-Z+r_*1.4, Z-r_*1.1, r_*2.5) if sz > sy else [0.]:
            for v in np.arange(-Y+r_*1.4, Y-r_*1.1, r_*2.5) if sy > sz else [0.]:
                m_ = rng.integers(3); an = np.arange(17)*math.pi/8; pts = [(math.cos(a_)*r_, math.sin(a_)*r_) for a_ in an] if m_ == 0 else [(-r_, -r_), (0, r_), (r_, -r_)] if m_ == 1 else [(-r_, 0), (r_, 0)]
                x_ = side*(SW+off+F)+BEND*max(0, y-26)**2; [k.log(c2, [x_, y+v+p_[0], z+u+p_[1]], [x_, y+v+q_[0], z+u+q_[1]], .016, 6) for p_, q_ in zip(pts[:-1], pts[1:])]
def proj(side, yy, o, z, hh, c):
    """벽에서 튀어나온 세로 간판 — 길 쪽에서 보이는 면(-y)에 도형을 둔다"""
    W_ = .50+.22*R(); of = o-.14-W_/2; bx('frame', side, yy, of, z, .20, W_+.08, hh+.08); bx('neon%d' % c, side, yy, of, z, .24, W_, hh); x_ = side*(SW+of)+BEND*max(0, yy-26)**2; a = -hh/2+.10; c2 = 'tube%d' % rng.integers(8)
    while a < hh/2-.10:
        q_ = R(); m2 = 'item4' if R() < .7 else c2
        if q_ < .38: r_ = W_*(.18+.17*R()); k.log(m2, [x_, yy-.12, z+a+r_], [x_, yy-.137, z+a+r_], r_, 22); (k.log('neon%d' % c, [x_, yy-.137, z+a+r_], [x_, yy-.142, z+a+r_], r_*.55, 18) if R() < .5 else None); a += 2*r_+.08+.08*R()
        elif q_ < .72: h = .045+.05*R(); n2 = int(1+3*R()); [k.box(m2, [x_+(R()-.5)*W_*.12, yy-.125, z+a+h/2+j_*(h+.045)], [W_*(.35+.4*R()), .02, h]) for j_ in range(n2)]; a += n2*(h+.045)+.09+.08*R()
        else: h = .16+.12*R(); ww = W_*(.3+.35*R()); k.box(m2, [x_, yy-.125, z+a+h/2], [ww, .02, h]); (k.box('neon%d' % c, [x_, yy-.137, z+a+h/2], [ww*.62, .02, h*.55]) if R() < .4 else None); a += h+.09+.12*R()
    k.box('frame', [side*(SW+o-.07)+BEND*max(0, yy-26)**2, yy, z+hh*.32], [.16, .05, .05]); k.box('frame', [side*(SW+o-.07)+BEND*max(0, yy-26)**2, yy, z-hh*.32], [.16, .05, .05])
def shop_in(side, c, w, o):
    """진열창: 선반과 물건, 매달린 등"""
    y0, y1 = c-.41*w+.08, c-.41*w+w*.62-.08
    for z_ in (.75, 1.22, 1.68): bx('frame', side, (y0+y1)/2, o-.06, z_, y1-y0, .10, .025)
    for z_ in (.37, .765, 1.235, 1.695):
        yy = y0+.05*R()
        while yy < y1-.08:
            a, h = .05+.16*R(), .07+.24*R()
            if R() < .78: bx('item%d' % rng.integers(6), side, yy+a/2, o-.07, z_+h/2, a, .09, h)
            yy += a+.015+.05*R()
    for i in range(int(2+3*R())): yy = y0+(y1-y0)*R(); x_ = side*(SW+o-.16)+BEND*max(0, yy-26)**2; z_ = 1.95+.2*R(); k.log('bulb', [x_, yy, z_], [x_, yy, z_-.07], .035, 8)
def vending(side, y, o):
    bx('metal', side, y, o-.45, .93, 1.0, .78, 1.86); bx('cold', side, y, o-.86, 1.18, .86, .05, 1.05)
    for j in range(4):
        for i in range(8): bx('item%d' % rng.integers(6), side, y-.37+.105*i, o-.90, .80+.27*j, .062, .05, .17)
    bx('neon%d' % rng.integers(8), side, y, o-.86, .38, .86, .05, .34)
def shrub(x, y, r):
    k.log('clay', [x, y, 0], [x, y, .38*r/.35], r*.62, 14); n_ = 420; D_ = rng.normal(size=(n_, 3)); D_ /= np.linalg.norm(D_, axis=1, keepdims=True); C = D_*(r*(.45+.6*rng.random((n_, 1))**.5))+[x, y, .38*r/.35+r*.85]; u = rng.normal(size=(n_, 3)); u /= np.linalg.norm(u, axis=1, keepdims=True); v = np.cross(D_+.6*rng.normal(size=(n_, 3)), u); v /= np.linalg.norm(v, axis=1, keepdims=True); l = r*.16*(.7+.6*rng.random((n_, 1))); V = np.stack([C-u*l, C+v*l*.45, C+u*l, C-v*l*.45], 1).reshape(-1, 3); k.add('leaf', V, [[4*i, 4*i+1, 4*i+2, 4*i+3] for i in range(n_)])
for side in (-1, 1):
    y = 13.+2*R()
    while y < 125:
        w = 4+3.4*R(); fl = int(2+3.4*R()); fh = 3.05+.3*R(); o = .35*R(); wl = 'wall%d' % rng.integers(5); c = y+w/2; bx(wl, side, c, o+2.5, fl*fh/2+.15, w-.06, 5., fl*fh+.3); bx('metal', side, c, o+2.4, fl*fh+.36, w+.05, 5.15, .14)
        sh = 'shop%d' % rng.integers(4)
        if R() < .84:                                                           # 1층 가게
            bx(sh, side, c-.1*w, o-.02, 1.32, w*.62, .06, 2.0); [bx('frame', side, c-.41*w+w*.62*i/4, o-.05, 1.32, .06, .10, 2.05) for i in range(5)]; bx('frame', side, c-.1*w, o-.05, .27, w*.64, .12, .16); bx('frame', side, c-.1*w, o-.05, 2.36, w*.64, .12, .1); bx(sh, side, c+.34*w, o-.02, 1.1, .8, .05, 1.9); bx('frame', side, c+.34*w, o-.05, 2.1, 1., .1, .1)
            shop_in(side, c, w, o)
            if R() < .85: sign(side, c, o-.12, 2.82, w*(.5+.3*R()), .46+.2*R(), rng.integers(8), int(R() < .4))
            if R() < .6:
                a = side*.55; A = 1.05; ca, sa = math.cos(a), math.sin(a); n_ = 7; m1, m2 = 'awn%d' % rng.integers(5), 'awn%d' % (3 if R() < .5 else rng.integers(5)); wd = w*.72
                for i in range(n_): k.box(m1 if i % 2 else m2, [side*(SW+o-A/2*.85)+BEND*max(0, c-26)**2, c-wd/2+wd*(i+.5)/n_, 2.42-.1], [A, wd/n_, .035], [[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]])
        else: bx('metal', side, c, o-.02, 1.3, w*.6, .06, 2.4)
        for f in range(1, fl):                                                  # 위층 창
            nw = int(2+2*R()); lit = R() < .75; [((lambda yy, on: (bx(('lit%d' % rng.integers(3)) if on else 'glass', side, yy, o-.01, f*fh+1.55, w/nw*.60, .05, 1.35), [bx('frame', side, yy+q*w/nw*.31, o-.03, f*fh+1.55, .07, .09, 1.45) for q in (-1, 0, 1)], bx('frame', side, yy, o-.06, f*fh+.84, w/nw*.68, .18, .07)))(y+w*(i+.5)/nw, lit and R() < .42)) for i in range(nw)]
            if R() < .5: bx('metal', side, y+w*(.2+.6*R()), o-.28, f*fh+.52, .85, .34, .6)
        for i in range(int(R()*2.6)):                                           # 세로 간판
            z0 = 3.4+.6*R(); hh = min(1.6+2.8*R(), fl*fh-z0+.3); 
            if hh > .8: yy = y+w*(.15+.7*R()); proj(side, yy, o, z0+hh/2, hh, rng.integers(8))
        x = side*(SW+o-.07)+BEND*max(0, c-26)**2; k.log('metal', [x, y+.12, 0], [x, y+.12, fl*fh], .05, 8); y += w+.02
for side, ys in ((-1, np.arange(24., 120, 23.)), (1, np.arange(33., 120, 26.))):   # 전봇대와 전선
    P = []
    for y in ys: x = side*(SW-.55)+BEND*max(0, y-26)**2; k.log('metal', [x, y, 0], [x, y, 9.2], .15, 12); [k.log('metal', [x-.9, y, z], [x+.9, y, z], .05, 6) for z in (8.6, 7.9)]; k.log('metal', [x-side*.32, y, 6.6], [x-side*.32, y, 7.5], .22, 12); P.append((x, y)); hx = x-side*1.5; k.log('metal', [x, y, 6.1], [hx, y, 6.5], .035, 6); k.box('metal', [hx, y, 6.52], [.6, .26, .10]); k.box('lamp', [hx, y, 6.46], [.5, .2, .03])
    for (xa, ya), (xb, yb) in zip(P[:-1], P[1:]):
        for dx, z in ((-.8, 8.65), (0, 8.65), (.8, 8.65), (-.6, 7.95), (.5, 7.95), (.1, 6.9), (.05, 6.7)):
            t = np.linspace(0, 1, 13); sg = .35+.5*R(); q = [[xa+dx+(xb-xa)*u, ya+(yb-ya)*u, z-4*sg*u*(1-u)] for u in t]; [k.log('wire', a, b, .013 if z > 7 else .024, 5) for a, b in zip(q[:-1], q[1:])]
for y in np.arange(27. if not TALL else 14.6, 95, 7.5 if not TALL else 6.4):                                                # 골목을 가로지르는 전구 줄
    x0 = BEND*max(0, y-26)**2; za, zb = 4.5+.7*R(), 4.5+.7*R(); sg = .7+.4*R(); f = lambda u: [x0-SW+2*SW*u, y+(R()-.5)*.02+1.2*(u-.5), za+(zb-za)*u-4*sg*u*(1-u)]; q = [f(u) for u in np.linspace(0, 1, 25)]; [k.log('wire', a, b, .009, 5) for a, b in zip(q[:-1], q[1:])]
    for u in np.linspace(.04, .96, int(2*SW/.55)): c = np.array(f(u)); k.log('wire', c, c-[0, 0, .07], .018, 6); k.log('bulb', c-[0, 0, .07], c-[0, 0, .15], .036, 8)
for sd, y_, o_ in ((-1, 41., .1), (1, 55., .1)): vending(sd, y_, o_)
for sd, y_, r_ in ((1, 18.2, .34), (1, 19.1, .27), (-1, 26.4, .36), (1, 24., .30), (-1, 31.5, .32), (1, 35., .36), (-1, 17.2, .30)): shrub(sd*(SW-.42)+BEND*max(0, y_-26)**2, y_, r_)
exec(open(HERE + '/rain_people.py').read())
person(k, (PX, FD), E('YW', .10), 'red', 1.)                                      # 주인공
for i, (x, y, yw, c) in enumerate([(-2.3, 37, 3.2, 'navy'), (-1.7, 37.6, 3.0, 'clear'), (2.7, 47, .1, 'yellow'), (.9, 63, 3.1, 'navy'), (-2.9, 58, 0., 'clear'), (3.4, 73, .1, 'navy')]): person(k, (x*(SW/4.5)+BEND*max(0, y-26)**2, y), yw, c, .95+.1*R(), i % 2 == 0)
def car(x, y, front):
    k.box('car', [x, y, .62], [1.78, 4.2, .62]); k.box('glass', [x, y+(.2 if front else -.2), 1.14], [1.52, 2.1, .52]); k.box('car', [x, y+(.2 if front else -.2), 1.42], [1.45, 1.8, .07]); yy = y-2.13
    for q in (-1, 1): k.log('wire', [x+q*.74, y-1.5, .32], [x+q*.90, y-1.5, .32], .32, 18); k.log('head' if front else 'tail', [x+q*.66, yy, .70], [x+q*.66, yy-.02, .70], .085 if front else .10, 14)
    if not front: k.box('tail', [x, yy, 1.30], [.4, .02, .05])
xc = lambda y: BEND*max(0, y-26)**2; car(xc(66)-1.35*(SW/4.5), 66, True); car(xc(84)+1.7*(SW/4.5), 84, False)
bx('wall3', 0, 134, -SW, 9, 1, 60, 18); [k.box('lit%d' % rng.integers(3), [xc(130)+x, 133.4, z], [1.4, .1, 1.3]) for x in np.arange(-24, 24, 2.6) for z in np.arange(2.5, 16, 3.1) if R() < .4]
mats.update(coat=cloth('coat', (.020, .022, .030), .42), pants=cloth('pants', (.010, .010, .013), .5), hair=cloth('hair', (.006, .005, .005), .30), skin=cloth('skin', (.30, .17, .12), .5), shoe=cloth('shoe', (.012, .009, .008), .16), scarf=cloth('scarf', (.20, .17, .13), .6), rib=wall_mat('rib', (.02, .02, .02), (.05, .05, .05), 4), red=cloth('red', (.42, .012, .010), .16, (.95, .045, .030)), navy=cloth('navy', (.012, .016, .04), .18, (.03, .05, .14)), clear=cloth('clear', (.12, .13, .14), .14, (.55, .6, .65)), yellow=cloth('yellow', (.40, .24, .02), .18, (.95, .62, .06)))
k.done(s, mats, ('coat', 'pants', 'hair', 'skin', 'shoe', 'scarf', 'red', 'navy', 'clear', 'yellow', 'bulb', 'item0')); print('built', {a: len(b[1]) for a, b in k.g.items() if len(b[1]) > 4000}, round(time.time()-t0, 1))
# 젖은 길: 아스팔트 알갱이, 고인 물, 빗방울 동그라미
N = 2048; TS = 6.; h = np.zeros((N, N), np.float32); g = np.random.default_rng(3); px = TS/N
for _ in range(int(E('RN', 1500))):
    cx, cy = g.random(2)*N; a = g.random(); Rr = (.006+.13*a**.8)/px; lam = (.010+.012*a)/px; w_ = int(Rr+3*lam)+2; yy, xx = np.mgrid[-w_:w_+1, -w_:w_+1]; r = np.hypot(xx+cx % 1, yy+cy % 1); p = (r-Rr)/lam; v = (1-a)**1.3*np.exp(-(p*.9)**2)*np.cos(2*math.pi*p); iy = (np.arange(-w_, w_+1)+int(cy)) % N; ix = (np.arange(-w_, w_+1)+int(cx)) % N; h[np.ix_(iy, ix)] += v
im = bpy.data.images.new('rings', N, N, float_buffer=True, is_data=True); im.pixels.foreach_set(np.repeat((h*.5+.5)[..., None], 4, 2).astype(np.float32).ravel()); im.update()
o = grid_mesh('road', *np.meshgrid(np.linspace(-40, 60, 3), np.linspace(-5, 200, 3)), np.zeros((3, 3))); m, n = material('road'); g_ = n('ShaderNodeNewGeometry'); P = g_.outputs['Position']; mp = n('ShaderNodeMapping', Vector=P); mp.inputs['Scale'].default_value = (1/TS, 1/TS, 1); rg = n('ShaderNodeTexImage', Vector=mp, _image=im, _interpolation='Cubic').outputs[0]
pn = n('ShaderNodeTexNoise', Vector=P, Scale=.42, Detail=5., Roughness=.55).outputs[0]; pud = n.math('MULTIPLY', n.math('SUBTRACT', pn, E('PU', .505)), 14., clamp=True); gr = n('ShaderNodeTexNoise', Vector=P, Scale=95., Detail=3., Roughness=.6).outputs[0]; gv = n('ShaderNodeTexVoronoi', Vector=P, Scale=70.).outputs[0]; un = n('ShaderNodeTexNoise', Vector=P, Scale=2.1, Detail=4.).outputs[0]
dry = n.math('SUBTRACT', 1., pud); hh = n.math('ADD', n.math('ADD', n.math('MULTIPLY', n.math('MULTIPLY', gr, dry), .0050), n.math('MULTIPLY', n.math('MULTIPLY', gv, dry), .0040)), n.math('ADD', n.math('MULTIPLY', n.math('MULTIPLY', un, dry), .016), n.math('MULTIPLY', rg, n.math('MULTIPLY_ADD', pud, .0010, .0004))))
bu = n('ShaderNodeBump', Strength=E('BS', .55), Distance=1., Height=hh); sp = n('ShaderNodeSeparateXYZ', i0=P); ln = n.math('LESS_THAN', n.math('ABSOLUTE', n.math('SUBTRACT', n.math('ABSOLUTE', sp.outputs[0]), SW-1.15)), .065); ln = n.math('MULTIPLY', ln, n.math('MULTIPLY', n.math('SUBTRACT', n('ShaderNodeTexNoise', Vector=P, Scale=7., Detail=5.).outputs[0], .38), 6., clamp=True))
col = n('ShaderNodeMix', _data_type='RGBA', i0=ln, i6=n.ramp(gr, [(.3, (.003, .003, .004)), (.75, (.013, .013, .015))]), i7=(.30, .27, .20, 1)).outputs[2]; df = n('ShaderNodeBsdfDiffuse', Color=col, Normal=bu); gl = n('ShaderNodeBsdfGlossy', Color=(.95, .97, 1, 1), Roughness=n.math('MULTIPLY_ADD', dry, E('RO', .17), .03), Normal=bu); fr = n('ShaderNodeFresnel', IOR=1.33, Normal=bu); mx = n('ShaderNodeMixShader', i0=fr); n.link(df.outputs[0], mx.inputs[1]); n.link(gl.outputs[0], mx.inputs[2]); n('ShaderNodeOutputMaterial', Surface=mx); o.data.materials.append(m)
for (x_, y_, z_), c_, P_, sz_ in (((PX+1.6, FD+5.5, 4.4), (1, .66, .34), 210, .9), ((PX-2.6, FD+4., 3.6), (.45, .75, 1), 90, .7), ((PX-.2, FD+1.6, 3.0), (1, .72, .45), 26, .5)):
    L_ = bpy.data.lights.new('rim', 'AREA'); L_.energy = P_*E('RM', 1); L_.color = c_; L_.size = sz_; o_ = bpy.data.objects.new('rim', L_); s.collection.objects.link(o_); o_.location = (x_, y_, z_); from mathutils import Vector; o_.rotation_euler = (Vector((PX, FD, 1.5))-Vector((x_, y_, z_))).to_track_quat('-Z', 'Y').to_euler(); o_.visible_camera = False; o_.visible_glossy = False
wd, n = world(s); n('ShaderNodeOutputWorld', Surface=n('ShaderNodeBackground', Color=(.10, .15, .30, 1), Strength=E('SK', .028)))
D = cam_rays(s, W, H); rgb, pos, al = render_exr(s, out+'.exr'); np.savez(out+'.npz', rgb=rgb, pos=pos, a=al, D=D, eye=EYE, fx=LENS/36*max(W, H), M=np.array(s.camera.matrix_world.to_3x3(), np.float32), fd=FD); print('t', round(time.time()-t0, 1)); exec(open(HERE + '/rain_post.py').read()); print('all', round(time.time()-t0, 1))
