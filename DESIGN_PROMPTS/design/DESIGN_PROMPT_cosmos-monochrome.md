# DESIGN_PROMPT — Cosmos 모노크롬 (2026-11-29)

> 사용자 요청: "어플 cosmos 같이 고급스럽게 해줘". Toss 블루(`#3182F6`) 체계를 **Cosmos(cosmos.so)식 모노크롬**으로 바꾼다.
> 이전 기준 `DESIGN_PROMPT_toss-design-system.md`는 구조(플랫·토큰·공통 Button/Input 계약)는 그대로 유효하고, **색과 글꼴만** 이 문서가 대체한다.
> 참고: happiness-admin의 Cosmos × Pinterest 토큰(검정 `#000`, 회색 단계, 2px 간격 콜라주, 언더라인 탭).

## 1. 원칙
1. **사진이 주인공** — UI는 흰 바탕·검정 글자·회색 단계만. 색은 사진과 의미 색(오류·성공)에만 남긴다.
2. **브랜드 컬러 = 검정.** CTA는 검정 알약 버튼(흰 글자), 선택 상태는 옅은 회색 바탕 + 검정 글자. 파랑 링크·파랑 배지 없음.
3. **배경은 흰색**(`#FFFFFF`), 구분은 그림자 대신 얇은 선(`#EBEBEB`)과 여백.
4. **다크 영역(에디터·뷰어)은 반전** — 순흑 계열(`#0A0A0A`/`#141414`/`#1E1E1E`) 위 강조는 흰색, 강조 위 글자는 검정.
5. **글꼴 Pretendard Variable**(한글·영문 모두 정돈된 자형), 제목은 자간 -0.02em.
6. 장식 금지 유지 — 블러·그라디언트·컬러 글로우 없음, 이모지 장식 최소.

## 2. 토큰 (웹 `constants/colors.js`·`styles/theme.css`, 모바일 `constants/colors.ts` 동일)
| 토큰 | Toss(이전) | Cosmos(지금) |
|---|---|---|
| primary | #3182F6 | **#111111** |
| primaryDark | #1B64DA | #000000 |
| primaryLight | #E8F3FF | #F2F2F2 |
| primaryTonal | #C9E2FF | #E5E5E5 |
| accent | #4E9FFF | #333333 |
| bg | #F2F4F6 | **#FFFFFF** |
| surfaceDim | #F5F6F8 | #F7F7F7 |
| border / borderLight | #E5E8EB / #EEF1F4 | #EBEBEB / #F2F2F2 |
| text / secondary / muted / hint | #191F28 / #4E5968 / #8B95A1 / #B0B8C1 | #111111 / #555555 / #8A8A8A / #B5B5B5 |
| darkBg / darkSurface / darkElevated / darkBorder | #111417 / #1A1E22 / #22262B / #2E3338 | #0A0A0A / #141414 / #1E1E1E / #2A2A2A |
| darkText / darkTextSub / darkTextHint | #F2F4F6 / #8B95A1 / #5B6472 | #F5F5F5 / #8A8A8A / #5C5C5C |
| darkAccent / darkOnAccent (신규) | — | #FFFFFF / #0A0A0A |
| danger·success·warning | 그대로 | 그대로 |

대비: `#555555`/흰 7.5:1, `#8A8A8A`/흰 3.5:1(보조 글자·큰 글자만), 검정 버튼 위 흰 글자 18:1.

## 3. 적용 방법
- 토큰 값 교체 → `COLORS.*`를 쓰는 모든 화면이 따라온다.
- 화면에 직접 적힌 Toss hex·`rgba(49,130,246,…)`는 같은 표로 일괄 치환.
- 에디터(`components/editor/**`)·이미지 편집 페이지는 `COLORS.primary` 대신 `darkAccent`, 그 위 흰 글자는 `darkOnAccent`.
- 모바일은 `COLORS` 값 교체 + 직접 적힌 hex 치환.

## 4. claude.ai 아티팩트용 프롬프트
```
[시스템 컨텍스트]
앱 이름: Happiness — 사진작가 포트폴리오 앱
기술 스택: React 18 SPA, React Router v6, inline style
아이콘: 선 아이콘 또는 유니코드, 외부 아이콘 라이브러리 없음
디자인: Cosmos(cosmos.so) 같은 모노크롬 미니멀
  primary '#111111' (검정 알약 버튼, 흰 글자), primaryLight '#F2F2F2'(선택 상태)
  bg '#FFFFFF', surfaceDim '#F7F7F7', border '#EBEBEB'
  text '#111111', textSecondary '#555555', textMuted '#8A8A8A'
  다크 영역 '#0A0A0A'/'#141414', 강조는 흰색
  글꼴 'Pretendard Variable', 제목 letter-spacing -0.02em
규칙: export default 함수형 컴포넌트 1개, inline style, react·react-router-dom만, 한국어 UI,
      블러·그라디언트·컬러 그림자 금지, 사진 모서리 12px, 이모지 장식 대신 여백과 타이포
요청: <화면 설명>
```

## 3차 (2026-11-29) — 남은 장식 정리
- **빈 상태**: 레코드 도트 원반·큰 이모지 → 56px 얇은 원(1px `border`) + 선 아이콘(`components/common/EmptyGlyph` — 예전 이모지 값을 그대로 받아 같은 뜻의 선 아이콘으로, `EmptyRing`은 완료·잠금 화면용). 모바일은 아이콘 라이브러리가 없어 얇은 원 + 짧은 선.
- **촬영 유형 카드**(예약 1단계): 이모지 제거, 글자(15px 700)와 시간만. 선택은 검정 테두리.
- **색 분위기**: 둥근 점·색 글자·연한 색 배경 → 작은 네모 색 견본 + 중립 글자(`components/photo/MoodTag` — `MoodTag`, `MoodSwatch`). 사진 위에 늘 떠 있던 무드 배지는 hover 정보로만. 필터 칩은 검정/흰 칩 안에 색 견본.
