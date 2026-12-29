# Happiness 벽 — 손으로 만지는 사진 벽

실제 전시장(그라운드시소 같은 곳)에 걸 인터랙티브 전시. 벽 하나에 사진을 쏘고, 관객이 손을 대면 사진이 낱장·나무 조각·모래·물·비단·유리창·비늘·먹·현·유화·나비·암실의 인화지가 되어 움직이다가 다음 사진으로 바뀐다. 손을 멈추면 사진만 남는다.
전체 계획은 `DESIGN_PROMPTS/planning/PLANNING_interactive-exhibition.md`, 장면 설계는 `DESIGN_PROMPTS/design/DESIGN_PROMPT_exhibition-wall.md`, 작품마다의 설계는 `DESIGN_PROMPTS/design/DESIGN_PROMPT_wall-works.md`.

- 엔진: Godot 4.8-stable(MIT), Compatibility 렌더러. 외부 부품 없음. 사진·소리도 모두 계산으로 만들었다.
- 벽에는 글자·단추·가격을 띄우지 않는다. 운영하는 사람만 H로 메뉴를 연다.

## 작품 열세 점
| 단추 | 이름(`--piece=`) | 손이 하는 일 |
|---|---|---|
| 1 | 낱장 `prints` | 사진 한 장이 작은 사진 천여 장이었다. 쓸면 튕겨 날아오르고, 회오리로 돌다가 모자이크로 모여 다음 사진 한 장이 된다 |
| 2 | 조각 `blocks` | 벽이 나무 조각 수백 개로 쌓여 있다. 손이 지나가면 솟아올라 옆으로 구르고, 옆면에 있던 다음 사진이 앞으로 온다 |
| 3 | 만화경 `kaleido` | 손 밑의 사진 한 조각을 거울 셋이 끝없이 되비춘다. 돌리면 무늬가 돌며 벽 전체로 퍼지고, 손을 떼면 유리 세모가 한 장씩 뒤집히며 다음 사진이 된다 |
| 4 | 모래 `sand` | 빛 알갱이가 손에 헤쳐지고 그 밑으로 다음 사진이 비친다 |
| 5 | 수면 `pond` | 물에 뜬 물감을 젓는다 |
| 6 | 비단 `silk` | 세로로 걸린 비단 띠를 젖힌다 |
| 7 | 유리창 `pane` | 비 오는 창의 김을 닦는다 |
| 8 | 비늘 `scales` | 앞뒤가 다른 비늘을 쓸어 뒤집는다 |
| 9 | 먹 `ink` | 큰 붓으로 한지에 먹을 묻힌다 |
| 0 | 현 `strings` | 줄을 훑으면 떨리고 줄마다 제 음이 난다 |
| - | 유화 `oil` | 나이프로 젖은 물감을 밀어 뭉갠다 |
| = | 나비 `wings` | 벽에 앉은 나비 천 마리가 놀라 날아오른다 |
| [ | 암실 `darkroom` | 불을 끄고 붉은 등 아래에서 인화지에 약을 묻힌다. 묻은 자리부터 다음 사진이 현상된다 |

어느 작품이든 장면은 셋이다.
1. **깨우기** — 아무도 없으면 어둡게 숨 쉰다. 사람이 다가온 자리부터 밝아진다.
2. **만지기** — 벽의 3분의 1쯤을 만지면 나머지는 저절로 다음 사진으로 번진다.
3. **멈추기** — 4초쯤 가만히 있으면 사진만 또렷하게 남는다. 그때 화면은 사진 원본과 같다. 3초 더 지나면 계산도 쉬고, 손이 닿으면 바로 깨어난다.

## 쓰는 법
| 키 | 하는 일 |
|---|---|
| H | 운영 메뉴(작품·사진·카메라·센서·소리·밝기·오늘 관객 수) |
| 1~9, 0, -, = | 작품 바꿔 걸기 |
| F | 전체 화면 |
| D | 벽이 알아본 손과 사람 표시(설치할 때 맞추는 용도) |
| 스페이스 | 다음 사진 |

- **차례로 걸기**: 운영 메뉴에서 켜면 사진 세 장마다 작품이 바뀐다. 화면이 멈춰 사진만 보일 때 바꾸므로 바뀌는 순간이 보이지 않는다.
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
godot --headless --path apps/wall --import      # 처음 한 번, 그리고 새 class_name 스크립트를 더했을 때
godot --headless --path apps/wall -s res://tests/run.gd                       # 규칙 검사
SHOW="xvfb-run -a godot --path apps/wall --fixed-fps 30 --rendering-driver opengl3"
$SHOW --resolution 1280x720 -s res://tests/still.gd -- --out=/tmp/still        # 멈춘 사진이 원본 그대로인지. 오래 걸리면 --part=hang|next|resize|soft로 나누고, 한 작품만 고쳤으면 --only=이름을 붙인다
$SHOW --resolution 960x540 -s res://tests/trace.gd -- --only=oil              # 만지다 만 자리에 다음 사진이 남지 않는지(--only를 빼면 유리창 말고 모두)
$SHOW --resolution 960x540 -s res://tests/effects.gd -- --out=/tmp/fx --piece=silk
$SHOW --resolution 160x90 -s res://tests/soak.gd -- --rows=30 --minutes=2 --piece=pond   # 쌓이는 것이 없는지
$SHOW --resolution 1280x720 -s res://tests/shots.gd -- --out=/tmp/wall-shots --piece=oil
$SHOW --resolution 1280x720 --write-movie /tmp/wings.avi -s res://tests/film.gd -- --piece=wings   # 소리까지 든 영상
godot --headless --path apps/wall --export-release Windows build/windows/HappinessWall.exe   # Linux, macOS도 같은 방법
```
`still.gd`가 가장 중요하다. 작품을 바꿔 걸 때, 다음 사진으로 넘긴 뒤, 창 크기와 촘촘함이 바뀔 때, 쉬었다 깨어날 때마다 화소를 견준다. `trace.gd`는 살짝 만지다 만 자리가 지금 사진으로 다 돌아갔는지 센다. 덜 돌아간 것은 사진이 또렷할 때는 안 보이다가 다음 손길에 얼룩으로 드러난다. `shapes.gd`는 세로·아주 넓은 벽과 운영 메뉴를 찍는다.

## 작품을 하나 더 만들려면
`scripts/piece.gd`의 `Piece`를 물려받아 한 파일, 셰이더 몇 장이면 된다. 손·사람·사진 넘기기·소리·차례로 걸기·쉬기는 벽이 맡는다. 가장 짧은 본보기는 `scripts/scales.gd`. 물 위에서 벌어지는 작품이면 `scripts/water.gd`의 `Water`를 물려받는다(물살과 물결을 수면·암실이 함께 쓴다).

1. `_init()`에서 촘촘함 세 단계 `steps`와 처음 값 `rows`, 다음 사진이 번지는 빠르기 `pace`를 정한다. `_fit_art`가 돌려준 크기를 계산에도 쓰면 `firm = true`(버거운 웹에서 움직이는 중에 그림만 성기게 바꾸는 일에서 빠진다 — `still.gd --part=soft`).
2. `_ready()`에서 `_page(이름, 셰이더)`로 계산을 적어 둘 그림을 만들고 `_link(재질, 변수, 그림)`로 잇는다. 만든 차례대로 그려지므로, 뒤에 만든 그림을 읽으면 한 프레임 전 것이 나온다. 마지막에 그리는 쪽을 `_hang([...])`로 벽에 붙이고 `_black()`을 부른다.
3. `_seers()`는 사진을 읽는 재질 이름들을 돌려준다(`"last"`는 꼭 넣는다). 그 셰이더는 `photo.gdshaderinc`를 불러 `photo0`·`photo1`을 받는다.
4. `fit(size)`에서 계산 그림의 크기를 `_size_page`로 맞추고 `_fit_art(size)`를 부른다. `tick(dt, hands, mood)`에서 손(`pack_hands`)·사람(`pack_people`)·번지는 앞(`mood.front`)·`mood.goal`·`mood.calm`을 넘긴다.
5. `KINDS`와 `make()`, `panel.gd`의 이름, `sound.gd`의 `SETS`에 한 줄씩 더한다. 웹은 `wallPieces.ts`(이름·설명·거는 그림), `wallEngine.ts`의 `ORDER`, `wallSound.ts`다.

지킬 것
- `calm`이 1이면 사진 원본만 나와야 한다. `last.gdshader`가 마지막에 원본으로 넘기지만, 그 전에 작품 그림이 이미 사진과 거의 같아야 넘어가는 순간이 보이지 않는다.
- 만졌지만 넘어가지 않은 자리는 손을 멈추면 지금 사진으로 돌아온다(`hush`). `tests/trace.gd`로 확인한다.
- 칸마다 따로 가는 값(어느 사진인가, 몇 번째 차례인가)은 이웃 칸과 섞어 읽지 않는다. 섞인 값은 0을 거치지 않아 차례를 건너뛰고, 그 자리가 얼룩으로 남는다(`oil_lay.gdshader`의 `cell_of()`). 처음으로 되돌린 칸은 그 프레임에는 0에 둔다.
- 색을 적어 둔 그림을 프레임마다 다시 옮겨 읽으면 하드웨어 보간이 색을 깎아 줄무늬가 생긴다. `texelFetch`로 둘레의 점을 읽어 직접 섞는다(`oil_lay.gdshader`의 `pull()`).

## 소리
`tools/make_sounds.py`가 만든 wav 38개를 `sound.gd`가 섞는다. 작품마다 문지르는 소리 하나, 넘어가기 시작할 때와 다음 사진이 열릴 때 소리가 하나씩 있고, 유리창에는 빗소리, 암실에는 환풍기와 물 듣는 소리가 깔린다. 암실은 가만히 있던 사진에 손이 닿는 순간(`mood.stirred`) 스위치 소리가 난다. 현은 줄 아홉 가닥이 한 음이고 뜯은 자리의 스피커에서 난다. 새 소리는 파일 맨 뒤에 더한다(앞의 소리가 바뀌지 않게).

## 해피니스 웹용(브라우저)
```bash
apps/wall/tools/pack_web.sh v6       # 장면(wall.pck)만 새 버전 폴더에 뽑는다. 작은 엔진에 없는 기능을 쓰면 어느 줄인지 알려 주고 멈춘다
apps/wall/tools/pack_sounds.sh v6    # 소리를 mp3로 바꿔 넣는다
```
장면은 `scenes/web.tscn`(`scripts/web.gd`) 하나다. 사진·손 자리·작품·쉬기는 웹의 `utils/wallEngine.ts`가 `window.happyWall`로 준다. 소리는 엔진에 싣지 않고 브라우저가 튼다(`utils/wallSound.ts` — 섞는 크기는 `scripts/sound.gd`와 같아야 하고 단위 시험이 견준다). 운영 메뉴·웹캠·센서·기본 사진도 싣지 않는다.
이 폴더의 스크립트를 고치면 다시 뽑아야 웹에 반영된다. 브라우저는 이 파일을 1년 기억하므로, **배포한 뒤에는 폴더 버전을 올린다**(장면 `wallEngine.ts` `SCENE_BASE`, 소리 `wallSound.ts` `SOUND_BASE`, 엔진 `godotEngine.ts` `WALL_ENGINE`). 옛 폴더는 그대로 둔다. **배포했다가 되돌린 번호도 다시 쓰지 말고 올린다** — 그 번호가 없는 동안에도 서버는 `/wall/v숫자/` 주소에 앱의 빈 화면(HTML)을 200과 1년 캐시로 답해서(12-29 운영 주소로 확인), 그때 열어 본 브라우저는 틀린 파일을 들고 있을 수 있다.

### 작은 엔진 (`public/wall/v5`, 2026-12-29)
처음 온 사람이 벽을 보려고 받던 엔진이 9.5MB라 켜지는 데 오래 걸렸다. 공식 웹 엔진에는 물리·길 찾기·글자 상자·3D 모형 읽기까지 다 들어 있는데 벽은 셰이더와 스크립트만 쓴다. 그래서 같은 Godot 4.8-stable 소스를 **벽이 쓰는 것만 담아** 다시 지었다: 3.3MB.
- 짓는 법: `tools/engine/build.sh`(머리말에 소스·도구 받는 곳, 코어 4개로 다시 지을 때 약 6분) → `tools/pack_engine.sh <나온 폴더> v6` → `WALL_ENGINE`을 `/wall/v6`로. 무엇을 뺐는지는 `tools/engine/profile.json`, 고르는 규칙은 `profile.py`.
- **걸어 다니는 전시장(`apps/gallery`)은 공식 엔진(`/wall/v1`)을 그대로 쓴다**(`HALL_ENGINE`). 첫 화면을 본 뒤 전시장에 들어가면 엔진을 하나 더 받는다. 두 엔진은 한 방문에 같이 켜질 수 있어서 작은 엔진의 `wall.js`는 함수로 감싸 두었다.
- **옛 이름 함수가 없다**(`deprecated=no`): `Image.create` 대신 `Image.create_empty`. 하나라도 쓰면 그 스크립트가 통째로 안 열려 벽이 켜지지 않는데, 데스크톱 엔진(`tests/*.gd`)에서는 멀쩡하다.
- 웹 화면은 엔진이 찍는 말을 버린다(`onPrint`·`onPrintError`). 벽이 안 켜지면 `wallEngine.ts`에서 그 둘을 잠깐 `console`로 돌려 놓고 본다.

## 함정
- 다른 실(WorkerThreadPool)에서 `load()`를 부르지 않는다. 부를 때마다 조금씩 쌓이고, 기다리는 동안 멈출 수 있다. 그래서 `photos/*.jpg.import`는 `keep`이다.
- 계산 그림의 크기가 바뀌면 그 그림은 지워지고 첫 칸의 사진부터 다시 걸린다. `Piece.place()`가 두 칸을 맞바꿔 지금 사진을 지킨다. 크기를 직접 바꾸지 말고 `_size_page`를 쓴다.
- 초당 45장이 안 나오면 `main.gd` `_keep_up`이 촘촘함을 한 단계씩 낮춘다. 사진이 넘어가는 중에는 낮추지 않는다. 영상을 찍을 때는 `main._steady = true`.
