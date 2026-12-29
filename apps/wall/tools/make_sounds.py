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


def tink(freq, long, dull):
    """얇은 쇠 비늘 하나가 옆 비늘에 부딪히는 소리 — 배음이 어긋난 짧은 울림에 톡 하는 앞머리"""
    k = int(RATE * long * 6)
    t = np.arange(k) / RATE
    y = sum(np.sin(2 * np.pi * freq * m * t + rng.uniform(0, 6.3)) * a * np.exp(-t / long * d)
            for m, a, d in ((1, 1, 1), (1.47, .62, 1.5), (2.09, .40, 2.3), (2.56, .22, 3.2)) if freq * m < RATE * .46)
    y *= np.minimum(1, t / .0004)
    y[:24] += rng.normal(size=24) * np.linspace(1, 0, 24) * dull
    return y


# 비늘 쓸기 — 수천 장이 차르르 눕고 일어난다: 가는 쇳소리 알갱이와 그 사이의 바람
n = RATE * 9
t = np.arange(n) / RATE
rush = swell(n, 2.6, .28)
x = np.zeros(n)
for at in rng.choice(n, 5200, p=rush / rush.sum()):
    drop_in(x, at, tink(2500 * 2 ** (rng.beta(2, 2.4) * 1.7), rng.uniform(.003, .016), .5) * rng.lognormal(0, .75))
for at in rng.choice(n, 420, p=rush ** 2 / (rush ** 2).sum()): # 가끔 큰 비늘이 서로 걸린다
    drop_in(x, at, tink(1250 * 2 ** rng.normal(0, .28), rng.uniform(.004, .010), .9) * rng.lognormal(.2, .5) * 1.5)
air = band(n, 2600, 7200) * rush ** 1.4 + band(n, 420, 1300) * rush * .34
scales = ring(np.tanh(x / x.std() * .5) + air * .20, .35, .86)
save('scales', scales, min(.92, want * .82 / loud(scales) * np.abs(scales).max()))

# 비늘이 물결처럼 뒤집힌다 — 고리가 커질수록 촘촘해졌다가, 끝에서 몇 장이 늦게 눕는다
n = int(RATE * 3.2)
t = np.arange(n) / RATE
wave_on = np.clip(t / 1.35, 0, 1) ** 1.3 * np.exp(-np.maximum(t - 1.25, 0) * 3.4) + .035 * (t < 2.9) * (t > .2)
x = np.zeros(n)
for at in rng.choice(n - RATE // 5, 2600, p=(wave_on[:-(RATE // 5)] / wave_on[:-(RATE // 5)].sum())):
    drop_in(x, at, tink(1900 * 2 ** (rng.beta(2, 2) * 1.6 + .35 * at / n), rng.uniform(.004, .018), .6) * rng.lognormal(0, .6))
gust = band(n, 380, 1900) * wave_on ** 1.2 + band(n, 90, 240) * wave_on ** 2 * .8
once('flip', np.tanh(x / x.std() * .55) + gust * .55, 4.2, .52)
chord('open-scales', 5.0, ((0, 987.8, .16), (.07, 1318.5, .13), (.15, 1661.2, .10), (.30, 659.3, .36), (.30, 329.6, .50), (.52, 1975.5, .07), (.80, 1480, .08), (1.15, 2637, .03)), .02)


# 붓질 — 먹을 머금은 큰 붓이 한지를 쓸고 간다: 눌린 붓털의 낮은 쓸림, 종이 결에 걸리는 잔소리, 가끔 배어나는 물기
n = RATE * 9
t = np.arange(n) / RATE
sweep = swell(n, 1.1, .30)
hairs = band(n, 260, 1500) * sweep * (.82 + .18 * np.clip(band(n, 9, 34), -2, 2))
paper = np.zeros(n)
for at in rng.choice(n, 7000, p=sweep ** 1.5 / (sweep ** 1.5).sum()):
    k = int(RATE * rng.uniform(.0010, .0045))
    drop_in(paper, at, rng.normal(size=k) * np.hanning(k) * rng.lognormal(0, .8))
paper = np.fft.irfft(np.fft.rfft(paper) / (1 + (900 / np.maximum(np.fft.rfftfreq(n, 1 / RATE), 1e-6)) ** 4) / (1 + (np.fft.rfftfreq(n, 1 / RATE) / 4200) ** 4), n)
damp = np.zeros(n)
for at in rng.choice(n, 90, p=sweep / sweep.sum()):
    drop_in(damp, at, bubble(330 * 2 ** (rng.beta(1.6, 2.2) * 1.8), rng.uniform(.03, .2)) * rng.lognormal(0, .5))
brush = ring(hairs + np.tanh(paper / paper.std() * .5) * .55 + band(n, 70, 210) * sweep ** 2 * .5 + damp / damp.std() * .16, .5, .84)
save('brush', brush, min(.92, want / loud(brush) * np.abs(brush).max()))

# 먹 방울 — 큰 방울이 종이에 떨어져 낮게 울리고, 물이 섬유를 타고 사방으로 스민다
n = int(RATE * 3.4)
t = np.arange(n) / RATE
x = np.zeros(n)
k = int(RATE * .9)
s = np.arange(k) / RATE
drop_in(x, 0, np.sin(2 * np.pi * (58 * s + 46 * .05 * (1 - np.exp(-s / .05)))) * np.exp(-s * 6.5) * np.minimum(1, s / .003) * 1.6)
drop_in(x, 0, band(int(RATE * .02), 500, 2600) * np.hanning(int(RATE * .02)) * .30)
drop_in(x, int(RATE * .035), bubble(196, .10) * .55)
drop_in(x, int(RATE * .16), bubble(262, .14) * .22)
seep = np.clip(t / 1.1, 0, 1) ** 1.1 * np.exp(-np.maximum(t - .9, 0) * 1.7)
crackle = np.zeros(n)
for at in rng.choice(n - RATE // 5, 1500, p=seep[:-(RATE // 5)] / seep[:-(RATE // 5)].sum()):
    k = int(RATE * rng.uniform(.0008, .0030))
    drop_in(crackle, at, rng.normal(size=k) * np.hanning(k) * rng.lognormal(0, .7))
once('blot', x / np.abs(x).max() * 1.0 + band(n, 170, 950) * seep * .13 + crackle / np.abs(crackle).max() * .20, 4.8, .62)


def flute(freq, long, air):
    """대나무 피리 한 음 — 숨이 먼저 새어 나오고, 음이 들어선 뒤에 천천히 떨린다"""
    k = int(RATE * long)
    t = np.arange(k) / RATE
    shake = np.clip((t - .55) / .9, 0, 1) * .010 * np.sin(2 * np.pi * (4.4 * t + .25 * t * t / long))
    phase = 2 * np.pi * freq * np.cumsum(1 - .022 * np.exp(-t / .09) + shake) / RATE
    body = sum(a * np.sin(m * phase + m) * np.exp(-t * d) for m, a, d in ((1, 1, .10), (2, .34, .35), (3, .16, .6), (4, .05, .9)))
    shape = np.minimum(1, t / .34) ** 1.5 * np.minimum(1, (long - t) / (long * .55)) ** 1.4
    breath = band(k, freq * .8, freq * 3.4) * np.exp(-t * .9) * np.minimum(1, t / .08) * np.minimum(1, (long - t) / .5)
    return body * shape + breath * air


# 다음 그림이 핀다 — 낮은 종 하나 위로 피리 두 음이 겹쳐 지나간다
long = 6.0
x = np.zeros(int(RATE * long))
for at, f, v in ((0, 146.8, .60), (0, 220.0, .34), (.02, 293.7, .22), (.5, 440.0, .10)):
    b = bell(f, long - at, .03)
    k = int(RATE * at)
    x[k:k + len(b)] += b[:len(x) - k] * v
for at, f, l, v in ((.42, 440.0, 2.5, .17), (1.55, 587.3, 3.6, .13)):
    b = flute(f, l, .10)
    k = int(RATE * at)
    x[k:k + len(b)] += b[:len(x) - k] * v
n = len(x)
y = ring(x, 2.6, .80)
save('open-ink', y * np.minimum(1, np.arange(n) / (RATE * .004)) * np.minimum(1, (n - np.arange(n)) / (RATE * .8)), .7)


def string(freq, long, at=.17, soft=1.0):
    """뜯은 줄 하나 — 벽의 현과 같은 셈이다. at 자리를 집어 당긴 세모를 배음으로 나누고, 배음마다 따로 잦아들게 한다"""
    k = int(RATE * long)
    t = np.arange(k) / RATE
    x = np.zeros(k)
    for m in range(1, 60):
        f = m * freq * np.sqrt(1 + .00016 * m * m)
        if f > RATE * .42:
            break
        body = .45 + sum(g / (1 + ((f - c) / w) ** 2) for c, w, g in ((180, 70, .9), (310, 90, .7), (560, 150, .6), (1150, 320, .5), (2600, 800, .35)))
        amp = np.sin(np.pi * m * at) / m ** (1.05 + freq / 900) * body * np.exp(-m * m * .0010 * soft)
        die = .50 + freq * .0014 + (f / 1000) ** 1.4 * .85 * soft
        x += amp * (.62 * np.sin(2 * np.pi * f * t + m) * np.exp(-t * die * 1.5) + .38 * np.sin(2 * np.pi * f * 1.0008 * t + m * 2.1) * np.exp(-t * die * .6))
    k = int(RATE * .03)
    x[:k] += band(k, 900, 6000) * np.exp(-np.arange(k) / (RATE * .004)) * .05 / soft # 손톱이 줄에서 떨어지는 소리
    return x * np.minimum(1, t / .0010) * np.minimum(1, (long - t) / (long * .3))


def strum(long, notes, soft):
    """여러 줄을 시간차로 뜯는다. notes: (언제, 몇 Hz, 세기)"""
    x = np.zeros(int(RATE * long))
    for at, f, v in notes:
        y = string(f, long - at, .15, soft)
        k = int(RATE * at)
        x[k:k + len(y)] += y[:len(x) - k] * v
    return x


# 현 — 옥타브마다 한 음씩만 만들어 두고, 그 사이 음은 빠르기를 바꿔 낸다
for i, f in enumerate((110, 220, 440, 880)):
    once('string-%d' % i, string(f, (3.6, 3.0, 2.4, 1.8)[i], (.20, .18, .16, .14)[i]), (4.2, 3.6, 3.0, 2.4)[i], .62)

# 현을 훑는 손 — 줄을 스치는 가는 소리와, 뜯지 않은 줄들이 함께 울려 나오는 낮은 소리. 9초마다 이어진다
n = RATE * 9
t = np.arange(n) / RATE
x = np.zeros(n)
for f, v in ((110, 1), (164.8, .8), (220, .8), (277.2, .5), (329.6, .5), (440, .35), (554.4, .2), (659.3, .16)):
    for shift in (-1, 1):
        x += v * np.sin(2 * np.pi * round(f * 9 + shift) / 9 * t + rng.uniform(0, 6.3)) * swell(n, .9, .05)
graze = np.zeros(n)
for at in rng.integers(0, n, 9 * 34):
    k = int(RATE * rng.uniform(.003, .012))
    drop_in(graze, at, band(k, 1200, 5200) * np.hanning(k) * rng.lognormal(0, .5))
x = ring(x / x.std() * .8 + graze / graze.std() * .5 * swell(n, 2.2, .2), 1.6, .7)
save('strings', x, min(.92, want / loud(x) * np.abs(x).max()))

# 다음 사진이 시작된다 — 가장 굵은 줄 하나를 깊게 뜯는다
x = strum(4.2, ((0, 55, 1), (.012, 110, .45), (.05, 164.8, .16)), 1.5)
k = int(RATE * .5)
s = np.arange(k) / RATE
x[:k] += np.sin(2 * np.pi * (52 * s + 1.4 * (1 - np.exp(-s / .04)))) * np.exp(-s * 11) * np.minimum(1, s / .003) * np.abs(x).max() * .5 # 통이 울리는 소리
once('strum', x, 4.8, .62)

# 다 바뀌었다 — 줄 여섯을 천천히 차례로 뜯어 화음 하나를 남긴다
once('open-strings', strum(5.6, ((0, 110, .8), (.16, 164.8, .6), (.33, 220, .55), (.52, 277.2, .45), (.74, 329.6, .42), (1.02, 493.9, .30)), 1.8), 6.4, .66)


# 유화 — 되직한 물감을 나이프로 미는 소리: 무겁게 밀리는 물감, 캔버스 올을 넘을 때마다 걸리는 잔떨림, 물감 속 기포가 터지는 소리. 9초마다 이어진다
n = RATE * 9
t = np.arange(n) / RATE
sweep = swell(n, 1.2, .26)
pace = 46 + 34 * sweep  # 1초에 넘는 올의 수
threads = np.cumsum(pace) / RATE
threads *= np.round(threads[-1]) / threads[-1]
catch = (.5 + .5 * np.cos(2 * np.pi * threads)) ** 3 * (.55 + .45 * np.clip(.5 + .4 * band(n, 6, 30), 0, 1.4))
heavy = band(n, 130, 620) * sweep * (.8 + .2 * np.clip(band(n, 5, 22), -2, 2))
weave = band(n, 620, 2300) * catch * sweep
steel = (band(n, 1780, 1960) + band(n, 3020, 3260) * .6) * (.35 + .65 * catch) * sweep ** 2
pops = np.zeros(n)
for at in rng.choice(n, 230, p=sweep / sweep.sum()):
    drop_in(pops, at, bubble(230 * 2 ** (rng.beta(1.7, 2.0) * 1.9), rng.uniform(.05, .32)) * rng.lognormal(0, .55))
knife = ring(heavy + weave * .62 + steel * .10 + band(n, 60, 170) * sweep ** 2 * .45 + pops / pops.std() * .24, .45, .86)
save('knife', knife, min(.92, want / loud(knife) * np.abs(knife).max()))

# 새 그림을 시작한다 — 나이프로 캔버스를 한 번 길게 긁어 내고, 물감을 두툼하게 세 번 얹는다
n = int(RATE * 3.3)
t = np.arange(n) / RATE
x = np.zeros(n)
k = int(RATE * 1.12)
s = np.arange(k) / k
grit = (.5 + .5 * np.cos(2 * np.pi * np.cumsum(70 + 85 * s) / RATE)) ** 2
pull = np.minimum(1, s / .05) * np.minimum(1, (1 - s) / .10) * (.55 + .45 * np.sin(np.pi * s))
drop_in(x, 0, (band(k, 420, 1500) * (1 - s) + band(k, 900, 3300) * s * .8) * (.35 + .65 * grit) * pull * .16)
drop_in(x, 0, (band(k, 1900, 2080) * (1 - s) + band(k, 2500, 2760) * s) * pull * .030)
k = int(RATE * .10)
drop_in(x, int(RATE * 1.09), band(k, 1500, 5200) * np.exp(-np.arange(k) / RATE * 38) * np.minimum(1, np.arange(k) / (RATE * .006)) * .10)
for at, v in ((1.42, 1), (1.80, .62), (2.13, .40)):
    k = int(RATE * .42)
    s = np.arange(k) / RATE
    drop_in(x, int(RATE * at), np.sin(2 * np.pi * (66 * s + 2.1 * (1 - np.exp(-s / .035)))) * np.exp(-s * 13) * np.minimum(1, s / .004) * .95 * v)
    k = int(RATE * .075)
    s = np.arange(k) / RATE
    drop_in(x, int(RATE * at), band(k, 240, 1500) * np.exp(-s * 44) * np.minimum(1, s / .005) * .30 * v)
    drop_in(x, int(RATE * (at + .030)), bubble(310, .22) * .20 * v)
once('scrape', x, 4.8, .6)


def bowed(freq, long, rise):
    """활로 켜는 낮은 현 한 음 — 셋이 조금씩 어긋나게 켜서 두텁고, 음이 들어선 뒤에 떨기 시작한다"""
    k = int(RATE * long)
    t = np.arange(k) / RATE
    x = np.zeros(k)
    for cents, v in ((-4.5, .8), (0, 1), (5.2, .75)):
        late = np.clip((t - rise) / 1.1, 0, 1)
        shake = late * .0042 * np.sin(2 * np.pi * (5.1 + cents * .04) * t + rng.uniform(0, 6.3))
        phase = 2 * np.pi * freq * 2 ** (cents / 1200) * np.cumsum(1 + shake) / RATE
        m = 1
        while freq * m < 4200:
            f = freq * m
            # 나무통이 울리는 자리(220, 430, 900 Hz 둘레)가 도드라진다
            wood = .35 + np.exp(-((f - 220) / 90) ** 2) * .8 + np.exp(-((f - 430) / 130) ** 2) * .9 + np.exp(-((f - 900) / 260) ** 2) * .45
            x += np.sin(m * phase + rng.uniform(0, 6.3)) * v / m ** 1.25 * wood / (1 + (f / 1900) ** 2)
            m += 1
    hair = band(k, freq * 3, freq * 14) * .035
    shape = np.minimum(1, t / rise) ** 1.6 * np.minimum(1, (long - t) / (long * .62)) ** 1.5
    return (x / x.std() + hair) * shape


# 그림이 사진이 된다 — 첼로 넷이 부풀었다가 잦아들고, 맨 위의 음이 한 걸음 내려앉는다
long = 6.6
x = np.zeros(int(RATE * long))
for at, f, l, rise, v in ((0, 110, 5.6, .85, .72), (.05, 164.8, 5.5, .95, .50), (.12, 220, 5.4, 1.0, .40), (.20, 277.2, 5.2, 1.1, .30), (.55, 370.0, 1.75, .55, .24), (1.75, 329.6, 4.2, .50, .30)):
    b = bowed(f, l, rise)
    k = int(RATE * at)
    x[k:k + len(b)] += b[:len(x) - k] * v
n = len(x)
y = ring(x, 3.0, .76)
save('open-oil', y * np.minimum(1, np.arange(n) / (RATE * .02)) * np.minimum(1, (n - np.arange(n)) / (RATE * .8)), .62)


def puff(long, lo, hi):
    """날갯짓 한 번 — 얇은 날개가 공기를 미는 짧은 바람과, 날개끼리 스치는 마른 소리"""
    k = int(RATE * long)
    s = np.arange(k) / k
    air = band(k, lo, lo * 4.5) * np.sin(np.pi * s ** .62) ** 1.5
    dry = band(k, hi * .6, hi * 1.5) * np.exp(-((s - .30) / .11) ** 2)
    return air * .8 + dry * .34


# 날갯짓은 미리 마흔 가지를 만들어 두고 돌려 쓴다: 앞은 내려칠 때, 뒤는 들어 올릴 때
PUFFS = [(puff(rng.uniform(.034, .052), rng.uniform(150, 330), rng.uniform(2100, 3900)), puff(rng.uniform(.020, .032), rng.uniform(320, 560), rng.uniform(2700, 4600))) for _ in range(40)]


def flight(x, at, long, rate, v, away):
    """나비 한 마리가 at초부터 long초 동안 난다. 날갯짓은 1초에 rate번, 고르지 않고 가끔 미끄러지듯 쉰다"""
    down, up = PUFFS[rng.integers(len(PUFFS))]
    s = 0.0
    rest = rng.uniform(.35, .9)
    while s < long:
        e = min(1, s / .05 + .35) * (1 - s / long) ** .6 / (1 + away * s)
        drop_in(x, int(RATE * (at + s)), down * v * e * rng.uniform(.8, 1.15))
        drop_in(x, int(RATE * (at + s + .46 / rate)), up * v * e * .42)
        s += rng.normal(1, .07) / rate
        rest -= 1 / rate
        if rest < 0:
            s += rng.uniform(.05, .16)
            rest = rng.uniform(.3, 1.0)


# 나비 떼 — 손 둘레에서 수십 마리가 파닥인다. 가까운 몇 마리는 또렷하고 나머지는 한데 섞여 바스락거린다
n = RATE * 9
crowd = swell(n, 1.4, .35)
x = np.zeros(n)
for at in rng.choice(n, 200, p=crowd / crowd.sum()):
    flight(x, at / RATE, rng.uniform(.5, 1.7), rng.uniform(10.5, 17), rng.lognormal(-.6, .7), .5)
rustle = band(n, 900, 3600) * crowd ** 1.6 * (1 + .5 * np.clip(band(n, 9, 26), -1.6, 1.6)) + band(n, 170, 520) * crowd * .55
flutter = ring(np.tanh(x / x.std() * .42) + rustle * .13, .5, .84)
save('flutter', flutter, min(.92, want * .92 / loud(flutter) * np.abs(flutter).max()))

# 다음 사진이 시작되면 나비 떼가 한꺼번에 날아오른다 — 몇 마리가 먼저, 곧 수백 마리가 솟구쳐 머리 위로 지나간다
n = int(RATE * 3.6)
t = np.arange(n) / RATE
x = np.zeros(n)
burst = np.exp(-((t - .62) / .30) ** 2) + .55 * np.exp(-((t - 1.25) / .42) ** 2) + .10 * (t < .4)
burst[t > 2.3] = 0
for at in rng.choice(n, 330, p=burst / burst.sum()):
    long = min(rng.uniform(.5, 1.5), 3.45 - at / RATE)
    flight(x, at / RATE, long, rng.uniform(12, 19), rng.lognormal(-.4, .55), 1.3)
gust = np.exp(-((t - .85) / .42) ** 2) + .4 * np.exp(-((t - 1.7) / .6) ** 2)
x = np.tanh(x / x.std() * .40) + band(n, 210, 900) * gust * .34 + band(n, 70, 190) * gust ** 2 * .42
once('swarm', x * np.minimum(1, (n - np.arange(n)) / (RATE * .5)), 4.8, .56)


def kalimba(freq, long):
    """손가락으로 튕긴 쇠 혀 — 둥근 첫 음 위로 높고 짧은 울림이 스친다"""
    t = np.arange(int(RATE * long)) / RATE
    x = np.sin(2 * np.pi * freq * t + .5 * np.sin(2 * np.pi * freq * 2 * t) * np.exp(-t * 9)) * np.exp(-t * (.9 + freq / 900))
    x += .16 * np.sin(2 * np.pi * freq * 6.27 * t) * np.exp(-t * 26) + .05 * np.sin(2 * np.pi * freq * 3.01 * t) * np.exp(-t * 7)
    x *= 1 + .10 * np.sin(2 * np.pi * 4.3 * t) * np.minimum(1, t / .5)
    k = int(RATE * .012)
    x[:k] += band(k, 900, 3000) * np.hanning(k) * .06
    return x * np.minimum(1, t / .0025) * np.minimum(1, (t[-1] - t) / .3)


# 모두 내려앉으면 — 작은 쇠 혀들이 나비가 앉듯 띄엄띄엄 울리고, 그 밑에 따뜻한 화음이 깔린다
long = 6.0
x = np.zeros(int(RATE * long))
for at, f, v in ((0, 440, .62), (.19, 659.3, .55), (.33, 880, .44), (.58, 1108.7, .40), (.74, 740, .34), (1.06, 1318.5, .28), (1.42, 987.8, .24), (1.95, 1760, .13), (2.50, 1318.5, .10)):
    b = kalimba(f, min(3.4, long - at))
    k = int(RATE * at)
    x[k:k + len(b)] += b[:len(x) - k] * v
t = np.arange(len(x)) / RATE
for f, v in ((220, .16), (277.2, .10), (329.6, .11), (110, .13)):
    x += np.sin(2 * np.pi * f * t + 1.2 * np.sin(2 * np.pi * .23 * t + f)) * v * np.minimum(1, t / .9) * np.exp(-np.maximum(t - 1.2, 0) * .85)
once('open-wings', x * np.minimum(1, (t[-1] - t) / 1.2), 6.6, .66)


# 접시 — 암실 접시에 담긴 약이 손에 밀려 넘실거린다: 얕은 물이 밀려가 턱에 찰싹 부딪히고, 잠긴 인화지가 바닥을 가볍게 스친다. 9초마다 이어진다
n = RATE * 9
low, clear, x = np.zeros(n), np.zeros(n), np.zeros(n)
body, top = band(n, 150, 520), band(n, 620, 2300)
at = 0.0
while at < 8.75:
    k, v = int(RATE * rng.uniform(.55, .95)), rng.lognormal(0, .38)
    s = np.linspace(0, 1, k)
    drop_in(low, int(RATE * at), np.sin(np.pi * s ** .8) ** 2 * v)
    drop_in(clear, int(RATE * at), np.exp(-((s - .58) / np.where(s < .58, .07, .16)) ** 2) * v)
    for j in rng.normal(.70, .11, rng.integers(9, 22)).clip(.4, 1): # 부딪힌 물이 잔 방울로 돌아온다
        drop_in(x, int(RATE * at + j * k), bubble(520 * 2 ** (rng.beta(1.5, 2) * 2.5), rng.uniform(.03, .15)) * rng.lognormal(0, .6) * v)
    at += rng.uniform(.38, .78)
paper = band(n, 1700, 4800) * swell(n, 1.6, .02) ** 2.2
tray = ring(np.tanh(x / x.std() * .5) * .5 + body * low * .85 + top * clear * .36 + paper * .10, .7, .80)

# 개수대 — 암실 뒤편에서 늘 나는 소리: 낮게 도는 환풍기, 잠기지 않은 꼭지에서 똑, 똑 떨어지는 물. 12초마다 이어진다
n = RATE * 12
t = np.arange(n) / RATE
fan = band(n, 80, 300) * (1 + .16 * np.sin(2 * np.pi * 7 / 12 * t)) + sum(a * np.sin(2 * np.pi * f / 12 * t) for f, a in ((1392, .30), (2088, .16), (2784, .10)))
x = np.zeros(n)
for i in range(8):
    at, f = int(n * (i + rng.uniform(-.10, .10)) / 8), 940 * 2 ** rng.normal(0, .16)
    drop_in(x, at, bubble(f, .10))
    drop_in(x, at + int(RATE * rng.uniform(.045, .075)), bubble(f * rng.uniform(1.5, 1.9), .16) * rng.uniform(.25, .5))
sink = ring(x / np.abs(x).max() * 9 + fan * .30, 1.3, .70)
for name, x, k in (('tray', tray, 1), ('sink', sink, .40)):
    save(name, x, min(.92, want * k / loud(x) * np.abs(x).max()))


def click(low, dull):
    """스위치가 넘어가는 소리 하나 — 쇳조각이 짧게 울리고 그 밑에서 통이 툭 받는다"""
    t = np.arange(int(RATE * .09)) / RATE
    x = sum(a * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.3)) * np.exp(-t * d) for f, a, d in ((1720, .8, 330), (2950, 1, 430), (4430, .7, 580), (6900, .4, 820)))
    x += np.sin(2 * np.pi * low * t) * np.exp(-t * 70) * dull
    x[:40] += rng.normal(size=40) * np.linspace(1, 0, 40)
    return x


# 불이 꺼진다 — 줄 스위치를 당겼다 놓는 소리 둘, 그 뒤로 전구가 식으며 웅 하는 소리가 가라앉는다
n = int(RATE * .8)
t = np.arange(n) / RATE
x = sum(a * np.sin(2 * np.pi * 60 * m * t) for m, a in ((2, .5), (4, .3), (6, .18), (10, .08))) * np.exp(-t * 7) * .32 * np.minimum(1, t / .01)
drop_in(x, int(RATE * .01), click(230, 1.6))
drop_in(x, int(RATE * .115), click(176, 1.1) * .55)
once('switch', x, 1.4, .60)

# 현상이 시작된다 — 확대기의 등이 웅 하고 한 번 켜졌다 꺼지고, 부어 넣은 약이 종이를 타고 번진다. 초를 재는 시계가 다섯 번 똑딱인다
n = int(RATE * 3.9)
t = np.arange(n) / RATE
lamp = sum(a * np.sin(2 * np.pi * 60 * m * t + m) for m, a in ((2, 1), (4, .45), (6, .30), (8, .16), (14, .07))) * np.minimum(1, t / .12) * np.clip((1.15 - t) / .10, 0, 1)
wash = np.minimum(1, t / 1.1) ** 1.5 * np.exp(-np.maximum(t - 1.3, 0) * 1.35)
x = band(n, 180, 900) * wash + band(n, 900, 4200) * wash ** 1.6 * .40
drips = np.zeros(n)
for at in rng.choice(n - RATE // 5, 300, p=wash[:-(RATE // 5)] / wash[:-(RATE // 5)].sum()):
    drop_in(drips, at, bubble(430 * 2 ** (rng.beta(1.5, 2) * 2.7), rng.uniform(.02, .15)) * rng.lognormal(0, .5))
x = x / x.std() + np.tanh(drips / drips.std() * .5) * .8 + lamp * .55
drop_in(x, 0, click(230, 1.6) * 2.6)
drop_in(x, int(RATE * 1.15), click(190, 1.5) * 1.9)
for i in range(5):
    drop_in(x, int(RATE * (.45 + .5 * i)), click(620, .4)[:RATE // 40] * (1.0 if i % 2 else 1.25) * .8)
once('develop', x * np.minimum(1, (n - np.arange(n)) / (RATE * .5)), 4.9, .56)


def tine(freq, long):
    """전기 피아노 — 작은 망치가 쇠막대를 친다. 첫머리는 맑게 튀고 곧 전구 빛처럼 둥글어진다"""
    t = np.arange(int(RATE * long)) / RATE
    x = np.sin(2 * np.pi * freq * t + (1.35 * np.exp(-t * 3.4) + .22) * np.sin(2 * np.pi * freq * t)) * np.exp(-t * (.55 + freq / 1300))
    x += .10 * np.sin(2 * np.pi * min(freq * 14, 9000) * t) * np.exp(-t * 17)
    return x * np.minimum(1, t / .002) * np.minimum(1, (t[-1] - t) / .4)


# 불이 들어온다 — 딸깍, 그리고 전기 피아노 화음 하나가 방을 천천히 데운다
long = 6.0
x = np.zeros(int(RATE * long))
drop_in(x, 0, click(230, 1.6) * .22)
for at, f, v in ((.07, 73.4, .42), (.07, 146.8, .50), (.10, 220, .40), (.14, 277.2, .30), (.19, 370, .36), (.26, 659.3, .24), (.98, 880, .13), (1.52, 1108.7, .07), (2.10, 740, .07)):
    b = tine(f, long - at)
    k = int(RATE * at)
    x[k:k + len(b)] += b[:len(x) - k] * v
t = np.arange(len(x)) / RATE
once('open-dark', x * (1 - .15 * (.5 + .5 * np.sin(2 * np.pi * 4.1 * t)) * np.minimum(1, t / .8)) * np.minimum(1, (t[-1] - t) / 1.2), 6.6, .66)


def snap(dull):
    """인화지 한 장이 손끝에서 튕긴다 — 빳빳한 종이가 펴지는 짧은 '탁'과 그 몸이 떠는 소리. dull이 크면 벽에 가볍게 붙는 소리가 된다"""
    k = int(RATE * rng.uniform(.05, .09))
    t = np.arange(k) / RATE
    f = rng.uniform(430, 900) * (1 - .45 * dull)
    body = sum(a * np.sin(2 * np.pi * f * m * t + rng.uniform(0, 6.3)) * np.exp(-t * d) for m, a, d in ((1, 1, 75), (2.27, .55, 120), (3.9, .3, 170)))
    crack = band(k, 1500 * (1 - .5 * dull), 5200 * (1 - .55 * dull)) * np.exp(-t * rng.uniform(95, 180))
    return (body * (.30 + .25 * dull) + crack * (.62 - .30 * dull)) * np.minimum(1, t / (.0005 + .0015 * dull))


def flap(long):
    """종이 한 장이 바람을 탄다 — 휘었다 펴질 때마다 공기를 미는 낮은 소리와 마른 구김 소리가 난다"""
    k = int(RATE * long)
    t = np.arange(k) / RATE
    bend = np.abs(np.sin(np.pi * rng.uniform(7, 13) * t * (1 - .25 * t / long) + rng.uniform(0, 3.1))) ** 3
    x = band(k, 190, 900) * bend * .75 + band(k, 1700, 5200) * bend ** 2.4 * .5
    for at in rng.integers(0, max(1, k - 200), int(long * 26)):
        c = rng.normal(size=160) * np.exp(-np.arange(160) / rng.uniform(9, 26))
        x[at:at + 160] += c * bend[at] * rng.uniform(.3, 1.2)
    return x * np.minimum(1, t / .02) * (1 - t / long) ** .7


# 낱장이 떨어지고 날리는 소리도 미리 만들어 두고 돌려 쓴다
SNAPS = [snap(0) for _ in range(36)]
TAPS = [snap(rng.uniform(.65, 1)) for _ in range(36)]
FLAPS = [flap(rng.uniform(.28, .75)) for _ in range(40)]


def pick(sounds):
    return sounds[rng.integers(len(sounds))]


# 낱장 — 손이 지나간 자리에서 인화지 수십 장이 튕겨 나와 퍼덕인다
n = RATE * 9
crowd = swell(n, 1.5, .30)
x = np.zeros(n)
for at in rng.choice(n, 150, p=crowd / crowd.sum()):
    drop_in(x, at, pick(FLAPS) * rng.lognormal(-.75, .75))
for at in rng.choice(n, 340, p=crowd ** 1.7 / (crowd ** 1.7).sum()):
    drop_in(x, at, pick(SNAPS) * rng.lognormal(-.1, .65) * 2.6)
rustle = band(n, 1300, 4800) * crowd ** 1.8 * (1 + .6 * np.clip(band(n, 8, 24), -1.6, 1.6)) + band(n, 180, 620) * crowd * .5
paper = ring(np.tanh(x / x.std() * .34) + rustle * .05, .45, .88)
save('paper', paper, min(.92, want * .92 / loud(paper) * np.abs(paper).max()))

# 다음 사진이 시작되면 벽의 사진이 화투처럼 차르르 일어난다 — 한 장, 두 장, 곧 셀 수 없이. 그 뒤로 회오리가 한 바퀴 반을 돌며 지나간다
n = int(RATE * 4.0)
t = np.arange(n) / RATE
x = np.zeros(n)
at, gap = .0, .085
while at < 1.25:
    drop_in(x, int(RATE * at), pick(SNAPS) * rng.uniform(.75, 1.2) * min(1, .55 + at) * (1 if at < .8 else (1.25 - at) / .45 + .12) * 4.6)
    at += gap * rng.uniform(.75, 1.25)
    gap = max(.0085, gap * .945)
rise = np.exp(-((t - 1.35) / .55) ** 2) + .45 * np.exp(-((t - 2.35) / .55) ** 2)
for at in rng.choice(n - RATE, 420, p=rise[:n - RATE] / rise[:n - RATE].sum()):
    drop_in(x, at, pick(FLAPS) * rng.lognormal(-.4, .55))
turn = 2 * np.pi * (.55 * t + .16 * t * t)            # 도는 빠르기가 차츰 빨라진다
wind = np.zeros(n)
for i, (lo, hi) in enumerate(((150, 420), (380, 1000), (900, 2300))):   # 앞을 지날 때 높고 뒤로 돌 때 낮다
    wind += band(n, lo, hi) * (.55 + .45 * np.cos(turn - .5 - i * .55)) * (1, .62, .30)[i]
gust = np.minimum(1, np.maximum(0, t - .35) / .9) ** 1.5 * np.exp(-np.maximum(0, t - 1.9) * 1.7)
x = np.tanh(x / x.std() * .42) + wind * gust * .46
once('whirl', x * np.minimum(1, (n - np.arange(n)) / (RATE * .6)), 5.0, .56)


def felt(freq, long):
    """천을 덧댄 망치로 친 피아노 — 첫머리가 둥글고 낮은 배음만 오래 남는다. 한 음에 줄이 셋이라 조금씩 어긋나 일렁인다"""
    k = int(RATE * long)
    t = np.arange(k) / RATE
    x = np.zeros(k)
    for m in range(1, 13):
        f = m * freq * np.sqrt(1 + .0004 * m * m)
        if f > 4800:
            break
        for s in (-1, .1, 1):
            x += np.exp(-(m - 1) * .66) / 3 * np.sin(2 * np.pi * f * (1 + s * .00042) * t + m) * (.68 * np.exp(-t * (1.5 + freq / 430 + m * .6)) + .32 * np.exp(-t * (.34 + m * .2)))
    k = int(RATE * .05)
    x[:k] += band(k, 90, 480) * np.exp(-np.arange(k) / (RATE * .010)) * .07
    return x * np.minimum(1, t / .005) * np.minimum(1, (long - t) / .6)


# 낱장이 모두 제자리에 앉는다 — 톡, 톡, 토도독 벽에 붙는 소리가 잦아들고, 그 사이로 피아노가 한 음씩 쌓인다
long = 6.4
n = int(RATE * long)
t = np.arange(n) / RATE
taps = np.zeros(n)
land = np.exp(-((t - .38) / .26) ** 2) + .16 * np.exp(-np.maximum(0, t - .6) * 2.1) * (t > .3)
land[t > 2.6] = 0
for at in rng.choice(n, 150, p=land / land.sum()):
    drop_in(taps, at, pick(TAPS) * rng.lognormal(-.3, .5) * (1 - .6 * min(1, at / RATE / 2.6)))
x = np.zeros(n)
for at, f, v in ((.30, 110, .34), (.34, 164.8, .32), (.46, 246.9, .36), (.60, 277.2, .36), (.78, 329.6, .36), (1.02, 440, .34), (1.36, 493.9, .28), (1.86, 659.3, .25), (2.70, 880, .13)):
    b = felt(f, long - at)
    k = int(RATE * at)
    x[k:k + len(b)] += b[:n - k] * v
once('open-prints', x / np.abs(x).max() + np.tanh(taps / taps.std() * .36) * .17, 7.0, .72)


def knock(freq, dull):
    """나무토막 하나가 굴러 판에 내려앉는다 — 단단한 '톡' 뒤에 짧은 몸통의 울림, 그리고 판이 낮게 함께 운다"""
    k = int(RATE * .13)
    t = np.arange(k) / RATE
    body = sum(a * np.sin(2 * np.pi * freq * m * t + rng.uniform(0, .5)) * np.exp(-t * d * (1 + .5 * dull)) for m, a, d in ((1, 1, 46), (1.71, .40, 80), (2.63, .24, 120), (4.1, .10, 190)))
    hit = band(k, 1400 * (1 - .5 * dull), 6200 * (1 - .6 * dull)) * np.exp(-t * rng.uniform(420, 800))
    board = np.sin(2 * np.pi * freq * .27 * t) * np.exp(-t * 44) * .34
    return (body * .72 + board + hit * (.26 - .16 * dull)) * np.minimum(1, t / (.0004 + .0014 * dull)) * np.minimum(1, (k - np.arange(k)) / 400)


# 토막마다 높이가 다르다. 다섯 음에 맞춰 두어, 아무렇게나 굴려도 나무 실로폰을 쓰다듬는 것처럼 들린다
SCALE = [587.3, 659.3, 740.0, 880.0, 987.8, 1174.7, 1318.5, 1480.0, 1760.0, 1975.5]
KNOCKS = [[knock(f * rng.uniform(.992, 1.008), rng.uniform(.1, .9)) for _ in range(5)] for f in SCALE]


def bar(freq, long):
    """말랑한 채로 친 큰 나무 건반 — 네 배, 아홉 배쯤 되는 배음은 잠깐 스치고 공명통이 기음만 남긴다"""
    k = int(RATE * long)
    t = np.arange(k) / RATE
    x = sum(a * np.sin(2 * np.pi * freq * m * t + m) * np.exp(-t * d) for m, a, d in ((1, 1, 1.35 + freq / 300), (3.93, .17, 8 + freq / 60), (9.3, .04, 42)) if freq * m < 9000)
    k = int(RATE * .03)
    x[:k] += band(k, 160, 1300) * np.exp(-np.arange(k) / (RATE * .006)) * .08
    return x * np.minimum(1, t / .003) * np.minimum(1, (long - t) / .4)


# 조각 — 손이 지나간 자리의 토막들이 솟고 구르고 내려앉는다. 구르는 토막은 두 번 운다(모서리로 서면서 살짝, 누우면서 톡)
n = RATE * 9
crowd = swell(n, 1.7, .22)
x = np.zeros(n)
walk = 4.0
for at in np.sort(rng.choice(n, 250, p=crowd ** 1.3 / (crowd ** 1.3).sum())):
    walk = np.clip(walk + rng.normal() * 1.7, 0, len(SCALE) - 1)      # 옆 토막은 높이도 비슷하다
    v = rng.lognormal(-.35, .6)
    drop_in(x, at, pick(KNOCKS[int(walk)]) * v * .22)
    drop_in(x, at + int(RATE * rng.uniform(.10, .17)), pick(KNOCKS[int(walk)]) * v)
rub = band(n, 240, 1000) * crowd ** 1.7 * (1 + .5 * np.clip(band(n, 10, 34), -1.7, 1.7))
wood = ring(np.tanh(x / x.std() * .30) + rub * .035, .55, .82)
save('wood', wood, min(.92, want * .86 / loud(wood) * np.abs(wood).max()))

# 다음 사진이 시작되면 가운데가 불쑥 솟았다가 물결이 귀퉁이까지 굴러간다 — 낮은 토막부터 높은 토막까지 드르르르륵, 그리고 되돌아오며 한 번 더
n = int(RATE * 4.2)
t = np.arange(n) / RATE
x = np.zeros(n)
swellup = np.sin(np.pi * np.clip(t / 1.1, 0, 1)) ** 2 * band(n, 90, 340) * .10
at = .12
while at < 3.3:
    a = at / 3.3
    where = (len(SCALE) - 1) * (a / .52 if a < .52 else 1 - (a - .52) / .48 * .75)      # 올라갔다가 내려온다
    v = min(1, .35 + at * 1.1) * (1 if at < 1.9 else np.exp(-(at - 1.9) * 1.5))
    for _ in range(rng.integers(1, 3)):
        drop_in(x, int(RATE * (at + rng.uniform(0, .02))), pick(KNOCKS[int(np.clip(where + rng.normal() * .8, 0, len(SCALE) - 1))]) * v * rng.lognormal(-.25, .45))
    at += rng.uniform(.6, 1.4) * (.060 - .034 * np.sin(np.pi * min(1, a * 1.25)))
once('tumble', np.tanh(x / x.std() * .36) + swellup, 5.2, .5)

# 토막이 모두 제자리에 눕는다 — 톡톡, 토독, 톡. 그 사이로 큰 나무 건반이 낮은 음부터 굴러 올라간다
long = 5.8
n = int(RATE * long)
t = np.arange(n) / RATE
taps = np.zeros(n)
land = np.exp(-((t - .30) / .22) ** 2) + .20 * np.exp(-np.maximum(0, t - .5) * 2.0) * (t > .25)
land[t > 2.4] = 0
for at in rng.choice(n, 90, p=land / land.sum()):
    drop_in(taps, at, pick(KNOCKS[rng.integers(0, 6)]) * rng.lognormal(-.4, .5) * (1 - .6 * min(1, at / RATE / 2.4)))
x = np.zeros(n)
for at, f, v in ((.22, 98, .62), (.27, 146.8, .50), (.42, 196, .42), (.54, 246.9, .44), (.66, 293.7, .44), (.78, 370, .42), (.92, 440, .38), (1.08, 587.3, .34),
                 (1.62, 493.9, .22), (1.78, 587.3, .22), (1.94, 740, .20), (2.60, 880, .13)):
    b = bar(f, min(3.8, long - at))
    k = int(RATE * at)
    x[k:k + len(b)] += b[:n - k] * v
once('open-blocks', x / np.abs(x).max() + np.tanh(taps / taps.std() * .34) * .13, 6.6, .72)


def glass(freq, long, dull):
    """유리 조각 하나가 유리에 부딪는다 — 배음이 어긋난 맑은 '찰그락'. 높은 배음일수록 먼저 사라진다"""
    k = int(RATE * long)
    t = np.arange(k) / RATE
    x = sum(a * np.sin(2 * np.pi * freq * m * (1 + rng.normal() * .004) * t + rng.uniform(0, 3)) * np.exp(-t * d * (1 + dull))
            for m, a, d in ((1, 1, 15), (1.52, .42, 24), (2.36, .30, 38), (3.21, .15, 62)) if freq * m < 13000)
    hit = band(k, 3200, 12000) * np.exp(-t * 900) * .10 * (1 - dull)
    return (x + hit) * np.minimum(1, t / (.0004 + .0016 * dull)) * np.minimum(1, (k - np.arange(k)) / 300)


# 조각마다 높이가 다르다. 라장조 다섯 음 가운데 높은 쪽만 골라, 통 속에서 아무렇게나 굴러도 서로 어울린다
SHARDS = [1174.7, 1480.0, 1760.0, 1975.5, 2349.3, 2637.0, 2960.0, 3520.0, 3951.1, 4698.6]
GLASSES = [[glass(f * rng.uniform(.988, 1.012), rng.uniform(.16, .34), rng.uniform(.1, .9)) for _ in range(6)] for f in SHARDS]


def sung(freq, long, rise):
    """젖은 손가락으로 문지른 유리잔 — 천천히 차오르는 맑은 소리. 거의 같은 높이 둘이 어긋나며 은은히 떨린다"""
    k = int(RATE * long)
    t = np.arange(k) / RATE
    x = sum(a * (np.sin(2 * np.pi * freq * m * t) + .7 * np.sin(2 * np.pi * (freq * m + .7 * m) * t + m)) for m, a in ((1, 1), (2, .16), (3, .05)) if freq * m < 9000)
    return x * (1 - np.exp(-t / rise * 2.2)) * np.exp(-np.maximum(0, t - rise) * (.55 + freq / 1900)) * np.minimum(1, (long - t) / .5)


# 만화경 — 통이 천천히 돌고, 바닥에 고인 유리 조각들이 비탈을 넘을 때마다 우수수 미끄러진다
n = RATE * 9
crowd = swell(n, 1.5, .12)
x = np.zeros(n)
for at in np.sort(rng.choice(n, 620, p=crowd ** 2 / (crowd ** 2).sum())):
    drop_in(x, at, pick(GLASSES[int(np.clip(rng.normal(3.6, 2.2), 0, len(SHARDS) - 1))]) * rng.lognormal(-.7, .7))
roll = band(n, 180, 720) * (.5 + .5 * crowd) + band(n, 4200, 9000) * crowd ** 2 * .10
beads = ring(np.tanh(x / x.std() * .30) + roll * .030, .8, .72)
save('beads', beads, min(.92, want * .66 / loud(beads) * np.abs(beads).max()))

# 다음 사진이 시작되면 통이 한 바퀴 돈다 — 낮게 스르르 돌아가며 조각들이 한꺼번에 쏟아지고, 거울이 하나씩 켜지듯 유리잔 소리가 올라간다
n = int(RATE * 4.2)
t = np.arange(n) / RATE
x = np.zeros(n)
fall = np.exp(-((t - .62) / .30) ** 2) + .45 * np.exp(-((t - 1.65) / .42) ** 2) + .10 * np.exp(-np.maximum(0, t - .5) * 1.2)
fall[t > 3.4] = 0
for at in rng.choice(n, 210, p=fall / fall.sum()):
    drop_in(x, at, pick(GLASSES[int(np.clip(rng.normal(3.0 + 1.6 * at / n, 2.0), 0, len(SHARDS) - 1))]) * rng.lognormal(-.6, .6))
tube = band(n, 120, 520) * np.sin(np.pi * np.clip(t / 1.5, 0, 1)) ** 2 * .16
y = np.zeros(n)
for i, f in enumerate((587.3, 740.0, 880.0, 1174.7, 1480.0)):
    b = sung(f, n / RATE - .35 - i * .22, .20)
    k = int(RATE * (.35 + i * .22))
    y[k:k + len(b)] += b[:n - k] * (.20 - .024 * i)
once('spin', np.tanh(x / x.std() * .32) * .8 + tube + y, 5.4, .5)

# 유리가 모두 사진으로 눕는다 — 거울처럼, 올라간 가락이 그대로 되짚어 내려온다. 밑에서는 큰 유리잔이 길게 운다
long = 6.2
n = int(RATE * long)
t = np.arange(n) / RATE
taps = np.zeros(n)
land = np.exp(-((t - .34) / .26) ** 2) + .16 * np.exp(-np.maximum(0, t - .5) * 1.7) * (t > .3)
land[t > 2.8] = 0
for at in rng.choice(n, 70, p=land / land.sum()):
    drop_in(taps, at, pick(GLASSES[rng.integers(2, 9)]) * rng.lognormal(-.5, .5) * (1 - .6 * min(1, at / RATE / 2.8)))
x = np.zeros(n)
for at, f, v in ((.18, 146.8, .50), (.24, 220, .40), (.36, 293.7, .34),
                 (.55, 587.3, .30), (.77, 740, .30), (.99, 880, .30), (1.24, 1174.7, .34), (1.49, 880, .24), (1.71, 740, .21), (1.93, 587.3, .20), (2.55, 1480, .09)):
    b = sung(f, long - at, .30 if f < 400 else .07)
    k = int(RATE * at)
    x[k:k + len(b)] += b[:n - k] * v
once('open-kaleido', x / np.abs(x).max() + np.tanh(taps / taps.std() * .34) * .09, 7.0, .70)
