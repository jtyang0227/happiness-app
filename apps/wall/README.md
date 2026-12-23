# Happiness 벽 — 손으로 헤치는 사진 벽

실제 전시장(그라운드시소 같은 곳)에 걸 인터랙티브 전시의 첫 시제품. 벽 하나에 사진을 쏘고, 관객이 손을 대면 사진이 빛 알갱이로 흩어지며 다음 사진이 드러난다.
전체 계획은 `DESIGN_PROMPTS/planning/PLANNING_interactive-exhibition.md`, 장면 설계는 `DESIGN_PROMPTS/design/DESIGN_PROMPT_exhibition-wall.md`.

- 엔진: Godot 4.8-stable(MIT), Compatibility 렌더러. 외부 부품 없음.
- 벽에는 글자·단추·가격을 띄우지 않는다. 운영하는 사람만 H로 메뉴를 연다.

## 세 장면
1. **깨우기** — 아무도 없으면 어둡게 숨 쉰다. 사람이 다가온 자리부터 밝아진다.
2. **헤치기** — 손을 움직이면 알갱이가 손을 따라 흩어지고, 그 밑으로 다음 사진이 비친다. 여러 번 쓸면 다음 사진으로 번진다.
3. **멈추기** — 4초쯤 가만히 있으면 알갱이가 다 돌아와 사진만 또렷하게 남는다.

## 쓰는 법
| 키 | 하는 일 |
|---|---|
| H | 운영 메뉴(사진·카메라·센서·소리·밝기·오늘 관객 수) |
| F | 전체 화면 |
| D | 벽이 알아본 손과 사람 표시(설치할 때 맞추는 용도) |
| 스페이스 | 다음 사진 |

- **사진 바꾸기**: 창에 사진이나 폴더를 끌어다 놓는다. 또는 프로그램 옆에 `photos` 폴더를 두면 그것부터 쓴다.
- **순서·머무는 시간**: 그 폴더에 `show.json`을 둔다(없으면 파일 이름의 번호 순서).
  ```json
  {"idle_seconds": 60, "photos": [{"file": "1.jpg"}, {"file": "2.jpg", "fit": "contain"}, {"file": "3.jpg", "fit": "cover", "focus": [0.5, 0.2]}]}
  ```
  `idle_seconds`는 아무도 없을 때 다음 사진으로 넘어가는 시간, `fit`은 `auto`(많이 잘리지 않을 때만 가득)·`contain`(안 자름)·`cover`(가득), `focus`는 꼭 살릴 자리.
- **설정**은 `user://wall.json`, **관객 기록**은 `user://visits.csv`(시각·초·횟수 숫자만).

## 손을 읽는 네 가지
- 마우스·터치 화면: 늘 켜져 있다.
- 웹캠(`eye.gd`): 화면을 80×45 흑백으로 줄여 움직임만 본다. 영상은 저장하지도 보내지도 않는다.
- 벽 센서(`tuio.gd`): 레이저 센서 프로그램이 흔히 보내는 TUIO 1.1 `/tuio/2Dcur`를 UDP 3333에서 받는다. 앞에 선 사람은 `/happiness/person id x near`.
  기본은 같은 컴퓨터(127.0.0.1)의 신호만 받는다. 다른 컴퓨터에서 받으려면 `wall.json`의 `tuio_from`을 `*`로.

## 확인
```bash
godot --headless --path apps/wall --import
godot --headless --path apps/wall -s res://tests/run.gd                       # 규칙 검사
xvfb-run -a godot --path apps/wall --resolution 160x90 --fixed-fps 30 --rendering-driver opengl3 -s res://tests/soak.gd -- --rows=30 --minutes=2   # 쌓이는 것이 없는지
xvfb-run -a godot --path apps/wall --resolution 1280x720 --fixed-fps 30 --rendering-driver opengl3 -s res://tests/shots.gd -- --out=/tmp/wall-shots
godot --headless --path apps/wall --export-release Windows build/windows/HappinessWall.exe   # Linux, macOS도 같은 방법
```
`tests/effects.gd`는 빛 효과를 켜고 끈 같은 순간을 찍고, 멈춘 사진이 효과와 상관없이 그대로인지 잰다. `tests/shapes.gd`는 세로·아주 넓은 벽과 운영 메뉴, `tests/film.gd`는 소리까지 든 영상. 기본 그림과 소리는 `tools/make_photos.py`·`tools/make_sounds.py`로 만들었다(남의 사진·음원 없음).

## 해피니스 첫 화면용(브라우저)
```bash
apps/wall/tools/pack_web.sh v3     # 새 버전 폴더에 뽑는다. 엔진이 전과 같으면 wall.pck만 들어간다
```
장면은 `scenes/web.tscn`(`scripts/web.gd`) 하나다. 사진·손 자리·쉬기는 웹의 `utils/wallEngine.ts`가 `window.happyWall`로 준다. 운영 메뉴·웹캠·센서·소리·기본 사진은 싣지 않는다.
이 폴더의 스크립트를 고치면 다시 뽑아야 웹에 반영된다. 브라우저는 이 파일을 1년 기억하므로, 배포한 뒤에는 폴더 버전을 올린다. 지금은 엔진 `v1`(`ENGINE_BASE`) + 장면 `v2`(`SCENE_BASE`) — 장면만 바뀌면 이미 받은 엔진(9.5MB)은 다시 받지 않는다.

## 함정
- 다른 실(WorkerThreadPool)에서 `load()`를 부르지 않는다. 부를 때마다 조금씩 쌓이고, 기다리는 동안 멈출 수 있다. 그래서 `photos/*.jpg.import`는 `keep`이다.
- 알갱이 상태는 hdr_2d SubViewport 두 장을 번갈아 쓴다. 초당 45장이 안 나오면 알갱이 줄 수를 360 → 270 → 200으로 스스로 줄인다.
