extends SceneTree
## 화면 확인용 — 진짜 마우스 입력으로 눌러 보고 끌어 보며 찍는다.
## xvfb-run -a godot --path apps/gallery --fixed-fps 30 --rendering-driver opengl3 --script res://tests/shots.gd -- --out=/tmp/shots [--api=… --profile=…]
var out := "/tmp/shots"
var main: Node
var bad := 0


func _initialize() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--out="):
			out = a.trim_prefix("--out=")
	DirAccess.make_dir_recursive_absolute(out)
	DirAccess.remove_absolute(out + "/save/gallery.json")
	main = load("res://scenes/main.tscn").instantiate()
	main.store = Store.new(out + "/save/gallery.json")
	main.store.layouts.hall2 = Hall.starter("hall2") # 가벽 없는 전시장에서 시작한다
	root.add_child(main)
	run.call_deferred()


func wait(n: int) -> void:
	for i in n:
		await process_frame


func shot(name: String) -> void:
	RenderingServer.render_loop_enabled = true # 찍을 때만 그린다
	await wait(3)
	root.get_texture().get_image().save_png("%s/%s.png" % [out, name])
	RenderingServer.render_loop_enabled = false


func check(what: String, ok: bool) -> void:
	print("%s %s" % ["통과" if ok else "실패", what])
	bad += 0 if ok else 1


func mouse(at: Vector2, down: bool) -> void:
	var e := InputEventMouseButton.new()
	e.button_index = MOUSE_BUTTON_LEFT
	e.pressed = down
	e.position = root.get_final_transform() * at
	e.global_position = e.position
	Input.parse_input_event(e)


func click(at: Vector2) -> void:
	root.warp_mouse(at) # 진짜 마우스도 그 자리에 둔다 — 커서 모양이 바뀔 때 엔진이 실제 자리를 다시 읽는다
	await wait(1)
	mouse(at, true)
	await wait(2)
	mouse(at, false)
	await wait(2)


func drag(a: Vector2, b: Vector2) -> void:
	mouse(a, true)
	await wait(1)
	for i in 10:
		var e := InputEventMouseMotion.new()
		e.position = root.get_final_transform() * a.lerp(b, (i + 1) / 10.0)
		e.relative = (b - a) / 10.0
		e.button_mask = MOUSE_BUTTON_MASK_LEFT
		Input.parse_input_event(e)
		await wait(1)
	mouse(b, false)
	await wait(2)


func screen(p: Vector3) -> Vector2:
	return main.camera.unproject_position(p)


## 벽·가벽 겉면까지 거리(m) — 속이나 바깥이면 0. 가벽은 칸(1.25m)보다 얇아서 칸이 아니라 실제 치수로 잰다
func gap(p: Vector3) -> float:
	var at := Vector2(p.x, p.z)
	var rects: Array = Hall.walls(main.layout.room).keys().map(func(c: Vector2i) -> Rect2: return Rect2(Vector2(c) * Hall.CELL, Vector2.ONE * Hall.CELL))
	rects += main.layout.partitions.map(func(q: Dictionary) -> Rect2: return Hall.part_rect(q))
	return rects.map(func(r: Rect2) -> float: return at.distance_to(at.clamp(r.position, r.end))).min()


func button(id: String) -> void:
	var b: Button = main.ui._buttons[id]
	if not b.is_visible_in_tree() and id != "menu" and id != "about" and not main.ui.busy():
		await button("about" if main.ui._work.is_ancestor_of(b) else "menu")
		await wait(4)
	await click(b.get_global_rect().get_center())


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
	# 내 사진 넣기 — 옆으로 찍은 휴대폰 사진, 이름이 없는 사진, 못 읽는 파일
	var pick: Array[String] = []
	for it: Array in [["노들섬_저녁.jpg", 900, 600], ["IMG_0042.jpg", 600, 900]]:
		var img := Image.create_empty(it[1], it[2], false, Image.FORMAT_RGB8)
		for y in 60:
			img.fill_rect(Rect2i(0, y * it[2] / 60, it[1], it[2] / 60 + 1), Color.from_hsv(0.06 + y * 0.004, 0.65, 0.95 - y * 0.011))
		img.save_jpg(out + "/" + it[0])
		pick.append(out + "/" + it[0])
	pick.append(out + "/없는파일.jpg")
	root.files_dropped.emit(PackedStringArray(pick))
	for i in 300:
		await process_frame
		if main._taking.is_empty():
			break
	var mine: Array = main.layout.frames.filter(func(f: Dictionary) -> bool: return f.photoId < 0)
	check("끌어다 놓은 사진 두 장이 걸린다", mine.size() == 2 and main.store.photos.size() == 2)
	check("파일 이름이 제목 %s" % [main.store.photos.values().map(func(p: Dictionary) -> String: return p.title)], main.store.photos[-1].title == "노들섬 저녁" and main.store.photos[-2].title == "")
	main._pick(-1, 0)
	await button("photo")
	await wait(5)
	await shot("8-strip")
	main._pick(-1, -1)
	await button("floor")
	check("바닥을 바꾼다", main.layout.theme == "stone")
	await button("done")
	check("다 했어요", not main.editing)
	check("관람객 %d명" % main.crowd.people.filter(func(p: Dictionary) -> bool: return p.at >= 0).size(), main.crowd.people.all(func(p: Dictionary) -> bool: return p.at >= 0 and not main.solids.has(Hall.to_cell(p.pos))))
	# 어디서 어느 쪽을 봐도 카메라가 벽·가벽 속이나 바깥으로 나가지 않는다
	var part := Hall.part_rect(main.layout.partitions[0]).get_center()
	check("카메라 재는 자가 벽 속과 가벽 속을 알아본다", gap(Hall.center(main.solids.keys()[0])) == 0.0 and gap(Vector3(part.x, 0, part.y)) == 0.0)
	var lost := []
	var least := INF
	for c: Vector2i in main.solids.keys().map(func(k: Vector2i) -> Vector2i: return k + Vector2i(1, 0)) + main.solids.keys().map(func(k: Vector2i) -> Vector2i: return k + Vector2i(0, 1)):
		if main.solids.has(c) or Hall.find_path(main.layout, Hall.cell_of(main.layout.spawn), c) == null:
			continue
		for t in 8:
			main.pos = Hall.push_out(main.layout, Hall.center(c), 0.3)
			main.yaw = t * PI / 4.0
			main._cam_ready = false
			main._follow_camera(0.1)
			least = minf(least, gap(main.camera.position))
			if gap(main.camera.position) < 0.1:
				lost.append([c, t])
	check("카메라가 벽 밖으로 나가지 않는다 (가장 가까운 벽 %.2fm) %s" % [least, lost.slice(0, 5)], lost.is_empty())
	main.pos = Hall.center(Vector2i(9, 7))
	main.yaw = 0.5
	main._cam_ready = false
	await shot("9-parts")
	var at: int = main.layout.frames.find_custom(func(f: Dictionary) -> bool: return f.photoId == -1)
	main.walk_to_frame(at)
	await settle()
	await wait(30)
	await shot("10-mine")
	main.open_photo(at)
	await wait(30)
	check("내 사진 원본 %s" % main.ui._picture.texture.get_size(), main.ui._picture.texture.get_size() == Vector2(900, 600))
	main.ui.close_photo()
	# 전시장 바꾸기 — 두고 온 배치가 그대로 남는다
	var left: Dictionary = main.layout
	await button("halls")
	await wait(3)
	check("전시장 고르기", main.ui.halls_open())
	await shot("11-halls")
	await wait(30)
	await click(main.ui._hall_row.get_node("hall1").get_global_rect().get_center())
	for i in 120:
		await process_frame
		if main.layout.room == "hall1":
			break
	check("전시장 1로 간다", main.layout.room == "hall1")
	await wait(70)
	await shot("12-hall1")
	await button("next")
	await settle()
	check("전시장 1에서 다음 작품", main.near >= 0)
	await shot("13-hall1-front")
	var again := Store.new(out + "/save/gallery.json")
	again.read()
	check("다시 켜도 그대로", again.room == "hall1" and again.layout_of("hall2") == left and again.photos.size() == 2)
	print("눌러 본 결과: 실패 %d" % bad)
	quit(1 if bad else 0)
