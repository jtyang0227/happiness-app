import numpy as np, sys; import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE); import post
Zf = np.load(out+'.npz'); rgb, pos, a, sky, disc, halo, D, eye = [Zf[k] for k in ('rgb', 'pos', 'a', 'sky', 'disc', 'halo', 'D', 'eye')]; a = a[..., None] if a.ndim == 2 else a
d = np.linalg.norm(pos-eye, axis=-1); hz = sky[np.argmin(np.abs(D[:, D.shape[1]//2, 2]-.012))][None]
t = np.clip(1-np.exp(-np.maximum(d-60, 0)/5200.), 0, 1)[..., None]*(a > .02)
rgb = np.minimum(rgb, 30); rgb = rgb*(1-t) + hz*t*a*.92
img = rgb + (sky+disc)*(1-a) + halo*.34
img = post.bloom(img, .10); im = post.agx(img, ev=-.10, slope=1.13, power=1.36, sat=1.26)
post.finish(im, out+'.jpg', grain=.0045 if im.shape[1] > 1100 else .003, vignette=.22)
