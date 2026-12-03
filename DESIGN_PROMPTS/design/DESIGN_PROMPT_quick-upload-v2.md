# DESIGN_PROMPT — 사진 올리기 v2 "고르면 끝" (2026-12-03)

기획 `DESIGN_PROMPTS/planning/PLANNING_easy-photo-upload-v2.md`, 시안 https://claude.ai/artifact/YCzcc2tN4GFtyEmaFJu1MJ (사용자 선택: A).

## 흐름
1. 어디서든 ＋(웹 헤더 "＋ 올리기"·하단 원형 ＋, 모바일 앱 ＋ 탭) → **화면 이동 없이 사진첩**.
   처음 한 번만 안내 시트("사진을 고르면 바로 올라가요", 3단계, [사진 고르기] [나중에]).
2. 고른 사진은 그 자리에서 올라간다(동시 2장, 최대 30장). 입력 칸 0개 — 제목·비율·색은 서버 자동.
3. 화면 아래 어두운 알림 카드: 진행률 → "n장을 올렸어요" + [올린 사진 보기] [작업으로 묶기(2장 이상)] [되돌리기(두 번 눌러 확인)] ✕.
   실패는 서버 사유 + [실패한 n장 다시]. 다른 화면으로 옮겨도 계속 올라간다. 웹은 어느 화면이든 끌어 놓기로도.

## 스타일 (Cosmos 모노크롬)
- 알림 카드: 배경 `COLORS.text`(#111), 흰 글자, 반경 20, 회색 그림자만(블러 없음). 주 버튼 흰 알약 + 검정 글자, 보조 버튼 흰 테두리.
- 위치: 모바일 하단 탭 위(`calc(84px + safe-area)`), 데스크톱 오른쪽 아래 380px. 떠 있는 동안 챗봇 버튼은 숨김(같은 자리).
- 보조 글자는 `textSecondary`(textMuted는 AA 미달). 진행 상태는 `aria-live="polite"`, 안내 시트는 `role="dialog"`·Esc 닫기.

## 시스템 컨텍스트 (아티팩트 요청용)
앱 Happiness — 사진작가 포트폴리오. React 18 inline style, 외부 UI 라이브러리 없음, 한국어 UI.
색: primary #111111, bg #FFFFFF, fill #F5F5F5, border #E5E5E5, text #111111, textSecondary #555555, danger #F04452.
블러·그라디언트·컬러 그림자 금지.
