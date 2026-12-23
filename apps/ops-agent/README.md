# ops-agent

운영 로그, 서버 상태, 테스트용 쿠버네티스를 읽고 보고서를 만드는 명령줄 프로그램. 아무것도 바꾸지 않는다.

```bash
cd apps/ops-agent
npm ci
npm run analyze -- --log ~/Downloads/render.log
npm run analyze -- --health https://happiness-api-ts.onrender.com
npm run analyze -- --log test/fixtures/api.log   # 연습용 로그
npm run analyze -- --cluster                   # 내 컴퓨터의 테스트용 클러스터만 (docs/kubernetes-design.md)
npm run review-migration                       # 저장소의 마이그레이션 전부. 뒤에 SQL 파일을 적으면 그것만
```

- 보고서: `reports/시각.md`, 실행 기록: `reports/audit.jsonl`. 둘 다 커밋하지 않는다. 저장소가 공개라 Actions에 올려도 안 된다
- 끝 코드: `0` 문제 없음, `1` 긴급·높음 문제나 장애, `2` 점검을 끝내지 못함. `review-migration`은 막을 문장이 있으면 `1`
- 검사: `npm run typecheck && npm test`
- Node 22.18 이상. 빌드 없이 TypeScript를 바로 실행하고, 실행할 때 쓰는 외부 패키지는 없다

## 새 에이전트 더하기

`src/agents/`에 `Agent<입력, 출력>`을 구현하고 `src/orchestrator.ts`에서 부른다. 바깥에 접속하면 허용 목록을 두고 `ctx.audit`로 기록한다. 쓰기 동작을 더하기 전에 `docs/security-policy.md`를 먼저 고친다.

설계: `docs/agent-design.md` · 순서: `docs/implementation-roadmap.md`
