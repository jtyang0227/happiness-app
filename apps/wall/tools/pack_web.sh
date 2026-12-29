#!/usr/bin/env bash
# 벽의 장면을 웹용으로 뽑아 apps/web/public/wall/<버전>/wall.pck에 넣는다. 1년 캐시하므로 내용이 바뀌면 버전을 올리고
# apps/web/src/utils/wallEngine.ts의 SCENE_BASE도 같이 바꾼다. 엔진은 여기서 넣지 않는다 — 벽은 필요한 것만 담아
# 따로 지은 작은 엔진을 쓰고(engine/build.sh → pack_engine.sh, godotEngine.ts의 WALL_ENGINE), 장면만 바뀌면 엔진은 그대로다.
#   apps/wall/tools/pack_web.sh v4
set -euo pipefail
VERSION="${1:?버전을 적어 주세요 (예: v4)}"
HERE="$(cd "$(dirname "$0")" && pwd)"
WALL="$(cd "$HERE/.." && pwd)"
OUT="$WALL/../web/public/wall/$VERSION"
BUILD="$WALL/build/web"

# 작은 엔진에 없는 것을 새 작품이 쓰면 그 스크립트가 웹에서만 조용히 안 열린다 — 넣기 전에 이름으로 먼저 걸러 낸다
python3 - "$WALL" "$HERE/engine/profile.json" <<'PY'
import json, re, sys
from pathlib import Path
wall, off = Path(sys.argv[1]), set(json.load(open(sys.argv[2]))["disabled_classes"])
web = (wall / "export_presets.cfg").read_text(encoding="utf-8").split('name="Web"')[1]
skip = re.search(r'exclude_filter="([^"]*)"', web).group(1).split(",")
bad = []
for f in sorted([*(wall / "scripts").glob("*.gd"), *(wall / "scenes").glob("*.tscn")]):
    if str(f.relative_to(wall)) in skip:
        continue
    for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
        code = re.sub(r'"(?:[^"\\]|\\.)*"', '""', line).split("#")[0] if f.suffix == ".gd" else line
        for word in set(re.findall(r"\b[A-Z]\w+", code)) & off:
            bad.append(f"{f.name}:{n} {word} — 엔진에서 뺀 기능")
        if re.search(r"\bImage\.create\(", code):
            bad.append(f"{f.name}:{n} Image.create — 옛 이름이라 엔진에 없음(Image.create_empty)")
if bad:
    sys.exit("작은 엔진에 없는 것을 씁니다:\n  " + "\n  ".join(bad) + "\n다른 방법으로 쓰거나, 엔진을 다시 지어 새 번호로 넣으세요(engine/build.sh).")
PY

rm -rf "$BUILD"; mkdir -p "$BUILD" "$OUT"
godot --headless --path "$WALL" --import >/dev/null 2>&1
godot --headless --path "$WALL" --export-pack Web "$BUILD/wall.pck" >/dev/null 2>&1
[ -s "$BUILD/wall.pck" ] || { echo "내보내기 실패"; exit 1; }
cp "$BUILD/wall.pck" "$OUT/wall.pck"
ls -l "$OUT"
