# discovery-api — 해피니스 탐색·예약 서버

**Java 25 · Spring Boot 4.2 · PostgreSQL 17 + pgvector · Kafka · 양자내성 암호(ML-KEM / ML-DSA)**

사진작가 포트폴리오·촬영 예약 앱 [해피니스](../../README.md) 옆에 붙는 별도 서버입니다.
JPA, 메시지 큐, LLM 검색, 양자내성 암호를 직접 만들고 **숫자로 확인**하는 것이 목표입니다.
운영 API(Rust `apps/api-rs`)와 웹은 건드리지 않고, 배포하지 않습니다(로컬·CI 시연용).

> 측정 결과 전체: [`docs/EVAL.md`](docs/EVAL.md) · 단계 계획: [`docs/PLAN.md`](docs/PLAN.md) · 개발 프롬프트: [`docs/PROMPT.md`](docs/PROMPT.md)

---

## 결과 요약

| 단계 | 만든 것 | 확인한 결과 |
|---|---|---|
| 1. 검색 | 키워드 + 의미(벡터) 하이브리드 검색, RAG 추천 | 바꿔 말한 질문 nDCG@10 — 키워드 0.733 · **벡터 0.913** · 하이브리드 0.866 |
| 2. 이벤트 | 예약 → 결제 → 알림 (트랜잭션 아웃박스 + Kafka) | 같은 이벤트 두 번 → **한 번만 처리** · 위조 이벤트 → 실패 큐 |
| 3. 예약 | 이중 예약 차단 · 일정 변경 · 결제 대기 만료 · 환불 규칙 | 같은 칸 동시 요청 100개 → **성공 1, 충돌 99** |
| 4. 보안 | 연락처 하이브리드 암호화 · 서명 · 이상 예약 탐지 | DB에 **암호문만** · 이상 탐지 재현율 **85%** · 오탐 **2%** |

시험 **60개 통과** (Testcontainers로 실제 PostgreSQL 17 + Kafka 3.9를 띄워서 실행). 숫자는 모두 합성 데이터 기준입니다.

---

## 구조

```mermaid
flowchart TB
  C[클라이언트] -->|JWT| API[Spring Boot 4<br/>가상 스레드]

  subgraph Search[1. 검색]
    API --> KW[키워드<br/>tsvector + pg_trgm]
    API --> VEC[의미<br/>pgvector HNSW]
    VEC -. 질문 임베딩 .-> GEM[Gemini 무료<br/>embedding-001]
    KW --> RRF[가중 RRF로 합치기]
    VEC --> RRF
  end

  subgraph Booking[2·3. 예약 이벤트]
    API --> TX[(예약 + 아웃박스<br/>한 트랜잭션)]
    TX --> RELAY[아웃박스 릴레이<br/>SKIP LOCKED]
    RELAY -->|ML-DSA 서명| K[[Kafka]]
    K --> PAY[결제 소비자]
    K --> NOTI[알림 소비자]
    K -. 서명 불일치·재시도 초과 .-> DLT[[실패 큐 -dlt]]
  end

  subgraph Security[4. 보안]
    API --> AF[Isolation Forest<br/>이상 예약 탐지]
    TX --> ENC[연락처 AES-256-GCM<br/>키는 X25519 + ML-KEM-768]
  end
```

---

## 1단계 — 말로 찾는 검색

두 가지 방식으로 따로 찾은 뒤, **순위**만 보고 합칩니다.

| 방식 | 어떻게 | 강한 질문 |
|---|---|---|
| 키워드 | PostgreSQL 전문 검색(`tsvector`) + 글자 조각 비교(`pg_trgm`) | 작가 이름·지명처럼 정확한 말 |
| 의미 | 사진 설명을 Gemini로 768차원 벡터로 바꿔 `pgvector`(HNSW)에 저장, 가까운 것 찾기 | "해 질 녘 해변 결혼 사진"처럼 바꿔 말한 질문 |
| 합치기 | 가중 RRF — 두 목록의 순위로 점수를 더함(점수 단위가 달라도 공정) | 둘 다 |

- 결과는 작가별로 묶고 사진 3장씩 보여 줍니다.
- 임베딩 호출이 실패하거나 한도에 걸리면 키워드 결과만으로 답합니다. 같은 질문은 메모리 캐시(LRU 1,000)로 다시 부르지 않습니다.
- **RAG 추천**: 검색으로 찾은 사진만 모델에게 주고 추천 문장을 쓰게 합니다. 목록에 없는 사진 id는 버리고, 모델이 실패하면 규칙으로 만든 답을 줍니다.

**측정** — 작가 60명 × 사진 5장 = 300장, 바꿔 말한 질문 40개(정답 등급 라벨). 앞 20개로 합치는 비율을 고르고, 보지 않은 뒤 20개로 점수를 냈습니다.

| 방식 | Recall@10 | nDCG@10 | MRR | 응답 p50 |
|---|---|---|---|---|
| 키워드 | 0.665 | 0.733 | 0.967 | 25 ms |
| 벡터 | **0.906** | **0.913** | 1.000 | 60 ms |
| 하이브리드 | 0.833 | 0.866 | 1.000 | 76 ms |

이 질문 유형에서는 벡터 단독이 가장 좋았습니다. 작가 이름 같은 **정확한 말** 질문 20개는 12/17에 따로 쟀고, 결과는 바로 아래에 있습니다.

**검색 개선 1단계 (12/16, 무료)** — 한글 2글자 색인(pg_bigm 방식을 기본 `tsvector`로), 벡터 후보 수·반복 스캔 설정(지역 필터 시 결과 5개 → 50개), 임베딩에 "작가 이름 — 제목"을 제목으로, 작가 이름도 색인에 포함. Gemini로 잰 결과 작가 이름 검색(하이브리드 nDCG@10)이 **0.600 → 1.000**, 바꿔 말한 질문은 0.858 → 0.874. 키워드 가중치는 측정으로 0.2로 정했습니다. 임베딩에 보내는 글 형식 5가지도 비교해(12/23) 지금 형식을 유지했고, 무료 공개 리랭커(bge-reranker-v2-m3)도 재 봤지만 느린 데 비해 이득이 없어 쓰지 않습니다. 자세한 표는 [docs/EVAL.md](docs/EVAL.md) 1-1~1-3.

## 2단계 — 예약 → 결제 → 알림 이벤트

- 예약 저장과 이벤트 기록을 **한 트랜잭션**에 넣고(트랜잭션 아웃박스), 릴레이가 `FOR UPDATE SKIP LOCKED`로 꺼내 Kafka로 보냅니다. DB와 메시지가 어긋나지 않습니다.
- 소비자는 `processed_events` 표로 **이미 처리한 이벤트를 건너뜁니다**(멱등).
- 이벤트마다 **ML-DSA-65 서명**을 붙이고, 소비자는 처리 전에 검증합니다. 서명이 틀리면 재시도 없이 `<topic>-dlt`로 보냅니다.
- 결제는 `Idempotency-Key`를 받습니다. 같은 키로 다시 보내면 같은 결과, 다른 키면 409.

## 3단계 — 예약 개선

- 이중 예약은 코드가 아니라 **DB 제약**으로 막습니다: `EXCLUDE USING gist (photographer_id WITH =, tstzrange(slot_start, occupied_until) WITH &&)` — 같은 작가의 진행 중 예약끼리 시간(버퍼 포함)이 겹치면 거절합니다.
- 작가별 가용 시간·차단일·버퍼, 결제 대기 15분이 지나면 자동 만료하고 칸을 다시 엽니다.
- 취소 환불: 7일 전 100% · 3일 전 50% · 이후 0%. 확정 뒤 일정을 바꾸면 그때의 환불률이 상한으로 남는다(먼 날로 옮긴 뒤 취소해 더 돌려받지 못한다). 일정 변경은 빈 칸이면 200, 남이 잡은 칸이면 409.
- 남의 예약을 조회·결제·취소하면 404(존재 여부도 숨김).

## 4단계 — 양자내성 암호 + AI 보안

| 기능 | 구현 |
|---|---|
| 연락처 암호화 | 이름·연락처 칸을 AES-256-GCM으로 암호화(JPA 컨버터). 형식 `v1.<kid>.<iv+암호문>`, 키 id와 용도를 AAD로 묶어 다른 곳에 옮겨 붙이면 복호화 실패 |
| 키 보관 | 데이터 키를 **X25519 + ML-KEM-768 하이브리드 KEM** → HKDF-SHA256으로 감싼 봉투만 디스크에 저장. 둘 중 하나만 깨져도 안전 |
| 데이터 키 교체 | `CRYPTO_ACTIVE_KID`를 새 이름으로 바꾸고 다시 켜면 새 데이터 키를 만들고, 옛 키로 잠긴 연락처를 200행씩 새 키로 다시 잠금. 서비스는 멈추지 않고, 중간에 꺼져도 남은 행부터 이어 감 |
| 서명 | 이벤트와 결제 영수증에 **ML-DSA-65** 서명. 형식 `v1.<서명 키 id>.<서명>`, 공개키는 `GET /api/security/keys`의 `verifyKeys` |
| 서명 키 교체 | `CRYPTO_SIGNING_KID`를 바꾸고 다시 켜면 새 서명만 새 키로 함. 예전 영수증과 아직 처리되지 않은 이벤트는 남아 있는 옛 공개키로 계속 검증 |
| KEM 키 교체 | `CRYPTO_KEM_KID`를 바꾸고 다시 켜면 켜질 때 `.dek` 봉투를 전부 새 X25519 + ML-KEM 키로 다시 감쌈. DB 값은 그대로라 바로 끝남 |
| 이상 예약 탐지 | **Isolation Forest를 직접 구현**. 특징 5개(최근 1시간·24시간 요청 수, 24시간 작가 수, 30일 취소·만료 수, 촬영까지 남은 날 — 개인정보 없음) |

암호는 전부 **JDK 25 표준 API**(JEP 452 KEM · 496 ML-KEM · 497 ML-DSA · 510 KDF)로 만들었고 외부 암호 라이브러리는 쓰지 않았습니다.

**데이터 키 교체 순서** — ① `CRYPTO_ACTIVE_KID=k2`로 다시 켠다 ② 관리자로 `GET /api/admin/crypto/keys`를 불러 `data.removable`에 `k1`이 나오는지 본다(아직 남아 있으면 `valuesByKid`에 수가 보인다) ③ 그때 `k1.dek`를 키 폴더에서 치운다. 옛 DB 백업을 되살릴 일이 있으면 그 키는 따로 보관한다. 서버가 여러 대면 `k2.dek`를 모든 서버에 먼저 넣고 다시 켠 뒤 ①을 한다(모르는 키로 잠긴 값은 읽지 못한다).
실제 서버로 확인(12/23): 예약 1만 건이 약 4초에 바뀌었고, 새 키로 켠 직후(아직 옛 키로 잠긴 상태)와 바뀐 뒤 모두 예약 조회가 됐으며, `k1.dek`를 치운 뒤 다시 켜도 읽혔다.

**서명 키·KEM 키 교체 순서** — ① `CRYPTO_SIGNING_KID=s2` 또는 `CRYPTO_KEM_KID=m2`로 다시 켠다 ② 같은 관리자 경로에서 `signing.removablePrivate`(또는 `kem.removable`)에 옛 id가 나오는지 본다 ③ 옛 개인키를 치운다.

| 옛 키 | 파일(첫 키는 id 없이 저장) | 치울 것 |
|---|---|---|
| 서명 키 `s1` | `mldsa.key`, `mldsa.pub` | `.key`만. `.pub`은 예전 영수증 검증에 필요하니 남긴다 |
| KEM 키 `m1` | `x25519.*`, `mlkem.*` | 넷 다 |

- 서명 키가 **새어 나갔다면** `.pub`까지 치워야 한다. 남겨 두면 훔친 키로 만든 서명도 맞다고 나온다. 대신 그 키로 서명한 예전 영수증은 검증되지 않는다(`signing.missing`에 보인다).
- KEM 키가 **새어 나갔다면** 데이터 키도 함께 바꾼다. 예전 `.dek` 사본을 가진 사람은 옛 KEM 키로 데이터 키를 꺼낼 수 있다.
- 서버가 여러 대면 새 `mldsa-s2.pub`을 모든 서버에 먼저 넣고 다시 켠 뒤 바꾼다. 모르는 키로 서명된 이벤트는 DLT로 간다.
- 키 파일이 한 쌍 중 하나만 있으면 새로 만들지 않고 멈춘다. 덮어쓰면 예전 서명을 검증할 공개키를 잃기 때문이다.

실제 서버로 확인(12/23): 이전 버전으로 만든 예약·영수증을 두고 새 버전을 `s2`·`m2`로 켰더니 예약이 읽히고, 이전 버전이 서명하고 처리하지 못한 이벤트도 알림까지 갔다. 옛 개인키를 전부 치운 뒤 서버 두 대를 새 데이터 키로 동시에 켜도 서로의 예약을 읽었고, 예전 영수증은 공개 API의 공개키만으로 검증됐다.

이상 탐지 기준은 고정 숫자 대신 **평소 점수의 분위수**로 잡습니다.

| 기준 | 재현율 | 오탐률 | 정밀도 |
|---|---|---|---|
| 0.95 | 0.927 | 5.4% | 0.722 |
| **0.98 (기본)** | **0.847** | **2.1%** | **0.861** |
| 0.99 | 0.750 | 1.2% | 0.907 |

걸린 예약은 거절하지 않고 `HELD_FOR_REVIEW`로 두고 관리자가 확인합니다. 처음 쓰는 회원의 평범한 예약은 보류되지 않습니다.

---

## 실행

```bash
docker compose up -d                              # pgvector(5433) + Kafka(9092)
JWT_SECRET=<32바이트 이상> ./gradlew bootRun       # http://localhost:8095
./gradlew test                                    # Testcontainers로 DB·Kafka를 띄워 60개
DISCOVERY_EVAL=1 GEMINI_API_KEY=... ./gradlew test --tests '*SearchEvalRunner'   # Gemini 검색 평가
```

| 환경 변수 | 설명 |
|---|---|
| `DATABASE_URL` · `DATABASE_USER` · `DATABASE_PASSWORD` | PostgreSQL(pgvector) |
| `KAFKA_BOOTSTRAP` | Kafka 주소 |
| `JWT_SECRET` | 해피니스 API와 같은 비밀. 길이로 HS256·384·512를 고르고(해피니스와 같은 규칙) `type=ACCESS` 토큰만 받는다(sub = 회원 id) |
| `GEMINI_API_KEY` | 없으면 로컬 해시 임베딩(외부 호출 없음) |
| `AI_DISABLED=1` | AI 즉시 끄기 |
| `CRYPTO_KEY_DIR` · `CRYPTO_ACTIVE_KID` | 키 폴더(기본 `.keys`, 개인키 600 권한, 커밋 금지) · 지금 쓰는 키 id |

## API

| 경로 | 인증 | 설명 |
|---|---|---|
| `GET /api/search?q=&mode=&region=&size=` | 공개 | 하이브리드 검색(작가별 묶음) |
| `POST /api/search/ask` | 공개(분당 제한) | RAG 추천 |
| `POST /api/photographers`, `POST /api/photographers/{id}/photos` | 로그인 | 작가 등록·사진 추가 |
| `GET /api/photographers/{id}/slots?from=&to=` | 공개 | 예약 가능 칸 |
| `PUT /api/photographers/{id}/availability`, `POST·DELETE …/blocked-dates/{date}` | 작가 본인 | 가용 시간·차단일 |
| `POST /api/bookings`, `GET /api/bookings`, `GET /api/bookings/{id}` | 로그인 | 예약 |
| `POST /api/bookings/{id}/cancel`, `/reschedule` | 본인 | 취소·일정 변경 |
| `POST /api/payments/{id}/confirm?outcome=SUCCESS\|FAIL` + `Idempotency-Key` | 본인 | 모의 결제 |
| `GET /api/notifications` | 로그인 | 내 알림 |
| `POST /api/admin/bookings/{id}/review` | 관리자(WM·SA) | 보류된 예약 풀기·거절 |
| `GET /api/admin/crypto/keys` | 관리자(WM·SA) | 키 교체 진행 상황(데이터·서명·KEM 키별로 쓰이는 수와 치워도 되는 옛 키) |
| `GET /api/security/keys` | 공개 | ML-DSA·ML-KEM 공개키 |

## 한계

- 숫자는 **합성 데이터** 기준입니다(운영 데이터가 거의 없음). 이상 탐지도 실제 기록으로 다시 학습해야 합니다.
- 결제는 모의(진짜 PG는 유료), 알림은 DB 행입니다(푸시·메일 없음).
- 배포하지 않습니다(Render 무료 512MB에 Kafka는 무리).
- 키 교체는 설정을 바꾸고 다시 켜야 시작합니다(주기적 자동 교체 없음). 치워도 되는 옛 키 파일은 알려 주기만 하고 지우지 않습니다.
