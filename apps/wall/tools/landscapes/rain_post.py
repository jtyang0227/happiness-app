# 비 오는 거리 마무리 — 비안개, 빗줄기, 바닥에서 튀는 물, 빛 번짐
import numpy as np, os, math; from scipy.ndimage import gaussian_filter, zoom
z = np.load(out+'.npz'); rgb, pos, a, D, eye, fx, M, fd = [z[k_] for k_ in ('rgb', 'pos', 'a', 'D', 'eye', 'fx', 'M', 'fd')]; h_, w_ = rgb.shape[:2]; fx = float(fx); fd = float(fd); e_ = lambda k_, d: float(os.environ.get(k_, d)); q = max(w_, h_)/2048; rgb = np.minimum(rgb, 60.)
d = np.linalg.norm(pos-eye, axis=-1); d = np.where((d < 1) | (d > 400), 180, d); d = gaussian_filter(d, 3*q)[..., None]
def blur(im, r): f = max(1, int(r/5)); s_ = im[:h_//f*f, :w_//f*f].reshape(h_//f, f, w_//f, f, 3).mean((1, 3)); s_ = gaussian_filter(s_, (r/f, r/f, 0), mode='nearest'); s_ = zoom(s_, (h_/s_.shape[0], w_/s_.shape[1], 1), order=1); return s_[:h_, :w_]
g1, g2 = blur(rgb, 46*q), blur(rgb, 150*q); T = np.exp(-np.maximum(d-6, 0)/e_('FO', 260)); im = rgb*T+(g1*e_('F1', .30)+g2*e_('F2', .22)+np.array([.003, .006, .013]))*(1-T)
rng = np.random.default_rng(12); light = blur(im, 26*q)*.75+g1*.25; R_ = np.zeros((h_, w_), np.float32); ls = .30
def streak(B, x, y, L, w, k_, tilt):
    x0, x1 = int(max(0, x-w*3-abs(tilt)*L)), int(min(w_, x+w*3+abs(tilt)*L+2)); y0, y1 = int(max(0, y)), int(min(h_, y+L+1))
    if x1 <= x0 or y1 <= y0: return
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32); u = (yy-y)/L; B[y0:y1, x0:x1] += k_*np.exp(-((xx-x-tilt*(yy-y))/w)**2)*np.clip(np.minimum(u, 1-u)*5, 0, 1)
n_ = int(e_('NR', 9000)*(w_*h_)/(2048*1152)**1.0*(1/q**0) if q > .9 else e_('NR', 9000)*.45); dd = 4+58*rng.random(n_)**.62; F = 85e-3; N_ = .62
for x, y, d1, j in zip(rng.random(n_)*w_*1.1-.05*w_, rng.random(n_)*h_*1.2-.2*h_, dd, rng.random(n_)):
    coc = F*F/N_*abs(d1-fd)/(d1*(fd-F))/.036*max(w_, h_); L = .19*fx/d1; w0 = .0011*fx/d1; w = math.hypot(max(w0, .42*q), coc*.36); streak(R_, x, y, L+coc*.5, w, (.35+.9*j)*max(w0, .10*q)/w, .055)
im = im+R_[..., None]*light*e_('RA', 1.7)
# 바닥에서 튀는 물방울: 초점 가까운 길 위에만
gy = np.array([0, 0, -1.]); S_ = np.zeros((h_, w_), np.float32); P_ = rng.random((int(e_('NS', 2600)*(1 if q > .9 else .4)), 4))
for u, v, r1, r2 in P_:
    y_ = 11+34*u**1.2; x_ = (v-.5)*y_*.62; L = (np.array([x_, y_, .012])-eye)@M; X, Y = w_/2+fx*L[0]/-L[2], h_/2-fx*L[1]/-L[2]; m_ = fx/y_; coc = F*F/N_*abs(y_-fd)/(y_*(fd-F))/.036*max(w_, h_)
    if not (4 < X < w_-4 and 4 < Y < h_-4): continue
    for j in range(5): an = (r1*7+j*1.7) % 1; hx = (an-.5)*.050*m_; hy = (.012+.040*((r2*5+j*.37) % 1))*m_; streak(S_, X+hx, Y-hy, max(1.2*q, .010*m_)+coc*.4, math.hypot(.40*q, coc*.36), .55*(.4*q)/math.hypot(.40*q, coc*.36), 0.)
im = im+np.minimum(S_, 3)[..., None]*light
im = post.bloom(im.astype(np.float32), e_('BL', .12)); v = post.agx(im, ev=e_('EV', .2), slope=e_('SL', 1.15), power=e_('PW', 1.22), sat=e_('SA', 1.14)); post.finish(v, out+'.jpg', grain=.005 if w_*h_ > 1.2e6 else .003, vignette=.16, sharpen=.2, seed=9, q=90)
