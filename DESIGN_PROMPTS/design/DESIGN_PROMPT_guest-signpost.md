# DESIGN_PROMPT — 로그인 전 둘러보기 "갈림길 표지판" (2026-12-03)

기획: `DESIGN_PROMPTS/planning/PLANNING_guest-explore-hero.md` · 시안 캔버스 https://claude.ai/artifact/XT3Bv8dqw4QasXmu6KuEc2 (사용자 선택: B)

```
[시스템 컨텍스트]
앱 이름: Happiness — 포트폴리오 사진 갤러리 앱
기술 스택: React 18 SPA(Next.js 정적 내보내기 + React Router v6), inline style (CSS-in-JS 없음)
아이콘: 글자 또는 인라인 선 SVG (외부 아이콘 라이브러리 없음)
컬러(Cosmos 모노크롬): primary '#111111', bg '#FFFFFF', fill '#F5F5F5', border '#EBEBEB',
  text '#111111', textSecondary '#555555'
규칙: export default 함수형 컴포넌트 1개, 외부 라이브러리 import 없음, 한국어 UI,
  blur·그라디언트·컬러 그림자 금지, 그림자는 rgba(0,0,0,0.04~0.12)만

[요청]
/explore 맨 위(비로그인일 때만)에 놓일 "갈림길 표지판" 섹션.
- 제목 "사진 들고 어디로 갈까요?" (26~32px, 800)
- 가운데 세로 기둥(8px 회색 막대) 양옆으로 화살표 모양 표지판 3개가 번갈아 붙는다.
  1) 찍으러 가기 — "모집 중인 출사 모임 n개" → /gatherings
  2) 찍어줄 사람 찾기 — "지금 예약 받는 작가 n명" → /explore?tab=works
  3) 내 사진 보여주기 — "1분이면 포트폴리오 주소가 생겨요" → /signup
  숫자가 0이거나 못 불러오면 숫자 없는 문장으로 바꾼다.
- 표지판은 <button>, 고른 것은 검정 면·흰 글자, 살짝 더 기울고 바깥으로 6px 밀린다(스프링 느낌 cubic-bezier).
- 아래(데스크탑은 오른쪽) 미리보기 카드: 작은 설명 + 사진 3장 부채꼴(-3°, 0°, 3°) + 검정 버튼 "… →".
  사진이 하나도 없으면 사진 줄을 숨긴다. 고를 때마다 사진이 아래에서 올라오는 등장(0.35s, 50ms 차이).
- 모바일 첫 줄: "Happiness" + 로그인 알약(모바일엔 상단 헤더가 없다). 데스크탑은 헤더에 있으므로 숨김.
- prefers-reduced-motion이면 기울기 변화·등장 없이 바로 바뀐다. 터치 44px 이상, 가로 넘침 없음(390px).
```
