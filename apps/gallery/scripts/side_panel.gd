class_name SidePanel
extends Control
## 옆에 뜨는 흰 판 — PC는 오른쪽, 휴대폰은 아래. 작품 정보(work_card.gd)와 로그인·서버 저장(account_card.gd)이 같이 쓴다.

const INK := Color(0.07, 0.07, 0.07)
const SOFT := Color(0.32, 0.32, 0.32)

var _panel := PanelContainer.new()
var _scroll := ScrollContainer.new()
var _box := VBoxContainer.new()
var _foot := HFlowContainer.new()   ## 닫기·저장 — 글이 길어도 늘 보인다
var _fields := {}             ## 이름 → LineEdit
var _wrong := Label.new()
var _make: Callable           ## 화면의 다른 단추와 같은 모양(글자, 진하게)
var _bold: Font
var _tall := false


func build(make: Callable, bold: Font, plain: StyleBox) -> void:
	_make = make
	_bold = bold
	set_anchors_preset(Control.PRESET_FULL_RECT)
	visible = false
	var out := func(e: InputEvent) -> void: # 판 바깥을 누르면 닫는다. 쓰던 글이 있으면 그대로 둔다
		var up: bool = (e is InputEventMouseButton and e.button_index == MOUSE_BUTTON_LEFT and not e.pressed) \
			or (e is InputEventScreenTouch and not e.pressed)
		if up and _fields.is_empty():
			close()
	gui_input.connect(out)
	_panel.add_theme_stylebox_override("panel", plain)
	add_child(_panel)
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 14)
	_panel.add_child(col)
	_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	col.add_child(_scroll)
	_wrong.add_theme_font_size_override("font_size", 15)
	_wrong.add_theme_color_override("font_color", Color(0.72, 0.10, 0.14))
	_wrong.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_wrong.minimum_size_changed.connect(func() -> void: _place.call_deferred())
	col.add_child(_wrong)
	_foot.add_theme_constant_override("h_separation", 8)
	_foot.add_theme_constant_override("v_separation", 8)
	_foot.alignment = FlowContainer.ALIGNMENT_END
	col.add_child(_foot)
	_box.minimum_size_changed.connect(func() -> void: _place.call_deferred()) # 줄바꿈된 글의 높이는 놓은 뒤에 정해진다
	_box.add_theme_constant_override("separation", 12)
	_scroll.add_child(_box)
	resized.connect(_place)


func fit(tall: bool) -> void:
	_tall = tall
	_place()


## PC는 오른쪽 옆에, 휴대폰은 아래에(글을 쓸 때는 자판에 가리지 않게 위에)
func _place() -> void:
	if not visible:
		return
	var wide := size.x - 24.0 if _tall else 400.0
	var pad := _panel.get_theme_stylebox("panel").get_minimum_size()
	var full := _box.get_combined_minimum_size().y + _foot.get_combined_minimum_size().y + 14.0 + pad.y
	if _wrong.visible:
		full += _wrong.get_combined_minimum_size().y + 14.0
	var high := minf(full, size.y * 0.66 if _tall else size.y - 48.0)
	_box.custom_minimum_size.x = wide - pad.x - (16.0 if full > high else 0.0) # 넘치면 스크롤 막대 자리
	_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO if full > high else ScrollContainer.SCROLL_MODE_SHOW_NEVER
	_panel.size = Vector2(wide, high)
	if _tall:
		_panel.position = Vector2(12, 12 if _fields else size.y - high - 12)
	else:
		_panel.position = Vector2(size.x - wide - 24, (size.y - high) / 2.0)


func close() -> void:
	visible = false
	var on := get_viewport().gui_get_focus_owner()
	if on:
		on.release_focus()


func _start() -> void:
	for c in _box.get_children():
		_box.remove_child(c)
		c.queue_free()
	_fields.clear()
	_wrong.visible = false
	for b in _foot.get_children():
		_foot.remove_child(b)
		b.queue_free()
	_scroll.scroll_vertical = 0


func _show() -> void:
	visible = true
	_place()


func _line(text: String, size_: int, bold := false, color := INK) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size_)
	l.add_theme_color_override("font_color", color)
	if bold:
		l.add_theme_font_override("font", _bold)
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l


func _row(buttons: Array[Button]) -> void:
	for b in buttons:
		_foot.add_child(b)


func _do(text: String, strong: bool, what: Callable) -> Button:
	var b: Button = _make.call(text, strong)
	b.pressed.connect(what)
	return b


## 이름이 붙은 글 칸
func _entry(k: String, name_: String, hint: String, long: int) -> LineEdit:
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 3)
	col.add_child(_line(name_, 14, false, SOFT))
	var e := LineEdit.new()
	e.max_length = long
	e.placeholder_text = hint
	GalleryUi.paper_line(e)
	e.focus_entered.connect(func() -> void: _scroll.ensure_control_visible.call_deferred(e))
	col.add_child(e)
	_box.add_child(col)
	_fields[k] = e
	return e


## 잘못된 점을 단추 위에 알린다. 칸을 주면 그 칸으로 간다
func _say_wrong(text: String, at: LineEdit = null) -> void:
	_wrong.text = text
	_wrong.visible = text != ""
	if at:
		at.grab_focus()
		_scroll.ensure_control_visible.call_deferred(at)
	_place.call_deferred()
