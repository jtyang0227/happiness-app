class_name Piece
extends Node2D
## 벽에 거는 작품 하나. 낱장(Prints)·조각(Blocks)·모래(Field)·수면(Pond)·비단(Silk)·유리창(Pane)·비늘(Scales)·먹(Ink)·현(Strings)·유화(Oil)·나비(Wings)·암실(Darkroom)이 모두 여기서 나온다.
## 약속: 사진 두 칸을 번갈아 쓰고, 사람이 손을 멈추면(calm 1) 어느 작품이든 사진 원본과 똑같은 화면이 된다.
## 그래서 그 순간에는 작품을 바꿔 걸어도 보는 사람은 모른다.

const KINDS := ["prints", "blocks", "kaleido", "sand", "pond", "silk", "pane", "scales", "ink", "strings", "oil", "wings", "darkroom"]
const SOFTER: Array[float] = [1.0, 0.75, 0.55]  ## 버거운 기기에서 마지막 그림만 성기게 그리는 단계
const SHARP := 1440.0             ## 그림을 이보다 촘촘하게 그려 두지는 않는다(4K 벽)
const REST_AFTER := 3.0           ## 사진이 또렷해지고 이만큼 지나면 계산도 쉰다. 웹에서는 거의 늘 이 상태다

var steps: Array = []            ## 계산 촘촘함. 컴퓨터가 버거우면 아래로 내려간다
var rows := 0
var pace := 1.0                  ## 다음 사진이 번지는 빠르기
var share := Mood.TURN_AT        ## 벽을 이만큼 만지면 나머지는 저절로 번진다
var tall := false                ## 한 군데만 만져도 위아래가 함께 움직이는 작품(현)
var landing := 0.0               ## 다음 사진이 벽을 다 채운 뒤에도 이만큼은 아직 내려앉는 중이다
var notes := PackedVector2Array() ## 이번 프레임에 울린 음: 벽의 가로 자리(0~1), 세기(0~1)
var wall := Vector2(1280, 720)
var aspect := 16.0 / 9.0
var gain := 1.0
var _pages := {}                 ## 이름 → 작은 그림(SubViewport). 대부분 매 프레임 다시 그린다
var _mats := {}
var _photos: Array[Texture2D] = [null, null]
var _rects: Array[Rect2] = [Rect2(0, 0, 1, 1), Rect2(0, 0, 1, 1)]
var _clock := 0.0
var _paper := ColorRect.new()    ## 벽에 붙이는 마지막 그림
var _art: Array[String] = []     ## 마지막 그림을 미리 그려 두는 쪽들(비단·유리창). 사진이 또렷한 동안과 화면 밖에서는 쉰다
var _seldom: Array[String] = []  ## 사진이나 크기가 바뀔 때만 한 번 그리는 쪽들
var _live: ShaderMaterial        ## 벽에 붙인 그림이 계산까지 도맡는 작품(모래·수면)의 재질. 쉬는 동안에는 사진만 보여 주는 재질로 바꿔 끼운다
var _awake := true               ## 마지막 그림을 그리는 중
var _calc := true                ## 계산이 도는 중
var _off := false                ## 화면 밖이라 모두 쉰다
var _still := 0.0                ## 사진이 또렷해진 지 몇 초째
var firm := false                ## 그림의 크기가 곧 계산의 크기인 작품(먹·유화·현)
var softness := 0                ## SOFTER의 몇째 단계인가
var _blank := true               ## 계산이 처음으로 돌아가 첫 칸의 사진이 걸려 있다


## 처음부터 깨어 있는 벽(웹). 켜 두면 사람이 다가오기를 기다리며 어둡게 있지 않는다
static var lamp_on := false


static func make(kind: String) -> Piece:
	var p: Piece
	match kind:
		"prints": p = Prints.new()
		"blocks": p = Blocks.new()
		"kaleido": p = Kaleido.new()
		"pond": p = Pond.new()
		"silk": p = Silk.new()
		"pane": p = Pane.new()
		"scales": p = Scales.new()
		"ink": p = Ink.new()
		"strings": p = Strings.new()
		"oil": p = Oil.new()
		"wings": p = Wings.new()
		"darkroom": p = Darkroom.new()
		_: p = Field.new()
	return p


## 벽의 규칙에 이 작품의 몫을 알려 준다
func lead(mood: Mood) -> void:
	mood.pace = pace
	mood.share = share
	mood.tall = tall
	mood.landing = landing


func _material(name: String) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/%s.gdshader" % name)
	m.set_shader_parameter("lamp_on", 1.0 if lamp_on else 0.0)
	return m


## 계산을 적어 두는 그림 한 장. 만든 차례대로 그려지므로, 뒤에 만든 그림을 읽으면 한 프레임 전 것이 나온다
func _page(name: String, shader: String) -> void:
	var v := SubViewport.new()
	v.disable_3d = true
	v.use_hdr_2d = true
	v.transparent_bg = true
	v.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	var r := ColorRect.new()
	r.material = _material(shader)
	v.add_child(r)
	add_child(v)
	_pages[name] = v
	_mats[name] = r.material


func _size_page(name: String, size: Vector2i) -> void:
	if _pages[name].size != size: # 크기가 바뀐 그림은 지워진다
		_blank = true
		_still = 0.0
	_pages[name].size = size
	_pages[name].get_child(0).size = Vector2(size)


func _link(to: String, uniform_name: String, page: String) -> void:
	_mats[to].set_shader_parameter(uniform_name, _pages[page].get_texture())


func _tell(names: Array, key: String, value: Variant) -> void:
	for m: String in names:
		_mats[m].set_shader_parameter(key, value)


## 벽에 붙인 그림이 계산까지 도맡는 작품. 쉬는 동안에는 사진만 보여 준다
func _hang_live(name: String) -> void:
	_mats[name] = _material(name)
	_live = _mats[name]
	_mats.last = _material("last")
	_mats.last.set_shader_parameter("calm", 1.0)
	_paper.material = _live
	_paper.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_paper)


## 그려 둔 그림(art의 맨 뒤 쪽)을 번지는 빛과 함께 벽에 붙인다
func _hang(art: Array[String]) -> void:
	var drawn: String = art.back()
	_mats.last = _material("last")
	_paper.material = _mats.last
	_paper.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_paper)
	_page("halo", "halo")
	_mats.halo.set_shader_parameter("first", 1.0)
	_link("halo", "from", drawn)
	_page("halo2", "halo")
	_mats.halo2.set_shader_parameter("way", Vector2(0, 1))
	_link("halo2", "from", "halo")
	_link("last", "art", drawn)
	_link("last", "halo", "halo2")
	_art = art + (["halo", "halo2"] as Array[String])


## 그려 둘 그림의 크기. 컴퓨터가 버거우면 성기게 그린다
func _fit_art(size: Vector2) -> Vector2i:
	var fine := minf((1.0 if rows >= steps[0] else 0.75 if rows >= steps[1] else 0.5) * (1.0 if firm else SOFTER[softness]), SHARP / size.y)
	var dots := Vector2i((size * fine).ceil())
	for page in _art:
		_size_page(page, Vector2i((Vector2(dots) / 4.0).ceil()) if page.begins_with("halo") else dots)
	_tell(_mats.keys(), "dots", Vector2(dots))
	_paper.size = size
	return dots


## 마지막 그림만 한 단계 성기게 그린다. 계산은 그대로라 작품이 움직이는 중에 바꿔도 티가 나지 않는다. 더 못 하면 false
func soften() -> bool:
	if firm or _art.is_empty() or softness == SOFTER.size() - 1:
		return false
	var was := [_blank, _still]
	softness += 1
	_fit_art(_paper.size)
	_blank = was[0]
	_still = was[1]
	return true


## 지금 필요한 쪽만 그리게 한다
func _run() -> void:
	var seen := is_visible_in_tree()
	for page: String in _pages:
		if not page in _seldom:
			var on := (_awake and seen) if page in _art else _calc
			_pages[page].render_target_update_mode = SubViewport.UPDATE_ALWAYS if on and not _off else SubViewport.UPDATE_DISABLED
	if _live:
		_paper.material = _live if _calc else _mats.last


func _once(page: String) -> void:
	_pages[page].render_target_update_mode = SubViewport.UPDATE_ONCE


func _notification(what: int) -> void:
	if what == NOTIFICATION_VISIBILITY_CHANGED:
		_run()


## 사진을 직접 읽는 셰이더 이름들
func _seers() -> Array:
	return []


func _black() -> void:
	var black := Image.create_empty(1, 1, false, Image.FORMAT_RGB8)
	for slot in 2:
		put(slot, black, Rect2(0, 0, 1, 1))


func fit(size: Vector2) -> void:
	wall = size
	aspect = size.x / size.y


## 벽 크기나 촘촘함에 맞춘다. 계산이 지워지면 작품은 첫 칸의 사진부터 다시 보여 주므로, 걸려 있던 사진이 둘째 칸이었으면
## 두 칸을 맞바꾸고 참을 돌려준다. 부르는 쪽은 그때 제 사진 목록도 뒤집는다
func place(size: Vector2, mood: Mood) -> bool:
	fit(size)
	var cross := _blank and mood.goal < 0.5
	_blank = false
	if cross:
		mood.goal = 1.0
		_photos.reverse()
		_rects.reverse()
		for slot in 2:
			_show(slot, _photos[slot], _rects[slot])
	return cross


## 번지는 빛과 비네트를 켜고 끈다. 둘 다 사진이 멈추면 저절로 사라진다
func glow(bloom: bool, edge: bool) -> void:
	_tell(_seers(), "fx_bloom", 1.0 if bloom else 0.0)
	_tell(_seers(), "fx_edge", 1.0 if edge else 0.0)


func put(slot: int, img: Image, rect: Rect2) -> void:
	_show(slot, ImageTexture.create_from_image(img), rect)


func _show(slot: int, photo: Texture2D, rect: Rect2) -> void:
	_photos[slot] = photo
	_tell(_seers(), "photo%d" % slot, photo)
	frame(slot, rect)


## 바꿔 걸 때 앞 작품의 사진 두 장을 그대로 넘겨받는다(그래픽카드에 다시 올리지 않는다)
func take(old: Piece) -> void:
	for slot in 2:
		_show(slot, old._photos[slot], old._rects[slot])


## 같은 사진을 놓을 자리만 바꾼다
func frame(slot: int, rect: Rect2) -> void:
	_rects[slot] = rect
	_tell(_seers(), "rect%d" % slot, Vector4(rect.position.x, rect.position.y, rect.size.x, rect.size.y))


## 화면 밖에 있을 때 그림 그리기를 쉰다
func rest(on: bool) -> void:
	_off = on
	_run()


func tick(dt: float, _hands: Array, mood: Mood) -> void:
	_clock += dt
	_still = _still + dt if mood.calm >= 1.0 else 0.0
	var draw := mood.calm < 1.0
	var calc := _still < REST_AFTER
	if draw != _awake or calc != _calc:
		_awake = draw
		_calc = calc
		if _live:
			_mats.last.set_shader_parameter("goal", mood.goal)
		_run()
	_mats.last.set_shader_parameter("gain", gain)


## 손 16개를 셰이더가 읽는 모양으로: x, y, 크기, 세기(rub이면 빠르기만큼)
static func pack_hands(hands: Array, rub := true) -> Array:
	var where := PackedVector4Array(); where.resize(16)
	var push := PackedVector4Array(); push.resize(16)
	for i in mini(hands.size(), 16):
		var h: Dictionary = hands[i]
		where[i] = Vector4(h.pos.x, h.pos.y, h.r, h.w * (clampf(h.vel.length() * 1.2, 0.0, 1.0) if rub else 1.0))
		push[i] = Vector4(h.vel.x, h.vel.y, h.step.x, h.step.y)
	return [where, push]


static func pack_people(mood: Mood) -> PackedVector4Array:
	var people := PackedVector4Array(); people.resize(8)
	for i in mini(mood.people.size(), 8):
		people[i] = Vector4(mood.people[i].x, mood.people[i].y, 0, 0)
	return people
