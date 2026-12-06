# DESIGN_PROMPT — 메인 "지금 할 일 하나 + 사진 벽" (2026-12-06, 시안 A)

시안 캔버스: https://claude.ai/artifact/QdY19fqcP9pMZVXq6QZ9rX (A 선택 — B 오늘 브리핑, C 출사 잡지는 보류)

## 왜
로그인 회원의 메인(`/explore`)에 사진이 한 장도 없었다(첫 3걸음·출사 종이·출사 지도·링크 두 줄). 블록이 같은 무게로 쌓여
무엇부터 할지 몰랐고, 출사가 없으면 큰 빈 상자가 보였다.

## 구조 (위→아래)
1. 첫 3걸음 카드 — 새 회원만(기존 `FirstSteps`, 그대로)
2. **지금 할 일** `components/explore/HomeNow.tsx` — 인사 한 줄 + 검정 카드 하나. 우선순위(`utils/homeNow.ts` `pickHomeNow`):
   출사 진행 중·오늘·내일 > 새 문의 > 예약 요청 > 다음 출사(D-n) > (새 회원이면 카드 없음) > 모집 중 출사 > 출사 모임 열기.
   나머지는 칩(새 문의 n · 예약 요청 n · 출사 D-n) + "내 출사 종이·지도" 칩(펼치면 기존 `OutingPaper`·`OutingMap`, `home_outing_open`).
3. **새로 올라온 사진** `components/explore/HomePhotoWall.tsx` — 칩 팔로우(기본)·전체·결 4개(따뜻함·평온함·자연스러움·극적임, 마지막 선택 `home_wall_filter`).
   팔로우 피드가 비면 전체로 바꾸고 한 줄 안내. `column-count` 2/3/4열, `imageRatio`로 자리 먼저 잡기, blur → 선명, 누르면 `PhotoModal`, "사진 더 보기".
4. 사진·작업 둘러보기 링크

## 규칙
Cosmos 모노크롬(검정 카드 `COLORS.primary`, 옅은 면 `COLORS.fill`), inline style, 결 견본은 네모 점. 새 서버 API 없음
(`/gatherings/my`·`/inquiry/inbox/unread-count`·`/booking?status=REQUESTED`·`/gatherings?status=RECRUITING`·`/feed`·`/photos?page=`).
비로그인 표지판(`GuestSignpost`)은 그대로.
