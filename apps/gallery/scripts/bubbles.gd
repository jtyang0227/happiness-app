class_name Bubbles
extends Control
## 사람 머리 위 말풍선 — 3D 자리를 따라다니고, 벽에 가리거나 멀면 숨는다

var _list: Array[Dictionary] = []   ## {box, head(부르면 Vector3), left, key}


func _init() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE


func say(key: Variant, text: String, head: Callable) -> void:
	hush(key)
	var box := PanelContainer.new()
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var s := StyleBoxFlat.new()
	s.bg_color = Color(0.98, 0.98, 0.97, 0.97)
	s.set_corner_radius_all(10)
	s.content_margin_left = 14
	s.content_margin_right = 14
	s.content_margin_top = 8
	s.content_margin_bottom = 9
	box.add_theme_stylebox_override("panel", s)
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", 16)
	l.add_theme_color_override("font_color", Color(0.08, 0.08, 0.08))
	if text.length() > 17:
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.custom_minimum_size.x = 210
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_child(l)
	box.draw.connect(func() -> void: # 꼬리
		var m := Vector2(box.size.x / 2.0, box.size.y)
		box.draw_colored_polygon(PackedVector2Array([m + Vector2(-8, -1), m + Vector2(8, -1), m + Vector2(0, 9)]), s.bg_color))
	add_child(box)
	box.visible = false
	_list.append({"box": box, "head": head, "left": 2.2 + text.length() * 0.09, "key": key, "age": 0.0})


func hush(key: Variant) -> void:
	for b in _list:
		if is_same(b.key, key):
			b.left = 0.0
			b.box.queue_free()
	_list = _list.filter(func(b: Dictionary) -> bool: return not is_same(b.key, key))


func count() -> int:
	return _list.size()


func clear() -> void:
	for b in _list:
		b.box.queue_free()
	_list.clear()


func step(delta: float, camera: Camera3D, layout: Dictionary) -> void:
	for b in _list:
		b.left -= delta
		b.age += delta
		var at: Vector3 = b.head.call()
		var box: PanelContainer = b.box
		var seen := not camera.is_position_behind(at) and camera.position.distance_to(at) < 14.0 and Hall.clear_line(layout, camera.position, at, 0.02)
		box.visible = seen
		if seen:
			box.pivot_offset = Vector2(box.size.x / 2.0, box.size.y + 9.0)
			box.scale = Vector2.ONE * minf(1.0, 1.0 - pow(1.0 - minf(b.age / 0.18, 1.0), 3.0) * 0.12)
			box.modulate.a = minf(b.age / 0.12, 1.0) * clampf(b.left / 0.25, 0.0, 1.0)
			var p := camera.unproject_position(at) - box.pivot_offset
			var view := get_viewport_rect().size
			box.position = Vector2(clampf(p.x, 12.0, view.x - box.size.x - 12.0), clampf(p.y, 214.0 if view.x < view.y else 84.0, view.y - box.size.y - 90.0))
		if b.left <= 0.0:
			box.queue_free()
	_list = _list.filter(func(b: Dictionary) -> bool: return b.left > 0.0)
