# DESIGN_PROMPT — 인터랙션 UI 8가지 (2026-12-15, 시안 A "공통 부품 + 곳곳에")

출처: 사용자가 올린 "AI에 시킬 UI 이름" 이미지(휴가 신청 앱 예시). 시안 캔버스 https://claude.ai/artifact/CR8W2j9dsZG2uYAD8McwfW — A안 선택.
웹(`apps/web`) 먼저, 모바일(Expo)은 다음 단계.

## 부품 (apps/web/src)
| 패턴 | 부품 | 쓰는 곳 |
|---|---|---|
| 스켈레톤 로딩 | `components/common/Skeleton.tsx` `SkeletonListRows` | 문의함·예약 관리·약속·납품 목록 (업무 카드는 기존 스켈레톤) |
| 숫자 카운트업 | `components/common/CountUp.tsx` | 업무 카드 숫자·프로필 통계·포트폴리오 통계·모임 인원 |
| 세그먼트 컨트롤 | `components/common/SegmentedControl.tsx` | 모임 종류(출사/공연·전시)·일정 목록/달력 |
| 스테퍼 | `components/common/Stepper.tsx` | 모임 최대·최소 인원, 30초 출사 인원, 맡기기 인원 |
| 입력 오류 흔들기 | `utils/shake.ts` `shakeField`/`shakeFirstInvalid` + `.ui-shake` | 로그인·가입·문의·예약·모임 폼 |
| 로딩 버튼 | `Button loading` (돌아가는 원 `LoadingSpinner`) | 공통 Button 전부 + 로그인·가입·문의·예약 제출 |
| 성공 체크 | `components/common/SuccessCheck.tsx` (`CheckMark`) | 문의 보냄·예약 요청·모임 참여·납품 승인 |
| 알림 배지 | `.ui-badge-pop` + `key={count}` | 헤더·하단 탭·업무 탭 배지(숫자가 바뀔 때만 톡) |

## 규칙
- 움직임은 짧게(0.3~0.6초), `prefers-reduced-motion`이면 흔들기·톡·그리기·숫자 올라가기 모두 끔(global.css).
- 세그먼트는 `radiogroup`/`radio` + 화살표 키, 스테퍼 버튼은 `aria-label "{이름} 줄이기/늘리기"`, 카운트업은 화면 읽기 프로그램에 최종 값만.
- 성공 글자는 `successText`(흰 바탕 대비), 흰 글자 + `success` 배경 금지.
- 흔들기는 오류 칸에 `aria-invalid="true"`가 있어야 찾는다 — 새 폼도 오류 칸에 붙일 것.
