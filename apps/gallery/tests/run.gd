extends SceneTree
## godot --headless --path apps/gallery --script res://tests/run.gd — 실패하면 종료 코드 1

var failed := 0
var passed := 0


func ok(cond: bool, what: String) -> void:
	if cond:
		passed += 1
	else:
		failed += 1
		printerr("FAIL ", what)


func _init() -> void:
	# 벽 칸 수 — 웹·Rust 테스트와 같은 숫자(278/173)
	ok(Hall.walls("hall1").size() == 278, "hall1 벽 278칸")
	ok(Hall.walls("hall2").size() == 173, "hall2 벽 173칸")
	for room: String in Hall.HALLS:
		var a := Hall.starter(room)
		ok(Hall.problem(a) == "", room + " 기본 배치 문제 없음")
		ok(Hall.tour(a).size() == a.frames.size(), room + " 모든 액자에 걸어서 닿음")
		var s := Hall.cell_of(a.spawn)
		for y in Hall.HALLS[room].h:
			for x in Hall.HALLS[room].w:
				var c := Vector2i(x, y)
				if not Hall.walls(room).has(c) and Hall.find_path(a, s, c) == null:
					ok(false, "%s %s 닿지 않는 바닥" % [room, c])

	var l := Hall.starter("hall2")
	var r := Hall.add_partition(l, Vector2i(5, 5))
	ok(r.has("layout") and r.layout.partitions[0] == {"x": 5, "y": 5, "dir": "h"}, "가벽 놓기")
	ok(l.partitions.is_empty(), "원래 배치는 그대로")
	l = Hall.hang(r.layout, Vector2i(5, 5), "down").layout
	# 밀기 — 액자도 함께, 벽 앞에서 멈춤
	var s2 := Hall.slide_partition(l, 0, Vector2i(5, -3))
	ok(s2.layout.partitions[0].y == 2, "위로 밀면 액자 앞자리를 남기고 멈춤: %s" % s2.layout.partitions[0])
	ok(s2.layout.frames.back().y == 2, "걸린 액자도 함께 이동")
	var s3 := Hall.slide_partition(l, 0, Vector2i(40, 5))
	ok(s3.layout.partitions[0].x == 23 - 1 or s3.layout.partitions[0].x == 23, "오른쪽 끝에서 멈춤: %s" % s3.layout.partitions[0])
	# 두 번 돌리면 제자리
	var once: Dictionary = Hall.rotate_partition(l, 0).layout
	ok(once.partitions[0].dir == "v" and once.frames.back().face == "left", "돌리면 액자 방향도 돈다")
	ok(Hall.rotate_partition(once, 0).layout == l, "두 번 돌리면 제자리")
	ok(Hall.remove_partition(l, 0).layout.frames.size() == l.frames.size() - 1, "빼면 액자도 떼어짐")
	# 개수 한도
	var many := Hall.starter("hall2")
	for i in 8:
		many = Hall.add_partition(many, Vector2i(2 + (i % 4) * 5, 3 if i < 4 else 6)).get("layout", many)
	ok(many.partitions.size() == 8, "가벽 8개: %d" % many.partitions.size())
	ok(Hall.add_partition(many, Vector2i(20, 14)).has("error"), "아홉 번째는 막음")
	ok(Hall.hang(l, Vector2i(14, 2), "down").error == "출입문에는 액자를 걸 수 없어요.", "출입문 액자 막음")
	ok(Hall.hang(l, Vector2i(5, 0), "down").has("error"), "같은 자리 두 번 막음")
	# 벽을 뚫지 못함 — 여러 방향으로 오래 걸어도 막힌 칸에 들어가지 않는다
	for i in 16:
		var p := Hall.center(Vector2i(6, 7))
		var d := Vector3(cos(i * TAU / 16), 0, sin(i * TAU / 16)) * 0.08
		for k in 600:
			p = Hall.push_out(l, p + d)
		ok(not Hall.walls("hall2").has(Hall.to_cell(p)), "벽 통과 %d" % i)
		ok(not Hall.part_rect(l.partitions[0]).has_point(Vector2(p.x, p.z)), "가벽 통과 %d" % i)
	print("통과 %d, 실패 %d" % [passed, failed])
	quit(1 if failed else 0)
