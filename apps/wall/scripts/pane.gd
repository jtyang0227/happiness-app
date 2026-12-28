class_name Pane
extends Piece
## 유리창 — 사진 앞에 비 오는 유리창이 있다. 움직이면 김이 서리고 빗방울이 맺혀 흘러내린다. 손으로 닦으면 그 자리로
## 사진이 보이고, 넘어갈 때는 위에서 물이 쏟아져 물 너머로 다음 사진이 온다. 멈추면 비가 그치고 유리가 마른다.
## 큰 방울은 칸마다 하나씩, 잔 방울은 더 촘촘한 칸에 하나씩 두고 진짜로 합치고 굴린다. 물과 김은 그림 한 장에 적는다.

const CELL := 0.036               ## 큰 방울을 하나씩 두는 칸. 셰이더 pane_common의 값과 같다
const BEAD := 0.0105              ## 잔 방울을 하나씩 두는 칸
const HAZE := 400                 ## 김 너머의 흐린 사진. 원래 흐려서 크지 않아도 된다

var _full := 0.0                  ## 유리에 방울이 찬 정도. 사람이 오면 금방 맺히고 그다음에는 천천히 듣는다
var _lure := 0.0                  ## 물이 다음 사진을 비추는 정도
var _side := -1.0


func _init() -> void:
	steps = [480, 360, 260]       ## 물과 김을 적는 그림의 줄 수
	rows = 480
	pace = 0.62


func _seers() -> Array:
	return ["last", "glass", "blur0", "blur1"]


func _ready() -> void:
	_page("go", "pane_go")
	_page("join", "pane_join")
	_page("bead", "pane_bead")
	_page("bead_copy", "copy")
	_page("film", "pane_film")
	_page("film_copy", "copy")
	for slot in 2:
		_page("blur%d" % slot, "pane_blur")
		_mats["blur%d" % slot].set_shader_parameter("side", float(slot))
	_page("water", "pane_water")
	_page("glass", "pane_glass")
	_link("go", "state", "join")
	_link("go", "bead", "bead")
	_link("go", "film", "film")
	_link("join", "from", "go")
	_link("bead", "prev", "bead_copy")
	_link("bead", "state", "join")
	_link("bead", "film", "film")
	_link("bead_copy", "from", "bead")
	_link("film", "prev", "film_copy")
	_link("film", "state", "join")
	_link("film_copy", "from", "film")
	_link("water", "state", "join")
	_link("water", "bead", "bead")
	for page: String in ["water", "film", "blur0", "blur1"]:
		_link("glass", page, page)
	_seldom = ["blur0", "blur1"] # 김 너머의 흐린 사진은 사진이 바뀔 때 한 번만 그린다
	_hang(["water", "glass"] as Array[String])
	_black()


func fit(size: Vector2) -> void:
	super(size)
	var cells := Vector2i(ceili(aspect / CELL), ceili(1.0 / CELL) + 2)
	var beads := Vector2i(ceili(aspect / BEAD), ceili(1.0 / BEAD))
	var film := Vector2i(ceili(rows * aspect), rows)
	for page: String in ["go", "join"]:
		_size_page(page, Vector2i(cells.x * 2, cells.y))
	for page: String in ["bead", "bead_copy"]:
		_size_page(page, beads)
	for page: String in ["film", "film_copy"]:
		_size_page(page, film)
	for slot in 2:
		_size_page("blur%d" % slot, Vector2i(ceili(HAZE * aspect) * 2, HAZE))
		_mats["blur%d" % slot].set_shader_parameter("high", float(HAZE))
	var all := _mats.keys()
	_tell(all, "cells", Vector2(cells))
	_tell(all, "beads", Vector2(beads))
	_tell(all, "aspect", aspect)
	_mats.glass.set_shader_parameter("film_dots", Vector2(film))
	_fit_art(size)
	for slot in 2:
		_once("blur%d" % slot)


func frame(slot: int, rect: Rect2) -> void:
	super(slot, rect)
	_once("blur%d" % slot)


func tick(dt: float, hands: Array, mood: Mood) -> void:
	super(dt, hands, mood)
	var calm := smoothstep(0.0, 1.0, mood.calm)
	var pouring := mood.front.z >= 0.0
	var stir := 1.0 if pouring or not mood.present() else 1.0 - smoothstep(0.5, 2.4, mood.quiet)
	if mood.calm > 0.0:
		_full = minf(_full, 1.0 - mood.calm)
	else:
		_full = move_toward(_full, 1.0, dt * stir / (2.6 if mood.present() else 9.0))
	var rain := lerpf(0.55 if mood.present() else 0.12, 0.05 if mood.present() else 0.03, _full) * stir * (1.0 - calm)

	# 넘어간 순간 두 사진이 자리를 바꾼다. 그때 유리는 온통 물이라, 물이 지금 사진을 비추게 하면 이어진다
	if _side != mood.goal:
		_side = mood.goal
		_lure = 0.0
	else: # 만지는 동안에만 다음 사진을 비춘다. 손이 멎으면 방울도 지금 사진으로 돌아와 마른다
		var hint := not mood.locked() and (pouring or (mood.present() and mood.quiet < 0.8))
		_lure = move_toward(_lure, 1.0 if hint else 0.0, dt / 1.2)

	var at := pack_hands(hands, false)
	var moves := ["go", "bead", "film"]
	_tell(moves, "hands", at[0])
	_tell(moves, "pushes", at[1])
	_tell(moves, "count", mini(hands.size(), 16))
	_tell(moves, "front", mood.front)
	_tell(moves, "roll", Vector4(randf(), randf(), randf(), randf()))
	_tell(moves, "rain", rain)
	_tell(moves, "dt", dt)
	_mats.film.set_shader_parameter("people", pack_people(mood))
	_mats.film.set_shader_parameter("crowd", mood.people.size())
	_mats.glass.set_shader_parameter("lure", smoothstep(0.0, 1.0, _lure))
	_mats.glass.set_shader_parameter("pour", 1.0 if pouring else 0.0)
	var all := _mats.keys()
	_tell(all, "clock", _clock)
	_tell(all, "calm", calm)
	_tell(all, "goal", mood.goal)
