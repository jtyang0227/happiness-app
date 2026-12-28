class_name Piece
extends Node2D
## 벽에 거는 작품 하나. 모래(Field)·수면(Pond)·비단(Silk)이 모두 여기서 나온다.
## 약속: 사진 두 칸을 번갈아 쓰고, 사람이 손을 멈추면(calm 1) 어느 작품이든 사진 원본과 똑같은 화면이 된다.
## 그래서 그 순간에는 작품을 바꿔 걸어도 보는 사람은 모른다.

const KINDS := ["sand", "pond", "silk"]

var steps: Array = []            ## 계산 촘촘함. 컴퓨터가 버거우면 아래로 내려간다
var rows := 0
var pace := 1.0                  ## 다음 사진이 번지는 빠르기
var wall := Vector2(1280, 720)
var aspect := 16.0 / 9.0
var gain := 1.0
var _pages := {}                 ## 이름 → 매 프레임 다시 그리는 작은 그림(SubViewport)
var _mats := {}
var _rects: Array[Rect2] = [Rect2(0, 0, 1, 1), Rect2(0, 0, 1, 1)]
var _clock := 0.0


static func make(kind: String) -> Piece:
	var p: Piece
	match kind:
		"pond": p = Pond.new()
		"silk": p = Silk.new()
		_: p = Field.new()
	return p


func _material(name: String) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/%s.gdshader" % name)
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
	_pages[name].size = size
	_pages[name].get_child(0).size = Vector2(size)


func _link(to: String, uniform_name: String, page: String) -> void:
	_mats[to].set_shader_parameter(uniform_name, _pages[page].get_texture())


func _tell(names: Array, key: String, value: Variant) -> void:
	for m: String in names:
		_mats[m].set_shader_parameter(key, value)


## 사진을 직접 읽는 셰이더 이름들
func _seers() -> Array:
	return []


func _black() -> void:
	var black := Image.create(1, 1, false, Image.FORMAT_RGB8)
	for slot in 2:
		put(slot, black, Rect2(0, 0, 1, 1))


func fit(size: Vector2) -> void:
	wall = size
	aspect = size.x / size.y


## 번지는 빛과 비네트를 켜고 끈다. 둘 다 사진이 멈추면 저절로 사라진다
func glow(bloom: bool, edge: bool) -> void:
	_tell(_seers(), "fx_bloom", 1.0 if bloom else 0.0)
	_tell(_seers(), "fx_edge", 1.0 if edge else 0.0)


func put(slot: int, img: Image, rect: Rect2) -> void:
	_tell(_seers(), "photo%d" % slot, ImageTexture.create_from_image(img))
	frame(slot, rect)


## 같은 사진을 놓을 자리만 바꾼다
func frame(slot: int, rect: Rect2) -> void:
	_rects[slot] = rect
	_tell(_seers(), "rect%d" % slot, Vector4(rect.position.x, rect.position.y, rect.size.x, rect.size.y))


## 화면 밖에 있을 때 그림 그리기를 쉰다
func rest(on: bool) -> void:
	for v: SubViewport in _pages.values():
		v.render_target_update_mode = SubViewport.UPDATE_DISABLED if on else SubViewport.UPDATE_ALWAYS


func tick(dt: float, _hands: Array, _mood: Mood) -> void:
	_clock += dt


## 손 16개를 셰이더가 읽는 모양으로: x, y, 크기, 세기(rub이면 빠르기만큼)
static func pack_hands(hands: Array, rub := true) -> Array:
	var where := PackedVector4Array(); where.resize(16)
	var push := PackedVector4Array(); push.resize(16)
	for i in mini(hands.size(), 16):
		var h: Dictionary = hands[i]
		where[i] = Vector4(h.pos.x, h.pos.y, h.r, h.w * (clampf(h.vel.length() * 1.2, 0.0, 1.0) if rub else 1.0))
		push[i] = Vector4(h.vel.x, h.vel.y, 0, 0)
	return [where, push]


static func pack_people(mood: Mood) -> PackedVector4Array:
	var people := PackedVector4Array(); people.resize(8)
	for i in mini(mood.people.size(), 8):
		people[i] = Vector4(mood.people[i].x, mood.people[i].y, 0, 0)
	return people
