extends Node2D
## 해피니스 웹에 거는 벽. 화면(React)이 window.happyWall에 작품 이름과 손 자리, 다음 사진을 놓아두면 여기서 읽는다.
## 글자·단추는 없다. 손을 떼면 사진이 원본 그대로 또렷하다.
## 소리는 여기서 내지 않는다 — 보는 사람이 켜면 손의 세기와 자리를 알려 주고, 화면(wallSound.ts)이 sound.gd와 같은 법으로 섞는다.

const STAY := 24.0       ## 아무도 만지지 않으면 이만큼 뒤에 다음 사진(초)
const HELLO := Vector2(1.4, 3.4)  ## 처음 한 번, 손이 지나간 것처럼 쓸어 보여 만질 수 있다는 걸 알린다
const TOUR := "tour"     ## 화면이 작품 대신 이 이름을 적으면 차례로 바꿔 건다
const TURNS := 3         ## 차례로 걸 때, 사진 몇 장마다 다음 작품인가
const SAND := [270, 200, 140]     ## 브라우저에서는 모래를 시험판(360줄)보다 성기게 깐다

var hands := Hands.new()
var mood := Mood.new()
var field: Piece
var _page: JavaScriptObject
var _asked := ""         ## 화면이 고른 것(작품 이름 또는 tour)
var _kind := ""          ## 지금 걸린 작품
var _levels := {}        ## 작품마다 촘촘함 단계(0~2). 버거우면 하나씩 내려가고 다시 올라가지 않는다
var _heavy: Array[String] = []    ## 가장 낮은 단계로도 버거웠던 작품
var _turns := 0
var _sizes := [Vector2.ZERO, Vector2.ZERO]
var _names := ["", ""]
var _hung := false       ## 첫 사진이 걸렸다
var _asleep := false
var _still := 0.0
var _age := 0.0
var _touched := false
var _slow := 0.0
var _warm := 0.0
var _spreading := false


func _ready() -> void:
	_page = JavaScriptBridge.get_interface("happyWall") if OS.has_feature("web") else null
	if _page == null:
		return
	_asked = str(_page.piece)
	mood.turned.connect(_turned)
	mood.calmed.connect(_ring.bind("calm"))
	mood.stirred.connect(_ring.bind("wake"))
	get_viewport().size_changed.connect(_fit)
	_make(str(_page.first))


func _turned() -> void:
	_turns += 1
	_page.shown(_names[1 - int(mood.goal)])
	_ring("open")


## 한 번 나는 소리: 가만히 있던 사진에 손이 닿을 때(wake), 다음 사진이 번지기 시작할 때(begin), 다 바뀌었을 때(open), 사진이 또렷해질 때(calm)
func _ring(moment: String) -> void:
	if _page.sound:
		_page.ring(moment)


func _fit() -> void:
	var size := get_viewport_rect().size
	if size.x < 8 or size.y < 8:
		return
	_place(size)
	mood.aspect = field.aspect
	hands.aspect = field.aspect
	for slot in 2:
		if _sizes[slot].x > 0:
			field.frame(slot, Photos.place(_sizes[slot], field.wall, "cover", Vector2(0.5, 0.5)))


func _place(size: Vector2) -> void:
	if field.place(size, mood):
		_sizes.reverse()
		_names.reverse()


# --- 작품 -----------------------------------------------------------------

## 작품을 건다. 앞 작품이 있으면 사진 두 장을 넘겨받는다
func _make(kind: String) -> void:
	var old := field
	_kind = kind if kind in Piece.KINDS else Piece.KINDS[0]
	field = Piece.make(_kind)
	if _kind == "sand":
		field.steps = SAND
	field.rows = field.steps[_detail()]
	add_child(field)
	field.lead(mood)
	if old != null:
		field.take(old)
		old.queue_free()
	_fit()
	_turns = 0
	_slow = 0.0
	_warm = 0.0
	_page.hung(_kind)


func _detail() -> int:
	return _levels.get(_kind, clampi(int(_page.level), 0, 2))


## 화면이 다른 작품을 골랐다. ready를 부를 때까지 화면에는 같은 사진이 그림으로 덮여 있다
func _change() -> void:
	_asked = str(_page.piece)
	mood.settle()
	if _page.photo != null: # 화면이 새 사진을 놓아두었으면 뒤에 걸린 사진을 그것으로 바꾼다
		mood.ready = false
	if _asked != TOUR and _asked != _kind:
		_make(_asked)
	_age = 0.0
	_still = 0.0
	_touched = false
	await _drawn()
	_page.ready()


## 차례로 걸기: 사진이 또렷한 동안에 바꾼다. 멈춘 사진은 어느 작품이나 같아서 바뀐 줄 모른다
func _tour() -> void:
	if _asked == TOUR and mood.calm >= 1.0 and mood.ready and (_turns >= TURNS or _kind in _heavy):
		_make(_after(_kind))


## 차례에서 다음 작품. 이 기기에서 버거웠던 작품은 건너뛴다
func _after(kind: String) -> String:
	for i in range(1, Piece.KINDS.size()):
		var next: String = Piece.KINDS[(Piece.KINDS.find(kind) + i) % Piece.KINDS.size()]
		if next not in _heavy:
			return next
	return kind


# --- 매 프레임 --------------------------------------------------------------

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
	if _page.ask:
		_page.ask = false
		_change()
	_tour()
	var dt := minf(delta, 1.0 / 30.0)
	_play(dt)
	hands.tick(dt)
	var list := hands.list()
	# 웹에서는 벽이 잠들지 않는다: 늘 누가 앞에 있는 것으로 친다
	mood.tick(dt, list, [{"id": "page", "x": field.aspect * 0.5, "near": 1.0}])
	field.tick(dt, list, mood)
	_sound(list)
	_still = _still + delta if mood.energy < 0.05 else 0.0
	if _still > STAY and mood.ready:
		_still = 0.0
		mood.spread(Vector2(randf_range(0.2, 0.8) * field.aspect, randf_range(0.2, 0.8)))
	_keep_up(delta)


func _sound(list: Array) -> void:
	if mood.front.z >= 0.0 and not _spreading:
		_ring("begin")
	_spreading = mood.front.z >= 0.0
	if not _page.sound:
		return
	for n in field.notes:
		_page.pluck(n.x, n.y)
	_page.hear(mood.energy, list[0].pos.x / field.aspect if not list.is_empty() else 0.5, mood.calm)


func _play(dt: float) -> void:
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
	mood.settle()
	_page.want()
	await _drawn()
	_page.ready()


func _drawn() -> void:
	for i in 4:
		await RenderingServer.frame_post_draw


## 버거운 기기에서는 성기게 그리고, 그래도 안 되면 차례에서 빼거나 그만두겠다고 알린다(화면은 사진 그대로 둔다)
func _keep_up(dt: float) -> void:
	_warm += dt
	if _warm < 3.0 or _kind in _heavy:
		return
	var fps := 1.0 / maxf(dt, 0.001)
	_slow = clampf(_slow + (dt if fps < 24.0 else -dt), 0.0, 9.0)
	if _slow < 2.5 or (mood.front.z >= 0.0 and _slow < 8.0): # 사진이 넘어가는 중에 바꾸면 티가 난다
		return
	_slow = 0.0
	_warm = 0.0
	var level := _detail()
	if fps >= 12.0 and level < 2:
		_levels[_kind] = level + 1
		field.rows = field.steps[level + 1]
		_place(field.wall)
		return
	_heavy.append(_kind)
	_page.slow(_kind) # 하나만 걸어 둔 화면이거나 남은 작품이 없으면 화면이 사진만 보여 준다
	if _asked == TOUR and fps < 12.0 and _after(_kind) != _kind:
		mood.settle()
		_make(_after(_kind))
