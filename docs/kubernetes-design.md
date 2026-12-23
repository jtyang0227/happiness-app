# 쿠버네티스 설계

> 2026-12-23. 테스트용(DEV) 차트가 `infra/helm/happiness-dev`에 있다. 늘 켜져 있는 클러스터는 없고, 쓸 때 만들었다가 지운다. 사용자가 고른 범위는 무료 테스트용이다. 운영은 Vercel·Render를 그대로 쓴다.

## 범위

| | DEV | PROD |
|---|---|---|
| 위치 | 내 컴퓨터의 kind | 만들지 않음 |
| 비용 | 없음 | 항상 켜 두면 월 약 $48~170로 추정. 무료 규칙과 맞지 않음 |
| 데이터 | 클러스터 안의 PostgreSQL·Redis와 가짜 데이터 | 해당 없음 |
| 배포 | `helm upgrade --install` | 해당 없음 |

## 띄우기

Docker, kind, helm, kubectl이 필요하다. 저장소 맨 위에서 실행한다.

```bash
kind create cluster --name happiness-dev
docker build -f apps/api-rs/Dockerfile -t happiness-api:dev .
docker build -f infra/db.Dockerfile -t happiness-db:dev apps/api/prisma/migrations
kind load docker-image happiness-api:dev happiness-db:dev --name happiness-dev
helm upgrade --install happiness infra/helm/happiness-dev -n happiness-dev --create-namespace --kube-context kind-happiness-dev --wait --reset-values

cd apps/ops-agent && npm run analyze -- --cluster   # 고장 난 Pod와 API 오류 찾기
kind delete cluster --name happiness-dev            # 다 쓴 뒤
```

**확인한 것과 못 한 것**: 이 차트는 클라우드 개발 컨테이너의 k3s 1.34에서 확인했다. 그 컨테이너에서는 kind가 켜지지 않아서, 위의 `kind` 명령 세 줄은 아직 실행해 보지 못했다.

| 일부러 낸 고장 | 결과 |
|---|---|
| Redis 끄기 | API는 계속 준비됨. 준비 상태 주소에 `redis: DOWN` |
| DB 끄기, DB 비밀번호 틀리기 | API가 준비 안 됨으로 바뀌고 다시 켜지지는 않는다. DB가 돌아오면 저절로 준비됨. DB 끄기는 에이전트도 찾음 |
| 없는 이미지 | 에이전트가 `ImagePullBackOff`를 찾음 |
| `DATABASE_URL` 빼기 | 에이전트가 `CrashLoopBackOff`와 원인 로그를 찾음 |
| DB 표 이름 바꾸기 | 500 오류의 경로와 처리한 함수 줄을 찾음 |

## DEV에 있는 것

- `api`: `apps/api-rs/Dockerfile` 그대로, 복제 1개. 배치와 실시간 신호가 프로세스 안에 있어 늘리지 않는다
- `postgres`: 공식 이미지에 Prisma 마이그레이션 SQL을 담은 `infra/db.Dockerfile`. 빈 DB가 처음 켜질 때 순서대로 넣는다. 데이터는 남기지 않아서 Pod를 새로 만들면 빈 DB로 돌아간다
- `redis`: 공식 이미지
- `web`: 없다. Dockerfile을 만들지 않았다

값 파일은 테스트용 하나뿐이다. 운영용은 만들지 않는다. 있으면 실수로 쓸 수 있다. 차트는 `happiness-dev`가 아닌 네임스페이스에는 설치를 거절한다.

## 상태 검사

| 검사 | 주소 | 보는 것 |
|---|---|---|
| 살아 있는지(liveness) | `/actuator/health` | 서버만. DB가 끊겼다고 API를 다시 켜지 않는다 |
| 요청을 받아도 되는지(readiness) | `/actuator/health/readiness` | DB가 끊기면 503. Redis는 끊겨도 API가 돌아가므로 상태만 적는다 |

## 권한

에이전트용 서비스 계정은 DEV 네임스페이스 하나에서 읽기만 한다. `secrets` 읽기, `pods/exec`, 만들기·고치기·지우기는 모두 뺀다. `kubectl auth can-i`로 읽기는 되고 나머지는 거절되는 것을 확인했다. 에이전트의 `--cluster`는 내 권한이 아니라 이 계정으로 부른다.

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
3. 지표(준비 상태 주소와 JSON 로그는 코드에 있음)
4. DB 백업과 복구 연습
