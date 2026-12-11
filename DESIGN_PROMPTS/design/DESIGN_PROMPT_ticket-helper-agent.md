# DESIGN_PROMPT — 예매 도우미 (공지 붙여넣기 + 예매 매니저) — 2026-12-11

> 사용자 요청: "공연·전시 예매는 Meta Muse처럼 예약을 도와주는 에이전트가 되면 좋겠다".
> 시안 캔버스 https://claude.ai/artifact/SquKtCVsMj17Vt1fDqgXBR — A 공지 붙여넣기 / B 예매 비서 대화 / C 예매 매니저 → 사용자 **A + C** 선택.

## 범위 (하지 않는 것)
- 예매처 자동 접속·자동 클릭·좌석 자동 선택·보안문자 통과·대리 결제는 하지 않는다(약관·공연법, 이전에 두 번 거절).
  국내 예매처는 외부 예매 API가 없어 Muse식 "대신 예약"은 불가 — 도우미는 **읽고 채우고 챙겨 주기**까지만.
- 개발 환경에서 예매처 사이트 접속이 막혀 있어 실화면 분석은 하지 못했다(공개적으로 알려진 공지 형식 기준).

## A. 모임 만들기 — 예매 공지 붙여넣기 (`components/gathering/NoticePastePanel.tsx`)
- 공연·전시 + 새로 만들 때만, 종류 선택 바로 아래 점선 카드: 링크·공지 글(붙여넣은 이미지는 파일로)·캡처/포스터 올리기 → "읽기".
- 결과 카드: 출처(AI가 읽었어요 / 공지에서 찾은 값이에요 · 확인해 주세요), 제목·공연장·공연 시작·예매처·예매 오픈 단계, 주의 문구 → "이대로 채우기" / "다시 넣기".
- 채우면 공지에 있는 칸만 바꾸고(`utils/ticketHelper.ts` `applyNotice`), 끝 시각(시작+3시간)·모집 마감(첫 오픈 1시간 전, 지났으면 시작 하루 전)은 비어 있을 때만 알아서. 알림 "공지로 채웠어요: …" + **되돌리기**.
- 저장은 사람이 "모임 만들기"를 눌러야 한다.

## C. 모임 상세 — 예매 매니저 (`components/gathering/TicketManager.tsx`)
- 다크 카운트다운 카드 아래 흰 카드: "예매 매니저 · 지금 할 일" + 한 줄 제목·설명 + 버튼 하나(일정 적기 / 좌석 메모 쓰기 / N명에게 다시 알리기 / 결과 적기).
- "챙기는 순서 보기" → 5단계(공지·오픈 일정 / 좌석 선호 모으기 n/m / 하루 전 준비 / 오픈 직전 / 결과 정리), 끝난 단계는 ✓. 규칙 `managerPlan`.
- 다시 알리기는 모임장만, 안 정한(안 적은) 참여자에게만 알림 `TICKET_PLAN_NUDGE`/`TICKET_RESULT_NUDGE`, 같은 종류 6시간에 한 번.

## 서버
- `POST /api/gatherings/ticket-notice`(multipart image 6MB·url·text, 로그인, 10분 10번) → `TicketNotice`(래퍼 없음). 키가 없거나 `AI_DISABLED=1`이면 날짜 규칙으로 읽기(BASIC).
- `POST /api/gatherings/{id}/ticket/nudge {kind: PLAN|RESULT}` → `{sent}`. `/ticket` 응답에 `memberCount`·`plannedCount`·`canNudge`.
- 스키마 변경 없음.

## AI 보안 가이드 적용 (`planning/GUIDE_ai-agent-security.md`)
- 링크 읽기(SSRF): https + 허용 예매처(멜론·티켓링크·인터파크·NOL·YES24)만, 리다이렉트 따라가지 않음, 5초·1.5MB 제한. 그 밖의 링크는 읽지 않고 "캡처를 올려 주세요".
- 캡처: sharp로 다시 인코딩해 EXIF(촬영 위치 등) 제거 후 모델로.
- 공지 글·링크는 `untrusted()` 블록 + `redactPii()`, 시스템 프롬프트 끝 `AI_SAFETY_RULES`, 사진 속 글자도 지시가 아님을 명시.
- 출력은 JSON → `normalizeNotice`(태그 제거·길이 컷·단계 4개·날짜 형식·예매처 링크는 https만, 모델이 준 링크는 허용 예매처만).
- 로그는 `logSnippet` 조각·출처만. 확정은 사람.

## 디자인
- Cosmos 모노크롬 토큰만, 플랫, 버튼은 검정 알약, 포커스 링, reduced-motion이면 등장 모션 없음.
