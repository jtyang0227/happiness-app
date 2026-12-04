# DESIGN_PROMPT — 빛 예보(G) + 색 사냥(H)

> 2026-12-04. 시안 캔버스 https://claude.ai/artifact/6bxuj1disrLcd11f4GR66p 의 G·H를 사용자가 골랐다
> (기획 `planning/PLANNING_outing-flow-after-login.md`). 둘 다 출사 모임 상세(`GatheringDetailPage`)에 카드로 들어간다.
> 디자인 기준: Cosmos 모노크롬(`DESIGN_PROMPT_cosmos-monochrome.md`) — 검정 알약 CTA, 흰 카드, `COLORS.fill` 옅은 면.

## G. 빛 예보 (`components/gathering/LightForecast.tsx`, `utils/sunlight.ts`)
- **왜**: 사진가에게 제일 중요한 건 "몇 시의 빛". 다른 모임 앱에는 없다.
- 계산: 모임 장소 글자 → 시·도(`outingRegion`) → 대표 좌표, 모임 날짜로 해 높이·방위(NOAA 간이식). 서버·외부 API 없음.
- 화면: 하늘 그림(해 경로 점선, 지평선, 동·남·서) + 시각 칩(모임 시작~끝 30분/1시간 간격, 그 사이 해 뜸·해 짐·골든아워 경계 칩 — 기본 선택은 첫 사건) + 팁 상자(빛 단계별 촬영 팁, 해 방향·높이·그림자 길이).
- 하늘 색은 빛 상태: 밤·푸른 시간 = 검정, 해 뜸·골든아워 = 따뜻한 회백(#F3EDE6, 이 카드 전용), 낮 = `fill`.
- 넓은 화면은 그림 460px 가운데, 양옆은 같은 하늘·땅으로 채움. `prefers-reduced-motion`이면 해 이동 애니메이션 없음.
- 숨김: 공연·전시 모임, 끝난 출사, 장소에서 시·도를 못 찾을 때.

## H. 색 사냥 (`components/gathering/ColorHuntCard.tsx`, `utils/colorHunt.ts`)
- **왜**: 출사 → 사진 올리기 → 작업으로 이어지는 흐름(끊긴 곳 7·8)을 작은 게임으로.
- 모임장(또는 관리자)이 색 3~5개를 고른다(묶음 3종: 겨울 바다·도시 야경·숲·공원, 색 입력 + 이름 12자). 끄기는 확인 후.
- 출사 중·후: 서버가 준 최근 사진 40장의 대표 색(40×40 캔버스, k-means 6)을 브라우저에서 뽑아 색마다 가장 가까운 사진을 배정(한 사진은 먼저 한 색에만), 일치 80% 이상이면 칸이 그 사진으로 채워지고 "이름 · 일치 n%". 진행 막대, 다 채우면 "팔레트 완성 → 작업으로 만들기"(`/series?new=1&title=`).
- 출사 전: 색 견본 + "출사 날 찾아 주세요". 색이 없고 모임장이 아니면 카드 없음.
- 다른 출처 이미지라 캔버스로 못 읽는 사진은 건너뛴다(저장소 CORS 허용 전제).

## API
- `GET /api/gatherings/{id}/color-hunt`(공개) → `{colors, status, photos}` (photos는 ONGOING·ENDED이고 색이 있을 때만)
- `PUT /api/gatherings/{id}/color-hunt` `{colors}` — 만든 사람·관리자, 출사 모임만, 끝난 출사 400, 3~5개·`#RRGGBB`·중복·이름 검사, `[]` = 끄기
- 저장: `gatherings.color_palette` TEXT(JSON) — 마이그레이션 `20261204000000_gathering_color_palette`, **운영 반영 전 사용자 확인**.
