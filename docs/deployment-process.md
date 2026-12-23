# 배포 절차

> 2026-12-23. 지금 실제로 일어나는 일과 목표를 나눠 적는다.

## 지금

| 대상 | 시작 | 사람 승인 | 배포 뒤 |
|---|---|---|---|
| 웹 | master에 push | 없음 | `web-guard.yml`이 점검하고, 고장이면 되돌리는 커밋을 master에 올린다 |
| API | Render 화면에서 Manual Deploy | 누르는 것이 승인 | `smoke.yml`을 손으로 실행 |
| DB 표 변경 | 사람이 Supabase에서 SQL 실행 | 실행이 승인 | 직접 확인 |

`deploy.yml`의 API 배포는 `RENDER_DEPLOY_HOOK_URL`이 없으면 건너뛴다. 이 값을 넣으면 API도 master에 push할 때 승인 없이 배포되므로, 아래 승인 단계를 만들기 전에는 넣지 않는다.

## 목표

```mermaid
flowchart LR
  A[이슈] --> B[에이전트가 수정 PR]
  B --> C[자동 검사]
  C --> D{사람이 검토}
  D -->|합치기| E[웹 배포]
  D -->|합친 뒤 Manual Deploy| F[API 배포]
  E --> G[배포 뒤 점검]
  F --> G
  G -->|문제| H[사람이 되돌리기 결정]
```

1. **master 보호**: 강제 push와 브랜치 삭제만 막기로 정했다(2026-12-23). 지금 작업 방식과 자동 되돌리기가 그대로 돌아간다. 대신 master에 push하면 웹이 바로 배포되는 것은 막지 못한다. PR과 자동 검사를 꼭 거치게 하면 막을 수 있지만 작업 방식이 바뀐다. GitHub 규칙(ruleset 30334164)은 2026-12-24에 켰다.
2. **자동 되돌리기**: `web-guard.yml`은 예외로 그대로 둔다.
3. **에이전트의 끝**: 에이전트는 PR까지만 만든다. 합치기와 배포는 사람이 한다.

## API를 배포할 때 확인할 것

1. 올리기 전에 `cd apps/ops-agent && npm run review-change`로 바뀐 내용을 봤고, master의 `API (Rust) CI`가 통과했다.
2. 새 표나 칸이 필요하면 운영 DB에 먼저 넣었다. 넣기 전에 `cd apps/ops-agent && npm run review-migration`으로 확인한다. 추가만 하고, 지우는 변경은 다음 배포로 미룬다.
3. Render에서 배포한 뒤 상태 주소의 `commit`이 올린 커밋과 같다.
4. `smoke.yml`이 통과했다.
5. Render 로그를 내려받아 `apps/ops-agent`로 새 오류를 확인한다.

## 되돌리기

- 웹: Vercel에서 이전 배포로 되돌리거나, 되돌리는 커밋을 올린다.
- API: Render에서 `Deploy a specific commit`으로 이전 커밋을 배포한다.
- DB: 되돌리지 않는다. 앞으로 고치는 변경을 새로 만든다.
