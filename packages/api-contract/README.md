# @happiness/api-contract

서버(`apps/api`)와 클라이언트(`apps/web`·`apps/admin`·`mobile`)가 같이 쓰는 API 타입. 계획·배경은
`DESIGN_PROMPTS/planning/PLANNING_api-type-sharing.md`.

- **타입만**(`.d.ts`) — `import type { … } from '@happiness/api-contract'`. 런타임 코드가 없어 Next·Metro·Nest 번들 설정을 바꾸지 않는다.
  `.d.ts`라서 Nest의 `rootDir` 검사(TS6059)에도 걸리지 않는다.
- 연결: 각 앱 `tsconfig.json`의 `paths` 한 줄. npm 패키지·workspaces 아님.
- 래퍼 3종을 구분한다: `ApiResponse<T>`(대부분, 값은 `.data`), `PhotoEnvelope<T>`(`/photos`), 래퍼 없음(예약·약속·알림 수).
- 경로 표 `routes.d.ts`: 클라이언트는 `apiCall('GET /booking', …)`(각 앱 `typedApi.ts`)로 부른다. 없는 경로·틀린 응답 필드는 타입 오류.
  서버에 실제로 그 경로가 있는지는 `apps/api/test/unit/contract-routes.test.ts`가 확인한다.

## 새 경로를 추가할 때
1. 응답 타입을 해당 도메인 파일에 정의(서버 매퍼의 반환 타입과 같게 — 서버는 `satisfies`/반환 타입으로 대조).
2. `routes.d.ts`의 `ApiRoutes`(또는 `AdminApiRoutes`)에 한 줄.
3. 클라이언트 서비스 함수에서 `apiCall`로 부른다.
