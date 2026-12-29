#!/usr/bin/env bash
# 전시장을 웹용으로 뽑아 apps/web/public/hall/<버전>/에 넣는다. 파일을 1년 캐시하므로 내용이 바뀌면 버전을 올리고
# apps/web/src/utils/hallEngine.ts의 HALL_BASE도 같이 바꾼다.
# 엔진(9.5MB)은 공식 웹 엔진 그대로 public/wall/v1에 있는 것을 쓴다(첫 화면 사진 벽은 따로 지은 작은 엔진 public/wall/v5).
# 엔진 버전이나 내보내기 설정이 달라지면 여기서 멈춘다(그때는 엔진도 새 번호 폴더에 넣고 godotEngine.ts의 HALL_ENGINE을 바꾼다).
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
cmp -s <(gzip -dc "$PUBLIC/wall/v1/engine.bin") "$BUILD/hall.wasm" || { echo "public/wall/v1의 엔진과 달라요 — Godot 4.8-stable로 뽑았는지 보세요"; exit 1; }
cp "$BUILD/hall.pck" "$BUILD/hall.audio.worklet.js" "$BUILD/hall.audio.position.worklet.js" "$OUT/"
ls -l "$OUT"
