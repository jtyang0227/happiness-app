# DESIGN PROMPT — 내려오는 지구 (2026-12-25)

기획: `planning/PLANNING_falling-earth-room.md`. 구현: `apps/web/src/exhibitions/skyfall/`, `pages/FallingEarthPage.tsx`, 주소 `/exhibitions/falling-earth`.

```
[시스템 컨텍스트]
앱 이름: Happiness — 포트폴리오 사진 갤러리 앱
기술 스택: React 18 SPA, React Router, inline style, three.js(방에 들어갈 때만 내려받음)
디자인: Cosmos 모노크롬. 전시 방은 다크 예외 영역(전체 화면). 화면 위 글자는 최소로, 장식 없음.
공통 틀: WalkRoom(첫 화면·아래 단추·정보 창) + walkthrough.ts(걷기·자동 관람·걸음 흔들림·VR).

[내려오는 지구 — 깊은 밤의 호숫가]
- 눈높이 2m. 좌우 10m, 뒤로 14m까지 걷는다. 앞은 물가에서 멈춘다. 벚나무 세 그루, 나무 의자 하나, 뒤쪽에도 벚나무.
- 하늘: 짙은 남색, 별, 낮은 구름, 산 세 겹. 물에는 하늘과 지구가 비친다.
- 내려오는 지구: 실제 위성 사진. 한국·일본이 보이는 얼굴. 낮과 밤의 경계, 밤 쪽에는 도시 불빛, 둘레에 푸른 공기.
- 가까워지면 꽃잎과 물방울이 방향을 바꿔 하늘로 오르고, 돌이 뜬다.
- 닿는 순간: 호수 너머가 주황빛으로 타오르고, 지구와 발밑 땅에 빛나는 금이 함께 번진다. 하얗게 덮이고 처음으로.
- 소리는 모두 합성: 낮은 울림이 가까워질수록 커지고, 닿을 때 한 번 크게.
```

## 코드에서 지킬 것
- 시간에 따른 값은 `walk.ts` `fallAt(t)` 한 곳. 장면을 바꾸려면 그 표를 고친다(단위 시험 `walk.test.ts`).
- 지구 사진은 크기가 서로 달라도 된다 — `shaders.ts` `photo()`가 낮 사진 크기에 맞춰 읽는다.
- 하늘은 마지막에 그린다(가려진 곳을 계산하지 않으려고). 잡음·금 무늬는 들어올 때 한 번 그려 둔 판을 읽는다.
- 화면 확인: `?still=1` → `window.skyfallRoom.jump(초)/look(x,z,yaw,pitch)/step(초, 그리기)`.
