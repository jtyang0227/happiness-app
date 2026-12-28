"""벽 소리 만들기 — numpy로 직접 만든다(녹음 파일 없음). python3 tools/make_sounds.py → sounds/*.wav"""
import os
import wave
import numpy as np

RATE = 32000
rng = np.random.default_rng(5)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sounds')


def save(name, x, peak):
    x = x / np.abs(x).max() * peak
    with wave.open(os.path.join(out, name + '.wav'), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes((x * 32767).astype('<i2').tobytes())


def band(n, lo, hi):
    """주파수 대역만 남긴 잡음. FFT로 만들어 앞뒤가 이어진다"""
    f = np.fft.rfftfreq(n, 1 / RATE)
    spec = np.fft.rfft(rng.normal(size=n)) / (1 + (lo / np.maximum(f, 1e-6)) ** 6) / (1 + (f / hi) ** 4)
    x = np.fft.irfft(spec, n)
    return x / x.std()


# 낮은 울림 — 24초마다 제자리로 돌아오게 주파수를 1/24 Hz의 배수로 맞춘다
long = 24
n = RATE * long
t = np.arange(n) / RATE
low = np.zeros(n)
for freq, amp in ((55, 1), (82.5, .6), (110, .5), (165, .26), (220, .12), (277.5, .07)):
    for shift in (-1, 1):
        f = round(freq * long + shift * rng.integers(1, 4)) / long
        low += amp * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.3)) * (1 + .4 * np.sin(2 * np.pi * rng.integers(1, 4) / long * t + rng.uniform(0, 6.3)))
save('low', low / low.std() + band(n, 120, 500) * .10 * (1 + .5 * np.sin(2 * np.pi * 2 / long * t)), .6)

# 모래 — 고운 알갱이가 쓸리는 소리
n = RATE * 5
t = np.arange(n) / RATE
sand = band(n, 1500, 5200) * (1 + .35 * np.clip(band(n, 5, 28), -2, 2)) + band(n, 300, 900) * .25
save('sand', sand, .5)


def ring(x, long, dry):
    """전시장 울림을 섞는다. 고리로 감아 앞뒤가 이어지고, 한 번만 나는 소리에는 뒤에 빈자리를 두고 쓴다"""
    n = len(x)
    t = np.arange(n) / RATE
    room = band(n, 200, 5000) * np.exp(-t * 6.9 / long) * np.minimum(1, t / .004)
    wet = np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(room), n)
    return x / x.std() * dry + wet / wet.std() * (1 - dry)


def swell(n, times, low):
    """천천히 커졌다 작아지는 모양(1초에 times번쯤). 앞뒤가 이어진다"""
    x = band(n, times * .4, times)
    return low + (1 - low) * np.clip(.5 + .32 * x, 0, 1)


def bubble(freq, up):
    """물방울 하나 — 물속 공기 방울은 줄어들면서 음이 살짝 올라간다"""
    r = 3 / freq
    d = .13 / r + .0072 * r ** -1.5
    t = np.arange(int(RATE * 6 / d)) / RATE
    return np.sin(2 * np.pi * freq * (t + up * d * t * t / 2)) * np.exp(-d * t) * np.minimum(1, t * freq)


def drop_in(x, at, y):
    """소리 y를 at 자리에 더한다. 끝을 넘으면 처음으로 돌아온다"""
    np.add.at(x, (at + np.arange(len(y))) % len(x), y)


# 물 — 손으로 물을 젓는 소리: 크고 작은 방울이 뭉쳐서 올라오고, 밑에서 물이 밀린다
n = RATE * 9
x = np.zeros(n)
busy = swell(n, 1.3, .04) ** 1.8
for at in rng.choice(n, 1050, p=busy / busy.sum()):
    freq = 330 * 2 ** (rng.beta(1.6, 2.0) * 3.1)
    drop_in(x, at, bubble(freq, rng.uniform(.02, .17)) * (330 / freq) ** .8 * rng.lognormal(0, .85))
push = band(n, 140, 620) * swell(n, 1.1, .15)
water = ring(np.tanh(x / x.std() * .42) + push * .26, .9, .76)

# 천 — 비단이 스치는 소리: 손길 하나마다 아주 짧은 스침 수십 개가 몰려 사각거리고, 그 밑에 바람이 얇게 깔린다
n = RATE * 9
x, air = np.zeros(n), np.zeros(n)
wind = band(n, 280, 1500)
for i in range(34):
    at, k = int(n * (i + rng.uniform(-.4, .4)) / 34), int(RATE * rng.uniform(.18, .52))
    e = np.sin(np.pi * np.linspace(0, 1, k) ** rng.uniform(.5, 1.1)) ** 2
    v, tone = rng.lognormal(0, .45), rng.uniform(2600, 4300)
    drop_in(air, at, e * v)
    for j in rng.choice(k, int(k / RATE * 300), p=e / e.sum()):
        m = int(RATE * rng.uniform(.0015, .009))
        slip = np.sin(2 * np.pi * tone * 2 ** rng.normal(e[j] * .45, .33) * np.arange(m) / RATE + rng.uniform(0, 6.3)) * rng.normal(size=m)
        drop_in(x, at + j, slip * np.sin(np.pi * np.arange(m) / m) ** 2 * v * rng.lognormal(0, .8))
f = np.maximum(np.fft.rfftfreq(n, 1 / RATE), 1e-6)
x = np.fft.irfft(np.fft.rfft(x) / (1 + (f / 7000) ** 4) / (1 + (1300 / f) ** 4), n)
air = wind * air
cloth = ring(np.tanh(x / x.std() * .5) + air / air.std() * .16, .6, .84)


def loud(x):
    """귀에 들리는 크기(A 가중)"""
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    a = 12194 ** 2 * f ** 4 / ((f ** 2 + 20.6 ** 2) * np.sqrt((f ** 2 + 107.7 ** 2) * (f ** 2 + 737.9 ** 2)) * (f ** 2 + 12194 ** 2)) * 1.259
    return np.fft.irfft(np.fft.rfft(x) * a, len(x)).std()


# 작품을 바꿔 걸어도 크기가 비슷하게, 귀에 들리는 크기를 모래에 맞춘다
want = loud(sand / np.abs(sand).max() * .5)
for name, x in (('water', water), ('silk', cloth)):
    save(name, x, min(.92, want / loud(x) * np.abs(x).max()))


def bell(freq, long, soft):
    t = np.arange(int(RATE * long)) / RATE
    x = sum(a * np.sin(2 * np.pi * freq * m * t) * np.exp(-t * d) for m, a, d in ((1, 1, 1.5), (2.0, .3, 2.6), (2.99, .12, 4.5), (.5, .35, 1.2)))
    return x * np.minimum(1, t / soft) * np.minimum(1, (t[-1] - t) / .3)


def chord(name, long, notes, soft):
    x = np.zeros(int(RATE * long))
    for at, f, v in notes:
        b = bell(f, long - at, soft)
        k = int(RATE * at)
        x[k:k + len(b)] += b[:len(x) - k] * v
    save(name, x, .7)


def once(name, x, long, peak):
    """한 번만 나는 소리: 뒤에 울림이 사라질 자리를 두고, 끝을 부드럽게 닫는다"""
    n = int(RATE * long)
    y = np.zeros(n)
    y[:len(x)] = x[:n]
    y = ring(y, long * .55, .62)
    save(name, y * np.minimum(1, np.arange(n) / (RATE * .002)) * np.minimum(1, (n - np.arange(n)) / (RATE * .5)), peak)


# 수면에 다음 사진이 떨어지는 물방울 하나
x = np.zeros(int(RATE * .5))
drop_in(x, 0, band(int(RATE * .006), 1800, 6000) * np.hanning(int(RATE * .006)) * .10)
for at, freq, up, v in ((.012, 430, .20, 1), (.105, 760, .13, .34), (.185, 1080, .10, .16)):
    drop_in(x, int(RATE * at), bubble(freq, up) * v)
once('drop', x, 3.0, .6)

# 비단이 차례로 넘어가는 소리 — 얇은 천이 한 줄로 촤르르 넘어가며 커졌다가 잦아든다
n = int(RATE * 3.2)
x = np.zeros(n)
most = 34
for i in range(most):
    at = 2.75 * (i / most) ** 1.08 + rng.uniform(-.012, .012) + .02
    k = int(RATE * rng.uniform(.085, .15))
    t = np.arange(k) / k
    e = np.minimum(1, t / .16) * (1 - t) ** 2.2
    flap = band(k, 1700, 5600) * .5 + band(k, 300, 1400) * .85
    drop_in(x, int(RATE * at), flap * e * rng.uniform(.55, 1) * np.sin(np.pi * (i + 2.5) / (most + 4)) ** .9)
once('turn', x, 4.2, .5)


chord('open', 4.0, ((0, 220, 1), (.12, 330, .7), (.26, 440, .5), (.44, 659.3, .3)), .05)
chord('open-pond', 4.6, ((0, 740, .30), (.17, 554.4, .5), (.36, 440, .7), (.60, 329.6, .8), (.60, 164.8, .5)), .03)
chord('open-silk', 4.6, ((0, 220, .8), (.07, 277.2, .5), (.14, 329.6, .55), (.22, 440, .5), (.31, 554.4, .36), (.42, 659.3, .28), (.56, 880, .16)), .09)
chord('calm', 5.0, ((0, 165, 1), (.05, 247.5, .55), (.10, 330, .3)), .5)


# 비 — 창 안에서 듣는 빗소리: 멀리서 고르게 내리는 비, 유리를 치는 작은 방울, 가끔 떨어지는 굵은 방울. 13초마다 이어진다
def tap(freq, q):
    """유리를 치는 방울 하나 — 톡 하고 바로 멎는다"""
    t = np.arange(int(RATE * 7 * q / (np.pi * freq))) / RATE
    return np.sin(2 * np.pi * freq * t) * np.exp(-np.pi * freq / q * t)


n = RATE * 13
x = np.zeros(n)
gust = swell(n, .35, .45)
for at in rng.choice(n, 13 * 190, p=gust / gust.sum()):
    drop_in(x, at, tap(2300 * 2 ** rng.normal(0, .55), rng.uniform(3, 7)) * rng.lognormal(0, 1.0))
for at in rng.choice(n, 13 * 12, p=gust / gust.sum()):
    v = rng.lognormal(.6, .5)
    drop_in(x, at, tap(520 * 2 ** rng.normal(0, .6), rng.uniform(1.6, 3)) * v)
    drop_in(x, at, tap(rng.uniform(2400, 5200), rng.uniform(2, 4)) * v * .8)
far = band(n, 700, 4600) * (.7 + .3 * gust) + band(n, 120, 420) * .16
rain = ring(np.tanh(x / x.std() * .42) + far * .17, .45, .82)

# 유리 닦기 — 젖은 손바닥이 미끄러지는 소리: 물이 밀리고, 아주 가끔 유리가 뽀득 운다
n = RATE * 9
t = np.arange(n) / RATE
x = np.zeros(n)
grip = swell(n, 2.0, .3)
skin = band(n, 380, 2100) * grip * (1 + .35 * np.clip(band(n, 24, 60), -2, 2))
for at in rng.choice(n, 620, p=grip / grip.sum()):
    drop_in(x, at, bubble(760 * 2 ** (rng.beta(1.6, 2.2) * 2.2), rng.uniform(.03, .14)) * rng.lognormal(0, .7))
cry = np.zeros(n)
for i in range(5):
    k = int(RATE * rng.uniform(.09, .22))
    s = np.linspace(0, 1, k)
    f = rng.uniform(620, 900) * (1 + rng.uniform(.10, .30) * s + .012 * np.sin(2 * np.pi * rng.uniform(17, 26) * np.arange(k) / RATE))
    turn = 2 * np.pi * np.cumsum(f) / RATE
    y = sum(np.sin(turn * m) * a for m, a in ((1, 1), (2, .38), (3, .2), (4, .07)))
    drop_in(cry, int(n * (i + rng.uniform(.1, .7)) / 5), y * np.sin(np.pi * s ** .6) ** 2 * rng.uniform(.5, 1))
wipe = ring(skin + np.tanh(x / x.std() * .5) * .34 + cry / np.abs(cry).max() * .95, .4, .86)
for name, x, k in (('rain', rain, .62), ('wipe', wipe, 1)):
    save(name, x, min(.92, want * k / loud(x) * np.abs(x).max()))

# 쏟아지는 물 — 유리를 덮으며 한꺼번에 흘러내리고, 뒤따라 방울이 진다
n = int(RATE * 3.6)
t = np.arange(n) / RATE
fall = np.minimum(1, t / .28) ** 1.4 * np.exp(-np.maximum(t - .5, 0) * 1.25)
x = band(n, 260, 1500) * fall * (.8 + .2 * np.clip(band(n, 5, 16), -2, 2)) + band(n, 1300, 6200) * fall ** 1.5 * .42 + band(n, 70, 190) * fall ** 2 * .7
drips = np.zeros(n)
late = np.minimum(1, t / .5) * np.exp(-t * 1.1) * (t < 3.0)
for at in rng.choice(n, 420, p=late / late.sum()):
    drop_in(drips, at, bubble(470 * 2 ** (rng.beta(1.5, 2) * 2.6), rng.uniform(.02, .16)) * rng.lognormal(0, .5))
drips[-int(RATE * .05):] = 0
once('pour', x / x.std() + drips / drips.std() * .62, 4.8, .55)
chord('open-pane', 5.0, ((0, 1108.7, .14), (.11, 880, .24), (.26, 659.3, .40), (.45, 554.4, .52), (.45, 277.2, .55), (.78, 1318.5, .10), (1.05, 1760, .05)), .02)
