class_name Silk
extends Piece
## 비단 — 사진이 천장에서 내려온 비단 띠 수십 장에 나뉘어 걸려 있다. 손으로 젖히면 틈으로 뒤가 보이고,
## 넘어갈 때는 띠가 차례로 돌아 뒷면의 다음 사진이 된다. 띠마다 무게·공기·비틀림을 풀어서 진짜 천처럼 흔들린다.
## 앞면은 늘 0번 칸, 뒷면은 늘 1번 칸의 사진이다. 그래서 반 바퀴 돌았다가 반 바퀴 돌아온다.

const MOVES := 4                  ## 한 프레임을 네 번에 나눠 푼다
const PITCH := 0.034              ## 띠 간격(벽 높이). 높이 2.4m 벽이면 한 장이 8cm쯤이다
const SPARE := 3                  ## 벽 밖 양옆에 더 거는 띠. 젖혀도 끝이 드러나지 않는다

const SHARP := 1440.0             ## 천을 이보다 촘촘하게 그리지는 않는다(4K 벽)

var _paper := ColorRect.new()
var _awake := true                ## 천을 그리고 있는가. 사진이 또렷한 동안과 화면 밖에서는 쉰다


func _init() -> void:
	steps = [48, 36, 28]          ## 띠 한 장을 나누는 매듭 수
	rows = 48
	pace = 0.52


func _seers() -> Array:
	return ["silk", "cloth"]


func _ready() -> void:
	_mats.silk = _material("silk")
	_paper.material = _mats.silk
	_paper.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_paper)
	for i in MOVES:
		_page("move%d" % i, "silk_move")
	for i in MOVES:
		_link("move%d" % i, "prev", "move%d" % ((i + MOVES - 1) % MOVES))
	_page("cloth", "silk_cloth")
	_link("cloth", "state", "move%d" % (MOVES - 1))
	_page("halo", "halo")
	_mats.halo.set_shader_parameter("first", 1.0)
	_link("halo", "from", "cloth")
	_page("halo2", "halo")
	_mats.halo2.set_shader_parameter("way", Vector2(0, 1))
	_link("halo2", "from", "halo")
	_link("silk", "cloth", "cloth")
	_link("silk", "halo", "halo2")
	_black()


static func strips(ratio: float) -> int:
	return ceili(ratio / PITCH) + SPARE * 2


func fit(size: Vector2) -> void:
	super(size)
	var n := strips(aspect)
	for i in MOVES:
		_size_page("move%d" % i, Vector2i(n * 3, rows))
	var fine := minf(1.0 if rows >= steps[0] else 0.75 if rows >= steps[1] else 0.5, SHARP / size.y)
	var dots := Vector2i((size * fine).ceil())
	_size_page("cloth", dots)
	_size_page("halo", Vector2i((Vector2(dots) / 4.0).ceil()))
	_size_page("halo2", Vector2i((Vector2(dots) / 4.0).ceil()))
	_mats.silk.set_shader_parameter("dots", Vector2(dots))
	_paper.size = size
	_tell(_mats.keys(), "cells", Vector2(n, rows))
	_tell(_mats.keys(), "pitch", PITCH)
	_tell(_mats.keys(), "left", (aspect - n * PITCH) * 0.5)
	_mats.cloth.set_shader_parameter("aspect", aspect)


func rest(on: bool) -> void:
	super(on)
	if not on:
		_draw_cloth(_awake)


func _notification(what: int) -> void:
	if what == NOTIFICATION_VISIBILITY_CHANGED:
		_draw_cloth(_awake)


func _draw_cloth(on: bool) -> void:
	_awake = on
	for page: String in ["cloth", "halo", "halo2"]:
		if _pages.has(page):
			_pages[page].render_target_update_mode = SubViewport.UPDATE_ALWAYS if on and is_visible_in_tree() else SubViewport.UPDATE_DISABLED


func tick(dt: float, hands: Array, mood: Mood) -> void:
	super(dt, hands, mood)
	var at := pack_hands(hands, false)
	var moves := range(MOVES).map(func(i: int) -> String: return "move%d" % i)
	_tell(moves, "hands", at[0])
	_tell(moves, "pushes", at[1])
	_tell(moves, "count", mini(hands.size(), 16))
	_tell(moves, "people", pack_people(mood))
	_tell(moves, "crowd", mood.people.size())
	_tell(moves, "front", mood.front)
	_tell(moves, "dt", dt / MOVES)
	_tell(moves, "hush", smoothstep(0.4, 2.4, mood.quiet) if mood.present() else 0.0)
	var all := _mats.keys()
	_tell(all, "clock", _clock)
	_tell(all, "calm", smoothstep(0.0, 1.0, mood.calm))
	_tell(all, "goal", mood.goal)
	_mats.silk.set_shader_parameter("gain", gain)
	if _awake != (mood.calm < 1.0):
		_draw_cloth(not _awake)
