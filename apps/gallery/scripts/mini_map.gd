class_name MiniMap
extends PanelContainer
## 왼쪽 위 작은 지도 — 내가 선 곳과 보는 쪽, 다른 관람객, 아직 안 본 작품. 누르면 그 자리로 걸어간다.

signal chosen(cell: Vector2i)

var _plan := FloorPlan.new()
var _live := Control.new()
var _now := {}


func _init() -> void:
	var s := StyleBoxFlat.new()
	s.bg_color = Color(0.05, 0.05, 0.05, 0.62)
	s.set_corner_radius_all(6)
	s.set_content_margin_all(8)
	add_theme_stylebox_override("panel", s)
	size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	mouse_filter = Control.MOUSE_FILTER_STOP
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	_plan.dark = true
	_plan.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_plan)
	_live.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_live.draw.connect(_draw_live)
	add_child(_live)


func fit(wide: float) -> void:
	_plan.custom_minimum_size.x = wide
	if _plan.layout:
		var hall: Dictionary = Hall.HALLS[_plan.layout.room]
		_plan.custom_minimum_size = Vector2(wide, wide * hall.h / hall.w)
	reset_size()


func show_plan(layout: Dictionary) -> void:
	_plan.layout = layout
	fit(_plan.custom_minimum_size.x)
	_plan.queue_redraw()


## {pos, yaw, people:[Vector3], seen:{작품:true}, goal}
func show_live(now: Dictionary) -> void:
	_now = now
	_live.queue_redraw()


func _spot(p: Vector3) -> Vector2:
	var f := _plan.fit()
	return f[0] + Vector2(p.x, p.z) / Hall.CELL * f[1]


func _draw_live() -> void:
	if _now.is_empty():
		return
	for i in _plan.layout.frames.size():
		var m := Hall.frame_mount(_plan.layout, _plan.layout.frames[i])
		var at := _spot(m.pos + m.normal * 0.55)
		if i == _now.goal:
			_live.draw_arc(at, 5.0, 0, TAU, 20, Color.WHITE, 1.5, true)
		_live.draw_circle(at, 2.6, Color(1, 1, 1, 0.30) if _now.seen.has(i) else Color(1.0, 0.74, 0.36), true, -1.0, true)
	for p: Vector3 in _now.people:
		_live.draw_circle(_spot(p), 2.0, Color(0.70, 0.74, 0.80), true, -1.0, true)
	var me := _spot(_now.pos)
	var look := Vector2(0, -1).rotated(-_now.yaw)
	var side := look.orthogonal()
	_live.draw_colored_polygon(PackedVector2Array([me, me + look * 17.0 + side * 9.0, me + look * 17.0 - side * 9.0]), Color(1, 1, 1, 0.20))
	_live.draw_circle(me, 4.0, Color.WHITE, true, -1.0, true)


func _gui_input(e: InputEvent) -> void:
	var up: bool = (e is InputEventMouseButton and e.button_index == MOUSE_BUTTON_LEFT and not e.pressed) \
		or (e is InputEventScreenTouch and not e.pressed)
	if up:
		var f := _plan.fit()
		chosen.emit(Vector2i(((e.position - _plan.position - f[0]) / f[1]).floor()))
	accept_event()
