#!/usr/bin/env bash
# 다시 지은 벽 엔진(engine/build.sh)을 눌러 웹 폴더에 넣는다 — 이 엔진은 사진 벽만 쓴다.
#   bash apps/wall/tools/pack_engine.sh <build.sh가 낸 폴더> v5
# 넣은 뒤 apps/web/src/utils/godotEngine.ts의 WALL_ENGINE을 같은 번호로 고친다(1년 캐시라 번호를 되쓰지 않는다).
set -euo pipefail
IN="${1:?build.sh가 낸 폴더를 적어 주세요}"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../../web/public/wall/${2:?새 번호를 적어 주세요(예: v5)}"
mkdir -p "$OUT"
gzip -9 -n -c "$IN/wall.wasm" > "$OUT/engine.bin"
# 이 엔진에 무엇이 빠져 있는지 — pack_web.sh가 새 작품이 빠진 기능을 쓰는지 볼 때 읽는다
cp "$IN/profile.json" "$HERE/engine/profile.json"
python3 - "$IN/wall.js" "$OUT/wall.js" <<'PY'
import sys
s = open(sys.argv[1], encoding="utf-8").read()
# 엔진이 파일을 받는 곳을 화면 쪽(godotEngine.ts)이 바꿔 끼울 수 있게 한다
assert s.count("fetch(file)") == 1, "godot.js의 받기 코드가 바뀌었습니다 — 확인하세요"
s = s.replace("fetch(file)", "(window.happyWallFetch||fetch)(file)")
# 한 방문에서 전시장 엔진(wall/v1)도 켤 수 있다 — 이름이 부딪히지 않게 함수로 감싼다
s = "(() => {\n" + s + "\nwindow.HappyWallEngine = Engine;\n})();\n"
open(sys.argv[2], "w", encoding="utf-8").write(s)
PY
ls -l "$OUT"
