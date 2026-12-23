"""전시장 소리 만들기 — numpy로 직접 만든다(녹음 파일 없음). python3 tools/make_sounds.py → sounds/*.wav"""
import os, sys, wave
import numpy as np

RATE = 32000
rng = np.random.default_rng(11)
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'sounds')


def band(x, lo, hi):
    """주파수 대역만 남긴다(가장자리는 부드럽게)"""
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    spec = np.fft.rfft(x)
    gain = 1 / (1 + (lo / np.maximum(f, 1e-6)) ** 6) / (1 + (f / hi) ** 6)
    return np.fft.irfft(spec * gain, len(x))


def save(name, x, peak):
    x = x / np.abs(x).max() * peak
    with wave.open(os.path.join(out, name + '.wav'), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes((x * 32767).astype('<i2').tobytes())


# 발소리 — 뒤꿈치가 닿는 낮은 울림 + 짧은 마찰, 조금 뒤 앞꿈치
n = int(RATE * .32); t = np.arange(n) / RATE
for i in range(4):
    low = np.sin(2 * np.pi * (92 + 9 * i) * t * (1 - .5 * t)) * np.exp(-t * 46)
    click = band(rng.normal(size=n), 500, 2600 + 250 * i) * np.exp(-t * 95)
    late = np.roll(np.exp(-t * 60), int(RATE * (.085 + .008 * i))); late[:int(RATE * .08)] = 0
    toe = band(rng.normal(size=n), 700, 3400) * late
    x = low * .8 + click / np.abs(click).max() * .55 + toe / np.abs(toe).max() * .20
    save(f'step{i + 1}', x * np.minimum(1, t / .002) * np.minimum(1, (t[-1] - t) / .03), .8)

# 실내 공기 — 환기구의 낮은 바람. 앞뒤가 이어지게 주기 신호로 만든다(FFT 대역 통과는 원래 돌아온다)
n = RATE * 12; t = np.arange(n) / RATE
wind = band(rng.normal(size=n), 50, 260); hush = band(rng.normal(size=n), 300, 1500)
air = wind / wind.std() + hush / hush.std() * .16
save('air', air * (1 + .12 * np.sin(2 * np.pi * t / 6)), .35)

# 가벽 미는 소리 — 고무 바퀴가 구르고 멈춘다
n = int(RATE * .55); t = np.arange(n) / RATE
roll = band(rng.normal(size=n), 90, 700)
roll = roll / roll.std() * (.75 + .25 * np.sin(2 * np.pi * 17 * t)) * np.sin(np.pi * np.minimum(1, t / .55)) ** .7
stop = np.zeros(n); k = int(RATE * .42); m = n - k
stop[k:] = np.sin(2 * np.pi * 70 * t[:m]) * np.exp(-t[:m] * 38)
save('slide', (roll * .3 + stop * 1.1) * np.minimum(1, (t[-1] - t) / .02), .7)


def bell(freq, long, dull=1.0):
    """맑은 종소리 한 번 — 배음이 위로 갈수록 빨리 사라진다"""
    t = np.arange(int(RATE * long)) / RATE
    x = sum(np.sin(2 * np.pi * freq * m * t) * a * np.exp(-t * d * dull) for m, a, d in ((1, 1, 5), (2.01, .42, 9), (3.0, .16, 15), (4.2, .08, 24)))
    return x * np.minimum(1, t / .003) * np.minimum(1, (t[-1] - t) / .04)


def mix(long, *parts):
    x = np.zeros(int(RATE * long))
    for at, p, v in parts:
        k = int(RATE * at); m = min(len(p), len(x) - k)
        x[k:k + m] += p[:m] * v
    return x


# 좋아요 — 두 음이 올라간다
save('heart', mix(.75, (0, bell(659, .5), .8), (.09, bell(988, .62), 1)), .55)
# 작품을 모두 봤을 때 — 네 음
save('all', mix(2.0, (0, bell(523, 1.0, .6), .8), (.13, bell(659, 1.2, .6), .8), (.26, bell(784, 1.4, .6), .85), (.42, bell(1047, 1.5, .55), 1)), .6)
# 셔터 — 짧은 두 번의 딸깍
n = int(RATE * .05); t = np.arange(n) / RATE
tick = band(rng.normal(size=n), 900, 6500) * np.exp(-t * 170)
thud = np.sin(2 * np.pi * 190 * t) * np.exp(-t * 90)
save('shutter', mix(.22, (0, tick / np.abs(tick).max() + thud * .6, 1), (.075, tick[::1] / np.abs(tick).max() + thud * .35, .7)), .7)
# 조명 켜지는 소리 — 스위치
save('lamp', mix(.16, (0, tick / np.abs(tick).max(), .8), (.004, np.sin(2 * np.pi * 1250 * t) * np.exp(-t * 130), .3)), .55)
# 유리문 — 레일을 타고 미끄러진다
n = int(RATE * .9); t = np.arange(n) / RATE
glide = band(rng.normal(size=n), 180, 1500)
save('door', glide / glide.std() * np.sin(np.pi * t / .9) ** 1.4 * (.8 + .2 * np.sin(2 * np.pi * 11 * t)), .45)
# 쪽지 붙이기 — 종이 스치고 톡
n = int(RATE * .3); t = np.arange(n) / RATE
rub = band(rng.normal(size=n), 1800, 7500) * np.sin(np.pi * np.minimum(1, t / .16)) ** 2 * (t < .16)
tap = np.roll(np.sin(2 * np.pi * 240 * t) * np.exp(-t * 70), int(RATE * .16)); tap[:int(RATE * .16)] = 0
save('paper', rub / np.abs(rub).max() * .5 + tap, .6)
