#!/usr/bin/env bash
# 전시장을 웹용으로 뽑아 apps/web/public/hall/<버전>/에 넣는다. 파일을 1년 캐시하므로 내용이 바뀌면 버전을 올리고
# apps/web/src/utils/hallEngine.ts의 HALL_BASE도 같이 바꾼다.
# 엔진(9.5MB)은 첫 화면 사진 벽이 쓰는 public/wall/v1의 것을 같이 쓴다 — 첫 화면을 본 사람은 다시 받지 않는다.
# 엔진 버전이나 내보내기 설정이 달라지면 여기서 멈춘다(그때는 벽도 같은 엔진으로 다시 뽑는다).
#   apps/gallery/tools/pack_web.sh v2
set -euo pipefail
VERSION="${1:?버전을 적어 주세요 (예: v2)}"
HALL="$(cd "$(dirname "$0")/.." && pwd)"
PUBLIC="$HALL/../web/public"
OUT="$PUBLIC/hall/$VERSION"
BUILD="$HALL/build/web"

rm -rf "$BUILD"; mkdir -p "$BUILD" "$OUT"
godot --headless --path "$HALL" --import >/dev/null 2>&1
godot --headless --path "$HALL" --export-release Web "$BUILD/hall.html" >/dev/null 2>&1
[ -s "$BUILD/hall.pck" ] || { echo "내보내기 실패"; exit 1; }
cmp -s <(gzip -dc "$PUBLIC/wall/v1/engine.bin") "$BUILD/hall.wasm" || { echo "사진 벽의 엔진과 달라요 — 엔진 버전을 맞춰 주세요"; exit 1; }
cp "$BUILD/hall.pck" "$BUILD/hall.audio.worklet.js" "$BUILD/hall.audio.position.worklet.js" "$OUT/"
ls -l "$OUT"
