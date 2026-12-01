# DESIGN_PROMPT — 쉬운 사진 등록 (시안 A: 한 화면 시트)

> 기획: `DESIGN_PROMPTS/planning/PLANNING_easy-photo-upload.md` (2026-12-01, 사용자가 시안 A 선택)
> 시각 시안: https://claude.ai/artifact/SXkTNSLj9axk9vDkqQZUpR (비공개)
> 색·글꼴: `DESIGN_PROMPT_cosmos-monochrome.md` (검정 알약 CTA, 흰 페이지, 옅은 면 `COLORS.fill`)

## claude.ai 아티팩트용 프롬프트

```
[시스템 컨텍스트]
앱 이름: Happiness — 포트폴리오 사진 갤러리 앱
기술 스택: React 18 SPA, React Router v6, inline style (CSS-in-JS 없음)
아이콘: 이모지 또는 유니코드 기호 사용 (외부 아이콘 라이브러리 없음)

현재 컬러 시스템 (Cosmos 모노크롬, 2026-11-29~):
  primary:       '#111111'   (검정 알약 CTA)
  primaryDark:   '#000000'
  bg:            '#FFFFFF'
  fill:          '#F5F5F5'   (칩·입력·옅은 면)
  surface:       '#ffffff'
  border:        '#EBEBEB'
  text:          '#111111'
  textSecondary: '#555555'
  textMuted:     '#8A8A8A'
  danger:        '#F04452'
  success:       '#00C471'   successText '#007A45' (연녹 배경 위 글자)
  darkBg:        '#0A0A0A'   (에디터)
글꼴: Pretendard Variable

규칙:
- export default 함수형 컴포넌트 1개만 반환
- style은 inline object 사용
- 외부 라이브러리 import 없음 (react, react-router-dom만 허용)
- 한국어 UI 텍스트
- backdrop-filter/blur, 컬러 그림자, 그라디언트 금지 — 플랫 서페이스만
- 그림자는 중립 회색(rgba(0,0,0,0.04~0.12))만

[화면] 사진 올리기 (/photo/new) — 모바일 390px 우선, 데스크탑 최대 폭 720px 가운데

상태 1 — 고르기(빈 화면)
- 제목 "사진 올리기", 한 줄 설명 "고르고, 확인하고, 올리면 끝. 보정은 원할 때만."
- 첫 방문만: 안내 카드(옅은 면 #F5F5F5, 1 사진 고르기 → 2 확인 → 3 올리기, [알겠어요])
- 큰 선택 영역(점선 테두리, 높이 220, 가운데 "＋" 원 + "사진 고르기" + "끌어 놓거나 붙여넣어도 돼요")
  — 누르면 파일 선택(여러 장), 끌어 놓기 시 테두리 검정 실선
- 아래 작은 글씨 "JPG·PNG·WEBP·GIF, 한 장 50MB까지, 한 번에 30장"

상태 2 — 올릴 준비(카드 목록)
- 위: "n장 골랐어요" + [＋ 더 고르기](secondary sm)
- 공통 정보 카드: 장르 칩 가로 스크롤(선택, 라벨 "장르 · 선택 · 나중에 바꿔도 돼요"),
  2장 이상일 때만 "작업으로 묶기" 접힘 줄(기본 꺼짐, 펼치면 스위치 + 작업 이름 입력 + 설명
  "여러 장을 한 작업으로 묶으면 포트폴리오에 함께 보여요. 초안으로 만들어져요.")
- 사진 카드(가로형): 왼쪽 정사각 썸네일 72px(radius 10), 오른쪽 제목 입력(값이 비면 placeholder
  "자동 · 올린 날짜로 정해요", 파일 이름에서 채운 값이면 "자동" 작은 칩), 아래 텍스트 버튼
  "보정하기" · "빼기", 상태 줄(올리는 중 진행 막대 / ✓ 올렸어요(successText) / 실패 사유(danger) + [다시 시도])
- 하단 고정 바(흰 배경 + 위 테두리): 검정 알약 큰 버튼 "n장 올리기" (올리는 중 "올리는 중 3/10")
  모바일에선 하단 탭 위에 붙는다

상태 3 — 완료
- 가운데 ✓ 원(검정), "n장을 올렸어요", 썸네일 최대 6장 격자
- 버튼: [올린 사진 보기](primary) [포트폴리오에서 보기](secondary)
  [작업으로 묶기] [스팟 붙이기](1장일 때) [더 올리기](ghost)
- 첫 완료만: 옅은 면 팁 "다음엔 작업 노트를 써 보세요 — 어떤 촬영이었는지 쓰면 문의가 늘어요"

보정하기 — 기존 다크 에디터를 전체 화면으로 덮고, 오른쪽 아래 버튼만 "적용하고 돌아가기",
왼쪽 위 "← 취소". 탭 이름은 자르기·회전 / 보정 / 필터 / 오버레이.

상호작용 상태: 모든 버튼 hover(배경 한 단계 진하게)·focus-visible(2px 검정 링)·active(scale 0.98)·disabled(opacity 0.4)
접근성: 진행률·오류는 aria-live="polite" 영역에도 읽어 준다, 선택 영역은 버튼(키보드 Enter/Space)
```

## 상태 정리

| 상태 | 화면 | 다음 |
|---|---|---|
| 비어 있음 | 선택 영역 + 첫 방문 안내 | 고르기·끌어 놓기·붙여넣기 → 준비 |
| 준비 | 공통 정보 + 카드 + 하단 "n장 올리기" | 올리기 → 올리는 중 |
| 올리는 중 | 카드마다 진행 막대, 버튼 비활성 | 모두 성공 → 완료 / 일부 실패 → 준비(실패 카드에 다시 시도) |
| 완료 | ✓ + 다음 할 일 버튼 | 더 올리기 → 비어 있음 |

## 구현 메모
- 서버 `POST /photos/quick`(사진 1장 = 요청 1번, 비율·색 분위기·썸네일 서버 계산). 동시에 2장.
- 브라우저에서 긴 변 2048로 먼저 줄인다(`shrinkForUpload`) — EXIF 방향은 createImageBitmap이 반영.
- 기억: `upload_guide_seen`, `upload_first_done`, `upload_last_genre` (localStorage, try/catch).
- 이탈: 올리지 않은 사진이 있으면 브라우저 닫기·새로고침 시 확인(beforeunload).
