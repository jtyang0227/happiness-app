# DESIGN_PROMPT — 둘러보기 섹션 막대 + 전시 섹션 (2026-12-23)

기획: `planning/PLANNING_explore-section-modes.md`. 사용자가 "기획안 프롬프트 작성해서 바로 진행"을 요청해 시안 비교 없이 한 방향으로 만들었다(운영 배포 전 결과 화면으로 확인).

```
[시스템 컨텍스트]
앱 이름: Happiness — 포트폴리오 사진 갤러리 앱
기술 스택: React 18 SPA, React Router, inline style (CSS-in-JS 없음)
아이콘: 외부 아이콘 라이브러리 없음

현재 컬러 시스템 (Cosmos 모노크롬, 2026-11-29~):
  primary: '#111111'  bg: '#FFFFFF'  fill: '#F5F5F5'  border: constants/colors.ts
  text / textSecondary: constants/colors.ts 토큰
  darkBg: '#0A0A0A'  darkText: '#F5F5F5'  darkAccent: '#FFFFFF'  darkOnAccent: '#0A0A0A'

규칙:
- export default 함수형 컴포넌트 1개, style은 inline object, 한국어 UI
- backdrop-filter/blur, 색 띠·강조선·배지·그라디언트 장식 금지 — 플랫 서페이스
- 그림자는 중립 회색만

[만들 화면]
1. /explore 맨 위 섹션 막대: 세그먼트 4칸(비로그인 "출사 · 전시 · 사진 · 작업", 회원은 첫 칸 "홈"). 최대 420px, 휴대폰은 화면 폭.
2. 전시 섹션:
   - 걸어서 보는 방 한 칸: 어두운 면(darkBg) 위 왼쪽 큰 장면 그림 + 오른쪽 제목 "솟는 물", 두 줄 설명, 흰 알약 버튼 "입장하기". 휴대폰은 그림 위·글 아래.
   - "작가 전시": 4:5 표지 + 제목 + "작가, 유형, 사진 n장" 한 줄. PC 3열, 휴대폰 2열. 불러오는 중(회색 칸 3개)·실패(다시 불러오기)·빈 상태 문구.
3. /exhibitions/spring-water: 전체 화면 어두운 방. 들어가기 전 왼쪽 아래에 큰 제목, 설명, "들어가기"(흰 알약), "전시 목록으로".
   들어간 뒤 아래 줄: 왼쪽 "나가기", 오른쪽 "자동 관람 멈추기" "소리 끄기" — 글자만, 터치 44px.
```

## 구현 메모
- 섹션 막대는 공통 `SegmentedControl`(라디오 묶음 — ←/→로 이동). 값은 주소에만.
- 비로그인 휴대폰의 "Happiness / 로그인" 줄은 `GuestInvite` 안에서 `ExplorePage`로 올렸다(모든 섹션에서 보이게).
- 휴대폰 390×664에서 출사 섹션의 "이 초대장으로 모임 열기"가 첫 화면에 보이는지 확인했다.
