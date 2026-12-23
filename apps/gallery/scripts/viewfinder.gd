class_name Viewfinder
extends Control
## 사진 찍기 — 화면을 뷰파인더로. 셔터를 누르면 인화지가 올라오고, 그 사진을 벽에 걸 수 있다.

signal shutter
signal hang
signal closed

const BOTTOM := 124.0
var _shoot := Button.new()
var _out := Button.new()
var _flash := ColorRect.new()
var _card := VBoxContainer.new()
var _hold := Control.new()    ## 기울인 인화지 자리
var _paper := PanelContainer.new()
var _print := TextureRect.new()
var _note := Label.new()
var _to_wall: Button
var _tween: Tween


## make: 화면의 다른 단추와 같은 모양을 만드는 함수(글자, 진하게)
func build(make: Callable) -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	visible = false
	_shoot.focus_mode = Control.FOCUS_NONE
	_shoot.custom_minimum_size = Vector2(76, 76)
	for k in ["normal", "hover", "pressed"]:
		_shoot.add_theme_stylebox_override(k, StyleBoxEmpty.new())
	_shoot.tooltip_text = "찍기 (스페이스)"
	_shoot.draw.connect(func() -> void:
		var c := _shoot.size / 2.0
		_shoot.draw_arc(c, 34.0, 0, TAU, 48, Color.WHITE, 3.0, true)
		_shoot.draw_circle(c, 24.0 if _shoot.button_pressed else 28.0, Color(0.80, 0.80, 0.80) if _shoot.is_hovered() else Color.WHITE, true, -1.0, true))
	_shoot.pressed.connect(func() -> void: shutter.emit())
	add_child(_shoot)
	_out = make.call("그만 찍기", false)
	_out.pressed.connect(func() -> void: closed.emit())
	add_child(_out)

	_card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_card.visible = false
	add_child(_card)
	var s := StyleBoxFlat.new()
	s.bg_color = Color(0.985, 0.98, 0.965)
	s.set_content_margin_all(10)
	s.shadow_color = Color(0, 0, 0, 0.45)
	s.shadow_size = 14
	_paper.add_theme_stylebox_override("panel", s)
	_paper.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_print.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_print.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	_print.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_paper.add_child(_print)
	_hold.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hold.add_child(_paper)
	_card.add_theme_constant_override("separation", 12)
	_card.add_child(_hold)
	_note.add_theme_font_size_override("font_size", 15)
	_note.add_theme_color_override("font_color", Color.WHITE)
	_note.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var back := StyleBoxFlat.new()
	back.bg_color = Color(0.05, 0.05, 0.05, 0.72)
	back.set_corner_radius_all(6)
	back.set_content_margin_all(9)
	_note.add_theme_stylebox_override("normal", back)
	_card.add_child(_note)
	_to_wall = make.call("이 사진 벽에 걸기", true)
	_to_wall.pressed.connect(func() -> void: hang.emit())
	_card.add_child(_to_wall)

	_flash.color = Color.WHITE
	_flash.set_anchors_preset(Control.PRESET_FULL_RECT)
	_flash.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_flash.modulate.a = 0.0
	add_child(_flash)
	resized.connect(_place)


## 찍히는 네모
func frame_rect() -> Rect2:
	var room := size - Vector2(48, 24 + BOTTOM)
	var ratio := 2.0 / 3.0 if size.x < size.y else 1.5
	var s := Vector2(room.x, room.x / ratio) if room.x / ratio <= room.y else Vector2(room.y * ratio, room.y)
	return Rect2(Vector2((size.x - s.x) / 2.0, 24 + (room.y - s.y) / 2.0), s)


func open() -> void:
	visible = true
	_card.visible = false
	_place()


func _place() -> void:
	var y := size.y - BOTTOM / 2.0
	_shoot.position = Vector2(size.x / 2.0, y) - _shoot.custom_minimum_size / 2.0
	_out.reset_size()
	_out.position = Vector2(24, y - _out.size.y / 2.0)
	queue_redraw()


func _draw() -> void:
	var r := frame_rect()
	var shade := Color(0.02, 0.02, 0.02, 0.66)
	draw_rect(Rect2(0, 0, size.x, r.position.y), shade)
	draw_rect(Rect2(0, r.end.y, size.x, size.y - r.end.y), shade)
	draw_rect(Rect2(0, r.position.y, r.position.x, r.size.y), shade)
	draw_rect(Rect2(r.end.x, r.position.y, size.x - r.end.x, r.size.y), shade)
	for k in [1.0 / 3.0, 2.0 / 3.0]:
		draw_line(r.position + Vector2(r.size.x * k, 0), r.position + Vector2(r.size.x * k, r.size.y), Color(1, 1, 1, 0.22), 1.0)
		draw_line(r.position + Vector2(0, r.size.y * k), r.position + Vector2(r.size.x, r.size.y * k), Color(1, 1, 1, 0.22), 1.0)
	for c: Vector2 in [Vector2(0, 0), Vector2(1, 0), Vector2(0, 1), Vector2(1, 1)]:
		var at: Vector2 = r.position + r.size * c
		var into: Vector2 = Vector2.ONE - c * 2.0
		draw_line(at, at + Vector2(into.x * 26, 0), Color.WHITE, 2.5)
		draw_line(at, at + Vector2(0, into.y * 26), Color.WHITE, 2.5)


## 번쩍 — 그리고 인화지가 올라온다
func developed(img: Image, words: String, can_hang: bool) -> void:
	_print.texture = ImageTexture.create_from_image(img)
	var tall := img.get_width() < img.get_height()
	var narrow := size.x < size.y
	_print.custom_minimum_size = Vector2(150, 225) if tall else Vector2(270, 180)
	_paper.reset_size()
	_paper.pivot_offset = _paper.size / 2.0
	_note.text = words
	_note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_hold.custom_minimum_size = _paper.size
	_note.custom_minimum_size.x = _paper.size.x
	_to_wall.visible = can_hang
	_card.visible = true
	_card.reset_size()
	var high := _card.get_combined_minimum_size().y
	var rest := Vector2(size.x - _paper.size.x - 32, size.y - high - (BOTTOM + 6 if narrow else 28))
	_card.position = rest + Vector2(0, high + 160)
	_paper.rotation = -0.16
	if _tween:
		_tween.kill()
	_flash.modulate.a = 0.85
	_tween = create_tween().set_parallel()
	_tween.tween_property(_flash, "modulate:a", 0.0, 0.32)
	_tween.tween_property(_card, "position", rest, 0.55).set_delay(0.16).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	_tween.tween_property(_paper, "rotation", -0.035, 0.7).set_delay(0.16).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
