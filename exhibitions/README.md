# 빛을 읽는 다섯 방

해피니스의 전시방 가운데 Tailwind CSS로 만든 다섯 곳. 저장소의 다른 앱과 따로 설치하고 따로 빌드하는 pnpm 작업 공간이다.

- **별 헤는 밤** `/rooms/star-night`: 1941년 11월 5일 밤 서울 하늘. 별을 누르면 윤동주 시의 낱말이 놓인다.
  `/rooms/star-night/wall`에서는 같은 하늘을 화면 2~4대에 나누어 두른다. `wall/3-2`는 세 대 가운데 왼쪽에서 두 번째다.
- **빛의 시간표** `/rooms/light-table`: 화면 아홉 개가 지금의 해 하나를 저마다 다르게 읽는다.
- **마주 보는 두 지평선** `/rooms/two-horizons`: 위아래로 마주 본 지구 둘이 다가와 해 뜨는 선 하나가 남는다. 땅을 꾹 눌러 도시 불빛을 모으고 저쪽 지구로 던진다. 띄운 불빛은 마지막 하늘의 별이 된다.
- **노래하는 모래** `/rooms/singing-sand`: 둥근 방의 모래언덕. 비탈을 쓸면 모래가 무너지고, 무너지는 만큼 낮게 울린다. 소리는 단추를 눌러야 켜진다.
- **소리로 보는 방** `/rooms/echo-well`: 빛이 없는 계단 우물. 두드리거나 긁거나 손뼉을 치면 소리가 닿은 곳만 줄무늬로 드러난다. 두드리고 기다리면 우물을 도는 사람이 같은 장단으로 답한다. 메아리는 우물의 모양에서 계산한다.

## 실행

Node 22 이상과 pnpm 10.28이 필요하다.

```bash
cd exhibitions
pnpm install --frozen-lockfile
pnpm dev      # http://localhost:3000
pnpm check    # typecheck, test, build
pnpm e2e      # 빌드한 결과를 크로미움과 WebKit으로 열어 본다
```

빌드 결과는 `apps/hall/out`에 정적 파일로 나온다. 저장소와 배포는 이어져 있지 않다.
`pnpm e2e`는 브라우저가 있어야 한다: `pnpm --filter @exhibit/hall exec playwright install chromium webkit`.

`exhibitions/`를 고쳐 push하면 GitHub Actions(`.github/workflows/exhibitions.yml`)가 두 명령을 돌린다. 배포는 하지 않는다.

## 구조

| 자리 | 하는 일 |
|---|---|
| `apps/hall` | Next.js App Router. 전시 목록, 방 주소, 참고한 작품 |
| `packages/room-star-night` | 별 하늘은 canvas, 글자와 단추와 배치는 Tailwind |
| `packages/room-light-table` | canvas 없이 Tailwind만 |
| `packages/room-two-horizons` | 두 지구는 WebGL2 셰이더 한 장, 글자와 단추와 배치는 Tailwind |
| `packages/room-singing-sand` | 모래의 흐름과 그림은 WebGL2, 소리는 Web Audio, 글자와 단추는 Tailwind |
| `packages/room-echo-well` | 우물은 거리 함수로 WebGL2에 한 번 그려 두고 소리 물결만 얹는다. 메아리는 Web Audio, 글자와 단추는 Tailwind |
| `packages/sky` | 해와 별 자리 계산, 1941년 별과 달과 행성 자료 |
| `packages/ui` | 방 틀, 작품 설명판, 단추, 시계에 맞춘 반복 |
| `packages/config` | 색과 글꼴 토큰(`theme.css`), tsconfig |

패키지는 빌드하지 않고 TypeScript 원본을 그대로 내보낸다. 빌드는 앱 한 곳에서만 한다.

## 화면 여러 대가 같은 하늘을 보이는 방법

서버도 화면끼리의 연락도 없다. 지금 시각과 화면 수만으로 하늘의 때, 별의 자리, 센 별의 차례가 정해진다(`packages/room-star-night/src/night.ts`의 `tallyAt`).
밤중에 뒤늦게 켠 화면은 그 밤의 처음부터 다시 세어 따라잡는다. 그래서 기기의 시각이 맞아야 하고, 화면의 크기와 방향이 모두 같아야 한다.
화면 테두리 두께만큼 그림을 건너뛰는 보정은 없다.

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

방이 두 곳이던 때의 값이다. 앱과 패키지가 몇 개뿐이라 줄어드는 시간은 몇 초다.

## 확인하지 못한 것

실제 휴대폰과 사파리 앱(WebKit 엔진으로만 확인), 그래픽 카드가 있는 기기의 속도, 진짜 화면 여러 대를 나란히 건 모습(브라우저 창 세 개를 이어 붙여 확인).
