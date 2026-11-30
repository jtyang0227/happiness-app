# 기획 — API 타입 공유 (gRPC 대안 ①)

> 2026-11-29. 출발점: "gRPC를 응용해서 프로젝트 개선이 가능한 게 있을까" 검토 결과, gRPC 대신 추천한 두 가지 중 하나(다른 하나는 `PLANNING_realtime-sse.md`).
> 범위: 기획만. 코드 변경 없음. 진행 상황은 `WORK_QUEUE.md` "gRPC 대안 기획" 묶음.

## 1. 왜 하나 — gRPC로 얻고 싶던 것

gRPC의 실익은 "서버와 클라이언트가 같은 계약(.proto)에서 타입을 받는다"는 점이다. 이 저장소는 브라우저·Expo가 주 클라이언트이고 무료 호스팅이라 gRPC 자체는 맞지 않지만(검토 스레드 참고), **계약을 타입으로 공유하는 효과**는 그대로 필요하다. 실제로 반복된 사고가 전부 이 종류다(`PROJECT_MEMORY.md` 6절):

- 응답 래퍼 언래핑 실수 — 대부분 `ApiResponse{success,code,message,data}`인데 `/api/photos`는 `{status,data}`. 회원가입 중복 확인이 `res.available`을 읽어 배포 이후 한 번도 동작하지 않았고, 어드민 3화면이 `res.data`를 배열로 착각해 크래시했다.
- 존재하지 않는 경로 호출 — `bookingApi.getMyBookings()`가 없는 `/booking/my`를 불러 예약 화면이 늘 500.
- 필드 이름 불일치 — `shootDate` 대신 `date`, `likesCount` 대신 `likeCount`, Jackson `isActive` → `active`.

이 셋은 모두 **컴파일 단계에서 잡을 수 있는 오류**다.

## 2. 현재 상태 (2026-11-29 코드 확인)

| 영역 | 언어 | 비고 |
|---|---|---|
| `apps/api` (앱 194경로 + 어드민 115경로) | TS (NestJS 12) | 컨트롤러가 DTO 클래스 없이 `Record<string, unknown>` 본문을 받고(`common/json-body.ts`로 Spring 캐스트 동작 재현) 응답을 객체 리터럴로 만든다. |
| `apps/web`, `apps/admin` | TS (`strict: false`) | API 호출부는 `services/*.ts`, 응답 타입은 대부분 `any`. 운영 배포는 컷오버 전까지 `frontend/`(JS). |
| `mobile/` | TS (`strict: false`) | `src/api/*.ts`, 마찬가지로 `any`. |
| 계약 테스트 | `apps/api/test/contract*` | HTTP 수준에서 Spring·Nest 응답 모양을 대조(앱 92, 어드민 48). |

핵심 사실: **Nest에 DTO 클래스가 없어서 `@nestjs/swagger` 데코레이터로 OpenAPI를 뽑으면 거의 빈 스키마가 나온다.** OpenAPI를 쓰려면 300여 경로의 요청·응답을 클래스로 새로 써야 한다.

## 3. 선택지

| | A. OpenAPI 생성 (`@nestjs/swagger` + `openapi-typescript`) | B. zod 스키마 단일 출처 (+ 필요하면 OpenAPI 변환) | **C. 공유 타입 패키지 (추천)** |
|---|---|---|---|
| 하는 일 | 경로마다 DTO 클래스·데코레이터 작성 → `openapi.json` → 클라이언트 타입 생성 | 요청·응답을 zod로 정의, 서버는 검증·직렬화에 쓰고 클라이언트는 `z.infer` 타입 사용 | `packages/api-contract/*.d.ts`에 응답·요청 타입과 경로 표를 손으로 정의, 서버는 응답 객체에 `satisfies`, 클라이언트는 `import type` |
| 비용 | 큼 (300경로 재작성) | 큼 + 런타임 동작 변화 | 작음~중간, 경로 단위로 조금씩 |
| 런타임 영향 | 데코레이터만이면 없음 | **있음** — 서버 검증이 들어가면 Spring과 다른 400/500이 나와 계약 테스트가 깨질 수 있다(일부 경로는 Spring의 500까지 재현 중) | **없음** — `import type`은 빌드 때 지워진다 |
| 외부 문서(Swagger UI) | 생김 | 변환하면 생김 | 없음 |
| 새 의존성 | `@nestjs/swagger`, `openapi-typescript` | `zod`(+변환기) | 없음 |

**추천: C.** 클라이언트가 전부 같은 저장소의 TS라서 중간 형식(OpenAPI)이 필요 없다. 런타임 코드를 건드리지 않으니 컷오버 중에도 안전하고, 사고가 잦았던 경로부터 조금씩 넓힐 수 있다. 외부 개발자용 API 문서가 필요해지면 그때 B로 옮긴다(C의 타입이 출발점이 된다).

## 4. C안 설계

### 4-1. 패키지 모양

```
packages/api-contract/
  index.d.ts          # 재수출
  envelope.d.ts       # ApiResponse<T>, PhotoEnvelope<T>, PageResponse<T>, SliceResponse<T>
  member.d.ts  photo.d.ts  booking.d.ts  meet.d.ts  gathering.d.ts  ...  admin/*.d.ts
  routes.d.ts         # 'GET /api/booking/mine': { query: …; res: ApiResponse<Booking[]> } 형태의 경로 표
```

- **`.d.ts`만 둔다.** 선언 파일은 tsc `rootDir` 검사 대상이 아니라 Nest 빌드(`apps/api`)에서 바깥 폴더를 참조해도 TS6059가 나지 않는다(P0에서 실제 확인). 런타임 코드가 없으니 Next(webpack/Turbopack)·Metro 번들 설정을 바꿀 필요도 없다.
- 각 앱 `tsconfig.json`의 `paths`에 `"@happiness/api-contract": ["../../packages/api-contract/index.d.ts"]`(모바일은 `../packages/...`)만 추가한다. npm workspaces로 바꾸지 않는다(설치 구조·Render/Vercel 빌드 영향).
- 날짜는 Spring `LocalDateTime` 문자열(시간대 표시 없음)이라 `type LocalDateTime = string & { __brand?: 'LocalDateTime' }` 정도로만 표시한다.

### 4-2. 서버 쪽 대조

```ts
return ok({ available } satisfies CheckAvailabilityRes);
```

응답 객체 리터럴에 `satisfies`를 붙여 서버가 계약과 다른 필드를 내보내면 `npm run build`가 실패하게 한다. 동작은 바뀌지 않는다.

### 4-3. 클라이언트 쪽

- 공통 `apiClient`에 타입 인자를 받는 얇은 함수 하나: `get<R extends keyof Routes>(route, …): Promise<Routes[R]['res']>`. 기존 axios 인스턴스·인터셉터는 그대로.
- 언래핑 도우미 `unwrap(res: ApiResponse<T>): T`와 `unwrapPhotos(res: PhotoEnvelope<T>)`를 분리해서, 래퍼를 잘못 고르면 타입 오류가 나게 한다.
- `strict: false`여도 `any`를 계약 타입으로 바꾼 부분은 검사된다. 파일별 `// @ts-check` 같은 추가 장치는 쓰지 않는다.

### 4-4. 런타임 대조

계약 테스트(`test/contract/*`)가 이미 Spring·Nest 응답을 HTTP로 대조한다. 여기에 "응답 키 집합이 계약 타입의 키와 같은가"를 확인하는 작은 헬퍼를 추가하는 것은 **P2 선택** — 타입만으로 런타임을 보장하지 못하는 틈(서버가 `any`를 흘리는 경우)을 메운다.

## 5. 단계

| 단계 | 내용 | 견적 | 완료 기준 |
|---|---|---|---|
| P0 | 패키지 뼈대, 래퍼 타입 4종, `paths` 연결(api·web·admin·mobile), `.d.ts` rootDir 확인 | 0.5일 | 네 곳 typecheck/빌드 통과, 런타임 diff 0 |
| P1 | 사고가 났던 영역부터: 회원(가입 중복 확인·검색)·사진 목록(`{status,data}`)·예약(목록·체크리스트·수금)·약속·모임 알림 수·어드민 회원 목록 | 2~3일 | 과거 버그 3건(`res.available`, `res.data` 배열 착각, `/booking/my`)을 일부러 되살리면 typecheck가 실패하는 것을 확인 |
| P2 | 나머지 앱 경로 → 어드민 115경로, 선택: 계약 테스트 키 대조 헬퍼 | 3~5일 | 서비스 파일의 응답 `any` 0건(grep), 계약 테스트 양쪽 통과 유지 |

검증 명령(저장소에 있는 것만): `cd apps/api && npm run build`, `cd apps/admin && npm run typecheck && npm test && npm run build`, `cd apps/web && npm run build`, `cd mobile && npm run typecheck && npx expo export --platform web`.

## 6. 범위 밖

- `frontend/`(운영 중인 JS 웹)·Spring `backend/` — 컷오버 후 정리 대상이라 손대지 않는다.
- 서버 요청 검증 추가(B안) — Spring과 다른 오류 응답이 생기므로 컷오버 후 별도 결정.
- `strict: true` 전환 — 별도 작업.

## 7. 결정할 것 (사용자)

1. **C안(공유 타입, 추천)으로 갈지, Swagger 문서가 꼭 필요해서 A/B로 갈지.**
2. **시작 시점.** C안은 런타임을 바꾸지 않아 컷오버(11b) 전에 시작해도 운영 영향이 없다. 다만 지금 운영 웹은 `frontend/`(JS)라 효과는 `apps/web`·`apps/admin`·`mobile`에서만 보인다. 추천: 컷오버 B단계가 사용자 대시보드 작업으로 막혀 있는 동안 P0~P1을 먼저.
