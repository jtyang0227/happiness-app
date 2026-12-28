class_name Ink
extends Piece
## 먹 — 벽이 커다란 한지 한 장이다. 아무도 없으면 사진이 먹으로만 그린 그림으로 걸려 있고, 다가가면 그 앞부터 색이 스며 나온다.
## 손은 큰 붓이다. 쓸면 먹이 묻고, 물이 종이 결을 따라 번지고, 먹이 맑아진 자리에서 다음 그림이 피어난다.
## 물·먹·그림·색을 그림 한 장에 적고, 칸에서 칸으로 종이의 문턱을 넘어 스미게 푼다.

const MOVES := 2                  ## 한 프레임을 두 번에 나눠 푼다

var _fresh := 2                   ## 계산 그림을 새로 만든 뒤 몇 프레임은 지금 사진으로 채워 놓고 시작한다


func _init() -> void:
	steps = [600, 440, 320]       ## 스밈을 푸는 그림의 줄 수
	rows = 600
	pace = 0.62


func _seers() -> Array:
	return ["last", "draw0", "draw1"]


func _ready() -> void:
	_page("sheet", "ink_sheet")
	_page("grain", "ink_grain")
	for slot in 2:
		_page("draw%d" % slot, "ink_draw")
		_mats["draw%d" % slot].set_shader_parameter("side", float(slot))
	for i in MOVES:
		_page("film%d" % i, "ink_film")
		_mats["film%d" % i].set_shader_parameter("brush", 1.0 if i == 0 else 0.0)
	_page("ink", "ink_art")
	for i in MOVES:
		_link("film%d" % i, "prev", "film%d" % ((i + MOVES - 1) % MOVES))
		_link("film%d" % i, "grain", "grain")
	_link("ink", "film", "film%d" % (MOVES - 1))
	for page: String in ["sheet", "draw0", "draw1"]:
		_link("ink", page, page)
	_hang(["ink"] as Array[String])
	_black()


func fit(size: Vector2) -> void:
	super(size)
	var cells := Vector2i(ceili(rows * aspect), rows)
	if _pages.film0.size != cells:
		_fresh = MOVES + 1
	for page: String in ["grain", "film0", "film1"]:
		_size_page(page, cells)
	var dots := _fit_art(size)
	for page: String in ["sheet", "draw0", "draw1"]:
		_size_page(page, dots)
	var all := _mats.keys()
	_tell(all, "cells", Vector2(cells))
	_tell(all, "aspect", aspect)
	_paint()


func frame(slot: int, rect: Rect2) -> void:
	super(slot, rect)
	_once("draw%d" % slot)


func rest(on: bool) -> void:
	super(on)
	if not on:
		_paint()


## 종이와 붓 그림은 바뀔 때 한 번만 그린다
func _paint() -> void:
	for page: String in ["sheet", "grain", "draw0", "draw1"]:
		_once(page)


func _once(page: String) -> void:
	_pages[page].render_target_update_mode = SubViewport.UPDATE_ONCE


func tick(dt: float, hands: Array, mood: Mood) -> void:
	super(dt, hands, mood)
	var at := pack_hands(hands, false)
	var moves := ["film0", "film1"]
	_tell(moves, "hands", at[0])
	_tell(moves, "pushes", at[1])
	_tell(moves, "count", mini(hands.size(), 16))
	_tell(moves + ["ink"], "people", pack_people(mood))
	_tell(moves + ["ink"], "crowd", mood.people.size())
	_tell(moves, "front", mood.front)
	_tell(moves, "dt", dt / MOVES)
	_tell(moves, "locked", 1.0 if mood.locked() else 0.0)
	_tell(moves, "hush", smoothstep(0.4, 2.4, mood.quiet) if mood.present() else 0.0)
	_tell(moves, "fresh", 1.0 if _fresh > 0 else 0.0)
	_fresh -= 1
	var all := _mats.keys()
	_tell(all, "clock", _clock)
	_tell(all, "calm", smoothstep(0.0, 1.0, mood.calm))
	_tell(all, "goal", mood.goal)
