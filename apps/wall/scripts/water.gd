class_name Water
extends Piece
## 물살과 물결 — 수면과 암실이 함께 쓰는 바탕. 진짜 물처럼 흐름과 수압을 풀고(flow → part → press → true), 물낯의 물결(wave)을 따로 푼다.
## 무엇을 실어 나를지는 작품이 정한다. 물살은 "true", 물결은 맨 뒤 "wave" 쪽을 읽으면 된다.

const WAVES := 4

var _press := 10                  ## 수압을 고르게 하는 횟수(한 번에 두 걸음)
var _wet: Array[String] = ["flow"] ## 손·번지는 물결·시각을 받는 쪽들. 작품이 제 쪽을 더한다
var _drops: Array[Vector4] = []
var _last_front := -1.0


func _stream() -> void:
	_page("flow", "pond_flow")
	_page("part", "pond_part")
	for i in _press:
		_page("press%d" % i, "pond_press")
	_page("true", "pond_true")
	for i in WAVES:
		_page("wave%d" % i, "pond_wave")
		_wet.append("wave%d" % i)
	_link("flow", "prev", "true")
	_link("part", "flow", "flow")
	_link("part", "press", "press%d" % (_press - 1))
	for i in _press:
		_link("press%d" % i, "from", "part" if i == 0 else "press%d" % (i - 1))
	_link("true", "from", "press%d" % (_press - 1))
	for i in WAVES:
		_link("wave%d" % i, "prev", "wave%d" % ((i + WAVES - 1) % WAVES))
	_mats.wave0.set_shader_parameter("first", 1.0)


static func cells(high: int, ratio: float) -> Vector2i:
	return Vector2i(clampi(roundi(high * ratio), 32, 1600), high)


## 물의 계산 칸. 돌려주는 값은 물결의 칸 수다
func _size_stream() -> Vector2i:
	var flow := cells(roundi(rows * 0.3), aspect)
	var wave := cells(roundi(rows * 0.4), aspect)
	for page: String in _pages:
		if page.begins_with("wave"):
			_size_page(page, wave)
			_mats[page].set_shader_parameter("cells", Vector2(wave))
		elif page in ["flow", "part", "true"] or page.begins_with("press"):
			_size_page(page, flow)
	_mats.flow.set_shader_parameter("cells", Vector2(flow))
	return wave


## 물방울 하나: 자리(벽 높이 1), 크기, 세기
func drip(at: Vector2, r: float, force: float) -> void:
	if _drops.size() < 8:
		_drops.append(Vector4(at.x, at.y, r, force))


func tick(dt: float, hands: Array, mood: Mood) -> void:
	super(dt, hands, mood)
	var at := pack_hands(hands, false)
	var front := Vector4(mood.front.x, mood.front.y, mood.front.z, maxf(_last_front, 0.0))
	if mood.front.z >= 0.0 and _last_front < 0.0:
		drip(Vector2(front.x, front.y), 0.05, -0.55)
	_last_front = mood.front.z
	var drops := PackedVector4Array(); drops.resize(8)
	for i in _drops.size():
		drops[i] = _drops[i]
	_tell(_wet, "hands", at[0])
	_tell(_wet, "pushes", at[1])
	_tell(_wet, "count", mini(hands.size(), 16))
	_tell(_wet, "front", front)
	_tell(_wet, "dt", dt)
	_tell(_wet, "clock", _clock)
	_tell(_wet, "calm", smoothstep(0.0, 1.0, mood.calm))
	_tell(_wet, "hush", smoothstep(0.5, 2.6, mood.quiet))
	_tell(_wet, "goal", mood.goal)
	_mats.wave0.set_shader_parameter("drops", drops)
	_mats.wave0.set_shader_parameter("rain", _drops.size())
	_mats.wave0.set_shader_parameter("people", pack_people(mood))
	_mats.wave0.set_shader_parameter("crowd", mood.people.size())
	_drops.clear()
