# 새벽 능선 — 어디에 서서 어디를 볼지 빠르게 고른다(높이 그물 광선 따라가기)
import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE)
import numpy as np, math, os, time
from numba import njit, prange
from PIL import Image
import erode
SIZE = 16000.
def land(seed):
    p = WORK + '/land%d.npy' % seed
    if not os.path.exists(p):
        h, A = erode.grow(SIZE, seed, sizes=((160, 300), (320, 90), (640, 34), (1280, 10)), K=1.6e-5, rate=1.0e-3, bands=5); np.save(p, h.astype(np.float32)); print('land', seed, h.max())
    return np.load(p)
@njit(fastmath=True, inline='always')
def hat(H, n, dx, x, y):
    P = 2.0*(n-1)
    u = x/dx; v = y/dx; u = u-math.floor(u/P)*P; v = v-math.floor(v/P)*P
    if u > n-1: u = P-u
    if v > n-1: v = P-v
    i = min(int(u), n-2); j = min(int(v), n-2); a = u-i; b = v-j
    return (H[j, i]*(1-a)+H[j, i+1]*a)*(1-b)+(H[j+1, i]*(1-a)+H[j+1, i+1]*a)*b
@njit(parallel=True, fastmath=True)
def cast(H, dx, ox, oy, oz, head, lens, W, Hh, pitch, zf, sun, out):
    n = H.shape[0]; f = lens/36*W; ch = math.cos(head); sh = math.sin(head)
    for j in prange(Hh):
        for i in range(W):
            cx = (i+.5-W/2)/f; cy = -(j+.5-Hh/2)/f + pitch
            l = math.sqrt(cx*cx+cy*cy+1); fx = cx/l; fz = cy/l; fy = 1/l
            dxw = fx*ch+fy*sh; dyw = -fx*sh+fy*ch; t = 40.0; hit = 0; zz = 0.0
            while t < 60000:
                x = ox+dxw*t; y = oy+dyw*t; z = oz+fz*t; g = hat(H, n, dx, x, y)
                if z < max(g, zf): hit = 1 if g > zf else 2; break
                t += max(6.0, (z-max(g, zf))*.45, t*.002)
            if hit == 0: out[j, i] = .93-.3*max(0, cy); continue
            e = 14.0; gx = (hat(H, n, dx, x+e, y)-hat(H, n, dx, x-e, y))/(2*e); gy = (hat(H, n, dx, x, y+e)-hat(H, n, dx, x, y-e))/(2*e); q = math.sqrt(gx*gx+gy*gy+1)
            c = .80 if hit == 2 else .06+.42*max(0.0, (-gx*sun[0]-gy*sun[1]+sun[2])/q)
            k = 1-math.exp(-t/16000); out[j, i] = c*(1-k)+.86*k
if __name__ == '__main__':
    seed = int(sys.argv[1]); H = land(seed); n = H.shape[0]; dx = SIZE/n; zf = float(sys.argv[2]) if len(sys.argv) > 2 else 760.; rng = np.random.default_rng(seed*7+int(os.environ.get('R', 0)))
    print(seed, H.max(), np.percentile(H, [20, 50, 80])); ims = []; W, Hh = 400, 225
    from scipy.ndimage import maximum_filter
    top = (maximum_filter(H, 61) == H) & (H > zf+180); js, is_ = np.where(top); pick = rng.permutation(len(js))[:24]; k = 0
    for q in pick:
        # 봉우리에서 조금 내려온 자리에 서서, 앞이 가장 트인 쪽을 본다
        px, py, pz = is_[q]*dx, js[q]*dx, H[js[q], is_[q]]; best = None
        for hd in np.linspace(0, 2*math.pi, 24, endpoint=False):
            s = np.linspace(300, 9000, 60); v = np.array([hat(H, n, dx, px+math.sin(hd)*a, py+math.cos(hd)*a) for a in s]); c = np.maximum(v, zf); open_ = np.mean(c[:14] < pz-120); layers = np.sum((v[1:-1] > v[:-2]) & (v[1:-1] > v[2:]) & (v[1:-1] > zf+60) & (v[1:-1] < pz+250)); sc = open_*3+layers*.5-(v.max() > pz+400)*2
            if best is None or sc > best[0]: best = (sc, hd)
        ims.append((best[0], q, px, py, pz, best[1]))
    ims.sort(reverse=True); o = Image.new('L', (W*3+12, (Hh+6)*4)); 
    for k, (sc, q, px, py, pz, hd) in enumerate(ims[:12]):
        out = np.zeros((Hh, W), np.float32); a = hd+.65; sun = np.array([math.sin(a), math.cos(a), .12]); cast(H, dx, px, py, pz+40, hd, 34., W, Hh, -.10, zf, sun, out)
        o.paste(Image.fromarray((np.clip(out, 0, 1)*255).astype(np.uint8)), ((k % 3)*(W+6), k//3*(Hh+6))); print(k, round(sc, 1), '%.0f,%.0f,%.0f,%.3f' % (px, py, pz, hd))
    o.save(WORK + '/rp%d.png' % seed)
