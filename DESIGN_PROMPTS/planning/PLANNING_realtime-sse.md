# 기획 — 채팅·알림 배지 실시간 전환 (SSE, gRPC 대안 ②)

> 2026-11-29. 출발점: gRPC 검토 스레드에서 "실시간이 필요하면 gRPC 스트리밍 대신 SSE"로 추천한 것. 짝 문서: `PLANNING_api-type-sharing.md`.
> 범위: 기획만. 코드 변경 없음. 진행은 `WORK_QUEUE.md` "gRPC 대안 기획" 묶음.

## 1. 지금 어떻게 동작하나 (2026-11-29 코드 확인)

| 위치 | 방식 | 문제 |
|---|---|---|
| 웹 약속 채팅 `components/meet/MeetChat` (`frontend/`·`apps/web` 동일) | 30초마다 `GET /api/meets/{id}/messages` | 상대 메시지가 최대 30초 늦게 보임, 채팅방을 열어 두면 시간당 120회 요청 |
| 모바일 약속 상세 `screens/MeetDetailScreen` | 30초 폴링 | 같음 |
| 모바일 모임 알림 배지 `components/GatheringNotifBadge` | 30초마다 `GET /api/gatherings/notifications/unread-count` | 화면을 열어 둔 동안 계속 요청 |
| 웹 헤더 배지(문의·약속·모임 알림) `components/layout/Header` | **로그인 때 한 번만** 조회 | 새로고침하기 전까지 배지가 안 바뀜 — 폴링보다 오히려 부정확 |

이벤트가 생기는 서버 지점(Nest 기준):
- 채팅 메시지 저장 — `meet/meet.controller.ts` (`meet_messages.create`)
- 약속 요청·수락·확정·취소 — 같은 컨트롤러(받는 사람의 "응답 대기" 수가 바뀜)
- 촬영 문의 접수(공개 POST) — `inquiry/inquiry.controller.ts`
- 모임 알림 생성 — `gathering/gathering-notification.service.ts` (게시물·댓글·좋아요·모집 마감·장소 결정, **배치에서도 호출** — `batch/batch.service.ts`)

## 2. 목표와 원칙

- 채팅 메시지는 2초 안에, 배지는 바뀐 즉시 보인다.
- **스트림에는 "무엇이 바뀌었다"는 신호만** 싣고 내용은 싣지 않는다. 클라이언트는 신호를 받으면 지금 쓰는 조회 API를 다시 부른다. → 새 데이터 경로·권한 검사가 생기지 않고(IDOR 걱정 없음), 스트림이 끊겨도 기존 조회로 바로 회복된다.
- 스트림이 안 되면 지금처럼 폴링으로 돌아간다. 기능이 사라지는 경우는 없다.
- 새 외부 서비스 없음. gRPC·WebSocket 라이브러리 없음(SSE는 그냥 HTTP 응답).

## 3. 설계

### 3-1. 엔드포인트

`GET /api/events/stream` — 인증 필요, `Content-Type: text/event-stream`.

```
event: ready                       ← 연결 직후 1회. 클라이언트는 배지 수를 전부 다시 조회(재동기화)
data: {}

event: meet.message                ← 내가 참여한 약속에 새 메시지
data: {"meetId":42}

event: badge                       ← 배지 수가 바뀜. 어떤 배지인지만
data: {"kind":"inquiry"|"meet"|"gathering"}

: ping                             ← 25초마다 주석 줄(연결 유지, 프록시 유휴 타임아웃 방지)
```

- 응답 헤더: `Cache-Control: no-cache`, `X-Accel-Buffering: no`, 즉시 `flushHeaders()`. 압축 미들웨어는 없음(현재 Nest에 없음 — 추가하지 말 것).
- 회원당 동시 연결 5개 상한(탭 여러 개), 넘으면 가장 오래된 연결을 닫는다.
- 전역 레이트리밋(100회/분)은 연결 1회만 센다 — 영향 없음.
- **토큰 만료**: 가드는 연결 시점에만 검사하므로, 서버가 access token의 `exp` 시각에 스트림을 닫는다(최대 30분). 클라이언트는 기존 재발급 흐름으로 새 토큰을 받고 다시 연결한다. 로그아웃·블랙리스트된 토큰도 최대 30분 안에 끊긴다(기존 access token 유효 시간과 같은 한계).
- Spring에는 대응 경로가 없다. 레거시 프록시가 Spring으로 넘기면 404가 나고 클라이언트는 폴링으로 돌아간다 — 컷오버 전에도 망가지지 않는다.

### 3-2. 서버 내부 — 이벤트 버스

- `common/event-bus.ts`: 회원 id별 rxjs `Subject`(rxjs는 이미 의존성). 위 1절의 생산 지점에서 `bus.emit(memberId, event)` 한 줄씩 추가. DB 트랜잭션이 끝난 뒤 호출.
- Nest `@Sse()`는 인증 헤더·연결 상한·`exp` 종료를 다루기 불편하므로 Express 응답을 직접 쓰는 컨트롤러로 만든다.
- **한계 — 프로세스가 둘 이상일 때**: 배치를 별도 프로세스(`scripts/run-batch.mjs`)로 돌리거나 API 인스턴스가 여러 개면, 다른 프로세스에서 생긴 알림은 이 버스에 안 온다. 1단계는 클라이언트가 **5분마다 재동기화**해서 메운다(배치 알림은 원래 분 단위라 충분). 즉시성이 꼭 필요해지면 2단계로 Redis pub/sub(`redis` 패키지·Upstash 이미 사용)을 붙인다 — 결정 사항 2번.

### 3-3. 웹 (`apps/web`)

- `EventSource`는 `Authorization` 헤더를 못 보낸다. 웹 access token은 메모리에만 있어 쿠키로도 못 보낸다. → **`fetch` + `ReadableStream`으로 직접 읽는다**(줄 단위 파서 40줄 정도, 라이브러리 없음). 토큰을 URL 쿼리에 싣지 않는다(로그·리퍼러 노출).
- `hooks/useEventStream.ts` 하나를 `AuthContext` 아래에서 한 번만 연다(탭당 1연결). 이벤트는 간단한 구독 함수로 나눠 준다.
  - `Header`: `ready`·`badge` → 해당 배지 조회 API 재호출. 덤으로 "로그인 때 한 번만" 문제가 해결된다.
  - `MeetChat`: `meet.message`의 `meetId`가 지금 방이면 메시지 재조회. 스트림이 살아 있으면 30초 폴링을 끄고, 끊긴 동안만 켠다.
- 재연결: 1s → 2s → 4s … 최대 60s, 탭이 숨겨지면(`visibilitychange`) 닫고 다시 보이면 연결 + 재동기화.
- 연결 상태 표시 UI는 만들지 않는다(사용자에게 보이는 화면 변화 없음 → 디자인 프롬프트 불필요).
- 운영 중인 `frontend/`(JS)는 컷오버 후 사라지므로 손대지 않는다.

### 3-4. 모바일 (`mobile/`, RN 0.72 / Expo 49)

- RN 0.72의 `fetch`는 응답 스트림을 읽지 못한다. 선택지:
  - (a) **폴링 유지** — 비용 0. 대신 앱이 백그라운드로 가면 폴링을 멈추게만 고친다(`AppState`, 지금은 계속 돎).
  - (b) `react-native-sse`(XHR 기반, 헤더 지원) 추가 — 외부 라이브러리라 승인 필요. Expo SDK 업그레이드(`PLANNING_expo-sdk-upgrade.md`) 뒤에는 RN `fetch` 스트리밍 지원 여부를 다시 확인할 가치가 있다.
- 추천: 1단계는 (a), SDK 업그레이드 뒤 재검토.

### 3-5. 호스팅

- Render(Free, 단일 인스턴스): 오래 열린 HTTP 응답은 일반 요청처럼 프록시된다. 무료 플랜이 15분 무요청 시 잠드는 것은 `keepalive.yml`이 이미 막고 있다. 재배포·잠들기로 연결이 끊기면 3-3의 재연결로 회복. **Render가 스트리밍 응답을 버퍼링하지 않는지는 1단계에서 실제로 확인한다**(문서만으로 확정하지 않음).
- Cloudflare 프록시를 앞에 두면 100초 유휴 타임아웃이 있다 → 25초 `ping`으로 해결.
- Vercel·Cloudflare Pages(정적 웹)는 스트림 경로에 끼지 않는다(브라우저 → API 직접).
- 배포 설정 변경은 필요 없을 것으로 보이지만, 필요하면 사용자 확인 후.

## 4. 단계

| 단계 | 내용 | 견적 | 완료 기준 |
|---|---|---|---|
| S1 | 서버: 이벤트 버스 + `/api/events/stream`(인증·ping·연결 상한·`exp` 종료) + 생산 지점 4곳 | 1일 | 계약 테스트 추가(Nest 전용, `IS_SPRING`이면 건너뜀): 무토큰 401, 연결 후 `ready` 수신, 상대가 메시지 보내면 `meet.message` 수신, 남의 약속 이벤트는 안 옴. 기존 계약 92개 양쪽 통과 유지 |
| S2 | 웹: `useEventStream` + Header 배지 + MeetChat(폴링은 끊긴 동안만) | 1일 | Playwright로 두 브라우저 — 한쪽 메시지가 다른 쪽에 2초 안에 표시, 서버를 끄면 폴링으로 전환·다시 켜면 재연결, `apps/web` build·typecheck 통과 |
| S3 | 모바일: 백그라운드 시 폴링 정지 (또는 결정에 따라 SSE) | 0.5일 | `npm run typecheck`, `npx expo export --platform web` |
| S4 | (선택) Redis pub/sub로 프로세스 간 전달 | 0.5~1일 | 배치 프로세스에서 만든 알림이 즉시 배지에 반영 |

로컬 확인 환경: `apps/api/scripts/dev-env.sh up`(PG·Redis·Spring·Nest).

## 5. 위험

- 연결이 잔뜩 열린 채 남는 것 — `close` 이벤트에서 구독 해제를 빠뜨리면 메모리가 샌다. S1 테스트에 "연결 끊으면 구독 수 0" 확인 포함.
- 신호만 보내므로 이벤트 1건당 조회 1회가 생긴다. 채팅이 매우 활발하면 메시지 본문을 실어 보내는 쪽이 낫지만, 그때는 권한 검사를 스트림에도 넣어야 한다 — 지금 규모에선 불필요.

## 6. 결정할 것 (사용자)

1. **모바일**: 폴링 유지 + 백그라운드 정지(추천) vs `react-native-sse` 추가.
2. **배치·다중 인스턴스 알림**: 5분 재동기화로 충분(추천) vs Redis pub/sub까지.
3. **시점**: 운영 API가 아직 Spring이라 효과는 TS 컷오버(11b) 뒤에 생긴다. 추천 순서는 컷오버 → `PLANNING_api-type-sharing.md` P0~P1(컷오버 전에도 가능) → 이 문서 S1~S3.
