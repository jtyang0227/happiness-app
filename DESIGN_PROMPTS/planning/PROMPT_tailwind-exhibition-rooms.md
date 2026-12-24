# 구현 프롬프트 — Tailwind 전시방 두 곳 (pnpm · Turborepo 작업 공간)

2026-12-24 · 브랜치 `claude/tailwind-exhibition-rooms` · 운영 반영 없음(미리보기까지)

## 0. 한 줄

지금 있는 전시방 일곱 곳은 그대로 두고, 새 방 두 곳을 `exhibitions/` 라는 따로 묶인 작업 공간(pnpm + Turborepo)에 만든다.
새 방은 3D 엔진이 아니라 **화면 글자·배치·조작 단추가 곧 작품인 방**이라서 Tailwind CSS가 실제로 일을 한다.

## 1. 확인한 것 (코드와 조사)

- 해피니스 저장소에는 루트 `package.json`이 없다. 앱마다 npm으로 따로 설치하고, 공통 패키지는 `packages/api-contract` 하나뿐이다.
- 운영 웹 `apps/web`은 Next.js 16 + **inline style만** 쓰는 규칙이다(외부 UI 라이브러리 금지). 전시방 일곱 곳은 `apps/web/src/exhibitions/`에 three.js로 들어 있다.
- 그래서 `apps/web`에 Tailwind를 넣으면 저장소 규칙과 부딪히고, 저장소 전체를 pnpm으로 바꾸면 Vercel·Render 배포 설정까지 건드린다. **새 방만 별도 작업 공간에서 시작**하는 것이 안전하다.
- 디스트릭트 프론트엔드 공고가 적은 기술: TypeScript · React · Next.js(App Router) · SWR · Tailwind CSS · pnpm · Turborepo. 이 작업 공간은 SWR만 빼고 같은 조합이다(SWR은 다른 스레드에서 해피니스에 적용 중).
- 해피니스 웹의 "빛 예보" 계산식(`apps/web/src/utils/sunlight.ts`)은 그대로 공통 패키지로 옮겨 다시 쓴다.

## 2. 참고한 작품 (형식과 분위기만 — 그대로 따라 만들지 않는다)

| 작품 | 무엇을 참고하나 | 가져오지 않는 것 | 출처 |
|---|---|---|---|
| a'strict, Starry Beach (2020, 국제갤러리) | 어두운 방, 벽과 바닥에 같은 화면이 비침, 3분짜리 짧은 반복 | 파도 영상·소리·거울 방 구성 | [코리아중앙데일리](https://www.koreajoongangdaily.com/lifestyle/starry-beach-immerses-its-audience-in-another-world/10414345) |
| teamLab, The Infinite Crystal Universe | 빛의 점이 모여 공간이 됨, 관람객이 고른 것이 작품의 일부가 됨 | LED 조형·스마트폰 연동·작품 요소 | [teamLab](https://www.teamlab.art/ko/ew/infinite_crystaluniverse_beijing) |
| Ryoji Ikeda, data.gram [n°5] · data-verse | 화면 아홉 개가 같은 박자로 움직이고 화면마다 "목소리"가 하나, 자료를 숫자·기호·도형으로 보여 줌 | 그의 자료·영상·소리, 번쩍이는 섬광 | [Amos Rex 전시 안내](https://amosrex.fi/en/gallery-guide/ryoji-ikeda/) |

조사했지만 쓰지 않은 작품: d'strict, WAVE(2020, 코엑스 — [코리아헤럴드](https://www.koreaherald.com/article/2320873)). 화면을 깊이 있는 그릇처럼 보이게 하는 발상인데, 하늘을 실제 자리대로 두는 방과 맞지 않아 뺐다.

앞서 조사해 둔 자료도 같이 봤다: 아르떼뮤지엄(관람 형식), teamLab Planets, 動き出す浮世絵展(`/mnt/project-files/sumgol/`), 디스트릭트 조사(`job-agent/dstrict/`).

## 3. 두 방

### 방 A — 별 헤는 밤 (`/rooms/star-night`)

- **한 줄:** 윤동주가 「별 헤는 밤」을 쓴 1941년 11월 5일 밤의 서울 하늘을 실제 별 자료로 띄우고, 관람객이 별을 하나씩 세면 그 별 옆에 시의 낱말이 놓인다.
- **내용물은 모두 새로 만들거나 공개된 것:** 시(윤동주 1917~1945, 저작권 보호 기간 끝남), 별 위치·밝기(Hipparcos·예일 밝은 별 목록·Gaia에서 온 5.0등급까지 1,630개, 그날 좌표로 환산), 달과 행성 자리(js-ephemeris-lite로 미리 계산), 해·별 계산은 직접 짠 식. 시 구절은 현대 표기로 실은 글 두 곳과 대조했다([1](https://brunch.co.kr/@poesy/648), [2](https://brunch.co.kr/@habincoco/4)). 1948년 초판 표기는 확인하지 못했다.
- **흐름:** 들어가면 어두운 하늘 → 별을 누르면(키보드는 화살표로 둘러보고 Enter) "별 하나에 추억과 / 사랑과 / 쓸쓸함과 / 동경과 / 시와 / 어머니"가 차례로 붙는다 → 3분 동안 밤 9시에서 아침 6시 50분까지 하늘이 돌고 → 동이 트면 낱말이 흐려지며 "이제 다 못 헤는 것은 쉬이 아침이 오는 까닭이요" → 다시 밤.
- **Tailwind가 하는 일:** 작품 설명판(제목·지은이·해·재료), 별 옆 낱말(절대 위치 글자), 지금 시각·보는 방향 표시, 조작 단추 줄, 들어갈 때 안내, 390px·1280px 배치, 키보드 초점 표시, 움직임 줄이기 설정 대응.
- **Tailwind가 하지 않는 일:** 별 수백 개를 매 장면 그리는 것은 canvas(2D). 밝기·깜빡임·바닥 비침도 canvas.

### 방 B — 빛의 시간표 (`/rooms/light-table`)

- **한 줄:** 화면 아홉 개가 오늘의 해 하나를 저마다 다르게 읽는다. 시각 · 높이 · 방위 · 그림자 · 하루 곡선 · 다음 빛까지 · 시간표 · 한 해의 낮 · 지금의 빛.
- **자료:** 지금 이 순간, 고른 지역(서울·부산·제주 등 8곳)의 해 위치. 해피니스 "빛 예보"와 같은 식.
- **흐름:** "지금"은 1초마다, "하루 돌려 보기"는 96초에 하루가 지나간다. 시계 기준이라 화면 여러 대를 나란히 두어도 서버 없이 같은 박자로 움직인다.
- **Tailwind가 하는 일:** 전부. canvas·three.js 없이 격자·큰 숫자·막대 96개·줄무늬 365개·색 면 하나.
- **지키는 것:** 번쩍이는 섬광 없음(1초에 3번 넘게 깜빡이는 것 금지), 색은 "지금의 빛" 화면 하나에만.

## 4. 구조

```
exhibitions/                      pnpm 작업 공간 + Turborepo
├─ pnpm-workspace.yaml            패키지 목록 + catalog(버전은 여기 한 곳)
├─ turbo.json                     build · typecheck · test 의 차례와 캐시
├─ apps/hall                      Next.js 16 App Router + Tailwind 4 — 전시 목록 / 방 두 곳 / 만든 방법
└─ packages/
   ├─ config                      Tailwind 색·글꼴 토큰(theme.css), tsconfig
   ├─ sky                         해·별 계산과 별 자료 (두 방이 같이 씀, 시험 있음)
   ├─ ui                          방 틀·설명판·단추·숫자판 (Tailwind)
   ├─ room-star-night             방 A
   └─ room-light-table            방 B
```

- **왜 방마다 패키지인가:** 방 하나를 고치면 Turborepo가 그 방과 그것을 쓰는 앱의 검사만 다시 돌린다. 새 방은 패키지 하나 + 목록 한 줄.
- **왜 pnpm인가:** 작업 공간 안 패키지를 `workspace:*`로 묶고, catalog로 React·Next·Tailwind 버전을 한 곳에서 정한다.
- **배포:** 하지 않는다. 미리보기 화면까지. 해피니스 master·Vercel·Render 설정은 건드리지 않는다.

## 5. 완료 기준

1. `pnpm install --frozen-lockfile` 뒤 `pnpm check`(typecheck · test · build) 통과.
2. 같은 명령을 다시 돌렸을 때 캐시가 맞는지, 방 하나만 고쳤을 때 무엇이 다시 도는지 **실제로 재서** 적는다(재지 않은 숫자는 쓰지 않는다).
3. 해·별 계산 시험: 북극성 높이 ≈ 서울 위도, 하지 한낮 해 높이, 하루 사건의 차례.
4. 두 방 모두 390px·1280px에서 가로 넘침 0, 키보드만으로 조작, 움직임 줄이기 설정에서 멈춘 화면.
5. "만든 방법" 화면에 참고 작품·자료 출처·AI로 만든 부분을 그대로 적는다.

## 결과 (12/24)

- `pnpm check` 통과: 작업 10개, 시험 33개. 가로 넘침은 390·1280·1920px 모두 0.
- 다시 돌리면 10개 모두 캐시에서 나온다. `room-light-table`만 고치면 10개 가운데 4개만 다시 돈다. 숫자는 `exhibitions/README.md`.
- 화면 검사에서 찾아 고친 것: `outline-none`이 키보드 초점 테두리까지 지우던 것, 달무리 둘레의 검은 고리, 넓은 화면에서 시간표 방이 117px 넘치던 것.
- 못 본 것: 실제 휴대폰, 사파리, 그래픽 카드가 있는 기기의 속도, 화면 여러 대를 나란히 둔 모습.

## 6. 하지 않는 것

- 남의 작품 영상·이미지·소리·이름을 쓰지 않는다.
- 기존 전시방 일곱 곳을 옮기지 않는다. 해피니스 `apps/web`에 Tailwind를 넣지 않는다.
- 새 GitHub 저장소·공개 배포는 사용자 승인 뒤에.
- 실기기 속도처럼 이 환경에서 못 잰 것은 "미확인"으로 적는다.
