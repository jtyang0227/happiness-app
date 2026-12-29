class_name Blocks
extends Piece
## 조각 — 벽은 사진을 붙인 나무 조각 수백 개다. 손을 대면 둘레의 조각이 둥글게 솟아 그림자를 드리우고 물결이 퍼진다.
## 빠르게 쓸면 손이 가는 쪽으로 데굴 굴러 옆면에 배어 있던 다음 사진이 앞으로 온다. 번질 때는 고리를 따라 바깥으로 구른다.
## 한 조각이 점 하나인 작은 그림 둘(높이·구르기)로 움직임을 셈하고, 그 높이로 그림자를 그린 뒤 입체로 세운다

const ROUNDS := 2        # 한 장면에 셈하는 횟수
const EYE := 2.0         # 보는 거리(벽 높이의 몇 배)
const SHADE := 10        # 그림자는 한 조각을 몇 칸으로 나눠 그리나

var _cells := Vector2i.ZERO
var _fresh := 3
var _flock := MeshInstance3D.new()
var _wall := MeshInstance3D.new()
var _camera := Camera3D.new()


func _init() -> void:
	steps = [20, 17, 14]
	rows = 20
	pace = 0.86
	share = 0.34
	landing = 1.4


func _seers() -> Array:
	return ["last", "blocks", "blocks_wall"]


func _ready() -> void:
	for i in ROUNDS:
		_page("turn%d" % i, "blocks_turn")
		_page("heave%d" % i, "blocks_heave")
	_page("shade", "blocks_shade")
	for i in ROUNDS:
		var old := (i + ROUNDS - 1) % ROUNDS
		_link("turn%d" % i, "heave", "heave%d" % old)
		_link("turn%d" % i, "turn", "turn%d" % old)
		_link("heave%d" % i, "heave", "heave%d" % old)
		_link("heave%d" % i, "turn", "turn%d" % i)
	_stage()
	for m: String in ["shade", "blocks"]:
		_link(m, "heave", "heave%d" % (ROUNDS - 1))
		_link(m, "turn", "turn%d" % (ROUNDS - 1))
	_link("blocks", "shade", "shade")
	_hang(["wood"] as Array[String])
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
	_camera.near = 0.4
	_camera.far = 8.0
	_camera.fov = rad_to_deg(2.0 * atan(0.5 / EYE))
	v.add_child(_camera)
	_wall.mesh = QuadMesh.new()
	for part: Array in [[_flock, "blocks"], [_wall, "blocks_wall"]]:
		var body: MeshInstance3D = part[0]
		_mats[part[1]] = _material(part[1])
		body.material_override = _mats[part[1]]
		body.custom_aabb = AABB(Vector3(-20, -9, -5), Vector3(40, 18, 8))
		v.add_child(body)
	add_child(v)
	_pages.wood = v


func fit(size: Vector2) -> void:
	super(size)
	var down := maxi(6, roundi(rows * sqrt(maxf(1.0, 1.78 / aspect))))
	var cells := Vector2i(maxi(4, roundi(aspect * down)), down)
	if cells != _cells:
		_cells = cells
		_flock.mesh = _cubes(cells)
		for i in ROUNDS:
			for page: String in ["turn%d", "heave%d"]:
				_size_page(page % i, cells)
		_size_page("shade", cells * SHADE)
		_fresh = 3
	_fit_art(size)
	var all := _mats.keys()
	_tell(all, "cells", Vector2(cells))
	_tell(all, "pitch", Vector2(aspect / cells.x, 1.0 / cells.y))
	_tell(all, "aspect", aspect)
	_tell(all, "eye", EYE)


## 모서리를 깎은 정육면체 하나를 조각 수만큼. 자리에는 귀퉁이의 부호만 적고, 크기와 자세는 셰이더가 정한다
func _cubes(c: Vector2i) -> ArrayMesh:
	var spots: Array[Vector3] = []
	var faces: Array[Vector3] = []
	for corner in 8:
		var s := Vector3(1 if corner & 1 else -1, 1 if corner & 2 else -1, 1 if corner & 4 else -1)
		for k in 3:
			var n := Vector3.ZERO
			n[k] = s[k]
			spots.append(s)
			faces.append(n)
	var tris: Array[int] = []
	var add := func(p: int, q: int, r: int) -> void:
		var out := faces[p] + faces[q] + faces[r]
		var a := spots[p] * 1.0 + faces[p]
		var b := spots[q] * 1.0 + faces[q]
		var d := spots[r] * 1.0 + faces[r]
		if (b - a).cross(d - a).dot(out) > 0.0: # 시계 방향이 앞이다
			tris.append_array([p, r, q])
		else:
			tris.append_array([p, q, r])
	for k in 3:
		var u := (k + 1) % 3
		var w := (k + 2) % 3
		for sign_k in 2: # 면
			var at := func(a: int, b: int) -> int: return ((sign_k << k) | (a << u) | (b << w)) * 3 + k
			add.call(at.call(0, 0), at.call(1, 0), at.call(1, 1))
			add.call(at.call(0, 0), at.call(1, 1), at.call(0, 1))
		for a in 2: # k쪽으로 뻗은 모서리 넷
			for b in 2:
				var lo := (a << u) | (b << w)
				var hi := lo | (1 << k)
				add.call(lo * 3 + u, lo * 3 + w, hi * 3 + u)
				add.call(hi * 3 + u, lo * 3 + w, hi * 3 + w)
	for corner in 8:
		add.call(corner * 3, corner * 3 + 1, corner * 3 + 2)

	var many := c.x * c.y
	var n := spots.size()
	var t := tris.size()
	var at := PackedVector3Array(); at.resize(n * many)
	var face := PackedVector3Array(); face.resize(n * many)
	var cell := PackedVector2Array(); cell.resize(n * many)
	var index := PackedInt32Array(); index.resize(t * many)
	for i in many:
		var me := Vector2(i % c.x, i / c.x)
		for k in n:
			at[i * n + k] = spots[k]
			face[i * n + k] = faces[k]
			cell[i * n + k] = me
		for k in t:
			index[i * t + k] = i * n + tris[k]
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = at
	a[Mesh.ARRAY_NORMAL] = face
	a[Mesh.ARRAY_TEX_UV2] = cell
	a[Mesh.ARRAY_INDEX] = index
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return m


func tick(dt: float, hands: Array, mood: Mood) -> void:
	super(dt, hands, mood)
	var at := pack_hands(hands, false)
	var moves := []
	for i in ROUNDS:
		moves += ["turn%d" % i, "heave%d" % i]
	_tell(moves + ["blocks"], "hands", at[0])
	_tell(moves, "pushes", at[1])
	_tell(moves + ["blocks"], "count", mini(hands.size(), 16))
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
