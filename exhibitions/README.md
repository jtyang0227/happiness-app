# 하늘을 읽는 두 방

해피니스의 전시방 가운데 Tailwind CSS로 만든 두 곳. 저장소의 다른 앱과 따로 설치하고 따로 빌드하는 pnpm 작업 공간이다.

- **별 헤는 밤** `/rooms/star-night`: 1941년 11월 5일 밤 서울 하늘. 별을 누르면 윤동주 시의 낱말이 놓인다.
- **빛의 시간표** `/rooms/light-table`: 화면 아홉 개가 지금의 해 하나를 저마다 다르게 읽는다.

## 실행

Node 22 이상과 pnpm 10.28이 필요하다.

```bash
cd exhibitions
pnpm install --frozen-lockfile
pnpm dev      # http://localhost:3000
pnpm check    # typecheck, test, build
```

빌드 결과는 `apps/hall/out`에 정적 파일로 나온다. 아직 배포하지 않았다.

## 구조

| 자리 | 하는 일 |
|---|---|
| `apps/hall` | Next.js App Router. 전시 목록, 방 주소, 참고한 작품 |
| `packages/room-star-night` | 별 하늘은 canvas, 글자와 단추와 배치는 Tailwind |
| `packages/room-light-table` | canvas 없이 Tailwind만 |
| `packages/sky` | 해와 별 자리 계산, 1941년 별과 달과 행성 자료 |
| `packages/ui` | 방 틀, 작품 설명판, 단추, 시계에 맞춘 반복 |
| `packages/config` | 색과 글꼴 토큰(`theme.css`), tsconfig |

패키지는 빌드하지 않고 TypeScript 원본을 그대로 내보낸다. 빌드는 앱 한 곳에서만 한다.

## 방을 더할 때

1. `packages/room-<이름>`을 만들고 `@exhibit/ui`의 `RoomFrame` 안에 그린다.
2. `apps/hall/package.json`에 `workspace:*`로 넣고 `app/globals.css`에 `@source` 한 줄을 더한다.
3. `app/rooms/<이름>/page.tsx`와 `app/works.ts` 한 항목을 더한다.

버전은 `pnpm-workspace.yaml`의 catalog에서만 바꾼다.

## Turborepo가 줄여 준 일

`pnpm check`를 클라우드 컨테이너에서 한 번씩 잰 값(2026-12-24).

| 상황 | 다시 돈 작업 | 걸린 시간 |
|---|---|---|
| 처음 | 10개 가운데 10개 | 12.7초 |
| 바꾼 것 없음 | 0개 | 0.03초 |
| `room-light-table`만 고침 | 4개 | 4.9초 |

앱과 패키지를 합쳐 여섯 개뿐이라 줄어드는 시간은 몇 초다.

## 확인하지 못한 것

실제 휴대폰, 사파리, 그래픽 카드가 있는 기기의 속도, 화면 여러 대를 나란히 둔 모습.
