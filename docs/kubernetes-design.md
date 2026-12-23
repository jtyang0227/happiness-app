# 쿠버네티스 설계

> 2026-12-23. **설계만 있고 클러스터·차트는 아직 없다.** 사용자가 고른 범위는 무료 테스트용(DEV)이다. 운영은 Vercel·Render를 그대로 쓴다.

## 범위

| | DEV | PROD |
|---|---|---|
| 위치 | 내 컴퓨터의 kind | 만들지 않음 |
| 비용 | 없음 | 항상 켜 두면 월 약 $48~170로 추정. 무료 규칙과 맞지 않음 |
| 데이터 | 클러스터 안의 PostgreSQL·Redis와 가짜 데이터 | 해당 없음 |
| 배포 | `helm upgrade --install` | 해당 없음 |

## DEV에 올릴 것 (5단계)

- `api`: `apps/api-rs/Dockerfile` 그대로, 복제 1개. 배치와 실시간 신호가 프로세스 안에 있어 늘리지 않는다
- `postgres`, `redis`: 공식 이미지. DB 표는 Prisma 마이그레이션을 Job으로 넣는다
- `web`: Dockerfile이 아직 없다. API가 먼저 뜬 뒤에 만든다

환경별 차이는 `values.yaml`과 `values-dev.yaml`로 나눈다. 운영용 값 파일은 만들지 않는다. 있으면 실수로 쓸 수 있다.

## 상태 검사

| 검사 | 지금 쓸 수 있는 것 | 필요한 것 |
|---|---|---|
| 살아 있는지(liveness) | `/actuator/health` | 없음 |
| 요청을 받아도 되는지(readiness) | 없음 | DB와 Redis까지 보는 새 주소 |

지금 주소를 readiness로 쓰면 DB가 끊겨도 정상으로 보이므로 쓰지 않는다.

## 권한

에이전트용 서비스 계정은 DEV 네임스페이스 하나에서 읽기만 한다. `secrets` 읽기, `pods/exec`, 만들기·고치기·지우기는 모두 뺀다.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: ops-agent-read
  namespace: happiness-dev
rules:
  - apiGroups: [""]
    resources: [pods, pods/log, events, services]
    verbs: [get, list, watch]
  - apiGroups: [apps]
    resources: [deployments, replicasets]
    verbs: [get, list, watch]
```

## 미루는 것

- **Argo CD**: 배포할 클러스터가 하나뿐이고 내 컴퓨터에만 있어 얻는 것이 적다.
- **Prometheus·Grafana·Loki**: API에 지표가 생긴 뒤에 DEV에 붙인다. 메모리를 얼마나 쓰는지는 재 보지 않았다.

## 운영을 옮기려면 먼저 필요한 것

1. 매달 비용에 대한 사용자 결정
2. API에서 배치 분리, 실시간 신호를 Redis로 옮기기
3. 준비 상태 주소, JSON 로그, 지표
4. DB 백업과 복구 연습
