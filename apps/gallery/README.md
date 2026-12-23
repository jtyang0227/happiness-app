# 전시장 (Godot 4.8)

사진 전시장을 걸어 다니며 보고, 가벽을 밀고, 액자에 사진을 거는 프로그램. 설계는 `DESIGN_PROMPTS/design/DESIGN_PROMPT_gallery-godot.md`.

```bash
godot --path apps/gallery                                             # 마지막에 꾸민 전시장(처음엔 전시장 2)
godot --path apps/gallery -- --room=hall1 --save=/tmp/g/gallery.json    # 전시장 고르기, 저장 파일을 다른 곳에
godot --path apps/gallery -- --api=http://localhost:8090/api --profile=작가주소   # 작가 전시장(공개한 것만)

godot --headless --path apps/gallery --import                          # 처음 한 번, 스크립트 오류도 여기서 보인다
godot --headless --path apps/gallery --script res://tests/run.gd       # 배치 규칙 검사
xvfb-run -a godot --path apps/gallery --fixed-fps 30 --rendering-driver opengl3 \
  --script res://tests/shots.gd -- --out=/tmp/shots                    # 마우스로 눌러 보며 화면 찍기(--api·--profile을 주면 작가 전시장)
xvfb-run -a godot --path apps/gallery --fixed-fps 30 --rendering-driver opengl3 \
  --script res://tests/play.gd -- --out=/tmp/play --part=1            # 하트·한마디·조명(1), 사람·의자·가벽 밀기·사진 찍기(2), 가격·인스타그램(3), 로그인·서버 저장(4 — 로컬 API를 켜고 --api=http://localhost:8090/api). 휴대폰 크기는 --resolution 412x860
xvfb-run -a godot --path apps/gallery --fixed-fps 30 --rendering-driver opengl3 --script res://tests/effects.gd -- --out=/tmp/fx --all   # 빛 효과(F)를 하나씩 켠 화면 + 사진 색이 그대로인지
xvfb-run -a godot --path apps/gallery --fixed-fps 30 --rendering-driver opengl3 --script res://tests/turn.gd   # 방향 바꾸기(마우스·손가락·걷는 중·작품 앞). --resolution 412x860도
apps/gallery/tools/pack_web.sh v4                                      # 웹(/exhibitions/hall)용으로 뽑기 — 1년 캐시라 내용이 바뀌면 버전을 올리고 hallEngine.ts도
godot --headless --path apps/gallery --export-release Windows          # build/windows/HappinessGallery.exe (내보내기 템플릿 필요, Linux·macOS도 같은 방법)
```

| 파일 | 하는 일 |
|---|---|
| `scripts/hall.gd` | 전시장 모양·가벽·액자·길찾기 규칙(화면 없음). 모양 목록은 웹 `galleryLogic.ts`·Rust `pixel_gallery.rs`와 같게 |
| `scripts/room.gd` | 벽·바닥·천장·조명·가벽·액자 만들기 |
| `scripts/main.gd` | 걷기·카메라·누르기·가벽 옮기기·작가 전시장 불러오기 |
| `scripts/lights.gd` | 조명 분위기 세 가지, 들어올 때 하나씩 켜기, 다가간 작품만 밝게. 밝기는 `project.godot`의 `[shader_globals]`로 모든 셰이더에 간다 |
| `scripts/acts.gd` | 몸으로 하는 일 — 걸어가서 가벽 밀기, 의자에 앉기 |
| `scripts/viewfinder.gd` | 사진 찍기 화면과 올라오는 인화지 |
| `scripts/work_card.gd` | 작품 정보(가격·크기·설명·인스타그램), 고치기, 작품 목록과 가격 |
| `scripts/side_panel.gd` | 옆에 뜨는 흰 판(작품 정보·로그인·서버 저장이 같이 쓴다) |
| `scripts/account.gd`·`scripts/account_card.gd` | 로그인(이메일)과 출입 토큰, 로그인·저장 판 |
| `scripts/cloud.gd` | 내 전시장을 서버에 저장·불러오기·공개, 해피니스에 올린 내 사진 고르기 |
| `scripts/bubbles.gd`·`scripts/mini_map.gd` | 말풍선, 왼쪽 위 작은 지도 |
| `scripts/gallery_ui.gd` | 글자·단추·원본 보기, 휴대폰 크기 맞추기 |
| `scripts/crowd.gd` | 다른 관람객 — 작품 앞으로 걸어가 보고 다음 작품으로 간다. 인사·같이 다니기·의자에 앉기·사진 찍을 때 손 흔들기 |
| `scripts/store.gd` | 이 기기에 저장(배치·내 사진·하트·한마디·조명·가격·작가). 내 사진은 `photoId`가 음수, 작은 사진·원본을 따로 둔다 |
| `scripts/web_page.gd` | 브라우저에서 열었을 때만 — 사진 고르기·내려받기·나가기, 느리면 그림 크기 낮추기. 짝은 `apps/web/src/utils/hallEngine.ts` |
| `scripts/floor_plan.gd` | 전시장 고르기 카드의 평면도 |
| `scripts/sounds.gd`·`sounds/` | 발소리·공간음·단추 소리(`tools/make_sounds.py`가 만든다) |
| `scripts/visitor.gd` | 관람객(모델은 `tools/make_visitor.py`가 만든다 — numpy·scikit-image) |
| `shaders/` | 빛 계산. 실시간 조명 없이 벽·바닥 셰이더가 스폿과 그늘을 직접 그린다 |

꾸민 전시장은 이 기기에 늘 저장한다. 로그인하면 "서버 저장"에서 서버에 올리거나 불러온다(누를 때만). 로그인 정보는 `user://account.dat`에 암호화해 두고, 비밀번호는 저장하지 않는다. 개발용 `--api`는 https나 localhost만 받는다.

`tests/shots.gd`는 카메라가 벽·가벽 겉면에서 10cm 안으로 들어가지 않는지 실제 치수로 잰다(가벽은 칸 1.25m보다 얇아서 칸으로 세지 않는다).
