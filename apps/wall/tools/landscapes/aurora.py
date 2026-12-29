# 밤하늘 — 오로라 장막과 별. 장막은 하늘에서 내려다본 곡선(접히고 겹친다)을 세로로 세워 셈한다
import numpy as np, math
from numba import njit, prange
@njit(fastmath=True)
def splat(T, X, Y, I, w):
    n = T.shape[0]; R = int(3*w)+1
    for k in range(X.size):
        x, y = X[k], Y[k]; i0 = int(x); j0 = int(y)
        if I[k] <= 0 or i0 < R+1 or j0 < R+1 or i0 > n-R-2 or j0 > n-R-2: continue
        for j in range(j0-R, j0+R+1):
            for i in range(i0-R, i0+R+1): T[j, i] += I[k]*math.exp(-((i-x)**2+(j-y)**2)/(2*w*w))
def n1d(n, scale, step, rng, slope=1.6):
    """길이 scale(km)쯤에서 굽이치는 1차원 잡음"""
    f = np.fft.rfftfreq(n, step); a = np.zeros(f.size); k = f > 0; a[k] = 1/((f[k]*scale)**2+1)**(slope/2+.25); x = np.fft.irfft(a*np.exp(2j*np.pi*rng.random(f.size)), n); return ((x-x.mean())/x.std()).astype(np.float32)
SIZE, NT = 2600., 3328
def spline(P, n):
    P = np.array(P, float); P = np.vstack([2*P[0]-P[1], P, 2*P[-1]-P[-2]]); m = len(P)-3; u = np.linspace(0, m-1e-6, n); i = u.astype(int); t = (u-i)[:, None]; a, b, c, d = P[i], P[i+1], P[i+2], P[i+3]
    q = .5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3); l = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))]); return q, l
def curtains(seed, bands):
    """bands: (앞뒤 거리 km, 세기, 굵기 px, 접힘)"""
    from scipy.ndimage import gaussian_filter
    rng = np.random.default_rng(seed); T = np.zeros((NT, NT), np.float32); st = .16; s = np.arange(-1250, 1250, st); n = s.size; px = NT/SIZE
    for pts, amp, w, fold in bands:
        q, l = spline(pts, 20000); s = np.arange(0, l[-1], st); n = s.size; qx, qy = np.interp(s, l, q[:, 0]), np.interp(s, l, q[:, 1]); cx = l[-1]/2; span = l[-1]*.47; x = qx+n1d(n, 150, st, rng, 3.0)*22*fold+n1d(n, 34, st, rng, 3.0)*8.0*fold; y = qy+n1d(n, 120, st, rng, 3.0)*16*fold+n1d(n, 30, st, rng, 3.0)*7*fold
        ray = np.exp(.42*n1d(n, 11., st, rng, 1.8)+.34*n1d(n, 2.2, st, rng, 1.2)); env = np.exp(.55*n1d(n, 240, st, rng, 2.4))*np.exp(-((s-cx)/span)**4)
        splat(T, (x*px+NT/2).astype(np.float32), (y*px+NT/2).astype(np.float32), (amp*ray*env*st).astype(np.float32), w)
    return T+gaussian_filter(T, 16)*.55+gaussian_filter(T, 60)*.55
@njit(parallel=True, fastmath=True)
def march(D, T, size, steps, jit, out):
    H, W = D.shape[0], D.shape[1]; n = T.shape[0]; px = n/size; R = 6371.0
    for j in prange(H):
        for i in range(W):
            sz = D[j, i, 2]
            if sz < .012: continue
            ch = math.sqrt(max(1e-9, 1-sz*sz)); ux = D[j, i, 0]/ch; uy = D[j, i, 1]/ch; g = 0.0; p = 0.0; r = 0.0; t0 = -1.0; e = jit[j % 64, i % 64]
            for k in range(steps):
                q = (k+e)/steps; h = 93.0+215.0*q*q*.72+215.0*q*.28; t = -R*sz+math.sqrt(R*R*sz*sz+2*R*h+h*h)
                if t0 < 0: t0 = t; continue
                d = t*ch; x = (ux*d+size/2)*px; y = (uy*d+size/2)*px; dt = t-t0; t0 = t
                if x < 1 or y < 1 or x > n-2 or y > n-2: continue
                a = int(x); b = int(y); fx = x-a; fy = y-b; v = (T[b, a]*(1-fx)+T[b, a+1]*fx)*(1-fy)+(T[b+1, a]*(1-fx)+T[b+1, a+1]*fx)*fy
                if v <= 1e-5: continue
                z = h-100.0; low = 1.0/(1.0+math.exp(-(z+1.0)/1.6)); v *= dt
                g += v*low*(math.exp(-max(0.0, z)/13.0)*.95+math.exp(-max(0.0, z)/40.0)*.16); p += v*low*math.exp(-((z-48.0)/38.0)**2)*.105+v*math.exp(-((z+1.0)/2.6)**2)*.16; r += v*low*math.exp(-((z-112.0)/40.0)**2)*.016
            out[j, i, 0] = g; out[j, i, 1] = p; out[j, i, 2] = r
G, P, Rr = np.array([.085, 1.0, .36], np.float32), np.array([.42, .10, .86], np.float32), np.array([.95, .08, .20], np.float32)
def glow(D, T, steps=170, seed=2):
    o = np.zeros(D.shape, np.float32); march(D.astype(np.float32), T, SIZE, steps, np.random.default_rng(seed).random((64, 64)).astype(np.float32), o); ext = np.exp(-.16/np.maximum(D[..., 2:3]+.03, .03))
    return (o[..., 0:1]*G+o[..., 1:2]*P+o[..., 2:3]*Rr)*ext
def night(D):
    """별을 뺀 밤하늘 바탕"""
    z = np.clip(D[..., 2:3], 0, 1); return np.array([.0010, .0021, .0062])*(1-z*.35)+np.array([.0022, .0060, .0100])*np.exp(-z/.18)+np.array([.0045, .0055, .0050])*np.exp(-z/.05)
def stars(seed, n=15000):
    rng = np.random.default_rng(seed); v = rng.normal(size=(n, 3)); v /= np.linalg.norm(v, axis=1)[:, None]; f = (rng.random(n)+2.5e-4)**-.78; k = rng.random(n); c = np.stack([1-.35*k, .92-.08*np.abs(k-.5), .62+.5*k], -1); return v.astype(np.float32), (f/60).astype(np.float32), c.astype(np.float32)
def draw_stars(img, M, W, H, fx, cx, cy, S, gain, mask=None, sig=.62):
    """M: 카메라→세계 회전. 별을 화소 위에 부드러운 점으로 찍는다"""
    v, f, c = S; L = v@M; ok = (L[:, 2] < -.05) & (v[:, 2] > .01); L, f, c, vz = L[ok], f[ok], c[ok], v[ok, 2]; x = cx+fx*L[:, 0]/-L[:, 2]; y = cy-fx*L[:, 1]/-L[:, 2]; f = f*np.exp(-.20/(vz+.03))
    for a, b, g, col in zip(x, y, f, c):
        if a < 4 or b < 4 or a > W-5 or b > H-5: continue
        s = sig*(1+min(.9, g*.10)); R = 3 if g < 2 else 6; i0, j0 = int(a), int(b); jj, ii = np.mgrid[max(0, j0-R):min(H, j0+R+1), max(0, i0-R):min(W, i0+R+1)]; r2 = (ii+.5-a)**2+(jj+.5-b)**2
        k = np.exp(-r2/(2*s*s))+(.012*np.exp(-np.sqrt(r2)/2.2) if g > 2 else 0); k = k*(mask[jj, ii] if mask is not None else 1); img[jj, ii] += (k*g*gain)[..., None]*col
    return img
BANDS = {
 'a': [([(-900, 980), (-420, 760), (40, 560), (150, 430), (-60, 340), (-170, 250), (0, 170), (260, 150)], 1.0, 1.5, .8), ([(-200, 1000), (300, 820), (800, 760)], .35, 1.8, 1.0)],
 'b': [([(900, 900), (380, 760), (-60, 600), (-230, 450), (-60, 340), (160, 290), (190, 200), (20, 140)], 1.0, 1.5, .8), ([(-900, 800), (-420, 860), (100, 900)], .30, 1.8, 1.0)],
 'c': [([(-800, 620), (-330, 520), (-40, 560), (120, 450), (330, 400), (520, 250)], 1.0, 1.5, 1.2), ([(-500, 300), (-250, 240), (-60, 170), (100, 90)], .16, 2.0, 1.0)],
 'd': [([(-700, 900), (-150, 640), (170, 520), (90, 420), (-120, 430), (-150, 330), (90, 260), (420, 220)], 1.0, 1.5, .7), ([(100, 900), (520, 700), (900, 500)], .3, 1.8, 1.0)]}

if __name__ == '__main__':
    import sys, time; import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE); import post; t = time.time(); W, H = 1100, 620; f = 24/36*W
    ims = []
    for sd in sys.argv[1].split(','):
        T = curtains(int(sys.argv[4]), BANDS[sd]); X, Y = np.meshgrid(np.arange(W)+.5-W/2, H*.62-np.arange(H)-.5); D = np.stack([X/f, np.ones_like(X), Y/f], -1); D /= np.linalg.norm(D, axis=-1, keepdims=True)
        g = glow(D, T); im = g*float(sys.argv[2])+night(D); im[D[..., 2] < .10] *= .2; M = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], np.float32); im = draw_stars(im.astype(np.float32), M, W, H, f, W/2, H*.62, stars(5), .22); im = post.bloom(im.astype(np.float32), .10); ims.append(post.agx(im, ev=float(sys.argv[3]), slope=1.1, power=1.25, sat=1.2)); print(sd, g.max().round(3), np.percentile(g[..., 1], [50, 90, 99]).round(3), round(time.time()-t, 1))
    import PIL.Image as I; n = len(ims); w = 640; c = I.new('RGB', (w*2, (n+1)//2*361))
    for k, im in enumerate(ims): c.paste(I.fromarray((im*255).astype(np.uint8)).resize((w, 361)), (k % 2*w, k//2*361))
    c.save(WORK + '/aurora.png')
