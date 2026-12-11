# DESIGN_PROMPT — 하단 시트 + 되돌리기 알림 (2026-12-11, C안)

> 사용자 요청: "github에서 디자인 시안 별 많은 거 찾아서 해피니스 앱에 적용". 후보 3개(시안 캔버스
> https://claude.ai/artifact/HZ3p7WLdmFS8mekfPy9mqs) 중 **C — vaul(★8.9k, MIT)·sonner(★13.5k, MIT) 패턴**을 골랐다.
> 라이브러리는 설치하지 않는다(외부 UI 라이브러리 금지) — 동작 방식만 참고해 inline style로 직접 구현.

## 1. 원칙
1. **휴대폰(<768px)은 하단 시트, PC는 가운데 창** — 같은 컴포넌트 `components/common/BottomSheet.tsx`.
2. 시트: 위 모서리 20px, 손잡이(40×5 회색 알약), 손잡이·제목 줄을 **끌어내리면 닫힘**(100px 이상 또는 빠르게 튕기면), 놓으면 제자리로.
   배경 45% 검정 클릭·Esc(캡처 단계, 뒤 모달까지 닫지 않음)·✕로도 닫힘. 열린 동안 body 스크롤 잠금, 열릴 때 시트에 포커스.
3. 등장: 시트는 아래에서 위로 0.32s `cubic-bezier(0.32,0.72,0,1)`(vaul의 곡선), PC 창은 0.97→1 + 페이드.
   `prefers-reduced-motion`이면 위치 이동 없이 페이드만.
4. 알림(`utils/toast.ts` `toast()` + `components/common/Toaster.tsx`): 화면 **위 가운데**, 흰 바탕·얇은 선·중립 그림자,
   왼쪽 ✓/! 선 아이콘, 오른쪽 **밑줄 글자 버튼 하나**(예: 되돌리기). 4초 뒤 사라짐, 마우스를 올리면 멈춤, 최대 3개.
   색 막대·이모지 없음(Cosmos 모노크롬). 스크린리더용 `role="status"`(오류는 `alert`).
5. 결과는 알림으로, **오류는 시트 안 글자로**(시트가 열려 있으니 바로 보이게).

## 2. 첫 적용 — 보드에 담기
- `BoardPickerModal` → BottomSheet. 보드를 누르면 바로 담기/빼기(지금과 같음) + 알림 "「겨울 무드」에 담았어요 · 되돌리기".
- 맨 아래 "새 보드 만들고 담기"는 검정 알약 버튼(전체 폭) — 누르면 이름 입력 줄이 펼쳐진다.

## 3. 2차 적용 (2026-12-11, 같은 날 — 사용자 "다시 디자인 작업해서 개발·QA까지 되면 운영에 배포")
시안 캔버스 2차 줄: D 휴대폰 확인 시트 · E 신고 시트 · F PC 확인 창 + 오류 알림.
- **확인창** `utils/confirm.ts` `confirmDialog({title, message?, confirmLabel?, cancelLabel?, danger?}) → Promise<boolean>`
  + `components/common/ConfirmHost.tsx`(App에 하나). 요청은 줄을 세워 하나씩, `role="alertdialog"`, 처음 포커스는 **취소**,
  ✕ 없음. 휴대폰은 버튼 세로(확인 위·52px·전체 폭), PC는 오른쪽 가로(취소 → 확인, 44px).
  위험 동작(`danger`)은 `dangerDark`(#D03040, 흰 글자 5.0:1) — `danger`(#F04452)는 흰 글자 3.7:1이라 AA 미달.
  **`window.confirm`·`alert`는 더 쓰지 않는다** — 25곳 confirm → `confirmDialog`, 31곳 alert → `toast(…, {kind:'error'|'info'})`.
  문구는 "~할까요?" 제목 + 사실만 적은 한 줄(확인 못 한 결과는 쓰지 않는다 — 예: 사진 삭제는 작업에서 빠진다고 쓰지 않음).
- **어드민 회원 삭제는 이중 확인**(CLAUDE.md 어드민 규칙): 1차 "「이름」 회원을 삭제할까요?" → 2차 "정말 삭제할까요?" · 영구 삭제.
- **신고 창** `ReportModal` → BottomSheet "사진 신고하기": 사유는 전체 폭 50px 라디오 줄(`radiogroup`), 기타는 설명 필수,
  증거 첨부는 선택, 맨 아래 빨간 알약 "신고하기"(사유 고르기 전엔 비활성). 접수되면 시트를 닫고 알림
  "신고가 접수됐어요. 검토 후 결과를 알려 드릴게요."
- **화면마다 따로 있던 알림**(프로필·문의함의 고정 알약)도 전역 `toast()`로.
- BottomSheet 보완: `document.body`로 포털(겹친 모달 안에서도 맨 위), 배경 클릭 전파 끊기(사진 모달 위 신고 시트의
  배경을 누르면 사진 모달까지 닫히던 문제), `closeRef`·`hideClose`·`initialFocusRef`·`role`·`describedBy` 추가.

## 4. 이후 후보
`window.prompt`(문의함 링크 복사 실패 대체), 업로드 알림(`UploadTray`)을 같은 알림으로, 모바일 앱(RN) 확인창.
