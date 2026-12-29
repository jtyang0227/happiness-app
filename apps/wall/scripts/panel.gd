class_name Desk
extends CanvasLayer
## 운영자 메뉴. 관객이 보는 벽에는 아무 글자도 띄우지 않고 H를 눌렀을 때만 연다.

signal pressed(what: String)
signal volume_changed(v: float)

const PAPER := Color("f4f2ee")
const INK := Color("1d1c1a")
const SOFT := Color("6d6a64")
const LINE := Color("d9d5cc")
const DIGITS := "1234567890-=["     ## 작품마다 눌러서 바꿔 거는 글쇠(main.gd의 KEYS와 같은 차례)
const WORKS := {
	"prints": "낱장 — 작은 사진 천여 장이 날아올랐다가 모여요",
	"blocks": "조각 — 나무 조각이 솟아 구르며 사진이 바뀌어요",
	"kaleido": "만화경 — 손 밑의 한 조각이 거울에 끝없이 비쳐요",
	"sand": "모래 — 사진이 빛 알갱이로 흩어져요",
	"pond": "수면 — 물에 뜬 사진을 저어요",
	"silk": "비단 — 걸린 비단을 젖혀요",
	"pane": "유리창 — 닦으면 보이고 멈추면 개요",
	"scales": "비늘 — 반짝이는 비늘을 쓸어 뒤집어요",
	"ink": "먹 — 한지에 큰 붓으로 먹을 번지게 해요",
	"strings": "현 — 사진이 걸린 줄을 훑어 울려요",
	"oil": "유화 — 젖은 물감을 밀어 그려요",
	"wings": "나비 — 앉아 있던 나비 떼가 날아올라요",
	"darkroom": "암실 — 손이 지나간 자리에 사진이 현상돼요",
}

var _box := PanelContainer.new()
var _rows := VBoxContainer.new()
var _marks := {}
var _notes := {}
var _slider := HSlider.new()


func _ready() -> void:
	layer = 10
	visible = false
	var back := StyleBoxFlat.new()
	back.bg_color = PAPER
	back.set_content_margin_all(24)
	_box.add_theme_stylebox_override("panel", back)
	_box.set_anchors_preset(Control.PRESET_LEFT_WIDE)
	_box.custom_minimum_size = Vector2(368, 0)
	add_child(_box)
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_box.add_child(scroll)
	_rows.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_rows.add_theme_constant_override("separation", 8)
	var inset := MarginContainer.new() # 밀대가 단추를 덮지 않게
	inset.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	inset.add_theme_constant_override("margin_right", 18)
	scroll.add_child(inset)
	inset.add_child(_rows)
	_text("벽 운영 메뉴", 22, INK)
	_text("관객에게는 보이지 않아요. H를 누르면 닫혀요.", 14, SOFT)
	_head("작품")
	for i in Piece.KINDS.size():
		_toggle(Piece.KINDS[i], "%s (%s)" % [WORKS[Piece.KINDS[i]], DIGITS[i]])
	_toggle("tour", "사진 석 장마다 다음 작품으로")
	_head("사진")
	_note("photos")
	_button("files", "사진 고르기")
	_button("folder", "사진 폴더 고르기")
	_button("base", "기본 그림으로 돌리기")
	_button("next", "다음 사진 (스페이스)")
	_head("관객을 읽는 방법")
	_text("마우스와 손가락은 늘 켜져 있어요.", 14, SOFT)
	_toggle("camera", "카메라로 손짓 읽기")
	_note("camera")
	_toggle("mirror", "카메라 좌우 뒤집기")
	_toggle("tuio", "벽 센서 신호 받기 (TUIO)")
	_note("tuio")
	_toggle("tuio_flip", "센서 좌우 뒤집기")
	_toggle("marks", "읽은 자리 보기 (D)")
	_head("화면과 소리")
	_toggle("full", "전체 화면 (F)")
	_toggle("bloom", "번지는 빛 — 흩어질 때 둘레가 빛나요")
	_toggle("edge", "비네트 — 만질 때 가장자리가 어두워져요")
	_slider.min_value = 0.0
	_slider.max_value = 1.0
	_slider.step = 0.05
	_slider.custom_minimum_size = Vector2(0, 32)
	_slider.tooltip_text = "소리 크기"
	_slider.value_changed.connect(func(v: float) -> void: volume_changed.emit(v))
	_text("소리 크기", 15, INK)
	_rows.add_child(_slider)
	_head("오늘 관객")
	_note("today")
	_button("records", "기록 폴더 열기")
	_head("")
	_button("quit", "프로그램 끄기")


func set_volume(v: float) -> void:
	_slider.set_value_no_signal(v)


func note(what: String, text: String) -> void:
	_notes[what].text = text
	_notes[what].visible = text != ""


func mark(what: String, on: bool) -> void:
	_marks[what].set_pressed_no_signal(on)


func toggle() -> void:
	visible = not visible


func _text(t: String, size: int, color: Color) -> Label:
	var l := Label.new()
	l.text = t
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	_rows.add_child(l)
	return l


func _head(t: String) -> void:
	var gap := HSeparator.new()
	var s := StyleBoxLine.new()
	s.color = LINE
	gap.add_theme_stylebox_override("separator", s)
	gap.add_theme_constant_override("separation", 20)
	_rows.add_child(gap)
	if t != "":
		_text(t, 17, INK)


func _note(what: String) -> void:
	_notes[what] = _text("", 14, SOFT)
	_notes[what].visible = false


func _button(what: String, t: String) -> void:
	var b := Button.new()
	b.text = t
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	_dress(b)
	b.pressed.connect(func() -> void: pressed.emit(what))
	_rows.add_child(b)


func _toggle(what: String, t: String) -> void:
	var b := CheckButton.new()
	b.text = t
	_dress(b)
	b.toggled.connect(func(_on: bool) -> void: pressed.emit(what))
	_rows.add_child(b)
	_marks[what] = b


func _dress(b: BaseButton) -> void:
	b.custom_minimum_size = Vector2(0, 44)
	b.add_theme_font_size_override("font_size", 15)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color", "font_hover_pressed_color", "font_focus_color"]:
		b.add_theme_color_override(state, INK)
	for pair: Array in [["normal", Color.WHITE], ["hover", Color("ebe7df")], ["pressed", Color("ddd8cd")], ["hover_pressed", Color("ebe7df")]]:
		var s := StyleBoxFlat.new()
		s.bg_color = pair[1]
		s.border_color = LINE
		s.set_border_width_all(1)
		s.set_corner_radius_all(4)
		s.content_margin_left = 14
		s.content_margin_right = 14
		b.add_theme_stylebox_override(pair[0], s)
	if b is CheckButton:
		b.add_theme_stylebox_override("pressed", b.get_theme_stylebox("normal"))
		b.add_theme_stylebox_override("hover_pressed", b.get_theme_stylebox("hover"))
		for icon: String in ["checked", "unchecked"]:
			b.add_theme_icon_override(icon, _switch(icon == "checked"))
	var ring := StyleBoxFlat.new()
	ring.draw_center = false
	ring.border_color = INK
	ring.set_border_width_all(2)
	ring.set_corner_radius_all(4)
	b.add_theme_stylebox_override("focus", ring)


func _switch(on: bool) -> ImageTexture:
	var img := Image.create_empty(44, 24, false, Image.FORMAT_RGBA8)
	for y in 24:
		for x in 44:
			var p := Vector2(x + 0.5, y + 0.5)
			var edge := 12.0 - p.distance_to(Vector2(clampf(p.x, 12, 32), 12))
			var knob := 9.0 - p.distance_to(Vector2(32 if on else 12, 12))
			var c := (INK if on else Color("a9a49a")).lerp(Color.WHITE, clampf(knob, 0, 1))
			c.a = clampf(edge, 0, 1)
			img.set_pixel(x, y, c)
	return ImageTexture.create_from_image(img)
