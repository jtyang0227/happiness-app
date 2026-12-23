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


chord('open', 4.0, ((0, 220, 1), (.12, 330, .7), (.26, 440, .5), (.44, 659.3, .3)), .05)
chord('calm', 5.0, ((0, 165, 1), (.05, 247.5, .55), (.10, 330, .3)), .5)
