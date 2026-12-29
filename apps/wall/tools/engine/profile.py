#!/usr/bin/env python3
"""벽이 쓰지 않는 엔진 기능을 골라 build_profile(JSON)로 적는다.

    python3 profile.py <godot 소스 폴더> <나갈 파일.json>

벽의 스크립트·장면에 이름이 나오는 것과 그 윗줄, 그리고 엔진이 스스로 쓰는 기본(KEEP)만 남기고 나머지는 끈다.
끈 기능은 엔진에 담기지 않아 처음 온 사람이 받는 파일이 작아진다. 새 작품이 여기 없는 기능을 쓰면
이 도구를 다시 돌리고 엔진도 다시 짓는다(build.sh).
"""
import json
import re
import sys
from pathlib import Path

WALL = Path(__file__).resolve().parents[2]
SRC = Path(sys.argv[1])

# 엔진이 이름을 적지 않고 스스로 쓰는 것
KEEP = """
Node Node2D Node3D CanvasItem CanvasLayer CanvasItemMaterial Control Container Window Viewport SubViewport ViewportTexture
SceneTree SceneTreeTimer SceneState PackedScene MissingNode InstancePlaceholder Timer
Tween Tweener PropertyTweener IntervalTweener CallbackTweener MethodTweener AwaitTweener SubtweenTweener
Theme ThemeDB StyleBox StyleBoxEmpty StyleBoxFlat StyleBoxTexture StyleBoxLine Font FontFile FontVariation SystemFont LabelSettings Label
Popup PopupPanel Panel PanelContainer
Texture Texture2D TextureLayered ImageTexture ImageTextureLayered Texture2DArray CompressedTexture2D PlaceholderTexture2D AtlasTexture
Shader ShaderInclude ShaderMaterial Material BaseMaterial3D StandardMaterial3D PlaceholderMaterial ShaderGlobalsOverride
Mesh ArrayMesh PrimitiveMesh QuadMesh PlaneMesh MultiMesh MeshInstance2D MeshInstance3D MultiMeshInstance2D MultiMeshInstance3D
VisualInstance3D GeometryInstance3D Camera2D Camera3D CameraAttributes World2D World3D Environment WorldEnvironment Compositor Sky
Curve Curve2D Gradient AudioStream AudioStreamPlayer AudioStreamPlayback AudioStreamPlaybackResampled AudioStreamWAV
""".split()


def registered(path: Path) -> set[str]:
    return set(re.findall(r"GDREGISTER_\w*CLASS\((\w+)\)", path.read_text(encoding="utf-8")))


parent: dict[str, str] = {}
for part in ("core", "scene", "servers", "modules", "platform/web", "drivers"):
    for h in (SRC / part).rglob("*.h"):
        for name, up in re.findall(r"\bGD(?:SOFT)?CLASS\((\w+),\s*(\w+)\)", h.read_text(encoding="utf-8", errors="ignore")):
            parent.setdefault(name, up)

scene = registered(SRC / "scene/register_scene_types.cpp")
server = registered(SRC / "servers/register_server_types.cpp")
words: set[str] = set()
web = (WALL / "export_presets.cfg").read_text(encoding="utf-8").split('name="Web"')[1]
skip = re.search(r'exclude_filter="([^"]*)"', web).group(1).split(",")     # 웹 묶음에 안 들어가는 파일
for f in [*(WALL / "scripts").glob("*.gd"), *(WALL / "scenes").glob("*.tscn")]:
    if str(f.relative_to(WALL)) not in skip:
        words |= set(re.findall(r"\b[A-Z]\w+", f.read_text(encoding="utf-8")))

keep: set[str] = set()
for name in [*KEEP, *(words & (scene | server))]:
    while name and name not in keep:
        keep.add(name)
        name = parent.get(name, "")

effects = {c for c in server if c.startswith("AudioEffect")}
off = sorted((scene | effects) - keep)
used = sorted(words & scene - set(KEEP))
Path(sys.argv[2]).write_text(json.dumps({"type": "build_profile", "disabled_classes": off}, indent=0) + "\n", encoding="utf-8")
print(f"끈 것 {len(off)} · 남긴 것 {len(keep & (scene | server))} · 벽 때문에 더 남긴 것: {' '.join(used)}")
