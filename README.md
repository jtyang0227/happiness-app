# Happiness

사진작가를 위한 포트폴리오 + 업무 앱입니다.
**보여주기**(포트폴리오·작업 노트) → **일 받기**(문의·예약) → **일 처리하기**(일정·약속·납품·수금)를 한 곳에서 합니다.
사진 모임(출사)을 열고 함께 다니는 기능도 있습니다.

- 웹: https://happiness.io.kr
- 휴대폰: 웹을 홈 화면에 설치해서 앱처럼 씁니다(PWA). 네이티브 앱(Expo)도 저장소에 있습니다.

---

## 한눈에 보기

| 영역 | 기술 | 폴더 | 상태 |
|---|---|---|---|
| 웹 | Next.js 16(정적 내보내기) · React 18 · TypeScript | [`apps/web`](apps/web) | 운영 (Vercel) |
| API | Rust · axum 0.8 · sqlx · tokio | [`apps/api-rs`](apps/api-rs) | 운영 (Render, Docker) |
| DB 스키마·계약 테스트 | Prisma 7 · PostgreSQL(Supabase) · HTTP 계약 테스트 | [`apps/api`](apps/api) | 스키마 기준 |
| 모바일 | React Native 0.88 · Expo SDK 58 · TypeScript | [`mobile`](mobile) | 개발 |
| 공유 API 타입 | `.d.ts` 계약(웹·모바일이 같은 타입을 씀) | [`packages/api-contract`](packages/api-contract) | 사용 중 |
| 읽기 전용 MCP 서버 | Node · TypeScript · MCP SDK | [`mcp-server`](mcp-server) | 도구 |
| **탐색·예약 서버 (포트폴리오)** | **Java 25 · Spring Boot 4 · pgvector · Kafka · 양자내성 암호** | [`apps/discovery-api`](apps/discovery-api) | 시연용 (배포 안 함) |

```mermaid
flowchart LR
  U[사용자<br/>웹·휴대폰] --> W[웹<br/>Next.js · Vercel]
  W --> A[API<br/>Rust axum · Render]
  M[모바일<br/>Expo] --> A
  A --> P[(PostgreSQL<br/>Supabase)]
  A --> S[(Storage<br/>사진)]
  A --> R[(Redis<br/>Upstash)]
  A -. 선택 .-> G[Gemini<br/>AI 추천]
```

---

## 주요 기능

**보여주기**
- 공개 포트폴리오: 템플릿 4종 + 블록을 직접 쌓는 "직접 구성"
- 작업 노트: 사진 한 장이 아니라 작업 1건(유형·클라이언트·시기·이야기) 단위로 보여 주기
- 둘러보기: 사진·작업 탐색, 비슷한 사진, 색 분위기("결") 필터, 무드보드와 공유 링크

**일 받기**
- 촬영 문의 폼, 3단계 예약(유형 → 날짜·시간 → 연락처), "예약 받는 중" 배지

**일 처리하기**
- 업무 허브: 새 문의·예약 요청·미수금·납품 대기·약속을 카드 하나씩으로
- 일정: 예약·약속·모임을 한 달력에, Google·Apple 캘린더 구독(.ics)
- 납품: 비밀번호를 걸 수 있는 고객 확인 링크, 고객이 고르고 승인
- 예약별 촬영 준비 체크리스트와 계약금·잔금 상태

**모임(출사)**
- 모임 열기·참여·대기자 자동 승격, 진행 중 피드·앨범·베스트 포토
- 월간 출사 투표, 빛 예보(골든아워), 색 사냥, 공연·전시 예매 오픈 알림
- 모임 도우미 "해피": 상황별 할 일 카드, 질문 답하기, 모임장 대신 정해진 일 처리

**보안·개인정보**
- 남의 데이터 접근(IDOR) 차단, 연락처 가림, 로그인 잠금, 비밀번호 바꾸면 다른 기기 즉시 로그아웃
- 웹 CSP, 업로드 파일 내용 검사, 속도 제한, AI 기능은 회원 자료를 따로 감싸고 연락처를 지운 뒤 모델로 보냄

---

## 탐색·예약 서버 — Java 25 · Spring Boot 4 (포트폴리오 프로젝트)

해피니스 옆에 붙는 별도 서버로 **JPA, 메시지 큐, LLM 검색, 양자내성 암호**를 직접 만들고 숫자로 확인했습니다.
자세한 설명은 [`apps/discovery-api`](apps/discovery-api)에 있습니다.

| 단계 | 만든 것 | 확인한 숫자 |
|---|---|---|
| 1 | 말로 찾는 하이브리드 검색 (pgvector + 전문 검색) | 바꿔 말한 질문 nDCG@10: 키워드 0.733 · 벡터 0.913 · 하이브리드 0.866 |
| 2 | 예약 → 결제 → 알림 이벤트 (아웃박스 + Kafka) | 같은 이벤트 두 번 → 한 번만 처리, 위조 이벤트 → 실패 큐 |
| 3 | 이중 예약 차단·변경·만료·환불 | 같은 칸 동시 요청 100개 → 성공 1 |
| 4 | 양자내성 암호 + 이상 예약 탐지 | 연락처는 DB에 암호문만, 이상 탐지 재현율 85% · 오탐 2% |

---

## 로컬에서 실행

### 웹

```bash
cd apps/web
npm install
npm run dev          # http://localhost:3000
npm run typecheck && npm test && npm run build
```

### API (Rust)

```bash
apps/api/scripts/dev-env.sh up      # PostgreSQL·Redis·가짜 Storage·Rust API(8090)를 한 번에
cd apps/api-rs && cargo test --release
cd apps/api && npm run test:contract   # HTTP 계약 테스트
```

### 모바일

```bash
cd mobile
npm install --legacy-peer-deps
npm start                         # Expo
npm run typecheck
```

### 탐색·예약 서버 (Java 25)

```bash
cd apps/discovery-api
docker compose up -d              # pgvector + Kafka
./gradlew test                    # 시험 40개 (Testcontainers)
JWT_SECRET=<32바이트 이상> ./gradlew bootRun   # http://localhost:8095
```

---

## 문서

| 문서 | 내용 |
|---|---|
| [`CLAUDE.md`](CLAUDE.md) | 작업 규칙, 구조, 기능별 상세 기록 |
| [`DESIGN_PROMPTS/planning/PROJECT_MEMORY.md`](DESIGN_PROMPTS/planning/PROJECT_MEMORY.md) | 한 장 요약 (검증 명령·함정·배포 현황) |
| [`DESIGN_PROMPTS/planning/`](DESIGN_PROMPTS/planning) | 기획 문서 |
| [`DESIGN_PROMPTS/design/`](DESIGN_PROMPTS/design) | 화면 디자인 문서 |
| [`apps/api-rs/README.md`](apps/api-rs/README.md) | API 서버 영역·환경 변수 |
| [`apps/discovery-api/docs/EVAL.md`](apps/discovery-api/docs/EVAL.md) | 탐색·예약 서버 측정 결과 |
