# 해피니스 디자인 시스템 (웹 `apps/web`, 2026-12-24)

지금 코드에 있는 것만 적는다. 실물은 `/design-system` 화면이고, 앱이 쓰는 컴포넌트를 그대로 띄운다.
사진이 주인공이라 화면은 검정과 회색만 쓰고, 색은 상태를 알릴 때만 쓴다.

## 1. 토큰

| 종류 | 원본 | 쓰는 법 |
|---|---|---|
| 색 | `src/constants/colors.ts` `COLORS` | 인라인 스타일에서 `COLORS.text` |
| 색·글자·간격·모서리 변수 | `src/styles/theme.css` | CSS에서 `var(--color-text)` |
| 화면 폭 | `src/constants/breakpoints.ts` `BP`·`mq` | `${mq.mobile} { … }` |

색은 두 파일에 같이 있다. 화면 코드가 인라인 스타일이라 JS 값이 필요하고, 전역 CSS에는 변수가 필요해서다.
한쪽만 고치면 `src/design-system/tokens.test.ts`가 실패한다. **새 색은 두 파일에 같이 넣는다.**

### 고르는 법
- 흰 바탕의 작은 글자는 `text`, `textSecondary`까지. `textMuted`(3.4:1)와 `textHint`(2.0:1)는 작은 글자 기준 4.5:1에 못 미친다.
- 빨간 작은 글자는 `dangerText`, 흰 글자를 얹는 빨간 바탕은 `dangerDark`. `danger`는 3.7:1이다.
- 초록 글자는 `successText`. `success`는 바탕이나 점에만.
- 어두운 화면에서는 `primary` 대신 `darkAccent`와 `darkOnAccent`.

## 2. 공통 컴포넌트 (`src/components/common`)

| 할 일 | 쓰는 것 | 지키는 것 |
|---|---|---|
| 누르기 | `Button` variant primary·secondary·ghost·danger, size sm 32·md 40·lg 48 | `loading`이면 눌리지 않는다. 글자는 부르는 쪽이 정한다("저장 중") |
| 적기 | `FormField` + `Input`·`Textarea` | 같은 `id`를 준다. `error`와 `helperText`는 둘 다에 넘긴다(입력란이 문구를 가리키게) |
| 둘셋 중 고르기 | `SegmentedControl` | `ariaLabel` 필수. 화살표 키로 바뀐다 |
| 수 정하기 | `Stepper` | 값은 문자열. 위아래 화살표 키로 바뀐다 |
| 결과 알리기 | `toast(글, { kind, action })` | 되돌릴 수 있으면 `action`에 되돌리기 |
| 되묻기 | `await confirmDialog({ … })` | 브라우저 `confirm`·`alert`는 쓰지 않는다 |
| 고르는 창 | `BottomSheet` | 열렸을 때만 그린다. 안쪽 여백은 내용이 정한다(좌우 20px). Esc로 닫히고 초점이 누른 버튼으로 돌아간다 |
| 기다림 | `SkeletonListRows`, `Skeleton*Card` | 받을 모양과 비슷한 것을 고른다 |
| 비어 있음 | `DotEmptyState` | 밝은 화면에서는 `theme="light"`(기본은 어두운 화면) |
| 완료 | `SuccessCheck` | |
| 숫자 변화 | `CountUp` | |

`Toaster`와 `ConfirmHost`는 `App.tsx`에 하나씩 있다. `app/` 화면에서 알림이나 확인을 쓰려면 그 화면에 직접 둔다.
움직임은 기기에서 움직임 줄이기를 켜면 멈춰야 한다.

## 3. 아직 맞지 않는 곳 (2026-12-24 master f434812에서 셈)

고치지 않고 적어 둔다. 그 화면을 다른 일로 고칠 때 함께 맞춘다.
- 색을 숫자로 직접 쓴 곳 720곳(`COLORS` 사용은 4,070곳). 서로 다른 값이 275가지다.
- 글자 크기 12·14·20px, 모서리 8·12px는 많이 쓰이지만 토큰에 없다. 간격·글자·모서리 변수도 정의만 있고 화면은 숫자를 직접 쓴다. 토큰을 실제 쓰는 값에 맞춰 다시 정하는 것이 먼저다.
- `<button>` 직접 사용 582줄, `Button` 105줄. 칩이나 아이콘 버튼처럼 `Button`에 없는 모양도 섞여 있다.
- `textMuted`를 작은 설명 글자에 쓰는 화면이 있다(대비 부족). 공통 `FormField`의 도움말도 그렇다.
- `Button` danger의 기본 바탕이 `danger`라 흰 글자 대비가 3.7:1이다.
- 화면 폭 600·680·900px를 직접 적은 곳이 있다.
- 안 쓰이는 파일: `GenreSelector`, `GridSpanPicker`, `ImageUploader`, `Toast`(알림은 `Toaster`).
- 모바일 앱(`mobile/constants/colors.js`)은 이 문서 범위 밖이다.
