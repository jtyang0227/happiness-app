class_name GalleryUi
extends CanvasLayer
## 화면 위 글자와 단추 — 전시장을 가리지 않게 가장자리에만 둔다

signal pressed(what: String)
signal photo_chosen(id: int)
signal hall_chosen(room: String)
signal note_added(text: String)
signal note_removed(k: int)

var _bold: Font = preload("res://fonts/Pretendard-SemiBold.subset.woff2")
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
var _thumbs := {}             ## 고르는 줄의 사진 번호 → 단추
var _halls := Control.new()
var _hall_row := BoxContainer.new()
var _dark := ColorRect.new()
var _vignette := ColorRect.new()
var _sound := Button.new()
var bubbles := Bubbles.new()
var map := MiniMap.new()
var finder := Viewfinder.new()
var card := WorkCard.new()
var account := AccountCard.new()
var effects := EffectsCard.new()
var _tools := BoxContainer.new()
var _work_price := Label.new()
var menu := false            ## 메뉴를 펼쳤나 — 평소에는 작은 단추 몇 개만 남긴다
var about := false           ## 앞에 선 작품의 이름·가격·하트를 펼쳤나
var _near := false           ## 작품 앞에 섰나
var _editing := false
var _act_on := false
var _push_on := false
var _quiet := HBoxContainer.new()
var _photo_words := PanelContainer.new()
var _plate := PanelContainer.new()
var _work_words := BoxContainer.new()
var _work_row := BoxContainer.new()
var _mood := 0
var _heart_on := false
var _do := PanelContainer.new()
var _note := Control.new()
var _note_box := VBoxContainer.new()
var _note_line := LineEdit.new()
var _note_list := VBoxContainer.new()
var _note_head := Label.new()
var _progress := [0, 0]
var _mine := true
var _hint_tween: Tween
var _photo_tween: Tween
var _opened_at := 0


func _ready() -> void:
	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	_vignette.material = ShaderMaterial.new()
	_vignette.material.shader = preload("res://shaders/vignette.gdshader")
	_vignette.set_anchors_preset(Control.PRESET_FULL_RECT)
	_vignette.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(_vignette)
	root.add_child(bubbles)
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
	var plate := _plate
	plate.add_theme_stylebox_override("panel", _box(Color(0.05, 0.05, 0.05, 0.62), 16, 8))
	plate.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	plate.mouse_filter = Control.MOUSE_FILTER_IGNORE
	plate.add_child(head)
	var top := HBoxContainer.new()
	top.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top.add_theme_constant_override("separation", 8)
	top.add_child(plate)
	var between := Control.new()
	between.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	between.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top.add_child(between)
	_tools.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_tools.add_theme_constant_override("separation", 8)
	_tools.add_child(_button("halls", "전시장 바꾸기"))
	_tools.add_child(_button("account", "로그인"))
	_tools.add_child(_button("leave", "나가기"))
	for it: Array in [["list", _draw_list, "작품 목록과 가격 (P)"], ["shoot", _draw_camera, "사진 찍기 (C)"], ["light", _draw_light, "조명 바꾸기 (L)"], ["effects", _draw_effects, "빛 효과 (F)"], ["sound", _draw_sound, ""]]:
		var b := _button(it[0], "")
		b.custom_minimum_size = Vector2(46, 46)
		b.draw.connect(it[1])
		b.tooltip_text = it[2]
		_tools.add_child(b)
	_sound = _buttons.sound
	for b: Button in _tools.get_children():
		b.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		b.size_flags_horizontal = Control.SIZE_SHRINK_END
	top.add_child(_tools)
	col.add_child(top)
	var left := VBoxContainer.new()
	left.mouse_filter = Control.MOUSE_FILTER_IGNORE
	left.add_theme_constant_override("separation", 8)
	left.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	top.remove_child(plate)
	top.add_child(left)
	top.move_child(left, 0)
	left.add_child(plate)
	left.add_child(map)
	_hint_box.add_theme_stylebox_override("panel", _box(Color(0.05, 0.05, 0.05, 0.72), 14, 9))
	_hint_box.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_hint_box.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_hint_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_text(_hint, 15, false)
	_hint_box.add_child(_hint)
	_hint_box.modulate.a = 0.0
	root.add_child(_hint_box)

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
	row.add_theme_constant_override("separation", 8)
	_text(_work_title, 17, true)
	_work_title.add_theme_color_override("font_color", Color(0.07, 0.07, 0.07))
	_work_title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	_work_title.custom_minimum_size.x = 60
	_text(_work_price, 15, false)
	_work_price.add_theme_color_override("font_color", Color(0.25, 0.25, 0.25))
	_work_words.add_theme_constant_override("separation", 0)
	_work_words.alignment = BoxContainer.ALIGNMENT_CENTER
	_work_words.add_child(_work_title)
	_work_words.add_child(_work_price)
	_work_row.add_theme_constant_override("separation", 8)
	_work_row.add_child(_work_words)
	_work_row.add_child(row)
	row.alignment = BoxContainer.ALIGNMENT_END
	var heart := _button("heart", "")
	heart.custom_minimum_size = Vector2(46, 46)
	heart.tooltip_text = "좋아요 (H)"
	heart.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	heart.draw.connect(func() -> void:
		var side := 24.0 if not heart.button_pressed else 20.0
		var at := Rect2(heart.size / 2.0 - Vector2.ONE * side / 2.0, Vector2.ONE * side)
		heart.draw_texture_rect(Room.heart(), at, false, Color.WHITE if _heart_on else Color(0, 0, 0, 0.34)))
	row.add_child(heart)
	row.add_child(_button("info", "정보"))
	_buttons.info.tooltip_text = "가격, 크기, 인스타그램 (I)"
	row.add_child(_button("note", "한마디"))
	for b in ["heart", "info", "note"]:
		_soften(_buttons[b], 0 if b == "heart" else 14)
	row.add_child(_button("open", "크게 보기", true))
	_work.add_child(_work_row)
	foot.add_child(_work)
	_do.add_theme_stylebox_override("panel", StyleBoxEmpty.new())
	_do.size_flags_vertical = Control.SIZE_SHRINK_END
	_do.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_do.visible = false
	var act := _button("act", "")
	_whiten(act)
	var acts := HBoxContainer.new()
	acts.add_theme_constant_override("separation", 8)
	acts.add_child(_button("push", "가벽 밀기"))
	_whiten(_buttons.push)
	acts.add_child(act)
	_do.add_child(acts)
	foot.add_child(_do)
	for bar: HFlowContainer in [_walk_bar, _edit_bar]:
		bar.add_theme_constant_override("h_separation", 8)
		bar.add_theme_constant_override("v_separation", 8)
		bar.alignment = FlowContainer.ALIGNMENT_END
		bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
		bar.size_flags_vertical = Control.SIZE_SHRINK_END
		foot.add_child(bar)
	_walk_bar.add_child(_button("view", "내 눈으로 보기"))
	_walk_bar.add_child(_button("edit", "전시 꾸미기"))
	for b: Array in [["photo", "사진 바꾸기"], ["hang", "액자 걸기"], ["rotate", "돌리기"], ["remove", "빼기"], ["undo", "되돌리기"], ["floor", "바닥 바꾸기"], ["import", "사진 넣기"], ["add", "가벽 놓기"]]:
		_edit_bar.add_child(_button(b[0], b[1]))
	_edit_bar.add_child(_button("done", "다 했어요", true, "edit"))
	_edit_bar.visible = false
	_quiet.add_theme_constant_override("separation", 2)
	_quiet.alignment = BoxContainer.ALIGNMENT_END
	_quiet.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_quiet.size_flags_horizontal = Control.SIZE_EXPAND | Control.SIZE_SHRINK_END
	_quiet.size_flags_vertical = Control.SIZE_SHRINK_END
	_quiet.size_flags_stretch_ratio = 0.01
	for it: Array in [["about", "작품 정보 (I)"], ["next", "다음 작품 (N)"], ["menu", "메뉴 (Tab)"]]:
		_quiet.add_child(_faint(it[0], it[1]))
	foot.add_child(_quiet)
	finder.build(func(text: String, strong: bool) -> Button: return _button("finder-" + text, text, strong, "none"))
	root.add_child(finder)
	for panel: SidePanel in [card, account, effects]:
		panel.build(func(text: String, strong: bool) -> Button:
			var b := _button("card-" + text, text, strong, "none")
			if not strong:
				_soften(b)
			return b, _bold, _box(Color(0.98, 0.98, 0.97), 20, 18))
		root.add_child(panel)
		panel.visibility_changed.connect(func() -> void: _foot.visible = not (card.visible or account.visible or effects.visible))
	_build_halls(root)
	_build_note(root)
	_build_photo(root)
	_dark.color = Color(0.03, 0.03, 0.03)
	_dark.set_anchors_preset(Control.PRESET_FULL_RECT)
	_dark.modulate.a = 0.0
	_dark.visible = false
	root.add_child(_dark)
	get_window().size_changed.connect(_fit)
	_fit()
	_arrange()


## 사진을 볼 때도 남는 작은 단추 — 바탕 없이 옅은 그림만, 마우스를 올리면 또렷해진다
func _faint(id: String, tip: String, shape := "") -> Button:
	shape = shape if shape else id
	var b := _button(id, "")
	b.custom_minimum_size = Vector2(46, 46)
	b.accessibility_name = tip # 말풍선은 띄우지 않는다 — 마우스를 얹어 둔 채 사진을 볼 때가 많다
	b.add_theme_stylebox_override("normal", StyleBoxEmpty.new())
	b.add_theme_stylebox_override("hover", StyleBoxEmpty.new()) # 얹으면 선만 밝아진다
	b.add_theme_stylebox_override("pressed", _box(Color(0.05, 0.05, 0.05, 0.6), 0, 0))
	b.draw.connect(func() -> void: _mark(b, id, shape))
	return b


func _mark(b: Button, id: String, shape: String) -> void:
	var on := b.is_hovered() or (id == "menu" and menu) or (id == "about" and about) or (id == "photo-about" and _photo_words.visible)
	for shade in [true, false]: # 밝은 벽 앞에서도 보이게 옅은 그늘을 먼저
		var c := b.size / 2.0 + (Vector2(0, 1) if shade else Vector2.ZERO)
		var ink := Color(0, 0, 0, 0.45) if shade else Color(1, 1, 1, 1.0 if on else 0.62)
		var w := 3.4 if shade else 1.8
		var mark := "x" if id == "menu" and menu else shape
		match mark:
			"about":
				b.draw_arc(c, 9.5, 0.0, TAU, 40, ink, w, true)
				b.draw_line(c + Vector2(0, -0.8), c + Vector2(0, 4.6), ink, w, true)
				b.draw_circle(c + Vector2(0, -4.2), w * 0.6, ink)
			"next":
				b.draw_polyline([c + Vector2(-3.5, -8), c + Vector2(4.5, 0), c + Vector2(-3.5, 8)], ink, w, true)
			"x":
				b.draw_line(c - Vector2(7, 7), c + Vector2(7, 7), ink, w, true)
				b.draw_line(c - Vector2(7, -7), c + Vector2(7, -7), ink, w, true)
			"menu":
				for y: float in [-6.0, 0.0, 6.0]:
					b.draw_line(c + Vector2(-9, y), c + Vector2(9, y), ink, w, true)


## 지금 보여야 할 것만 남긴다. 메뉴도 정보도 펼치지 않았으면 화면에는 사진과 옅은 단추뿐이다
func _arrange() -> void:
	var tools := menu or _editing
	_reveal(_plate, tools)
	_reveal(map, menu and not _editing)
	_reveal(_tools, tools)
	_reveal(_walk_bar, menu and not _editing)
	_reveal(_work, about and _near and not _editing)
	_quiet.visible = not _editing
	_buttons.about.visible = _near
	for id in ["about", "menu"]:
		_buttons[id].queue_redraw()
	var ask := menu or about or not _near # 작품을 보는 동안에는 권하지 않는다
	_buttons.push.visible = _push_on and ask
	_buttons.act.visible = _act_on and ask
	_reveal(_do, (_push_on or _act_on) and ask and not _editing)


func _reveal(c: Control, on: bool) -> void:
	if on and not c.visible:
		c.modulate.a = 0.0
		create_tween().tween_property(c, "modulate:a", 1.0, 0.16)
	c.visible = on


func set_menu(on: bool) -> void:
	menu = on
	about = about and not on
	_arrange()
	_place_hint()


func set_about(on: bool) -> void:
	about = on
	menu = menu and not on
	_arrange()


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
	_hall_row.vertical = tall
	_tools.vertical = tall
	_work_row.vertical = tall
	_work_words.vertical = not tall
	card.fit(tall)
	account.fit(tall)
	effects.fit(tall)
	map.fit(112.0 if tall or base.y < 500 else 176.0)
	_do.size_flags_horizontal = Control.SIZE_SHRINK_CENTER if tall else Control.SIZE_SHRINK_BEGIN
	_note_box.custom_minimum_size.x = 350 if tall else 440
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
	return _flat_box(color, x, y)


static func _flat_box(color: Color, x: int, y: int) -> StyleBoxFlat:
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
	var bg := Color(0.07, 0.07, 0.07, 0.95) if strong else Color(0.13, 0.13, 0.135, 0.74)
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


## 단추를 누르고 있는 중인가(가벽을 계속 민다)
func held(id: String) -> bool:
	return _buttons[id].is_visible_in_tree() and _buttons[id].button_pressed


## 화면을 덮는 창이 떠 있어 걷지 않는 때
func busy() -> bool:
	return photo_open() or halls_open() or note_open() or card.visible or account.visible or effects.visible


func set_progress(done: int, all: int) -> void:
	_progress = [done, all]
	_sub.text = "작품 %d점 가운데 %d점 봤어요" % [all, done] if done < all or all == 0 else "작품 %d점을 모두 봤어요" % all


func set_mood(mood: int) -> void:
	_mood = mood
	_buttons.light.queue_redraw()


func set_shooting(on: bool) -> void:
	_edge.visible = not on
	if on:
		show_hint("")
		finder.open()
	else:
		finder.visible = false


func show_act(text: String, wall_behind: bool) -> void:
	_push_on = wall_behind
	_act_on = text != ""
	_arrange()
	if text:
		_buttons.act.text = text if DisplayServer.is_touchscreen_available() or _foot.vertical else text + "  E"
	_do.reset_size()


## 흰 판 위의 옅은 단추
func _soften(b: Button, pad := 16) -> void:
	for k: Array in [["normal", 0.07], ["hover", 0.13], ["pressed", 0.20]]:
		b.add_theme_stylebox_override(k[0], _box(Color(0, 0, 0, k[1]), pad, 8))
	for c in ["font_color", "font_hover_color", "font_pressed_color", "font_hover_pressed_color"]:
		b.add_theme_color_override(c, Color(0.07, 0.07, 0.07))


## 지금 가장 눌러 볼 만한 단추는 희게
func _whiten(b: Button) -> void:
	for k: Array in [["normal", 0.98], ["hover", 1.0], ["pressed", 0.86]]:
		b.add_theme_stylebox_override(k[0], _box(Color(k[1], k[1], k[1] - 0.01), 20, 8))
	for c in ["font_color", "font_hover_color", "font_pressed_color", "font_hover_pressed_color"]:
		b.add_theme_color_override(c, Color(0.07, 0.07, 0.07))


func set_title(hall: String, owner_name: String) -> void:
	_title.text = "%s 전시" % owner_name if owner_name else hall
	if owner_name:
		_title.text += ", " + hall


## 다른 작가의 전시장을 볼 때는 내 전시장·내 사진 단추를 치운다
func set_mine(on: bool, web := false) -> void:
	_mine = on
	_buttons.leave.visible = web
	_buttons.halls.visible = on
	_buttons.account.visible = on
	_buttons.note.visible = on


func set_account(on: bool) -> void:
	_buttons.account.text = "서버 저장" if on else "로그인"


func set_muted(on: bool) -> void:
	_sound.set_meta("muted", on)
	_sound.tooltip_text = "소리 켜기 (M)" if on else "소리 끄기 (M)"
	_sound.queue_redraw()


func _draw_sound() -> void:
	var c := _sound.size / 2.0
	var white := Color.WHITE
	_sound.draw_colored_polygon(PackedVector2Array([c + Vector2(-10, -4), c + Vector2(-5, -4), c + Vector2(1, -9), c + Vector2(1, 9), c + Vector2(-5, 4), c + Vector2(-10, 4)]), white)
	if _sound.get_meta("muted", false):
		_sound.draw_line(c + Vector2(5, -4), c + Vector2(12, 4), white, 2.0, true)
		_sound.draw_line(c + Vector2(12, -4), c + Vector2(5, 4), white, 2.0, true)
	else:
		_sound.draw_arc(c + Vector2(1, 0), 6.0, -0.9, 0.9, 12, white, 2.0, true)
		_sound.draw_arc(c + Vector2(1, 0), 10.5, -0.9, 0.9, 16, white, 2.0, true)


func _draw_list() -> void:
	var b: Button = _buttons.list
	var c := b.size / 2.0
	for k in 3:
		var y := (k - 1) * 7.0
		b.draw_circle(c + Vector2(-9, y), 1.8, Color.WHITE, true, -1.0, true)
		b.draw_line(c + Vector2(-4, y), c + Vector2(11, y), Color.WHITE, 2.0, true)


func _draw_camera() -> void:
	var b: Button = _buttons.shoot
	var c := b.size / 2.0 + Vector2(0, 1)
	var line := PackedVector2Array([Vector2(-11, -6), Vector2(-5, -6), Vector2(-3, -9), Vector2(3, -9), Vector2(5, -6), Vector2(11, -6), Vector2(11, 8), Vector2(-11, 8), Vector2(-11, -6)])
	for i in line.size():
		line[i] += c
	b.draw_polyline(line, Color.WHITE, 2.0, true)
	b.draw_arc(c + Vector2(0, 1), 4.6, 0, TAU, 24, Color.WHITE, 2.0, true)


## 해 · 지는 해 · 스폿 조명
func _draw_light() -> void:
	var b: Button = _buttons.light
	var c := b.size / 2.0
	if _mood == 2:
		b.draw_colored_polygon(PackedVector2Array([c + Vector2(-3, -10), c + Vector2(3, -10), c + Vector2(5, -5), c + Vector2(-5, -5)]), Color.WHITE)
		b.draw_colored_polygon(PackedVector2Array([c + Vector2(-4, -3), c + Vector2(4, -3), c + Vector2(10, 10), c + Vector2(-10, 10)]), Color(1, 0.87, 0.60, 0.85))
		return
	if _mood == 1:
		c.y += 4
		b.draw_line(c + Vector2(-11, 1), c + Vector2(11, 1), Color.WHITE, 2.0, true)
		b.draw_arc(c, 5.5, PI, TAU, 20, Color.WHITE, 2.0, true)
	else:
		b.draw_circle(c, 5.0, Color.WHITE, true, -1.0, true)
	for k in 8:
		var d := Vector2.from_angle(k * TAU / 8)
		if _mood == 0 or d.y < 0.1 and absf(d.x) < 0.99:
			b.draw_line(c + d * 8.5, c + d * 11.5, Color.WHITE, 2.0, true)


## 큰 반짝임 하나와 작은 반짝임 하나
func _draw_effects() -> void:
	var b: Button = _buttons.effects
	for k: Array in [[Vector2(-3, 2), 9.0], [Vector2(8, -7), 4.5]]:
		var star := PackedVector2Array()
		for i in 8:
			star.append(b.size / 2.0 + k[0] + Vector2.UP.rotated(i * TAU / 8) * (k[1] if i % 2 == 0 else k[1] * 0.30))
		b.draw_colored_polygon(star, Color.WHITE)


func set_vignette(amount: float) -> void:
	_vignette.visible = amount > 0.004
	_vignette.material.set_shader_parameter("amount", amount)


## 잠깐 어두워진 사이에 바꾼다
func blink(change: Callable) -> void:
	_dark.visible = true
	var t := create_tween()
	t.tween_property(_dark, "modulate:a", 1.0, 0.25)
	t.tween_interval(0.05)
	t.tween_callback(change)
	t.tween_interval(0.10)
	t.tween_property(_dark, "modulate:a", 0.0, 0.45)
	t.tween_callback(func() -> void: _dark.visible = false)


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
	_place_hint()
	_hint_tween.tween_property(_hint_box, "modulate:a", 1.0, 0.15)
	_hint_tween.tween_interval(6.0)
	_hint_tween.tween_property(_hint_box, "modulate:a", 0.0, 0.4)


# 위쪽 단추 줄이 나와 있으면 그 아래로 — 휴대폰에서는 글이 두 줄이고 단추가 세로로 선다
func _place_hint() -> void:
	_hint_box.offset_top = (86 if menu and not _editing else 30) if not _foot.vertical else (184 if _editing else (400 if menu else 76))
	_hint_box.reset_size()


func toast(text: String) -> void:
	show_hint(text)


func show_work(title: String, on: bool, heart := false, notes: Array = [], price := "") -> void:
	_near = on
	_arrange()
	_work_title.text = title
	_work_title.custom_minimum_size.x = clampf(_bold.get_string_size(title, HORIZONTAL_ALIGNMENT_LEFT, -1, 17).x + 4.0, 60.0, 60.0 if _foot.vertical else 240.0)
	_work_price.text = price
	_work_price.visible = price != ""
	_heart_on = heart
	_buttons.heart.queue_redraw()
	_buttons.note.text = "한마디 %d" % notes.size() if notes else "한마디"
	if not _foot.vertical:
		_work.reset_size()


func set_edit(on: bool, part: bool, frame: bool, left: int, can_undo: bool) -> void:
	_editing = on
	_arrange()
	_edit_bar.visible = on
	_strip.visible = false
	for b in ["list", "shoot", "light", "effects"]:
		_buttons[b].visible = not on
	_buttons.account.visible = _mine and not on
	_buttons.photo.visible = frame
	_buttons.rotate.visible = part
	_buttons.hang.visible = part
	_buttons.remove.visible = part or frame
	_buttons.remove.text = "액자 떼기" if frame else "가벽 빼기"
	_buttons.undo.disabled = not can_undo
	_buttons.floor.visible = not (part or frame)
	_buttons["import"].visible = _mine and not (part or frame)
	_buttons.add.visible = not (part or frame)
	_buttons.add.disabled = left <= 0
	_buttons.add.text = "가벽 놓기 (%d개 남음)" % left


func choosing() -> bool:
	return _strip.visible


## 늦게 온 사진을 고르는 줄에 채운다
func fill_photo(id: int, tex: Texture2D) -> void:
	if _thumbs.has(id):
		_thumbs[id].texture_normal = tex


func choose_photo(list: Array, more_photos := false) -> void:
	_thumbs = {}
	for c in _strip_row.get_children():
		c.queue_free()
	if _mine:
		var more := _button("more", "+ 사진 넣기", false, "import")
		more.custom_minimum_size = Vector2(124, 108)
		_strip_row.add_child(more)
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
		_thumbs[it[0]] = b
	if more_photos:
		var next := _button("shelf", "사진 더 보기")
		next.custom_minimum_size = Vector2(124, 108)
		_strip_row.add_child(next)
	_strip.visible = true


# ── 전시장 고르기 ─────────────────────────────────────────

func _build_halls(root: Control) -> void:
	_halls.set_anchors_preset(Control.PRESET_FULL_RECT)
	_halls.visible = false
	root.add_child(_halls)
	var dark := ColorRect.new()
	dark.color = Color(0.03, 0.03, 0.03, 0.88)
	dark.set_anchors_preset(Control.PRESET_FULL_RECT)
	dark.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_halls.add_child(dark)
	var mid := CenterContainer.new()
	mid.set_anchors_preset(Control.PRESET_FULL_RECT)
	mid.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_halls.add_child(mid)
	var col := VBoxContainer.new()
	col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	col.add_theme_constant_override("separation", 18)
	mid.add_child(col)
	var head := Label.new()
	_text(head, 24, true)
	head.text = "어느 전시장으로 갈까요?"
	col.add_child(head)
	_hall_row.add_theme_constant_override("separation", 14)
	_hall_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	col.add_child(_hall_row)
	_halls.gui_input.connect(func(e: InputEvent) -> void:
		var up: bool = (e is InputEventMouseButton and e.button_index == MOUSE_BUTTON_LEFT and not e.pressed) \
			or (e is InputEventScreenTouch and not e.pressed)
		if up and Time.get_ticks_msec() - _opened_at > 350:
			close_halls())


func halls_open() -> bool:
	return _halls.visible


func close_halls() -> void:
	_halls.visible = false


func open_halls(layouts: Array[Dictionary], here: String) -> void:
	for c in _hall_row.get_children():
		c.queue_free()
	var tall := _foot.vertical
	for l in layouts:
		var hall: Dictionary = Hall.HALLS[l.room]
		var card := Button.new()
		card.name = l.room
		card.focus_mode = Control.FOCUS_NONE
		card.custom_minimum_size = Vector2(366, 232) if tall else Vector2(340, 400)
		for k: Array in [["normal", 0.98], ["hover", 1.0], ["pressed", 0.90]]:
			card.add_theme_stylebox_override(k[0], _box(Color(k[1], k[1], k[1] - 0.01), 0, 0))
		var pad := MarginContainer.new()
		pad.set_anchors_preset(Control.PRESET_FULL_RECT)
		pad.mouse_filter = Control.MOUSE_FILTER_IGNORE
		for side in ["margin_left", "margin_top", "margin_right", "margin_bottom"]:
			pad.add_theme_constant_override(side, 16)
		card.add_child(pad)
		var body := BoxContainer.new()
		body.vertical = not tall
		body.mouse_filter = Control.MOUSE_FILTER_IGNORE
		body.add_theme_constant_override("separation", 16)
		pad.add_child(body)
		var plan := FloorPlan.new()
		plan.layout = l
		plan.mouse_filter = Control.MOUSE_FILTER_IGNORE
		plan.custom_minimum_size = Vector2(168, 196) if tall else Vector2(304, 240)
		body.add_child(plan)
		var words := VBoxContainer.new()
		words.mouse_filter = Control.MOUSE_FILTER_IGNORE
		words.alignment = BoxContainer.ALIGNMENT_CENTER if tall else BoxContainer.ALIGNMENT_BEGIN
		words.add_theme_constant_override("separation", 2)
		body.add_child(words)
		var mine := 0
		for f: Dictionary in l.frames:
			mine += 1 if f.photoId != 0 else 0
		for t: Array in [[hall.label, 20, true, 0.07], ["%s, %d㎡" % [hall.size, hall.area], 15, false, 0.30],
			["작품 %d점" % l.frames.size() + (", 내 사진 %d장" % mine if mine else ""), 15, false, 0.30],
			["가벽 %d/%d개" % [l.partitions.size(), hall.partitions], 15, false, 0.30],
			["지금 여기" if l.room == here else "들어가기", 15, true, 0.07]]:
			var w := Label.new()
			_text(w, t[1], t[2])
			w.text = t[0]
			w.add_theme_color_override("font_color", Color(t[3], t[3], t[3]))
			w.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			w.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			words.add_child(w)
		words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		card.pressed.connect(func() -> void:
			close_halls()
			hall_chosen.emit(l.room))
		_hall_row.add_child(card)
	_opened_at = Time.get_ticks_msec()
	_halls.visible = true


# ── 한마디 붙이기 ─────────────────────────────────────────

func _build_note(root: Control) -> void:
	_note.set_anchors_preset(Control.PRESET_FULL_RECT)
	_note.visible = false
	root.add_child(_note)
	var dark := ColorRect.new()
	dark.color = Color(0.03, 0.03, 0.03, 0.55)
	dark.set_anchors_preset(Control.PRESET_FULL_RECT)
	dark.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_note.add_child(dark)
	var mid := CenterContainer.new() # 휴대폰 자판에 가리지 않게 위쪽에
	mid.set_anchors_preset(Control.PRESET_FULL_RECT)
	mid.anchor_bottom = 0.62
	mid.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_note.add_child(mid)
	var card := PanelContainer.new()
	card.add_theme_stylebox_override("panel", _box(Color(0.98, 0.98, 0.97), 20, 18))
	mid.add_child(card)
	_note_box.add_theme_constant_override("separation", 12)
	card.add_child(_note_box)
	_text(_note_head, 18, true)
	_note_head.add_theme_color_override("font_color", Color(0.07, 0.07, 0.07))
	_note_head.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	_note_box.add_child(_note_head)
	_note_list.add_theme_constant_override("separation", 6)
	_note_box.add_child(_note_list)
	_note_line.max_length = Store.NOTE_LONG
	_note_line.placeholder_text = "이 작품에 한마디 (40자까지)"
	paper_line(_note_line)
	_note_line.text_submitted.connect(func(_t: String) -> void: _stick())
	_note_box.add_child(_note_line)
	var row := HBoxContainer.new()
	row.alignment = BoxContainer.ALIGNMENT_END
	row.add_theme_constant_override("separation", 8)
	var close := _button("note-close", "닫기", false, "none")
	close.pressed.connect(close_note)
	row.add_child(close)
	var stick := _button("stick", "벽에 붙이기", true, "none")
	stick.pressed.connect(_stick)
	row.add_child(stick)
	_note_box.add_child(row)


## 흰 판 위의 글 쓰는 칸
static func paper_line(e: LineEdit) -> void:
	e.custom_minimum_size.y = 46
	e.add_theme_font_size_override("font_size", 16)
	e.add_theme_color_override("font_color", Color(0.07, 0.07, 0.07))
	e.add_theme_color_override("font_placeholder_color", Color(0.38, 0.38, 0.38))
	e.add_theme_color_override("caret_color", Color(0.07, 0.07, 0.07))
	e.add_theme_stylebox_override("normal", _flat_box(Color(0.92, 0.92, 0.91), 12, 8))
	var ring := _flat_box(Color(0, 0, 0, 0), 12, 8)
	ring.draw_center = false
	ring.border_color = Color(0.07, 0.07, 0.07)
	ring.set_border_width_all(2)
	e.add_theme_stylebox_override("focus", ring)


func note_open() -> bool:
	return _note.visible


func close_note() -> void:
	_note.visible = false
	_note_line.release_focus()


func open_note(title: String, notes: Array) -> void:
	_note_head.text = title
	for c in _note_list.get_children():
		c.queue_free()
	for k in notes.size():
		var row := HBoxContainer.new()
		var words := Label.new()
		_text(words, 15, false)
		words.text = notes[k]
		words.add_theme_color_override("font_color", Color(0.20, 0.20, 0.20))
		words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		words.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		row.add_child(words)
		var off := _button("note-off%d" % k, "떼기", false, "none")
		off.pressed.connect(func() -> void:
			close_note()
			note_removed.emit(k))
		row.add_child(off)
		_note_list.add_child(row)
	var full := notes.size() >= Store.MAX_NOTES
	_note_line.visible = not full
	_buttons.stick.visible = not full
	_note_line.text = ""
	_note.visible = true
	if not full:
		_note_line.grab_focus()


func _stick() -> void:
	var text := _note_line.text
	close_note()
	note_added.emit(text)


# ── 원본 크게 보기 ────────────────────────────────────────

func _build_photo(root: Control) -> void:
	_photo.set_anchors_preset(Control.PRESET_FULL_RECT)
	_photo.visible = false
	root.add_child(_photo)
	var dark := ColorRect.new()
	dark.color = Color(0.03, 0.03, 0.03, 1.0)
	dark.set_anchors_preset(Control.PRESET_FULL_RECT)
	dark.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_photo.add_child(dark)
	_picture.set_anchors_preset(Control.PRESET_FULL_RECT)
	_picture.offset_left = 20
	_picture.offset_top = 20
	_picture.offset_right = -20
	_picture.offset_bottom = -20
	_picture.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_picture.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_picture.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	_picture.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_photo.add_child(_picture)
	# 큰 사진 위에도 아무것도 얹지 않는다. 제목은 i를 눌렀을 때만
	_photo_words.add_theme_stylebox_override("panel", _box(Color(0.05, 0.05, 0.05, 0.72), 16, 9))
	_photo_words.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_photo_words.grow_vertical = Control.GROW_DIRECTION_BEGIN
	_photo_words.position = Vector2(24, -24)
	_photo_words.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_photo.add_child(_photo_words)
	var words := VBoxContainer.new()
	words.mouse_filter = Control.MOUSE_FILTER_IGNORE
	words.add_theme_constant_override("separation", 0)
	_text(_caption, 19, true)
	_text(_by, 15, false)
	_by.modulate.a = 0.7
	words.add_child(_caption)
	words.add_child(_by)
	_photo_words.add_child(words)
	_text(_busy, 14, false)
	_busy.text = "원본을 불러오는 중…"
	_busy.modulate.a = 0.55
	_busy.visible = false
	_busy.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_busy.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_busy.offset_top = -52
	_photo.add_child(_busy)
	var name_ := _faint("photo-about", "작품 이름 (I)", "about")
	name_.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT, Control.PRESET_MODE_MINSIZE, 20)
	name_.pressed.connect(name_photo)
	_photo.add_child(name_)
	var close := _faint("close", "닫기 (Esc)", "x")
	close.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT, Control.PRESET_MODE_MINSIZE, 20)
	close.pressed.connect(close_photo)
	_photo.add_child(close)
	_photo.gui_input.connect(func(e: InputEvent) -> void:
		var up: bool = (e is InputEventMouseButton and e.button_index == MOUSE_BUTTON_LEFT and not e.pressed) \
			or (e is InputEventScreenTouch and not e.pressed)
		if up and Time.get_ticks_msec() - _opened_at > 350: # 여는 손가락이 바로 닫지 않게
			close_photo())


func name_photo() -> void:
	_reveal(_photo_words, not _photo_words.visible)
	# 짧은 제목은 글자만큼, 긴 제목은 화면 안에서 줄을 바꾼다
	var room_ := _photo.size.x - 160.0
	var long := _caption.get_theme_font("font").get_string_size(_caption.text, HORIZONTAL_ALIGNMENT_LEFT, -1, 19).x > room_
	_caption.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART if long else TextServer.AUTOWRAP_OFF
	_caption.custom_minimum_size.x = room_ if long else 0.0
	_photo_words.reset_size()
	_photo_words.position.y = _photo.size.y - _photo_words.size.y - 24.0


func photo_open() -> bool:
	return _photo.visible


func open_photo(tex: Texture2D, title: String, by: String) -> void:
	set_menu(false)
	_picture.texture = tex
	_caption.text = title
	_by.text = by
	_by.visible = by != ""
	_busy.visible = false
	_photo_words.visible = false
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
