# 벽에 걸리는 기본 풍경 일곱 장

회원 사진이 3장보다 적을 때 벽에 걸리는 그림. 산·모래·물·거리·사람·구름·별을 모두 여기 있는 스크립트가 만들고 Blender의 Cycles로 그린다. 내려받은 사진·모형·글꼴은 없다.

## 준비
```bash
uv venv env && uv pip install --python env/bin/python bpy numpy scipy numba pillow OpenEXR
export WORK=/tmp/landscapes      # 중간 계산(깎인 땅, 하늘 그림)을 두는 곳
```

## 그리기
`<스크립트> <너비> <높이> <샘플 수> <나갈 경로(확장자 없이)> [tall]` — 세로 그림은 마지막에 `tall`. 코어 4개로 2048×1152 한 장에 5~15분.

| 그림 | 스크립트 | 샘플 |
|---|---|---|
| 겨울밤 호수 | `lake.py` (세로는 `HD=.17 PI=.20`) | 80 |
| 모래 언덕 | `desert2.py` | 96 |
| 비 오는 거리 | `rain.py` | 56 |
| 새벽 능선 | `ridge.py` | 72 |
| 해 질 녘 바다 | `sea.py` | 110 |
| 나선 계단 | `stairs.py` | 110 |
| 벚꽃 핀 개울 | `blossom.py` | 90 |

미리 보기는 `480 270 12`처럼 작게. 메모리가 모자라거나 오래 걸리는 장면은 앞에 `BANDS=8`을 붙이면 가로 띠로 나눠 그리고, 중간에 끊겨도 그린 띠는 남아 이어서 간다(벚꽃 한 장이 40분쯤).

## 마무리만 다시
그려 둔 빛 값(`.exr`·`.npz`)이 남아 있으면 색·번짐·비·입자는 몇 초 만에 다시 할 수 있다.
```bash
env/bin/python repost.py lake <경로>     # ridge · sea · lake
env/bin/python rp.py <경로>              # 비 오는 거리
REUSE=1 env/bin/python desert2.py 2048 1152 96 <경로>
```

## 쓰는 곳에 넣기
```bash
env/bin/python calm.py blossom-t.png <PNG가 있는 폴더>/blossom-tall.png   # 세로 벚꽃만: 물 밑 이끼가 뜬 곳을 물빛으로
env/bin/python place.py <PNG가 있는 폴더> ../../..   # 웹(webp, 가로·세로)과 PC 프로그램(photos/*.jpg)
```
