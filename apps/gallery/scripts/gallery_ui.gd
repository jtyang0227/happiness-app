class_name GalleryUi
extends CanvasLayer
## 화면 위 글자와 단추 — 전시장을 가리지 않게 가장자리에만 둔다

signal pressed(what: String)
signal photo_chosen(id: int)

var _bold: Font = preload("res://fonts/Pretendard-SemiBold.otf")
var _title := Label.new()
var _sub := Label.new()
var _hint := Label.new()
var _hint_box := PanelContainer.new()
var _edge := MarginContainer.new()
var _foot := BoxContainer.new()
var _walk_bar := HFlowContainer.new()
var _edit_bar := HFlowContainer.new()
var _work := PanelContainer.new()
var _work_title := Label.new()
var _buttons := {}
var _photo := Control.new()
var _picture := TextureRect.new()
var _caption := Label.new()
var _by := Label.new()
var _busy := Label.new()
var _strip := PanelContainer.new()
var _strip_row := HBoxContainer.new()
var _hint_tween: Tween
var _photo_tween: Tween
var _opened_at := 0


func _ready() -> void:
	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	var edge := _edge
	edge.set_anchors_preset(Control.PRESET_FULL_RECT)
	edge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(edge)
	var col := VBoxContainer.new()
	col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	col.add_theme_constant_override("separation", 12)
	edge.add_child(col)

	var head := VBoxContainer.new()
	head.mouse_filter = Control.MOUSE_FILTER_IGNORE
	head.add_theme_constant_override("separation", 0)
	_text(_title, 19, true)
	_text(_sub, 14, false)
	_sub.modulate.a = 0.75
	head.add_child(_title)
	head.add_child(_sub)
	var plate := PanelContainer.new()
	plate.add_theme_stylebox_override("panel", _box(Color(0.05, 0.05, 0.05, 0.62), 16, 8))
	plate.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	plate.mouse_filter = Control.MOUSE_FILTER_IGNORE
	plate.add_child(head)
	col.add_child(plate)
	_hint_box.add_theme_stylebox_override("panel", _box(Color(0.05, 0.05, 0.05, 0.72), 14, 9))
	_hint_box.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_hint_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_text(_hint, 15, false)
	_hint_box.add_child(_hint)
	_hint_box.modulate.a = 0.0
	col.add_child(_hint_box)

	var gap := Control.new()
	gap.size_flags_vertical = Control.SIZE_EXPAND_FILL
	gap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	col.add_child(gap)

	_strip.add_theme_stylebox_override("panel", _box(Color(0.05, 0.05, 0.05, 0.86), 12, 12))
	_strip.visible = false
	var scroll := ScrollContainer.new()
	scroll.custom_minimum_size.y = 112
	scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_strip_row.add_theme_constant_override("separation", 10)
	scroll.add_child(_strip_row)
	_strip.add_child(scroll)
	col.add_child(_strip)

	var foot := _foot
	foot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	foot.add_theme_constant_override("separation", 10)
	col.add_child(foot)
	_work.add_theme_stylebox_override("panel", _box(Color(0.98, 0.98, 0.97), 16, 8))
	_work.visible = false
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 16)
	_text(_work_title, 17, true)
	_work_title.add_theme_color_override("font_color", Color(0.07, 0.07, 0.07))
	_work_title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	_work_title.custom_minimum_size.x = 120
	row.add_child(_work_title)
	row.add_child(_button("open", "크게 보기", true))
	_work.add_child(row)
	foot.add_child(_work)
	for bar: HFlowContainer in [_walk_bar, _edit_bar]:
		bar.add_theme_constant_override("h_separation", 8)
		bar.add_theme_constant_override("v_separation", 8)
		bar.alignment = FlowContainer.ALIGNMENT_END
		bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
		bar.size_flags_vertical = Control.SIZE_SHRINK_END
		foot.add_child(bar)
	_walk_bar.add_child(_button("view", "내 눈으로 보기"))
	_walk_bar.add_child(_button("edit", "가벽 옮기기"))
	_walk_bar.add_child(_button("next", "다음 작품", true))
	for b: Array in [["photo", "사진 바꾸기"], ["hang", "액자 걸기"], ["rotate", "돌리기"], ["remove", "빼기"], ["undo", "되돌리기"], ["add", "가벽 놓기"]]:
		_edit_bar.add_child(_button(b[0], b[1]))
	_edit_bar.add_child(_button("done", "다 했어요", true, "edit"))
	_edit_bar.visible = false
	_build_photo(root)
	get_window().size_changed.connect(_fit)
	_fit()


## 창 모양에 맞추기 — 휴대폰에서는 글자와 단추를 손가락 크기로, 단추 줄은 작품 이름 아래로
func _fit() -> void:
	var win := get_window()
	var px := Vector2(win.size)
	var tall := px.x < px.y
	var base := Vector2i(1280, 800)
	if tall:
		base = Vector2i(430, 760)
	elif DisplayServer.is_touchscreen_available():
		base = Vector2i(900, 430)
	if win.content_scale_size != base:
		win.content_scale_size = base
	_foot.vertical = tall
	_hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART if tall else TextServer.AUTOWRAP_OFF
	_hint.custom_minimum_size.x = 340 if tall else 0
	_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_work.size_flags_horizontal = Control.SIZE_FILL if tall else Control.SIZE_SHRINK_BEGIN
	_work_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var scale_ := minf(px.x / base.x, px.y / base.y)
	var safe := [0.0, 0.0, 0.0, 0.0]
	if OS.has_feature("mobile"):
		var full := DisplayServer.screen_get_size()
		var a := DisplayServer.get_display_safe_area()
		safe = [a.position.x, a.position.y, full.x - a.end.x, full.y - a.end.y]
	for i in 4:
		_edge.add_theme_constant_override(["margin_left", "margin_top", "margin_right", "margin_bottom"][i], (16 if tall else 24) + int(safe[i] / scale_))


func _text(l: Label, size: int, bold: bool) -> void:
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", Color.WHITE)
	if bold:
		l.add_theme_font_override("font", _bold)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE


func _box(color: Color, x: int, y: int) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = color
	s.set_corner_radius_all(6)
	s.content_margin_left = x
	s.content_margin_right = x
	s.content_margin_top = y
	s.content_margin_bottom = y
	return s


func _button(id: String, text: String, strong := false, what := "") -> Button:
	var b := Button.new()
	b.text = text
	b.focus_mode = Control.FOCUS_NONE
	b.custom_minimum_size = Vector2(0, 46)
	b.add_theme_font_override("font", _bold)
	b.add_theme_font_size_override("font_size", 16)
	var bg := Color(0.07, 0.07, 0.07, 0.95) if strong else Color(0.05, 0.05, 0.05, 0.62)
	b.add_theme_stylebox_override("normal", _box(bg, 18, 8))
	b.add_theme_stylebox_override("hover", _box(bg.lightened(0.14), 18, 8))
	b.add_theme_stylebox_override("pressed", _box(bg.lightened(0.24), 18, 8))
	b.add_theme_stylebox_override("disabled", _box(Color(bg, 0.35), 18, 8))
	for c in ["font_color", "font_hover_color", "font_pressed_color", "font_hover_pressed_color"]:
		b.add_theme_color_override(c, Color.WHITE)
	b.add_theme_color_override("font_disabled_color", Color(1, 1, 1, 0.45))
	b.pressed.connect(func() -> void: pressed.emit(what if what else id))
	_buttons[id] = b
	return b


func set_title(hall: String, owner_name: String) -> void:
	_title.text = "%s 전시" % owner_name if owner_name else hall
	_sub.text = hall if owner_name else "기본 작품"


func set_view(first: bool) -> void:
	_buttons.view.text = "뒤에서 보기" if first else "내 눈으로 보기"


func show_hint(text: String) -> void:
	if _hint_tween:
		_hint_tween.kill()
	_hint_tween = create_tween()
	if not text:
		_hint_tween.tween_property(_hint_box, "modulate:a", 0.0, 0.15)
		return
	_hint.text = text
	_hint_box.reset_size()
	_hint_tween.tween_property(_hint_box, "modulate:a", 1.0, 0.15)
	_hint_tween.tween_interval(6.0)
	_hint_tween.tween_property(_hint_box, "modulate:a", 0.0, 0.4)


func toast(text: String) -> void:
	show_hint(text)


func show_work(title: String, on: bool) -> void:
	_work.visible = on
	_work_title.text = title


func set_edit(on: bool, part: bool, frame: bool, left: int, can_undo: bool) -> void:
	_walk_bar.visible = not on
	_edit_bar.visible = on
	_strip.visible = false
	_buttons.photo.visible = frame
	_buttons.rotate.visible = part
	_buttons.hang.visible = part
	_buttons.remove.visible = part or frame
	_buttons.remove.text = "액자 떼기" if frame else "가벽 빼기"
	_buttons.undo.disabled = not can_undo
	_buttons.add.disabled = left <= 0
	_buttons.add.text = "가벽 놓기 (%d개 남음)" % left


func choose_photo(list: Array) -> void:
	for c in _strip_row.get_children():
		c.queue_free()
	for it: Array in list:
		var b := TextureButton.new()
		b.texture_normal = it[1]
		b.ignore_texture_size = true
		b.stretch_mode = TextureButton.STRETCH_KEEP_ASPECT_COVERED
		b.custom_minimum_size = Vector2(108, 108)
		b.tooltip_text = it[2]
		b.focus_mode = Control.FOCUS_NONE
		b.pressed.connect(func() -> void:
			_strip.visible = false
			photo_chosen.emit(it[0]))
		_strip_row.add_child(b)
	_strip.visible = true


# ── 원본 크게 보기 ────────────────────────────────────────

func _build_photo(root: Control) -> void:
	_photo.set_anchors_preset(Control.PRESET_FULL_RECT)
	_photo.visible = false
	root.add_child(_photo)
	var dark := ColorRect.new()
	dark.color = Color(0.03, 0.03, 0.03, 0.96)
	dark.set_anchors_preset(Control.PRESET_FULL_RECT)
	dark.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_photo.add_child(dark)
	_picture.set_anchors_preset(Control.PRESET_FULL_RECT)
	_picture.offset_left = 32
	_picture.offset_top = 40
	_picture.offset_right = -32
	_picture.offset_bottom = -104
	_picture.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_picture.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_picture.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	_picture.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_photo.add_child(_picture)
	var foot := HBoxContainer.new()
	foot.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	foot.offset_left = 32
	foot.offset_right = -32
	foot.offset_top = -84
	foot.offset_bottom = -28
	foot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_photo.add_child(foot)
	var words := VBoxContainer.new()
	words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	words.mouse_filter = Control.MOUSE_FILTER_IGNORE
	words.add_theme_constant_override("separation", 0)
	_text(_caption, 19, true)
	_caption.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	_text(_by, 15, false)
	_by.modulate.a = 0.7
	words.add_child(_caption)
	words.add_child(_by)
	foot.add_child(words)
	_text(_busy, 15, false)
	_busy.text = "원본을 불러오는 중…"
	_busy.modulate.a = 0.7
	_busy.visible = false
	foot.add_child(_busy)
	var close := _button("close", "닫기")
	close.pressed.connect(close_photo)
	foot.add_child(close)
	_photo.gui_input.connect(func(e: InputEvent) -> void:
		var up: bool = (e is InputEventMouseButton and e.button_index == MOUSE_BUTTON_LEFT and not e.pressed) \
			or (e is InputEventScreenTouch and not e.pressed)
		if up and Time.get_ticks_msec() - _opened_at > 350: # 여는 손가락이 바로 닫지 않게
			close_photo())


func photo_open() -> bool:
	return _photo.visible


func open_photo(tex: Texture2D, title: String, by: String) -> void:
	_picture.texture = tex
	_caption.text = title
	_by.text = by
	_by.visible = by != ""
	_busy.visible = false
	_photo.visible = true
	_photo.modulate.a = 0.0
	_opened_at = Time.get_ticks_msec()
	if _photo_tween:
		_photo_tween.kill()
	_photo_tween = create_tween()
	_photo_tween.tween_property(_photo, "modulate:a", 1.0, 0.18)


func swap_photo(tex: Texture2D) -> void:
	_picture.texture = tex


func photo_busy(on: bool) -> void:
	_busy.visible = on


func close_photo() -> void:
	_photo.visible = false
