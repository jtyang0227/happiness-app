class_name WorkCard
extends Control
## 작품 정보 — 옆에 뜨는 판. 작품 한 점(가격·크기·설명·인스타그램), 고치기, 작품 목록과 가격을 번갈아 보여 준다.

signal saved(work: Dictionary, artist: Dictionary)
signal walk(i: int)
signal link(instagram: String)
signal ask(work: Dictionary)

const INK := Color(0.07, 0.07, 0.07)
const SOFT := Color(0.32, 0.32, 0.32)
const LONG := {"title": 40, "price": 11, "size": 30, "about": 120, "name": 20, "instagram": 80}
const SAY := {
	"title": ["제목", "무제"], "price": ["가격(원)", "비워 두면 가격을 보여 주지 않아요"], "size": ["크기", "예: 50×70cm"],
	"about": ["설명", "언제 어디서 찍었나요?"], "name": ["작가 이름", "전시에 보일 이름"], "instagram": ["인스타그램", "@아이디"],
}

var _panel := PanelContainer.new()
var _scroll := ScrollContainer.new()
var _box := VBoxContainer.new()
var _foot := HFlowContainer.new()   ## 닫기·저장 — 글이 길어도 늘 보인다
var _fields := {}             ## 이름 → LineEdit
var _sold := CheckBox.new()
var _wrong := Label.new()
var _make: Callable           ## 화면의 다른 단추와 같은 모양(글자, 진하게)
var _bold: Font
var _tall := false
var _work := {}
var _artist := {}
var _mine := false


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


## 가격 글자 — 0이면 빈 글자
static func won(price: int) -> String:
	if price <= 0:
		return ""
	var s := str(price)
	var out := ""
	for i in s.length():
		if i and (s.length() - i) % 3 == 0:
			out += ","
		out += s[i]
	return out + "원"


## 인스타그램 아이디만 남긴다(@·주소 붙여넣기). 쓸 수 없는 글자면 null
static func handle(raw: String) -> Variant:
	var s := raw.strip_edges()
	var url := s.contains("://")
	for head in ["https://", "http://", "www."]:
		s = s.trim_prefix(head)
	if url and not s.begins_with("instagram.com/"):
		return null
	s = s.trim_prefix("instagram.com/").trim_prefix("@")
	s = s.get_slice("?", 0).get_slice("/", 0)
	if s == "":
		return ""
	return s if RegEx.create_from_string("^[A-Za-z0-9._]{1,30}$").search(s) else null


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
		if c != _sold:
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


# ── 작품 한 점 ─────────────────────────────────────────────

## work {i, title, price, sold, size, about}, artist {name, instagram}
func open_work(work: Dictionary, artist: Dictionary, mine: bool) -> void:
	_work = work
	_artist = artist
	_mine = mine
	_start()
	_box.add_child(_line(work.title if work.title else "무제", 22, true))
	if artist.name:
		_box.add_child(_line(artist.name, 16, false, SOFT))
	if work.price or work.sold:
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 10)
		var price := _line(won(work.price) if work.price else "판매된 작품이에요", 26 if work.price else 18, true, SOFT if work.sold else INK)
		price.size_flags_horizontal = Control.SIZE_FILL
		price.autowrap_mode = TextServer.AUTOWRAP_OFF
		row.add_child(price)
		if work.sold and work.price:
			row.add_child(_badge("판매됨"))
		_box.add_child(row)
	elif mine:
		_box.add_child(_line("아직 가격을 적지 않았어요.", 16, false, SOFT))
	if work.size:
		_box.add_child(_line("크기  " + work.size, 16, false, SOFT))
	if work.about:
		_box.add_child(_line(work.about, 16))
	if artist.instagram:
		var insta := _do("인스타그램  @%s" % artist.instagram, false, func() -> void: link.emit(artist.instagram))
		insta.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		_box.add_child(insta)
		if work.price and not work.sold and not mine:
			_box.add_child(_do("이 작품 구매 문의하기", true, func() -> void: ask.emit(work)))
	elif mine:
		_box.add_child(_line("인스타그램을 적으면 관람객이 여기서 열어 볼 수 있어요.", 15, false, SOFT))
	var last: Array[Button] = [_do("닫기", false, close)]
	if mine:
		last.append(_do("정보 고치기", true, _edit))
	_row(last)
	_show()


func _badge(text: String) -> PanelContainer:
	var p := PanelContainer.new()
	var s := StyleBoxFlat.new()
	s.bg_color = Color(0.78, 0.14, 0.18)
	s.set_corner_radius_all(4)
	s.content_margin_left = 8
	s.content_margin_right = 8
	s.content_margin_top = 3
	s.content_margin_bottom = 3
	p.add_theme_stylebox_override("panel", s)
	p.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var l := _line(text, 14, true, Color.WHITE)
	l.autowrap_mode = TextServer.AUTOWRAP_OFF
	p.add_child(l)
	return p


# ── 고치기(내 전시에서만) ─────────────────────────────────

func _edit() -> void:
	_start()
	_box.add_child(_line("작품 정보 고치기", 20, true))
	for k in ["title", "price", "size", "about"]:
		_field(k, (str(_work.price) if _work.price else "") if k == "price" else _work[k])
	_sold.text = "판매된 작품이에요"
	_sold.button_pressed = _work.sold
	_sold.focus_mode = Control.FOCUS_NONE
	_sold.custom_minimum_size.y = 44
	_sold.add_theme_font_size_override("font_size", 16)
	for c in ["font_color", "font_hover_color", "font_pressed_color", "font_hover_pressed_color"]:
		_sold.add_theme_color_override(c, INK)
	for c in ["checkbox_checked_color", "checkbox_unchecked_color"]:
		_sold.add_theme_color_override(c, INK)
	_box.add_child(_sold)
	_box.add_child(_line("작가 (모든 작품에 같이 보여요)", 16, true))
	for k in ["name", "instagram"]:
		_field(k, _artist[k])
	_row([_do("취소", false, func() -> void: open_work(_work, _artist, _mine)), _do("저장", true, _save)] as Array[Button])
	_show()
	if not _tall: # 휴대폰은 칸을 눌렀을 때 자판이 뜨게
		_fields.price.grab_focus()


func _field(k: String, text: String) -> void:
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 3)
	col.add_child(_line(SAY[k][0], 14, false, SOFT))
	var e := LineEdit.new()
	e.max_length = LONG[k]
	e.placeholder_text = SAY[k][1]
	GalleryUi.paper_line(e)
	if k == "price":
		e.virtual_keyboard_type = LineEdit.KEYBOARD_TYPE_NUMBER
		e.text_changed.connect(func(t: String) -> void: # 숫자만, 세 자리마다 쉼표
			e.text = _comma(t)
			e.caret_column = e.text.length())
	e.text = _comma(text) if k == "price" else text
	if k == "instagram":
		e.text_changed.connect(func(_t: String) -> void:
			_wrong.visible = false
			_place.call_deferred())
	e.text_submitted.connect(func(_t: String) -> void: _save())
	e.focus_entered.connect(func() -> void: _scroll.ensure_control_visible.call_deferred(e))
	col.add_child(e)
	_box.add_child(col)
	_fields[k] = e


static func price_of(text: String) -> int:
	var digits := ""
	for c in text:
		if c >= "0" and c <= "9":
			digits += c
	return int(digits.left(9))


static func _comma(text: String) -> String:
	return won(price_of(text)).trim_suffix("원")


func _save() -> void:
	var at: Variant = handle(_fields.instagram.text)
	if at == null:
		_wrong.text = "인스타그램 아이디는 영문, 숫자, 점, 밑줄만 쓸 수 있어요."
		_wrong.visible = true
		_fields.instagram.grab_focus()
		_place.call_deferred()
		_scroll.ensure_control_visible.call_deferred(_fields.instagram)
		return
	_work = _work.duplicate()
	for k in ["title", "size", "about"]:
		_work[k] = _fields[k].text.strip_edges()
	_work.price = price_of(_fields.price.text)
	_work.sold = _sold.button_pressed
	_artist = {"name": _fields.name.text.strip_edges(), "instagram": at}
	saved.emit(_work, _artist)
	open_work(_work, _artist, _mine)


# ── 작품 목록과 가격 ──────────────────────────────────────

func open_list(title: String, works: Array[Dictionary], artist: Dictionary, near: int) -> void:
	_start()
	_box.add_child(_line(title, 20, true))
	if artist.instagram:
		_box.add_child(_do("인스타그램  @%s" % artist.instagram, false, func() -> void: link.emit(artist.instagram)))
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 4)
	for w in works:
		var b := Button.new()
		b.focus_mode = Control.FOCUS_NONE
		b.custom_minimum_size.y = 48
		for k: Array in [["normal", 0.12 if w.i == near else 0.04], ["hover", 0.12], ["pressed", 0.20]]:
			var s := StyleBoxFlat.new()
			s.bg_color = Color(0, 0, 0, k[1])
			s.set_corner_radius_all(6)
			b.add_theme_stylebox_override(k[0], s)
		var row := HBoxContainer.new()
		row.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		row.offset_left = 12
		row.offset_right = -12
		row.mouse_filter = Control.MOUSE_FILTER_IGNORE
		row.add_theme_constant_override("separation", 10)
		b.add_child(row)
		var name := _line("%d  %s" % [w.no, w.title if w.title else "무제"], 16)
		name.autowrap_mode = TextServer.AUTOWRAP_OFF
		name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		name.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		row.add_child(name)
		if w.price and not w.sold:
			var p := _line(won(w.price), 16, true)
			p.autowrap_mode = TextServer.AUTOWRAP_OFF
			p.size_flags_horizontal = Control.SIZE_SHRINK_END
			p.size_flags_vertical = Control.SIZE_SHRINK_CENTER
			row.add_child(p)
		if w.sold:
			row.add_child(_badge("판매됨"))
		b.pressed.connect(func() -> void:
			close()
			walk.emit(w.i))
		b.set_meta("work", w.i)
		col.add_child(b)
	_box.add_child(col)
	_row([_do("닫기", false, close)] as Array[Button])
	_show()
