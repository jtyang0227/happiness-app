#!/usr/bin/env bash
# 벽에 필요한 것만 담은 작은 엔진을 짓는다 — 처음 온 사람이 받는 파일을 줄여 벽이 더 빨리 켜지게.
# 공식 웹 템플릿은 물리·길 찾기·글자·3D 모형 읽기까지 다 들어 있다. 벽은 셰이더와 스크립트만 쓰므로 나머지를 뺀다.
#   GODOT_SRC=<godot 4.8-stable 소스> EMSDK=<emsdk 6.0.12> apps/wall/tools/engine/build.sh <나갈 폴더>
#   소스: git clone --depth 1 -b 4.8-stable https://github.com/godotengine/godot.git  (MIT)
#   도구: git clone https://github.com/emscripten-core/emsdk && ./emsdk install 6.0.12 && ./emsdk activate 6.0.12, pip install scons zstandard
# 나온 wall.wasm·wall.js는 tools/pack_engine.sh가 눌러 담는다. 걸어 다니는 전시장(apps/gallery)은 공식 엔진을 그대로 쓴다.
set -euo pipefail
OUT="${1:?나갈 폴더를 적어 주세요}"
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT"; OUT="$(cd "$OUT" && pwd)"
python3 "$HERE/profile.py" "$GODOT_SRC" "$OUT/profile.json"
source "$EMSDK/emsdk_env.sh" >/dev/null 2>&1
cd "$GODOT_SRC"
scons platform=web target=template_release threads=no production=yes optimize=size_extra lto=full \
  deprecated=no disable_advanced_gui=yes disable_xr=yes \
  disable_physics_2d=yes disable_physics_3d=yes disable_navigation_2d=yes disable_navigation_3d=yes \
  modules_enabled_by_default=no module_gdscript_enabled=yes \
  brotli=no minizip=no builtin_certs=no scu_build=yes build_profile="$OUT/profile.json" -j"$(nproc)"
unzip -o -q bin/godot.web.template_release.wasm32.nothreads.zip -d "$OUT/template"
cp "$OUT/template/godot.wasm" "$OUT/wall.wasm"; cp "$OUT/template/godot.js" "$OUT/wall.js"
ls -l "$OUT"
