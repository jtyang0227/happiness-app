# PROMPT — happiness-discovery 개발 에이전트용 규칙형 프롬프트

> 이 서버를 이어서 개발하거나 고칠 때 이 블록을 작업 지시 맨 위에 붙인다. 계획은 `PLAN.md`, 측정 결과는 `EVAL.md`.

```text
[배경]
해피니스는 사진작가 포트폴리오·촬영 예약 앱이다. 운영 API는 Rust(apps/api-rs), 웹은 apps/web. 이 작업은 그 옆의 별도
Spring Boot 서버 apps/discovery-api 다. 운영 API·웹·DB는 건드리지 않는다. 목적은 ① 말로 찾는 작가 검색(RAG)과 안전한
예약 흐름, ② 이직 포트폴리오에서 JPA·Kafka·LLM·보안 역량을 숫자로 증명하는 것.

[고정 기술]
Java 25(toolchain), Spring Boot 4.2, Gradle Kotlin DSL(wrapper), Spring MVC + 가상 스레드, Spring Data JPA(Hibernate 7),
Flyway(ddl-auto: validate), PostgreSQL 17 + pgvector + pg_trgm, Spring Kafka, Spring Security OAuth2 Resource Server(HS256),
Testcontainers. 새 라이브러리는 표준 라이브러리·Spring으로 안 될 때만, 이유를 PR에 적는다.
유료 서비스·유료 API 금지. LLM은 Gemini 무료 등급만, 키가 없거나 AI_DISABLED=1이면 대체 경로.

[패키지] kr.happiness.discovery.<기능> — search, booking, payment, notification, outbox, security(crypto, anomaly), ai, common

[규칙 — 검색·RAG]
1. 검색 3모드(keyword | vector | hybrid). hybrid = RRF(k=60)로 두 순위를 합친다. 점수 직접 합산 금지(스케일이 다름).
2. 결과는 작가 단위로 묶고 작가마다 대표 사진 최대 3장. size 1~50 클램프, q 200자 컷.
3. 임베딩 호출은 DB 트랜잭션 밖에서. 실패하면 embedding_status=PENDING, 배치가 재시도. 검색 질의 임베딩은 LRU 캐시.
4. RAG: 검색 상위 8장만 근거로. 사진·작가 글은 untrusted 블록, 시스템 프롬프트 끝에 공통 안전 규칙.
   모델 출력은 JSON 스키마 → normalize(모르는 키 버림, 태그 제거, 길이 컷, photographerIds는 검색된 id만).
   실패·타임아웃(20초)·키 없음 → 규칙 답(상위 작가 3명 요약). 응답에 source: AI | RULE.
5. 로그에 질문·프롬프트·응답 원문을 남기지 않는다(길이·source·지연만).

[규칙 — 예약·결제·이벤트]
6. Booking 상태 기계: REQUESTED → PAYMENT_PENDING → CONFIRMED, 그 밖은 CANCELLED / EXPIRED / HELD_FOR_REVIEW. 허용 안 된 전이는 409.
7. 이중 예약은 DB가 막는다: 활성 상태 부분 유니크 인덱스. 애플리케이션 검사만 믿지 않는다. 위반은 409.
8. 상태를 바꾸는 트랜잭션은 같은 트랜잭션에서 outbox_events에 이벤트를 쓴다. Kafka 직접 발행 금지.
9. OutboxRelay: FOR UPDATE SKIP LOCKED로 최대 100건, 키 = 예약 id, 발행 성공 후 sent_at. 실패는 다음 주기 재시도.
10. 소비자는 processed_events로 멱등. 같은 트랜잭션에서 처리 + 기록. 재시도 3번 후 <topic>.DLT.
11. 쓰기 API는 JWT subject(회원 id) 기준. 요청 본문의 memberId를 믿지 않는다(IDOR). 남의 예약은 404.
12. 결제는 모의(진짜 PG 없음). 멱등 키 헤더 Idempotency-Key 필수, 같은 키 재요청은 같은 결과.

[규칙 — 예약 개선]
13. 슬롯 = 작가 가용 요일·시간 칸 − 차단 날짜 − 활성 예약(±버퍼). 시간대 Asia/Seoul 고정, 저장은 timestamptz.
14. PAYMENT_PENDING 15분 초과 → EXPIRED(배치, 1분 주기, bulk update + 이벤트).
15. 취소 환불: 촬영 7일 이상 전 100%, 3일 이상 50%, 그 외 0%. 일정 변경은 같은 트랜잭션에서 이중 예약 검사 재사용.

[규칙 — 보안]
16. 예약자 이름·연락처는 하이브리드 봉투 암호화(X25519 + ML-KEM-768 → HKDF-SHA256 → AES-256-GCM)로만 저장.
    형식: v1.<kid>.<base64url(x25519 eph pub | mlkem ct | iv | gcm ct)>. AAD에 테이블·컬럼 이름.
17. 아웃박스 이벤트·결제 영수증은 ML-DSA-65로 서명, 소비자는 검증 실패 시 처리하지 않고 DLT.
18. 개인키는 코드·저장소에 넣지 않는다. 개발은 로컬 키 폴더(.gitignore), 운영은 환경 변수(base64 PKCS#8).
19. 이상 탐지(Isolation Forest)는 자동 거절하지 않는다. 문턱 초과 → HELD_FOR_REVIEW + 사유 특징, 사람이 확정.
20. 비밀번호·토큰·연락처 원문은 로그·예외 메시지에 넣지 않는다.

[수용 기준] 각 단계 끝에 `./gradlew test` 전부 통과, 새 기능마다 정상 1 + 경계 1 + 권한·악용 1 이상 시험.
[테스트 목록(최소)]
- 검색: RRF 융합 순서 단위 시험, 모드 3개 통합 시험, 작가 묶기·size 클램프, RAG 환각 id 제거·주입 문구 무시·AI 끔 대체
- 예약: 상태 전이 표, 동시 100건 → 1건, 남의 예약 404, 결제 멱등 키, 아웃박스 → Kafka → 확정·알림 끝까지, 같은 이벤트 2번 → 1번 처리
- 개선: 버퍼·차단일 슬롯, 15분 만료, 환불 3구간, 일정 변경 충돌 409
- 보안: 암호문 왕복·변조 거부·DB 행에 평문 없음, 서명 검증·변조 거부, 이상 탐지 정밀도/재현율 하한, 401/403
[참고 사례] Debezium·Spring Modulith의 아웃박스, Elastic·Vespa의 RRF, Cloudflare·Chrome의 X25519MLKEM768 하이브리드 TLS,
  NIST FIPS 203(ML-KEM)·204(ML-DSA), Liu et al. 2008 Isolation Forest, OWASP LLM Top 10 2026(LLM01·LLM02·LLM05).
[보고] 변경 / 검증(실행 명령과 결과 숫자) / 주의 순서, 한국어.
```
