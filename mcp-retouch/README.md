# happiness-retouch-mcp — 영상 방식 인물 보정 MCP

감송필름 영상 [「얼굴을 예쁘게 만들어주는 인물 사진 보정 팁 (이보토 실전 보정)」](https://youtu.be/cKFttDxSQBI)의
"자연스러운 마무리" 설정을 **Retouch4me 클라우드 API**로 옮긴 MCP 서버다.
Evoto는 공개 API가 없어 MCP로 조종할 수 없으므로, 같은 항목을 가진 Retouch4me를 쓴다.

Claude Code(이 저장소) 또는 Claude Desktop에서 "~/Pictures/0612 폴더 자연스럽게 보정해줘"라고 시키면 된다.

## 사용자가 할 일 (한 번)
1. [retouch4.me](https://retouch4.me) 가입·이메일 인증 → 클라우드 크레딧 구입 → [토큰 페이지](https://retouch4.me/token_page)에서 토큰 복사.
2. 저장소 루트 `.env`(커밋 금지)에 `RETOUCH4ME_TOKEN=복사한값` 한 줄. 서버가 `.env`를 직접 읽는다.
3. 이 저장소에서 `claude` 실행 → 새 project MCP 서버 `retouch` 승인.

설치·빌드는 필요 없다. `dist/retouch-mcp.mjs`가 의존성까지 한 파일로 묶여 커밋돼 있고 Node 18+만 있으면 된다.

## 도구
| 도구 | 하는 일 | 확인 |
|---|---|---|
| `retouch_presets` | 프리셋과 값, 지원 안 하는 기능 | 자동 허용 |
| `retouch_balance` | 남은 크레딧·파일 제한 | 자동 허용 |
| `retouch_photo` | 한 장 보정 → `<이름>_retouched.jpg` | 매번 확인(크레딧 사용) |
| `retouch_folder` | 폴더의 JPG/PNG를 한 장씩(최대 200, 이미 된 것 건너뜀) | 매번 확인 |

공통 옵션: `preset`(natural·smile·minimal), `strength`(전체 배율), `overrides`(플러그인별 값, 0=끔),
`scale`(0 자동·1 클로즈업·2 상반신·3 전신), `glasses`(안경 반사), `color_correction`(none·exposure·exposure_wb),
`dry_run`(업로드 없이 설정만 보기), `overwrite`.

**원본은 절대 덮어쓰지 않는다.** 결과는 같은 폴더(또는 `output_dir`)에 새 파일로 저장된다.

## 프리셋 (영상 → Retouch4me)
| 영상에서 | Retouch4me 플러그인 | natural | smile | minimal |
|---|---|---|---|---|
| 피부 잡티 제거 | Heal | 0.8 | 0.7 | 0.6 |
| 부드러운 머릿결 | Stray Hairs(잔머리) | 0.6 | 0.5 | – |
| 눈 실핏줄 제거 | Eye Vessels | 1.0 | 1.0 | 1.0 |
| 눈 밝기 +5~10 | Eye Brilliance | 0.15 | 0.1 | – |
| 기름기 제거(약하게) | Mattifier | 0.3 | 0.15 | – |
| 닷지앤번 입체화 아주 약하게 | Dodge Burn (Warmth 0) | 0.3 | 0.2 | – |
| 〃 | Portrait Volumes | 0.2 | – | – |
| 피부톤 보정 — **쓰지 않음** | Skin Tone | 끔 | 끔 | 끔 |

영상에 있지만 Retouch4me에 없는 것: AI 얼굴 라인 좌우 맞추기, 머리 크기·목 길이·승모근, 팔자주름만 따로.
영상의 "질감·해상도 살짝 올리기"와 밝기·화이트밸런스는 Lightroom MCP(`docs/ADOBE_MCP.md`)로 이어서 하면 된다.
값은 출발점이다. 결과를 보고 `strength`나 `overrides`로 조절한다.

## 개인정보
- 사진이 Retouch4me(해외) 서버로 업로드된다. 결과는 12시간 뒤 지워진다고 문서에 적혀 있지만, 원본 보관 정책은 공개돼 있지 않다.
- **모델에게 외부 보정 서비스 사용 동의를 받은 사진만** 보낸다. 무료 AI API(예: Gemini 무료 등급)는 보낸 사진을 학습에 쓸 수 있어 인물 사진에는 쓰지 않는다.
- 토큰은 `.env`에만. 채팅·커밋에 붙이지 않는다.

## 개발
```bash
cd mcp-retouch
npm ci
npm run build   # 타입 검사 + esbuild 번들 → dist/retouch-mcp.mjs (번들도 커밋)
npm test        # 가짜 Retouch4me 서버 + 실제 MCP 클라이언트로 11개 시나리오
```
API 문서: <https://retouch4.me/docs/cloud_retouching_api/en/> · 플러그인 값 범위: `task.html`.
클라우드 개발 세션은 retouch4.me 접속이 막혀 있어 실제 API 호출은 사용자 PC에서만 된다.
