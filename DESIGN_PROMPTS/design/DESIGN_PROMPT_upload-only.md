# DESIGN_PROMPT — 사진 등록 = 업로드만 (v3)

기획: `DESIGN_PROMPTS/planning/PLANNING_upload-only.md`. v2 `DESIGN_PROMPT_quick-upload-v2.md`에서 단계만 뺀다.

[시스템 컨텍스트]
앱 이름: Happiness — 포트폴리오 사진 갤러리 앱
기술 스택: React 18 SPA, React Router v6, inline style (CSS-in-JS 없음)
아이콘: 이모지 또는 유니코드 기호 사용 (외부 아이콘 라이브러리 없음)
현재 컬러: Cosmos 모노크롬 — primary #111111, bg #FFFFFF, fill #F5F5F5, text #191F28, textSecondary #4E5968, border #E5E8EB
규칙: export default 함수형 컴포넌트 1개, inline style, 한국어 UI, 블러·그라디언트 금지, 회색 그림자만

## 요청
1. ＋ 버튼 → 안내 시트 없이 바로 시스템 사진 선택 창. 화면 전환·입력 칸 없음.
2. 고른 뒤 화면 아래 검정 알림 카드(진행 막대·"n/m장") → 완료 시 "올린 사진 보기 / 작업으로 묶기 / 되돌리기".
3. 모바일 앱 ＋ 탭 빈 화면: 제목 "사진 올리기", 한 줄 "고르면 바로 올라가요. 입력할 칸은 없어요.", 아래 검정 알약 "사진 고르기" + 회색 글자 "카메라로 찍기". 번호 안내 목록 없음.
4. 모바일 "사진 수정": 상단 미리보기(바꾸기 버튼 없음, 아래 작은 회색 글 "사진 자체는 바꿀 수 없어요. 다른 사진은 새로 올려 주세요."), 제목·설명·무드, 저장/취소.
상태: 버튼 hover 0.88 불투명, active scale(0.97), focus-visible 2px 외곽선.
