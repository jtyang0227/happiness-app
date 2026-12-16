# discovery-api — 해피니스 탐색·예약 서버 (Java 25 · Spring Boot 4)

해피니스(사진작가 포트폴리오·촬영 예약) 옆에 붙는 **별도 서버**. 운영 API(Rust `apps/api-rs`)·웹은 건드리지 않고, 배포하지 않는다(로컬·CI 시연 기준).
계획 `docs/PLAN.md`, 개발 프롬프트 `docs/PROMPT.md`, 측정 결과 `docs/EVAL.md`.

| 단계 | 내용 | 핵심 |
|---|---|---|
| 1 | 말로 찾는 작가·사진 검색 + RAG | PostgreSQL 17 + pgvector(HNSW) + tsvector, 가중 RRF 하이브리드, Gemini 무료 임베딩(키 없으면 로컬 해시), RAG는 없는 id를 버리고 실패 시 규칙 답 |
| 2 | 예약 → 결제 → 알림 이벤트 | JPA + 트랜잭션 아웃박스(SKIP LOCKED) → Kafka → 멱등 소비자(processed_events), 재시도 2번 → `<topic>-dlt` |
| 3 | 예약 개선 | 가용 시간·차단일·버퍼, 결제 대기 15분 만료, 취소 환불(7일 100% · 3일 50% · 이후 0%), 일정 변경, 이중 예약은 DB 제외 제약(btree_gist) |
| 4 | AI 보안 | 연락처 칸 AES-256-GCM, 데이터 키는 **X25519 + ML-KEM-768 하이브리드 KEM** 봉투로만 저장, 이벤트·영수증 **ML-DSA-65 서명**, **Isolation Forest** 이상 예약 → 관리자 확인(자동 거절 없음) |

암호는 전부 JDK 25 표준 API(JEP 452 KEM · 496 ML-KEM · 497 ML-DSA · 510 KDF) — 외부 암호 라이브러리 없음.

## 실행

```bash
docker compose up -d            # pgvector(5433) + Kafka(9092)
JWT_SECRET=<32바이트 이상> ./gradlew bootRun   # 8095
./gradlew test                  # Testcontainers로 DB·Kafka를 띄워 37개
DISCOVERY_EVAL=1 GEMINI_API_KEY=... ./gradlew test --tests '*SearchEvalRunner'   # Gemini 검색 평가(무료 등급, 수 분)
```

환경 변수: `DATABASE_URL`·`DATABASE_USER`·`DATABASE_PASSWORD`, `KAFKA_BOOTSTRAP`, `JWT_SECRET`(해피니스 API와 같은 HS256 키, sub = 회원 id),
`GEMINI_API_KEY`(없으면 로컬), `AI_DISABLED=1`(즉시 끄기), `CRYPTO_KEY_DIR`(기본 `.keys`, 개인키 600 권한·커밋 금지), `CRYPTO_ACTIVE_KID`.

## API

| 경로 | 인증 | 설명 |
|---|---|---|
| `GET /api/search?q=&mode=&region=&size=` | 공개 | 하이브리드 검색(작가별 묶음, 사진 3장) |
| `POST /api/search/ask` | 공개(분당 제한) | RAG 추천 — 근거 사진 id만, 모델 실패 시 규칙 답 |
| `POST /api/photographers`, `POST /api/photographers/{id}/photos` | 로그인 | 내 작가 등록·사진 추가 |
| `GET /api/photographers/{id}/slots?from=&to=` | 공개 | 예약 가능 칸 |
| `PUT /api/photographers/{id}/availability`, `POST/DELETE …/blocked-dates/{date}` | 작가 본인 | 가용 시간·차단일 |
| `POST /api/bookings`, `GET /api/bookings`, `GET /api/bookings/{id}` | 로그인 | 예약(남의 예약은 404) |
| `POST /api/bookings/{id}/cancel`, `/reschedule` | 본인 | 취소(환불 규칙)·일정 변경 |
| `POST /api/payments/{id}/confirm?outcome=SUCCESS\|FAIL` + `Idempotency-Key` | 본인 | 모의 결제(같은 키 재요청 = 같은 결과) |
| `GET /api/notifications` | 로그인 | 내 알림 |
| `POST /api/admin/bookings/{id}/review` | ADMIN | 이상 탐지로 보류된 예약 풀기·거절 |
| `GET /api/security/keys` | 공개 | ML-DSA·ML-KEM 공개키(영수증 검증용) |

## 한계

- 평가 숫자는 **합성 데이터** 기준(운영 데이터가 거의 없음). 이상 탐지 학습 분포도 규칙으로 만든 것 — 실제 기록으로 다시 학습해야 한다.
- 결제는 모의(진짜 PG는 유료), 알림은 DB 행(푸시·메일 없음). 배포 안 함(Render 무료 512MB에 Kafka는 무리).
- 키 회전은 kid로 구분만 — 옛 키로 쓴 값을 새 키로 다시 암호화하는 작업은 없다.
