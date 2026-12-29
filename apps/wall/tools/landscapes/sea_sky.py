import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE)
from common import *; import clouds, post
from numba import set_num_threads
EL = 2.6
SUN = np.array([math.sin(0.05)*math.cos(math.radians(EL)), math.cos(0.05)*math.cos(math.radians(EL)), math.sin(math.radians(EL))], np.float32)
def base_pano(path, el, az, w=1024, aerosol=2.2, air=1.0, ozone=1.6, strength=1.0):
    if os.path.exists(path): 
        import OpenEXR; return [v.pixels for k, v in OpenEXR.File(path).channels().items() if v.pixels.ndim == 3][0][..., :3]
    s = reset(); setup(s, w, w//2, 1, 0, denoise=False); s.cycles.use_adaptive_sampling = False
    wd, n = world(s); sky = n('ShaderNodeTexSky', _sky_type='MULTIPLE_SCATTERING', _sun_disc=False, _sun_elevation=math.radians(el), _sun_rotation=az, _aerosol_density=aerosol, _air_density=air, _ozone_density=ozone)
    n('ShaderNodeOutputWorld', Surface=n('ShaderNodeBackground', Color=sky.outputs[0], Strength=strength))
    d = bpy.data.cameras.new('p'); o = bpy.data.objects.new('p', d); s.collection.objects.link(o); d.type = 'PANO'
    d.panorama_type = 'EQUIRECTANGULAR'; o.rotation_euler = (math.pi/2, 0, 0); s.camera = o
    rgb, _, _ = render_exr(s, path + '.tmp.exr', position=False); post.write(path, rgb.copy()); return rgb
def pano_dirs(w):
    h = w//2; th = ((np.arange(w)+.5)/w-.5)*2*math.pi; ph = (.5-(np.arange(h)+.5)/h)*math.pi; T, P = np.meshgrid(th, ph)
    return np.stack([np.sin(T)*np.cos(P), np.cos(T)*np.cos(P), np.sin(P)], -1).astype(np.float32)     # 가운데가 +y
def look(pano, D):
    from scipy.ndimage import map_coordinates
    h, w = pano.shape[:2]; u = (np.arctan2(D[..., 0], D[..., 1])/(2*math.pi)+.5)*w-.5; v = (.5-np.arcsin(np.clip(D[..., 2], -1, 1))/math.pi)*h-.5
    return np.stack([map_coordinates(pano[..., c], [v, u], order=1, mode='grid-wrap') for c in range(3)], -1).astype(np.float32)
KSUN = 4.2
_v = None
def vols():
    global _v
    if _v is None: _v = (clouds.noise3(128, 2.05, 21, 1.5, 40), clouds.noise3(96, 1.55, 33, 3, 48), Noise(2.1, 17, 1, 512, 1.5, 200).f)
    return _v
def calm(r, k):
    from scipy.ndimage import gaussian_filter as G, median_filter as MF
    m = np.stack([MF(r[..., c], 3) for c in range(4)], -1)
    for _ in range(k): m = np.stack([G(m[..., c], .55) for c in range(4)], -1)
    return m
def sea_sky(D, base, steps=90, eye=8.0, cover=-.12, seed=(0, 0), z0=1300., z1=2500., soft=1):
    V, D3, M = vols(); jit = np.random.default_rng(4).random((64, 64)).astype(np.float32)
    base = base/(1+base.max(-1, keepdims=True)/2.2)
    B = look(base, np.stack([D[..., 0], D[..., 1], np.maximum(D[..., 2], .003)], -1)); mu = np.clip(D @ SUN, -1, 1)
    sky = B.copy()
    L = np.array([SUN[0], SUN[1], -.035], np.float32); L /= np.linalg.norm(L)
    suncol = np.array([1.0, .37, .13], np.float32)*KSUN; a0 = np.array([.105, .078, .135], np.float32); a1 = np.array([.115, .135, .245], np.float32)
    hz = look(base, np.array([[[SUN[0], SUN[1], .03]]], np.float32))[0, 0]
    r = clouds.march(D, np.where(D[..., 2] > .004, 1e9, 0).astype(np.float32), float(seed[0]), float(seed[1]), eye, *[float(v) for v in L], V, D3, M, 5200., 900., 30000., z0, z1, cover, .62, .30, .45, .0062, steps, 6, 1500., 420000., jit, suncol, a0, a1, .72, -.25, .72, hz.astype(np.float32)*.8, 30000.)
    if soft: r = calm(r, soft)
    ci = cirrus(D, seed=31, scale=1.3, ang=1.2, stretch=3.4, cover=.42, soft=1.6)
    gl = np.array([1.0, .42, .26], np.float32)*(.55+1.6*np.clip(mu, 0, 1)**8)[..., None]
    sky = sky*(1-ci*.35)[..., None] + gl*(ci*.5)[..., None]
    fade = np.clip((D[..., 2]-.0035)/.010, 0, 1)[..., None]; T = 1-(1-r[..., 3:4])*fade; C = r[..., :3]*fade
    disc = np.clip((mu-math.cos(math.radians(.30)))/(math.cos(math.radians(.24))-math.cos(math.radians(.30))), 0, 1)[..., None]
    halo = (np.exp(-(np.arccos(mu)*180/math.pi)/2.2)*.9 + np.exp(-(np.arccos(mu)*180/math.pi)/9)*.28)[..., None]*np.array([1, .50, .20], np.float32)
    return sky*T + C, disc*T**3*np.array([1, .72, .42], np.float32)*60, halo
if __name__ == '__main__':
    base = base_pano(WORK + '/sea_base.exr', EL, .05); print('base', base.shape, base.max(), base[250, 512], base[100, 512])
    s = reset(); setup(s, 640, 360, 1); camera(s, (0, 0, 5), (0, 100, 5+9), lens=28); D = cam_rays(s, 640, 360)
    import json
    for k, v in enumerate(json.loads(os.environ.get('SK', '[{}]'))):
        t = time.time(); c, d, h = sea_sky(D, base*.075, **v); im = post.agx(post.bloom(c+d+h*.4, .08), ev=.35, slope=1.1, power=1.3, sat=1.2); print(k, round(time.time()-t, 1))
        post.finish(im, WORK + '/ss-%d.png' % k if 0 else WORK + '/ss-%d.jpg' % k, grain=0)
