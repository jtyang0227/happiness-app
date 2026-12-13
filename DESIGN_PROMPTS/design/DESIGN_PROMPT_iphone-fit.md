# DESIGN_PROMPT — 아이폰 화면 맞춤 (2026-12-13, `apps/web`)

사용자 요청: "앱이 아이폰 화면에 맞게 보이게 수정해줘". 대상은 아이폰 사파리와 홈 화면에 설치한 앱(PWA) — Expo 앱은 스토어 배포 전이라 범위 밖.

## 찾은 문제 (390·393·430·320px, 48개 화면 × 비로그인·회원)
1. **입력란 글자가 16px보다 작다**(13~15px, 12개 화면 56칸) — 아이폰 사파리는 16px 미만 칸을 누르면 화면을 확대하고, 다 쓴 뒤에도 그대로라 화면이 넘친 것처럼 보인다.
2. **`viewport-fit=cover`가 없다** — 하단 탭·업로드 알림·챗봇·슬라이드쇼 등 12곳이 `env(safe-area-inset-bottom)`을 쓰지만, cover가 없으면 아이폰이 이 값을 0으로 줘서 홈 화면 앱에서 하단 탭이 홈 표시줄에 걸쳤다.
3. **높이 `100vh` 76곳** — 아이폰 사파리의 100vh는 주소창·도구 막대가 접힌 높이라 화면 맨 아래 버튼·시트가 도구 막대 밑으로 들어간다.
4. 슬라이드쇼 조작 막대·납품 확인 화면 하단 막대가 홈 표시줄을 비키지 않았다.

가로 넘침(문서 폭 > 화면 폭)은 고치기 전에도 0이었다.

## 규칙 (새 화면도 따른다)
- 화면 높이는 `'var(--app-vh)'`(global.css — `100dvh`, 안 되는 브라우저는 `100vh`). `100vh`를 새로 쓰지 않는다. 데스크탑 전용 계산(`calc(100vh - …)` 2단 레이아웃)은 예외.
- 화면 아래에 붙는 고정 막대·시트는 `calc(Npx + env(safe-area-inset-bottom, 0px))`, 위에 붙는 것은 `env(safe-area-inset-top)`, 화면 가장자리 컨트롤은 `max(16px, env(safe-area-inset-left|right, 0px))`(가로로 눕힌 아이폰의 노치).
- 입력란 글자는 휴대폰에서 16px 이상 — global.css가 터치 기기(`hover: none` + `pointer: coarse`)에서 input·textarea·select를 16px로 고정한다. 인라인 `fontSize`를 더 작게 줘도 휴대폰에선 16px.
- `body`에 좌우 안전 영역 여백이 있다(가로 모드 노치). 화면 전체를 덮는 뷰어(PhotoModal·PhotoViewer·MagazineViewer·슬라이드쇼)는 자기 안에서 안전 영역을 비킨다.

## 확인 방법
- Playwright Chromium, 아이폰 15 크기 + CDP `Emulation.setSafeAreaInsetsOverride {bottom: 34}`로 홈 표시줄을 재현(Chromium은 cover 여부와 상관없이 값을 주므로 "고치기 전"은 0으로 찍는다).
- 실제 사파리의 확대·도구 막대 동작은 Chromium으로 재현되지 않는다 — 실기기 확인이 마지막 단계.
