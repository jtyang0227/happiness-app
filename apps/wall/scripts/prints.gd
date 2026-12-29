class_name Prints
extends Piece
## 낱장 — 벽의 사진은 작은 인화지 천여 장으로 되어 있다. 손이 스치면 낱장이 떠올라 뒤집히고, 다음 사진으로 넘어갈 때는
## 벽이 통째로 떨어져 나와 회오리로 돌다가 다음 사진으로 모인다. 떠 있는 낱장은 저마다 진짜 작은 사진이다.
## 한 장이 점 하나인 작은 그림 넷(시계·빠르기·자리·어떤 사진)으로 움직임을 셈한다

const ROUNDS := 2            # 한 장면에 셈하는 횟수
const EYE := 2.0             # 보는 거리(벽 높이의 몇 배). 가까울수록 앞뒤가 깊어 보인다
const SHEET := 4.0 / 3.0     # 인화지의 가로세로
const GRID := Vector2i(4, 3) # 인화지 한 장을 몇 칸으로 나눠 휘나

var _cells := Vector2i.ZERO
var _fresh := 3
var _deal := 0
var _storm := 0.0
var _spin := 1.0
var _flock := MeshInstance3D.new()
var _sun := MeshInstance3D.new()
var _wall := MeshInstance3D.new()
var _camera := Camera3D.new()


func _init() -> void:
	steps = [28, 24, 19]
	rows = 28
	pace = 0.86
	share = 0.30
	landing = 4.0


func _seers() -> Array:
	return ["last", "prints", "prints_wall", "pick0", "pick1"]


func _ready() -> void:
	for i in ROUNDS:
		_page("mind%d" % i, "prints_mind")
		_page("move%d" % i, "prints_move")
		_page("place%d" % i, "prints_place")
	for i in ROUNDS:
		_page("pick%d" % i, "prints_pick")
	for i in ROUNDS:
		var old := (i + ROUNDS - 1) % ROUNDS
		_link("mind%d" % i, "mind", "mind%d" % old)
		_link("mind%d" % i, "move", "move%d" % old)
		_link("mind%d" % i, "place", "place%d" % old)
		_link("move%d" % i, "mind", "mind%d" % i)
		_link("move%d" % i, "move", "move%d" % old)
		_link("move%d" % i, "place", "place%d" % old)
		_link("place%d" % i, "mind", "mind%d" % i)
		_link("place%d" % i, "move", "move%d" % i)
		_link("place%d" % i, "place", "place%d" % old)
		_link("pick%d" % i, "pick", "pick%d" % old)
	_stage()
	for m: String in ["prints", "prints_sun", "pick0", "pick1"]:
		_link(m, "mind", "mind%d" % (ROUNDS - 1))
		_link(m, "move", "move%d" % (ROUNDS - 1))
		_link(m, "place", "place%d" % (ROUNDS - 1))
	_link("prints", "pick", "pick%d" % (ROUNDS - 1))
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
	_camera.near = 0.4
	_camera.far = 8.0
	_camera.fov = rad_to_deg(2.0 * atan(0.5 / EYE))
	v.add_child(_camera)
	_wall.mesh = QuadMesh.new()
	for part: Array in [[_wall, "prints_wall"], [_flock, "prints"], [_sun, "prints_sun"]]:
		var body: MeshInstance3D = part[0]
		_mats[part[1]] = _material(part[1])
		body.material_override = _mats[part[1]]
		body.custom_aabb = AABB(Vector3(-20, -9, -5), Vector3(40, 18, 8))
		v.add_child(body)
	add_child(v)
	_pages.flock = v


func fit(size: Vector2) -> void:
	super(size)
	var down := maxi(6, roundi(rows * sqrt(maxf(1.0, 1.78 / aspect))))
	var cells := Vector2i(maxi(4, roundi(aspect * down / SHEET)), down)
	if cells != _cells:
		_cells = cells
		_flock.mesh = _sheets(cells, GRID)
		_sun.mesh = _sheets(cells, Vector2i.ONE)
		for i in ROUNDS:
			for page: String in ["mind%d", "move%d", "place%d", "pick%d"]:
				_size_page(page % i, cells)
		_fresh = 3
	_fit_art(size)
	var all := _mats.keys()
	_tell(all, "cells", Vector2(cells))
	_tell(all, "pitch", Vector2(aspect / cells.x, 1.0 / cells.y))
	_tell(all, "aspect", aspect)
	_tell(all, "eye", EYE)


## 인화지 전부를 한 덩어리로. 어디에 떠 있고 어떻게 휘는지는 셰이더가 정한다
func _sheets(c: Vector2i, grid: Vector2i) -> ArrayMesh:
	var n := (grid.x + 1) * (grid.y + 1)
	var t := grid.x * grid.y * 6
	var many := c.x * c.y
	var at := PackedVector3Array(); at.resize(n * many)
	var spot := PackedVector2Array(); spot.resize(n * many)
	var cell := PackedVector2Array(); cell.resize(n * many)
	var index := PackedInt32Array(); index.resize(t * many)
	for i in many:
		var me := Vector2(i % c.x, i / c.x)
		for k in n:
			spot[i * n + k] = Vector2(k % (grid.x + 1), k / (grid.x + 1)) / Vector2(grid) - Vector2(0.5, 0.5)
			cell[i * n + k] = me
		for k in grid.x * grid.y:
			var a := i * n + (k / grid.x) * (grid.x + 1) + k % grid.x
			var b := a + grid.x + 1
			var corner := [a, a + 1, b, a + 1, b + 1, b]
			for j in 6:
				index[(i * grid.x * grid.y + k) * 6 + j] = corner[j]
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = at
	a[Mesh.ARRAY_TEX_UV] = spot
	a[Mesh.ARRAY_TEX_UV2] = cell
	a[Mesh.ARRAY_INDEX] = index
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return m


func tick(dt: float, hands: Array, mood: Mood) -> void:
	super(dt, hands, mood)
	var at := pack_hands(hands, false)
	var moves := []
	var picks := []
	for i in ROUNDS:
		moves += ["mind%d" % i, "move%d" % i, "place%d" % i]
		picks.append("pick%d" % i)
		_tell(["pick%d" % i], "deal", (_deal * ROUNDS + i) % 4096)
	if mood.front.z < 0.0 and _storm < 0.02:
		_spin = 1.0 if _deal % 2 else -1.0 # 회오리가 도는 쪽은 그때그때 다르다
	_storm = move_toward(_storm, 1.0 if mood.front.z >= 0.0 else 0.0, dt / (0.5 if mood.front.z >= 0.0 else 3.0))
	_deal += 1
	_tell(moves + ["prints"], "hands", at[0])
	_tell(moves, "pushes", at[1])
	_tell(moves + ["prints"], "count", mini(hands.size(), 16))
	_tell(moves, "people", pack_people(mood))
	_tell(moves, "crowd", mood.people.size())
	_tell(moves, "front", mood.front)
	_tell(moves, "dt", dt / ROUNDS)
	_tell(moves, "spin", _spin)
	_tell(moves + picks, "locked", 1.0 if mood.locked() else 0.0)
	_tell(moves + picks, "fresh", 1.0 if _fresh > 0 else 0.0)
	_fresh -= 1
	var all := _mats.keys()
	_tell(all, "storm", smoothstep(0.0, 1.0, _storm))
	_tell(all, "hush", smoothstep(0.4, 2.4, mood.quiet) if mood.present() else 0.0)
	_tell(all, "clock", _clock)
	_tell(all, "calm", smoothstep(0.0, 1.0, mood.calm))
	_tell(all, "goal", mood.goal)
