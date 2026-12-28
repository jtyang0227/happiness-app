class_name Pond
extends Piece
## 수면 — 사진이 물 위에 뜬 물감이다. 진짜 물처럼 흐름과 수압을 풀어서, 저으면 소용돌이치고 멈추면 스스로 풀린다.
## 사진 색을 섞지 않고 "원래 있던 자리"만 나르기 때문에 한참 저은 뒤에도 원본으로 돌아온다.

const PRESS := 10                 ## 수압을 고르게 하는 횟수(한 번에 두 걸음)
const WAVES := 4

var _paper := ColorRect.new()
var _drops: Array[Vector4] = []
var _next_drop := 0.6
var _last_front := -1.0


func _init() -> void:
	steps = [480, 360, 260]
	rows = 480
	pace = 0.62


func _seers() -> Array:
	return ["pond"]


func _ready() -> void:
	_mats.pond = _material("pond")
	_paper.material = _mats.pond
	_paper.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_paper)
	_page("flow", "pond_flow")
	_page("part", "pond_part")
	for i in PRESS:
		_page("press%d" % i, "pond_press")
	_page("true", "pond_true")
	_page("dye", "pond_dye")
	_page("dye_copy", "copy")
	for i in WAVES:
		_page("wave%d" % i, "pond_wave")
	_link("flow", "prev", "true")
	_link("part", "flow", "flow")
	_link("part", "press", "press%d" % (PRESS - 1))
	for i in PRESS:
		_link("press%d" % i, "from", "part" if i == 0 else "press%d" % (i - 1))
	_link("true", "from", "press%d" % (PRESS - 1))
	_link("dye", "prev", "dye_copy")
	_link("dye", "flow", "true")
	_link("dye_copy", "from", "dye")
	for i in WAVES:
		_link("wave%d" % i, "prev", "wave%d" % ((i + WAVES - 1) % WAVES))
	_mats.wave0.set_shader_parameter("first", 1.0)
	_link("pond", "dye", "dye")
	_link("pond", "wave", "wave%d" % (WAVES - 1))
	_black()


static func cells(high: int, ratio: float) -> Vector2i:
	return Vector2i(clampi(roundi(high * ratio), 32, 1600), high)


func fit(size: Vector2) -> void:
	super(size)
	var dye := cells(rows, aspect)
	var flow := cells(roundi(rows * 0.3), aspect)
	var wave := cells(roundi(rows * 0.4), aspect)
	for page: String in _pages:
		_size_page(page, dye if page.begins_with("dye") else wave if page.begins_with("wave") else flow)
	_paper.size = size
	_tell(_mats.keys(), "aspect", aspect)
	_mats.flow.set_shader_parameter("cells", Vector2(flow))
	_tell(["dye", "pond"], "cells", Vector2(dye))
	_mats.pond.set_shader_parameter("wave_cells", Vector2(wave))
	for i in WAVES:
		_mats["wave%d" % i].set_shader_parameter("cells", Vector2(wave))


## 물방울 하나: 자리(벽 높이 1), 크기, 세기
func drip(at: Vector2, r: float, force: float) -> void:
	if _drops.size() < 8:
		_drops.append(Vector4(at.x, at.y, r, force))


func tick(dt: float, hands: Array, mood: Mood) -> void:
	super(dt, hands, mood)
	_rain(dt, hands, mood)
	var at := pack_hands(hands, false)
	var front := Vector4(mood.front.x, mood.front.y, mood.front.z, maxf(_last_front, 0.0))
	if mood.front.z >= 0.0 and _last_front < 0.0:
		drip(Vector2(front.x, front.y), 0.05, -0.55)
	_last_front = mood.front.z
	var drops := PackedVector4Array(); drops.resize(8)
	for i in _drops.size():
		drops[i] = _drops[i]
	var all := ["flow", "dye", "pond"]
	for i in WAVES:
		all.append("wave%d" % i)
	_tell(all, "hands", at[0])
	_tell(all, "pushes", at[1])
	_tell(all, "count", hands.size())
	_tell(all, "front", front)
	_tell(all, "dt", dt)
	_tell(all, "clock", _clock)
	_tell(all, "calm", smoothstep(0.0, 1.0, mood.calm))
	_tell(all, "hush", smoothstep(0.5, 2.6, mood.quiet))
	_tell(all, "goal", mood.goal)
	_tell(all, "gain", gain)
	_mats.dye.set_shader_parameter("locked", 1.0 if mood.locked() else 0.0)
	_mats.wave0.set_shader_parameter("drops", drops)
	_mats.wave0.set_shader_parameter("rain", _drops.size())
	_mats.wave0.set_shader_parameter("people", pack_people(mood))
	_mats.wave0.set_shader_parameter("crowd", mood.people.size())
	_drops.clear()


## 아무도 없을 때는 이따금 빗방울이 듣고, 손이 지나가면 잔 물방울이 튄다
func _rain(dt: float, hands: Array, mood: Mood) -> void:
	_next_drop -= dt
	if _next_drop <= 0.0:
		_next_drop = randf_range(0.5, 2.2)
		if not mood.present():
			drip(Vector2(randf() * aspect, randf()), randf_range(0.014, 0.026), -randf_range(0.10, 0.26))
	for h: Dictionary in hands:
		if h.vel.length() * h.w > 0.9 and randf() < dt * 14.0:
			var off: Vector2 = Vector2.from_angle(randf() * TAU) * h.r * randf_range(0.4, 1.8)
			drip(h.pos + h.vel * 0.05 + off, randf_range(0.008, 0.016), -randf_range(0.10, 0.30))
