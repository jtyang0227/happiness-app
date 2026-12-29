import numpy as np, sys; import os, sys; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.environ.get('WORK', '/tmp/landscapes'); os.makedirs(WORK, exist_ok=True); sys.path.insert(0, HERE); import post
Zf = np.load(WORK + '/desert_last.npz'); rgb = Zf['rgb'].astype(np.float32); pos = Zf['pos']; eye = Zf['eye']; sun = Zf['sun']
hit = np.abs(pos).sum(-1) > 0; d = np.where(hit, np.linalg.norm(pos-eye, axis=-1), 9000)
# 멀수록 옅은 모래 안개
z = np.where(hit, pos[..., 2], 60); den = np.exp(-np.clip((z+eye[2])/2-20, 0, 200)/60); t = 1-np.exp(-d/2600*den); t = np.where(hit, t, 0)
haze = np.array([.62, .44, .33], np.float32)*.55
rgb = rgb*(1-t[..., None]) + haze*t[..., None]
D = Zf['D']; ci = cirrus(D, seed=12, scale=1.0, ang=.35, cover=.44, soft=1.5)*(~hit); mu = D @ sun.astype(np.float32)
glow = np.array([1.0, .55, .33], np.float32)*.95 + np.array([1.0, .62, .36], np.float32)*(np.clip(mu, 0, 1)**6)[..., None]*1.4
rgb = rgb*(1-ci*.5)[..., None] + glow*(ci*.62)[..., None]
rgb = post.bloom(rgb, .05); im = post.agx(rgb, ev=.55, slope=1.12, power=1.32, sat=1.22)
post.finish(im, OUT if 'OUT' in globals() else (out + '.jpg'), grain=.0045)
