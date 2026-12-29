import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE)
import sea_sky as SS
from sea_sky import *
from scipy.ndimage import map_coordinates, spline_filter
W_, H_, spp, out, tall = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4], len(sys.argv) > 5 and sys.argv[5] == 'tall'
q = min(1.0, max(W_, H_)/1600); SKY = dict(cover=-.30, seed=(20000, 5000))
base = base_pano(WORK + '/sea_base.exr', EL, .05)*.075
envp = WORK + '/sea_env.exr'
if not os.path.exists(envp):
    Dp = pano_dirs(2048); c, d, h = sea_sky(Dp, base, steps=70, **SKY); c = c+h*.4; hr = int(np.argmin(np.abs(Dp[:, 0, 2]-.012))); c = np.where(Dp[..., 2:3] < .008, c[hr][None]*.6, c).astype(np.float32); post.write(envp, np.roll(c, -512, 1).copy())
class Tile:
    def __init__(self, L, lo, hi, rms, seed, n=1024, wind=10., ang=1.75, spread=3.0):
        rng = np.random.default_rng(seed); k1 = 2*np.pi*np.fft.fftfreq(n, L/n); KX, KY = np.meshgrid(k1, k1); K = np.sqrt(KX**2+KY**2); K[0, 0] = 1e-6
        Lw = wind**2/9.81; c = (KX*math.cos(ang)+KY*math.sin(ang))/K
        P = np.exp(-1/(K*Lw)**2)/K**4*np.abs(c)**spread*np.where(c < 0, .15, 1); wl = 2*np.pi/K; P = np.where((wl >= lo) & (wl < hi), P, 0); P[0, 0] = 0
        Hk = (rng.normal(size=(n, n))+1j*rng.normal(size=(n, n)))*np.sqrt(P); h = np.fft.ifft2(Hk).real; g = rms/h.std(); Hk *= g
        F = lambda A: np.fft.ifft2(A).real.astype(np.float32)
        self.h = F(Hk); self.dx = F(1j*KX/K*Hk)*-1; self.dy = F(1j*KY/K*Hk)*-1; self.jx = F(KX*KX/K*Hk); self.jy = F(KY*KY/K*Hk); self.jc = F(KX*KY/K*Hk)
        self.L = L; self.n = n; self.lo = lo; self.c = {a: spline_filter(getattr(self, a), order=3, mode='grid-wrap', output=np.float32) for a in ('h', 'dx', 'dy')}
        lam = 1.15; J = (1+lam*self.jx)*(1+lam*self.jy)-(lam*self.jc)**2; self.c['J'] = J.astype(np.float32); self.lam = lam
    def at(self, a, X, Y): return map_coordinates(self.c[a], [Y/self.L*self.n, X/self.L*self.n], order=3 if a != 'J' else 1, mode='grid-wrap', prefilter=False, output=np.float32)
T1 = Tile(331., 13., 400., .40, 3); T2 = Tile(61., 2.1, 13., .150, 5, spread=1.4); T3 = Tile(9.7, .16, 2.1, .026, 9, spread=.7)
s = reset(); setup(s, W_, H_, spp, 5); s.render.film_transparent = True
ex, ey, eye = 0., 0., 3.1
nr = int(1500*q)+250; r0, r1 = 1.6, 40000.; hold = {}
def height(X, Y):
    R = np.hypot(X-ex, Y-ey); sp = R*(math.log(r1/r0)/nr)*1.6; Z = np.zeros_like(X, np.float32); DX = Z.copy(); DY = Z.copy(); J = np.ones_like(Z)
    for t in (T1, T2, T3):
        w = np.clip((t.lo*1.2-sp)/(t.lo*.9), 0, 1) if t is not T1 else np.clip((26-sp)/20, 0, 1)
        hold['w%d' % (1 if t is T1 else 2 if t is T2 else 3)] = w
        Z += w*t.at('h', X, Y); DX += w*t.at('dx', X, Y)*t.lam; DY += w*t.at('dy', X, Y)*t.lam; J += w*(t.at('J', X, Y)-1)
    hold.update(DX=DX, DY=DY, J=J, Z=Z); return Z
o, X, Y, Z = polar_mesh('sea', ex, ey, 0, math.radians(38), r0, r1, nr, int(1700*q)+250, 160, height)
co = np.stack([X+hold['DX'], Y+hold['DY'], Z], -1).reshape(-1, 3).astype(np.float32); o.data.vertices.foreach_set('co', co.ravel()); o.data.update()
exec(open(HERE + '/sea_plan.py').read())
surf = np.zeros_like(Z)
for (rx, ry, rh, rr, rsx) in ROCKS:
    dd = (np.hypot((X-rx)/rsx, Y-ry)-rr*1.45)/(1.5+rr*.16); surf = np.maximum(surf, np.exp(-np.maximum(dd, 0)**1.3)*np.clip(1.5-rr*.02, .5, 1.2))
FN = Noise(1.6, 71, 1, 1024, 1.5, 300).f if 0 else None
attr(o, 'foam', np.clip((.56-hold['J'])/.42, 0, 1)*.9 + surf*.72); attr(o, 'h', Z); attr(o, 'w2', hold['w2']); attr(o, 'w3', hold['w3'])
m, n = material('water'); g = n('ShaderNodeNewGeometry'); pos = g.outputs['Position']; cd = n('ShaderNodeCameraData').outputs['View Distance']
far = n.math('DIVIDE', cd, 900., clamp=True); ld = n.math('LOGARITHM', cd, 10.)
def tile_tex(t):
    im = bpy.data.images.new('t%d' % int(t.L), t.n, t.n, float_buffer=True, is_data=True, alpha=False); px = np.ones((t.n, t.n, 4), np.float32); px[..., :3] = t.h[..., None]*.5/abs(t.h).max()+.5; im.pixels.foreach_set(px.ravel()); im.update(); im.pack()
    v = n('ShaderNodeMapping', Vector=pos, Scale=(1/t.L, 1/t.L, 0)); tx = n('ShaderNodeTexImage', Vector=v, _image=im, _interpolation='Cubic', _extension='REPEAT')
    return n.math('MULTIPLY', n.math('SUBTRACT', tx.outputs[0], .5), float(2*abs(t.h).max()))
g2 = n.math('SUBTRACT', 1.0, n('ShaderNodeAttribute', _attribute_name='w2').outputs[2]); g3 = n.math('SUBTRACT', 1.0, n('ShaderNodeAttribute', _attribute_name='w3').outputs[2])
hb = n.math('ADD', n.math('MULTIPLY', tile_tex(T2), g2), n.math('MULTIPLY', tile_tex(T3), g3))
cap = n('ShaderNodeTexNoise', Vector=n('ShaderNodeMapping', Vector=pos, Scale=(1, .6, 1)), Scale=9.0, Detail=3.0, Roughness=.6)
b1 = n('ShaderNodeBump', Strength=.35, Distance=.03, Height=cap.outputs[0]); b2 = n('ShaderNodeBump', Strength=1.0, Distance=1.0, Height=hb, Normal=b1.outputs[0])
rough = n.math('ADD', .055, n.math('MULTIPLY', n.math('SMOOTHSTEP', ld, .9, 2.7) if 0 else n.math('MULTIPLY', n.math('SUBTRACT', ld, .9), .556, clamp=True), .34))
hh = n('ShaderNodeAttribute', _attribute_name='h').outputs[2]; crest = n.math('MULTIPLY', n.math('SUBTRACT', hh, .12), .85, clamp=True); lw = n('ShaderNodeLayerWeight', Blend=.35).outputs[1]
tr = n.math('MULTIPLY', n.math('MULTIPLY', crest, n.math('SUBTRACT', 1.0, lw)), n.math('SUBTRACT', 1.0, far))
wat = n('ShaderNodeBsdfPrincipled', Roughness=rough, IOR=1.333, Normal=b2.outputs[0], i0=(.002, .011, .016, 1)); wat.inputs['Emission Color'].default_value = (.05, .34, .27, 1); n.link(n.math('MULTIPLY', tr, .34), wat.inputs['Emission Strength'])
fn = n('ShaderNodeTexNoise', Vector=pos, Scale=2.6, Detail=8.0, Roughness=.72); fo = n('ShaderNodeAttribute', _attribute_name='foam').outputs[2]
fm = n.math('MULTIPLY', n.math('SUBTRACT', n.math('ADD', n.math('MULTIPLY', fo, 1.5), n.math('MULTIPLY', fn.outputs[0], 1.0)), 1.02), 3.0, clamp=True)
foam = n('ShaderNodeBsdfDiffuse', Color=(.75, .73, .72, 1), Normal=b1.outputs[0]); mix = n('ShaderNodeMixShader', Factor=fm, i1=wat.outputs[0], i2=foam.outputs[0]) if 0 else n('ShaderNodeMixShader')
if not mix.inputs[1].links: n.link(fm, mix.inputs[0]); n.link(wat.outputs[0], mix.inputs[1]); n.link(foam.outputs[0], mix.inputs[2])
n('ShaderNodeOutputMaterial', Surface=mix); o.data.materials.append(m)
exec(open(HERE + '/rocks.py').read())
wd, w = world(s); img = bpy.data.images.load(envp); img.colorspace_settings.name = 'Linear Rec.709' if 'Linear Rec.709' in [c.name for c in img.colorspace_settings.bl_rna.properties['name'].enum_items] else 'Non-Color'
w('ShaderNodeOutputWorld', Surface=w('ShaderNodeBackground', Color=w('ShaderNodeTexEnvironment', _image=img).outputs[0], Strength=1.0))
L = bpy.data.lights.new('sun', 'SUN'); L.energy = 5.5; L.angle = math.radians(.6); L.color = (1, .50, .20); lo = bpy.data.objects.new('sun', L); s.collection.objects.link(lo); lo.rotation_euler = Vector(SUN.tolist()).to_track_quat('Z', 'Y').to_euler()
camera(s, (ex, ey, eye), (0, 100, eye+(5.5 if not tall else 7)), lens=30 if not tall else 24)
rgb, P3, a = render_exr(s, out+'.exr'); D = cam_rays(s, W_, H_); c, d, h = sea_sky(D, base, steps=220 if max(W_, H_) > 1500 else 110, **SKY)
np.savez(out+'.npz', rgb=rgb.astype(np.float32), pos=P3.astype(np.float32), a=a.astype(np.float32), sky=c, disc=d, halo=h, D=D, eye=np.array([ex, ey, eye], np.float32))
exec(open(HERE + '/sea_post.py').read())
