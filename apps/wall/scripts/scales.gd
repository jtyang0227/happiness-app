class_name Scales
extends Piece
## 비늘 — 벽이 반짝이는 비늘 수천 장으로 덮여 있다. 앞뒤에 다른 사진이 찍혀 있어서, 쓸면 결을 따라 일어섰다가 뒤집히며
## 다음 사진이 된다. 비늘마다 각도와 도는 빠르기를 풀고, 진짜 원근과 앞뒤가 있는 자리에서 그린다.
## 아래로 누우면 0번 칸, 위로 누우면 1번 칸의 사진이다.

const MOVES := 2                  ## 한 프레임을 두 번에 나눠 푼다
const ROUND := 16                 ## 비늘 한 장의 모서리 수
const EYE := 2.6                  ## 벽에서 보는 사람까지(벽 높이)

var _cells := Vector2i.ZERO
var _fresh := 2                   ## 계산 그림을 새로 만든 뒤 몇 프레임은 지금 사진 쪽으로 눕혀 놓고 시작한다
var _skin := MeshInstance3D.new()
var _camera := Camera3D.new()


func _init() -> void:
	steps = [38, 32, 26]          ## 벽 높이에 놓이는 비늘 수
	rows = 38
	pace = 0.62


func _seers() -> Array:
	return ["last", "skin"]


func _ready() -> void:
	for i in MOVES:
		_page("move%d" % i, "scales_move")
	for i in MOVES:
		_link("move%d" % i, "prev", "move%d" % ((i + MOVES - 1) % MOVES))
	_stage()
	_link("skin", "state", "move%d" % (MOVES - 1))
	_hang(["skin"] as Array[String])
	_black()


## 앞뒤가 있는 자리 한 장. 비늘이 서로 가리는 것을 그래픽카드가 가려 준다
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
	_mats.skin = _material("scales")
	_skin.material_override = _mats.skin
	_skin.custom_aabb = AABB(Vector3(-9, -1, -1), Vector3(18, 2, 2))
	v.add_child(_skin)
	add_child(v)
	_pages.skin = v


func fit(size: Vector2) -> void:
	super(size)
	var pitch := 1.0 / rows
	var cells := Vector2i(ceili(aspect / pitch) + 2, rows * 2 + 7)
	if cells != _cells:
		_cells = cells
		_skin.mesh = _discs(cells)
		for i in MOVES:
			_size_page("move%d" % i, cells)
		_fresh = MOVES + 1
	_fit_art(size)
	for m: String in ["move0", "move1", "skin"]:
		_mats[m].set_shader_parameter("cells", Vector2(cells))
		_mats[m].set_shader_parameter("pitch", pitch)
		_mats[m].set_shader_parameter("corner", Vector2((aspect - (cells.x + 0.5) * pitch) * 0.5, -1.5 * pitch))
		_mats[m].set_shader_parameter("aspect", aspect)
	_mats.skin.set_shader_parameter("eye", EYE)


## 비늘 전부를 한 덩어리로. 자리는 셰이더가 정한다(UV 비늘 안의 자리, UV2 몇 번째 비늘). 맨 앞 네 점은 뒤에 댄 천이다
func _discs(c: Vector2i) -> ArrayMesh:
	var n := c.x * c.y
	var at := PackedVector3Array(); at.resize(4 + n * ROUND)
	var home := PackedVector2Array(); home.resize(4 + n * ROUND)
	var cell := PackedVector2Array(); cell.resize(4 + n * ROUND)
	var index := PackedInt32Array(); index.resize(6 + n * (ROUND - 2) * 3)
	var corners := [Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 1)]
	var order := [0, 1, 2, 0, 2, 3]
	for k in 4:
		home[k] = corners[k]
		cell[k] = Vector2(-1, -1)
	for k in 6:
		index[k] = order[k]
	var rim := PackedVector2Array(); rim.resize(ROUND)
	for k in ROUND:
		rim[k] = Vector2.from_angle(TAU * k / ROUND)
	var i := 4
	var t := 6
	for y in c.y:
		for x in c.x:
			var me := Vector2(x, y)
			for k in ROUND:
				home[i + k] = rim[k]
				cell[i + k] = me
			for k in ROUND - 2:
				index[t] = i
				index[t + 1] = i + k + 1
				index[t + 2] = i + k + 2
				t += 3
			i += ROUND
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = at
	a[Mesh.ARRAY_TEX_UV] = home
	a[Mesh.ARRAY_TEX_UV2] = cell
	a[Mesh.ARRAY_INDEX] = index
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return m


func tick(dt: float, hands: Array, mood: Mood) -> void:
	super(dt, hands, mood)
	var at := pack_hands(hands, false)
	var moves := ["move0", "move1"]
	_tell(moves + ["skin"], "hands", at[0])
	_tell(moves, "pushes", at[1])
	_tell(moves + ["skin"], "count", mini(hands.size(), 16))
	_tell(moves, "people", pack_people(mood))
	_tell(moves, "crowd", mood.people.size())
	_tell(moves, "front", mood.front)
	_tell(moves, "dt", dt / MOVES)
	_tell(moves, "locked", 1.0 if mood.locked() else 0.0)
	_tell(moves, "hush", smoothstep(0.4, 2.4, mood.quiet) if mood.present() else 0.0)
	_tell(moves, "fresh", 1.0 if _fresh > 0 else 0.0)
	_fresh -= 1
	var all := _mats.keys()
	_tell(all, "clock", _clock)
	_tell(all, "calm", smoothstep(0.0, 1.0, mood.calm))
	_tell(all, "goal", mood.goal)
