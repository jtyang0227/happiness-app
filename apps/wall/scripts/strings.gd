class_name Strings
extends Piece
## 현 — 사진이 벽 위아래로 맨 줄 수백 가닥에 한 줄씩 실려 있다. 손으로 훑으면 현이 손끝에 걸려 당겨졌다가 미끄러지며 떨고,
## 뜯은 높이에서 위아래로 다음 사진이 돌아 나온다. 떨림은 배음마다 정확한 풀이를 따로 돌려서, 아무리 빨리 훑어도 흐트러지지 않는다.
## 훑은 현은 악기처럼 음을 낸다(notes). 바깥 사진은 처음에 0번 칸이다.

const MOVES := 2                  ## 두 그림을 번갈아 쓰느라 한 프레임을 둘로 나눈다
const TONES := 20                 ## 셰이더의 배음 수와 같아야 한다
const HEAD := 3
const ACROSS := 118.0             ## 벽 높이만 한 너비에 놓이는 현의 수
const REACH := 0.08               ## 벽 밖에서 흔들려 들어오는 현까지
const HAZE := 270                 ## 뒤에 비치는 흐린 사진의 높이
const EACH := 9                   ## 현 이만큼이 한 음

var _many := 0
var _pitch := 1.0 / ACROSS
var _fresh := 2
var _was := {}                    ## 손마다 지난 자리
var _ring := -1.0
var _skin := MeshInstance2D.new()


func _init() -> void:
	firm = true
	steps = [96, 72, 48]          ## 현 하나를 위아래로 나누는 수
	rows = 96
	pace = 0.62
	tall = true
	share = 0.62


func _seers() -> Array:
	return ["last", "strings", "blur0", "blur1"]


func _ready() -> void:
	for slot in 2:
		_page("blur%d" % slot, "pane_blur")
		_mats["blur%d" % slot].set_shader_parameter("side", float(slot))
	for i in MOVES:
		_page("move%d" % i, "strings_move")
	for i in MOVES:
		_link("move%d" % i, "prev", "move%d" % ((i + MOVES - 1) % MOVES))
		_mats["move%d" % i].set_shader_parameter("span", Vector2(i, i + 1) / MOVES)
	_page("shape", "strings_shape")
	_page("art", "strings_wall")
	_mats.strings = _material("strings")
	_skin.material = _mats.strings
	_pages.art.add_child(_skin)
	for to: String in ["shape", "art", "strings"]:
		_link(to, "state", "move%d" % (MOVES - 1))
	for to: String in ["art", "strings"]:
		_link(to, "shape", "shape")
	for slot in 2:
		_link("art", "blur%d" % slot, "blur%d" % slot)
	_seldom = ["blur0", "blur1"]
	_hang(["art"] as Array[String])
	_mats.halo.set_shader_parameter("bright", 1.0)
	_black()


func fit(size: Vector2) -> void:
	super(size)
	var dots := _fit_art(size)
	# 현의 간격을 화소에 딱 맞춘다. 어긋나면 가만히 있는 현에 굵은 무늬가 진다
	var each := maxi(4, roundi(dots.y / ACROSS))
	_pitch = float(each) / dots.y
	var outside := ceili(REACH / _pitch)
	var many := ceili(float(dots.x) / each) + outside * 2
	for i in MOVES:
		_size_page("move%d" % i, Vector2i(many, HEAD + TONES))
	_size_page("shape", Vector2i(many, rows + 1))
	if many != _many or _skin.mesh.surface_get_array_len(0) != many * (rows + 1) * 2:
		_many = many
		_skin.mesh = _strips(many, rows)
	RenderingServer.canvas_item_set_custom_rect(_skin.get_canvas_item(), true, Rect2(Vector2.ZERO, dots))
	for slot in 2:
		_size_page("blur%d" % slot, Vector2i(ceili(HAZE * aspect) * 2, HAZE))
		_mats["blur%d" % slot].set_shader_parameter("high", float(HAZE))
		_once("blur%d" % slot)
	if _blank:
		_fresh = MOVES + 1
	_tell(_mats.keys(), "aspect", aspect)
	_tell(_mats.keys(), "pitch", _pitch)
	_tell(_mats.keys(), "corner", -outside * _pitch)
	_tell(_mats.keys(), "many", float(many))
	_tell(_mats.keys(), "rows", float(rows + 1))


## 현 전부를 한 덩어리로. 점에는 몇 번째 현의 몇 번째 마디인지만 적고, 자리는 셰이더가 정한다(UV.x 왼쪽 -1, 오른쪽 1)
func _strips(many: int, joints: int) -> ArrayMesh:
	var each := (joints + 1) * 2
	var at := PackedVector2Array(); at.resize(many * each)
	var uv := PackedVector2Array(); uv.resize(many * each)
	var index := PackedInt32Array(); index.resize(many * joints * 6)
	var t := 0
	for i in many:
		var first := i * each
		for r in joints + 1:
			at[first + r * 2] = Vector2(i, r)
			at[first + r * 2 + 1] = Vector2(i, r)
			uv[first + r * 2] = Vector2(-1, 0)
			uv[first + r * 2 + 1] = Vector2(1, 0)
		for r in joints:
			var k := first + r * 2
			index[t] = k; index[t + 1] = k + 1; index[t + 2] = k + 2
			index[t + 3] = k + 1; index[t + 4] = k + 3; index[t + 5] = k + 2
			t += 6
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = at
	a[Mesh.ARRAY_TEX_UV] = uv
	a[Mesh.ARRAY_INDEX] = index
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return m


func frame(slot: int, rect: Rect2) -> void:
	super(slot, rect)
	_once("blur%d" % slot)


func tick(dt: float, hands: Array, mood: Mood) -> void:
	super(dt, hands, mood)
	var where := PackedVector4Array(); where.resize(16)
	var push := PackedVector4Array(); push.resize(16)
	var here := {}
	notes.clear()
	for i in mini(hands.size(), 16):
		var h: Dictionary = hands[i]
		var on: bool = h.on or h.w > 0.95
		# 막 짚은 손은 곁의 현 두어 가닥을 건드린다
		var was: Vector2 = _was.get(h.id, h.pos - Vector2(0.012, 0.0))
		where[i] = Vector4(h.pos.x, h.pos.y, h.r, 1.0 if on else 0.0)
		push[i] = Vector4(h.vel.x, h.vel.y, h.pos.x - was.x, h.pos.y - was.y)
		if on:
			here[h.id] = h.pos
			if mood.calm < 0.98:
				_ring_out(was.x, h.pos.x, clampf(0.3 + absf(h.vel.x) * 0.4, 0.0, 1.0))
	_was = here
	var ring := mood.front.z - _ring if mood.front.z >= 0.0 and _ring >= 0.0 else maxf(mood.front.z, 0.0)
	if ring > 0.0:
		_ring_out(mood.front.x + mood.front.z - ring, mood.front.x + mood.front.z, 0.4)
		_ring_out(mood.front.x - mood.front.z + ring, mood.front.x - mood.front.z, 0.4)
	_ring = mood.front.z
	var moves := ["move0", "move1"]
	_tell(moves, "hands", where)
	_tell(moves, "pushes", push)
	_tell(moves, "count", mini(hands.size(), 16))
	_tell(moves, "people", pack_people(mood))
	_tell(moves, "crowd", mood.people.size())
	_tell(moves, "front", mood.front)
	_tell(moves, "ring", ring)
	_tell(moves, "dt", dt / MOVES)
	_tell(moves, "locked", 1.0 if mood.locked() else 0.0)
	_tell(moves, "hush", smoothstep(0.4, 2.4, mood.quiet) if mood.present() else 0.0)
	_tell(moves, "fresh", 1.0 if _fresh > 0 else 0.0)
	_fresh -= 1
	var all := _mats.keys()
	_tell(all, "clock", _clock)
	_tell(all, "calm", smoothstep(0.0, 1.0, mood.calm))
	_tell(all, "goal", mood.goal)


## 훑고 지나간 현의 음. x는 벽에서의 자리(0~1), y는 세기
func _ring_out(from: float, to: float, hard: float) -> void:
	var wide := EACH * _pitch
	var a := floori(from / wide)
	var b := floori(to / wide)
	if a == b:
		return
	var way := signi(b - a)
	for k in range(a + way, b + way, way):
		var x := (k + (0.0 if way > 0 else 1.0)) * wide / aspect
		if x >= 0.0 and x <= 1.0 and notes.size() < 8:
			notes.append(Vector2(x, hard))
