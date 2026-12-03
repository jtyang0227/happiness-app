# 공연·전시 모임 + 티켓 예매 도우미 (2026-12-01)

요청: "티켓 예매 프로그램을 모임에 콘텐츠로 추가" → 시안 3개 중 **B. 공연·전시 모임 종류** 선택(사용자, 2026-12-01),
"티켓마다 앉아서 보는 자리 같은 자리 같이 우선순위" 추가. 시안 캔버스: https://claude.ai/artifact/UxVLuRow7JpqAz7Va2ughe

## 범위 밖 (넣지 않는다)
멜론티켓·티켓링크 등 예매처 접속 자동화, 서버 시각에 맞춘 자동 클릭·좌석 자동 선택, 대기열 우회 — 예매처 약관과
공연법(2024-03 시행, 매크로 예매 금지) 위반. 이 기능은 **사람이 직접 예매하도록 돕는 메모·카운트다운·알림**만 한다.
(사용자의 자동 좌석 선택 프롬프트 요청은 같은 이유로 거절함.)

## 이전 작업과의 관계
`claude/server-time-sync`(PR #10)의 예매 일정 모듈(ticket_* 표 12개, 관리자만 일정 등록, 작업 큐·NTP 감시)은
**합치지 않는다**. B안은 모임을 만든 사람이 예매 일정을 직접 적는 구조라 관리자 모듈이 필요 없고, 표 12개 대신 2개로 충분하다.
서버 시각 기준 카운트다운은 응답의 `serverNow`로 기기 시계와의 차이를 보정하는 방식으로 대신한다.

## 유저 스토리 · 수용 기준
**US1 공연·전시 모임 만들기** — 만든 사람은 모임 종류를 "공연·전시"로 고르고 예매 정보를 적는다.
- AC1-1 폼에 종류 [출사 / 공연·전시]. 공연·전시면 예매처 이름(50자)·예매 링크(http/https, 500자)·예매 단계 0~4개(이름 30자 + 오픈 시각) 입력.
- AC1-2 서버 검증: 종류는 `OUTING`(기본, null 저장)·`PERFORMANCE`만. 단계 오픈 시각은 모임 시작 전. 링크는 http(s)만(그 외 400).
- AC1-3 수정 시 `ticketPhases`를 보내면 통째로 교체, 안 보내면 그대로.

**US2 상세 카운트다운** — 누구나 공연 모임 상세 맨 위에서 다음 예매 오픈까지 남은 시간을 서버 시각 기준으로 본다.
- AC2-1 `GET /api/gatherings/{id}/ticket`(공개, 로그인이면 내 메모 포함) → `{serverNow, vendor, url, phases[], nextPhaseId, bookedCount, participantCount, zoneDemand[], myPlan}`.
- AC2-2 웹은 `serverNow`와 받은 시각의 차이로 기기 시계를 보정해 1초마다 갱신. 지난 단계는 "지남".

**US3 좌석 우선순위 메모** — 참여자(참여·대기)와 만든 사람은 공연마다 좌석 우선순위를 적는다.
- AC3-1 `PUT /api/gatherings/{id}/seat-plan` `{viewMode: SEATED|STANDING, items:[{zone(40자), note(60자)}] 최대 5, togetherCount 1~10, shared, booked}` — 보낸 필드만 바꾼다. 그 외 회원 403.
- AC3-2 `shared=true`인 메모의 **1순위 구역**만 모아 `zoneDemand`(구역별 인원)로 보여 준다. 다른 사람의 메모 원문·이름은 내보내지 않는다.
- AC3-3 `booked`(예매했어요) 수를 참여자 중에서 센다.

**US4 오픈 순간 화면** — `/gatherings/{id}/ticket`에서 카운트다운 + 1순위 크게 + 2~3순위 + 예매처 열기.

**US5 오픈 알림** — 참여·대기자와 만든 사람에게 단계별로 하루 전(24h~1h)·1시간 전(1h~10m)·곧(10m 안) 인앱 알림.
- 5분 배치(기존 리마인더)라 "곧" 알림은 오픈 10~5분 전에 도착할 수 있다. 같은 단계·같은 종류는 한 번만(`related_post_id` = 단계 id).

## 데이터 (스키마 변경 — 운영 반영 전 사용자 확인)
- `gatherings`: `category VARCHAR(20)`(null=출사), `ticket_vendor VARCHAR(50)`, `ticket_url VARCHAR(500)`
- `gathering_ticket_phases(id, gathering_id, name VARCHAR(30), opens_at TIMESTAMP, sort_order INT, created_at)` — 시각은 다른 모임 시각처럼 한국 시간 벽시계
- `gathering_seat_plans(id, gathering_id, member_id, view_mode VARCHAR(10), items_json TEXT, together_count INT, shared BOOLEAN, booked BOOLEAN, updated_at, UNIQUE(gathering_id, member_id))`
- 컷오버 전 스키마 주인 규칙대로 Spring 엔티티 + Prisma 마이그레이션 둘 다. 모임 삭제 시 두 표 정리.

## 트레이드오프
- 관리자 모듈(PR #10)의 일정 변경 이력·NTP 감시는 없다. 만든 사람이 잘못 적으면 그대로 보인다 → 상세에 "만든 사람이 적은 시각"이라고 표시.
- 메모를 별도 표로 둔 건 참여자 표(`gathering_participants`)를 건드리지 않으려고.

## 검증 계획
`apps/api` build + 단위 + 계약(`gathering-ticket.test.ts`, Spring skip), `apps/web` typecheck/build, Playwright 390px 화면 확인, `backend` 빌드(엔티티).

## 2026-12-03 — 쉽게 만들기(시안 A: 모임 하나로 합치기)
사용자가 PR #10(관리자 예매 일정 모듈)을 "사용하기 쉽게" 해 달라고 해 시안 3개 중 **A**를 고름(`DESIGN_PROMPT_ticket-easy.md`).
- **오픈 알림 시점**: `PUT /seat-plan` `alerts: ('DAY'|'HOUR'|'SOON')[]`([] = 끔), 응답 `myPlan.alerts`(설정한 적 없으면 셋 다). 저장은 스키마를 바꾸지 않으려고 `items_json`에 `{items, alerts}`로 함께 둔다(예전 배열 형식도 읽음). 배치 `sendOpenReminders`가 회원의 시점만 보낸다.
- **캘린더**: `GET /api/calendar/event/ticket/{단계 id}.ics`(공개, 30분 일정, 10분 전 알림) + Google 링크 — 카드의 "오픈 시각을 캘린더에 추가".
- PR #10에서 가져오지 않은 것: `/tickets` 화면, 관리자 일정 등록·오픈 확인·작업 큐·NTP 감시, 메일 알림, 1분 전 알림. PR #10은 닫을지 사용자 결정.
- 검증: 계약 122개(새 2개 — 알림 시점·.ics) + 단위 22개, 웹 typecheck·test·build, Playwright 390px(켜짐·시점 바꾸기·끄기→새로고침 유지·.ics 다운로드, 가로 넘침 0).
