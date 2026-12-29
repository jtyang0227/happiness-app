from clouds import noise3
_R = noise3(96, 1.9, 77, 1.5, 48); _Rs = noise3(96, 1.2, 78, 6, 48)
def vol(V, x, y, z, s): k = V.shape[0]/s; return map_coordinates(V, [z*k, y*k, x*k], order=1, mode='grid-wrap', output=np.float32)
def rock(name, x, y, H, R, seed=0, taper=.45, lean=(0, 0), sx=1.0, nth=900, nz=900, base=-2.5, dome=7.):
    t = np.linspace(0, 1, int(nz*q)+80); th = np.linspace(0, 2*np.pi, int(nth*q)+80, endpoint=False); T, A = np.meshgrid(t, th, indexing='ij'); z = base + (H-base)*T
    r = R*(1-taper*T**1.1)*np.clip(1-T**dome, 0, 1)**.62; r = r*(1+.7*np.exp(-T*9)); px, py = np.cos(A)*r*sx, np.sin(A)*r; o1 = seed*7.3
    strat = z*1.0 + .9*vol(_R, px+o1, py, z, 30.); st = np.abs(((strat*.62) % 1)-.5)*2; led = np.clip((st-.18)*2.4, 0, 1)
    big = vol(_R, px+o1, py+3, z*.55, 26.); med = vol(_R, px*1.0+o1, py, z*.7, 8.5); crack = 1-np.clip(np.abs(vol(_R, px+o1, py+9, z*.28, 13.))*3.2, 0, 1); fine = vol(_Rs, px+o1, py, z, 5.)
    k = 1 + .26*big + .10*med + .035*led - .17*crack + .022*fine; X = x + px*k + lean[0]*T**1.4; Y = y + py*k + lean[1]*T**1.4
    me = bpy.data.meshes.new(name); n0, m0 = X.shape; co = np.stack([X, Y, z+(.35*med+H*.10*big)*np.clip(T*2, 0, 1)], -1).reshape(-1, 3).astype(np.float32); i = np.arange(n0*m0).reshape(n0, m0); j = np.roll(i, -1, 1)
    f = np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4).astype(np.int32)
    me.vertices.add(len(co)); me.vertices.foreach_set('co', co.ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, 4, dtype=np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(f), bool)); me.update()
    ob = bpy.data.objects.new(name, me); s.collection.objects.link(ob); ob.data.materials.append(ROCK); return ob
def isle(name, x, y, H, R, seed=0, sx=1.5, m=700, steep=.42, skew=.25):
    """높이 그물로 만드는 낮은 바위섬: 가장자리는 벼랑, 위는 울퉁불퉁한 능선"""
    k = int(m*max(q, .5)); u = np.linspace(-1.5, 1.5, k); U, V = np.meshgrid(u, u); n1 = Noise(1.9, 100+seed, 3.0, 512, 1, 200); n2 = Noise(1.35, 200+seed, 1.1, 512, 1, 250); n3 = Noise(2.2, 300+seed, 3.0, 512, 1, 40)
    r = np.hypot(U, V)*(1+.24*n1(U, V)); e = np.clip((1-r)/steep, 0, 1); body = e**.55*(1-.55*np.clip(r, 0, 1)**1.5)*(1+skew*U)
    rid = 1-np.abs(n1(U*1.7+.4, V*1.7))*.9; h = H*(body*(.72+.30*rid) + .055*n2(U, V)*e**.5 + .10*n3(U*1.3, V*1.3)*e); st = .9; hs = np.floor(h/st)*st + st*np.clip((h/st % 1)*2.2-.6, 0, 1); h = h*.62+hs*.38
    ob = grid_mesh(name, x+U*R*sx, y+V*R, np.where(r < 1.02, h, -2.5)-.4); ob.data.materials.append(ROCK); return ob
ROCK, rn = material('rock'); rp = rn('ShaderNodeNewGeometry').outputs['Position']; rz = rn('ShaderNodeSeparateXYZ', Vector=rp).outputs[2]
rt = rn('ShaderNodeTexNoise', Vector=rp, Scale=.6, Detail=9.0, Roughness=.68); rc = rn.ramp(rt.outputs[0], [(.3, (.07, .052, .042)), (.55, (.19, .145, .115)), (.75, (.30, .24, .19))])
wet = rn.ramp(rn.math('ADD', rn.math('MULTIPLY', rz, .22), rn.math('MULTIPLY', rt.outputs[0], .5)), [(.55, (.22, .22, .24)), (.95, (1, 1, 1))])
rm = rn('ShaderNodeMix', _data_type='RGBA', _blend_type='MULTIPLY', Factor=1.0, i6=rc.outputs[0], i7=wet.outputs[0]); rb = rn('ShaderNodeBump', Strength=.8, Distance=.16, Height=rn('ShaderNodeTexNoise', Vector=rp, Scale=3.2, Detail=8.0, Roughness=.7).outputs[0])
rs = rn('ShaderNodeBsdfPrincipled', Normal=rb.outputs[0]); rn.link(rm.outputs[2], rs.inputs[0]); rn.link(rn.math('ADD', .22, rn.math('MULTIPLY', rn('ShaderNodeSeparateColor', i0=wet.outputs[0]).outputs[0], .62)), rs.inputs['Roughness']); rn('ShaderNodeOutputMaterial', Surface=rs)
if not tall:
    rock('main', -17, 104, 23.0, 4.0, 1, .50, (1.2, 0)); rock('b', -28, 116, 9.5, 6.5, 2, .45, sx=1.5, dome=1.9); rock('c', -6.5, 98, 3.6, 3.0, 3, .4, sx=1.6, nth=500, nz=400, dome=1.8); isle('d', 50, 232, 19, 13, 4, sx=1.5); isle('e', 78, 262, 9, 13, 5, sx=1.7)
else:
    rock('main', -7.5, 92, 24.0, 4.0, 1, .50, (1.2, 0)); rock('b', -14.5, 104, 8, 5.0, 2, .45, sx=1.4, dome=1.9); rock('c', 2.5, 88, 3.2, 2.6, 3, .4, sx=1.6, nth=500, nz=400, dome=1.8); isle('d', 25, 240, 17, 11, 4, sx=1.4)
def gull(x, y, z, k, flap, turn):
    B = [((0, -.24, 0), (0, .20, .03), .035, .055), ((0, .2, .03), (0, .33, .03), .05, .028), ((0, -.24, 0), (0, -.40, .0), .03, .02), ((0, .03, .03), (.32, .08, .03+flap*.20), .032, .026), ((.32, .08, .03+flap*.20), (.72, -.06, .03+flap*.12), .024, .010), ((0, .03, .03), (-.32, .08, .03+flap*.20), .032, .026), ((-.32, .08, .03+flap*.20), (-.72, -.06, .03+flap*.12), .024, .010)]
    ob = capsules('gull', B, .012, 2); ob.scale = (k, k, k); ob.location = (x, y, z); ob.rotation_euler = (0, .25*math.sin(turn*3), turn); mm, nn = material('gull'); nn('ShaderNodeOutputMaterial', Surface=nn('ShaderNodeBsdfPrincipled', Roughness=.7, i0=(.35, .33, .32, 1))); ob.data.materials.append(mm)
for (gx, gy, gz, f, tr_) in [(-3, 88, 21, 1.2, 1.1), (3.5, 94, 24, .5, 1.3), (7.5, 90, 19.5, 1.5, .9), (12, 100, 26, -.4, 1.2), (-9, 96, 28.5, .9, 1.0)]: gull(gx*(1 if not tall else .55), gy, gz, 1.9, f, tr_)
