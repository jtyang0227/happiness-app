class_name Field
extends Piece
## 모래 — 사진이 빛 알갱이로 흩어진다. 알갱이 자리와 상태를 그래픽카드의 작은 그림 두 장에 적어 두고 매 프레임 고친다.
## 그림은 자기 자신을 읽으면서 쓸 수 없어서 복사본을 하나씩 둔다.

const MOST := 1280

var grid := Vector2i(480, 270)
var _grains := MeshInstance2D.new()


func _init() -> void:
	steps = [360, 270, 200]
	rows = 360


func _seers() -> Array:
	return ["wall", "grains", "last"]


func _ready() -> void:
	_hang_live("wall")
	_mats.grains = _material("grains")
	_grains.material = _mats.grains
	add_child(_grains)
	RenderingServer.canvas_item_set_custom_rect(_grains.get_canvas_item(), true, Rect2(-1e5, -1e5, 2e5, 2e5))
	for name: String in ["move", "life", "move_copy", "life_copy"]:
		_page(name, "copy" if name.ends_with("copy") else name)
	_link("move", "prev", "move_copy")
	_link("move", "life", "life_copy")
	_link("life", "prev", "life_copy")
	_link("life", "motion", "move_copy")
	_link("move_copy", "from", "move")
	_link("life_copy", "from", "life")
	for m: String in ["wall", "grains"]:
		_link(m, "motion", "move")
		_link(m, "life", "life")
	_black()


func _run() -> void:
	super()
	_grains.visible = _calc # 쉬는 동안에는 모두 제자리에 있다


func fit(size: Vector2) -> void:
	super(size)
	var cols := clampi(roundi(rows * aspect), 64, MOST)
	var new_grid := Vector2i(cols, rows if cols < MOST else maxi(48, roundi(MOST / aspect)))
	if new_grid != grid or _grains.mesh == null:
		grid = new_grid
		_grains.mesh = _dots(grid)
		for page: String in _pages:
			_size_page(page, grid)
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


func tick(dt: float, hands: Array, mood: Mood) -> void:
	super(dt, hands, mood)
	var at := pack_hands(hands)
	var front := Vector4(mood.front.x, mood.front.y, mood.front.z, 0)
	for m: String in ["move", "life"]:
		var s: ShaderMaterial = _mats[m]
		s.set_shader_parameter("hands", at[0])
		s.set_shader_parameter("pushes", at[1])
		s.set_shader_parameter("count", hands.size())
		s.set_shader_parameter("front", front)
		s.set_shader_parameter("dt", dt)
	_mats.life.set_shader_parameter("people", pack_people(mood))
	_mats.life.set_shader_parameter("crowd", mood.people.size())
	_mats.life.set_shader_parameter("goal", mood.goal)
	_mats.life.set_shader_parameter("locked", 1.0 if mood.locked() else 0.0)
	_mats.life.set_shader_parameter("hush", smoothstep(0.4, 2.4, mood.quiet) if mood.present() else 0.0)
	var ease := smoothstep(0.0, 1.0, mood.calm)
	for m: String in ["move", "life", "wall", "grains"]:
		_mats[m].set_shader_parameter("calm", ease)
	for m: String in ["wall", "grains", "move"]:
		_mats[m].set_shader_parameter("clock", _clock)
	for m: String in ["wall", "grains"]:
		_mats[m].set_shader_parameter("gain", gain)
