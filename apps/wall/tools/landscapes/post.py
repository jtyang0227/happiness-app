# 현상(톤·빛 번짐·입자) — 선형 HDR을 사진처럼 마무리
import numpy as np, OpenEXR
from scipy.ndimage import gaussian_filter, zoom
from PIL import Image
def read(path):
    f = OpenEXR.File(path); ch = f.channels()
    return {k: v.pixels for k, v in ch.items()}
def write(path, rgb):
    rgb = np.ascontiguousarray(rgb.astype(np.float32))
    OpenEXR.File({'compression': OpenEXR.ZIP_COMPRESSION, 'type': OpenEXR.scanlineimage}, {'RGB': rgb}).write(path)
IN = np.array([[.842479062253094, .0784335999999992, .0792237451477643], [.0423282422610123, .878468636469772, .0791661274605434], [.0423756549057051, .0784336, .879142973793104]], np.float32)
OUT = np.linalg.inv(IN).astype(np.float32)
def agx(rgb, ev=0.0, slope=1.0, power=1.0, sat=1.0, offset=0.0):
    x = np.maximum(rgb * 2.0**ev, 1e-10) @ IN.T
    x = np.clip((np.log2(np.maximum(x, 1e-10)) + 12.47393) / (4.026069 + 12.47393), 0, 1)
    x2 = x*x; x4 = x2*x2
    y = 15.5*x4*x2 - 40.14*x4*x + 31.96*x4 - 6.868*x2*x + .4298*x2 + .1191*x - .00232
    y = np.maximum(y*slope + offset, 0)**power
    l = (y @ np.array([.2126, .7152, .0722], np.float32))[..., None]
    y = l + (y - l)*sat
    y = np.maximum(y @ OUT.T, 0)
    return np.clip(y, 0, 1)   # 표시용 값(감마 2.2 상당) — 그대로 8비트로
def bloom(rgb, amount=.06, radii=(4, 12, 40, 110), knee=1.0):
    h = rgb.shape[0]/1152
    b = np.zeros_like(rgb)
    src = np.minimum(rgb, 40)
    for r in radii:
        s = r*h; k = max(1, int(s/3))
        small = src[::1]
        if k > 1:
            H, W = src.shape[0]//k*k, src.shape[1]//k*k
            small = src[:H, :W].reshape(H//k, k, W//k, k, 3).mean((1, 3))
        g = np.stack([gaussian_filter(small[..., c], s/k, mode='nearest') for c in range(3)], -1)
        if k > 1:
            g = np.stack([np.asarray(Image.fromarray(g[..., c].astype(np.float32)).resize((src.shape[1], src.shape[0]), Image.BICUBIC)) for c in range(3)], -1)
        b += g
    return rgb*(1-amount) + b/len(radii)*amount
def finish(img, path, grain=.012, vignette=.18, sharpen=.35, seed=1, q=88):
    H, W = img.shape[:2]
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); m = max(H, W)/2
    r2 = ((x-W/2)/m)**2 + ((y-H/2)/m)**2
    img = img*(1 - vignette*np.clip(r2, 0, 1.4))[..., None]
    if sharpen:
        l = img.mean(-1); d = l - gaussian_filter(l, 1.1*max(1, H/1152)); img = img + (np.clip(d, -.06, .06)*sharpen)[..., None]
    if grain:
        n = gaussian_filter(np.random.default_rng(seed).normal(size=(H, W)).astype(np.float32), .6); n /= n.std()
        l = img.mean(-1); img = img + (n*grain*(.35 + 1.2*np.sqrt(np.clip(l*(1-l), 0, .25))))[..., None]
    im = Image.fromarray((np.clip(img, 0, 1)*255 + .5).astype(np.uint8)); im.save(path, quality=q, subsampling=0 if q > 85 else 2, optimize=True, progressive=True)
    im.save(path.rsplit('.', 1)[0] + '.png')
    return im
