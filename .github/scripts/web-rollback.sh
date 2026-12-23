#!/usr/bin/env bash
# 웹 되돌리기 — 고장 난 배포의 웹 코드만 직전 정상 커밋 내용으로 되돌리는 커밋을 master에 하나 더한다(강제 push 없음).
# 사용: web-rollback.sh <고장 난 커밋> <정상 커밋>
set -euo pipefail
bad=$1 good=$2
paths=(apps/web packages/api-contract)

git fetch --quiet origin master
if [ "$(git rev-parse origin/master)" != "$bad" ]; then
  echo "::warning::master에 더 새 커밋이 있어 되돌리지 않습니다(새 배포가 곧 덮어씀)"; exit 0
fi
if git log -1 --format=%B "$bad" | grep -q '^Web-Rollback: '; then
  echo "::error::이미 되돌린 배포도 실패 — 자동으로 더 되돌리지 않습니다. 사람이 봐야 합니다"; exit 1
fi
git merge-base --is-ancestor "$good" "$bad" || { echo "::error::$good 이 master 이력에 없습니다"; exit 1; }
if git diff --quiet "$good" "$bad" -- "${paths[@]}"; then
  echo "::error::웹 코드는 직전 정상 배포와 같습니다 — 코드 문제가 아니라 되돌려도 소용없습니다"; exit 1
fi

git checkout --quiet -B web-rollback "$bad"
git rm -r --quiet -- "${paths[@]}"
git checkout "$good" -- "${paths[@]}"
# 저장소의 평소 커밋 작성자를 그대로 쓴다 — Vercel Hobby는 모르는 작성자의 커밋을 배포하지 않을 수 있다
git -c user.name="$(git log -1 --format=%an "$bad")" -c user.email="$(git log -1 --format=%ae "$bad")" \
  commit --quiet -m "revert(web): 운영 점검 실패로 웹을 ${good:0:7} 상태로 되돌림" -m "Web-Rollback: ${bad}"
git push origin HEAD:master
echo "되돌림 커밋 $(git rev-parse --short HEAD) → Vercel이 다시 배포합니다"
