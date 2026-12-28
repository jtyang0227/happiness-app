# DESIGN PROMPT — 인커전 (2026-12-28)

기획: `planning/PLANNING_incursion-room.md`. 구현: `apps/web/src/exhibitions/incursion/`, `pages/IncursionPage.tsx`, 주소 `/exhibitions/incursion`.

```
[시스템 컨텍스트]
앱 이름: Happiness — 포트폴리오 사진 갤러리 앱
기술 스택: React 18 SPA, React Router, inline style, three.js(방에 들어갈 때만 내려받음)
디자인: Cosmos 모노크롬. 전시 방은 다크 예외 영역(전체 화면). 화면 위 글자는 최소로, 장식 없음.
공통 틀: WalkRoom(첫 화면·아래 단추·정보 창) + walkthrough.ts(걷기·자동 관람·걸음 흔들림·VR).

[인커전 — 해 질 녘 기와지붕]
- 관람객은 비탈진 기와지붕 위를 걷는다(좌우 9.8m, 앞뒤 12m). 뒤에는 용마루, 그 너머로 한옥 마을과 산.
- 발아래: 불 켜진 서울. 가운데 남산과 탑, 그 너머 한강, 왼쪽 강 건너에 롯데월드타워. 앞은 낮고 양옆은 높다.
- 머리 위: 똑같은 서울이 거꾸로. 앞을 보는 축으로 반 바퀴 돌린 것이라 롯데월드타워는 오른쪽에 매달린다.
- 색: 그늘은 청록, 빛은 주황. 두 도시 사이는 청회색 안개, 가운데에 가는 주황 지평선. 충돌 뒤에는 금빛.
- 로켓은 연기 꼬리를 길게 남기고, 연기는 두 도시 사이의 밝은 틈 쪽이 밝다. 폭발은 둘레의 건물을 비춘다.
- 충돌: 위아래 버섯구름이 가운데서 만나고, 얇은 빛의 고리가 번지고, 금빛 구름바다가 도시를 덮는다. 높은 건물만 구름 위로 남는다.
- 소리는 모두 합성: 먼 폭발의 낮은 울림, 솟는 로켓과 스치는 전투기의 바람, 닿는 순간의 큰 울림.
```

## 코드에서 지킬 것
- 시간에 따른 값은 `walk.ts` `momentAt(t)` 한 곳. 머리 위 도시의 높이는 `DESCENT` 표. `TOUCH`(64초)의 높이는 두 탑의 끝이 맞닿는 값이라, 남산이나 탑의 높이(`city.ts` `NAMSAN`)를 바꾸면 같이 고친다(시험이 잡는다).
- 땅은 `city.ts`(남산·한강·거리의 방향·관람객의 언덕·지을 수 있는 높이 `ceiling`), 건물은 `skyline.ts`, 로켓·폭발·전투기는 `volley.ts`. 셋 다 three.js 없이 돌아가고 시험이 있다.
- **두 도시는 같은 자료다.** 셰이더의 `uSide`(0 아래, 1 위)와 `place()`가 자리만 바꾼다. 위에만 서는 건물은 `above`, 아래 언덕의 나무는 `below`.
- **남산과 롯데월드타워로 트인 길에는 높은 건물을 두지 않는다**(`ceiling`).
- 건물의 겉 `SKIN` 숫자는 `cityShaders.ts` `houseFragment`와 짝이다. 멀리 있는 창은 `sparks()`가 몇 칸씩 묶어 하나의 불빛으로 남긴다.
- 로켓의 길 셈은 `volley.ts`의 `Shot`과 `warShaders.ts` `PATH`에 같이 있다 — 한쪽만 고치지 않는다.
- 지붕이 비탈이라 관람객 대신 `world` 그룹을 내린다. 셰이더는 `cameraPosition` 대신 `uEye`를 쓴다.
- 칠하는 셰이더는 `INK`(화면 색 `give`·`beam` 포함), 자리만 셈하는 셰이더는 `BASE`를 쓴다(`gl_FragCoord`는 앞의 것에서만 된다).
- 부딪히는 순간 멈칫하지 않게 셰이더를 들어올 때 모두 준비한다(`compileAsync`).
- 화면 확인: `?still=1` → `window.incursionRoom.jump(초)/look(x,z,yaw,pitch)/step(초, 그리기)`.
