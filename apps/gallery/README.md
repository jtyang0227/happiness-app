# 전시장 (Godot 4.8)

사진 전시장을 걸어 다니며 보고, 가벽을 밀고, 액자에 사진을 거는 프로그램. 설계는 `DESIGN_PROMPTS/design/DESIGN_PROMPT_gallery-godot.md`.

```bash
godot --path apps/gallery                                             # 기본 작품이 걸린 전시장 2
godot --path apps/gallery -- --api=http://localhost:8090/api --profile=작가주소   # 작가 전시장(공개한 것만)

godot --headless --path apps/gallery --import                          # 처음 한 번, 스크립트 오류도 여기서 보인다
godot --headless --path apps/gallery --script res://tests/run.gd       # 배치 규칙 검사
xvfb-run -a godot --path apps/gallery --rendering-driver opengl3 \
  --script res://tests/shots.gd -- --out=/tmp/shots                    # 마우스로 눌러 보며 화면 찍기(--api·--profile을 주면 작가 전시장)
godot --headless --path apps/gallery --export-release Windows          # build/windows/HappinessGallery.exe (내보내기 템플릿 필요)
```

| 파일 | 하는 일 |
|---|---|
| `scripts/hall.gd` | 전시장 모양·가벽·액자·길찾기 규칙(화면 없음). 모양 목록은 웹 `galleryLogic.ts`·Rust `pixel_gallery.rs`와 같게 |
| `scripts/room.gd` | 벽·바닥·천장·조명·가벽·액자 만들기 |
| `scripts/main.gd` | 걷기·카메라·누르기·가벽 옮기기·작가 전시장 불러오기 |
| `scripts/gallery_ui.gd` | 글자·단추·원본 보기, 휴대폰 크기 맞추기 |
| `scripts/visitor.gd` | 관람객(모델은 `tools/make_visitor.py`가 만든다 — numpy·scikit-image) |
| `shaders/` | 빛 계산. 실시간 조명 없이 벽·바닥 셰이더가 스폿과 그늘을 직접 그린다 |

옮긴 가벽과 건 액자는 아직 저장하지 않는다(프로그램을 끄면 사라짐).
