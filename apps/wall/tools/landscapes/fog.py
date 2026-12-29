# 운해 — 골짜기를 채운 구름바다. 산 그림자와 구름끼리의 그림자까지 셈한다(numba)
import numpy as np, math
from numba import njit, prange
from clouds import tri, bil
@njit(fastmath=True, inline='always')
def grid(H, n, g0, gs, x, y):
    u = (x-g0)/gs; v = (y-g0)/gs
    if u < 0 or v < 0 or u >= n-1 or v >= n-1: return -1e4
    i = int(u); j = int(v); a = u-i; b = v-j
    return (H[j, i]*(1-a)+H[j, i+1]*a)*(1-b)+(H[j+1, i]*(1-a)+H[j+1, i+1]*a)*b
@njit(parallel=True, fastmath=True)
def shade_top(H, g0, gs, sx, sy, tan, out):
    """해가 이 높이보다 위에서만 비친다 — 산이 드리운 그림자의 윗면"""
    n = H.shape[0]
    for j in prange(n):
        for i in range(n):
            x = g0+i*gs; y = g0+j*gs; best = -1e4; t = gs*1.5
            while t < 30000:
                z = grid(H, n, g0, gs, x+sx*t, y+sy*t)
                if z < -9e3: break
                v = z-t*tan
                if v > best: best = v
                if 2600-t*tan < best: break
                t += max(gs*.9, t*.012)
            out[j, i] = best
@njit(fastmath=True, inline='always')
def rho(x, y, z, V, nv, sv, D3, nd, sd, M, nm, sm, zt, amp, puff, fine, soft):
    top = zt + amp*bil(M, nm, x/sm*nm, y/sm*nm)
    if z > top+puff*3.2: return 0.0, top
    q = (top-z)/soft
    if q > 7: return 1.0, top
    b = tri(V, nv, x/sv*nv, y/sv*nv, z/sv*1.5*nv); d = q + b*puff/soft
    if d <= -.35: return 0.0, top
    e = tri(D3, nd, x/sd*nd, y/sd*nd, z/sd*1.3*nd); e2 = tri(D3, nd, x/sd*3.1*nd, y/sd*3.1*nd, z/sd*4.0*nd)
    d = d + fine*(e*.7+e2*.35)
    if d <= 0: return 0.0, top
    return min(1.0, d*d*.9+d*.12), top
@njit(parallel=True, fastmath=True)
def sea(Dir, tmax, ox, oy, oz, sx, sy, sz, V, D3, M, sv, sd, sm, zt, amp, puff, fine, soft, sigma, lsteps, ldist, S, g0, gs, jit, sun, amb0, amb1, g1, g2, mixg, step, far):
    H, W = Dir.shape[0], Dir.shape[1]; out = np.zeros((H, W, 5), np.float32); nv = V.shape[0]; nd = D3.shape[0]; nm = M.shape[0]; ns = S.shape[0]; zc = zt+amp*2.6+puff*3.2
    for j in prange(H):
        for i in range(W):
            dx, dy, dz = Dir[j, i, 0], Dir[j, i, 1], Dir[j, i, 2]; tb = min(tmax[j, i], far); out[j, i, 3] = 1.0
            if oz > zc:
                if dz >= -1e-5: continue
                ta = (zc-oz)/dz
            else: ta = 0.0
            if tb <= ta: continue
            mu = dx*sx+dy*sy+dz*sz; p1 = (1-g1*g1)/(1+g1*g1-2*g1*mu)**1.5; p2 = (1-g2*g2)/(1+g2*g2-2*g2*mu)**1.5; ph = (p1*mixg+p2*(1-mixg))*.25
            T = 1.0; r = 0.0; gg = 0.0; b = 0.0; tw = 0.0; w = 0.0; t = ta + step*jit[j % 64, i % 64]*max(4.0, ta*.004)
            while t < tb:
                x = ox+dx*t; y = oy+dy*t; z = oz+dz*t; dt = max(4.0, t*.004)*step
                d, top = rho(x, y, z, V, nv, sv, D3, nd, sd, M, nm, sm, zt, amp, puff, fine, soft)
                if d <= 0 and z > top+puff*1.2: dt *= 2.0
                if d > .002:
                    dt = min(dt, tb-t+.5); tau = 0.0; s = 5.0; q = ldist/lsteps/3.2
                    for l in range(lsteps):
                        dd, _ = rho(x+sx*s, y+sy*s, z+sz*s, V, nv, sv, D3, nd, sd, M, nm, sm, zt, amp, puff, fine, soft); tau += dd*q; s += q; q *= 1.5
                    tau *= sigma; sh = grid(S, ns, g0, gs, x, y); lit = min(1.0, max(0.0, (z-sh)/70.0+.5)); lit = lit*lit*(3-2*lit)
                    ms = math.exp(-tau) + .50*math.exp(-tau*.25) + .22*math.exp(-tau*.06); pw = 1-math.exp(-d*5); deep = math.exp(-max(0.0, top+puff-z)/85.0); k = ms*ph*pw*lit
                    lr = sun[0]*k + amb0[0]+(amb1[0]-amb0[0])*deep; lg = sun[1]*k + amb0[1]+(amb1[1]-amb0[1])*deep; lb = sun[2]*k + amb0[2]+(amb1[2]-amb0[2])*deep
                    st = math.exp(-d*sigma*dt); a = T*(1-st); r += a*lr; gg += a*lg; b += a*lb; tw += a*t; w += a; T *= st
                    if T < .004: T = 0.0; break
                t += dt
            out[j, i, 0] = r; out[j, i, 1] = gg; out[j, i, 2] = b; out[j, i, 3] = T; out[j, i, 4] = tw/w if w > 0 else 1e6
    return out
