class_name Field
extends Node2D
## 벽 화면. 알갱이 자리와 상태를 그래픽카드의 작은 그림 두 장에 적어 두고 매 프레임 고친다.
## 그림은 자기 자신을 읽으면서 쓸 수 없어서 복사본을 하나씩 둔다.

const STEPS := [360, 270, 200]   ## 알갱이 줄 수. 컴퓨터가 버거우면 아래로 내려간다
const MOST := 1280

var grid := Vector2i(480, 270)
var wall := Vector2(1280, 720)
var aspect := 16.0 / 9.0
var gain := 1.0
var _pages := {}          ## move·life와 복사본
var _mats := {}
var _paper := ColorRect.new()
var _grains := MeshInstance2D.new()
var _rects: Array[Rect2] = [Rect2(0, 0, 1, 1), Rect2(0, 0, 1, 1)]
var _clock := 0.0
var rows := 360


func _ready() -> void:
	_mats.wall = _material("wall")
	_mats.grains = _material("grains")
	_paper.material = _mats.wall
	_paper.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_grains.material = _mats.grains
	add_child(_paper)
	add_child(_grains)
	RenderingServer.canvas_item_set_custom_rect(_grains.get_canvas_item(), true, Rect2(-1e5, -1e5, 2e5, 2e5))
	for name: String in ["move", "life", "move_copy", "life_copy"]:
		var v := SubViewport.new()
		v.disable_3d = true
		v.use_hdr_2d = true
		v.transparent_bg = true
		v.render_target_update_mode = SubViewport.UPDATE_ALWAYS
		var r := ColorRect.new()
		r.material = _material("copy" if name.ends_with("copy") else name)
		v.add_child(r)
		add_child(v)
		_pages[name] = v
		_mats[name] = r.material
	_link("move", "prev", "move_copy")
	_link("move", "life", "life_copy")
	_link("life", "prev", "life_copy")
	_link("life", "motion", "move_copy")
	_link("move_copy", "from", "move")
	_link("life_copy", "from", "life")
	for m: String in ["wall", "grains"]:
		_link(m, "motion", "move")
		_link(m, "life", "life")
	var black := Image.create(1, 1, false, Image.FORMAT_RGB8)
	for slot in 2:
		put(slot, black, Rect2(0, 0, 1, 1))


func _material(name: String) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/%s.gdshader" % name)
	return m


func _link(to: String, uniform_name: String, page: String) -> void:
	_mats[to].set_shader_parameter(uniform_name, _pages[page].get_texture())


func fit(size: Vector2) -> void:
	wall = size
	aspect = size.x / size.y
	var cols := clampi(roundi(rows * aspect), 64, MOST)
	var new_grid := Vector2i(cols, rows if cols < MOST else maxi(48, roundi(MOST / aspect)))
	if new_grid != grid or _grains.mesh == null:
		grid = new_grid
		_grains.mesh = _dots(grid)
		for v: SubViewport in _pages.values():
			v.size = grid
			v.get_child(0).size = Vector2(grid)
	_paper.size = size
	_grains.position = Vector2.ZERO
	for m: String in ["wall", "grains", "move", "life"]:
		_mats[m].set_shader_parameter("aspect", aspect)
	for m: String in ["wall", "grains"]:
		_mats[m].set_shader_parameter("grid", Vector2(grid))
	_mats.grains.set_shader_parameter("size", size)


func _dots(g: Vector2i) -> ArrayMesh:
	var n := g.x * g.y
	var at := PackedVector2Array(); at.resize(n * 4)
	var home := PackedVector2Array(); home.resize(n * 4)
	var index := PackedInt32Array(); index.resize(n * 6)
	var corners := [Vector2(-1, -1), Vector2(1, -1), Vector2(1, 1), Vector2(-1, 1)]
	var order := [0, 1, 2, 0, 2, 3]
	for i in n:
		var uv := Vector2((i % g.x + 0.5) / g.x, (i / g.x + 0.5) / g.y)
		for c in 4:
			at[i * 4 + c] = corners[c]
			home[i * 4 + c] = uv
		for k in 6:
			index[i * 6 + k] = i * 4 + order[k]
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = at
	a[Mesh.ARRAY_TEX_UV] = home
	a[Mesh.ARRAY_INDEX] = index
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return m


## 번지는 빛과 비네트를 켜고 끈다. 둘 다 사진이 멈추면 저절로 사라진다
func glow(bloom: bool, edge: bool) -> void:
	for m: String in ["wall", "grains"]:
		_mats[m].set_shader_parameter("fx_bloom", 1.0 if bloom else 0.0)
		_mats[m].set_shader_parameter("fx_edge", 1.0 if edge else 0.0)


func put(slot: int, img: Image, rect: Rect2) -> void:
	var t := ImageTexture.create_from_image(img)
	for m: String in ["wall", "grains"]:
		_mats[m].set_shader_parameter("photo%d" % slot, t)
	frame(slot, rect)


## 같은 사진을 놓을 자리만 바꾼다
func frame(slot: int, rect: Rect2) -> void:
	_rects[slot] = rect
	for m: String in ["wall", "grains"]:
		_mats[m].set_shader_parameter("rect%d" % slot, Vector4(rect.position.x, rect.position.y, rect.size.x, rect.size.y))


## 화면 밖에 있을 때 그림 그리기를 쉰다
func rest(on: bool) -> void:
	for v: SubViewport in _pages.values():
		v.render_target_update_mode = SubViewport.UPDATE_DISABLED if on else SubViewport.UPDATE_ALWAYS


func tick(dt: float, hands: Array, mood: Mood) -> void:
	_clock += dt
	var where := PackedVector4Array(); where.resize(16)
	var push := PackedVector4Array(); push.resize(16)
	for i in hands.size():
		var h: Dictionary = hands[i]
		where[i] = Vector4(h.pos.x, h.pos.y, h.r, h.w * clampf(h.vel.length() * 1.2, 0.0, 1.0))
		push[i] = Vector4(h.vel.x, h.vel.y, 0, 0)
	var people := PackedVector4Array(); people.resize(8)
	for i in mood.people.size():
		people[i] = Vector4(mood.people[i].x, mood.people[i].y, 0, 0)
	var front := Vector4(mood.front.x, mood.front.y, mood.front.z, 0)
	for m: String in ["move", "life"]:
		var s: ShaderMaterial = _mats[m]
		s.set_shader_parameter("hands", where)
		s.set_shader_parameter("pushes", push)
		s.set_shader_parameter("count", hands.size())
		s.set_shader_parameter("front", front)
		s.set_shader_parameter("dt", dt)
	_mats.life.set_shader_parameter("people", people)
	_mats.life.set_shader_parameter("crowd", mood.people.size())
	_mats.life.set_shader_parameter("goal", mood.goal)
	_mats.life.set_shader_parameter("locked", 1.0 if mood.locked() else 0.0)
	var ease := smoothstep(0.0, 1.0, mood.calm)
	for m: String in ["move", "life", "wall", "grains"]:
		_mats[m].set_shader_parameter("calm", ease)
	for m: String in ["wall", "grains", "move"]:
		_mats[m].set_shader_parameter("clock", _clock)
	for m: String in ["wall", "grains"]:
		_mats[m].set_shader_parameter("gain", gain)
