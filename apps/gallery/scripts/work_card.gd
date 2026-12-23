class_name WorkCard
extends SidePanel
## 작품 정보 — 작품 한 점(가격·크기·설명·인스타그램), 고치기, 작품 목록과 가격을 번갈아 보여 준다.

signal saved(work: Dictionary, artist: Dictionary)
signal walk(i: int)
signal link(instagram: String)
signal ask(work: Dictionary)

const LONG := {"title": 40, "price": 11, "size": 30, "about": 120, "name": 20, "instagram": 80}
const SAY := {
	"title": ["제목", "무제"], "price": ["가격(원)", "비워 두면 가격을 보여 주지 않아요"], "size": ["크기", "예: 50×70cm"],
	"about": ["설명", "언제 어디서 찍었나요?"], "name": ["작가 이름", "전시에 보일 이름"], "instagram": ["인스타그램", "@아이디"],
}

var _sold: CheckBox
var _work := {}
var _artist := {}
var _mine := false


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
	_sold = CheckBox.new()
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
	var e := _entry(k, SAY[k][0], SAY[k][1], LONG[k])
	if k == "price":
		e.virtual_keyboard_type = LineEdit.KEYBOARD_TYPE_NUMBER
		e.text_changed.connect(func(t: String) -> void: # 숫자만, 세 자리마다 쉼표
			e.text = _comma(t)
			e.caret_column = e.text.length())
	e.text = _comma(text) if k == "price" else text
	if k == "instagram":
		e.text_changed.connect(func(_t: String) -> void: _say_wrong(""))
	e.text_submitted.connect(func(_t: String) -> void: _save())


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
		_say_wrong("인스타그램 아이디는 영문, 숫자, 점, 밑줄만 쓸 수 있어요.", _fields.instagram)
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
