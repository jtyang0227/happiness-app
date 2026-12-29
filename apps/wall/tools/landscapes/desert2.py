import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE)
from common import *; import post
W_, H_, spp, out, tall = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4], len(sys.argv) > 5 and sys.argv[5] == 'tall'
s = reset(); setup(s, W_, H_, spp, 4)
q = min(1.0, max(W_, H_)/1600)
A = Noise(2.4, 1, 900); B = Noise(2.2, 2, 1400); C = Noise(2.2, 5, 260); D = Noise(1.9, 8, 60)
def smax(a, b, k): h = np.clip(.5+.5*(a-b)/k, 0, 1); return b*(1-h)+a*h + k*h*(1-h)
def base(X, Y, wave, ang, warp, sharp, amp, sd):
    c, sn = math.cos(ang), math.sin(ang); U = X*c+Y*sn
    p = (U/wave + warp*A((X+137*sd)*.72, (Y+251*sd)*.72)*.8) % 1.0
    prof = np.where(p < sharp, (p/sharp)**1.3, np.clip((1-p)/(1-sharp), 0, 1)**.95); prof = np.where(prof > .93, .93+.07*np.tanh((prof-.93)/.07*.8), prof)
    return amp*prof*np.clip(.62+.42*B(X*1.3+91*sd, Y*1.3+33*sd), .08, 1.5)
# 주인공 능선: 발밑에서 굽이쳐 올라가는 한 줄기 — 왼쪽은 해를 받고 오른쪽은 가파른 그늘
yk = np.array([-60, 0, 25, 60, 105, 160, 225, 300, 390, 520]); 
xk = np.array([-6, 0, 7, 20, 14, -16, -30, -4, 40, 90]) ; hk = np.array([22, 24, 25.2, 28, 33, 41, 53, 66, 58, 40])
from scipy.interpolate import PchipInterpolator, CubicSpline
fx = CubicSpline(yk, xk); fh = PchipInterpolator(yk, hk)
def height(X, Y):
    far = base(X, Y, 330, .55, .5, .7, 46, 1); mid = base(X, Y, 120, .3, .55, .68, 13, 2)
    g = far + mid*.8 + 2.2*C(X, Y) - 14
    y = np.clip(Y, -60, 520); rx = fx(y).astype(np.float32); rh = fh(y).astype(np.float32) + .5*C(rx*2, y*2)
    d = X - rx; soft = .35
    dl = np.maximum(-d, 0); dr = np.maximum(d, 0)
    left = rh - 30*(1-np.exp(-dl/62.0)) - .10*dl; right = rh - dr*math.tan(math.radians(33.5))
    hero = np.where(d < 0, left, right) - soft*np.exp(-np.abs(d)/.5)*.35
    fade = np.clip((np.abs(Y-230)-240)/80, 0, 1); hero = hero - fade*60
    z = smax(hero, g, 5.0)
    # 마루를 따라 걸어간 발자국
    near = (np.abs(d) < .6) & (Y > -14) & (Y < 84)
    if near.any():
        st = .72; k = np.round(Y[near]/st); side = np.where(k % 2 == 0, .13, -.13); rr = ((d[near]-side)/.085)**2 + ((Y[near]-k*st)/.15)**2
        z = z.copy(); z[near] += -.055*np.exp(-rr) + .016*np.exp(-(rr-2.4)**2)
    return z + .05*D(X, Y)*np.clip(1-dr/8, .2, 1)
cx, cy = -2.6, -9.0; cz = float(height(np.array([[cx]]), np.array([[cy]]))[0, 0]); ridge0 = float(fh(0))
eye = max(cz+1.6, ridge0+(3.4 if not tall else 3.8))
o, X, Y, Z = polar_mesh('sand', cx, cy, math.radians(1), math.radians(36), 1.2, 9000, int(1500*q)+200, int(1700*q)+200, 420, height)
m, n = material('sand'); g = n('ShaderNodeNewGeometry'); pos = g.outputs['Position']; nz = n('ShaderNodeSeparateXYZ', Vector=g.outputs['Normal']).outputs[2]
P = n('ShaderNodeSeparateXYZ', Vector=pos)
warp = n('ShaderNodeTexNoise', Vector=n('ShaderNodeMapping', Vector=pos, Scale=(1, .35, 0)), Scale=.9, Detail=3.0, Roughness=.5)
warp2 = n('ShaderNodeTexNoise', Vector=pos, Scale=.16, Detail=2.0)
dirx = n.math('ADD', n.math('MULTIPLY', P.outputs[0], .92), n.math('MULTIPLY', P.outputs[1], .39))
ph = n.math('ADD', n.math('MULTIPLY', dirx, 7.2), n.math('ADD', n.math('MULTIPLY', warp.outputs[0], 5.5), n.math('MULTIPLY', warp2.outputs[0], 30.0)))
fr = n.math('FRACT', ph); rip = n('ShaderNodeFloatCurve', Value=fr); cv = rip.mapping.curves[0]
cv.points[0].location = (0, .0); cv.points[1].location = (1, 0); cv.points.new(.62, 1.0); cv.points.new(.3, .42); cv.points.new(.85, .3); rip.mapping.update()
flat = n.math('MULTIPLY', n.math('SUBTRACT', nz, .82), 12.0, clamp=True); patch = n('ShaderNodeTexNoise', Vector=pos, Scale=.045, Detail=3.0)
amp = n.math('MULTIPLY', flat, n.math('MULTIPLY', n.math('SUBTRACT', patch.outputs[0], .22), 4.0, clamp=True))
grain = n('ShaderNodeTexNoise', Vector=pos, Scale=90.0, Detail=3.0, Roughness=.75)
b1 = n('ShaderNodeBump', Strength=1.0, Distance=.07, Height=n.math('MULTIPLY', rip.outputs[0], amp)); b2 = n('ShaderNodeBump', Strength=.35, Distance=.006, Height=grain.outputs[0], Normal=b1.outputs[0])
big = n('ShaderNodeTexNoise', Vector=pos, Scale=.013, Detail=6.0, Roughness=.62)
col = n.ramp(big.outputs[0], [(.32, (.56, .245, .085)), (.52, (.66, .32, .115)), (.72, (.74, .41, .17))])
mx = n('ShaderNodeMix', _data_type='RGBA', _blend_type='MULTIPLY', Factor=.5, i6=col.outputs[0], i7=n.ramp(n.math('MULTIPLY', rip.outputs[0], amp), [(0, (.78, .70, .64)), (1, (1, 1, 1))]).outputs[0])
bs = n('ShaderNodeBsdfPrincipled', Roughness=.9, Normal=b2.outputs[0]); n.link(mx.outputs[2], bs.inputs['Base Color'])
n('ShaderNodeOutputMaterial', Surface=bs); o.data.materials.append(m)
EL, AZ = 7.5, -72
wd, w = world(s); sky = w('ShaderNodeTexSky', _sky_type='MULTIPLE_SCATTERING', _sun_disc=False, _sun_elevation=math.radians(EL), _sun_rotation=math.radians(AZ), _aerosol_density=1.6, _air_density=1.0)
w('ShaderNodeOutputWorld', Surface=w('ShaderNodeBackground', Color=sky.outputs[0], Strength=.09))
L = bpy.data.lights.new('sun', 'SUN'); L.energy = 5.2; L.angle = math.radians(.9); L.color = (1, .60, .30); lo = bpy.data.objects.new('sun', L); s.collection.objects.link(lo)
sd = Vector((math.sin(math.radians(AZ))*math.cos(math.radians(EL)), math.cos(math.radians(AZ))*math.cos(math.radians(EL)), math.sin(math.radians(EL)))); lo.rotation_euler = sd.to_track_quat('Z', 'Y').to_euler()
tgt = (float(fx(230))*.6+2, 230, 47 if not tall else 44)
camera(s, (cx, cy, eye), tgt, lens=34 if not tall else 25)
yy = 84.0; xx = float(fx(yy)); zz = float(height(np.array([[xx]]), np.array([[yy]]))[0, 0]); walker((xx, yy, zz-.04), math.atan(float(fx(yy, 1))))
rgb, P3, a = render_exr(s, out + '.exr'); np.savez(WORK + '/desert_last.npz', rgb=rgb.astype(np.float16), pos=P3.astype(np.float32), eye=np.array([cx, cy, eye]), sun=np.array(sd), D=cam_rays(s, W_, H_))
from common import cirrus
exec(open(HERE + '/desert_post.py').read())
