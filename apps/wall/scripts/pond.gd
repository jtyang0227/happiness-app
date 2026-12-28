class_name Pond
extends Water
## 수면 — 사진이 물 위에 뜬 물감이다. 진짜 물처럼 흐름과 수압을 풀어서, 저으면 소용돌이치고 멈추면 스스로 풀린다.
## 사진 색을 섞지 않고 "원래 있던 자리"만 나르기 때문에 한참 저은 뒤에도 원본으로 돌아온다.

var _next_drop := 0.6


func _init() -> void:
	steps = [480, 360, 260]
	rows = 480
	pace = 0.62


func _seers() -> Array:
	return ["pond", "last"]


func _ready() -> void:
	_hang_live("pond")
	_stream()
	_page("dye", "pond_dye")
	_page("dye_copy", "copy")
	_link("dye", "prev", "dye_copy")
	_link("dye", "flow", "true")
	_link("dye_copy", "from", "dye")
	_link("pond", "dye", "dye")
	_link("pond", "wave", "wave%d" % (WAVES - 1))
	_wet.append_array(["dye", "pond"])
	_black()


func fit(size: Vector2) -> void:
	super(size)
	var dye := cells(rows, aspect)
	for page: String in ["dye", "dye_copy"]:
		_size_page(page, dye)
	_paper.size = size
	_tell(_mats.keys(), "aspect", aspect)
	_tell(["dye", "pond"], "cells", Vector2(dye))
	_mats.pond.set_shader_parameter("wave_cells", Vector2(_size_stream()))


func tick(dt: float, hands: Array, mood: Mood) -> void:
	_rain(dt, hands, mood)
	super(dt, hands, mood)
	_mats.pond.set_shader_parameter("gain", gain)
	_mats.dye.set_shader_parameter("locked", 1.0 if mood.locked() else 0.0)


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
