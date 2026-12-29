# 산 — 물길이 깎아 낸 땅을 셈으로 만든다(융기 + 하천 침식 + 비탈 무너짐). Braun & Willett 2013의 순서 셈법
import numpy as np, math, sys, time, heapq
from numba import njit, prange
@njit(fastmath=True)
def fill(h, eps):
    """갇힌 웅덩이를 메워 물이 가장자리까지 흐르게 한다(우선순위 채우기)"""
    n, m = h.shape; done = np.zeros((n, m), np.uint8); q = [(h[0, 0], 0)]; q.pop()
    for j in range(n):
        for i in range(m):
            if j == 0 or i == 0 or j == n-1 or i == m-1: heapq.heappush(q, (h[j, i], j*m+i)); done[j, i] = 1
    while q:
        z, k = heapq.heappop(q); j = k//m; i = k-j*m
        for a in range(-1, 2):
            for b in range(-1, 2):
                y = j+a; x = i+b
                if y < 0 or x < 0 or y >= n or x >= m or done[y, x]: continue
                done[y, x] = 1
                if h[y, x] < z+eps: h[y, x] = z+eps
                heapq.heappush(q, (h[y, x], y*m+x))
@njit(fastmath=True, parallel=True)
def receivers(h, rec, dist, dx):
    n, m = h.shape
    for j in prange(n):
        for i in range(m):
            k = j*m+i; rec[k] = k; dist[k] = dx
            if j == 0 or i == 0 or j == n-1 or i == m-1: continue
            best = 0.0
            for a in range(-1, 2):
                for b in range(-1, 2):
                    if a == 0 and b == 0: continue
                    d = dx*(1.41421356 if a and b else 1.0); s = (h[j, i]-h[j+a, i+b])/d
                    if s > best: best = s; rec[k] = (j+a)*m+i+b; dist[k] = d
@njit(fastmath=True)
def stack(rec, order, nd, D, tmp):
    N = rec.size; nd[:] = 0
    for k in range(N): nd[rec[k]] += 1
    D[0] = 0
    for k in range(N): D[k+1] = D[k]+nd[k]
    tmp[:] = D[:N]
    dn = np.empty(N, np.int32)
    for k in range(N): r = rec[k]; dn[tmp[r]] = k; tmp[r] += 1
    c = 0; st = np.empty(N, np.int32)
    for k in range(N):
        if rec[k] != k: continue
        sp = 0; st[0] = k; sp = 1
        while sp:
            sp -= 1; q = st[sp]; order[c] = q; c += 1
            for l in range(D[q], D[q+1]):
                if dn[l] != q: st[sp] = dn[l]; sp += 1
    return c
@njit(fastmath=True)
def incise(h, rec, dist, order, A, K, m, dt, cell):
    N = rec.size; A[:] = cell
    for l in range(N-1, -1, -1):
        k = order[l]; r = rec[k]
        if r != k: A[r] += A[k]
    f = h.ravel()
    for l in range(N):
        k = order[l]; r = rec[k]
        if r == k: continue
        F = K*dt*A[k]**m/dist[k]
        if f[r] < f[k]: f[k] = (f[k]+F*f[r])/(1+F)
@njit(fastmath=True, parallel=True)
def talus(h, out, dx, t):
    n, m = h.shape
    for j in prange(1, n-1):
        for i in range(1, m-1):
            s = 0.0
            for a in range(-1, 2):
                for b in range(-1, 2):
                    if a == 0 and b == 0: continue
                    d = dx*(1.41421356 if a and b else 1.0); e = h[j+a, i+b]-h[j, i]; lim = t*d
                    if e > lim: s += (e-lim)*.09
                    elif e < -lim: s += (e+lim)*.09
            out[j, i] = h[j, i]+s
def mountains(n=768, size=16000., seed=1, iters=140, up=None, K=2.2e-5, m=.45, dt=2.0e4, rate=8e-4, tal=.85, h0=None, log=False):
    dx = size/n; rng = np.random.default_rng(seed)
    h = (rng.random((n, n))*30).astype(np.float64) if h0 is None else h0.astype(np.float64)
    N = n*n; rec = np.empty(N, np.int32); dist = np.empty(N, np.float64); order = np.empty(N, np.int32); nd = np.empty(N, np.int32); D = np.empty(N+1, np.int64); tmp = np.empty(N, np.int64); A = np.empty(N, np.float64)
    U = np.full((n, n), rate) if up is None else up*rate; edge = np.ones((n, n)); edge[0] = edge[-1] = 0; edge[:, 0] = edge[:, -1] = 0; o = h.copy(); t = time.time()
    for it in range(iters):
        h += U*dt*edge
        if it < 24 or it % 6 == 0: fill(h, 1e-3)
        receivers(h, rec, dist, dx); c = stack(rec, order, nd, D, tmp); incise(h, rec, dist, order, A, K, m, dt, dx*dx)
        for _ in range(2): o[:] = h; talus(h, o, dx, tal); h, o = o, h
    if log: print('mountains', n, iters, round(time.time()-t, 1), 's', h.max())
    return h.astype(np.float32), A.reshape(n, n).astype(np.float32)
def grow(size, seed, sizes=((160, 260), (320, 90), (640, 40), (1280, 14)), bands=6, up=None, rough=.012, log=False, **kw):
    """성근 땅에서 큰 골짜기부터 잡고, 두 배씩 촘촘하게 키우며 잔골짜기를 깎는다"""
    from scipy.ndimage import zoom, gaussian_filter
    rng = np.random.default_rng(seed+40); n = 512; f = np.sqrt(np.fft.fftfreq(n)[:, None]**2+np.fft.rfftfreq(n)[None]**2)*n; f[0, 0] = 1e9
    u = np.fft.irfft2(np.fft.rfft2(rng.normal(size=(n, n)))*np.where(f < bands, f**-1.1, 0), (n, n)); u = (u-u.min())/(u.max()-u.min()) if up is None else up; h = None
    for k, (n, it) in enumerate(sizes):
        uu = zoom(u, n/u.shape[0], order=1); uu = uu[:n, :n]; uu = np.pad(uu, ((0, n-uu.shape[0]), (0, n-uu.shape[1])), 'edge')
        if h is not None:
            h = zoom(h, n/h.shape[0], order=3)[:n, :n]; dx = size/n; h = h + gaussian_filter(rng.normal(size=(n, n)), .8)*dx*rough*30
        h, A = mountains(n, size, seed+k, it, up=.3+1.2*uu, h0=h, log=log, **kw)
    return h, A
def shade(h, dx, az=2.4, el=.5):
    gy, gx = np.gradient(h, dx); nn = np.stack([-gx, -gy, np.ones_like(h)], -1); nn /= np.linalg.norm(nn, axis=-1, keepdims=True); l = np.array([math.sin(az)*math.cos(el), math.cos(az)*math.cos(el), math.sin(el)]); return np.clip(nn@l, 0, 1)
if __name__ == '__main__':
    from PIL import Image
    import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE)
    ims = []
    k = 0
    for sd in (1, 2, 3):
        h, A = grow(16000., sd, sizes=((128, 300), (256, 90), (512, 36)), log=sd == 1, K=1.6e-5, rate=1.0e-3); s = shade(h, 16000/512); ims.append(Image.fromarray((np.clip(s*.8+h/h.max()*.35, 0, 1)*255).astype(np.uint8))); np.save(WORK + '/er%d.npy' % sd, h); print(sd, h.max())
    o = Image.new('L', (512*3+20, 512)); [o.paste(i, (k*522, 0)) for k, i in enumerate(ims)]; o.save(WORK + '/er.png')
