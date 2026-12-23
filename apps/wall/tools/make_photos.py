"""기본 그림 만들기 — 내 사진을 넣기 전에 걸어 둘 풍경 다섯 장을 numpy로 직접 그린다(남의 사진 없음).
python3 tools/make_photos.py → photos/*.jpg"""
import os
import numpy as np
from PIL import Image, ImageFilter

W, H = 2560, 1440
rng = np.random.default_rng(23)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'photos')
Y, X = np.mgrid[0:H, 0:W].astype(np.float32)
u, v = X / W, Y / H


def cloud(h, w, slope, sx=1.0, sy=1.0):
    """1/f 잡음. slope가 클수록 부드럽다. sx·sy로 한쪽으로 늘인다"""
    fy = np.fft.fftfreq(h)[:, None] * h * sy
    fx = np.fft.rfftfreq(w)[None] * w * sx
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1e9
    spec = np.fft.rfft2(rng.normal(size=(h, w))) / f ** slope
    x = np.fft.irfft2(spec, (h, w)).astype(np.float32)
    return (x - x.mean()) / x.std()


def ramp(t, stops):
    """[(자리, (r, g, b))] 사이를 잇는다"""
    at = [s[0] for s in stops]
    return np.stack([np.interp(t, at, [s[1][c] for s in stops]).astype(np.float32) for c in range(3)], -1)


def ridge(base, high, rough):
    n = np.arange(1, 900)
    amp = n ** -rough * rng.normal(size=len(n))
    phase = rng.uniform(0, 6.283, len(n))
    x = np.linspace(0, 6.283 * .8, W)
    line = (np.sin(np.outer(x, n) + phase) * amp).sum(1)
    return base - high * (line - line.min()) / (line.max() - line.min())


def over(img, color, mask):
    return img * (1 - mask[..., None]) + np.asarray(color, np.float32) * mask[..., None]


def save(name, img, grain=.012):
    luma = rng.normal(size=(H, W, 1)).astype(np.float32) * grain
    img = np.clip(img + luma * (.4 + .6 * np.sqrt(np.clip(img.mean(-1, keepdims=True), 0, 1))), 0, 1)
    Image.fromarray((img * 255 + .5).astype(np.uint8)).save(os.path.join(out, name + '.jpg'), quality=90)


def soft(img, r):
    small = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).resize((W // 4, H // 4), Image.BILINEAR)
    return np.asarray(small.filter(ImageFilter.GaussianBlur(r / 4)).resize((W, H), Image.BICUBIC), np.float32) / 255


# 1 새벽 능선 — 안개 속에 겹겹이 흐려지는 산
haze = cloud(H, W, 1.7, 1, 3)
img = ramp(v + haze * .012, [(0, (.21, .29, .45)), (.28, (.56, .53, .62)), (.44, (.96, .70, .55)), (.56, (1, .84, .66))])
sun = np.exp(-(((u - .63) * 1.78) ** 2 + (v - .43) ** 2) / .012)
img += sun[..., None] * np.array([.34, .26, .12], np.float32)
for i in range(7):
    k = i / 6
    top = ridge(.55 + .40 * k ** 1.15, .17 + .05 * np.sin(i * 2.2), 1.35 - .22 * k)
    inside = np.clip((v - top[None]) * H / 1.6 + .5, 0, 1)
    depth = np.clip((v - top[None]) / (.17 - .04 * k), 0, 1)
    body = ramp(np.full((1, 1), k, np.float32), [(0, (.80, .62, .60)), (.45, (.38, .37, .48)), (1, (.045, .075, .115))])
    mist = ramp(np.full((1, 1), k, np.float32), [(0, (1, .83, .70)), (.5, (.72, .62, .66)), (1, (.17, .20, .27))])
    fog = (depth ** 1.3 * np.clip(.75 + .22 * haze, 0, 1))[..., None]
    img = img * (1 - inside[..., None]) + (body * (1 - fog) + mist * fog) * inside[..., None]
save('1-새벽 능선', img)

# 2 해 질 녘 바다 — 해가 물결에 부서진다
sky = cloud(H, W, 1.8, 1, 4.5)
hz = .46
img = ramp(np.clip(v / hz, 0, 1) + sky * .03, [(0, (.10, .13, .30)), (.45, (.44, .24, .42)), (.78, (.93, .42, .32)), (1, (1, .70, .36))])
streak = np.clip(sky * .5 + .1, 0, 1) * np.clip(v / hz, 0, 1)
img = over(img, (1, .55, .38), streak * .5)
d = np.sqrt(((u - .37) * 1.78) ** 2 + (v - hz + .045) ** 2)
img += np.exp(-d / .10)[..., None] * np.array([.55, .33, .12], np.float32)
img = over(img, (1, .95, .78), np.clip((.036 - d) * 400, 0, 1))
sea = v > hz
deep = np.clip((v - hz) / (1 - hz), 0, 1)
row = 1 / (deep + .035)
wave = np.zeros((H, W), np.float32)
for i in range(46):
    a = rng.uniform(-.55, .55)
    f = rng.uniform(5, 60)
    wave += np.sin((u - .5) * 1.78 * f * np.cos(a) * row * .55 + row * f * (.8 + .5 * np.sin(a)) + rng.uniform(0, 6.3)) / f ** .55
wave /= wave[sea].std()
water = ramp(deep + wave * .035 * (1 - deep * .4), [(0, (.86, .46, .36)), (.12, (.55, .29, .36)), (.45, (.18, .15, .30)), (1, (.035, .055, .14))])
path = np.exp(-((u - .37) * 1.78 / (.035 + deep * .17)) ** 2)
glint = np.clip(wave * .8 + path * 1.5 - 1.25, 0, 1) * path
water += glint[..., None] * np.array([1.3, .82, .42], np.float32)
img = np.where(sea[..., None], water, img)
save('2-해 질 녘 바다', img)

# 3 겨울밤 — 별과 오로라가 호수에 비친다
hz = .66
top = np.zeros((H, W, 3), np.float32) + ramp(v / hz, [(0, (.012, .022, .06)), (.7, (.025, .07, .12)), (1, (.05, .13, .16))])
stars = np.zeros((H, W), np.float32)
sx, sy = rng.integers(2, W - 2, 3200), rng.integers(2, int(H * hz), 3200)
bright = rng.power(.25, 3200) ** 2
for dx, dy, k in ((0, 0, 1), (1, 0, .45), (-1, 0, .45), (0, 1, .45), (0, -1, .45)):
    np.maximum.at(stars, (sy + dy, sx + dx), (bright * k).astype(np.float32))
top += stars[..., None] * np.array([.9, .95, 1], np.float32)
line = np.linspace(0, 1, W)
for base, high, color, seed in ((.47, .36, (.16, .95, .56), 1.0), (.40, .30, (.20, .70, .80), 3.1), (.52, .24, (.55, .28, .78), 5.2)):
    foot = base + .09 * np.sin(line * 5.1 + seed) + .04 * np.sin(line * 13 + seed * 2)
    ray = np.interp(line * W, np.arange(W), cloud(1, W, .75)[0])
    ray = np.clip(.6 + .28 * ray, .05, 1.4)
    tall = high * (.65 + .35 * np.sin(line * 7.7 + seed * 3))
    q = (foot[None] - v) / tall[None]
    glow = np.where(q > 0, np.exp(-q * 2.6), np.exp(q * 26)) * ray[None] * (.55 + .45 * np.sin(line * 3.7 + seed) ** 2)[None]
    top += glow[..., None].astype(np.float32) * np.array(color, np.float32) * .62
far = ridge(hz, .16, 1.25)
top = over(top, (.012, .028, .045), np.clip((v - far[None]) * H / 1.6 + .5, 0, 1).astype(np.float32))
trees = hz - .012 - .028 * np.abs(cloud(1, W, .35)[0]) * (.5 + .5 * np.sin(line * 9) ** 2)
top = over(top, (.006, .012, .018), np.clip((v - trees[None]) * H / 1.4 + .5, 0, 1).astype(np.float32))
shore = int(H * hz)
ripple = cloud(H, W, 1.1, .5, 9)
src = np.clip(2 * shore - Y + ripple * 5 * np.clip((v - hz) * 9, 0, 1), 0, shore - 1).astype(np.int32)
side = np.clip(X + ripple * 3, 0, W - 1).astype(np.int32)
mirror = soft(top[src, side], 5) * np.array([.55, .66, .78], np.float32)
img = np.where((v > hz)[..., None], mirror, top)
save('3-겨울밤 호수', img * 1.12, .02)

# 4 모래 언덕 — 낮은 해가 만든 빛과 그림자
img = ramp(v + cloud(H, W, 1.8) * .012, [(0, (.40, .56, .70)), (.35, (.86, .80, .72)), (.5, (.98, .87, .72))])
fine = cloud(H, W, .55, 1, 1)
for i in range(6):
    k = i / 5
    n = np.linspace(0, 1, W)
    s = rng.uniform(0, 6.3)
    crest = .40 + .52 * k ** 1.2 + (.055 + .05 * k) * (np.sin(n * (3.3 - k) + s) + .42 * np.abs(np.sin(n * (2.1 + k) * 1.7 + s * 2)) * 2 - .5)
    slip = crest + (.10 + .24 * k) * (.55 + .45 * np.sin(n * (4.4 - k) + s * 1.7))
    in_ = np.clip((v - crest[None]) * H / 1.5 + .5, 0, 1).astype(np.float32)
    edge = np.clip((v - slip[None]) / (.004 + .03 * k), 0, 1)
    edge = edge * edge * (3 - 2 * edge)
    lit = ramp(np.full((1, 1), k, np.float32), [(0, (.93, .76, .60)), (.5, (.89, .59, .37)), (1, (.80, .44, .24))])
    dark = ramp(np.full((1, 1), k, np.float32), [(0, (.76, .62, .55)), (.5, (.50, .33, .30)), (1, (.24, .13, .15))])
    band = np.sin((v - crest[None]) * (900 - 560 * k) + 5 * np.sin(u * (9 + 5 * k) + s) + cloud(H // 8, W // 8, 1.9).repeat(8, 0).repeat(8, 1) * .9)
    tone = 1 + (.05 * k * band + .022 * fine)[..., None]
    img = img * (1 - in_[..., None]) + (lit * (1 - edge[..., None]) * 1.0 + dark * edge[..., None]) * tone * in_[..., None]
save('4-모래 언덕', img)

# 5 비 오는 거리 — 창에 맺힌 불빛
img = np.zeros((H, W, 3), np.float32) + ramp(v, [(0, (.03, .035, .08)), (.55, (.10, .06, .12)), (1, (.02, .02, .05))])
colors = [(1, .62, .24), (1, .36, .22), (.98, .80, .50), (.30, .62, 1), (.35, .92, .76), (1, .28, .45)]
for i in range(230):
    r = rng.uniform(26, 118) * (.55 + .6 * rng.random())
    cx = rng.uniform(-60, W + 60)
    cy = H * np.clip(rng.normal(.50, .17), .02, .98)
    x0, x1 = int(max(0, cx - r - 3)), int(min(W, cx + r + 3))
    y0, y1 = int(max(0, cy - r - 3)), int(min(H, cy + r + 3))
    if x1 <= x0 or y1 <= y0:
        continue
    d = np.sqrt((X[y0:y1, x0:x1] - cx) ** 2 + (Y[y0:y1, x0:x1] - cy) ** 2)
    disc = np.clip((r - d) / 2.5, 0, 1) * (.72 + .5 * np.clip((d / r - .82) * 6, 0, 1))
    c = np.array(colors[rng.choice(6, p=[.3, .17, .25, .12, .08, .08])], np.float32)
    img[y0:y1, x0:x1] += disc[..., None] * c * rng.uniform(.07, .34)
img = 1 - np.exp(-img * 1.45)
sharp = img.copy()
for i in range(1500): # 물방울은 뒤 풍경을 거꾸로 작게 비춘다
    r = 3 + 26 * rng.power(.45)
    cx, cy = rng.uniform(r, W - r), rng.uniform(r, H - r)
    x0, x1, y0, y1 = int(cx - r), int(cx + r) + 1, int(cy - r * 1.12), int(cy + r * 1.12) + 1
    y0, y1, x0, x1 = max(y0, 0), min(y1, H), max(x0, 0), min(x1, W)
    dx, dy = (X[y0:y1, x0:x1] - cx) / r, (Y[y0:y1, x0:x1] - cy) / (r * 1.12)
    q = dx * dx + dy * dy
    m = np.clip((1 - q) * r * .5, 0, 1)[..., None]
    sx = np.clip(cx - dx * (120 + 9 * r), 0, W - 1).astype(np.int32)
    sy = np.clip(cy - dy * (120 + 9 * r), 0, H - 1).astype(np.int32)
    drop = sharp[sy, sx] * (1.25 - .95 * q ** 2)[..., None] + (np.exp(-((dx + .35) ** 2 + (dy + .4) ** 2) / .03) * .75)[..., None]
    img[y0:y1, x0:x1] = img[y0:y1, x0:x1] * (1 - m) + drop * m
save('5-비 오는 거리', img, .016)
