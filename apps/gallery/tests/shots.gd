extends SceneTree
## 화면 확인용 — 진짜 마우스 입력으로 눌러 보고 끌어 보며 찍는다.
## xvfb-run -a godot --path apps/gallery --rendering-driver opengl3 --script res://tests/shots.gd -- --out=/tmp/shots [--api=… --profile=…]
var out := "/tmp/shots"
var main: Node
var bad := 0


func _initialize() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--out="):
			out = a.trim_prefix("--out=")
	DirAccess.make_dir_recursive_absolute(out)
	main = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	run.call_deferred()


func wait(n: int) -> void:
	for i in n:
		await process_frame


func shot(name: String) -> void:
	await wait(3)
	root.get_texture().get_image().save_png("%s/%s.png" % [out, name])


func check(what: String, ok: bool) -> void:
	print("%s %s" % ["통과" if ok else "실패", what])
	bad += 0 if ok else 1


func mouse(at: Vector2, down: bool) -> void:
	var e := InputEventMouseButton.new()
	e.button_index = MOUSE_BUTTON_LEFT
	e.pressed = down
	e.position = at
	e.global_position = at
	Input.parse_input_event(e)


func click(at: Vector2) -> void:
	mouse(at, true)
	await wait(2)
	mouse(at, false)
	await wait(2)


func drag(a: Vector2, b: Vector2) -> void:
	mouse(a, true)
	await wait(1)
	for i in 10:
		var e := InputEventMouseMotion.new()
		e.position = a.lerp(b, (i + 1) / 10.0)
		e.relative = (b - a) / 10.0
		e.button_mask = MOUSE_BUTTON_MASK_LEFT
		Input.parse_input_event(e)
		await wait(1)
	mouse(b, false)
	await wait(2)


func screen(p: Vector3) -> Vector2:
	return main.camera.unproject_position(p)


func button(id: String) -> void:
	var b: Button = main.ui._buttons[id]
	await click(root.get_final_transform() * b.get_global_rect().get_center())


func settle(most := 900) -> void:
	for i in most:
		await process_frame
		if main.path.is_empty():
			break
	await wait(45)


## 서버에서 온 전시장 — 작은 사진이 걸리고, 누르면 그때 원본을 받는다
func visit() -> void:
	for i in 600:
		await process_frame
		if main.room.textures.size() >= main.room.photos.size() and not main.room.photos.is_empty():
			break
	if main.room.textures.is_empty():
		check("작가 사진을 받는다", false)
		quit(1)
		return
	var small: Texture2D = main.room.textures.values()[0]
	check("작가 사진 %d장이 걸린다 (액자에는 작은 사진 %s)" % [main.room.textures.size(), small.get_size()], main.room.photos.size() > 0 and small != null)
	await shot("1-enter")
	await button("next")
	await settle()
	check("다음 작품 앞에 선다", main.near >= 0)
	await shot("2-front")
	await button("open")
	for i in 200:
		await process_frame
		if not main._full.is_empty():
			break
	await wait(10)
	check("원본을 받아 연다 %s" % [main._full.values()[0].get_size() if not main._full.is_empty() else "없음"], main.ui.photo_open() and not main._full.is_empty())
	await shot("3-original")
	await wait(20)
	await button("close")
	await button("edit")
	await wait(50)
	await shot("4-edit")
	print("눌러 본 결과: 실패 %d" % bad)
	quit(1 if bad else 0)


func run() -> void:
	await wait(12)
	if " --profile=" in " " + " ".join(OS.get_cmdline_user_args()):
		await visit()
		return
	await shot("1-enter")
	main.pos = Hall.center(Vector2i(20, 5))
	main.yaw = 0.9
	main.facing = 0.9
	main._cam_ready = false
	await shot("2-room")
	# 작품을 눌러 걸어가고, 다시 눌러 원본을 연다
	var hit := -1
	for i in main.layout.frames.size():
		var m := Hall.frame_mount(main.layout, main.layout.frames[i])
		if m.pos.distance_to(main.pos) < 9 and not main.camera.is_position_behind(m.pos) and main._hit(screen(m.pos + Vector3(0, 1.5, 0))).get("frame", -1) == i:
			hit = i
	check("보이는 작품을 찾는다", hit >= 0)
	await click(screen(Hall.frame_mount(main.layout, main.layout.frames[hit]).pos + Vector3(0, 1.5, 0)))
	check("작품을 누르면 걷기 시작", main.goal == hit and not main.path.is_empty())
	await wait(25)
	await shot("3-walking")
	await settle()
	check("작품 앞에 선다", main.near == hit)
	await shot("4-front")
	await click(screen(Hall.frame_mount(main.layout, main.layout.frames[hit]).pos + Vector3(0, 1.5, 0)))
	await wait(15)
	check("다시 누르면 원본이 열린다", main.ui.photo_open())
	await shot("5-original")
	await wait(20)
	await button("close")
	check("닫기", not main.ui.photo_open())
	await button("view")
	await wait(30)
	check("내 눈으로 보기", main.first_person)
	await shot("6-eye")
	await button("view")
	# 가벽 옮기기
	await button("edit")
	await wait(50)
	check("가벽 옮기기", main.editing)
	await button("add")
	await wait(20)
	var n: int = main.layout.partitions.size()
	check("가벽을 놓는다", n > 0)
	var before: Dictionary = main.layout.partitions[-1].duplicate()
	var top := Hall.part_rect(before).get_center()
	var a := screen(Vector3(top.x, 0.0, top.y))
	var b := screen(Vector3(top.x, 0.0, top.y - 3.75))
	# 가벽 몸통을 누르고 안쪽으로 3칸
	await drag(a, b)
	check("끌면 밀린다 %s → %s" % [before, main.layout.partitions[-1]], main.layout.partitions[-1] != before)
	await wait(20)
	var frames: int = main.layout.frames.size()
	await button("hang")
	check("가벽에 액자를 건다", main.layout.frames.size() == frames + 1)
	await wait(10)
	await shot("7-edit")
	await button("undo")
	check("되돌리기", main.layout.frames.size() == frames)
	for c: Array in [[5, 5], [19, 5], [20, 13]]:
		main._apply(Hall.add_partition(main.layout, Vector2i(c[0], c[1])))
	main._apply(Hall.hang(main.layout, Vector2i(5, 5), "down"))
	main._apply(Hall.hang(main.layout, Vector2i(19, 5), "up"))
	main._apply(Hall.hang(main.layout, Vector2i(20, 13), "up"))
	await button("done")
	check("다 했어요", not main.editing)
	main.pos = Hall.center(Vector2i(9, 7))
	main.yaw = 0.5
	main._cam_ready = false
	await shot("8-parts")
	print("눌러 본 결과: 실패 %d" % bad)
	quit(1 if bad else 0)
