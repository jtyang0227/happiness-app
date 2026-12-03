#!/bin/bash
# 테스트가 실패하면 작업 완료·턴 종료를 막는 훅 (exit 2 = 막고 Claude에게 오류 전달).
#   run-checks.sh quick  — TaskCompleted: 바뀐 영역의 타입 검사만 (빠르게)
#   run-checks.sh full   — Stop: 바뀐 영역의 타입 검사 + 단위 테스트
# 바뀐 영역 = 커밋 안 된 변경(git diff HEAD + 새 파일). 아무것도 안 바뀌었으면 바로 통과.
# 같은 변경 상태에서 이미 통과했으면 다시 돌리지 않는다(.claude/.run-checks-pass-<mode>).
# 의존성(node_modules)이 없는 영역은 막지 않고 건너뛴다(새 컨테이너에서 매번 막히지 않게).
# 빌드(next build 등)는 느려서 여기서 돌리지 않는다 — push 전에 /verify 로.
set -o pipefail
MODE="${1:-quick}"
INPUT=$(cat 2>/dev/null || true)

# Stop 훅이 이미 한 번 막아서 다시 불린 경우엔 무한 반복을 피하려고 그냥 통과
if [ "$MODE" = "full" ] && echo "$INPUT" | jq -e '.stop_hook_active == true' >/dev/null 2>&1; then
  exit 0
fi

cd "$CLAUDE_PROJECT_DIR" 2>/dev/null || cd "$(dirname "$0")/../.." || exit 0
git rev-parse --git-dir >/dev/null 2>&1 || exit 0

CHANGED=$( { git diff --name-only HEAD 2>/dev/null; git ls-files --others --exclude-standard 2>/dev/null; } | sort -u)
[ -z "$CHANGED" ] && exit 0

STATE=$( { echo "$MODE"; git diff HEAD 2>/dev/null; git ls-files --others --exclude-standard -z 2>/dev/null | xargs -0 -r cat 2>/dev/null; } | sha256sum | cut -d' ' -f1)
MARKER=".claude/.run-checks-pass-$MODE"
[ -f "$MARKER" ] && [ "$(cat "$MARKER")" = "$STATE" ] && exit 0

has() { echo "$CHANGED" | grep -qE "$1"; }
CONTRACT=0; has '^packages/api-contract/' && CONTRACT=1

AREAS=()
for a in apps/api apps/web apps/admin mobile; do
  if has "^$a/" || [ $CONTRACT = 1 ]; then AREAS+=("$a"); fi
done
[ ${#AREAS[@]} -eq 0 ] && { echo "$STATE" > "$MARKER"; exit 0; }

FAILED=()
LOG=$(mktemp)
run() { # $1=영역 $2..=명령
  local dir=$1; shift
  echo "▶ [$dir] $*" >&2
  if ! (cd "$dir" && "$@") >"$LOG" 2>&1; then
    tail -n 40 "$LOG" >&2
    FAILED+=("$dir: $*")
  fi
}

for a in "${AREAS[@]}"; do
  if [ ! -d "$a/node_modules" ]; then
    echo "⚠ [$a] node_modules 없음 — 검사 건너뜀 (cd $a && npm ci)" >&2
    continue
  fi
  if [ "$a" = "apps/api" ]; then
    run "$a" npm run --silent typecheck   # prisma generate + tsc
    [ "$MODE" = "full" ] && run "$a" npm run --silent test:unit
  else
    run "$a" npm run --silent typecheck
    if [ "$MODE" = "full" ] && [ "$a" != "mobile" ]; then run "$a" npm test --silent; fi
  fi
done
rm -f "$LOG"

if [ ${#FAILED[@]} -gt 0 ]; then
  {
    echo ""
    echo "검사 실패 — 완료하기 전에 고쳐 주세요:"
    printf '  - %s\n' "${FAILED[@]}"
  } >&2
  exit 2
fi

echo "$STATE" > "$MARKER"
exit 0
