# 구름 — 3차원 잡음으로 부푼 구름을 만들고, 해 쪽으로 빛을 따라가며 밝기를 셈한다(numba)
import numpy as np, math
from numba import njit, prange
def noise3(n, slope, seed, lo=1.5, hi=1e9):
    rng = np.random.default_rng(seed); f = np.fft.fftfreq(n)*n; r = np.fft.rfftfreq(n)*n
    k = np.sqrt(f[:, None, None]**2 + f[None, :, None]**2 + r[None, None]**2); k[0, 0, 0] = 1e9
    a = np.where((k >= lo) & (k <= hi), k**-slope, 0); x = np.fft.irfftn(np.fft.rfftn(rng.normal(size=(n, n, n)).astype(np.float32))*a, (n, n, n))
    x = (x-x.mean())/x.std(); return x.astype(np.float32)
@njit(fastmath=True, inline='always')
def tri(V, n, x, y, z):
    x = x - math.floor(x/n)*n; y = y - math.floor(y/n)*n; z = z - math.floor(z/n)*n
    i = int(x); j = int(y); k = int(z); a = x-i; b = y-j; c = z-k
    i %= n; j %= n; k %= n; i2 = (i+1) % n; j2 = (j+1) % n; k2 = (k+1) % n
    return ((V[k, j, i]*(1-a)+V[k, j, i2]*a)*(1-b)+(V[k, j2, i]*(1-a)+V[k, j2, i2]*a)*b)*(1-c)+((V[k2, j, i]*(1-a)+V[k2, j, i2]*a)*(1-b)+(V[k2, j2, i]*(1-a)+V[k2, j2, i2]*a)*b)*c
@njit(fastmath=True, inline='always')
def bil(M, n, x, y):
    x = x - math.floor(x/n)*n; y = y - math.floor(y/n)*n; i = int(x); j = int(y); a = x-i; b = y-j; i %= n; j %= n; i2 = (i+1) % n; j2 = (j+1) % n
    return (M[j, i]*(1-a)+M[j, i2]*a)*(1-b)+(M[j2, i]*(1-a)+M[j2, i2]*a)*b
@njit(fastmath=True, inline='always')
def dens(x, y, z, V, nv, sv, D3, nd, sd, M, nm, sm, z0, z1, cover, puff, fine, top):
    h = (z-z0)/(z1-z0)
    if h <= 0 or h >= 1: return 0.0
    m = bil(M, nm, x/sm*nm, y/sm*nm)
    c = m - cover                     # 구름이 있는 자리
    if c < -1.2: return 0.0
    prof = min(1.0, h/.12) * min(1.0, max(0.0, (1-h)/(.25+top)))
    b = tri(V, nv, x/sv*nv, y/sv*nv, z/sv*nv)
    d = c*1.0 + b*puff - (h**1.4)*.95 + prof*.35 - .1
    if d <= 0: return 0.0
    e = tri(D3, nd, x/sd*nd, y/sd*nd, z/sd*nd)
    d = d - fine*(.5+.5*abs(e))*(1-min(1.0, d*.7))
    if d <= 0: return 0.0
    return min(1.0, d*1.6)*prof
@njit(parallel=True, fastmath=True)
def march(Dir, tmax, ox, oy, oz, sx, sy, sz, V, D3, M, sv, sd, sm, z0, z1, cover, puff, fine, top, sigma, steps, lsteps, ldist, far, jit, sun, amb0, amb1, g1, g2, mixg, hazec, hazed):
    H, W = Dir.shape[0], Dir.shape[1]; out = np.zeros((H, W, 4), np.float32); nv = V.shape[0]; nd = D3.shape[0]; nm = M.shape[0]
    for j in prange(H):
        for i in range(W):
            dx, dy, dz = Dir[j, i, 0], Dir[j, i, 1], Dir[j, i, 2]
            # 구름 층을 지나는 구간
            if abs(dz) < 1e-5: dz = 1e-5
            ta = (z0-oz)/dz; tb = (z1-oz)/dz
            if ta > tb: ta, tb = tb, ta
            if ta < 0: ta = 0.0
            tb = min(tb, min(tmax[j, i], far))
            if tb <= ta: out[j, i, 3] = 1.0; continue
            mu = dx*sx+dy*sy+dz*sz
            p1 = (1-g1*g1)/(1+g1*g1-2*g1*mu)**1.5; p2 = (1-g2*g2)/(1+g2*g2-2*g2*mu)**1.5; ph = (p1*mixg+p2*(1-mixg))*.25
            T = 1.0; r = 0.0; gg = 0.0; b = 0.0; L = tb-ta
            n = steps; dt = L/n; t = ta + dt*jit[j % 64, i % 64]
            for k in range(n):
                x = ox+dx*t; y = oy+dy*t; z = oz+dz*t
                d = dens(x, y, z, V, nv, sv, D3, nd, sd, M, nm, sm, z0, z1, cover, puff, fine, top)
                if d > .003:
                    # 해 쪽으로 따라가며 가려진 정도
                    tau = 0.0; q = ldist/lsteps/3
                    s = q*.5
                    for l in range(lsteps):
                        tau += dens(x+sx*s, y+sy*s, z+sz*s, V, nv, sv, D3, nd, sd, M, nm, sm, z0, z1, cover, puff, fine, top)*q
                        s += q; q *= 1.45; s += q*.0
                    tau *= sigma
                    ms = math.exp(-tau) + .45*math.exp(-tau*.28) + .16*math.exp(-tau*.07)
                    pw = 1-math.exp(-2*d*3)
                    h = (z-z0)/(z1-z0); a = amb0*(1-h)+amb1*h
                    lr = sun[0]*ms*ph*pw + a[0]; lg = sun[1]*ms*ph*pw + a[1]; lb = sun[2]*ms*ph*pw + a[2]
                    hz = 1-math.exp(-t/hazed)
                    lr = lr*(1-hz)+hazec[0]*hz; lg = lg*(1-hz)+hazec[1]*hz; lb = lb*(1-hz)+hazec[2]*hz
                    st = math.exp(-d*sigma*dt)
                    r += T*(1-st)*lr; gg += T*(1-st)*lg; b += T*(1-st)*lb; T *= st
                    if T < .004: T = 0.0; break
                t += dt
            out[j, i, 0] = r; out[j, i, 1] = gg; out[j, i, 2] = b; out[j, i, 3] = T
    return out
