"""다 그린 풍경(PNG)을 쓰는 곳에 넣는다.
  python place.py <풍경 폴더> <저장소 apps 폴더>
  웹   apps/web/public/wall/base/<이름>[-tall].webp  (긴 변 2048, 휴대폰용 세로 그림은 -tall)
  PC   apps/wall/photos/<차례>-<제목>.jpg             (가로 그림만)"""
import os, sys
from PIL import Image

SCENES = [('lake', '겨울밤 호수'), ('desert', '모래 언덕'), ('rain', '비 오는 거리'), ('ridge', '새벽 능선'), ('sea', '해 질 녘 바다'),
          ('stairs', '나선 계단'), ('blossom', '벚꽃 핀 개울')]
src, apps = sys.argv[1], sys.argv[2]
web, pc = os.path.join(apps, 'web/public/wall/base'), os.path.join(apps, 'wall/photos')
for n, (name, title) in enumerate(SCENES, 1):
    for tail in ('', '-tall'):
        png = os.path.join(src, name + tail + '.png')
        if not os.path.exists(png): print('없음', png); continue
        im = Image.open(png).convert('RGB'); to = os.path.join(web, name + tail + '.webp')
        # 꽃잎처럼 자잘한 그림은 파일이 커진다 — 첫 화면에 바로 뜨는 그림이라 420KB 아래가 될 때까지 조금씩 낮춘다
        for q in range(88, 60, -3):
            im.save(to, 'WEBP', quality=q, method=6)
            if os.path.getsize(to) <= 420_000: break
        print(os.path.basename(to), im.size, os.path.getsize(to) // 1000, 'KB', 'q', q)
        if not tail:
            to = os.path.join(pc, f'{n}-{title}.jpg'); im.save(to, quality=90, subsampling=0, optimize=True, progressive=True)
            open(to + '.import', 'w').write('[remap]\n\nimporter="keep"\n')
