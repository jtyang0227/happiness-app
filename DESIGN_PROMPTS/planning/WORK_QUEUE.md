# WORK_QUEUE — 이어서 할 작업 목록

> 이 파일은 **세션이 끊겨도(토큰 소진·컨테이너 재시작) 다음 세션이 그대로 이어받기 위한 단일 진실 공급원**이다.
> 규칙은 `CLAUDE.md` "작업 이어하기 규칙" 참고. 새 세션은 이 파일 → `git log --oneline -10` 순으로 읽고 🔄 항목부터 재개한다.
>
> 상태: ⏳ 대기 · 🔄 진행 중 · ✅ 완료 · ⏸ 보류(사유 필수)

## 현재 묶음 — 첫 화면 더 흥미롭게: 저절로 공연하는 벽 (2026-12-29 09:20 KST ~ 21:20, 브랜치 `claude/project-thread-ygr9w5`)
사용자 "음..지금 첫 화면에서 더 흥미롭게 발전시켜줘 / 지금부터 12시간 작업해서 알림해줘"(앞 답: "게임엔진 효과로 보이는것은 유지할게"). 디자인 `DESIGN_PROMPT_first-screen-show.md`. 웹 + `apps/wall`만, 서버·표 변경 없음. 운영 반영은 영상을 보여 주고 확인받은 뒤.
- ✅ 1. 공연 — 작품마다 안무(`apps/wall/scripts/acts.gd`), 웹에서 저절로 이어 가기, 톡·꾹 손짓, 새로 걸 때 어두워지던 것 고치기
- ✅ 2. 새 작품 "낱장"(`prints`) — 사진 천여 장이 흩어졌다 모여 다음 사진, 종이 소리 3개(`paper`·`whirl`·`open-prints`)
- ✅ 3. 웹 — 시작 조명, "다음 작품" 단추, 둘러보기로 이어지는 전환, `wall/v4`
- ✅ 3-2. 벽에 걸리는 기본 그림 다섯 장을 사진 같은 풍경으로 다시 만들기 — 가로·세로 따로(`apps/wall/tools/landscapes/`, `public/wall/base/*.webp`). 운영 공개 사진이 1장뿐이라 첫 화면은 거의 이 그림이다
- ✅ 3-3. 내 사진 걸어 보기 + 영상으로 저장(내 제안) — 고른 사진은 이 기기 안에만. `WallMine.tsx`·`myWallPhotos.ts`·`wallFilm.ts`
- ✅ 3-4. 열두째 작품 "조각"(내 제안, 열쇠 `blocks`) — 나무 조각이 솟아 구르며 다음 사진. `scripts/blocks.gd`·`shaders/blocks*`, 소리 3개(`wood`·`tumble`·`open-blocks`). 메뉴 글쇠는 `=`
- ✅ 3-5. 기다리는 동안과 시각(내 제안) — 엔진을 받는 몇 초 동안 손을 따라다니는 불빛(`WallTorch.tsx`), 지금 시각에 어울리는 기본 그림부터 걸기(`sceneAt`). 커밋 3729368e(여기까지가 14:26 KST에 영상과 함께 보여 드리고 확인 카드를 보낸 내용)
- ✅ 3-6. 벽이 더 빨리 켜지게(내 제안) — 벽이 쓰는 기능만 담은 작은 엔진 `public/wall/v5`(9.5MB → 3.3MB, `apps/wall/tools/engine/`). 걸어 다니는 전시장은 공식 엔진 `v1` 그대로. 커밋 a82017ca
- ✅ 3-7. 열세째 작품 "만화경"(내 제안, 열쇠 `kaleido`) — `scripts/kaleido.gd`·`shaders/kaleido.gdshader`, 소리 3개(`beads`·`spin`·`open-kaleido`), 카드 그림, 카드 배치 다시 짬. 장면과 소리는 `public/wall/v6`. 메뉴 글쇠는 `[`가 마지막 (60분 켜 두기 통과 — 사진 480여 장을 넘기는 동안 메모리 87 → 87MB, 물건 +1.)
- 🔄 3-8. 기본 그림 두 장 더(내 제안) — 나선 계단(`stairs.py`)·벚꽃 핀 개울(`blossom.py`). 메모: 큰 그림을 그리는 중, 다 되면 `place.py` → `wallPhotos.ts` `SCENES`·`sceneAt`
- ✅ 3-9. 몸으로 만지기(내 제안, PC에서만) — 카메라 앞에서 손을 흔들면 벽이 반응. `utils/wallEye.ts`·`WallEyeButton.tsx`, 권한 헤더 `csp.mjs` `permissions`(기존 화면만 `camera=(self)`), 단위 7개·화면 흐름 4개 통과. **카메라 권한을 여는 것이라 운영 반영을 물을 때 따로 적는다.** 실제 웹캠은 미확인 커밋 a82017ca
- ✅ 3-10. 벽의 빛이 바닥에 비치게(내 제안) — 아래 줄에 지금 사진의 맨 아래가 뒤집혀 옅게 비친다. `components/explore/WallFloor.tsx`(사진이 바뀔 때 한 번만 96×10칸으로 그림), 아래 줄 글자는 `textHint`로 밝게(흰 사진이 비쳐도 4.5:1). 커밋 a82017ca
- ✅ 3-11. 기울여 만지기(내 제안, 휴대폰·태블릿만) — 휴대폰을 기울이면 구슬이 굴러 작품을 헤친다. `utils/wallTilt.ts`·`WallTiltButton.tsx`. 단추가 늘어 휴대폰 아래 줄은 두 줄(글자 / 단추)로. 단위 6개·화면 흐름 3개 통과, 전체 68개·단위 405개 통과. 실제 휴대폰과 아이폰 허락 창은 미확인
- ✅ 3-12. 작품마다 두 번째 공연(내 제안) — 작품이 다시 걸리면 다른 안무로 공연한다. `apps/wall/scripts/acts.gd` `AGAIN`, 전에 온 사람은 첫 공연도 절반은 두 번째부터(`Bridge.again`). 만화경의 색 번짐도 조금 줄임. 장면 묶음은 `wall/v6`에 다시 담음. (4f68922f)
- ✅ 3-13. 자판으로 만지기(내 제안, PC에서만) — 글쇠 자리가 곧 벽의 자리, 누르고 있으면 꾹. `utils/wallKeys.ts`, 디자인 문서 10절. (4f68922f)
- ✅ 3-14. 눈으로 다시 보고 고친 두 곳 — 둘러보기의 짧은 벽은 자판을 듣지 않는데 "자판을 쳐 보세요"가 나오던 것, "크게 보기" 때 오른쪽 아래 핀 단추가 벽 위에 남던 것(`.xw-big` 층 1002, 전부터 운영에 있던 것). 시험 `e2e/wall-keys.spec.ts`.
- 🔄 4. 검사 — 3-5까지: still·trace·effects 열두 점, `run.gd` 173개, soak(사진 36장, 메모리 그대로), 웹 단위 388·e2e 61 통과. 3-6부터는 다시
- 🔄 5. 영상·확인 카드 보냄(12-29 14:26 KST, "영상 속 새 첫 화면을 지금 올릴까요?") → 답 기다리는 중 → 운영 반영. 승인은 3729368e까지만 해당하고, 3-6부터는 따로 보여 드린다

## 현재 묶음 — 인커전, 멀리서 떨어지는 지구 (2026-12-29 09:12 KST, 브랜치 `claude/project-thread-2e3s2a`)
사용자 "인커전은 멀리서 다른 행성이 미세하게 떨어지는 효과가 있어야하는게 그게 부족한거 오늘 1시까지 최대한 퀄리티 올려서 작업해줘". 디자인 `DESIGN_PROMPT_incursion-room.md` "멀리서 떨어지는 또 하나의 지구".
- ✅ 저녁 하늘에 통째로 뜬 지구(지도·불빛·산줄기·구름·초승달 빛) → 천천히 떨어져 거꾸로 선 서울로 이어짐
- ✅ 떨어지는 조각, 내려앉다 떠오르는 재, 먼저 닿는 구름, 달아나는 새, 먼 곳부터 어두워지는 도시, 땅울림
- ✅ 단위 370·화면 흐름 59·운영 빌드 통과, 장면이 튀는 곳 없음(0.17~0.25초 간격으로 비교)
- ✅ 영상·비공개 시험판 전달 → 운영 반영 — 12-29 11:44 KST 사용자 카드 "운영에 올리기", cad111ca. 배포 뒤 자동 점검 통과, 운영 주소에서 PC·휴대폰 크기로 첫 화면과 떨어지는 장면들이 나오는 것 확인
- ⏸ 실제 그래픽카드·휴대폰 속도, 소리를 귀로 듣기, VR — 이 환경에서 확인 불가

## 이전 묶음 — 벽 작품 늘리기: 새 작품 아홉 (2026-12-28 22:20 KST, 브랜치 `claude/project-thread-qh1qpj`)
사용자 "게임 엔진 이용해서 더 많은 작업을 하고싶어 바로 진행해줘", "토큰을 최대한 사용해도 되니 최대한 퀄리티를 올려줘.내일 아침까지 … 아침 9시까지", "게임엔진 노력 최고 높게 해줘". 디자인 `DESIGN_PROMPT_wall-works.md`. `apps/wall`(Godot)만, 서버·표 변경 없음.
- ✅ 작품을 여러 개 거는 바탕 `scripts/piece.gd`(모래는 예전 그대로 — `run.gd` 51개·`effects.gd` 통과)
- ✅ 수면 `scripts/pond.gd` + `shaders/pond*` — 흐름·수압·물결 계산, 사진 원본으로 되돌아옴
- ✅ 비단·유리창·비늘·먹·현·유화·나비 — 작품마다 `scripts/<이름>.gd` + `shaders/<이름>*`
- ✅ 암실 `scripts/darkroom.gd` — 수면과 물 셈을 같이 쓴다(`scripts/water.gd`)
- ✅ 소리(작품마다 문지르기·넘어가기, 비·환풍기, 현의 음), 작품 고르기(1~9·0)·차례로 걸기
- ✅ 검사 — `run.gd` 87개, `still.gd` 열 작품 82개(멈춘 사진이 원본 그대로), `trace.gd` 18개(만지다 만 자리에 다른 사진이 남지 않음, 유리창 제외), `effects.gd`, `soak.gd`(메모리 그대로), 웹 단위 361·Playwright 58·운영 빌드
- ✅ 예전 버그 수정 — 창 크기가 바뀔 때 다른 사진으로 튀던 것, 모래를 살짝 만지다 멈추면 다음 사진이 그 자리에 남던 것(둘 다 전부터 운영에 있던 것, 12-29 운영에서도 고쳐짐)
- ✅ 영상(소리 포함 1920×1080), 윈도우·맥 시험판 0.3, 비공개 시험 페이지 — 프로젝트 파일 `wall/works/`
- ⏸ 실제 휴대폰·그래픽카드 속도, 빔프로젝터·카메라·센서, 소리를 귀로 듣기 — 이 환경에서 확인 불가
- ✅ 웹에서 보기·소리 켜기(`wall/v3`, `/exhibitions/wall/:piece`)
- ✅ 운영 반영 — 12-29 09:07 KST 사용자 카드 "운영에 올리기", c6c4b64. 운영 주소에서 열 점이 켜지고 손에 반응하는 것, 벽 파일과 소리가 저장소와 같은 것 확인. 다음에 벽을 고치면 `wall/v4`

## 이전 묶음 — 전시방마다 다른 인터랙션 (2026-12-28, 브랜치 `claude/project-thread-2e3s2a`)
사용자 "각 테마 마다 인터랙티브가 틀리면 좋겠어 기획해줘". 기획 `PLANNING_exhibition-interactions.md`.
- ✅ 기획 문서(방마다 동사 하나, 웹만·서버 변경 없음)
- ✅ 1단계 공통 부분 + 비·반딧불·후지산(12-28 사용자 카드 선택) — 작업 브랜치, 영상 전달
  - 메모: 단위 323·e2e 44 통과, 390 손가락 누르기 확인. 그리기 시간 차이 비 0%·반딧불 2%·후지산 9%(소프트웨어 그리기 기준). 실제 휴대폰·소리·VR 미확인
- ✅ 표현을 더 섬세하게(12-28 13:22 사용자 "표현력이 디테일한게 필요") — 기획서 맨 아래 "표현 다듬기"
- ✅ 1단계 운영 반영 — 12-28 13:41 사용자 카드 "운영에 올리기", master fast-forward(웹만)
- ⏸ 실제 휴대폰 속도·꾹 누르는 느낌·소리·VR 확인
- ✅ 모네의 하루 다시 만들기(12-28 13:45 사용자 "너무 단순해.. 다시해줘") — 연못 정원 + 걷는 만큼 해가 움직임. 작업 브랜치
- ✅ 모네 운영 반영 — 12-28 14:14 사용자 "운영에 올리기"
- ✅ 내려오는 지구 → "인커전"으로 다시 만들기(12-28 16:22 사용자, 릴스 분위기) — `PLANNING_incursion-room.md`, 작업 브랜치
- ✅ 인커전 운영 반영 — 12-28 17:25 사용자 카드 "운영에 올리기", 35df68be. 이어서 충돌 순간 멈칫함과 늦게 뜨던 제목 수정 6051582e
- ⏸ 2단계 나머지 파리·에도 / 3단계 솟는 물 — 사용자 확인 뒤

## 이전 묶음 — 핀의 단계별 안내 (2026-12-24 16:55 KST, 브랜치 `claude/project-thread-2443h0`)
사용자 "이어서 진행해줘" → 표가 필요 없는 다음 일. 디자인 `DESIGN_PROMPT_happy-app-guide.md` "단계별 안내".
- ✅ 301141b 서버 `happy_steps.rs` — 할 일별 단추 순서, 틀렸던 안내 문장 고치기
- ✅ 301141b 시험 — 안내에 적힌 단추 이름을 웹 소스와 대조(Rust 194+2, 계약 182 통과·1 건너뜀)
- ✅ 글로 하는 안내 운영 반영(e761dd1, 17:18 KST — health·Smoke·운영 답 확인)
- ✅ 화면에서 따라 하기(시안 B 선택 17:14 KST) — 웹 `HappyFollow.tsx`·`utils/happyFollow.ts`, 안내 문장·낱말 보완(서버)
- ⏸ 따라 하기 운영 반영 — 사용자 확인 필요(웹 master + API Render 둘 다, 스키마 변경 없음)
- 발견(안 고침): 웹에 모임 알림 화면(`/gatherings/notifications`)으로 가는 단추가 없다 — 메뉴 숫자 배지만 있음

## 이전 묶음 — 문의·예약 답장 준비 (2026-12-24 13:30 KST, 브랜치 `claude/project-thread-2443h0`)
사용자 카드 "문의·예약 답장 준비" → 시안 "B. 버튼으로 여는 답장 창". 디자인 `DESIGN_PROMPT_reply-draft.md`. 새 표 없음·모델 호출 없음.
- ✅ 서버 `reply_draft.rs`(문의·예약 초안, 규칙만) + 계약 `reply-draft.test.ts`
- ✅ 웹 `components/reply/ReplyDraftSheet.tsx` — 문의함·예약 관리(확정 뒤 확정 안내)
- ✅ 핀 답: 내 댓글 지우는 법, 답장 준비 안내
- 메모: 계약 181/182(1 건너뜀)·Rust 192·웹 단위 291 통과, 390·1280 화면에서 문의·예약·확정·실패 흐름 확인
- ✅ master 반영(3ed2dbd, Vercel Production 성공) + Render 배포(health `3ed2dbd`, readiness UP, Smoke 통과, 12-24 14:22 KST). 로그인한 화면은 운영에서 미확인

## 이전 묶음 — 해피 = 앱 길잡이·도우미 (2026-12-24 09:17 KST, 브랜치 `claude/project-thread-2443h0`)
사용자 "그럼 전체적으로 작성해서 추가해줘"(지식·기억·스킬). 기획 `PROMPT_happy-app-guide.md`.
- ✅ 지식: 앱 안내 표 47줄 `apps/api-rs/src/routes/happy_guide.rs` + App.tsx 경로 대조 테스트
- ✅ 스킬: `POST /api/happy/chat {text, screen?}` — GUIDE·SCREEN·NEXT·ERROR·AGENT(→ `happy_chat::answer`)·HELP, 로그인 선택(비로그인 10분 10번·회원 30번), 규칙이 못 읽으면 AI(`ai::HAPPY_GUIDE_SYSTEM`, 표 id만 고름)
- ✅ 기억①: 다음 할 일이 내 기록(문의·예약·약속·출사·사진 수)을 읽기 — 새 표 없음
- 메모: 계약 `happy-guide.test.ts` 5개 + 전체 177/178(best-ranking 알려진 무작위 실패, 다시 돌려 통과). 다음 = 입구 시안
- ✅ 웹: /happy·떠 있는 "AI 도움말"을 해피 하나로(3655c7e 운영 반영)
- ✅ 계약 테스트·평가표(질문 155개, 5755345 운영 반영)
- ⏸ 기억②(회원이 "기억해 줘"한 것 저장) — 새 운영 DB 표, 사용자 확인 필요
- ✅ 입구 모양 — 사용자가 "2. 렌즈 해피" 선택(3655c7e)

## 현재 묶음 — 전시 저장·공개·가격을 운영에 켜기 (2026-12-24, 브랜치 `claude/project-thread-rrt1nk`)
사용자 07:20 카드 "표 2개 추가하기"(전시장·사진 가격 표를 만들고, 웹 전시장에 로그인·저장·공개·가격을 붙여 운영에 올리기). 순서: 표 → master → Render.
- ✅ 웹 전시장에 로그인·저장·공개·가격, 공개 전시 주소 `/portfolio/:profileName/gallery`, 옛 도트 전시장 입구 숨김
- ✅ 운영 DB 표 `pixel_galleries`·`photo_sales`(2개 모두 RLS 켜진 것 확인, SQL은 CLAUDE.md 마이그레이션 블록 + RLS·권한 회수)
- ✅ master 864883a → Render 배포 → 운영 주소 확인
- ⏸ 실제 휴대폰에서 빠르기·조작 확인

## 이전 묶음 — 웹에서 걷는 전시장 + 조작 고치기 (2026-12-24, 브랜치 `claude/project-thread-rrt1nk`)
사용자 00:38 "이어서 진행해줘", 00:40 "운영에 올려줘", 00:47 "전시쪽 조작법이 불편하네 수정해줘", 00:51 "걷다가 사진보면 방향 전환이 힘듬". 디자인 `DESIGN_PROMPT_gallery-godot.md` 맨 아래.
- ✅ 방향 바꾸기(웹·윈도우·맥 시험판 0.9), 검사 `apps/gallery/tests/turn.gd`
- ✅ 웹 `/exhibitions/hall` — 관람·꾸미기만, 표가 필요한 저장·가격은 빼고 이 부분만 master로
- ✅ 서버 저장·가격 — 위 묶음에서
- ⏸ 실제 휴대폰에서 빠르기·조작 확인

## 현재 묶음 — 전시에 빛 효과 (2026-12-24 00:05 KST, 브랜치 `claude/project-thread-rrt1nk`)
사용자 "전시에 적용해줘"(게임 빛 효과 8가지 캡처). 디자인 `DESIGN_PROMPT_gallery-godot.md`·`DESIGN_PROMPT_home-exhibition-wall.md` "빛 효과".
- ✅ 진짜 전시장(Godot, 시험판 0.8) — 8가지, 하나씩 켜고 끄기(메뉴·F), 처음에는 6가지만 켬. master 미반영
- ✅ 첫 화면 사진 벽 — 번지는 빛·비네트만, 멈춘 사진은 그대로. 웹 장면 `wall/v2`(엔진은 `v1` 그대로). 이 부분만 master로
- ⏸ 실제 기기(휴대폰·윈도우·맥) 확인

## 현재 묶음 — 진짜 전시장: 남은 일 (2026-12-23 밤, 브랜치 `claude/project-thread-rrt1nk`, master·운영 미반영)
사용자 22:31 "작업 할 수 있는거 다 진행재줘".
- ✅ 카메라 검사 기준 바로잡기(ccb87d8), master 합치기(dee3983)
- ✅ 사진 판매 정보를 서버에 — 새 표 `photo_sales`(사진당 1행, 사진을 지우면 함께 삭제), `GET/PUT /api/photos/{id}/sale`(주인·관리자만), 공개 전시장 응답 `photos[].sale`
- ✅ 웹 "사진 정보 수정"에 가격·크기·판매됨, Godot 전시장이 다른 작가 전시에서 그 값을 읽음(웹에서 적기 → 전시장 프로그램에서 보기까지 로컬에서 확인)
- ⏸ 운영 반영 — `pixel_galleries`·`photo_sales` 표 추가 → master → Render 순서. 사용자가 전시장을 올리기로 하면 함께 확인
- ✅ 전시장 프로그램에서 로그인·서버 저장(사용자 23:12 "토큰 초기화되면 알아서 진행해줘") — 이메일 로그인(지금 있는 로그인 그대로), 내 전시장 불러오기·저장·공개(`/api/gallery/mine`), 해피니스에 올린 내 사진 걸기, 이 기기 사진은 저장할 때 올리기. 작업 브랜치에서만
- ✅ 어떻게 줄지 — 웹으로(12-24 위 묶음), 윈도우·맥 시험판은 그대로
## 현재 묶음 — 무료 AI DevOps 에이전트 (2026-12-23, 브랜치 `claude/project-thread-too5gg`)
사용자 12-23 22:28 결정 카드 "무료 에이전트부터". 순서와 사용자 결정 항목은 `docs/implementation-roadmap.md`.
- ✅ D1 설계 문서 6개(`docs/`) + 읽기 전용 로그 분석·상태 확인 `apps/ops-agent` (운영 연결·배포 설정 변경 없음)
- 🔄 D2 API JSON 로그·요청 번호·코드 줄·준비 상태 주소 운영 반영(d61ba21, 12-23). 남음: 실제 Render 로그로 확인(사용자가 파일로 저장)
- ✅ D3 이슈 → 수정 — 이슈 초안(`analyze --issues`)·`fix-issue` 스킬·수정 검사 `npm run review-change`. 심은 버그로 로컬 확인, 실제 GitHub 이슈·PR은 아직 없음. 토큰·API 키·GitHub 앱은 쓰지 않기로(추천안)
- ✅ D7 12-24 운영 DB에 출사 표 3개 생성(사용자 승인, `gathering_date_options`·`gathering_date_votes`·`gathering_photo_people` — 배포 직후 로그에서 없는 것을 발견, 모임 삭제·탈퇴가 실패하던 원인). 00:10 배치부터 오류 없음. 모임 삭제 트랜잭션 수정(f82fc11)은 다음 API 배포 때 운영 반영
- ✅ D6 사용자 12-23 카드 "둘 다 하기" — API 운영 배포 ✅(d61ba21), master 강제 push·삭제 막기는 ✅ 12-24 켬
- ✅ D4 마이그레이션 검토 `npm run review-migration`
- ✅ D5 쿠버네티스 DEV 차트 `infra/helm/happiness-dev` + `--cluster` — k3s에서 고장 5가지 확인. kind에서는 미실행

## 현재 묶음 — 다음 출사 날짜 투표 (2026-12-16, 브랜치 `claude/project-thread-2443h0`)
- ✅ 새 표 2개(Prisma) · Rust 경로 4개 + 마감 배치 · 웹 해피 카드·시트·폼 채우기 · 계약 3개 — `DESIGN_PROMPT_next-outing-date-vote.md`
- ⏳ 운영: 표 추가(사용자 확인 필요) → Render Manual Deploy → 확인 — 12-23 사진·태그 정리(ijls5h)·해피 AI 비서와 한 브랜치로 합침(56ecf98), 표 3개 SQL은 `/mnt/project-files/notes/outing-tables-prod.sql` 하나로
- ⏳ 모바일 모임 상세에 같은 카드(P1)

## 현재 묶음 — 전시 모드 5차 (2026-12-23 밤~24, 브랜치 `claude/exhibit-mode-bff`, 웹만·서버 변경 없음)
사용자 12-23 23:12 "토큰 초기화되면 알아서 진행해줘". 승인 없이 되는 웹만(새 표·Render 배포가 필요한 화면 관리·서버 재생 기록은 그대로 대기). 운영 반영은 사용자 확인 뒤. 디자인 `design/DESIGN_PROMPT_exhibit-mode.md` 5차.
- ✅ G1 여러 작업 이어 걸기 `work=5,8`(3732d8f) — 옵션 `works[]`(최대 6), 묶음(`Hang`) 단위로 섞기·두 장 묶기·이름 장, 준비 화면 "이어서 걸 작업 추가"·빼기, 지워진 작업은 빼고 나머지
- ✅ G2 이 기기 재생 기록(3732d8f) — 날짜별 튼 시간·장면 수·못 뜬 사진(이 기기 localStorage `exhibit_log_{프로필명}`, 14일), 준비 화면 맨 아래 접힌 칸, 지우기는 두 번
- ✅ G3 휴대폰 흰 벽 + QR(3732d8f) — 600px 이하 흰 벽에서 사진 틀을 QR 아래로
- ✅ 시험 — tsc 0, 단위 35파일 172, 빌드(인라인 스크립트 검사 통과), E2E 29(새 `exhibit-hang.spec.ts` 6), 화면 390/1280 가로 넘침 0·페이지 오류 0(글꼴 CDN 차단·일부러 깨뜨린 사진 404뿐)
- ✅ 운영 반영(92b613e, 12-23 23:32 KST) — 사용자 12-23 23:30 카드 "운영에 올리기". master는 ec0cd90 그대로여서 fast-forward, Vercel Production 성공·Web guard 통과, health `commit` 92b613e, 운영 스크립트에 5차 코드(`exhibit_log_`·"이어서 걸 작업") 확인, 운영 3화면 390/1280 가로 넘침 0·페이지 오류 0. 되돌릴 기준 ec0cd90. 운영에 작가 주소가 없어 실제 재생은 운영에서 못 봄, 실기기·TV 미확인
- 메모: 코드는 한 커밋(세 항목이 같은 파일을 고침). BFF·기기 저장 구조는 그대로(작업마다 따로 받아 화면에서 이어 붙임)

## 현재 묶음 — 전시 모드 4차 (2026-12-23 밤, 브랜치 `claude/exhibit-mode-bff`, 웹만·서버 변경 없음)
사용자 12-23 22:31 "작업 할 수 있는거 다 진행해줘". 승인 없이 되는 것만(새 표·Render 배포가 필요한 화면 관리·재생 기록은 그대로 대기). 새 항목은 모두 선택·기본 꺼짐, 설정은 주소에. 운영 반영은 사용자 확인 뒤.
- ✅ F0 버그(운영에 있음, `move=1`일 때만) — 천천히 움직이는 사진이 작아질 때 바로 앞 사진의 가장자리가 테두리처럼 비쳤다. 겹침 구조를 "화면을 덮는 판 + 그 안에서 움직이는 사진 틀"로 바꿈. 같은 재현 절차로 전(남색 테두리)·후(벽 색만) 확인 + E2E
- ✅ F1 방향이 다른 사진 두 장씩 `pair=1` — `frames.ts`(사진 → 장면), 재생 훅을 장면 단위로
- ✅ F2 이름 장 `intro=1`
- ✅ F3 흰 벽 `wall=white`
- ✅ F4 준비 화면 "TV에 거는 법"
- ✅ 시험·화면·문서 — tsc 0, vitest 140/140, 빌드(CSP 검사) 통과, E2E 23/23(새 7개), 390·1280 가로 넘침 0·페이지 오류 0. F0~F4는 같은 파일(ExhibitPlayer)의 구조를 함께 바꿔 한 커밋으로 묶음
- 메모: 12-23 22:56 사용자 카드 "운영에 올리기" → master 7476b2f 운영 반영(Vercel Production·Web guard 성공, 운영 6화면 390·1280 확인, 올라간 스크립트에 4차 코드 확인). 운영에 내 페이지 주소가 있는 작가가 없어 실제 재생은 운영에서 못 봄. 실기기·TV 미확인. 화면 관리(S4)·재생 기록(S5)은 그대로 승인 대기

## 현재 묶음 — 전시 모드 3차 "이어서 발전" (2026-12-23, 브랜치 `claude/exhibit-mode-bff`, 웹만·서버 변경 없음)
사용자 12-23 21:16 "계속 발전하는 개발해줘". 모두 준비 화면의 선택 항목이고 기본값은 지금과 같다(꺼짐). 설정은 계속 주소에.
- ✅ T1 순서 섞기 `order=shuffle` — 날짜로 고정해 섞는다(같이 넘기기 화면끼리도 같은 순서, 날마다 달라짐)
- ✅ T2 천천히 움직이기 `move=1` — 사진이 아주 느리게 커지거나 작아진다(오래 켠 화면이 덜 지루하고 같은 자리에 덜 머문다). 움직임 줄이기 설정이면 끔
- ✅ T3 작가 페이지 QR `qr=1` — 구석에 포트폴리오(작업을 걸면 그 작업) 주소 QR. 인코더는 직접 만든다(라이브러리 추가 없음)
- ✅ T4 설명판 — 제목 보이기를 켜면 제목 아래에 작가 이름(작업을 걸면 작업 제목도)
- ✅ T5 둘러보기 › 전시 › 작가 전시 카드에서 전시 모드로 가는 길
- ✅ 마무리 — 타입 오류 0, 단위 128/128(전시 17), E2E 16/16(새 4), 화면 7장 390/1280 가로 넘침 0·오류 0, 화면의 QR을 판독기로 읽어 주소 일치. 남은 것: 실기기·TV 미확인
- ✅ 운영 반영(1~3차 한 묶음) — 사용자 12-23 21:52 "운영까지 배포해서 검증까지". master 32b25a3 → a0692a6(fast-forward), Vercel Production 성공, Web guard 통과(운영 커밋 a0692a6·기존 화면·스크립트·새 화면 nonce·BFF), 운영 7화면 × 390/1280 직접 열어 200·가로 넘침 0·CSP 위반 0(클라우드에서 글꼴 CDN·사진 저장소는 막혀 사진은 못 봄). **운영에 내 페이지 주소가 있는 작가가 없어 실제 사진 재생은 운영에서 못 봄**(`/exhibit/없는주소` 안내 화면까지만). 되돌릴 기준 32b25a3

## 현재 묶음 — 전시 모드 2차 (2026-12-23, 브랜치 `claude/exhibit-mode-bff`, `PLANNING_exhibit-screens.md`)
- ✅ S1 시간표 재생 · S2 기기 저장(끊겨도·껐다 켜도) · S3 여러 화면 같이 넘기기 (웹만, 이번 커밋 — 단위 110·E2E 11 통과, 실제 TV·운영 미확인)
- ⏸ S4 화면 관리 · S5 재생 기록 — 새 표와 API가 필요해 사용자 확인 뒤
- ⏸ 운영 배포 — 아래 E6과 함께, 사용자가 결과를 본 뒤
- ✅ master(956a5dd — 사진 벽 `/`·섹션 막대·솟는 물) 합침: 충돌 4곳(문서 2·`vercel.json`·`_headers`), 벽 엔진용 `'wasm-unsafe-eval'`·1년 캐시를 `csp.mjs`·`next.config.mjs`로 옮김, E2E 1개 추가(12/12)

## 현재 묶음 — 전시 모드 · App Router · BFF · 배포 지키기 (2026-12-23, 브랜치 `claude/exhibit-mode-bff`)
- ✅ E1 웹을 정적 내보내기 → Next 서버 모드로(App Router·BFF의 바탕, SPA 화면은 그대로)
- ✅ E2 BFF `GET /api/bff/exhibit/{프로필명}` · ✅ E3 전시 모드 `/exhibit/{프로필명}` — `design/DESIGN_PROMPT_exhibit-mode.md`
- ✅ E4 정책 3화면(`/privacy`·`/terms`·`/account-deletion`) App Router 이전
- ✅ E5 운영 배포 뒤 자동 점검·되돌리기(`web-guard.yml`) + 화면 오류 수집
- ⏸ E6 **사용자가 결과를 보고 확인한 뒤** 운영 배포·확인(웹만 — API·DB 변경 없음)
- 메모: 픽셀 전시장·Godot 전시장·사진 벽(브랜치 `claude/project-thread-rrt1nk`, 운영 보류)과는 별개 기능이다.

## 현재 묶음 — 둘러보기 섹션 막대 + 비로그인 전시 (2026-12-23, 브랜치 `claude/explore-section-modes`)
- ✅ 섹션 막대(`?tab=`) · 전시 섹션(솟는 물 + 작가 전시) · `/exhibitions/spring-water` — `PLANNING_explore-section-modes.md`
- ✅ master 반영(웹 자동 배포) — 사용자 12-23 18:08 "운영에 올리기". 그 사이 master에 들어온 사진 벽(전시 모드 `/`)과 합침: 막대 아래 첫 섹션 맨 위에 사진 벽, 전시 섹션에 사진 벽 링크
- ⏸ `claude/exhibit-mode-bff`(TV 자동 재생 전시 모드)는 아직 master 밖 — 12-23 그 브랜치에 이 master를 합쳐 둠(`npm ci` 통과, 위 묶음 참고)
- ⏳ 다음: 실제 휴대폰 속도 확인, 두 번째 방, 작가 전시 카드 → 전시 모드(`/exhibit/:작가?work=`) 연결

## 현재 묶음 — 해피니스 첫 화면에 전시장 (2026-12-23, 브랜치 `claude/project-thread-rrt1nk`)

사용자: "해피니스 앱에 전시장 추가하는데 이것 메인으로 해서 로그인 안해도 볼 수 있게 해줘." 문서 `design/DESIGN_PROMPT_home-exhibition-wall.md`.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 사진 벽을 브라우저용으로 뽑기 | `apps/wall/tools/pack_web.sh`, `apps/web/public/wall/v1` |
| 2 | ✅ | `/explore` 맨 위에(로그인 전·후), 공개 사진으로 채우기 | `ExhibitionWall.tsx`·`wallEngine.ts`·`wallPhotos.ts` |
| 3 | ✅ | 전시 모드 — happiness.io.kr로 들어오면 화면 가득 전시부터 | `pages/ShowPage.tsx`(`/`), 사용자 12-23 17:48 |
| 3-1 | ✅ | 운영 반영 | 웹과 `apps/wall`만 master로(픽셀·진짜 전시장은 브랜치에 남김) |
| 4 | ⏳ | 실제 휴대폰·PC·사파리에서 부드러운지 | 세션에는 그래픽카드가 없어 확인 불가 |
## 현재 묶음 — 출사 뒤 사진·태그 정리 A안 (2026-12-21, 브랜치 `claude/project-thread-ijls5h`)
사용자가 시안 A(해피가 한 장씩 묻기) 선택. 디자인 `design/DESIGN_PROMPT_outing-photo-credits.md`, 캔버스 https://claude.ai/artifact/5usQ6DeTZx1dByVyRQSQmq
- ✅ 새 표 `gathering_photo_people`(Prisma `20261221000000_gathering_photo_people`, 로컬 적용) — **운영 DB 반영은 사용자 확인 후, 표 → master → Render 배포 순서**(탈퇴·게시물 삭제가 새 표를 지워서 표 없이 배포하면 500)
- ✅ Rust API `gathering_photo_credits.rs` — `GET /api/gatherings/{id}/photo-credits`, `PUT …/photos/{photoId}`(나온 사람, 올린 사람만·참여자 20명까지), `PUT …/consent`(OK|NO, 표시된 본인만), 알림 `PHOTO_TAGGED`(올린 사람당 안 읽은 것 하나), 게시물 삭제·탈퇴 정리. 계약 `photo-credits.test.ts`
- ✅ 웹 `/gatherings/:id/credits`(`GatheringCreditsPage` — 허락·한 장씩 묻기·인스타 꾸러미), 이야기 탭 입구 `PhotoCreditsEntry`, 규칙 `utils/photoCredits.ts`(단위 테스트), 알림 화면 `PHOTO_TAGGED`
- ⏸ 운영 반영 — 사용자 승인 대기(표 추가 → master → Render)
- ⏳ 모바일(P1): 알림·허락 버튼부터

## 지난 묶음 — 실제 전시장(그라운드시소 등)에 올릴 인터랙티브 전시 (2026-12-23, 브랜치 `claude/project-thread-rrt1nk`)

사용자: "나중에 큰 전시장? 인터랙티브한 곳 그라운드 시소 그런데서 내것을 사용하게 하고싶어... 다시 기획안 작성해줘". 요약 `PLANNING_interactive-exhibition.md`.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 기획안 | 원본은 Claude 문서(링크는 요약 문서) |
| 2 | ✅ | 벽 하나 시제품(깨우기·헤치기·멈추기) | 사용자 선택 "Godot로 벽 하나 바로 만들기"(12-23 15:51). `apps/wall/`, 검사 51개·쌓임 없음·윈도우·맥·리눅스 내보내기. 실제 카메라·센서·빔프로젝터·8시간은 미확인 |
| 2-1 | ⏸ | 흰 벽에 쏴 보고 다듬기 | 사용자: 시험판 써 보기, 실제 사진 10~20장, 윈도우 PC 사양 |
| 3 | ⏳ | 벽과 바닥, 센서, 언리얼 | 사용자 윈도우 PC 사양 확인 뒤 |

## 지난 묶음 — 진짜 전시장: 사진에 집중되게 (2026-12-23, 브랜치 `claude/project-thread-rrt1nk`)

사용자: "바로 보이면 사진에 집중이 안됨. 다시 해줘". **master·운영 미반영(보류).**

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 가격·이름표·하트·쪽지·메뉴를 평소에 숨기고 i·메뉴를 눌렀을 때만 | `gallery_ui.gd` `set_about`·`set_menu`, `room.gd` `tell` |
| 2 | ✅ | 작품 앞에 서면 눈높이 정면, 둘레 조명·말소리 가라앉음 | `main.gd` `_gaze`, `lights.gd` `hush` |
| 3 | ✅ | 규칙 230, 눌러 보기 PC·휴대폰 크기 각 92 | 카메라 검사는 ccb87d8에서 실제 벽 치수로 재게 고쳐 실패 0 |

## 지난 묶음 — 진짜 전시장: 가격·인스타그램 (2026-12-23, 브랜치 `claude/project-thread-rrt1nk`)

사용자: "인스타그램 정보도 볼 수 있고 사진 가격 같은것도 보는게 있을 수 있는데 그런 부분도 추가 해줘". **master·운영 미반영(보류).**

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 작품 정보·고치기·작품 목록과 가격, 벽 이름표 가격·빨간 점, 입구 @아이디 | `work_card.gd`, 이 기기에만 저장 |
| 2 | ✅ | 공개 전시장 응답에 `owner.instagramId` | `pixel_gallery.rs`·계약, 표 변경 없음 |
| 3 | ✅ | 규칙 230, 눌러 보기 PC·휴대폰 각 69, 전시장 계약 5, 로컬 실제 API로 작가 전시 열기 | 실기기 미확인 |
| 4 | ✅ | 사진 가격을 서버에 저장(다른 사람에게도 보이게) | 작업 브랜치까지. 운영 표 추가는 전시장을 올릴 때 함께 확인 — 맨 위 묶음 |

## 지난 묶음 — 진짜 전시장(Godot) 3단계: 만지고 반응하기 (2026-12-23, 브랜치 `claude/project-thread-rrt1nk`)

사용자: "인터랙티브하게 좀 더 만들 수 없어? 너무 별거 없어 보이네..". 설계 `design/DESIGN_PROMPT_gallery-godot.md` "3단계". **master·운영 미반영(보류).**

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 조명 분위기·하나씩 켜기·다가가면 밝아지기, 유리문 열리기 | `lights.gd`, `[shader_globals]` |
| 2 | ✅ | 좋아요·한마디·작은 지도·끝 장면 | `store.gd`(이 기기에만), `mini_map.gd` |
| 3 | ✅ | 말 걸기·같이 보기, 가벽 밀기, 의자, 사진 찍어 걸기 | `crowd.gd`·`acts.gd`·`viewfinder.gd` |
| 4 | ✅ | 규칙 검사 208개, 새 기능 PC·휴대폰 각 44개, 예전 목록 각 21개(카메라 1개 실패는 그대로), 작가 전시장 각 3개 | 실기기·소리 미확인 |
| 5 | ✅ | 윈도우·맥 시험판 0.3 | 서명 없음, 실제 PC·맥 미확인 |

## 지난 묶음 — 진짜 전시장(Godot) 2단계 (2026-12-23, 브랜치 `claude/project-thread-rrt1nk`)

사용자: "전시장 더 게임엔진을 사용해서 만들어줘". 설계 `design/DESIGN_PROMPT_gallery-godot.md` "2단계". **master·운영 미반영(보류).**

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 전시장 1·고르기, 다른 관람객, 의자, 소리 | `crowd.gd`·`floor_plan.gd`·`sounds.gd` |
| 2 | ✅ | 내 사진 넣기, 이 기기에 저장, 바닥 4종 | `store.gd` |
| 3 | ✅ | 규칙 검사 172개, PC·휴대폰 크기로 눌러 보기 각 21개, 작가 전시장 각 3개 | 흉내 서버, 실기기 미확인 |
| 4 | ✅ | 카메라 검사 기준 바로잡기 | ccb87d8 — 칸이 아니라 벽·가벽 겉면까지 실제 거리로 잰다(10cm 안이면 실패). 가장 가까운 자리 0.20m |
| 5 | ✅ | 윈도우·맥 시험판 | 서명 없음, 실제 PC·맥 미확인 |
| 6 | ⏸ | 서버 저장·로그인, 사용자에게 주는 방법, 운영 반영 | 사용자 결정 |

## 지난 묶음 — 진짜 전시장(Godot) 1단계 (2026-12-22, 브랜치 `claude/project-thread-rrt1nk`)

사용자: "전시장 html로 만들지 마" → "게임 엔진으로 새로" → "픽셀 디자인 말고 진짜 전시장처럼 해줘." `apps/gallery/`에 Godot 4.8로 새로 만든다. 기존 도트 전시장은 그대로 둔다. 설계 `design/DESIGN_PROMPT_gallery-godot.md`. **master·운영 미반영(보류).**

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 전시장 2 규칙(모양·가벽·액자·길찾기) | `scripts/hall.gd`, 검사 50개 |
| 2 | ✅ | 방·조명·관람객·걷기·원본 보기 | `room.gd`·`visitor.gd`·`main.gd` |
| 3 | ✅ | 가벽 놓기·밀기·돌리기·빼기, 액자 걸기·떼기·사진 바꾸기, 되돌리기 | `tests/shots.gd`가 실제 마우스 입력으로 확인 |
| 4 | ✅ | 작가 전시장 불러오기(작은 사진 → 누르면 원본), 휴대폰 세로 화면 | 흉내 서버로 확인, 실제 서버·실기기 미확인 |
| 5 | ✅ | 윈도우 실행 파일 내보내기 설정(`export_presets.cfg`) | 서명 없음 — 윈도우 실기 미확인, 같은 설정의 리눅스 판은 떠서 화면 확인 |
| 6 | ⏸ | 전시장 1, 서버에 저장, 사용자에게 주는 방법(앱·윈도우·웹) | 1단계 모습을 사용자가 본 뒤 |

## 지난 묶음 — 픽셀 전시장 3D 캐릭터 시점 (2026-12-21, 브랜치 `claude/project-thread-rrt1nk`)

사용자(22:49, "3D에서 캐릭터가 보이는 시점을 넣을까요?"에 "해줘"). 3D로 걷기에 내 캐릭터가 보이는 시점(뒤에서 따라가는 카메라)을 더한다. 설계 `design/DESIGN_PROMPT_pixel-gallery.md` "3D 캐릭터 시점". 서버·표 변경 없음. **master·운영 미반영(보류).**

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 따라가는 카메라 계산(벽에 막히면 다가옴)·캐릭터 그림 방향 고르기 + 단위 테스트 | `room3dLogic.ts` `chaseRun`·`chaseCam`·`spriteDir`, 테스트 4개 |
| 2 | ✅ | 3D 방에 캐릭터(도트 그림 4방향·걷는 발)·그림자·시점 전환 | `PixelRoom3D.tsx` — props `avatar`·`third`, 방을 다시 만들지 않고 바뀜 |
| 3 | ✅ | 관람 화면 — "내 눈으로 보기 ↔ 내 캐릭터 보기" 단추(기기에 기억), 캐릭터 고르기 단추 | `PixelGalleryPage.tsx` — `pixel_3d_cam` |
| 4 | ✅ | 검증(타입·단위·빌드·390/1280 화면)·문서·커밋 | tsc 통과·단위 147·빌드 통과·화면 PC/휴대폰 오류 0·가로 넘침 0. 화면을 보고 카메라 거리 2.4→3.2m(발이 아래 단추에 가려서). 스크린샷 `v12-*`. 실기기 미확인 |

## 지난 묶음 — 픽셀 전시장 기본 그림 액자 (2026-12-21, 브랜치 `claude/project-thread-rrt1nk`)

사용자(19:10) "기본 사진 이렇게 있다가 실제 사진을 추가하면 사진 크기는 썸네일 크기로 있고 클릭 시 원본이 나오게". 읽은 뜻: 새 전시장에는 기본 그림이 걸린 액자가 미리 있고, 작가가 그 자리에 실제 사진을 걸면 액자에는 작은 사진(썸네일)만 보이며, 액자를 누르면 원본이 열린다. 설계 `design/DESIGN_PROMPT_pixel-gallery.md` "기본 그림 액자". 표 변경 없음(layout_json 안 `photoId: 0`). **master·운영 미반영(보류).**

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 기본 그림 액자 — 전시장별 기본 자리(`defaultFrames`), `photoId 0` = 기본 그림(우리가 그린 도트 그림 6종), 서버 저장 규칙(0 허용·공개는 실제 사진 1장 이상) | 웹 `galleryLogic.ts`·`pixelArt.ts`, Rust `pixel_gallery.rs` |
| 2 | ✅ | 꾸미기 — 기본 그림 액자를 누르면 사진 고르기, 숫자·문구 | `PixelGalleryEditPage.tsx`·`RoomEditorCanvas.tsx` |
| 3 | ✅ | 관람 — 기본 그림은 도장·다음 사진·지도에서 빼고, 액자를 누르면 걸어가서 원본 사진 창을 바로 연다(위에서 보기·3D) | `PixelRoom.tsx`·`PixelRoom3D.tsx`·`PixelGalleryPage.tsx` |
| 4 | ✅ | 검증(Rust 단위·계약, 타입·단위·빌드·390/1280 화면)·문서·커밋 | 이번 커밋. 화면 확인 중 휴대폰에서 사진 고르는 창이 바로 닫히던 문제 발견·수정(`BottomSheet`·`PhotoModal`) |

## 지난 묶음 — 픽셀 전시장 3D로 걷기 (2026-12-21, 브랜치 `claude/project-thread-rrt1nk`)

사용자 "인터넷에 3D 전시장이 있던데" → 견본(three.js, 아티팩트) → "가능한 방법으로 계속 진행"(Talos Engine은 초대제·윈도우 전용이라 못 씀). 관람 화면에 3D 보기를 더한다 — 같은 전시장 자료, 서버·표 변경 없음, 꾸미기는 그대로 2D. 설계 `design/DESIGN_PROMPT_pixel-gallery.md` "3D로 걷기". **master·운영 미반영(보류).**

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 3D 방 부품 `PixelRoom3D.tsx`(three 0.187.0, 이 부품만 따로 내려받음) — 벽·가벽·출입문·바닥 4종·액자 조명·해피, 1인칭 걷기·둘러보기·누른 곳으로 걷기·다음 사진 | 견본 `pixel-gallery/3d-sample/main.js`를 옮김 |
| 2 | ✅ | 관람 화면에 "3D로 걷기 ↔ 위에서 보기" 전환(기기에 기억), 선명하게 보기, 3D 조작 안내, 도장·사진 창·지도·다음 사진 그대로, WebGL 실패 시 위에서 보기로 | `PixelGalleryPage.tsx` |
| 3 | ✅ | 검증(타입·단위·빌드·390/1280 화면)·문서·커밋 | 한 커밋(이번 커밋)으로 올림. tsc 통과, vitest 140, 빌드·CSP 통과, Playwright(소프트웨어 WebGL) PC·휴대폰 걷기·돌기·다음 사진·도장·지도·전환·WebGL 없음. 실기기 미확인 |

## 지난 묶음 — 픽셀 전시장 그림 다듬기 (2026-12-21, 브랜치 `claude/project-thread-rrt1nk`)

사용자 "디자인은 좀 아쉽다, 스킬에서 게임 쪽 찾아서 반영". 게임 스킬은 설치된 것·내 스킬에 없음(skills.sh 막힘 → 허용 요청). 설계 `design/DESIGN_PROMPT_pixel-gallery.md` "그림 다듬기". 서버·표·조작 변경 없음.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 방 그림 — 벽 높이(앞면·윗면), 바닥 결, 그림자, 액자 입체, 조명(관람만) | `pixelArt.ts` `drawRoom(…, {lit})`·`drawFloor`·`drawLights`, 벽·가벽은 칸 단위 밝기 |
| 2 | ✅ | 움직임 — 걷기 통통, 안 본 액자 반짝임·도장 표시, 액자 앞 테두리, 먼지 | `PixelRoom.tsx` — `seen` prop·`setSeen`, 발 그림자, 카메라는 바닥 점(`anchor`)을 따라감 |
| 3 | ✅ | HUD 도트 패널 — 카드·단추·지도·확대, 도장 수 튀기 | `PixelGalleryPage.tsx` `pixelBox` |
| 4 | ✅ | 검증(타입·단위·빌드·390/1280 화면)·문서·커밋 | typecheck·vitest 130·build 통과, 흐름 39줄 통과·가로 넘침 0·페이지 오류 0, 바닥 4종 확인. 스크린샷 `v7-*` |
| 5 | ✅ | 게임 스킬 대조(skills.sh 허용 후) — `game-feel`·`game-ui-ux` 복사, 도장 효과를 사진 창 닫은 뒤로, 번쩍·"+1", 액자 앞 눌림, 차가운 그림자 | typecheck·vitest 130·build 통과, 흐름 39줄 통과·가로 넘침 0·페이지 오류 0. 스크린샷 `v8-*` |

## 지난 묶음 — 픽셀 전시장 PC·휴대폰 편의 (2026-12-21, 브랜치 `claude/project-thread-rrt1nk`)

사용자 "pc/mobile 편의성이 있을텐데 그런 부분도 고려해서 더 발전시켜줘". 설계 `design/DESIGN_PROMPT_pixel-gallery.md` "PC·휴대폰 편의". 서버·표 변경 없음.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 관람 조작 — 계속 걷기(키 누르고 있기·끌어 걷기), 확대·축소(휠·두 손가락·단추) | `PixelRoom.tsx`, `useRoomKeys.ts` |
| 2 | ✅ | 관람 — 다음 사진 ›(한 바퀴 길), 큰 지도, PC 단축키 안내, 진동 | `galleryLogic.ts` `tourOrder` |
| 3 | ✅ | 꾸미기 — 격자 상자를 화면 높이 안에, 윗줄(되돌리기·다시 하기·확대)·아랫줄(가벽 단추) | |
| 4 | ✅ | 꾸미기 — PC 단축키, 마우스 올린 칸·가벽 미리 보기 | |
| 5 | ✅ | 검증(타입·단위·빌드·390/1280 화면)·문서·커밋 | 웹 typecheck·vitest 130·build 통과, Playwright 390/1280 관람·꾸미기 조작 확인(`v6-*`), 가로 넘침 0. 화면에서 고친 것: Enter가 '다음 사진' 단추를 다시 누르던 것, PC 가벽 단추 줄이 저장 막대에 가리던 것, 휴대폰 가벽 단추 두 줄 |

## 지난 묶음 — 픽셀 전시장 캐릭터 고르기 (2026-12-21, 브랜치 `claude/project-thread-rrt1nk`)

사용자 "캐릭터를 먼작귀가 엄청 많은데 선택할 수 있게 가능할까?" → 먼작귀(치이카와) 그림·이름은 저작권 때문에 쓰지 않고, 우리가 그린 작고 귀여운 동물 12종을 고르게 한다. 표 변경 없음(avatar_json 안에 `kind`·`fur` 칸만 추가).

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 동물 12종 도트 그림(`pixelArt.ts` `drawAnimal`) + 공유 타입 `kind`·`fur` | 사람(0) + 토끼·곰·고양이·강아지·햄스터·다람쥐·여우·판다·펭귄·병아리·개구리·코알라 |
| 2 | ✅ | Rust 검증(`AVATAR_PARTS`에 kind 13·fur 8) + 단위·계약 테스트 | 옛 저장분은 kind 없음 = 사람 |
| 3 | ✅ | 꾸미기 캐릭터 탭 — 종류 고르기, 동물은 털 색·목도리 색 | |
| 4 | ✅ | 관람 화면 — 방문객이 내 캐릭터 고르기(이 기기에 저장, 걷던 자리 유지) | |
| 5 | ✅ | 검증·스크린샷·문서·push | cargo 157+2 · 계약 162 통과/1 건너뜀 · 웹 vitest 126 · 화면 390/1280 넘침 없음, 스크린샷 `pixel-gallery/shots/v5-*` |

## 지난 묶음 — 픽셀 전시장 3차: 노들 전시장 1·2 + 가벽 (2026-12-21, 브랜치 `claude/project-thread-rrt1nk`)

사용자 "노들섬 홈페이지 전시장 1, 2 참고해서 다시. 기본 벽은 있고 가벽을 추가하고 밀어서 옮길 수 있게. 계획안 다시 쓰고 바로 진행". 계획 `design/DESIGN_PROMPT_pixel-gallery.md` "3차". 표는 그대로(layout_json 안 모양만 v2).

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 계획안 — 1관 837㎡(32×24, 가벽 14)·2관 492㎡(24×20, 가벽 8), 한 칸 ≈ 1.125m | 평면도는 cdn.nodeul.org 막힘 → 넓이 맞춘 직사각형 |
| 2 | ✅ | 규칙(`galleryLogic.ts`) — 전시장 틀, 가벽 놓기·밀기·끌기·돌리기·빼기, 액자 같이 움직이기 + 단위 테스트 | 단위 24개 |
| 3 | ✅ | 공유 타입 v2 + Rust 검증(room으로 벽 다시 만들기, 가벽 개수·겹침) + 계약 테스트 | cargo 157+2, 계약 전체 162 통과 |
| 4 | ✅ | 꾸미기 화면 — 전시장 고르기, 도구 4개, 선택 막대, 끌어서 화면 이동·크게 보기 | |
| 5 | ✅ | 그리기(꾸미기·관람) — 흰 가벽, 출입문 | |
| 6 | ✅ | 검증·스크린샷·문서·push | Playwright 390·1280: 가로 넘침 0, 가벽 추가·끌기·돌리기·전시장 바꾸기·되돌리기·저장, 스크린샷 `pixel-gallery/shots/v3-*` |
| 7 | ✅ | 평면도 보고 모양 다듬기(4차) — 한 칸 1.25m, 1관 26×30·2관 26×18 ㄱ자, 고정 벽·기둥·출입문, 바깥 어둡게, 출입문 액자 불가 | 웹 단위 25(전체 124)·cargo 157+2·계약 162 통과, Playwright 390·1280 가로 넘침 0, 스크린샷 `pixel-gallery/shots/v4-*` |

## 현재 묶음 — 픽셀 전시장 2단계 (2026-12-21, 브랜치 `claude/project-thread-rrt1nk`)

사용자 "프롬프트 읽어서 바로 해줘 … 무료 웹 엔진으로" → Phaser 4, "바로 작업 진행해줘" → 추천 A안(위에서 보는 방). 시안 https://claude.ai/artifact/Rya9rGNbZDBd6w4zkJ8wo2, 디자인 `design/DESIGN_PROMPT_pixel-gallery.md`. **새 표 `pixel_galleries` 운영 반영·master·Render 배포는 사용자 확인 후**(탈퇴가 새 표를 지우므로 표 → master → 배포 순서).

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 표 `pixel_galleries`(Prisma + migration `20261221100000_pixel_galleries`, 로컬만) | 운영 반영 전 확인 |
| 2 | ✅ | API(Rust `pixel_gallery.rs`) — 공개 `GET /api/portfolio/{p}/gallery`, `GET/PUT /api/gallery/mine`, 포트폴리오 응답 `pixelGallery`, 탈퇴 시 삭제, 계약 `pixel-gallery.test.ts` 4개, 공유 타입 `gallery.d.ts` | 계약 전체 162 통과 |
| 3 | ✅ | 웹 관람 화면 `/portfolio/:profileName/gallery`(Phaser 4, 지연 로드 약 410KB gzip) — 걷기·액자 보기·관람 도장·해피·미니맵·목록 보기 | |
| 4 | ✅ | 웹 꾸미기 화면 `/gallery/edit` — 벽·액자·지우기·시작 자리·되돌리기·방 크기·바닥·저장·공개·미리 걸어 보기 + 캐릭터 만들기 | |
| 5 | ✅ | 진입점(공개 포트폴리오 왼쪽 아래 "픽셀 전시장", 내 작업 "꾸미기 →" 카드) | |
| 6 | ✅ | 검증(Rust 단위 156·계약 162·웹 타입·테스트 118·빌드·Playwright 390/1280)·문서·push | 스크린샷 프로젝트 파일 `pixel-gallery/shots/` |
| 7 | ⏸ | 3단계: 모임 디스코드 링크·노들섬 모임 전시 / Discord Activity / 모바일 진입 | 사용자 확인 후 |

## 현재 묶음 — 앱 /admin 기능 6가지 (2026-12-16, 브랜치 `claude/project-thread-jpa64l`)
- ✅ 회원 상세 · 댓글 관리 · 태그 관리(실제 데이터) · 시스템·통계 · 접속 기록 · 공지·배너·팝업(새 표 `notices`) — `PLANNING_admin-subdomain.md` 2차
- ⏳ 운영: `notices` 표 추가(승인됨) → Render Manual Deploy → 확인

## 현재 묶음 — 인터랙션 UI 8가지 (2026-12-15, 브랜치 `claude/project-thread-lg8yx6`)
- ✅ 웹 공통 부품 6개 + 화면 적용 (`design/DESIGN_PROMPT_interaction-patterns.md`)
- ⏳ 모바일(Expo)에 같은 패턴 — 사용자 확인 후

## 현재 묶음 — 보안 강화 (2026-12-13, 브랜치 `claude/project-thread-i3b4ac`)

사용자 "진행중 작업 다 해주고, 끝나면 보안쪽 강화해줘". 넘겨받은 후보(카카오·네이버 500, react-router v6 권고, 웹 CSP 없음, 의존성) + 직접 훑기. **IP 헤더(`APP_TRUSTED_PROXY_HOPS`)는 바꾸지 않는다.** 인증 동작이 바뀌는 9번은 사용자 확인 후 master. API 운영 반영은 Render Manual Deploy.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 공개 문의 — IP 제한·길이 검사(긴 값 500)·받는 사람 확인·작가별 알림 메일 상한, 메일 한도에 비밀번호 재설정 몫 남기기 | 4173b4a — 공개 폼으로 하루 메일 100통을 다 써서 재설정 메일이 막힐 수 있었다 |
| 2 | ✅ | 가입·이메일/주소 확인 IP 제한, 로그인 이메일 빠짐 500 → 400 | 4173b4a — 가입 1시간 20(같은 와이파이 여럿 가입 고려)·로그인 10분 30·확인 10분 60(주소당) |
| 3 | ✅ | 업로드 — multipart 필드 수·크기 상한, folder 허용 문자 | 4173b4a |
| 4 | ✅ | 남의 사진을 내 작업·납품 세트에 넣기 막기, 사진 주소 http(s)만, 납품 다운로드 링크 safeHref | 4173b4a·33db220 |
| 5 | ✅ | 카카오·네이버 실패 500 → 400/401/503, 웹 콜백 state 검사 | 4173b4a·33db220 — 계약 테스트의 500 기대값 수정, 소셜 로그인 주소당 10분 30번 |
| 6 | ✅ | 웹 react-router-dom v7 | 10bfc0d — 7.18.7, `useTransitions={false}`로 v6처럼 바로 전환. Playwright 13개(보호 화면→로그인→원래 화면, 직접 열기 5, 메뉴 3, 뒤로, 없는 주소) |
| 7 | ✅ | 웹 CSP — Turbopack 인라인 스크립트 때문에 webpack 빌드로, vercel.json·_headers | cf28ab9 — postbuild 인라인 스크립트 검사, vercel.json buildCommand 고정, 36화면×2폭 위반 0. **master 반영은 사용자 확인 후**(웹 자동 배포) |
| 8 | ✅ | 의존성 — mcp-server `npm audit fix`, 모바일 minimatch는 기록 | 092a67d — vitest 3.2.7 → 4.1.12(웹·API·어드민, tinypool RCE·mocker 권고, 개발 도구만) → audit 0. mcp-server는 zod 3 → 4(주요 버전) 1건 남김(로컬 stdio 전용), 모바일 minimatch 중간 3건은 --force 필요라 남김. 잠금 파일은 npm 10 버그(edgesOut)로 npm 11에서 만들고 npm 10 `npm ci`로 확인 |
| 9 | ✅ | (인증 — 확인 후) 네이버 이메일 연결 조건, 정지 회원 refresh 거절, 비밀번호 변경 시 다른 기기 로그아웃, Apple 토큰을 주소 # 뒤로 | 3bdca8d — 네이버는 @naver.com만 실제 주소(그 밖은 자리 이메일), 정지 회원 refresh 423 A006(SQL로 정지해도), 비밀번호 변경 시 지금 기기만 남김(관리자가 바꾸면 전부), Apple `#accessToken=`(웹은 #·? 둘 다 읽고 주소에서 지움). 계약 152·단위 135. **master는 사용자 확인 후** |
| 10 | ✅ | 검증·문서(SECURITY_AUDIT_2026-12-13)·master | 문서 451a351. 검증: API 단위 135·계약 152, 웹 97·빌드, 어드민 10·빌드. 사용자 확인(12-13 결정 카드 "master에 합치기") 후 master 451a351(fast-forward), 웹 Vercel 자동 배포. API는 Render Manual Deploy 대기 |
| 11 | ✅ | 슬라이드쇼 임베드 — `/portfolio/*/slideshow`만 다른 사이트 iframe 허용, 임베드 코드 주소를 실제 주소로 | (이번 커밋) `vercel.json`: 일반 규칙을 `/((?!portfolio/[^/]+/slideshow$).*)`로, 슬라이드쇼만 `frame-ancestors *`·X-Frame-Options 없음(같은 CSP). `_headers`도 같은 뜻(`! X-Frame-Options`). 임베드 코드 주소 = 지금 사이트 주소(예전 app.example.com), 이름 인코딩·title 이스케이프·lazy, 어두운 창 위 안 보이던 검정 버튼 → 흰 버튼, 복사 실패 안내. iframe 안 슬라이드쇼는 다른 화면으로 옮기지 않고 "전체 보기 ↗" 새 탭, PDF·임베드 버튼 숨김. 확인: routing-utils로 경로별 헤더(슬라이드쇼 2개만 허용, 끝 `/`·하위·다른 화면은 DENY), 다른 출처 iframe Playwright(슬라이드쇼 보임·둘러보기 막힘), 웹 테스트 99·빌드 CSP 검사 |
| 12 | ✅ | 비밀번호 변경·재설정·모든 기기 로그아웃 시 다른 기기 access token도 바로 거절 | (이 커밋) Redis `pwdcut:{회원}` = "초:남길 jti"(TTL = access 수명 30분), 가드는 `bl:`와 MGET 한 번(요청당 명령 수 그대로, MGET 실패 시 예전 EXISTS), 같은 초 발급은 통과. 스키마 없음. 계약 auth 2개(지금 기기 200·다른 기기 401·재로그인 200 / 재설정·allDevices), 단위 `token-cut` 4 |
| 13 | ✅ | mcp-server zod 3 → 4 | (이번 커밋) zod 4.6.7(MCP SDK 1.32.2가 `^3.25 \|\| ^4.0` 지원, 코드 변경 없음). 확인: `npm audit` 0건, `npm run build`, stdio로 initialize·tools/list(5개 입력 스키마 정상)·잘못된 입력 거절·로컬 API 호출 |
| 14 | ✅ | 모바일 minimatch 중간 3건 | (이번 커밋) `npm audit fix --force`는 expo를 52로 내리는 안이라 대신 `overrides`로 `@expo/fingerprint`의 minimatch만 10.2.6 → 11.0.13(최신 @expo/fingerprint도 ^10이라 고친 버전이 없음, 10.x엔 수정판 없음). 빌드 도구 의존성이라 앱 번들엔 안 들어감. 확인: `npm audit` 0건, fingerprint 해시 전후 같음(963ba6e…, 출처 37개), 기본 무시 패턴 35개 × 파일 1,601개 매칭 결과 10↔11 차이 0, `npm run typecheck`, `npx expo export --platform web` Exported. expo 업그레이드 때 overrides가 아직 필요한지 다시 볼 것 |

## 현재 묶음 — API Rust 전환 (2026-12-11, 브랜치 `claude/project-thread-gsapat`)

사용자 "로그인쪽도 다 보안 때문에 해줘" → "끝나면 api는 다 전환해줘". 12-09 "TS 유지" 결정을 뒤집음. 계획 `PLANNING_rust-migration.md`.
Rust 앞단 + 안 옮긴 경로는 같은 컨테이너의 TS로 프록시, 단계마다 계약 테스트. 운영 반영(Render Docker 전환·로그인 전환·컷오버)은 그때마다 사용자 확인.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| R0 | 🔄 | Apple 로그인 구멍 수정(TS) — 가짜 id_token으로 남의 이메일 계정 로그인 | af2f1e3, 단위 8·계약 oauth/auth 통과, 12-11 사용자 승인으로 master 반영 — 운영은 Render Manual Deploy(사용자) 대기 |
| R1 | ✅ | `apps/api-rs` 뼈대: 앞단 보안 처리·프록시·공통(응답·오류표·시간·client IP) | cf5ba00 — Rust 앞단 경유 계약 139/139, TS API_FRONT 모드 |
| R2 | ✅ | 로그인·인증 Rust로 + 보강(토큰 버전·refresh 해시·Naver 이메일 — 토큰 버전은 12-14 master의 `pwdcut`으로 바꿈) | R2a bd4522a(가입·로그인·refresh·로그아웃·중복 확인·비밀번호·역할·정지 + 토큰 버전·refresh 해시) · R2b(소셜 4종·계정 찾기 4종·Resend 메일, 네이버 @naver.com만, 재설정 응답 시간 같게) — Rust 경유 계약 143/143, 양방향 서버 간 통과. 운영 전환은 사용자 확인 후 |
| R3 | ✅ | 사진 올리기·이미지 변형·결 분석 Rust로 | 7f24e69 `POST /photos/quick·upload`, `/upload/image` — Rust 경유 계약 144개(1 skip 네이버 차단) 통과, 실사진 12종 TS와 평균 화소 차이 0.04~2.7/255(CMYK만 12~19), 분위기·대표색 같음(팔레트 마지막 색은 3장에서 다름 — 12-12 확인, README 부하 시험 절). TS 사진 4종도 EXIF 방향 반영, 정지 테스트를 토큰 버전 기준으로(같은 초 정지 시 흔들리던 것 — 12-14 master 판으로 되돌림) |
| R4~R8 | ✅ | 나머지 영역(공개 조회 → 소셜 → 업무 → 모임 → 캘린더·SSE·배치·어드민) | 영역마다 계약. R4a 사진 조회 9경로(`photo.read`) — 계약 사진 3파일 18개 통과, TS와 응답 비교 168개 중 167개 같음(반복 쿼리 이름만, b70fe19). R4b 시리즈 13경로(`series`) — 계약 전체 143개 Rust 앞단 통과, TS와 응답 비교 293개 같음(64비트 넘는 id만, edce2e0). R4c 포트폴리오 3경로(`portfolio`, "직접 구성" 검증기 포함) — 계약 전체 143개 통과, TS와 응답·저장값 비교 596개 같음(본문 파서 차이 3개만). 옮긴 GET 경로의 깨진 본문·깨진 주소 글자 차이 수정, 화소 상한을 master와 같은 1억 2천만으로 + TS 4억 화소 머리 우회 수정(ba6c8a5). R4d 포트폴리오 콘텐츠 21경로(`showcase` — 추천사·언론·수상·가격표·브랜드·뉴스레터) — TS와 응답 비교 1,432개 같음(64비트 넘는 id만, 0cb7097). R5a 사진 쓰기 11경로(`photo.write` — 등록·수정·삭제·순서·태그·좋아요·저장·공유, 삭제 시 Storage 변형 정리) — 계약 전체 145개 Rust 앞단 통과(베스트 포토 순위는 무작위 연도가 예전 실행과 겹칠 때 TS도 실패하는 테스트), TS와 응답·저장값·Storage 요청 비교 3,710개 같음(반복 쿼리 이름·BIGINT 밖 id만). R5b 팔로우·피드·댓글·차단 13경로(`social`) — 계약 전체 145개 Rust 앞단 통과, TS와 응답·저장값 비교 230개 같음(반복 쿼리 이름·BIGINT 밖 id만). 함께: Prisma `skip`의 아래 32비트 처리(`prisma_skip`)로 사진 목록 큰 `page` 값 차이 수정, 응답 실수 표기를 `JSON.stringify`와 같게. R5c 신고 7경로(`report`)·무드보드 9경로(`moodboard`) — 계약 전체 145개 Rust 앞단 통과, TS와 360개 비교 같음(감사 로그 행 포함). 함께: 관리자 경로 감사 로그(`require_admin_audited`) — R4b 시리즈 추천에 빠져 있던 것 보완, Prisma `take`도 아래 32비트. R6a 문의 5경로(`inquiry`)·납품 9경로(`delivery`) + 실시간 신호 다리(`/internal/events`, `INTERNAL_TOKEN`) — 계약 전체 145개 Rust 앞단 통과(문의 배지 신호 포함), TS와 509개 비교 같음(BIGINT 밖 경로 id만). R6b 예약 13경로(`booking` — 예약 가능일·신청·확정·거절·취소·체크리스트·수금·가용 시간·차단 날짜) — 계약 전체 145개 Rust 앞단 통과, TS와 응답·저장값 406개 비교 같음(BIGINT 밖 경로 id, 404 메시지 속 주소만, 9f62f17). R6c 약속 13경로(`meet` — 요청·응답·가능 날짜·확정·장소·취소·완료·메시지, 신호 다리 필요) — 계약 전체 145개 Rust 앞단 통과(약속 신호 포함), TS와 응답·저장값 330개 비교 같음(BIGINT 밖 경로 id만, 30ec12f). R6d 분석 6경로(`analytics` — 방문 기록·요약·일별·인기 사진·인기 작업·장르) — 계약 전체 145개 Rust 앞단 통과, TS와 응답·저장값 713개 비교 같음(폼 `a[b]=` 본문만 — 알려진 차이). R7a 모임 핵심 18경로(`gathering` — 목록·상세·만들기·수정·삭제·참여·대기자 승격·참여자·모집 마감·장소 투표·알림, 신호 다리 필요) — 계약 전체 145개 Rust 앞단 통과, TS와 응답·저장값·알림 736개 비교 같음(반복 쿼리 이름, Express 경로 대소문자 무시만 — 알려진 차이). R7b 예매 도우미 4경로(`gathering.ticket` — 예매 정보·예매처 시각·다시 묻기·좌석 메모, Node `localeCompare`를 ICU로 재현) — 계약 전체 145개 Rust 앞단 통과(베스트 포토 순위는 예전 실행 연도와 겹쳐 TS도 실패), TS와 응답·저장값·알림 653개 비교 같음(같은 이름·구역 결과끼리 순서만 — 알려진 차이). R7c1 모임 피드·앨범·좋아요·댓글·Instagram 9경로(`gathering.post`) — 계약 전체 145개 Rust 앞단 통과(베스트 포토 순위는 예전 실행 연도와 겹쳐 TS도 실패), TS와 응답·저장값·알림 332개 비교 같음(반복 쿼리 이름·BIGINT 밖 id만). R7c2 출사 시작/종료·베스트 포토·스토리·내 기록 11경로(`gathering.snapday`, 신호 다리 필요)·색 사냥 2경로(`gathering.color`) — 계약 전체 145개 Rust 앞단 통과(베스트 포토 순위는 예전 실행 연도와 겹쳐 TS도 실패), TS와 응답·저장값·알림 465개 비교 — 같은 상태는 모두 같음, 짝 데이터 사이 "내 표" 순서(정렬 없는 조회의 물리 순서)만 다름. R7d1 모임 AI — 출사 추천 2경로·소개 추천(`gathering.ai`)·해피 6경로(`gathering.helper`, 신호 다리 필요), 공통 AI 안전장치 `src/ai.rs`(GUIDE_ai-agent-security 그대로) — 계약 전체 145개 Rust 앞단 통과, 가짜 Gemini로 TS와 응답·Gemini 요청 바이트·저장 행·알림 592개 × 3경우(키 있음·없음·AI_DISABLED) 다름 0(짝 없는 서로게이트 → U+FFFD만 알려진 차이), 연락처 가림 무작위 4만 개 같음(e4217c6). R7d2 예매 공지 읽기 1경로(`gathering.notice` — 공지 글·링크·캡처 → 규칙 또는 Gemini, 사진은 EXIF 빼고 다시 인코딩) — 계약 전체 145개 Rust 앞단 통과(베스트 포토 순위는 예전 실행 연도와 겹쳐 TS도 실패), 규칙 읽기·HTML 글 뽑기·정리를 TS 함수와 무작위 10만 5천 건 비교 같음, 가짜 Gemini·가짜 예매처로 TS와 응답·Gemini 요청·예매처 요청 315개 × 3경우 다름 0(짝 없는 서로게이트만). R7e 출사 투표·공휴일 16경로(`outing`, 신호 다리 필요 — 공휴일 조회·가져오기·등록·삭제, 월간 투표 만들기·고치기·후보·투표·마감·다시 열기·확정→모임·다시 알림) — 계약 전체 145개 Rust 앞단 통과, 가짜 공휴일 API로 TS와 응답·저장값·알림·공휴일 API 요청 775개 + 10초 넘김·키 없음 경우 다름 0(404 문구 속 경로 id만 다름), 0년 날짜 삭제 500까지 맞춤, 모임 핵심 비교 736개 다시 돌려 다름 0. R8a 회원 계정 6경로(`auth.account` — 정보·통계·관리자 목록·검색·프로필·탈퇴)·AI 태그(`photo.autotag`, 가짜 Vision)·hello·기능 플래그(`basic`, CANARY) — 계약 전체 145개 Rust 앞단 통과(베스트 포토 순위 무작위 연도 겹침 1개는 다시 돌려 통과), TS와 응답·저장값·Vision 요청 바이트 695개 × 2경우(Vision 키 없음·있음) 다름 0(BIGINT 밖 id만). 함께 고침: 본문 읽기를 body-parser와 같게(BOM·공백만 본문·깨진 UTF-8·짝 없는 서로게이트 — 모든 Rust 영역), 계정 검색·재설정 확인에서 값이 없을 때 500 → 400. `/actuator/health`는 R9까지 TS. R8b 캘린더 7경로(`calendar` — 내 일정 JSON·.ics, 일정 하나 .ics, 구독 주소 만들기·끊기·피드, `src/ics.rs`) — 계약 전체 145개 Rust 앞단 통과(베스트 포토 무작위 연도 1개는 다시 돌려 통과), TS와 응답·저장값 648개 × 2경우(`PUBLIC_API_URL` 없음·있음) 다름 0(Host 없는 요청만 — 앞단 hyper 차이로 README에 적음, 날것 `<`·`"` 주소 400·ETag 없음도). R8c 챗봇 2경로(`assistant` — 공개·로그인, Gemini)·운영 화면 4경로(`admin.ops` — 숫자·문의·예약·모임) — 계약 전체 145개 Rust 앞단 통과(베스트 포토는 로컬 DB에 쌓인 무작위 연도 겹침이라 TS도 같은 실패 → 옛 테스트 행을 옮긴 뒤 양쪽 통과), 가짜 Gemini로 TS와 응답·Gemini 요청·감사 로그 1,058개 × 4경우(키 있음·없음·공백 키·`AI_DISABLED`) 다름 0(짝 없는 서로게이트만). 이메일 가림을 TS처럼 UTF-16 두 칸으로(R8a 회원 목록도 같이). R8d 배치 작업 7개(`batch` — 납품 만료·예약 만료·약속 완료·모임 상태 전환·모임/예매 오픈 리마인더·이번 달 모집 소식·출사 투표 마감, TS `@Cron`과 같은 UTC 일정) — 시작 스크립트가 `owner batch`로 TS·Rust 중 한쪽만 돌게(실패하면 TS), `happiness-api-rs batch <작업|all>`로 한 번 실행. 계약 전체 145개 Rust 앞단 통과, 같은 시나리오 DB 두 벌에 TS `run-batch.mjs`·Rust를 작업 7개 + 전체로 돌려 표 15개(알림 126건 포함) 비교 다름 0, 일정표 단위 테스트(db32a1d). R8e 실시간 신호(`events` — `GET /api/events/stream` + 신호 버스를 Rust로, TS가 처리한 경로의 신호는 TS가 `EVENTS_FORWARD_URL`로 Rust에 넘김, `RUST_DISABLE=events`면 예전 방향, `owner events`) — 계약 전체 145개 Rust 앞단 통과, `events.test.ts`는 세 설정(기본·TS가 문의·약속·모임 처리·TS 버스) 통과, 같은 탐침 19종을 Rust 버스/TS 버스로 돌려 다름 0(오류 응답 ETag만), 25초 ping·토큰 만료 닫힘 같음. 비교 중 찾아 고친 앞단 문제 2개: 다른 메서드 응답에 axum이 붙이던 `Allow`(R1부터 모든 Rust 경로), TS로 넘긴 HEAD 뒤 연결 재사용으로 다른 사람 요청이 멈추던 것. **TS 경로 245개 중 Rust에 없는 것은 `GET /actuator/health` 하나(R9에서 옮김)** |
| R9 | 🔄 | 컷오버·TS 제거 | **12-12 사용자: 운영 반영 보류**(운영은 TS 그대로, 다시 하자고 할 때 아래 ①부터). **12-12 재검증(사용자 "이어서 해주고 테스트해줘")**: master의 TS 새 변경 없음, 계약 146/146(함께·Rust만, 서버 간 토큰 호환 포함), TS와 바이트 비교 약 15,000개 새 차이 0, 배치 7개 다름 0, SSE는 ETag 머리만(기록된 차이). 부하 시험(README) — 로그인 4배·메모리 약 5분의 1, 사진 동시 올리기 메모리 줄이는 수정(Docker `MALLOC_ARENA_MAX=2`, 본문 미리 잡기). **12-12 master 따라잡기**(f0dcddb "5라운드 발전"을 합침): 회원 링크 http(s)만 4곳(`src/safe_url.rs`)·여러 명 알림 한 번에 쓰기 15곳(`notify_many_safe`) — 계약 두 모드 145 통과, TS와 비교 약 6,900개 + 배치 7개 새 차이 0(README "master TS 따라잡기"). **12-14 master 따라잡기**(사용자 "이어서 다 작업해줘", 180c529 보안 강화·해피 맡기기를 합침): 주소당 제한·정지 회원 refresh 423·`pwdcut`(로그아웃 전체·비밀번호 변경·재설정)·소셜 400/503·문의 검사·사진 주소·업로드 상한·내 사진만 + 해피 맡기기 6경로·배치 `run_due` — `cargo test` 152, 계약 함께 159·Rust만 158(+1 skip), TS와 비교 맡기기 821·배치 낮/밤/아침·보안 1,054 차이 0, Apple 콜백 302 본문 예전 차이 고침(README "master TS 따라잡기 (12-14)"). **R9a 준비(브랜치)** ✅: TS 없이 도는 모드 `UPSTREAM_URL=none`(`API_TS=off scripts/start.sh`) — 없는 경로 404 C004·끝 `/` 하나 허용·Rust health·영역 하나라도 빠지면 시작 안 함. TS를 끈 채 계약 145 통과, 함께 도는 모드와 탐침 83개 비교 다름 4(대소문자 3·문자셋 1 — README 기록). `apps/api-rs/Dockerfile`(Rust+TS 한 컨테이너) + 루트 `.dockerignore` — 로컬 컨테이너로 계약 함께 모드 145·`API_TS=off` 145 통과, 쉬는 메모리 약 104MiB/4MiB. **12-14 사용자 결정 "1단계 진행" + "TS로 API는 하나도 안 남아도"** → 첫 배포부터 Rust만(`API_TS=off`, TS 코드는 되돌리기용으로 이미지에만 며칠 남김). Rust만 모드 DB 연결 기본 5 → 10(TS와 같게, 주소를 안 고쳐도 되게) — cargo 152, 계약 Rust만 157(+2 skip: 서버 간·밤 시간 배치). 운영 순서는 PLANNING_rust-migration 4-1. **12-15 운영 반영 ✅**: Render `happiness-api-ts` 소스를 공개 저장소 주소로 다시 고르며 Runtime Docker·Root 비움·`./apps/api-rs/Dockerfile`·`API_TS=off` → b2880d7 Live(11:32 KST), health `{UP, b2880d7}`, Smoke 모두 통과, 로그 ERROR 없음 — **운영 API는 이제 Rust만**. **남은 것**: 며칠 안정 확인 → TS 코드(`apps/api` 서버 부분·이미지의 TS 빌드) 삭제 |
| R10 | ✅ 71a45c1 | TS API 코드 삭제(운영은 12-15부터 Rust만) | 12-15 사용자 "이어서 작업해주고 끝나면 해결해줘" + 결정 카드 "지금 지우기" → master 71a45c1, Render Manual Deploy 15:38 KST Live(health `{UP,71a45c1}`, 없는 경로 404 C004, 로그 ERROR 없음, Smoke 49481082854 통과, master CI 전부 성공). 확인: cargo 단위 149 + 경로 대조 2, 계약 158 + 1 skip(로컬 Rust 8090), 컨테이너 계약 통과, 웹·모바일 타입 통과. 지움: NestJS `apps/api/src`·단위·어드민 계약·run-batch, 이미지의 TS 단계, Rust의 TS 프록시·RUST_DISABLE·owner·신호 다리, 쓰지 않는 `apps/admin`. 남김: Prisma 스키마·마이그레이션, 계약 테스트(배치는 Rust `batch` 명령으로), smoke·fake-supabase·prisma-baseline·backfill 스크립트 |

## 현재 묶음 — 5라운드 발전 (2026-12-12, 브랜치 `claude/project-thread-2986my`)

사용자 "프로젝트 5번 반복해서 발전해줘" → 라운드마다 점검 → 고치기 → 검증 → 커밋(→ master fast-forward). 큰 UI 변경·운영 DB·인증·배포 설정은 하지 않거나 확인받는다. Rust 전환·해피 재디자인은 다른 스레드라 손대지 않음. 주제는 라운드 시작 때 점검 결과로 확정.

| # | 상태 | 라운드 | 메모 |
|---|---|---|---|
| 1 | ✅ | 보안 — 사용자 링크(javascript: 주소)·로그인 후 돌아갈 경로·의존성 취약점·공지 링크 읽기 상한 | 7592cfb·775243e. 남김: 웹 react-router v6 권고 4건은 v7에서만 고쳐짐(SSR·redirect() 미사용, 경로는 isSafeInternalPath로 막음) — v7 이전은 별도 |
| 2 | ✅ | 지난 검증 남은 작은 것 + 접근성(Google 취소 안내, 위험 빨강 작은 글자 대비, 차트 푸른 회색 선) | 13c8a83 — 새 토큰 `dangerText`(웹·모바일), Google 취소 → 안내 + 돌아갈 주소 유지 |
| 3 | ✅ | 오류 안내 — 서버 사유가 가려지는 곳 | 4d7f8b3 — `utils/errorMessage.ts` `apiErrorMessage`(웹·모바일 같은 규칙), 실패해도 화면만 바뀌던 3곳, 흰 글자 위험 버튼 `dangerDark`. 남김: 카카오·네이버 로그인 실패가 500 C001(버튼은 꺼져 있음, 계약 테스트·Rust 비교가 500을 고정) |
| 4 | ✅ | 성능 — 겹치는 요청·알림 쓰기 | 5877984 — 웹 `utils/inflight.ts` `shareInflight`(같은 순간 같은 조회는 요청 하나 공유, 배지 3~4번 → 1번), 목록 사진 lazy, API `notifyManySafe`(여러 명 알림 createMany 한 번, 실패 시 한 명씩) 12곳 |
| 5 | ✅ | 타입·테스트 — 약속·무드보드 공유 계약 | ed3d29d — 약속 10·무드보드 9·회원 찾기 1경로 계약(서버 satisfies, 웹·모바일 원시 호출 0), 웹 회원 찾기 빈 상태·실패 안내·나 제외, 장소 저장 실패 시 편집 유지, 모바일 약속 실패 무응답 6곳 안내·장소 이름만 고치면 좌표가 지워지던 것. 남김: 웹 서비스 원시 호출 약 100곳(포트폴리오 쇼케이스·출사 투표·모임 하위·캘린더·인증) — T2 |

## 현재 묶음 — 앱 전체 검증·개선 (2026-12-11, 브랜치 `claude/project-thread-b5qdnd`)

사용자 "토큰 있는 거 다 써서 앱 검증하고 발전까지" → 모든 검증 명령 + 4역할(비로그인·모임장·참여자·관리자) × 390/1280 화면 순회 + 흐름(가입·로그인·Google·올리기·30초 출사·해피·공지 붙여넣기) + 보안 훑기. Rust 전환·해피 재디자인은 다른 스레드라 손대지 않음.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 검증 명령 전부(API·웹·어드민·모바일) | 타입 오류 2곳 수정(243c37d) |
| 2 | ✅ | 사진 디코딩 폭탄(작은 파일·거대한 화소) 막기 | sharp 입력 화소 상한 1억 2천만(3c2be6a), 이유 안내·일반 업로드도 저장 전 거절(f07be90) |
| 3 | ✅ | 화면 순회 수정 — 슬라이드쇼 상단 바, 공연 현장 버튼 문구, 로그인 오류 role=alert, 어두운 화면 버튼·스피너, 푸른 회색·파랑 하드코딩 → 토큰, 장르 배지 button, 신고 관리 표 가로 스크롤 | 3554261·1f711ab·9f9b0bf·c347ad0·5992854 |
| 4 | ✅ | 어드민 계약 테스트 시간 의존 실패(11.6일 주기) | 1d0e14a |
| 5 | ✅ | Render IP 판별 설정 다시 조사 | **결론: 지금 설정이 맞다**(12-13). Render 앞 Cloudflare가 클라이언트가 보낸 CF-Connecting-IP를 덮어쓴다. 12-11 추천(HOPS=1)은 Cloudflare 엣지 주소를 골라 모두가 한 제한 칸을 쓰게 되므로 철회, render.yaml·client-ip.ts에 경고 주석 |
| 6 | ✅ | 개선 제안(위험 글자 대비·Google 취소 안내) | 5라운드 스레드가 13c8a83으로 처리. 어드민 휴대폰 표(오류 없음·빡빡함)는 새 UI라 요청 시 시안부터 |

## 현재 묶음 — 해피 3단계 (2026-12-11, 브랜치 `claude/project-thread-2443h0`)

사용자 "남은 작업 다 진행해줘" → 남은 후보 5개. 날짜 투표·진짜 푸시는 새 표가 필요해 물었고 사용자가 **둘 다 미루기** 선택.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ⏸ | 모임 알림 비서함으로 합치기 | 시안 3개(캔버스 https://claude.ai/artifact/SP46j37JaLNGZSmX5HZ92m) 선택 대기 |
| 2 | ✅ | 카톡·메일로 보낼 문구(API·웹·모바일) | 단위·계약·Playwright 390/1280 넘침 0 |
| 3 | ⏸ | 한 줄로 모임 만들기 | 같은 캔버스 시안 선택 대기 |
| 4 | ⏸ | 다음 출사 날짜 투표 | 사용자 결정으로 미룸(새 표 필요) |
| 5 | ⏸ | 진짜 푸시 | 사용자 결정으로 미룸(새 표·외부 설정 필요) |

## 현재 묶음 — 해피 2단계 (2026-12-11, 같은 브랜치, `apps/api`·`apps/web`·`mobile`) ✅

사용자 "다 진행해줘" → 기획서 5절 P1 중 스키마 없이 되는 것. 반응은 따로 저장하지 않고 모임장에게 가는 알림(`HELPER_LATE`·`HELPER_NEXT`, related_post_id = 보낸 회원)으로 남긴다. 진짜 푸시(Expo/FCM 프로젝트 설정 필요)·날씨(무료 상업 API 없음)·해피 글 피드 저장은 하지 않음.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | API 신호 `GET/POST /gatherings/{id}/helper/signal(s)` — 조금 늦어요(시작 36시간 전~끝)·다음에도 갈래요(끝난 뒤), 참여자만·한 번 | 단위 17·계약 5(해피) |
| 2 | ✅ | 웹 해피 카드: 참여자 버튼, 모임장 카드에 늦는 사람·다음에도 올 사람 | 5279028, Playwright 390·1280 넘침 0 |
| 3 | ✅ | 모바일 모임 상세 해피(카드·묻기·더 모으기·신호·준비물 체크, 모임장 화면은 웹 링크) | typecheck·웹 번들(dev·운영) 통과, 웹 번들로 참여자·모임장 화면 확인 |
| 4 | ✅ | 검증·master 반영·문서 | 계약 전체 통과(업로드 4개는 환경 변수 빠뜨린 재기동 탓, 다시 띄워 통과) |

## 현재 묶음 — 모임 속 도우미 "해피" (2026-12-11, 브랜치 `claude/project-thread-rf5kz5`, `apps/api`·`apps/web`) ✅

"모임 앱 안의 일이 관리 부담이 되면 안 된다" → 컨셉안 3가지 중 **2. 모임 속 도우미**. 기획 `PLANNING_gathering-helper.md`, 디자인 `DESIGN_PROMPT_gathering-helper.md`. 스키마 변경 없음.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 기획서·디자인 프롬프트 | |
| 2 | ✅ | API 더 모으기(`helper/nudge` 미리보기·보내기) + 해피에게 묻기(`helper/ask`) | 272a11c, 단위 14·계약 4 |
| 3 | ✅ | 웹 이야기·정보 탭 + 해피 카드 + 묻기 + 같은 모임 다시 열기 | `HelperPanel`, `helperCards`(단위 7), 끝난 모임 인원 막대 경고 끄기 |
| 4 | ✅ | 검증(빌드·단위·계약·Playwright 390/1280) | 계약 137 통과, 화면 28장 가로 넘침 0. 겹치는 버튼(곧 시작 캘린더·진행 중 사진 올리기) 빼고 글만 |
| 5 | ✅ | master 반영·문서 갱신 | Render API는 Manual Deploy(사용자) |

## 현재 묶음 — 예매 도우미 A + C (2026-12-11, 브랜치 `claude/project-thread-a9bdcs`, `apps/api`·`apps/web`) ✅

Meta Muse식 "예약 돕는 에이전트" 요청 → 수동 보조 범위로 시안 A+C. 디자인 `DESIGN_PROMPT_ticket-helper-agent.md`.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | API 공지 읽기 `POST /gatherings/ticket-notice` + 다시 알리기 `ticket/nudge` | AI 보안 가이드 적용(SSRF·EXIF·untrusted·출력 정리), 단위 13·계약 2 |
| 2 | ✅ | 웹 A 공지 붙여넣기 → 칸 채우기 + 되돌리기 | `NoticePastePanel`, `applyNotice` |
| 3 | ✅ | 웹 C 예매 매니저 카드 | `TicketManager`, `managerPlan`, 알림 아이콘 2종 |
| 4 | ✅ | master 반영(사용자 승인 12-11) | Render API Manual Deploy는 사용자 |

## 현재 묶음 — 하단 시트 + 되돌리기 알림 C안 (2026-12-11, 브랜치 `claude/project-thread-vijzpm`, `apps/web`) ✅

GitHub 인기 레퍼런스(vaul·sonner 패턴, 라이브러리 설치 없음). 디자인 `DESIGN_PROMPT_bottom-sheet-toast.md`.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 공통 BottomSheet + toast/Toaster | `utils/toast.ts` 단위 테스트 3 |
| 2 | ✅ | 보드에 담기 적용 | 담기/빼기마다 알림 + 되돌리기 |
| 3 | ✅ | 검증·캡처·커밋·master 반영(사용자 요청) | typecheck·vitest 55·build, Playwright 390·1280 — 되돌리기·Esc·끌어내려 닫기·가로 넘침 0 |
| 4 | ✅ | 2차 시안(D 확인 시트·E 신고 시트·F PC 창+오류 알림) | 같은 캔버스 2차 줄 |
| 5 | ✅ | 확인창 `confirmDialog` + `ConfirmHost`, confirm 25·alert 31곳 교체, 신고 창 시트로 | 어드민 회원 삭제 이중 확인 추가 |
| 6 | ✅ | QA·master 반영(사용자 요청) | typecheck·vitest 58·build, Playwright 390·1280 사진 삭제·신고·겹친 모달 29개 + 어드민 이중 확인 14개 통과 |

## 현재 묶음 — 앱 편하게 쓰기 (2026-12-10, 브랜치 `claude/project-thread-lnzg51`, `apps/web`) 🔄 (7번 시안 선택 대기)

시안 캔버스 https://claude.ai/artifact/LsXoC65BBrTRsAwYWEB5zp — 사용자 "다 진행해줘" → 1~3번은 추천안 A.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 프로필 — 탭 4개(사진·저장·작업·출사 기록) + 톱니 설정 | 분석·예약은 업무로, 신고 내역은 설정 안 |
| 2 | ✅ | 문의함 — 상태 칩 + 메일로 답장·예약 만들기 | 답장 상태는 기기 localStorage(DB 칸은 사용자 결정) |
| 3 | ✅ | 모임 상세 — 지금 할 일 맨 위 + 준비 도구 접기 | |
| 4 | ✅ | 작은 수정 — 챗봇 버튼, 사진 상세 버튼, 메인 겹침, 업무 0 카드 | |
| 5 | ✅ | 빌드·390/1280 확인·커밋 | typecheck·vitest 47·build 통과, 7개 화면 가로 넘침 0·페이지 오류 0 |
| 6 | ✅ | 모바일 앱 '업무' 탭 | 사용자 A 선택 — 피드 탭 자리에 업무(0 아닌 카드 + 7일, 배지 = 새 문의+대기 약속), 피드는 둘러보기 '팔로우', 문의함 화면 새로 |

## 현재 묶음 — 사진 등록 = 업로드만 v3 (2026-12-06, 브랜치 `claude/project-thread-4l7ne0`, `apps/web`·`mobile`, 서버 변경 없음) ✅

기획 `PLANNING_upload-only.md`, 디자인 `DESIGN_PROMPT_upload-only.md`. 사용자 요청으로 QA 후 운영 반영까지.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 흐름 분석·기획·프롬프트 | 남은 군더더기 3개: 웹·모바일 첫 안내, 모바일 수정 화면 이미지 변경(자르기 강제·서버가 무시) |
| 2 | ✅ | 웹 — 첫 안내 시트 제거 | `UploadContext`·`UploadTray`, 로컬 API + Playwright 390·1280: 처음 ＋도 바로 파일 선택 창·2장 업로드 완료 |
| 3 | ✅ | 모바일 — 첫 안내 제거, 수정 화면 정보만 | `QuickUploadScreen`·`PhotoFormScreen`, typecheck·web export 통과(실기기 미확인) |
| 4 | ✅ | QA·master 반영·Vercel 확인 | |

## 현재 묶음 — 티켓 예매 쉽게 (2026-12-03, 브랜치 `claude/project-thread-6f3jxg`) ✅

시안 https://claude.ai/artifact/Kwu1nTXv2E7hkGu3wtiPdn → A(모임 하나로 합치기). `DESIGN_PROMPT_ticket-easy.md`.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 시안 3개 → A 선택 | |
| 2 | ✅ | API 알림 시점·예매 오픈 .ics + 웹 예매 카드 | 계약 122·단위 22, 웹 빌드, 390px 확인 |
| 3 | ⏸ | PR #10 닫기 여부 | 사용자 결정 |
## 현재 묶음 — 사진 올리기 v2 "고르면 끝" (2026-12-03, 브랜치 `claude/project-thread-klnwky`, `apps/web`·`mobile`, 새 API 없음) ✅

기획 `PLANNING_easy-photo-upload-v2.md`, 디자인 `DESIGN_PROMPT_quick-upload-v2.md`, 시안 A 선택. 사용자 요청으로 운영 반영.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 기획서·시안 3개 | A 고르면 끝 / B 작업부터 / C 덜어내기 |
| 2 | ✅ | 웹 — ＋ 즉시 사진첩, 전역 알림(묶기·되돌리기·다시), 처음 안내, 어디서든 끌어 놓기 | `contexts/UploadContext.tsx`, `components/upload/UploadTray.tsx` |
| 3 | ✅ | 모바일 — ＋ 탭 `QuickUploadScreen`(여러 장·자르기 없음·입력 칸 없음·서버 사유 표시) | `seriesApi.addPhoto` 본문 전송 버그 수정 |
| 4 | ✅ | 다음 — EXIF 찍은 날짜, 웹 알림에서 하나씩 빼기 | 2026-12-04: 파일 이름이 뜻 없으면 JPEG EXIF 찍은 날짜로 제목(날짜만 읽음, `readExifDate`), 알림 "하나씩 빼기"(대기·실패는 목록에서, 올라간 사진은 두 번 눌러 서버에서 지움). 390·1280 확인 |
| 5 | ⏸ | 장르 추천 | 근거로 쓸 값이 없음(사진 내용 분류 필요 — Gemini 비전 등은 비용·개인정보 결정이 필요해 사용자 확인 후) |

## 현재 묶음 — 사진 등록 쉽게 만들기 (2026-12-01, 브랜치 `claude/project-thread-kw5cpu`, `apps/web`·`apps/api`, 2026-12-01 master 반영(b348452))

기획 `PLANNING_easy-photo-upload.md`, 시안 https://claude.ai/artifact/SXkTNSLj9axk9vDkqQZUpR (A 한 화면 시트 추천 / B 마법사 / C 에디터 유지).

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 현재 흐름 분석 + 계획서 + 시안 3개 | 코드 변경 없음 |
| 2 | ✅ | P0 — 새 업로드 화면·여러 장·자동 값·완료 화면·첫 방문 안내 | 시안 A, 8절 2~4번은 추천안. 서버 `POST /photos/quick` 13ece1c, 웹 a1b47ae. master 반영 b348452 — API는 Render 수동 배포 필요 |
| 3 | ⏳ | P1 — EXIF·장르 추천·모바일 앱 같은 흐름·분석 이벤트 | P0 뒤 |
| 4 | ⏳ | P2 — 에디터 쉬운 모드·이어 하기 | `prompts/editor-easy-mode.md` |

## 현재 묶음 — 공연·전시 모임 + 티켓 예매 도우미 (2026-12-01, 브랜치 `claude/project-thread-nyy3b1`, master 반영 2f37da8, 운영 DB 반영 완료 12-01, Smoke 통과) ✅

기획 `PLANNING_gathering-performance-ticket.md`, 디자인 `DESIGN_PROMPT_gathering-performance-ticket.md`. 새 API·`apps/web`만(컷오버 후 운영). 자동 예매·좌석 자동 선택은 넣지 않음.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| P1 | ✅ | 스키마(Prisma 마이그레이션 + Spring 엔티티) + API(종류·예매 단계·티켓 요약·좌석 메모) | 계약 테스트 `gathering-ticket.test.ts` 5개 + 전체 119개 통과 |
| P2 | ✅ | 오픈 알림(리마인더 배치) | `GatheringTicketService.sendOpenReminders` — 리마인더 배치에서 호출 |
| P3 | ✅ | 웹 — 폼·상세 히어로·티켓 화면 | 390px 가로 넘침 0, 페이지 오류 0 |
| P4 | ✅ | 계약·단위 테스트, 빌드, 화면 확인, 문서 | 운영 스키마 반영·master 병합은 사용자 승인 대기 ⏸ |

## 현재 묶음 — 앱 전체 UI/UX 3회 반복 점검 (2026-11-29, 브랜치 `claude/project-thread-gaz3av`, master 반영은 사용자 확인 후)

기준 문서: `DESIGN_PROMPTS/design/DESIGN_PROMPT_ux-3-rounds.md`. 범위 웹 `frontend/` + 모바일 `mobile/` (`apps/web`은 다른 브랜치와 겹쳐 제외).

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 1라운드 — 깨진 화면·막다른 길 (시리즈 카드, 업무 탭, 없는 포트폴리오, 로그인 출구, 그라디언트) | 110a84c |
| 2 | ✅ | 2라운드 — 일관성·접근성 (라벨 연결, 빈 상태 버튼 색, 탭 활성 표시, 떠 있는 버튼 겹침) | 23d9b50 |
| 3 | ✅ | 3라운드 — 터치 영역·작은 글자·비로그인 첫 화면·모바일 앱(프로필 메뉴, 로그인 겹침) | 이 커밋 |

## 현재 묶음 — gRPC 대안 기획: API 타입 공유 + 실시간(SSE) (요청: "Grpc를 응용해서 프로젝트 개선이 가능한게 있을까" → 검토 결과 gRPC 대신 두 가지 추천 → "다 진행해줘", 2026-11-29)

범위: 처음엔 기획만 → 2026-11-29 사용자 "다 구현해줘"로 구현까지. 두 기획 모두 효과는 TS 컷오버(11b) 이후 `apps/api`가 운영을 맡은 뒤에 의미가 있다. 배포 설정·운영 DB·컷오버 진행은 하지 않고 질문으로 남긴다.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| G1 | ✅ | 큐 등록 + 현재 코드 확인 | Nest 컨트롤러는 DTO 클래스 없이 `Record<string, unknown>` 본문·수작업 응답 객체 → `@nestjs/swagger` 데코레이터로는 스키마가 거의 안 나온다. 30초 폴링은 웹 `MeetChat`·모바일 `MeetDetailScreen`·`GatheringNotifBadge` 3곳, 웹 헤더 배지는 로그인 때 1회만 조회 |
| G2 | ✅ | 기획: API 타입 공유 | `PLANNING_api-type-sharing.md` |
| G3 | ✅ | 기획: 채팅·알림 실시간(SSE) | `PLANNING_realtime-sse.md` |
| G4 | ✅ | 결정 | 사용자 "추천대로" → "다 구현해줘"(2026-11-29): 공유 타입 패키지, 모바일은 폴링 유지+백그라운드 정지, 배치 알림은 5분 재동기화 |
| T0 | ✅ | 타입 P0 — `packages/api-contract`(.d.ts) + api·web·admin·mobile `paths` 연결 + 각 앱 `typedApi`(apiCall/adminCall) + 경로 존재 단위 테스트(`apps/api` `npm run test:unit`) | `.d.ts`라 rootDir·번들 설정 변경 없음, dist에 계약 import 0건 확인 |
| T1 | ✅ | 타입 P1 — 회원 중복 확인·관리자 회원 목록·사진 목록·예약 13개·약속 수/메시지·알림 수 2개·어드민 회원 목록/상세 | 과거 버그 7종을 `@ts-expect-error` 회귀 파일로 고정(web·mobile·admin). **발견·수정**: 웹 가용 시간 저장이 bufferHours·bookingNote를 안 보내 서버가 0·null로 덮어씀(운영 `frontend/`도 같은 버그) |
| T2 | 🔄 | 타입 P2 — 나머지 경로 확장 | 1차: 문의(접수·수신함·읽음·삭제)·팔로우 6개·댓글 3개 — 서버 satisfies, 웹·모바일 전환, 재발 방지 2줄. 2차(2026-12-05): 사진 상세·비슷한 사진·등록·수정·삭제·좋아요·저장 9개(`PhotoRequest`·`PhotoMessage`), 웹·모바일 전환, 재발 방지 1줄(saveCount). 3차(같은 날): 시리즈 11개(`SeriesResponse`·`SeriesRequest`·`AppreciationState`), 웹·모바일 `res.data ?? res` 추측 9곳 제거, 재발 방지 2줄. 4차(같은 날): 모임 핵심 10개(목록·내 모임·상세·생성·수정·삭제·참여·취소·참여자·모집 마감, `GatheringResponse`·`SpringPage`), 추측 코드 17곳 제거, 재발 방지 2줄. 5차: 모임 피드·앨범·알림 10개 — **발견·수정: 웹 모임 알림 화면이 `isRead`를 읽어(서버 키는 `read`) 모든 알림이 늘 안 읽음으로 보였다**. 6차: 포트폴리오 3개(공개 조회·설정·템플릿 저장, `PortfolioResponse`·`PortfolioTemplate`), 웹 5화면(포트폴리오·슬라이드쇼·작업 노트·직접 구성·프로필 템플릿)과 모바일 슬라이드쇼를 `apiCall`로, 재발 방지 2줄(래퍼 없음·모르는 템플릿). 7차: 납품 9개(`DeliverySetResponse`·`DeliveryDetail`·`DeliveryCreateRequest`), 웹 서비스·모바일 목록 전환. **발견·수정 2건**: 납품 만들기 창이 만료 기간을 `expiryDays`로 보내(서버 키 `expiresInDays`) 어떤 기간을 골라도 링크가 1일 뒤 만료됐고, 같은 창이 사진 목록 래퍼(`{data,status}`)를 배열로 봐서 사진이 늘 0장이라 납품 세트를 만들 수 없었다. 같은 추측 코드 5곳(프로필·시리즈·정렬·사진 상세·어드민 순서)도 정리, 재발 방지 2줄. 8차: 분석 6개(`AnalyticsSummary`·`AnalyticsTopPhoto`·`AnalyticsTopWork` 등), 대시보드 상태 타입·배열 추측 제거, 좋아요·저장 KPI가 없는 키(`likesChange`)를 읽던 것을 명시적으로 "비교 없음"으로, 재발 방지 1줄. 9차: 앱 웹 `/admin`(운영 어드민) 11개 — 회원 권한·정지·삭제, 운영 숫자·문의·예약·모임 목록, 작업 추천, 신고 목록·처리. 서버 satisfies, 원시 `apiClient` 호출 0곳(태그 화면은 원래 목업), 재발 방지 2줄. 별도 `apps/admin`(운영에 안 띄움)의 `adminCall`은 그대로. 10차(2026-12-12, 5라운드 발전): 약속 10개·무드보드 9개·회원 찾기(`MeetResponse`·`MeetAvailabilityMap`·`moodboard.d.ts`), 웹·모바일 전환 — 모바일 장소 저장이 좌표를 지우던 것 수정. 11차(2026-12-14): 포트폴리오 신뢰 신호 22개 — 추천사·언론·수상·패키지·브랜드·뉴스레터(`showcase.d.ts`), 서버 satisfies, 웹 `portfolioApi` 원시 호출 0(뉴스레터도 apiClient로), 템플릿 3곳·작업 노트의 배열 추측 제거, 재발 방지 4줄. **발견·수정 3건**: 추천사·언론·패키지·브랜드 관리 화면(`PortfolioContentManager`)이 TS 전환 뒤 웹 어디에도 붙어 있지 않아 이 넷을 등록할 곳이 없었다 → 프로필 설정 "포트폴리오 내용"에 다시 연결. 그 화면의 언론·수상·브랜드 칸이 저장한 항목을 불러오지 않아 늘 빈 목록·삭제 불가였다 → 불러오기. 수상 종류가 영문(EXHIBITION)으로 보이고 장소 입력칸이 없던 것도. 12차(같은 날): 출사 투표·공휴일 16개(`outing.d.ts`), 서버 satisfies, 웹 `outingApi`·모바일 `outingApi` 원시 호출 0, 투표 화면 3곳·모바일 2곳 상태 타입, 재발 방지 3줄(응답 값·확정 시각·리마인드 결과). 13차(같은 날): 모임 하위 20개 — 장소 투표·출사 시작/끝·AI 출사 추천·베스트 포토·월간 순위·스토리·내 출사 기록·Instagram(`snapday.d.ts`), 서버 satisfies, 웹 `gatheringApi`·모바일 `gatheringApi` 원시 호출 0, 추측 코드 6곳 제거(출사 지도·AI 카드·스토리·순위·폼·모바일 Instagram), 재발 방지 4줄. 남은 원시 호출(12-14): 웹 48(`api.ts` 30·`authApi` 8·`calendarApi` 6·챗봇 2·업로드 1·예약 1)·모바일 21 — 다음은 캘린더·인증·사진 쓰기 순. 남은 것(2026-11-29 기준 대략): 웹 서비스 호출 약 147곳·모바일 68곳·어드민 148곳이 아직 타입 없음 — 사진 쓰기·시리즈·포트폴리오·모임·납품·분석·어드민 화면 순 |
| S1 | ✅ | SSE 서버 — `/api/events/stream` + 이벤트 버스 + 생산 지점 + 계약 테스트 | `src/events/`(버스 회원당 5연결·ping 25초·토큰 만료 시 종료), 생산 지점: 약속 요청·상태·메시지, 문의 접수·읽음·삭제, 모임 알림 생성·읽음. 계약 테스트 2개(Nest 전용) + 단위 3개 |
| S2 | ✅ | SSE 웹 — `useEventStream`, 헤더 배지, 약속 채팅 | `utils/eventStream.ts`(fetch 스트림, 탭당 1연결, 숨기면 닫음, 1s→60s 재연결, 5분 재동기화) + `hooks/useEventStream.ts`, `apiClient.refreshAccessToken()` 분리. Playwright(로컬 Nest): 상대 메시지 약 40ms에 표시, 헤더 배지 1→2 새로고침 없이, 서버 재시작 후 2초 안에 재연결 |
| S3 | ✅ | 모바일 — 앱 백그라운드에서 폴링 정지 | `hooks/useForegroundPolling.ts` — 약속 채팅·모임 알림 배지가 백그라운드에서 멈추고 돌아오면 즉시 1회 조회. typecheck·expo export 통과(실기기 미확인) |

## 현재 묶음 — 보안 강화 (요청: "보안쪽 강화하는 프롬프트 작성해서 바로 진행해줘", 2026-11-27)

프롬프트: `PROMPT_security-hardening.md`, 보고서: `SECURITY_AUDIT_2026-11-27.md`. 기반: 전체 기능 검증 수정 4건(095e0f0) 위에서. 인증·권한·CORS·배포 설정 변경은 제안만.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| S1 | ✅ | 프롬프트 작성 + 큐 등록 | |
| S2 | ✅ | 비밀값 노출(추적 파일·이력·번들 env·기본 비밀값) | 추적 파일·git 이력 전체에 키 모양 문자열 0건, 번들 env는 자리표시자만. 수정: Nest 어드민이 운영에서 공개 개발 기본 JWT 비밀로도 기동하던 것 → 기동 거부 |
| S3 | ✅ | 의존성 취약점(npm audit 6곳, Gradle) | sharp 0.34.5→0.35.5(업로드 이미지 처리 libvips·libheif·librsvg CVE), effect override 3.22.5(prisma CLI ReDoS), axios 1.7.2→1.21.1(웹·새 웹·모바일), frontend `npm audit fix`(치명 3→0, 59→36 — 남은 것은 react-scripts·firebase 메이저 필요, 빌드 도구·미사용 firestore), Spring Boot 3.4.5→3.4.13. 앱 API·어드민 웹 0건 |
| S4 | ✅ | 보안 헤더·CORS (Spring·Nest·정적 호스팅) | Nest `security-headers.ts`(Spring과 같은 값)·X-Powered-By 끔·CORS 헤더 목록, 웹 `_headers`/`vercel.json` Referrer·Permissions-Policy |
| S5 | ✅ | 레이트리밋·잠금·인메모리 맵 증가 | Nest 전역 100회/분, `APP_TRUSTED_PROXY_HOPS`(기본 그대로 — Render 설정은 제안 P2), 버킷 맵 5만 상한 |
| S6 | ✅ | 입력·업로드 검증·SSRF·원시 SQL | 업로드 매직 바이트(HTML 위장 차단), 파라미터 누락 400을 Nest도 같게(095e0f0과 맞춤), SSRF·원시 SQL 문제 없음 |
| S7 | ✅ | 로그 민감정보 | 비밀번호·토큰 로그 0건, 이메일 마스킹 — 변경 없음 |
| S8 | ✅ | 보고서·문서·전체 빌드 | `SECURITY_AUDIT_2026-11-27.md`, Spring 70·계약 92 양쪽 통과 |

## 현재 묶음 — 일정 관리 + 캘린더 자동 추가 (요청: "일정, 출사 같은 곳을 관리하는 부분하고 캘린더에 자동 추가되는 로직 … 기획해서 작업", 2026-11-29)

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 기획·디자인 프롬프트 | `PLANNING_schedule-calendar-sync.md`, `DESIGN_PROMPT_schedule-calendar-sync.md` |
| 2 | ✅ | 새 API `/api/calendar/my`·`my.ics`·`event/{type}/{id}.ics` | 계약 `calendar.test.ts`, 단위 `ics.test.ts`, 앱 계약 108 통과 |
| 3 | ✅ | 새 웹 일정 관리·캘린더에 추가 | typecheck·테스트 13·빌드, Playwright 390/1280 넘침 0·다운로드 확인 |
| 4 | ✅ | 구독 주소(webcal) 자동 동기화 | 사용자 승인. 표 `calendar_feed_tokens` 마이그레이션 작성만(운영 반영 전 확인), 계약 109·Spring 62, Playwright 발급·복사·재발급·끊기 |
| 5 | ⏸ | 모바일 기기 캘린더(expo-calendar) | Expo 58 확인 후 |

## 현재 묶음 — 모임 일정·인원·알림 보강 (요청: "모임 일정 정할 때 인원/시작/알림, 이번 달 출사 모집 푸시 … 기획 → 제미나이 프롬프트 → 바로 작업", 2026-11-27)

기획 `PLANNING_gathering-schedule-reminders.md`, 디자인 `design/DESIGN_PROMPT_gathering-reminders.md`, 구현 프롬프트 `PROMPT_gathering-reminders.md`(Gemini 초안 + 수정). 대상 새 API·새 웹, 브랜치 `claude/project-thread-b043ta`(SNAPDAY 위). 스키마 1개·FCM은 사용자 확인 전 운영 미반영.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 점검·기획·디자인 프롬프트·Gemini 초안 | 위 문서 3개 |
| 2 | ✅ | 새 API — 최소 인원, 정원 마감·최소 인원 미달·새 모임(팔로워) 알림, 리마인더 배치(마감 임박·전날·곧 시작), 이번 달 모집 소식, 벽시계 시간대 수정 | `gathering-reminder.service.ts`, `wallClockNow()`, 계약 `gathering-reminders.test.ts` 5개, 앱 계약 107 통과 |
| 3 | ✅ | 새 웹 — 최소 인원 입력·자동 알림 안내, 인원 막대, 알림 아이콘 | `components/gathering/CapacityBar.tsx`, `GatheringFormPage`·`GatheringDetailPage`·`GatheringNotificationsPage`(새 종류 7개, 모집 소식 → /gatherings). typecheck·테스트 13·빌드, Playwright 390/1280 넘침 0·오류 0 |
| 4 | ✅ | 검증(Spring 빌드·계약 양쪽, 웹 빌드·화면)·문서 | Spring build·test 62, 계약 Nest 107 / Spring 모임 관련 통과(새 동작은 skip), 웹 typecheck·13·build, Playwright. CLAUDE.md·PROJECT_MEMORY 갱신 |

## 현재 묶음 — 사용자 작업을 뺀 남은 개발 (요청: "직접 진행하는 제외하고 할 수 있는 작업 해줘", 2026-11-25)

대상은 새 API(`apps/api`)·새 웹(`apps/web`)·모바일. 운영 대시보드·외부 키(기상청·FCM·Gemini·공휴일)·컷오버 B/C 삭제는 제외.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 정리 — 오래된 보류 항목 갱신, `supabase-lockdown.sql`을 `backend/` 밖으로(C단계 삭제 대비) | `apps/api/db/supabase-lockdown.sql`, Expo·Railway 보류 행 갱신(0044e13) |
| 2 | ✅ | 모임 일정·장소 변경 알림 — 만든 사람이 날짜·시간·장소를 바꾸면 참여자·대기자에게 알림 | 새 API `notifyScheduleChanged`(시작 시각·장소가 실제로 바뀌고 끝나지 않은 모임만, type `SCHEDULE_CHANGED`), 웹 알림 아이콘, 계약 `schedule-change.test.ts`(Spring skip), 모임 계약 11개 통과 |
| 3 | ✅ | 월간·연말 베스트 포토 집계 — API + 웹 화면 | 새 API `GET /api/gatherings/best/ranking?year&month&size`(공개, 끝난 출사만, 동점 같은 순위), 웹 `/gatherings/best`(월간·연간·월 칩·메달·빈 상태, 모임 목록 "🏆 베스트"·앨범 링크), 계약 `best-ranking.test.ts`, Playwright 390/1280 넘침 0·오류 0 |
| 4 | ✅ | 속도 제한·로그인 잠금을 Redis로 공유(새 API, Redis 장애 시 메모리로) | `common/shared-limit.service.ts`(고정 창 `allow`·실패 잠금 `failure/lockedMs/clear`, Lua로 INCR+만료) — 로그인·계정 찾기·신고·예약·뉴스레터·챗봇·납품 비밀번호. 전역 IP·조회 기록은 메모리(Upstash 하루 1만 명령). 두 인스턴스 3+2회 실패 → 429 확인, 단위 9, 계약 102 두 번 연속 통과 |
| 5 | ✅ | 모바일 SNAPDAY — 월간 투표 목록·날짜 투표, 베스트 포토 투표, 출사 기록 | `OutingPollsScreen`·`OutingPollScreen`(가능/불가 칩, 바꾼 것만 "응답 저장(n)")·`OutingHistoryScreen`, 모임 상세 끝난 출사에 베스트 포토(차단 회원 숨김), 진입점(모임 목록 맨 위·프로필 메뉴). typecheck 0, expo export web·android, 웹 번들 Playwright 전 흐름(내 표 0→1/3, 응답 저장 후 집계 반영) 가로 넘침 0. 스토리·AI 추천·공휴일 관리는 웹 |
| 6 | ✅ | 검증·문서·커밋 | 새 API 빌드, 단위 9, 계약 앱 102(두 번 연속)·어드민 47, 웹 typecheck·테스트 13·빌드, 모바일 typecheck·export web·android, Playwright(웹 베스트 순위·모바일 웹 번들 전 흐름). CLAUDE.md·PROJECT_MEMORY·snapday TODO 갱신 |

## 현재 묶음 — TypeScript 전면 전환 (요청: "스프링부트·리액트 안 써도 되니 최근 제일 많이 쓰는 언어로 전체 변경", 2026-11-24)

계획: `PLANNING_typescript-migration.md` (사용자 선택: TypeScript 통일 + 단계별 전환). 각 단계는 계약 테스트가 Spring·Nest 양쪽에서 통과해야 ✅.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 기반 — `apps/api` Nest 뼈대·Prisma 스키마(db pull)·응답/오류 형식·JWT 호환·가드·레거시 프록시·계약 테스트 하네스 | NestJS 12(ESM 전용 → `type: module`)·Prisma 7.10.1(최신 태그가 RC라 제외)·TS 6.0.3·vitest 3.2.7(4.x는 npm 설치 오류). 로컬: PG16 + Redis 7 + Spring(같은 PG) |
| 2 | ✅ | 인증·회원·계정 찾기 `/api/auth/**` | b85b7cf + (이번 커밋) — 프로필·비밀번호·통계·관리자 목록(마스킹)·검색·권한, 계정 찾기 4개(nodemailer), OAuth 4개. 계약 26개 Spring·Nest 둘 다 통과 + 서버 간 호환. **발견**: Spring XSS 필터가 쿼리·폼·헤더를 HTML 이스케이프(그대로 옮김), `@PreAuthorize` 거부가 500(Nest는 403 유지). 탈퇴(DELETE member)는 7단계 |
| 3 | ✅ | 사진·댓글·팔로우·피드·업로드·신고·차단 | ae387a7·9ee96c2·377bb73·c754f73·b521cdc·3c540fc·2c68d44 + (이번 커밋 — 사진 삭제·AI 태그). 계약 51개 양쪽 통과 + 서버 간 호환. **발견**: Spring WebP 사진 업로드 항상 실패(ImageIO 리더 없음, Nest는 처리), 저장소 키 `%2F` 인코딩, 사진 삭제 시 댓글·신고 남음(기록만). 로컬 가짜 Supabase `scripts/fake-supabase.mjs` |
| 4 | ✅ | 시리즈·포트폴리오·무드보드·탐색·비슷한 사진 | 비슷한 사진(3단계)·무드보드·시리즈 전체·포트폴리오(블록 검증기) — 계약 65개 양쪽 통과. dc9e1b4 |
| 5 | ✅ | 업무 — 문의·예약·납품·약속·분석 | 계약 78개 양쪽 통과(교차 1개는 OTHER 지정 시). 커밋 4b19011·3195dfe·b923b23·99fee6c·a102a2d |
| 6 | ✅ | 모임·스팟·알림·배치 | 모임 CRUD·참여·알림·장소 투표·피드·앨범·Instagram·스팟 + 배치 4개(run-batch.mjs로 확인), 계약 85개 양쪽. 커밋 78de64b·01e8c02·d61c6ae·3e7a67a. 발견: Spring 스팟 목록 PG 500(README) |
| 7 | ✅ | 추천사·언론·패키지·브랜드·뉴스레터·AI 어시스턴트 + 회원 탈퇴 | Spring 경로 0개(정적 대조 194/194), 프록시 끈 Nest에서 계약 92개 전부 통과·Spring 92개 통과. 커밋 2a32d07·b85ca30 |
| 8 | ✅ | 웹 → TypeScript → Next.js | 8a 40737e8 Next.js 셸 · 8b 3f1bb3f 전 파일 TS(tsc 0·vitest 13·빌드, CRA와 화면 46장 동일) · 8c 241d730 CI(api-ci·web-ci) + 컷오버 체크리스트(PLANNING 5-1). 운영 배포 전환은 11번 |
| 9 | ✅ | 어드민 이관 (happiness-admin → `apps/api` 어드민 진입점 + `apps/admin`) | 설계·충돌 표: PLANNING 4-1. **발견**: 어드민은 별도 스키마 `admin`(DB_SCHEMA) — 앱 테이블을 안 봄, 1:1로 옮기고 합칠지는 사용자 확인(11번). 하위 9a~9f |
| 9a | ✅ | 기반 — 어드민 Spring을 로컬 PG(`admin` 스키마)로 기동, 어드민 Prisma 스키마 pull, `admin-main.ts` 진입점(오류 `{error}`·JWT·DB 재검증 가드·로그인 잠금), 로그인·hello, 계약 하네스 | `prisma/admin/schema.prisma`(37표)·`prisma.admin.config.ts`, `src/admin/**`, `test/contract-admin`(`npm run test:contract-admin`, ADMIN_API_BASE_URL) 13개 양쪽 통과 + 서버 간 토큰. **발견**: Spring 어드민 prod 프로필 `lazy-initialization=true`라 `FieldEncryptor`가 생성되지 않아 회원을 읽는 모든 요청(로그인 포함)이 500 — 로컬 Spring은 `SPRING_MAIN_LAZY_INITIALIZATION=false`로 띄움, Nest는 해당 없음. 공개 팝업은 9c |
| 9b | ✅ | 회원(목록·상세·요약·역할·정지·삭제·메모·이력·원문 열람·내보내기) + 개인정보 접속기록·보안 감사(암호화 `PRIVACY_ENCRYPTION_KEY`) | 계약 26개 양쪽 통과. AES-256-GCM(`enc:v1:`) 서로 읽힘, 접속기록 해시 체인은 마이크로초까지 글자로 읽어 계산 — 두 서버 기록 60행 섞여도 양쪽 verify 유효. 정지 자동 해제 스케줄러(`ADMIN_BATCH_ENABLED`) |
| 9c | ✅ | 콘텐츠 — 사진·시리즈·포트폴리오·카테고리·정렬·댓글·프로필 콘텐츠·추천·배너·팝업·공지 | 계약 누적 37개 양쪽 통과(+공개 `/api/popups/active`). **발견**: 배너·팝업·공지 요청 DTO가 Lombok `isActive`/`isPinned`라 JSON 키가 `active`/`pinned` — 어드민 프론트가 보내는 `isActive`·`isPinned`는 무시돼 항상 비활성·고정 안 됨으로 저장되고, 응답도 `active`/`pinned`라 화면의 `b.isActive`가 늘 undefined(그대로 옮김). 피처드 등록자 id는 이메일을 Long으로 읽다 실패해 항상 null |
| 9d | ✅ | 업무·운영 — 문의·예약·거래·모임·뉴스레터·인증·신고(+AI 분류)·통계·시스템·콘텐츠 정책 | 계약 누적 48개 양쪽 통과, Spring 어드민 경로 115개 정적 대조 누락 0. AI 분류는 공식 SDK(`@anthropic-ai/sdk`)로 Spring과 같은 요청(claude-opus-5·500·thinking off·effort low). **발견**: Spring 예약 목록 `date` 필터가 PostgreSQL에서 500(`:date IS NULL` 형식 미정, 스팟 목록과 같은 유형 — Nest는 정상, `IS_SPRING`으로 구분) |
| 9e | ✅ | 웹 `apps/admin`(Next.js TS, Cosmos×Pinterest CSS 변수 유지) — CRA와 화면 비교 | 9e-a c72c77e Next 셸(CSS는 CRA 순서로 `_app`, webpack 빌드 — Turbopack 인라인 스크립트가 CSP 위반). 9e-b(이번 커밋) 전 파일 `.ts/.tsx`(55개), tsc 0, vitest 10, CRA와 62장 픽셀 동일(1장은 안티앨리어싱 4×2px — 재촬영 시 동일) |
| 9f | ✅ | 문서·CI·happiness-admin 저장소 처리 질문(README만 남길지 — 사용자 결정) | CI `admin-web-ci`(typecheck·test·build) 추가, api-ci는 두 Prisma 클라이언트 생성(깨끗한 체크아웃에서 확인). README "어드민 진입점", PLANNING 5-1 어드민 컷오버, CLAUDE.md·PROJECT_MEMORY. 저장소 처리·스키마 합치기는 11번에서 사용자 확인 |
| 10 | ✅ | 모바일 TypeScript | 전 파일 .ts/.tsx(73개, babel.config.js만 JS), TypeScript ~5.1(Expo 49 권장), tsc 0. expo export web·android 통과, 안드로이드 번들 크기 같음·.web.ts 스텁은 웹에만, 웹 번들 화면 3개 픽셀 동일. 커밋 190a06c |
| 11 | 🔄 | 컷오버(배포 전환·Spring 종료) | 운영 배포·DNS 변경 — 사용자 확인 후. 어드민도 포함: 운영 `DB_SCHEMA` 확인·앱 데이터와 합칠지, happiness-admin 저장소를 README만 남길지(PLANNING 5-1) |
| 11a | ✅ | 컷오버 A — 저장소 준비: render.yaml 새 서비스 2개, 웹 전환 스위치(`WEB_APP_DIR`), 스모크 스크립트·워크플로, 문서 | `render.yaml` happiness-api-ts·happiness-admin-api(빌드 `npm ci --include=dev`), deploy.yml `WEB_APP_DIR`(기본 frontend — 지금과 동일), `apps/web/vercel.json`(SPA 폴백 — 없으면 Vercel에서 깊은 링크 404), `_headers` `/_next/static/*`, 남은 CRA `public/index.html` 삭제, `scripts/smoke.mjs`·`smoke.yml`. **발견·수정**: `dotenv`가 devDependency라 운영 설치(`--omit=dev`)에서 API가 시작조차 못 함 → dependencies로(재현·확인). **발견**: Spring 작업 탐색 `location` 없으면 PG 500(`lower(bytea)`, 스모크가 잡음 — Nest 정상). 확인: 앱 계약 91·어드민 47 양쪽, 스모크 Nest 4대 통과 |
| 11b | 🔄 | 컷오버 B — 사용자 대시보드 작업(새 서비스·도메인·Spring 중지·웹/어드민 전환·master 병합) | master 병합 ✅(사용자 승인, b2c07c0 fast-forward — 11-23 스팟 기능도 함께 운영 배포). 1~6(새 서비스·도메인·Spring 중지·웹/어드민 전환)은 사용자 — GitHub 기록상 아직. 각 단계 뒤 Actions › Smoke. 병합 배포 결과: Railway(Spring, 스팟 포함) `Success - api.happiness.io.kr`, Vercel Production b2c07c0 성공, Cloudflare Pages 성공. Web CI만 실패(빌드 전 typecheck에 `next-env.d.ts` 없음 → `src/globals.d.ts`에 `*.css` 선언으로 수정). 전환 대기 중 Spring 수정: 스팟 목록·작업 탐색 PG 500(`bytea`) → JPQL `CAST(:x AS String)`, PG로 띄운 로컬에서 수정 전 500·후 200 재현 확인, 계약 91 양쪽·백엔드 62 통과 |
| 10b | ✅ | 웹 동기화 — 11-27~29에 `frontend/`에만 들어간 변경을 `apps/web`으로 | UX 1~3라운드(110a84c·23d9b50·de6fe41), 둘러보기 툴바(cf6176a), 업로드 2048px 축소(f17359a). 확인: `frontend/src` 전 파일을 TS 트랜스파일로 정규화해 `apps/web/src`와 비교 → 타입 보정 외 차이 0, typecheck·vitest 13·build, CRA와 화면 12장(390/1280) 픽셀 동일(1장 안티앨리어싱 9px), 가로 넘침 0. 남은 것: 컷오버 전까지 `frontend/`를 고치면 같은 변경을 `apps/web`에도(비교 스크립트는 이 행 참고) |
| 10c | ✅ | API 보안 동등성 — Spring `IpBlockFilter`(Redis `ipblock:{ip}`, 차단 10초·허용 60초 캐시)·`ApiAccessInterceptor`(스캐너 UA) | `apps/api/src/common/ip-block.middleware.ts`, `TokenStore.isIpBlocked`. 계약 `ip-block.test.ts` 2개 + 전체 앱 계약 Spring·Nest 각 94 통과·1 skip. (b043ta의 `security.middleware.ts`와 겹치므로 그 브랜치를 합칠 때 하나로 정리) |
| 11c | 🔄 | 컷오버 C — 정리(Prisma 기준선·`backend/`·`frontend/` 삭제·CI 정리·happiness-admin 보관 안내) | **운영 영향 없는 부분 완료(사용자 선택 "안전한 부분만 지금")**: Prisma 기준선 앱·어드민(빈 DB 적용 → 스키마 차이 0), `scripts/prisma-baseline.sh`(check/apply/resolve/status — 운영 흉내 DB에서 전 과정·삭제 거부 확인), `dev-env.sh` `NO_SPRING` 모드(Spring 없이 계약 앱 100·어드민 47 통과), 훅이 apps/web·apps/admin도 감시, C-3 삭제 체크리스트(전수 검색). **발견**: 운영 DB에 SNAPDAY 표 7개 없음 → B-1 전에 `prisma-baseline.sh app check/apply/resolve`(문서 반영). 남은 것(B 완료 뒤): `backend/`·`frontend/` 삭제, CI·render.yaml·문서 정리, 레거시 프록시 제거 |
| 12 | ✅ | Photoshop·Lightroom Classic MCP 연결(`.mcp.json` + `docs/ADOBE_MCP.md`) | 사용자 요청 "앱 → 어드민 → 포토샵·라이트룸 MCP"(실행 프롬프트 `PROMPT_ts-app-admin-adobe-mcp.md`). 앱·어드민과 독립이라 먼저 처리. 데스크톱 전용이라 클라우드에서 실행 확인 불가 |

## 현재 묶음 — TS 전환 보안 누락 점검 (요청: "스프링부트 보안 처리가 ts 전환하면서 누락됐는지 확인, 필요하면 프롬프트 작성 후 작업", 2026-11-25)

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 점검 — Spring 앱·어드민 보안 처리 ↔ 새 API 대조표 | `PROMPT_ts-security-parity.md`. 이미 있음: JWT(블랙리스트·ACCESS만·회원 재조회·약한 키 차단·알고리즘 고정), 기본 거부·관리자 역할, 로그인 잠금, 기능별 속도 제한 10종, XSS, 업로드, 클라이언트 IP, 예외 은닉, 개인정보·IDOR. 빠짐: 전역 속도 제한·IP 차단·스캐너 차단·보안 헤더(실측) |
| 2 | ✅ | 보완 — `common/security.middleware.ts`(헤더·IP 차단·스캐너·토큰 버킷), CORS 목록, 어드민 헤더 | (이번 커밋) 계약 `security.test.ts` Spring 4/새 API 5 통과(HSTS는 새 API만), 단위 6, 앱 계약 새 API 100·Spring 94(+예약 1건 기존 불안정 — 단독 3/3 통과), 어드민 47 |

## 현재 묶음 — SNAPDAY 출사 기능 병합 (요청: "어플에서 전달하는 프롬프트의 기능을 병합", 2026-11-25)

결정(사용자): **TS 전환본(`apps/api`·`apps/web`)에 구현**(표 정의만 Spring 엔티티 — 컷오버 전 스키마 주인), **Toss 디자인 유지**, **"모임" 안에 병합**(앱 이름·메뉴 유지).
기획 문서: `DESIGN_PROMPTS/planning/snapday/` (PROJECT_SPEC.html 외). 이미 있는 것: 모임·참가·대기자·피드·앨범·달력·알림·스팟·장소 투표·인스타 태그 후보.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 기획 문서(PROJECT_SPEC.html·DEVELOPMENT_PLAN·DATABASE_SCHEMA·API_SPEC·TODO·README) + 디자인 프롬프트 | 5ee568d — 루트 대신 `DESIGN_PROMPTS/planning/snapday/`(저장소 규칙), 디자인 `DESIGN_PROMPT_snapday-outing.md` |
| 2 | ✅ | DB — Spring 엔티티(표 정의) + `prisma db pull` + 운영 SQL 기록 | (이번 커밋) 엔티티 7개(`outing/entity/*`, `gathering/entity/*`), 로컬 PG에 Hibernate가 표 생성 확인, pull은 모델 7개 추가뿐. `year/month`는 H2 예약어라 `poll_year/poll_month`. 백엔드 테스트 62 통과 |
| 3 | ✅ | 공휴일 — 공공데이터포털 특일정보 가져오기(키 없으면 안내) + 관리자 수동 등록 | (이번 커밋) `apps/api/src/outing/holiday.service.ts` — `HOLIDAY_API_KEY` 없으면 503 안내, 응답 파서 단위 테스트 3(`npm run test:unit`, CI 추가). 실제 API 호출은 이 세션 네트워크 차단으로 미확인 |
| 4 | ✅ | 월간 출사 투표 API — 생성(주말·공휴일 자동, 평일 추가)·투표(가능/불가, 수정)·집계·마감·확정→모임 생성·알림·마감 임박/자동 마감 배치 | (이번 커밋) `outing-poll.service.ts`·`outing.controller.ts`, 배치 10분(`run-batch.mjs outing-polls`로 자동 마감·임박 알림 1회 확인), 탈퇴 시 SNAPDAY 기록 삭제. 계약 테스트 `outing.test.ts` 3(새 API만), 새 API 전체 94 통과 |
| 5 | ✅ | 월간 출사 투표 웹 — 2027 월 목록·달력 투표·집계·추천 날짜·관리자 도구 | (이번 커밋) `OutingPollsPage`(/gatherings/polls)·`OutingPollPage`(/:id 달력·집계·운영 도구)·`OutingHolidaysPage`(관리자), 모임 홈 "🗳 출사 투표" 버튼·진행 중 배너, 알림함 POLL_* → 투표 화면. Playwright: 공휴일 등록→투표 생성→회원 가능/불가(새로고침 유지)→관리자에게 같은 집계→확정→모임 이동·회원 알림, 390/1280 가로 넘침 0·페이지 오류 0 |
| 6 | ✅ | 현장 모드 — 출사 시작/종료(만든 사람·관리자) API + 웹 | API c5a3abb + 웹(이번 커밋) `FieldModeBar` — 진행 중 배너·시작/종료(이중 확인). Playwright: 관리자 시작 → 배너, 종료 → 앨범 |
| 7 | ✅ | AI 계절 추천 — Gemini(기존 키) 구조화 결과·샘플 구분·저장·장소 후보 등록 + 웹 | API c5a3abb + 웹 `AiRecommendationCard` — 출처 배지(AI/샘플), 장소 카드·제철 음식·교통·주차·주의 문구, 추가 질문·다시 받기·이전 기록, 카카오맵 검색(AI일 때만), 만든 사람 "장소 투표 후보로". Playwright: SAMPLE 표시. 실제 Gemini는 키·네트워크 없어 미확인 |
| 8 | ✅ | 베스트 포토 — 1인 3표·집계·앨범 표시 API + 웹 | API c5a3abb + 웹 `BestPhotoSection`(앨범) — 내 표 n/3, 인기/최신, 회원 필터, 메달. Playwright: 투표 1/3·메달 |
| 9 | ✅ | 스토리 편집기(웹, 9:16) — 사진·레이아웃·텍스트·스티커·멤버 태그·태그 복사·이미지 저장·공유 + 스토리 저장 API | API c5a3abb + 웹 `GatheringStoryPage`(/gatherings/:id/story, 다크 전체 화면)·`StoryStrip` — 1080×1920 캔버스, 레이아웃 1/2/3·배경·텍스트(드래그·크기·색)·날짜/위치/출사명 스티커·태그 선택·복사·이미지에 넣기, PNG 저장·Web Share·업로드 후 등록. Playwright: 드래그 이동, PNG 1080×1920 저장, 등록 후 스토리 1. **발견·수정**: 여러 장 동시 선택 시 레이아웃이 1장에 머물러 1장만 보이던 것 |
| 10 | ✅ | 마이페이지 보강 — 출사 참여 이력·내 스토리 | API c5a3abb + 웹 프로필 "출사 기록" 탭 `MyOutingHistory` — 참여 횟수·내 스토리·참여한 출사(앨범 링크). Playwright 확인 |
| 11 | ✅ | 전체 검증(계약 테스트·빌드·Playwright 390/1280) + 문서 정리 | (이번 커밋) 계약 새 API 95·Spring 91(SNAPDAY 4 skip), 단위 5, 백엔드 62, 웹 typecheck·테스트 13·빌드, Playwright 전 흐름. `snapday/TODO.md`에 최종 보고(구현·미구현·외부 연동·환경 변수·실행·다음 우선순위), `.env.example`·`render.yaml`에 `HOLIDAY_API_KEY`, CLAUDE.md·PROJECT_MEMORY |

## 현재 묶음 — 새 API·웹 알려진 갭 (요청: 컷오버 대기 중 "새 API 알려진 갭 수정", 2026-11-25)

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 시리즈 상세 사진에 작성자 정보 없음(화면 "익명") | `SeriesService.orderedPhotos`가 `attachMembers`로 한 번에 붙임 — Spring과 의도적 차이(계약 테스트 `IS_SPRING`), 양쪽 통과 |
| 2 | ✅ | 시리즈 커버 조회 N+1 | 새 API에선 이미 해소돼 있었음(목록 커버·미리보기 일괄 조회) — Spring만의 갭, 컷오버로 사라짐 |
| 3 | ✅ | 새로고침 후 "…ByMe"(모임 피드 좋아요 등)가 false | 원인은 서버가 아니라 웹: access token이 메모리에만 있어 새로고침 뒤 공개 GET에 토큰이 없음. 헤더의 로그인 전용 요청 401이 우연히 먼저 재발급해 주는 경합이라 평소엔 가려지고 느린 망·헤더 없는 화면(포트폴리오·작업 노트)에서 드러남. `apps/web` `apiClient` — refresh token이 있으면 요청 전에 한 번 복구(기존 재발급 큐 공유, 실패 시 로그아웃 없이 토큰 없이 진행). 헤더 요청을 6초 늦춘 Playwright: 이전 ♡(좋아요 1인데 안 누른 것처럼), 수정 후 ♥. 운영 웹(`frontend/`)은 컷오버 때 대체되므로 미적용 |

## 이전 묶음 — 출사 스팟 + 출사 모임 강화 (요청: "프롬프트 읽어서 작업 진행하고 에러 검증까지", 2026-11-23)

분석: `ANALYSIS_chulsa-app-public-features.md`, 프롬프트: `DESIGN_PROMPT_chulsa-spots.md`.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | P0 서버: `spot/` 패키지(Spot·PhotoSpot·API·보안·cascade) + 통합 테스트 | 통합 테스트 2개 추가(CoreFlow 52 통과) |
| 2 | ✅ | P0 웹: 둘러보기 "스팟" 탭(지도/목록) + `/spots/:id` + 에디터·사진 수정 스팟 선택 | 빌드 통과, 스팟 선택은 사진 상세(주인) + 내보내기 직후 링크(?spot=1). 브라우저 확인은 5번에서 |
| 3 | ✅ | P1 서버: 모임 ↔ 스팟·초보 환영·인물 동의, 장소 투표, 게시물 "피드백 원해요" + 테스트 | 통합 테스트 3개 추가(CoreFlow 55 통과) |
| 4 | ✅ | P1 웹·모바일: 모임 폼·상세(투표·배지), 모바일 상세 표시 | 웹 빌드·expo export web·android 통과. 브라우저 확인은 5번 |
| 5 | ✅ | 검증(빌드·테스트·브라우저 390/1280) + CLAUDE.md·PROJECT_MEMORY 반영 + push | gradle test 62/62, web build, expo export web·android, Playwright 웹 390/1280 + 모바일 웹 번들 — 상세 하단 여백·주소 중복 수정 |

## 이전 묶음 — 포트폴리오 "직접 구성" 블록 빌더 (2026-10-22)

기획: `PLANNING_portfolio-blocks.md`, 디자인: `DESIGN_PROMPT_portfolio-blocks.md`.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 기획·디자인 프롬프트 (Behance 대조 — 네트워크 차단으로 공개 기능 기준) | |
| 2 | ✅ | 서버: `PortfolioLayoutValidator` + BLOCKS 템플릿 + 통합 테스트 | 테스트 52개 통과 |
| 3 | ✅ | 웹: 블록 레지스트리·렌더러 12종 + `TemplateBlocks` | |
| 4 | ✅ | 웹: `/portfolio-builder` 편집 화면 + 프로필 템플릿 카드 | |
| 5 | ✅ | 검증(빌드·테스트·브라우저 390/1280) + 문서 반영 + 커밋 | 테스트 52개, Playwright 저장→공개 반영·태그 제거·가로 넘침 0 |

## 이전 묶음 — 모바일 UI/UX 정리 (2026-10-21)

디자인: `DESIGN_PROMPT_mobile-ux-polish.md`.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 390px 실화면 점검(웹 번들 + 로컬 백엔드, 로그인 후 화면까지) | `secureStorage.web.js` |
| 2 | ✅ | 탭·헤더·상태바·토큰·레이아웃·대비·진입점 수정 13건 | 디자인 프롬프트 표 |
| 3 | ✅ | 재검증 + 커밋 | 차단 숨김·신고 저장 확인, expo export web·android |

## 이전 묶음 — 모바일 앱 심사(App Store·Google Play) 대응 (2026-10-21)

기획: `PLANNING_app-store-review.md`.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 동작하지 않는 소셜 로그인 버튼 제거(모바일) + 배포 빌드 서버 주소(localhost → 운영) | Apple 2.1 / 4.8 |
| 2 | ✅ | 앱 안에서 회원 탈퇴(모바일) | 탈퇴 시 댓글·차단도 삭제 |
| 3 | ✅ | 사진·댓글 신고 + 사용자 차단 (+ 댓글 작성자 위조·모바일 댓글 500/400 수정) | 모임 게시물 신고는 메일 |
| 4 | ✅ | 약관·연락처, 권한 최소화, 아이콘·스플래시, ATS·암호화 키 | |
| 5 | ✅ | 검증 + CLAUDE.md + push | gradle test 44/44, web build, expo export web·android — cfc8689 |
| 6 | 🔄 | Expo SDK 49 → 최신 업그레이드 | 2026-11-25 SDK 58 1~3단계 완료(c8dad10, 작업 브랜치) — EAS 빌드·실기기 확인은 사용자, 확인 후 master |
| 7 | ⏸ | 콘솔 작업(데모 계정·개인정보 URL·App Privacy·데이터 안전·지원 메일함·Railway 재배포) | 사용자 작업 — 기획서 4절 |

## 이전 묶음 — "탐색"→"아카이브" + 개인정보 보호(어드민과 동일 기준) (2026-10-21)

기획: `PLANNING_privacy-protection-app.md` (기준: happiness-admin 34984ce `PRIVACY_PROTECTION_PLAN.md`).

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 화면 문구 "탐색" → "아카이브" → **"둘러보기"**(사용자 요청으로 재변경, 웹·모바일·i18n, 경로 `/explore` 유지) | 주석만 남음 |
| 2 | ✅ | 공개·타인 응답에서 이메일·전화 제거(포트폴리오·회원 조회·검색·팔로워) | |
| 3 | ✅ | 로그인 타이밍 균일화 + 5회 실패 15분 잠금 | |
| 4 | ✅ | 관리자 회원 목록 마스킹 + 관리자 화면 30분 유휴 로그아웃 | 브라우저 확인 |
| 5 | ✅ | 테스트·빌드·문서·커밋 | 백엔드 41개, 웹·모바일 빌드 |

## 이전 묶음 — 아이디·비밀번호 찾기 (요청: "아이디, 비밀번호 찾기도 기획하고서 개발", 2026-10-21)

기획: `PLANNING_account-recovery.md`, 디자인: `DESIGN_PROMPT_account-recovery.md`.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 기획서 + 디자인 프롬프트 | 이름+번호 아이디 찾기, 해시 토큰 메일 재설정 |
| 2 | ✅ | 백엔드 — 토큰 엔티티·서비스·메일·속도 제한·보안 설정 + 통합 테스트 | |
| 3 | ✅ | 웹 — 로그인 링크, `/find-account`, `/reset-password` | |
| 4 | ✅ | 모바일 — 로그인 링크 + `FindAccountScreen` | 실기기 API 호출 미확인 |
| 5 | ✅ | 검증·문서(마이그레이션 SQL)·커밋 | 운영 메일 설정은 사용자 작업(Railway MAIL_*·FRONTEND_URL) |

## 이전 묶음 — 회원가입 입력 검증 QA (요청: "정규식 체크가 이벤트 인/아웃·핸드폰에서 누락, QA 에이전트로 기획 후 개발", 2026-10-21)

기획: `QA_signup-validation.md`, 디자인: `DESIGN_PROMPT_signup-validation.md`.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | QA 점검(reviewer 에이전트) + 기획서·디자인 프롬프트 | 이벤트 표·휴대폰 문제·규칙 불일치 |
| 2 | ✅ | 백엔드 — 전화번호 선택 검증·정규화, 주소 오류 문구 정정 + 테스트 | |
| 3 | ✅ | 웹 SignUpPage — blur 검사·즉시 재검사·정규화·인스타그램·응답 경쟁·aria·키보드 속성 | |
| 4 | ✅ | 모바일 SignUpScreen — 입력란별 오류·blur 검사·중복 확인·키보드 속성·전화 포맷·서버 사유 | |
| 5 | ✅ | 검증(테스트·빌드·Playwright 390px·expo export)·문서·커밋 | 모바일 중복 확인·키보드는 실기기 미확인 |

## 이전 묶음 — 4개 메뉴 P1 후속 (요청: "리필됐으니 자동으로 이어서", 2026-10-21)

출처: `PLANNING_inside-menus-upgrade.md` 4절 미구현. 운영 API 배포가 막혀 있어(아래 ⏸) **새 백엔드 API가 필요 없는 항목**만 골랐다.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 웹 탐색 사진 무한 스크롤 | 79장 시드 → 스크롤로 page 1·2 자동 로드, 끝에서 버튼 사라짐 |
| 2 | ✅ | 모바일 사진 상세 "비슷한 사진" | `components/SimilarPhotos.js`, expo web export 통과(실기기 미확인) |
| 3 | ✅ | 캐러셀 슬라이드를 갤러리에 바로 올리기 + 작업(초안)으로 묶기 | **발견·수정**: 웹 이미지 업로드 전부 실패하던 `uploadApi.js` |
| 4 | ✅ | 검증·문서·커밋 | 웹 빌드·테스트, Playwright |

## 보류 묶음 — 운영 배포 환경 점검 (요청: "서버 환경 작업해줘" → 운영 배포 환경, 2026-10-21)

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 실제 배포 경로 파악 | Actions 배포 job은 시크릿 없어 항상 건너뜀. 실제 배포는 Vercel·Railway GitHub 앱 연동 |
| 2 | ✅ | Railway 백엔드 배포 복구 | 2026-11-24 master 병합 후 Railway가 다시 배포(dcdc2fd `Success - api.happiness.io.kr`) — 원인은 미확인 |

## 이전 묶음 — 탐색 사진 툴바 정리 (요청: 스크린샷 "여기도 다른 앱 대조해서 개선", 2026-10-20)

기획: `PLANNING_explore-toolbar.md`. 모바일에서 정렬 칩 6개가 3줄로 줄바꿈되고 장르·색감까지 4줄이 사진 위를 차지한다.

| # | 상태 | 항목 | 메모 |
|---|---|---|---|
| 1 | ✅ | 대조 기획 + 디자인 프롬프트 | `PLANNING_explore-toolbar.md`, `DESIGN_PROMPT_explore-toolbar.md` |
| 2 | ✅ | 툴바 한 줄화(정렬 드롭다운·색감 펼침·보기 방식) + 필터 요약 | 첫 사진까지 280 → 110px(390px) |
| 3 | ✅ | 검증·문서·커밋 | 웹 빌드·테스트, Playwright 390·1280 |

## 이전 묶음 — 4개 메뉴 내부 고도화 (요청: "Cosmos 대조해서 기능 찾고, 편집은 SCRL 대조", 2026-10-20)

분석: `ANALYSIS_cosmos-scrl-public-features.md`, 기획: `PLANNING_inside-menus-upgrade.md`.
외부 사이트가 네트워크 정책으로 막혀 있어서 REA 실화면 분석을 못 했다. 공개적으로 알려진 기능을 기준으로 대조했다.

| # | 상태 | 항목 | 메모 (마지막으로 한 일 / 다음 할 일) |
|---|---|---|---|
| 1 | ✅ | 분석서 + 기획서 + 디자인 프롬프트 | `ANALYSIS_cosmos-scrl-public-features.md`, `PLANNING_inside-menus-upgrade.md`, `DESIGN_PROMPT_inside-menus-upgrade.md` |
| 2 | ✅ | 탐색 P0 — "비슷한 사진"(사진 모달·상세) + 색 분위기 필터 칩 | 메타데이터 점수 유사도, 같은 작가 4장 제한 |
| 3 | ✅ | 내 작업 P0 — 무드보드 공개 링크(보기 전용) | `/b/:token`, 끄면 이전 링크 404 |
| 4 | ✅ | 편집 P0 — 캐러셀 분할 내보내기(SCRL) | 1080×1350 4장 다운로드 확인 |
| 5 | ✅ | 검증·문서·커밋 | 백엔드 34개 통과, 웹 빌드, Playwright 확인. 다음 묶음 후보 = 기획서 4절 "미구현" |

## 이전 묶음 — 메뉴 통합·고도화 (완료)

기획: `PLANNING_nav-consolidation.md`. 헤더 10개(탐색·갤러리·시리즈·목록·등록/편집·문의함·일정·약속·모임·프로필) →
**탐색 · 내 작업 · 업무 · 모임** + "＋ 올리기" 버튼 + 아바타 메뉴.

| # | 상태 | 항목 | 메모 (마지막으로 한 일 / 다음 할 일) |
|---|---|---|---|
| 1 | ✅ | 기획서 + 디자인 프롬프트 | `PLANNING_nav-consolidation.md`, `DESIGN_PROMPT_nav-consolidation.md` |
| 2 | ✅ | 탐색 통합 — 갤러리·목록·탐색(사진) → 탐색 사진 탭 하나 | 검색·보기 방식·모달(비로그인 포함)·리다이렉트 확인. 비로그인 모달 댓글 401→로그인 튕김 수정 |
| 3 | ✅ | 업무 허브 `/workspace` "한눈에" + 공통 탭(문의·예약·일정·약속·납품) | 카드 숫자 = 시드 데이터, 7일 목록 = 통합 달력. 활성 탭 글자색 버그 수정 |
| 4 | ✅ | 헤더·하단 내비 재구성 | 데스크탑·모바일·비로그인 확인 |
| 5 | ✅ | 검증·문서·커밋 | 백엔드 32개 통과, 웹 빌드 통과 |

## 현재 묶음 — Claude Code 플러그인 적용 + 스킬 기반 프로젝트 개선 (2026-11-12)

요청: "다 적용해주고, 끝나면 스킬을 사용해서 프로젝트 개선해줘" (플러그인 5개: claude-code-setup·hookify·commit-commands·Playwright·Ralph Loop).

| # | 상태 | 항목 | 메모 (마지막으로 한 일 / 다음 할 일) |
|---|---|---|---|
| 1 | ✅ | 플러그인 적용 — 공식 마켓플레이스 등록·활성화, hookify 규칙, 깨진 빌드 훅 수정 | 4개 project scope 활성화, 규칙 5개, 편집 훅을 파일 단위 ESLint로. Playwright는 `.mcp.json`에 이미 있어 플러그인 중복 등록 안 함 |
| 2 | ✅ | 백엔드 점검·수정 — `springboot-security`·`java-springboot` 스킬 | 9820fbe — 문의 알림 메일 HTML 이스케이프, `common/web/ClientIp`(12곳 통합, `APP_CLIENT_IP_HEADER`), 로그 이메일 마스킹. 테스트 57개 |
| 3 | ✅ | DB 점검·수정 — `supabase-postgres-best-practices` 스킬 | 9820fbe — `apps/api/db/supabase-lockdown.sql`(RLS 켜기 + anon/authenticated 권한 회수, 로컬 PG16 검증). **운영 실행은 사용자 몫** |
| 4 | ✅ | 웹 점검·수정 — `vercel-react-best-practices`·`accessibility` 스킬 | e99a6bc — 화면별 코드 분할(첫 번들 268→120kB gzip), 건너뛰기 링크, theme-color |
| 5 | ✅ | 모바일 점검·수정 — `vercel-react-native-skills` 스킬 (`expo-upgrade`는 SDK 업그레이드 계획만) | 피드: 더 불러오기 실패 시 목록 사라짐·중복 key 수정, 행 memo. SDK 업그레이드는 실기기 빌드가 필요해 미실행(사용자 몫 유지) |
| 6 | ✅ | Expo SDK 49 → 58 업그레이드 계획 — `expo-upgrade` 스킬 | `PLANNING_expo-sdk-upgrade.md`. 실행은 ⏸ — 1~3단계는 요청 시 클라우드에서 가능, 4단계부터 Expo 계정·실기기 필요 |
| 7 | ✅ | Expo SDK 58 업그레이드 1~3단계 실행 (`PLANNING_expo-sdk-upgrade.md` 4절) — 의존성·코드모드·`uploadImage`·`app.json` → 웹 export·웹 번들 화면 확인 | (이번 커밋) expo 58.0.26·RN 0.88.1·React 19.3, `expo install --fix`는 Expo API 차단이라 `EXPO_OFFLINE=1`(패키지 안 기준표). 내비게이션은 expo-router 대신 **React Navigation 7 그대로**(native-stack 대응 없음 — 파일 라우팅 전면 개편은 범위 밖, 피어 의존성 충족), 네비게이터 `id`, v7 `navigate`가 되돌아가지 않아 "로그인으로" 2곳 `popTo`. `expo-file-system/legacy`, image-picker `mediaTypes:['images']`, `absoluteFill`, react-native-share 12(새 아키텍처), view-shot 타입 경로, babel.config·babel-preset-expo·@babel/core 제거, app.json `sdkVersion`·`privacy`·Sdk 34 고정 삭제. **발견·수정**: 업로드 MIME에 `asset.type`("image")을 보내 서버 MIME 검사에 걸리던 것 → `asset.mimeType`. 확인: tsc 0, 웹·Android export 성공, `--dev` 웹 번들 + 로컬 API로 로그인·탭 5개·통합 일정·예약 관리·popTo 페이지 오류 0, 권한 introspect(차단 5개 유지, VIBRATE 추가). **4단계(EAS 빌드)부터 사용자** — master엔 실기기 확인 전까지 올리지 않음 |

## 이전 묶음 — Behance 분석 후속 (완료)

출처: `ANALYSIS_behance-public-features.md` 4절 우선순위 + `PLANNING_work-discovery.md` 6절 남은 것.

| # | 상태 | 항목 | 메모 (마지막으로 한 일 / 다음 할 일) |
|---|---|---|---|
| 1 | ✅ | `/explore` 비로그인 공개 | ProtectedRoute 제거. 사진 상세(`/photo/:id`)는 비로그인 좋아요가 화면만 바뀌는 문제가 있어 보호 유지 |
| 2 | ✅ | Editorial 히어로 버튼 줄 ↔ 통계 바 겹침 수정 | 본문 컨테이너 하단 패딩 104px, 데스크탑·모바일 확인 |
| 3 | ✅ | P1 작업 감상(Appreciate) + 작업 조회수 공개 | 감상 토글·공개 수치(웹·모바일 카드). 새로고침 후 내 감상 여부는 인증 경로로 조회 |
| 4 | ✅ | P1 탐색 정렬 — 작업: 최근/감상/조회, 사진: 조회순 추가 | 서브쿼리 정렬(페이지) + 메모리 정렬(검색 경로), 웹·모바일 UI |
| 5 | ✅ | P1 무드보드(이름 붙은 저장 보드) | 웹 완료(담기 선택창·저장함 보드 목록·보드 상세). 모바일 UI는 9번으로 |
| 6 | ✅ | P2 공동 작업자 크레딧 | `creditsJson` + 편집 모달 + 작업 페이지 "함께한 사람"(공개 회원 링크). 모바일 편집은 9번 |
| 7 | ✅ | P2 작업 초안 | `Series.draft` + 인증 전용 `/series/mine`(새로고침 후에도 본인 초안 보임), 웹·모바일 |
| 8 | ✅ | P2 운영자 큐레이션(Featured) | `/admin/curation` + 탐색 "✦ 에디터 추천" 띠. dev 확인 시 관리자 승격은 H2 콘솔 `query.do`로 |
| 9 | ✅ | 모바일 격차: 무드보드 담기·초안 | `BoardPickerSheet` + 작업 노트 시트 초안 스위치. 남은 격차(의도적 보류): 모바일 보드 관리 화면·크레딧 편집·작업 노트 화면(감상 버튼) — 웹 링크로 대체 |

각 항목은 기획·디자인 프롬프트 갱신 → 백엔드 → 웹 → (가능하면) 모바일 → 빌드/테스트/런타임 확인 → CLAUDE.md 반영 → 커밋·push 순.

## 완료 기록

- d318ee7 — 1·2: `/explore` 비로그인 공개, Editorial 히어로 겹침 수정
- 917d6e7 — 3: 작업 감상 + 조회수 공개
- f82e874 — 4: 작업 감상순·조회순, 사진 조회순
- 68974f6 — 5: 무드보드(웹)
- 617fa38 — 6: 함께한 사람(크레딧)
- 4bcbb63 — 7: 작업 초안 + `/series/mine`
- f722eea — 8: 에디터 추천 큐레이션
- (이 커밋) — 9: 모바일 보드 담기·초안 스위치

**묶음 완료(2026-10-20).** 다음 묶음이 생기면 위 표를 새로 쓴다.
