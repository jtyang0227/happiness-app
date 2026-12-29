"""세로 벚꽃 그림 다듬기: 물 밑 이끼가 형광처럼 뜬 곳만 물빛으로 가라앉힌다(꽃잎과 풀밭은 그대로).
  python calm.py <그린 PNG> <나갈 PNG>"""
import sys
import numpy as np
from PIL import Image, ImageFilter

a = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(np.float32) / 255
h, w, _ = a.shape
y, x = np.mgrid[0:h, 0:w].astype(np.float32); y *= 2048 / h; x *= 1152 / w
green = np.clip((a[..., 1] - np.maximum(a[..., 0], a[..., 2] * .98)) * 24, 0, 1)    # 초록이 앞선 만큼
bank = np.clip((x - (1010 + (y - 1870) * .32)) / 40, 0, 1) * (y < 1890)            # 오른쪽 풀밭
area = np.clip((y - 1640) / 90, 0, 1) * np.clip((x - 330) / 120, 0, 1) * (1 - bank)
m = Image.fromarray((np.clip(green * area, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(5))
m = np.asarray(m).astype(np.float32)[..., None] / 255
water = (a @ np.array([.3, .59, .11], np.float32))[..., None] * np.array([.86, .82, .95], np.float32) * .74
Image.fromarray((np.clip(a * (1 - m) + water * m, 0, 1) * 255 + .5).astype(np.uint8)).save(sys.argv[2])
