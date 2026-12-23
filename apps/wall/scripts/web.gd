extends Node2D
## 해피니스 웹 첫 화면에 거는 벽. 화면(React)이 window.happyWall에 손 자리와 다음 사진을 놓아두면 여기서 읽는다.
## 글자·단추·소리는 없다. 손을 떼면 사진이 원본 그대로 또렷하다.

const STAY := 24.0       ## 아무도 만지지 않으면 이만큼 뒤에 다음 사진(초)
const HELLO := Vector2(1.4, 3.4)  ## 처음 한 번, 손이 지나간 것처럼 쓸어 보여 만질 수 있다는 걸 알린다

var hands := Hands.new()
var mood := Mood.new()
var field := Field.new()
var _page: JavaScriptObject
var _sizes := [Vector2.ZERO, Vector2.ZERO]
var _names := ["", ""]
var _hung := false       ## 첫 사진이 걸렸다
var _asleep := false
var _still := 0.0
var _age := 0.0
var _touched := false
var _slow := 0.0
var _warm := 0.0


func _ready() -> void:
	_page = JavaScriptBridge.get_interface("happyWall") if OS.has_feature("web") else null
	if _page == null:
		return
	field.rows = clampi(int(_page.rows), 120, 360)
	add_child(field)
	get_viewport().size_changed.connect(_fit)
	_fit()
	mood.turned.connect(func() -> void: _page.shown(_names[1 - int(mood.goal)]))


func _fit() -> void:
	var size := get_viewport_rect().size
	if size.x < 8 or size.y < 8:
		return
	field.fit(size)
	mood.aspect = field.aspect
	hands.aspect = field.aspect
	for slot in 2:
		if _sizes[slot].x > 0:
			field.frame(slot, Photos.place(_sizes[slot], field.wall, "cover", Vector2(0.5, 0.5)))


func _process(delta: float) -> void:
	if _page == null:
		return
	if _page.paused != _asleep:
		_asleep = _page.paused
		field.rest(_asleep)
		RenderingServer.render_loop_enabled = not _asleep
	if _asleep:
		return
	if _page.photo != null and not mood.ready:
		_hang(_page.photo)
	if not _hung:
		return
	var dt := minf(delta, 1.0 / 30.0)
	var on := []
	for part: String in str(_page.hands).split(";", false):
		var v := part.split(",")
		on.append(v[0])
		if v.size() == 4: # 넷째 값은 새로 움직였다는 표시
			hands.put(v[0], Vector2(v[1].to_float(), v[2].to_float()))
	_touched = _touched or not on.is_empty()
	_age += dt
	if not _touched and _age > HELLO.x and _age < HELLO.y:
		var t := (_age - HELLO.x) / (HELLO.y - HELLO.x)
		hands.put("hello", Vector2(lerpf(0.1, 0.72, ease(t, -1.8)), 0.62 - sin(t * PI) * 0.22))
		on.append("hello")
	hands.keep("", on)
	_page.hands = _page.hands.replace(",1;", ";")
	hands.tick(dt)
	var list := hands.list()
	# 첫 화면에서는 벽이 잠들지 않는다: 늘 누가 앞에 있는 것으로 친다
	mood.tick(dt, list, [{"id": "page", "x": field.aspect * 0.5, "near": 1.0}])
	field.tick(dt, list, mood)
	_still = _still + delta if mood.energy < 0.05 else 0.0
	if _still > STAY and mood.ready:
		_still = 0.0
		mood.spread(Vector2(randf_range(0.2, 0.8) * field.aspect, randf_range(0.2, 0.8)))
	_keep_up(delta)


func _hang(p: JavaScriptObject) -> void:
	var slot := int(mood.goal) if _hung else 0
	var raw := JavaScriptBridge.js_buffer_to_packed_byte_array(p.data)
	var size := Vector2i(int(p.w), int(p.h))
	var id := str(p.id)
	_page.photo = null
	if raw.size() != size.x * size.y * 4:
		_page.want()
		return
	var img := Image.create_from_data(size.x, size.y, false, Image.FORMAT_RGBA8, raw)
	img.generate_mipmaps()
	_sizes[slot] = Vector2(size)
	_names[slot] = id
	field.put(slot, img, Photos.place(_sizes[slot], field.wall, "cover", Vector2(0.5, 0.5)))
	if _hung:
		mood.ready = true
		return
	# 첫 사진은 이미 화면에 보이던 것과 같은 자리에 또렷하게 건다
	_hung = true
	mood.calm = 1.0
	mood.quiet = 10.0
	_page.want()
	for i in 4:
		await RenderingServer.frame_post_draw
	_page.ready()


## 버거운 기기에서는 알갱이를 줄이고, 그래도 안 되면 그만두겠다고 알린다(화면은 사진 그대로 둔다)
func _keep_up(dt: float) -> void:
	_warm += dt
	if _warm < 3.0:
		return
	var fps := 1.0 / maxf(dt, 0.001)
	_slow = clampf(_slow + (dt if fps < 24.0 else -dt), 0.0, 9.0)
	if _slow > 2.5:
		_slow = 0.0
		_warm = 0.0
		if fps < 12.0:
			_page.slow()
		elif field.rows > 200:
			field.rows = 200
			field.fit(field.wall)
		elif field.rows > 140:
			field.rows = 140
			field.fit(field.wall)
		else:
			_page.slow()
