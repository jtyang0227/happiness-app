# 나무 — 바늘잎나무와 고사목을 셈으로 만들고, 점마다 심는다(지오메트리 노드 인스턴스)
import sys; sys.path.insert(0, '/tmp/bl/s')
from common import *
def tri_mesh(name, V, F, mats=None, mi=None):
    me = bpy.data.meshes.new(name); V = np.asarray(V, np.float32); F = np.asarray(F, np.int32)
    me.vertices.add(len(V)); me.vertices.foreach_set('co', V.ravel()); me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.ravel())
    me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, F.size, 3, dtype=np.int32))
    for m in mats or []: me.materials.append(m)
    if mi is not None: me.polygons.foreach_set('material_index', np.asarray(mi, np.int32))
    me.update(); return bpy.data.objects.new(name, me)
def conifer(name, h, rng, whorls, twigs, mats, wide=.17, bare=0., sweep=0., snow=0.):
    """키 h(미터). whorls 층마다 가지를 돌려 내고, 가지마다 잔가지를 양쪽으로 낸다"""
    V, F, M = [], [], []
    def add(p, f, m): b = len(V); V.extend(p); F.extend([[b+i for i in t] for t in f]); M.extend([m]*len(f))
    lean = rng.normal(size=2)*.012*h
    def ax(z): return np.array([lean[0]*(z/h)**2, lean[1]*(z/h)**2, z])
    r0 = .013*h; ring = 7; lev = np.array([-.03, .1, .3, .55, .8, 1.0])*h; a = np.arange(ring)*2*math.pi/ring; b = len(V)
    for z in lev: c = ax(max(z, 0)); c[2] = z; r = r0*max(.05, 1-max(z, 0)/h)**.9; V.extend([c+np.array([math.cos(t)*r, math.sin(t)*r, 0]) for t in a])
    for k in range(len(lev)-1):
        for i in range(ring): p = b+k*ring+i; q = b+k*ring+(i+1) % ring; F += [[p, q, q+ring], [p, q+ring, p+ring]]; M += [1, 1]
    ph = rng.random()*6.28; skirt = .03+.07*rng.random()
    for k in range(whorls):
        u = (k+rng.random()*.5)/whorls; z = h*(skirt+(1-skirt)*u**.93); q = 1-z/h; R = wide*h*(q**.82)*(1-.55*math.exp(-u*9)*.6)+.012*h*(q > .02); nb = 5+int(rng.random()*2.2) if q > .06 else 3; ph += .9+rng.random()*.6
        for b_ in range(nb):
            if rng.random() < bare+.05: continue
            az = ph+b_*2*math.pi/nb+rng.normal()*.16; L = R*(.68+.5*rng.random())*(1+sweep*math.cos(az)); 
            if L < .02*h*.4: L = .012*h
            sl = -.42+.95*u+rng.normal()*.07; d = np.array([math.cos(az), math.sin(az), 0]); s = np.array([-d[1], d[0], 0]); c = ax(z)
            def P(t): return c+d*L*t+np.array([0, 0, sl*L*t-.30*L*t*t*(1-u)+.16*L*t**3])
            w = .055*L+.03; pts = [P(t) for t in (0, .4, .75, 1.0)]; ws = [w*.6, w, w*.7, 0]
            p = [];  [p.extend([x-s*ww, x+s*ww]) for x, ww in zip(pts, ws)]
            add(p, [[0, 1, 3], [0, 3, 2], [2, 3, 5], [2, 5, 4], [4, 5, 7]], 0)
            fin = (.075*L+.05)*(1.0 if twigs > 4 else 2.6); hs = [fin*.7, fin*1.1, fin*.8, .02]; p = []; [p.extend([x+np.array([0, 0, .35*hh]), x-np.array([0, 0, hh*(.8+.5*rng.random())])]) for x, hh in zip(pts, hs)]
            add(p, [[0, 1, 3], [0, 3, 2], [2, 3, 5], [2, 5, 4], [4, 5, 7], [4, 7, 6]], 0)
            for j in range(twigs):
                t = (j+.6+.5*rng.random())/(twigs+.4); o = P(t); l = L*(.50*(1-t)**.75+.09)*(.75+.5*rng.random()); e = (.30*L+.16)/max(1.0, twigs*.36)*(.8+.4*rng.random())
                for sd in (-1, 1):
                    an = 1.0+.25*rng.normal(); dr = d*math.cos(an)+s*sd*math.sin(an); tip = o+dr*l+np.array([0, 0, -(.22+.55*rng.random()*(1-u*.7))*l]); f = d*e*.5; vv = np.array([0, 0, e])
                    add([o-f, o+f, tip, o+vv*.35, o-vv*(.7+.6*rng.random())], [[0, 1, 2], [3, 4, 2]], 0)
    t0 = ax(h); add([t0+np.array([.005*h, 0, -.02*h]), t0+np.array([-.003*h, .004*h, -.02*h]), t0+np.array([-.003*h, -.004*h, -.02*h]), t0+np.array([0, 0, .035*h])], [[0, 1, 3], [1, 2, 3], [2, 0, 3]], 0)
    return tri_mesh(name, V, F, mats, M)
def snag(name, h, rng, mats):
    V, F = [], []; ring = 6
    def limb(a, b, ra, rb, bend):
        n = 5; base = len(V); d = b-a; u = np.cross(d, [0.3, .2, 1.]); u /= np.linalg.norm(u)+1e-9; v = np.cross(d, u); v /= np.linalg.norm(v)+1e-9
        for i in range(n+1):
            t = i/n; c = a+d*t+bend*math.sin(t*math.pi); r = ra+(rb-ra)*t
            V.extend([c+(u*math.cos(g)+v*math.sin(g))*r for g in np.arange(ring)*2*math.pi/ring])
        for i in range(n):
            for k in range(ring): p = base+i*ring+k; q = base+i*ring+(k+1) % ring; F.extend([[p, q, q+ring], [p, q+ring, p+ring]])
    top = np.array([rng.normal()*.05*h, rng.normal()*.05*h, h]); limb(np.zeros(3), top, .02*h, .003*h, rng.normal(size=3)*.02*h)
    for _ in range(13):
        t = .3+.68*rng.random(); o = top*t; az = rng.random()*6.28; L = h*.26*(1.1-t)*(.6+.8*rng.random()); e = o+np.array([math.cos(az)*L, math.sin(az)*L, L*(.15+.7*rng.random())]); limb(o, e, .008*h*(1.1-t), .001*h, rng.normal(size=3)*.08*L)
        for _ in range(2): q = .4+.5*rng.random(); m = o+(e-o)*q; az2 = az+rng.normal()*.9; l = L*.4; limb(m, m+np.array([math.cos(az2)*l, math.sin(az2)*l, l*.5]), .003*h*(1.1-t), .0006*h, np.zeros(3))
    return tri_mesh(name, V, F, mats)
def plant(name, P, scale, rot, idx, kinds):
    """점 P(N,3)에 kinds[idx]를 심는다"""
    s = bpy.context.scene; me = bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co', np.asarray(P, np.float32).ravel()); me.update()
    o = bpy.data.objects.new(name, me); s.collection.objects.link(o)
    for k, t, v in (('sc', 'FLOAT', scale), ('ro', 'FLOAT', rot), ('ix', 'INT', idx)): a = me.attributes.new(k, t, 'POINT'); a.data.foreach_set('value', np.asarray(v, np.int32 if t == 'INT' else np.float32))
    col = bpy.data.collections.new(name+'-kinds'); [col.objects.link(k) for k in kinds]
    g = bpy.data.node_groups.new(name, 'GeometryNodeTree'); g.interface.new_socket('G', in_out='INPUT', socket_type='NodeSocketGeometry'); g.interface.new_socket('G', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    A = g.nodes.new; L = g.links.new; gi = A('NodeGroupInput'); go = A('NodeGroupOutput'); ip = A('GeometryNodeInstanceOnPoints'); ci = A('GeometryNodeCollectionInfo'); ci.inputs['Collection'].default_value = col; ci.inputs['Separate Children'].default_value = True; ci.inputs['Reset Children'].default_value = True
    def at(n, t): a = A('GeometryNodeInputNamedAttribute'); a.data_type = t; a.inputs['Name'].default_value = n; return [x for x in a.outputs if x.enabled and x.name == 'Attribute'][0]
    cx = A('ShaderNodeCombineXYZ'); L(at('ro', 'FLOAT'), cx.inputs['Z']); L(gi.outputs[0], ip.inputs['Points']); L(ci.outputs[0], ip.inputs['Instance']); ip.inputs['Pick Instance'].default_value = True; L(at('ix', 'INT'), ip.inputs['Instance Index']); L(at('sc', 'FLOAT'), ip.inputs['Scale'])
    e2r = A('FunctionNodeEulerToRotation') if hasattr(bpy.types, 'FunctionNodeEulerToRotation') else None
    if e2r: L(cx.outputs[0], e2r.inputs[0]); L(e2r.outputs[0], ip.inputs['Rotation'])
    else: L(cx.outputs[0], ip.inputs['Rotation'])
    L(ip.outputs[0], go.inputs[0]); m = o.modifiers.new('g', 'NODES'); m.node_group = g; return o
def needle_mat(name='needle', col=(.040, .060, .028), trans=.28, var=.5, snow=0.):
    m, n = material(name); oi = n('ShaderNodeObjectInfo'); geo = n('ShaderNodeNewGeometry')
    v = n.ramp(oi.outputs['Random'], [(0, tuple(c*(1-var*.6) for c in col)+(1,)), (.6, col+(1,)), (1, (col[0]*1.9, col[1]*1.45, col[2]*1.1, 1))], 'LINEAR')
    if snow: v = n('ShaderNodeMix', _data_type='RGBA', i0=n.math('MULTIPLY', n('ShaderNodeSeparateXYZ', i0=geo.outputs['Normal']).outputs[2], snow, clamp=True) if 0 else snow, i6=v, i7=(.8, .84, .9, 1)).outputs[2]
    d = n('ShaderNodeBsdfDiffuse', Color=v); t = n('ShaderNodeBsdfTranslucent', Color=v); mx = n('ShaderNodeMixShader', i0=trans); n.link(d.outputs[0], mx.inputs[1]); n.link(t.outputs[0], mx.inputs[2]); n('ShaderNodeOutputMaterial', Surface=mx); return m
def bark_mat(name='bark', col=(.10, .085, .07)):
    m, n = material(name); n('ShaderNodeOutputMaterial', Surface=n('ShaderNodeBsdfDiffuse', Color=col+(1,))); return m
if __name__ == '__main__':
    s = reset(); setup(s, 1100, 520, 24); rng = np.random.default_rng(3); mats = [needle_mat(), bark_mat()]
    ks = [conifer('c%d' % i, 18, rng, 58, 8, mats, wide=w, bare=b) for i, (w, b) in enumerate([(.17, .0), (.13, .08), (.20, .15)])]+[conifer('l0', 18, rng, 24, 2, mats), snag('sn', 14, rng, [bark_mat('dead', (.3, .28, .26))])]
    print([len(k.data.polygons) for k in ks]); P = np.array([[-15+8*i, 0, 0] for i in range(5)]); plant('t', P, np.ones(5), np.arange(5)*1., np.arange(5), ks)
    camera(s, (1, -60, 8), (1, 0, 9), lens=48); wd, n = world(s); n('ShaderNodeOutputWorld', Surface=n('ShaderNodeBackground', Color=(.55, .66, .85, 1), Strength=.9))
    l = bpy.data.lights.new('s', 'SUN'); l.energy = 5; l.color = (1, .7, .5); o = bpy.data.objects.new('s', l); o.rotation_euler = (1.3, 0, 2.2); s.collection.objects.link(o); render(s, '/tmp/bl/o/trees.png')
