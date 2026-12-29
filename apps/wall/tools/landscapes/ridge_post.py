import numpy as np, sys, math, time, os; import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE); import post, clouds, fog, ridge_plan as rp
from common import Noise
Zf = np.load(out+'.npz'); rgb, pos, a, D, sky, hz, eye, sun = [Zf[k] for k in ('rgb', 'pos', 'a', 'D', 'sky', 'hz', 'eye', 'sun')]; warmth = lambda D: 1-(1-np.array([1.0, .74, .50]))*np.exp(-np.degrees(np.arccos(np.clip(D@sun, -1, 1)))/30)[..., None]; sky = sky*warmth(D); hz = hz*warmth(D); a = a[..., None] if a.ndim == 2 else a; a = np.clip(a, 0, 1); h_, w_ = a.shape[:2]
d = np.where(a[..., 0] > .02, np.linalg.norm(pos/np.maximum(a, 1e-3)-eye, axis=-1) if 0 else np.linalg.norm(pos-eye, axis=-1), 1e9).astype(np.float32); mu = np.clip(D@sun, -1, 1)
V = clouds.noise3(128, 2.0, 21, 2, 44); D3 = clouds.noise3(96, 1.5, 33, 3, 48); M = Noise(1.9, 17, 1, 512, 1.2, 120).f; jit = np.random.default_rng(4).random((64, 64)).astype(np.float32)
G = 700; Hm = rp.land(4); Hm = (900+(Hm-900)*float(os.environ.get('VS', .50))).astype(np.float32); n0 = Hm.shape[0]; dx0 = rp.SIZE/n0; g0 = -9000.; gs = 32000./G; gx = g0+np.arange(G)*gs; P = 2*(n0-1); u = np.mod(gx/dx0, P); u = np.where(u > n0-1, P-u, u).astype(int).clip(0, n0-1); HG = Hm[np.ix_(u, u)].astype(np.float32); S = np.zeros_like(HG); L2 = math.hypot(sun[0], sun[1]); fog.shade_top(HG, g0, gs, sun[0]/L2, sun[1]/L2, sun[2]/L2, S)
sc = np.array([1.0, .56, .36], np.float32)*float(os.environ.get('SF', 1.9)); am0 = np.array([.060, .078, .120], np.float32); am1 = np.array([.185, .215, .330], np.float32)
t = time.time(); f = fog.sea(D.astype(np.float32), d, *[float(v) for v in eye], *[float(v) for v in sun], V, D3, M, 2300., 620., 9000., 862., 26., 34., .42, 46., .030, 6, 900., S, g0, gs, jit, sc, am0, am1, .62, -.18, .60, 1.0, 45000.); print('fog', round(time.time()-t, 1))
def haze(col, dist, zmid):
    """먼 산이 하늘빛으로 옅어진다: 파랑이 먼저 흩어지고, 해 쪽은 따뜻하게"""
    de = dist*np.exp(-np.maximum(zmid, 0)/1500.); T = np.exp(-de[..., None]*np.array([1/15000., 1/12000., 1/8600.])); warm = (np.clip(mu, 0, 1)**6)[..., None]; return col*T+(hz*(.72+.75*warm)+np.array([.010, .014, .024]))*(1-T)
zp = np.clip(np.where(a[..., 0] > .02, (pos[..., 2]+eye[2])/2, 1500), 300, 3000); surf = haze(np.minimum(rgb, 20)/np.maximum(a, 1e-3), np.minimum(d, 6e4), zp)
Tf = f[..., 3:4]; k = 1-Tf; fc = haze(f[..., :3]/np.maximum(k, 1e-3), np.minimum(f[..., 4], 6e4), np.full(d.shape, 1150.))*k
ang = np.degrees(np.arccos(mu)); glow = (np.exp(-ang/3.0)*.8+np.exp(-ang/14)*.16)[..., None]*np.array([1, .60, .36]); disc = np.clip((math.radians(.30)-np.arccos(mu))/math.radians(.05), 0, 1)[..., None]*np.array([1, .8, .55])*40
img = surf*a*Tf+(sky+disc)*(1-a)*Tf+fc+glow*float(os.environ.get('GL', .34))
img = post.bloom(img.astype(np.float32), .07); im = post.agx(img, ev=float(os.environ.get('EV', .50)), slope=1.12, power=1.32, sat=1.22)
y = np.clip(np.minimum(im[..., 0], im[..., 1])-im[..., 2], 0, 1); im = im.copy(); im[..., 1] -= float(os.environ.get('YG', .30))*y*np.clip((im[..., 1]/np.maximum(im[..., 0], 1e-3)-.62)/.38, 0, 1.2); im[..., 2] += .10*y
post.finish(im, out+'.jpg', grain=.003, vignette=.16)
