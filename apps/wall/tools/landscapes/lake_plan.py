# 겨울밤 호수 — 산 자리 고르기. 침식시킨 땅에서 호수 건너편으로 보일 산을 찾는다
import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE)
import numpy as np, math
from numba import njit, prange
import ridge_plan as rp
@njit(fastmath=True)
def h_at(H, n, dx, x, y):
    x = (x/dx) % n; y = (y/dx) % n; i = int(x); j = int(y); a = x-i; b = y-j; i2 = (i+1) % n; j2 = (j+1) % n
    return (H[j, i]*(1-a)+H[j, i2]*a)*(1-b)+(H[j2, i]*(1-a)+H[j2, i2]*a)*b
@njit(parallel=True, fastmath=True)
def silh(H, dx, C, base, vs, half, near, far, O):
    n = H.shape[0]; na = O.shape[1]
    for k in prange(C.shape[0]):
        ox, oy, hd = C[k, 0], C[k, 1], C[k, 2]
        for a in range(na):
            t = hd+half*(2*(a+.5)/na-1); sx = math.sin(t); cy = math.cos(t); m = -9.; r = near
            while r < far:
                w = min(1., max(0., (r-near)/900.)); w = w*w*(3-2*w); z = max(0., h_at(H, n, dx, ox+sx*r, oy+cy*r)-base)*vs*w; m = max(m, z/r); r *= 1.02
            O[k, a] = m
@njit(parallel=True, fastmath=True)
def view(H, dx, ox, oy, hd, base, vs, half, near, far, W, Hh, f, hor, sun, out):
    n = H.shape[0]
    for i in prange(W):
        t = hd+math.atan((i+.5-W/2)/f); sx = math.sin(t); cy = math.cos(t); top = Hh; r = near; cs = math.cos(t-hd)
        while r < far and top > 0:
            def_w = min(1., max(0., (r-near)/900.)); w = def_w*def_w*(3-2*def_w); x = ox+sx*r; y = oy+cy*r; z = max(0., h_at(H, n, dx, x, y)-base)*vs*w
            j = int(hor-f*z/(r*cs))
            if j < top:
                e = 14.; gx = (h_at(H, n, dx, x+e, y)-h_at(H, n, dx, x-e, y))*vs*w/(2*e); gy = (h_at(H, n, dx, x, y+e)-h_at(H, n, dx, x, y-e))*vs*w/(2*e); l = math.sqrt(1+gx*gx+gy*gy); d = max(0., (-gx*sun[0]-gy*sun[1]+sun[2])/l); up = 1/l; sn = min(1., max(0., (up-.60)*7)); c = (.12+.75*sn)*(.25+.9*d); c = c*math.exp(-r/16000)+.25*(1-math.exp(-r/16000))
                for q in range(max(0, j), top): out[q, i] = c
                top = max(0, j)
            r *= 1.004
if __name__ == '__main__':
    import PIL.Image as I; seed = int(sys.argv[1]); H = rp.land(seed); dx = rp.SIZE/H.shape[0]; base = float(np.percentile(H, 22)); print('h', H.min(), base, np.percentile(H, [50, 90, 99]).round(), H.max()); vs = float(sys.argv[2]); rng = np.random.default_rng(1); N = 60000
    C = np.stack([rng.random(N)*rp.SIZE, rng.random(N)*rp.SIZE, rng.random(N)*2*np.pi], -1); O = np.zeros((N, 48)); half = math.radians(37); silh(H, dx, C, base, vs, half, 800., 9000., O); A = np.degrees(np.arctan(O))
    pk = A.max(1); wh = A.argmax(1)/47; med = np.median(A, 1); sd = np.abs(np.diff(A, axis=1)).mean(1); low = np.minimum(A[:, :10].mean(1), A[:, -10:].mean(1))
    sc = -np.abs(pk-16.5)*.5-np.abs(med-9.5)*.35-np.minimum(np.abs(wh-.36), np.abs(wh-.60))*9+sd*2.2-np.abs(low-6)*.15; pick = []; 
    for k in np.argsort(-sc):
        if all(np.hypot(*(C[k, :2]-C[q, :2])) > 900 or abs(math.sin((C[k, 2]-C[q, 2])/2)) > .3 for q in pick): pick.append(k)
        if len(pick) == 9: break
    w, h = 426, 240; f = 24/36*w; sheet = I.new('L', (w*3, h*3))
    for q, k in enumerate(pick):
        o = np.zeros((h, w), np.float32); ox, oy, hd = C[k]; s = hd-1.15; el = math.radians(28); view(H, dx, ox, oy, hd, base, vs, half, 800., 14000., w, h, f, h*.62, np.array([math.sin(s)*math.cos(el), math.cos(s)*math.cos(el), math.sin(el)]), o); o[int(h*.62):] = .05; sheet.paste(I.fromarray((np.clip(o, 0, 1)**.7*255).astype(np.uint8)), (q % 3*w, q//3*h)); print(q, C[k].round(3).tolist(), round(pk[k], 1), round(med[k], 1))
    sheet.save(WORK + '/lake_plan%d.png' % seed)
