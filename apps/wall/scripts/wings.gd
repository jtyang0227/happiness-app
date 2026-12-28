class_name Wings
extends Piece
## 나비 — 사진이 물든 나비 떼가 벽을 덮고 앉아 있다. 손이 다가가면 날아올라 떠돌다가, 다음 사진의 빛깔로 내려앉는다.
## 손을 멈추면 모두 날개를 펴고 앉아 사진만 남는다. 나비 한 마리가 점 하나인 작은 그림 셋(마음·빠르기·자리)으로 움직임을 셈한다

const ROUNDS := 2            # 한 장면에 셈하는 횟수
const EYE := 2.6             # 보는 거리(벽 높이의 몇 배)
const DOWN := 0.88           # 아랫줄까지(옆 간격의 몇 배) — wings_common.gdshaderinc와 같다
## 오른쪽 날개의 둘레(뿌리에서 앞쪽부터). 뒤의 두 수는 나비마다 모양이 달라지는 방향이다
const FORE: Array[Vector4] = [
	Vector4(0.02, 0.10, 0, 0), Vector4(0.10, 0.30, 0, 0), Vector4(0.22, 0.47, 0, 0), Vector4(0.36, 0.59, 0, 0.01),
	Vector4(0.50, 0.66, 0.02, 0.03), Vector4(0.59, 0.67, 0.05, 0.05), Vector4(0.635, 0.62, 0.05, 0.03), Vector4(0.63, 0.52, 0.01, 0.01),
	Vector4(0.60, 0.41, -0.03, 0), Vector4(0.55, 0.30, -0.03, 0), Vector4(0.48, 0.20, -0.01, 0), Vector4(0.38, 0.12, 0, 0),
	Vector4(0.24, 0.06, 0, 0), Vector4(0.10, 0.02, 0, 0), Vector4(0.02, 0.0, 0, 0)]
const HIND: Array[Vector4] = [
	Vector4(0.02, 0.08, 0, 0), Vector4(0.16, 0.10, 0, 0), Vector4(0.32, 0.13, 0, 0), Vector4(0.45, 0.12, 0, 0),
	Vector4(0.53, 0.05, -0.01, 0), Vector4(0.56, -0.06, -0.03, 0), Vector4(0.54, -0.18, -0.04, 0.01), Vector4(0.48, -0.30, -0.03, 0.01),
	Vector4(0.40, -0.39, -0.02, 0), Vector4(0.35, -0.435, 0.02, -0.25), Vector4(0.29, -0.46, -0.03, 0), Vector4(0.20, -0.45, 0, 0.02),
	Vector4(0.12, -0.37, 0, 0.02), Vector4(0.06, -0.24, 0, 0), Vector4(0.02, -0.08, 0, 0)]
## 몸의 오른쪽 절반(꼬리에서 머리까지)
const BODY: Array[Vector2] = [Vector2(0.0, -0.30), Vector2(0.020, -0.20), Vector2(0.024, -0.05), Vector2(0.031, 0.07), Vector2(0.026, 0.15), Vector2(0.022, 0.20), Vector2(0.0, 0.235)]

var _cells := Vector2i.ZERO
var _fresh := 3
var _flock := MeshInstance3D.new()
var _sun := MeshInstance3D.new()
var _wall := MeshInstance3D.new()
var _camera := Camera3D.new()


func _init() -> void:
	steps = [21, 18, 14]
	rows = 21
	pace = 0.62


func _seers() -> Array:
	return ["last", "wings", "wings_wall"]


func _ready() -> void:
	for i in ROUNDS:
		_page("mind%d" % i, "wings_mind")
		_page("fly%d" % i, "wings_fly")
		_page("place%d" % i, "wings_place")
	for i in ROUNDS:
		var old := (i + ROUNDS - 1) % ROUNDS
		_link("mind%d" % i, "mind", "mind%d" % old)
		_link("mind%d" % i, "fly", "fly%d" % old)
		_link("mind%d" % i, "place", "place%d" % old)
		_link("fly%d" % i, "mind", "mind%d" % i)
		_link("fly%d" % i, "fly", "fly%d" % old)
		_link("fly%d" % i, "place", "place%d" % old)
		_link("place%d" % i, "mind", "mind%d" % i)
		_link("place%d" % i, "fly", "fly%d" % i)
		_link("place%d" % i, "place", "place%d" % old)
	_stage()
	for m: String in ["wings", "wings_sun"]:
		_link(m, "mind", "mind%d" % (ROUNDS - 1))
		_link(m, "fly", "fly%d" % (ROUNDS - 1))
		_link(m, "place", "place%d" % (ROUNDS - 1))
	_hang(["flock"] as Array[String])
	_mats.halo.set_shader_parameter("bright", 1.0)
	_black()


func _stage() -> void:
	var v := SubViewport.new()
	v.own_world_3d = true
	v.use_hdr_2d = true
	v.msaa_3d = Viewport.MSAA_4X
	v.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	var blank := ColorRect.new()
	blank.visible = false
	v.add_child(blank)
	_camera.position = Vector3(0, 0, EYE)
	_camera.near = 1.0
	_camera.far = 4.0
	_camera.fov = rad_to_deg(2.0 * atan(0.5 / EYE))
	v.add_child(_camera)
	_wall.mesh = QuadMesh.new()
	for part: Array in [[_wall, "wings_wall"], [_flock, "wings"], [_sun, "wings_sun"]]:
		var body: MeshInstance3D = part[0]
		_mats[part[1]] = _material(part[1])
		body.material_override = _mats[part[1]]
		body.custom_aabb = AABB(Vector3(-9, -2, -1), Vector3(18, 4, 3))
		v.add_child(body)
	add_child(v)
	_pages.flock = v


func fit(size: Vector2) -> void:
	super(size)
	var pitch := 1.0 / (rows * DOWN)
	var cells := Vector2i(ceili(aspect / pitch) + 3, rows + 5)
	if cells != _cells:
		_cells = cells
		_flock.mesh = _moths(cells)
		_sun.mesh = _shadows(cells)
		for i in ROUNDS:
			for page: String in ["mind%d", "fly%d", "place%d"]:
				_size_page(page % i, cells)
		_fresh = 3
	_fit_art(size)
	var all := _mats.keys()
	_tell(all, "cells", Vector2(cells))
	_tell(all, "pitch", pitch)
	_tell(all, "corner", Vector2((aspect - (cells.x + 0.5) * pitch) * 0.5, -2.0 * pitch * DOWN))
	_tell(all, "aspect", aspect)
	_tell(all, "eye", EYE)


## 나비 한 마리의 점들: [자리, 모양이 바뀌는 방향과 둘레를 따라간 자리, 왼쪽·오른쪽과 부위와 뿌리에서의 거리], 세모
func _pattern() -> Array:
	var spot := PackedVector2Array()
	var morph := PackedVector3Array()
	var tag := PackedColorArray()
	var index := PackedInt32Array()
	for side in 2:
		for part in 2:
			var edge := HIND if part == 0 else FORE # 뒷날개를 먼저
			var root := spot.size()
			spot.append(Vector2(0.02, 0.03 if part == 0 else 0.05))
			morph.append(Vector3.ZERO)
			tag.append(Color(side, 0.5 if part == 0 else 0.0, 0.0))
			for k in edge.size():
				spot.append(Vector2(edge[k].x, edge[k].y))
				morph.append(Vector3(edge[k].z, edge[k].w, float(k) / (edge.size() - 1)))
				tag.append(Color(side, 0.5 if part == 0 else 0.0, 1.0))
				if k > 0:
					index.append_array([root, root + k, root + k + 1])
		# 몸 반쪽
		var first := spot.size()
		for k in BODY.size():
			for across in 2:
				spot.append(Vector2(BODY[k].x * across, BODY[k].y))
				morph.append(Vector3.ZERO)
				tag.append(Color(side, 1.0, 0.0))
			if k > 0:
				var a := first + k * 2 - 2
				index.append_array([a, a + 1, a + 2, a + 1, a + 3, a + 2])
		# 더듬이
		var tip := spot.size()
		for p: Vector2 in [Vector2(0.006, 0.21), Vector2(0.012, 0.205), Vector2(0.075, 0.36), Vector2(0.083, 0.352), Vector2(0.118, 0.415), Vector2(0.130, 0.402)]:
			spot.append(p)
			morph.append(Vector3.ZERO)
			tag.append(Color(side, 1.0, 1.0))
		for k in 2:
			var a := tip + k * 2
			index.append_array([a, a + 1, a + 2, a + 1, a + 3, a + 2])
	return [spot, morph, tag, index]


## 나비 떼를 한 덩어리로. 자리와 날갯짓은 셰이더가 정한다
func _moths(c: Vector2i) -> ArrayMesh:
	var one := _pattern()
	var n: int = one[0].size()
	var t: int = one[3].size()
	var many := c.x * c.y
	var spot := PackedVector2Array(); spot.resize(n * many)
	var cell := PackedVector2Array(); cell.resize(n * many)
	var morph := PackedVector3Array(); morph.resize(n * many)
	var tag := PackedColorArray(); tag.resize(n * many)
	var index := PackedInt32Array(); index.resize(t * many)
	var order := range(many)
	order.sort_custom(func(a: int, b: int) -> bool: return _lot(a % c.x, a / c.x, 3) > _lot(b % c.x, b / c.x, 3))
	for i in many: # 위에 앉은 나비부터 그려야 가려지는 날개를 칠하지 않고 넘어간다
		var me := Vector2(order[i] % c.x, order[i] / c.x)
		for k in n:
			spot[i * n + k] = one[0][k]
			morph[i * n + k] = one[1][k]
			tag[i * n + k] = one[2][k]
			cell[i * n + k] = me
		for k in t:
			index[i * t + k] = one[3][k] + i * n
	return _mesh(morph, spot, cell, tag, index)


## 셰이더의 lots()와 같은 첫 번째 제비(0~1)
static func _lot(x: int, y: int, deal: int) -> float:
	const ALL := 0xFFFFFFFF
	var v := [x + 11, y + 173, deal * 57 + 31]
	for i in 3:
		v[i] = (v[i] * 1664525 + 1013904223) & ALL
	for again in 2:
		v[0] = (v[0] + v[1] * v[2]) & ALL
		v[1] = (v[1] + v[2] * v[0]) & ALL
		v[2] = (v[2] + v[0] * v[1]) & ALL
		if again == 0:
			for i in 3:
				v[i] = v[i] ^ (v[i] >> 16)
	return (v[0] >> 8) / 16777215.0


func _shadows(c: Vector2i) -> ArrayMesh:
	var many := c.x * c.y
	var at := PackedVector3Array(); at.resize(4 * many)
	var spot := PackedVector2Array(); spot.resize(4 * many)
	var cell := PackedVector2Array(); cell.resize(4 * many)
	var index := PackedInt32Array(); index.resize(6 * many)
	var corners := [Vector2(-1, -1), Vector2(1, -1), Vector2(1, 1), Vector2(-1, 1)]
	var order := [0, 1, 2, 0, 2, 3]
	for i in many:
		for k in 4:
			spot[i * 4 + k] = corners[k]
			cell[i * 4 + k] = Vector2(i % c.x, i / c.x)
		for k in 6:
			index[i * 6 + k] = i * 4 + order[k]
	return _mesh(at, spot, cell, PackedColorArray(), index)


func _mesh(at: PackedVector3Array, spot: PackedVector2Array, cell: PackedVector2Array, tag: PackedColorArray, index: PackedInt32Array) -> ArrayMesh:
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = at
	a[Mesh.ARRAY_TEX_UV] = spot
	a[Mesh.ARRAY_TEX_UV2] = cell
	if tag.size():
		a[Mesh.ARRAY_COLOR] = tag
	a[Mesh.ARRAY_INDEX] = index
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return m


func tick(dt: float, hands: Array, mood: Mood) -> void:
	super(dt, hands, mood)
	var at := pack_hands(hands, false)
	var moves := []
	for i in ROUNDS:
		moves += ["mind%d" % i, "fly%d" % i, "place%d" % i]
	_tell(moves + ["wings"], "hands", at[0])
	_tell(moves, "pushes", at[1])
	_tell(moves + ["wings"], "count", mini(hands.size(), 16))
	_tell(moves, "people", pack_people(mood))
	_tell(moves, "crowd", mood.people.size())
	_tell(moves, "front", mood.front)
	_tell(moves, "dt", dt / ROUNDS)
	_tell(moves, "locked", 1.0 if mood.locked() else 0.0)
	_tell(moves, "fresh", 1.0 if _fresh > 0 else 0.0)
	_fresh -= 1
	var all := _mats.keys()
	_tell(all, "hush", smoothstep(0.4, 2.4, mood.quiet) if mood.present() else 0.0)
	_tell(all, "clock", _clock)
	_tell(all, "calm", smoothstep(0.0, 1.0, mood.calm))
	_tell(all, "goal", mood.goal)
