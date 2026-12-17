# PLAN — happiness-discovery (Spring Boot 별도 서버)

작성 2026-12-16 · 요청 "검색·RAG → 예약·결제·알림 이벤트 → 예약 개선 + 양자내성 암호 같은 AI 보안, Java 25 + Spring Boot + 권장 DB, 단계별 개발"

## 1. 목표와 성공 기준

해피니스(사진작가 포트폴리오·촬영 예약) 도메인 옆에 붙는 **별도 Spring Boot 서버**를 만든다. 운영 API(Rust `apps/api-rs`)는 건드리지 않는다.
목적은 두 가지다. ① 해피니스에 "말로 찾는 작가 검색"과 "안전한 예약 흐름"을 더할 수 있는 서버, ② 이직용 포트폴리오에서 부족했던
**JPA · 메시지 큐(Kafka) · LLM 기능 · 보안**을 **숫자로 증명**하는 결과물.

| 성공 기준 | 측정 방법 |
|---|---|
| 하이브리드 검색이 키워드 단독보다 정확하다 | 평가 세트(질문 40개, 정답 라벨)로 Recall@10·nDCG@10·MRR을 키워드/벡터/하이브리드 3방식 비교 → `docs/EVAL.md` |
| 검색 응답이 빠르다 | 같은 평가에서 p50/p95 지연(ms) |
| 같은 시간대 이중 예약 0건 | 동시 요청 100개 시험에서 성공 정확히 1건 |
| 이벤트가 유실·중복 처리되지 않는다 | 트랜잭션 아웃박스 + 멱등 소비자 시험(같은 이벤트 2번 → 처리 1번), 실패 → 재시도 → DLT |
| 위조된 이벤트·영수증은 거부된다 | ML-DSA 서명 변조 시험 |
| 연락처는 DB에 평문으로 남지 않는다 | X25519+ML-KEM-768 하이브리드 봉투 암호화, DB 행에 평문 없음 시험 |
| 이상 예약을 잡아낸다 | Isolation Forest 탐지기를 합성 공격 데이터로 평가 → 정밀도·재현율 |
| 모든 단계가 CI에서 초록 | `./gradlew test` (Testcontainers: pgvector + Kafka) |

## 2. 왜 이 기술인가 (권장 DB 포함)

| 선택 | 이유 | 대안과 버린 이유 |
|---|---|---|
| **Java 25 (LTS)** | 표준 라이브러리에 ML-KEM(JEP 496)·ML-DSA(JEP 497)·KDF API(JEP 510)가 들어 있어 **외부 암호 라이브러리 없이** 양자내성 암호를 쓸 수 있다. 가상 스레드. | Bouncy Castle — 기능은 같지만 의존성 추가 |
| **Spring Boot 4.2** | 2026-12 최신 GA, Java 25 지원, Hibernate 7·Spring Kafka 4 | 3.x — 곧 지원 종료 |
| **PostgreSQL 17 + pgvector + pg_trgm (권장 DB)** | 관계형(예약·결제, 트랜잭션·제약)과 벡터 검색·전문 검색을 **DB 하나**로. 해피니스 운영 DB도 PostgreSQL(Supabase, pgvector 지원)이라 나중에 합치기 쉽다. 무료. | Elasticsearch/OpenSearch — 검색은 강하지만 DB가 둘이 되고 무료 호스팅이 어렵다(→ 사용자 ES 경험은 RRF·BM25 설계에 그대로 녹임). MongoDB — 예약의 트랜잭션·제약에 약함 |
| **Kafka (KRaft, 무료 오픈소스)** | 공고에서 가장 많이 요구. 파티션 키로 예약별 순서 보장, DLT | RabbitMQ — 더 단순하지만 공고 요구도 낮음 |
| **Flyway** | 스키마를 코드로, `ddl-auto: validate` | Hibernate update — 이 저장소에서 문서-코드 불일치 사고가 있었다 |
| **Gemini 무료 등급** (임베딩 `gemini-embedding-001` 768차원, 생성 flash) | 유료 API 금지 규칙. 키 없거나 `AI_DISABLED=1`이면 로컬 해시 임베딩·규칙 답으로 대체 | OpenAI — 유료 |
| **Testcontainers** | 실제 PostgreSQL·Kafka로 통합 시험 | H2 — pgvector·SKIP LOCKED 없음 |

## 3. 범위 (단계별)

각 단계는 **작업 브랜치에 커밋 1개 이상 + 테스트 통과**로 끝난다. 다음 단계는 앞 단계 테스트를 깨지 않는다.

### 0단계 — 뼈대
- `apps/discovery-api/` Gradle(Kotlin DSL) 9.9, Java 25 toolchain, Spring Boot 4.2, 가상 스레드 켬
- `compose.yaml`(pgvector/pgvector:pg17, apache/kafka KRaft), Flyway V1, `/actuator/health`
- 인증: 쓰기 API는 Bearer JWT(HS256, 해피니스와 같은 `JWT_SECRET`을 쓰면 그대로 연동, subject=회원 id). 읽기 검색은 공개 + IP당 속도 제한
- 공통 오류 응답 `ProblemDetail`(RFC 9457)
- CI `.github/workflows/discovery-api.yml`(이 폴더 변경 시에만)

### 1단계 — 작가·사진 하이브리드 검색 + RAG
- 표: `photographers`, `photos`(제목·설명·장르·분위기·태그·지역, `embedding vector(768)`, `search_text` + GIN trigram·tsvector)
- 검색 3갈래: ① 키워드(tsvector `simple` + pg_trgm 유사도 — 한국어는 형태소 분석기 없이 trigram이 현실적) ② 벡터(pgvector HNSW, 코사인) ③ **하이브리드 = RRF(k=60)** 융합, 작가 단위로 묶기(작가당 대표 사진 3장)
- `GET /api/search?q=&region=&genre=&mode=hybrid|keyword|vector&size=`
- `POST /api/search/ask {question}` RAG: 상위 8장 검색 → 모델에 `untrusted` 블록으로 전달 → JSON `{answer, photographerIds[]}` → **검색된 id만 허용**(환각 차단) → 실패·키 없음이면 규칙 답
- 색인: 사진 등록·수정 시 임베딩(외부 호출은 트랜잭션 밖, 실패하면 `embedding_status=PENDING` → 배치 재시도)
- 평가: `src/test/resources/eval/` 합성 데이터(작가 60·사진 300, 실명·연락처 없음) + 질문 40개 정답 → `EvalRunner`가 Recall@10·nDCG@10·MRR·p50/p95 출력 → `docs/EVAL.md`

### 2단계 — 예약 → 결제 → 알림 이벤트 (JPA + Kafka)
- 엔티티: `Booking`(상태 기계 REQUESTED → PAYMENT_PENDING → CONFIRMED / CANCELLED / EXPIRED / HELD_FOR_REVIEW, `@Version`), `Payment`(멱등 키, 모의 결제 — 진짜 PG 없음·무료), `Notification`
- 이중 예약 방지: 부분 유니크 인덱스 `(photographer_id, slot_start) WHERE status IN (활성 상태)` + 낙관적 락
- **트랜잭션 아웃박스**: 같은 트랜잭션에 `outbox_events` 기록 → `OutboxRelay`가 `FOR UPDATE SKIP LOCKED`로 집어 Kafka 발행(키 = bookingId, 순서 보장)
- 토픽: `booking.requested` → 결제 의도 생성 / `payment.completed` → 예약 확정 + 작가 알림 / `payment.failed` → 취소
- **멱등 소비자**: `processed_events(event_id PK)`, 재시도 3번(지수 백오프) 후 `*.DLT`
- 모의 결제 확정 `POST /api/payments/{id}/confirm`(웹훅 대용)

### 3단계 — 예약 기능 개선
- 가용 슬롯 계산 `GET /api/photographers/{id}/slots?from=&to=`: 요일·시간 칸·**버퍼 시간**·차단 날짜·기존 예약 반영, 시간대 Asia/Seoul
- **결제 대기 만료**: PAYMENT_PENDING 15분 지나면 EXPIRED(배치, 슬롯 반환) — 기존 해피니스는 REQUESTED가 하루 단위로만 정리됐다
- 취소·환불 규칙(촬영 7일 전 100%, 3일 전 50%, 그 뒤 0%) 과 **일정 변경**(같은 트랜잭션에서 슬롯 이동, 이중 예약 검사 재사용)
- 동시성 시험: 같은 슬롯 동시 100건 → 성공 1

### 4단계 — AI 보안 (양자내성 암호 + 이상 탐지 + 프롬프트 주입 방어)
- **PQC 봉투 암호화**: X25519 + **ML-KEM-768** 하이브리드 → HKDF-SHA256(JEP 510) → AES-256-GCM. 예약자 이름·연락처를 JPA `AttributeConverter`로 저장 시 암호화. 키 버전(`kid`)으로 키 교체 가능. 하이브리드인 이유: ML-KEM이 아직 새 알고리즘이라 고전 암호와 함께 써서 둘 중 하나만 살아 있어도 안전(현재 업계 이행 권고 방식)
- **ML-DSA-65 서명**: 아웃박스 이벤트에 서명 → 소비자가 검증 후 처리(변조 → DLT), 결제 영수증 서명 + 공개키 `GET /api/security/keys`
- **AI 이상 탐지**: Isolation Forest(외부 라이브러리 없이 직접 구현) — 특징: 최근 1시간 같은 요청자 예약 수, 서로 다른 작가 수, 촬영까지 남은 시간, 요청 시각, 최근 취소율, 금액 편차. 점수가 문턱을 넘으면 **자동 거절이 아니라 HELD_FOR_REVIEW**(사람이 확정, 해피니스 AI 규칙 "모델은 제안만"). 합성 정상·공격 데이터로 정밀도·재현율 측정
- **RAG 주입 방어**: `untrusted()` 블록, 공통 안전 규칙, 연락처 가림, 응답 JSON 정규화, `AI_DISABLED` 즉시 끄기 — 해피니스 `GUIDE_ai-agent-security.md`와 같은 규칙을 Java로

## 4. 넣지 않는 것
- 진짜 결제(PG 가입·수수료 → 유료), 진짜 푸시·메일 발송(알림은 DB 행 + 로그), 운영 배포(Render 무료 512MB에 Kafka까지는 무리 — 로컬·CI 시연 기준)
- 해피니스 운영 DB 연결·데이터 이전, 웹·모바일 화면(서버만; 붙일 화면은 다음 결정)

## 5. 위험과 대응
| 위험 | 대응 |
|---|---|
| Gemini 무료 한도 초과·장애 | 로컬 해시 임베딩·규칙 답 대체, 호출 상한·타임아웃 |
| 한국어 전문 검색 품질 | 형태소 분석기 없이 trigram + 벡터로 보완, 평가 세트로 확인 |
| ML-KEM API가 JDK마다 다를 수 있음 | JDK 25 표준 이름(`ML-KEM-768`, `ML-DSA-65`)만 쓰고 시험으로 고정 |
| 합성 데이터 평가가 실제와 다를 수 있음 | 문서에 "합성 데이터 기준" 명시, 운영 데이터 붙이면 다시 측정 |
| master 병합 시 다른 배포에 영향 | 새 폴더 + 경로 필터 CI만. Vercel(`apps/web`)·Render(api-rs) 설정과 무관. 병합은 사용자 승인 후 |

## 6. 다음 결정 (사용자)
1. PR 병합 여부(master 병합은 승인 후)
2. 이 서버를 해피니스 웹 "둘러보기" 검색창에 붙일지
3. 무료로 띄울 곳(예: Oracle Cloud 무료 VM 또는 집 맥북 상시 서버)
