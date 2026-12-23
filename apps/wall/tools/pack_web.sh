#!/usr/bin/env bash
# 벽을 웹용으로 뽑아 apps/web/public/wall/<버전>/에 넣는다. 파일을 1년 캐시하므로 내용이 바뀌면 버전을 올리고
# apps/web/src/utils/wallEngine.ts의 WALL_BASE도 같이 바꾼다.
#   apps/wall/tools/pack_web.sh v1
set -euo pipefail
VERSION="${1:?버전을 적어 주세요 (예: v1)}"
WALL="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$WALL/../web/public/wall/$VERSION"
BUILD="$WALL/build/web"

rm -rf "$BUILD"; mkdir -p "$BUILD" "$OUT"
godot --headless --path "$WALL" --import >/dev/null 2>&1
godot --headless --path "$WALL" --export-release Web "$BUILD/wall.html" >/dev/null 2>&1
[ -s "$BUILD/wall.wasm" ] || { echo "내보내기 실패"; exit 1; }

# 엔진은 미리 압축해 두고 브라우저가 푼다(서버 설정과 상관없이 32MB 대신 약 10MB를 받는다)
gzip -9 -n -c "$BUILD/wall.wasm" > "$OUT/engine.bin"
cp "$BUILD/wall.pck" "$OUT/wall.pck"
python3 - "$BUILD/wall.js" "$OUT/wall.js" <<'PY'
import sys
s = open(sys.argv[1], encoding="utf-8").read()
# 엔진이 파일을 받는 곳을 화면 쪽(wallEngine.ts)이 바꿔 끼울 수 있게 한다
assert s.count("fetch(file)") == 1, "godot.js의 받기 코드가 바뀌었습니다 — 확인하세요"
s = s.replace("fetch(file)", "(window.happyWallFetch||fetch)(file)")
s += "\nwindow.HappyWallEngine = Engine;\n"
open(sys.argv[2], "w", encoding="utf-8").write(s)
PY
ls -l "$OUT"
