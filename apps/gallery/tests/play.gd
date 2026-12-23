extends SceneTree
## 만지고 반응하는 것들 — 진짜 마우스·키 입력으로 눌러 보며 찍는다.
## xvfb-run -a godot --path apps/gallery --fixed-fps 30 --rendering-driver opengl3 --script res://tests/play.gd -- --out=/tmp/play [--part=1|2|3]
var out := "/tmp/play"
var part := 0
var main: Node
var bad := 0


func _initialize() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--out="):
			out = a.trim_prefix("--out=")
		if a.begins_with("--part="):
			part = int(a.trim_prefix("--part="))
	DirAccess.make_dir_recursive_absolute(out)
	var save := out + "/save%d/gallery.json" % part
	DirAccess.remove_absolute(save)
	main = load("res://scenes/main.tscn").instantiate()
	main.store = Store.new(save)
	root.add_child(main)
	run.call_deferred()


func wait(n: int) -> void:
	for i in n:
		await process_frame


func until(done: Callable, most := 450) -> bool:
	for i in most:
		if done.call():
			return true
		await process_frame
	return done.call()


func shot(name: String) -> void:
	RenderingServer.render_loop_enabled = true # 찍을 때만 그린다 — 나머지는 셈만 해서 빨리 끝난다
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


func point(at: Vector2) -> void:
	root.warp_mouse(at) # 커서 모양이 바뀔 때 엔진이 실제 마우스 자리를 다시 읽는다
	var e := InputEventMouseMotion.new()
	e.position = root.get_final_transform() * at
	e.global_position = e.position
	Input.parse_input_event(e)


func click(at: Vector2) -> void:
	point(at)
	mouse(at, true)
	await wait(2)
	mouse(at, false)
	await wait(2)


func key(code: Key, down := true) -> void:
	var e := InputEventKey.new()
	e.physical_keycode = code
	e.keycode = code
	e.pressed = down
	Input.parse_input_event(e)


func tap(code: Key) -> void:
	key(code)
	await wait(2)
	key(code, false)
	await wait(2)


func button(id: String) -> void:
	var b: Button = main.ui._buttons[id]
	if not b.is_visible_in_tree() and id != "menu" and id != "about" and not main.ui.busy() and not main.shooting: # 평소엔 접혀 있다 — 관람객처럼 먼저 펼친다
		await button("about" if main.ui._work.is_ancestor_of(b) else "menu")
		await wait(4)
	check("'%s' 단추가 화면 안에 보인다" % (b.text if b.text else id), b.is_visible_in_tree() and root.get_visible_rect().encloses(b.get_global_rect()))
	await click(b.get_global_rect().get_center())


func screen(p: Vector3) -> Vector2:
	return main.camera.unproject_position(p)


func stand(at: Vector3, yaw: float) -> void:
	main.acts.stop()
	main.path.clear()
	main.goal = -1
	main.pos = at
	main.yaw = yaw
	main.facing = yaw
	main._cam_ready = false
	await wait(12)


## 사진 말고 화면에 떠 있는 것 — 옅은 단추 셋까지만 괜찮다
func quiet() -> Array:
	var ui: GalleryUi = main.ui
	var left := []
	for c: Control in [ui._plate, ui.map, ui._tools, ui._walk_bar, ui._work, ui._do, ui.card]:
		if c.is_visible_in_tree():
			left.append(c.get_class())
	for id in ui._buttons:
		if is_instance_valid(ui._buttons[id]) and ui._buttons[id].is_visible_in_tree() and not id in ["about", "next", "menu"]:
			left.append(id)
	for it in main.room._frames:
		if it.words.visible:
			left.append("벽 글자 %d" % it.at)
	return left


func free_mouse() -> void: # 아무 단추도 가리키지 않게
	point(root.get_visible_rect().size * Vector2(0.5, 0.30))
	await wait(6)


func run() -> void:
	await wait(3)
	RenderingServer.render_loop_enabled = false
	check("들어올 때는 작품 조명이 꺼져 있다", main.lights.power.max() < 0.05)
	if part in [0, 1]:
		await works()
	if part in [0, 2]:
		await bodies()
	if part in [0, 3]:
		await prices()
	print("눌러 본 결과: 실패 %d" % bad)
	quit(1 if bad else 0)


# ── 조명·작품·관람 끝 ─────────────────────────────────────

func works() -> void:
	await wait(140)
	check("하나씩 켜진다", main.lights.power.min() > 0.6)
	await shot("1-enter")
	check("들어왔을 때 작품만 보인다 %s" % [quiet()], quiet().is_empty())
	await button("next")
	check("다음 작품 앞에 선다", await until(func() -> bool: return main.near >= 0 and main.path.is_empty()))
	await wait(40)
	check("앞에 선 작품이 다른 작품보다 밝다", main.lights.power[main.near] > main.lights.power[(main.near + 1) % main.lights.power.size()] * 1.5)
	check("본 작품으로 센다", main.seen.size() == 1)
	var at: int = main.near
	await wait(40)
	check("작품 앞에 서면 사진만 남는다 %s" % [quiet()], quiet().is_empty() and not main.visitor.visible)
	check("둘레 조명이 가라앉는다", main.lights.house < Lights.MOODS[main.lights.mood].house * 0.65)
	await shot("1a-quiet")
	await button("menu")
	await wait(12)
	check("메뉴를 부르면 나온다", main.ui._tools.is_visible_in_tree() and main.ui.map.is_visible_in_tree() and not main.ui._work.visible)
	await shot("1b-menu")
	await tap(KEY_ESCAPE)
	check("Esc로 다시 접힌다 %s" % [quiet()], quiet().is_empty())
	await tap(KEY_ENTER)
	await wait(12)
	check("크게 볼 때는 사진 위에 글자가 없다", main.ui.photo_open() and not main.ui._photo_words.visible)
	await shot("1c-big")
	await button("photo-about")
	check("i를 누르면 제목이 나온다", main.ui._photo_words.visible)
	await wait(12)
	check("제목이 읽힌다", main.ui._caption.text != "" and main.ui._caption.size.x > 20.0 and root.get_visible_rect().encloses(main.ui._photo_words.get_global_rect()))
	await shot("1d-big-name")
	await button("close")
	check("닫힌다", not main.ui.photo_open())
	await button("heart")
	await wait(12)
	await shot("2-heart")
	check("좋아요가 남는다", main.store.hearts.has(Store.tag(main.layout, at)))
	check("궁금한 사람이 온다", main.crowd.people.any(func(p: Dictionary) -> bool: return p.at == at and p.guest > 0.0))
	await button("note")
	check("한마디 쓰는 창", main.ui.note_open())
	var before: Vector3 = main.pos
	key(KEY_W)
	await wait(10)
	key(KEY_W, false)
	check("글을 쓰는 동안 걷지 않는다", main.pos.distance_to(before) < 0.01)
	main.ui._note_line.text = "빛이 정말 좋아요"
	await shot("3-note")
	await button("stick")
	await wait(20)
	main.add_note("오래 보고 싶은 사진이에요. 다음에 또 올게요")
	await wait(50)
	check("쪽지가 붙는다", main.store.notes[Store.tag(main.layout, at)].size() == 2 and main.room._frames[at].marks.notes.size() == 2)
	await shot("4-pinned")
	await button("light")
	await wait(70)
	check("조명 분위기가 바뀐다", main.lights.mood == 2 and main.lights.house < 0.25)
	await shot("5-dark")
	var again := Store.new(main.store.file)
	again.read()
	check("다시 켜도 하트·쪽지·조명이 그대로", again.hearts == main.store.hearts and again.notes == main.store.notes and again.mood == 2)
	# 마우스를 올리면 떠오른다 — 앞에 선 사람은 잠깐 문 쪽으로 보내 둔다
	for p in main.crowd.people:
		p.path.clear()
		p.pos = Hall.center(Vector2i(22, 3))
		p.wait = 99.0
		p.talk = 5.0
	await free_mouse()
	var over := -1
	for i in main.layout.frames.size():
		var m := Hall.frame_mount(main.layout, main.layout.frames[i])
		var p := screen(m.pos + Vector3(0, 1.5, 0))
		if not main.camera.is_position_behind(m.pos) and root.get_visible_rect().grow(-140).has_point(p) and main._hit(p).get("frame", -1) == i:
			over = i
			point(p)
	await wait(12)
	check("마우스를 올린 작품이 떠오른다", over >= 0 and main._hover == over and main.room._frames[over].lift > 0.5)
	await free_mouse()
	# 지도를 눌러 걷기
	if not main.ui.menu:
		await button("menu")
	await wait(4)
	var map: MiniMap = main.ui.map
	var f: Array = map._plan.fit()
	await click(map._plan.global_position + f[0] + Vector2(5.5, 7.5) * f[1])
	check("지도를 누르면 그쪽으로 걷는다", not main.path.is_empty())
	await until(func() -> bool: return main.path.is_empty())
	check("그 자리에 닿는다 %s" % Hall.to_cell(main.pos), Hall.to_cell(main.pos) == Vector2i(5, 7))
	# 다 보기
	for i in main.order:
		main.seen[i] = true
	main.seen.erase(main.order[-1])
	main.walk_to_frame(main.order[-1])
	check("모두 보면 끝 장면", await until(func() -> bool: return main.seen.size() == main.order.size(), 700))
	await wait(20)
	check("마지막 작품을 보는 동안에는 방해하지 않는다", main._ending and main.near >= 0 and main.lights.power[main.near] > 1.2)
	await stand(Hall.center(Vector2i(5, 7)), 0.0)
	check("눈을 떼면 마무리 조명", await until(func() -> bool: return not main._ending))
	await wait(20)
	await shot("6-all")


# ── 사람·의자·가벽·사진 찍기 ──────────────────────────────

func bodies() -> void:
	await wait(100)
	for i in main.crowd.people.size(): # 다른 사람이 누르는 곳을 가리지 않게 멀리 세워 둔다
		var o: Dictionary = main.crowd.people[i]
		main.crowd._rise(o)
		o.path.clear()
		o.pos = Hall.center(Vector2i(20 + i, 2 + i % 2 * 5))
		o.wait = 999.0
	var p: Dictionary = main.crowd.people[0]
	main.crowd._rise(p)
	p.pos = Hall.center(Vector2i(5, 2))
	p.path.clear()
	p.wait = 99.0
	await stand(p.pos + Vector3(-0.3, 0, 1.8), 0.0)
	await click(screen(p.pos + Vector3(0, 1.2, 0)))
	check("사람을 누르면 인사한다", p.met)
	await wait(10)
	await shot("7-hello")
	await wait(100)
	await stand(p.pos + Vector3(0, 0, 1.6), 0.0)
	await button("act")
	check("같이 보자고 하면 함께 다닌다", p.mate)
	await wait(50)
	main.walk_to_frame(main.order[3])
	await until(func() -> bool: return main.near >= 0 and main.path.is_empty())
	await until(func() -> bool: return p.path.is_empty() and p.at == main.near)
	check("작품 앞에 나란히 선다 %.1fm" % p.pos.distance_to(main.pos), p.pos.distance_to(main.pos) < 1.9 and p.at == main.near)
	await wait(12)
	await shot("8-together")
	# 의자
	await stand(Hall.center(Vector2i(5, 7)), 0.0)
	main.crowd.talk(p)
	var b := Hall.benches(main.layout)[0]
	await click(screen(Vector3(Hall.bench_rect(b).get_center().x, 0.42, Hall.bench_rect(b).get_center().y)))
	check("의자를 누르면 가서 앉는다", await until(func() -> bool: return main.acts.state == "sit"))
	await wait(50)
	main.yaw += 2.5
	await wait(30)
	check("앉은 자세", main.visitor.seated() > 0.95)
	await shot("9-sit")
	await button("act")
	await wait(20)
	check("일어난다", main.acts.state == "" and main.visitor.seated() < 0.2)
	# 가벽 밀기
	await stand(Hall.center(Vector2i(14, 8)) + Vector3(0.6, 0, 0), 0.0)
	var was: Dictionary = main.layout.partitions[0].duplicate()
	main.store.hearts[Store.tag(main.layout, main.near)] = true
	main._marked()
	await wait(6)
	await button("push")
	check("미는 자세로 다가간다", main.acts.state in ["reach", "push"])
	await until(func() -> bool: return main.acts.state == "push" and main.acts._t > 0.45)
	await shot("10-push")
	await until(func() -> bool: return main.acts.state == "")
	check("한 칸 밀린다 %s → %s" % [was, main.layout.partitions[0]], main.layout.partitions[0].y == was.y - 1)
	check("걸린 작품의 하트도 따라간다", main.store.hearts.size() == 1 and main.store.hearts.has(Store.tag(main.layout, main.layout.frames.find_custom(func(q: Dictionary) -> bool: return q.x == was.x and q.y == was.y - 1 and q.face == "down"))))
	await wait(8)
	key(KEY_E)
	await until(func() -> bool: return main.layout.partitions[0].y <= was.y - 2)
	await until(func() -> bool: return main.acts.state == "", 200)
	key(KEY_E, false)
	check("누르고 있으면 막힐 때까지 민다 %s" % main.layout.partitions[0], main.layout.partitions[0].y < was.y - 1 and Hall.problem(main.layout) == "")
	check("민 뒤에도 벽 속에 있지 않다", Hall.push_out(main.layout, main.pos).distance_to(main.pos) < 0.02)
	# 사진 찍기
	await stand(Hall.center(Vector2i(4, 7)), -0.55)
	p.pos = main.pos + Vector3(0, 0, -3.0).rotated(Vector3.UP, main.yaw + 0.10)
	p.mate = false
	p.path.clear()
	main.crowd._rise(p)
	p.wait = 99.0
	await button("shoot")
	await wait(24)
	check("사진 찍기 화면", main.shooting and not main.ui._edge.is_visible_in_tree())
	check("카메라를 보고 손을 흔든다", p.body.pose.wave == 1.0)
	await shot("11-finder")
	RenderingServer.render_loop_enabled = true
	await tap(KEY_SPACE)
	await wait(4)
	RenderingServer.render_loop_enabled = false
	await wait(32)
	check("사진 파일이 생긴다", main._shot != "" and FileAccess.file_exists(main._shot))
	var kept := Image.load_from_file(main._shot)
	check("찍힌 사진 크기 %s" % kept.get_size(), kept.get_width() > 300 and kept.get_height() > 300)
	await shot("12-print")
	var frames: Array = main.layout.frames.map(func(q: Dictionary) -> int: return q.photoId)
	var hang: Button = main.ui.finder._to_wall
	check("'벽에 걸기'가 화면 안에", root.get_visible_rect().encloses(hang.get_global_rect()))
	await click(hang.get_global_rect().get_center())
	await until(func() -> bool: return main.layout.frames.any(func(q: Dictionary) -> bool: return q.photoId < 0))
	check("찍은 사진이 걸린다", frames.all(func(i: int) -> bool: return i == 0) and main.layout.frames.any(func(q: Dictionary) -> bool: return q.photoId < 0))
	await until(func() -> bool: return main.near >= 0 and main.path.is_empty(), 700)
	await wait(30)
	check("그 앞까지 걸어간다", main.near >= 0 and main.layout.frames[main.near].photoId < 0)
	await shot("13-hung")


# ── 작품 정보·가격·인스타그램 ─────────────────────────────

func card_button(text: String) -> void:
	for b: Button in main.ui.card.find_children("*", "Button", true, false):
		if b.text == text:
			if main.ui.card._scroll.is_ancestor_of(b):
				main.ui.card._scroll.ensure_control_visible(b)
			await wait(2)
			check("'%s' 단추가 화면 안에 보인다" % text, root.get_visible_rect().encloses(b.get_global_rect()) and main.ui.card._panel.get_global_rect().grow(1).encloses(b.get_global_rect()))
			await click(b.get_global_rect().get_center())
			return
	check("'%s' 단추를 찾는다" % text, false)


func type(k: String, text: String) -> void:
	var e: LineEdit = main.ui.card._fields[k]
	e.clear()
	for c in text:
		var ev := InputEventKey.new()
		ev.unicode = c.unicode_at(0)
		ev.pressed = true
		e.grab_focus()
		Input.parse_input_event(ev)
		await wait(1)


func prices() -> void:
	await wait(100)
	for o: Dictionary in main.crowd.people:
		o.path.clear()
		o.pos = Hall.center(Vector2i(22, 12))
		o.wait = 999.0
	await stand(Hall.center(Vector2i(14, 8)) + Vector3(0.6, 0, 0), 0.0)
	var at: int = main.near
	check("작품 앞에 선다", at >= 0)
	check("가격과 이름은 먼저 보이지 않는다 %s" % [quiet()], quiet().is_empty())
	await tap(KEY_I)
	check("I를 누르면 이름과 하트가 나온다", main.ui._work.is_visible_in_tree() and main.room._frames[at].words.visible)
	await tap(KEY_I)
	await wait(4)
	check("한 번 더 누르면 자세히", main.ui.card.visible)
	await shot("14-empty")
	await card_button("정보 고치기")
	await type("title", "겨울 숲")
	await type("price", "250000")
	check("가격에 쉼표 %s" % main.ui.card._fields.price.text, main.ui.card._fields.price.text == "250,000")
	main.ui.card._fields.size.text = "50×70cm"
	main.ui.card._fields.about.text = "눈이 그친 아침, 자작나무 사이로 빛이 들어왔어요."
	main.ui.card._fields.name.text = "양작가"
	await type("instagram", "bad id")
	await card_button("저장")
	check("잘못된 아이디는 알려 준다", main.ui.card._wrong.visible and main.store.info.is_empty())
	await shot("15-wrong")
	await type("instagram", "@my.insta")
	var before: Vector3 = main.pos
	await shot("16-edit")
	await card_button("저장")
	await wait(4)
	check("글을 쓰는 동안 걷지 않는다", main.pos.distance_to(before) < 0.01)
	check("저장된다 %s" % main.store.info, main.store.info[Store.tag(main.layout, at)].price == 250000 and main.store.artist == {"name": "양작가", "instagram": "my.insta"})
	await shot("17-info")
	await card_button("닫기")
	await wait(20)
	check("판에 가격이 보인다", main.ui._work_price.visible and main.ui._work_price.text == "250,000원")
	check("벽 이름표도 바뀐다", main.room._frames[at].marks.title == "겨울 숲" and main.room._frames[at].marks.price == 250000)
	await shot("18-tag")
	await button("about")
	await free_mouse()
	await wait(40)
	check("다시 누르면 가격이 사라진다 %s" % [quiet()], quiet().is_empty())
	await shot("18-hidden")
	await button("info")
	await wait(2)
	await card_button("정보 고치기")
	main.ui.card._scroll.ensure_control_visible(main.ui.card._sold)
	await wait(2)
	await click(main.ui.card._sold.get_global_rect().position + Vector2(20, 22))
	await shot("18a-soldbox")
	await card_button("저장")
	check("판매됨", main.store.info[Store.tag(main.layout, at)].sold)
	await card_button("닫기")
	main.first_person = true
	main.pos.z -= 1.2
	main.pitch = -0.32
	main.yaw = -0.25
	await wait(30)
	await shot("19-sold")
	main.first_person = false
	main.pitch = 0.0
	for i: int in [0, 3, 5]:
		main.store.info[Store.tag(main.layout, i)] = Store.tidy({"title": ["강가의 새벽", "", "", "먼 산", "", "창문 빛"][i], "price": (i + 1) * 120000})
	await button("list")
	await wait(4)
	check("작품 목록과 가격", main.ui.card.visible)
	await shot("20-list")
	var row: Button = main.ui.card.find_children("*", "Button", true, false).filter(func(b: Button) -> bool: return b.has_meta("work"))[2]
	var to: int = row.get_meta("work")
	await click(row.get_global_rect().get_center())
	check("목록에서 누르면 그 작품으로 걷는다", main.goal == to and not main.path.is_empty() and not main.ui.card.visible)
	var again := Store.new(main.store.file)
	again.read()
	check("다시 켜도 가격과 작가 정보가 그대로", again.info[Store.tag(main.layout, at)] == main.store.info[Store.tag(main.layout, at)] and again.artist == main.store.artist)
	await stand(Hall.center(Vector2i(14, 12)), -1.2)
	await wait(20)
	var s: Array = Hall.HALLS.hall2.sign
	var wall := Hall.center(Vector2i(s[0][0], s[0][1])) + Vector3(-Hall.CELL / 2.0, 1.5, 0.4)
	await click(screen(wall))
	check("입구 글자를 누르면 목록이 열린다", main.ui.card.visible)
	main.ui.card.close()
	await wait(4)
	await shot("21-sign")
	# 다른 작가의 전시를 볼 때 — 고칠 수 없고, 문의할 수 있다
	main.ui.card.open_work({"i": at, "title": "겨울 숲", "price": 250000, "sold": false, "size": "50×70cm", "about": ""}, main.store.artist, false)
	await wait(4)
	var texts: Array = main.ui.card.find_children("*", "Button", true, false).map(func(b: Button) -> String: return b.text)
	check("관람객에게는 문의만 %s" % [texts], texts.has("이 작품 구매 문의하기") and not texts.has("정보 고치기"))
	await shot("22-visitor")
