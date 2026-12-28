class_name Darkroom
extends Water
## 암실 — 벽이 현상 접시에 담긴 커다란 인화지다. 아무도 없으면 붉은 안전등만 켜져 있고, 다가가면 그 앞부터 불이 들어온다.
## 손을 놀리면 그 손에서부터 불이 꺼지고 손은 현상액을 흘린다. 손이 지나간 자리는 지금 사진이 빠져 흰 종이가 되고,
## 거기에 다음 사진이 은 알갱이로 맺힌다. 다 맺힌 자리에는 불이 들어오며 색이 올라온다. 약은 수면과 같은 물살을 탄다.

var _fresh := 2                   ## 계산 그림을 새로 만든 뒤 몇 프레임은 지금 사진으로 채워 놓고 시작한다
var _next_drop := 1.0


func _init() -> void:
	steps = [480, 360, 260]
	rows = 480
	pace = 0.52
	_press = 8


func _seers() -> Array:
	return ["last", "bath"]


func _ready() -> void:
	_stream()
	_page("chem", "darkroom_chem")
	_page("chem_copy", "copy")
	_page("lamp", "darkroom_lamp")
	_page("lamp_copy", "copy")
	_page("bath", "darkroom_art")
	_link("chem", "prev", "chem_copy")
	_link("chem", "flow", "true")
	_link("chem_copy", "from", "chem")
	_link("lamp", "prev", "lamp_copy")
	_link("lamp", "chem", "chem")
	_link("lamp_copy", "from", "lamp")
	_link("bath", "chem", "chem")
	_link("bath", "lamp_", "lamp")
	_link("bath", "wave", "wave%d" % (WAVES - 1))
	_wet.append_array(["chem", "lamp", "bath"])
	_hang(["bath"] as Array[String])
	_black()


func fit(size: Vector2) -> void:
	super(size)
	var chem := cells(rows, aspect)
	if _pages.chem.size != chem:
		_fresh = 2
	for page: String in ["chem", "chem_copy"]:
		_size_page(page, chem)
	_tell(["chem", "bath"], "cells", Vector2(chem))
	var lamp := cells(roundi(rows / 8.0), aspect)
	for page: String in ["lamp", "lamp_copy"]:
		_size_page(page, lamp)
	_mats.lamp.set_shader_parameter("cells", Vector2(lamp))
	_mats.bath.set_shader_parameter("lamp_cells", Vector2(lamp))
	_mats.bath.set_shader_parameter("wave_cells", Vector2(_size_stream()))
	_fit_art(size)
	_tell(_mats.keys(), "aspect", aspect)


func tick(dt: float, hands: Array, mood: Mood) -> void:
	_next_drop -= dt
	if _next_drop <= 0.0: # 집게 끝에서 약이 한 방울씩 듣는다
		_next_drop = randf_range(1.2, 3.6)
		if mood.calm <= 0.0:
			drip(Vector2(randf() * aspect, randf()), randf_range(0.012, 0.022), -randf_range(0.06, 0.16))
	super(dt, hands, mood)
	_mats.last.set_shader_parameter("goal", mood.goal)
	_mats.last.set_shader_parameter("calm", smoothstep(0.0, 1.0, mood.calm))
	_mats.chem.set_shader_parameter("locked", 1.0 if mood.locked() else 0.0)
	_mats.chem.set_shader_parameter("hush", smoothstep(0.4, 2.4, mood.quiet) if mood.present() else 0.0)
	_mats.lamp.set_shader_parameter("night", 1.0 if mood.astir or mood.front.z >= 0.0 else 0.0)
	_tell(["chem", "lamp"], "fresh", 1.0 if _fresh > 0 else 0.0)
	_fresh -= 1
