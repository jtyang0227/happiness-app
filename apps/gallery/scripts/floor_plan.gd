class_name FloorPlan
extends Control
## 평면도(전시장 고르기 카드·작은 지도) — 실제 벽 자료와 지금 배치로 그린다

var layout: Dictionary
var dark := false             ## 어두운 판 위의 작은 지도


## [왼쪽 위 여백, 한 칸 크기]
func fit() -> Array:
	var hall: Dictionary = Hall.HALLS[layout.room]
	var k := minf(size.x / hall.w, size.y / hall.h)
	return [(size - Vector2(hall.w, hall.h) * k) / 2.0, k]


func _draw() -> void:
	var hall: Dictionary = Hall.HALLS[layout.room]
	var walls := Hall.walls(layout.room)
	var k: float = fit()[1]
	var o: Vector2 = fit()[0]
	var line := Color(0.80, 0.80, 0.79) if dark else Color(0.10, 0.10, 0.10)
	var thick := 1.0 if dark else 2.0
	for y in hall.h:
		for x in hall.w:
			if not walls.has(Vector2i(x, y)):
				draw_rect(Rect2(o + Vector2(x, y) * k, Vector2(k, k) if dark else Vector2(k + 0.5, k + 0.5)), Color(1, 1, 1, 0.13) if dark else Color(0.90, 0.89, 0.87))
	for c: Vector2i in walls:
		for d in Hall.STEPS:
			var n := c + d
			if n.x >= 0 and n.y >= 0 and n.x < hall.w and n.y < hall.h and not walls.has(n):
				var mid := o + (Vector2(c) + Vector2.ONE / 2.0 + Vector2(d) / 2.0) * k
				var along := Vector2(d.y, d.x) * k / 2.0
				var door := Hall.is_door(layout.room, c)
				draw_line(mid - along, mid + along, Color(line, 0.35) if door else line, 1.0 if door else thick)
	for p: Dictionary in layout.partitions:
		var r := Hall.part_rect(p)
		draw_rect(Rect2(o + r.position / Hall.CELL * k, r.size / Hall.CELL * k), line)
	if dark: # 작은 지도의 작품은 점으로 따로 그린다
		return
	for f: Dictionary in layout.frames:
		var m := Hall.frame_mount(layout, f)
		var at := o + Vector2(m.pos.x, m.pos.z) / Hall.CELL * k
		var side := Vector2(m.normal.z, -m.normal.x).abs() * k * 0.38
		var out := Vector2(m.normal.x, m.normal.z) * 2.5
		draw_line(at + out - side, at + out + side, Color(0.72, 0.30, 0.16), 2.5)
