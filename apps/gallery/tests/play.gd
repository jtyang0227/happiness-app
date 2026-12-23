extends SceneTree
## 만지고 반응하는 것들 — 진짜 마우스·키 입력으로 눌러 보며 찍는다.
## xvfb-run -a godot --path apps/gallery --fixed-fps 30 --rendering-driver opengl3 --script res://tests/play.gd -- --out=/tmp/play [--part=1|2|3]
## 4는 로그인과 서버 저장 — 로컬 API가 있어야 한다: --part=4 --api=http://localhost:8090/api (시험 회원을 새로 만든다)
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
	for c: Control in [ui._plate, ui.map, ui._tools, ui._walk_bar, ui._work, ui._do, ui.card, ui.account, ui.effects]:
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
	if part == 4:
		await online()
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
	# 메뉴를 부르기 전에 뜬 안내 글도 단추 줄을 가리지 않는다
	await button("menu")
	main.ui.show_hint(main.HINT_WALK)
	await button("menu")
	await wait(2)
	check("안내 글이 단추를 가리지 않는다", main.ui._tools.get_children().all(
		func(b: Button) -> bool: return not b.visible or not b.get_global_rect().intersects(main.ui._hint_box.get_global_rect())))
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
	await lamps()


# ── 빛 효과 ─────────────────────────────────────────────

func lamps() -> void:
	await tap(KEY_F)
	check("F를 누르면 빛 효과 판이 열린다", main.ui.effects.visible)
	await wait(5)
	await shot("14-effects")
	for id: String in ["fog", "dust"]:
		var was: bool = main.effects.on[id]
		var b: Button = null
		for q: Button in main.ui.effects.find_children("*", "Button", true, false):
			if q.name == id and not q.is_queued_for_deletion():
				b = q
		main.ui.effects._scroll.ensure_control_visible(b)
		await wait(2)
		await click(b.get_global_rect().get_center())
		await wait(60)
		var now: float = main.effects.now[id]
		check("%s — 누르면 바뀌고 스르륵 따라온다 %.2f" % [id, now], main.effects.on[id] != was and (now < 0.02 if was else now > 0.98))
	var kept := Store.new(main.store.file)
	kept.read()
	check("다시 켜도 그대로", kept.effects == main.effects.on and not kept.effects.fog and kept.effects.dust)
	await card_button("처음대로")
	check("처음대로", main.effects.on == Effects.defaults())
	await tap(KEY_ESCAPE)
	check("Esc로 닫힌다", not main.ui.effects.visible)


# ── 작품 정보·가격·인스타그램 ─────────────────────────────

func panel() -> SidePanel:
	for p: SidePanel in [main.ui.account, main.ui.effects]:
		if p.visible:
			return p
	return main.ui.card


func card_button(text: String) -> void:
	for b: Button in panel().find_children("*", "Button", true, false):
		if b.text == text and not b.is_queued_for_deletion():
			if panel()._scroll.is_ancestor_of(b):
				panel()._scroll.ensure_control_visible(b)
			await wait(2)
			check("'%s' 단추가 화면 안에 보인다" % text, root.get_visible_rect().encloses(b.get_global_rect()) and panel()._panel.get_global_rect().grow(1).encloses(b.get_global_rect()))
			await click(b.get_global_rect().get_center())
			return
	check("'%s' 단추를 찾는다" % text, false)


func type(k: String, text: String) -> void:
	var e: LineEdit = panel()._fields[k]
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


# ── 로그인·서버 저장 ──────────────────────────────────────

## 서버의 답은 실제 시간으로 기다린다
func soon(done: Callable, seconds := 20.0) -> bool:
	var from := Time.get_ticks_msec()
	while Time.get_ticks_msec() - from < seconds * 1000:
		if done.call():
			return true
		await process_frame
	return done.call()


func says(text: String) -> bool:
	return main.ui.account.visible and main.ui.account.find_children("*", "Label", true, false).any(func(l: Label) -> bool: return l.text.contains(text) and l.is_visible_in_tree() and not l.is_queued_for_deletion())


## 프로그램을 거치지 않고 서버에 직접 물어보기
func ask(who: Account, method: HTTPClient.Method, path: String, body: Variant = null) -> Array:
	var got := []
	who.send(method, path, body, func(code: int, data: Variant) -> void: got.assign([code, data]))
	await soon(func() -> bool: return not got.is_empty())
	return got


func jpg(color: Color, title: String) -> String:
	var img := Image.create_empty(900, 600, false, Image.FORMAT_RGB8)
	img.fill(color)
	img.fill_rect(Rect2i(300, 200, 300, 200), color.lightened(0.5))
	var path := "%s/%s.jpg" % [out, title]
	img.save_jpg(path)
	return path


func again(save: String) -> void:
	main.queue_free()
	await wait(3)
	main = load("res://scenes/main.tscn").instantiate()
	main.store = Store.new(save)
	root.add_child(main)
	await wait(10)


func online() -> void:
	var pass_word := Crypto.new().generate_random_bytes(8).hex_encode() + "Aa1!"
	var name := "gal" + Crypto.new().generate_random_bytes(5).hex_encode()
	var who := Account.new()
	who.api = main.api
	who.file = out + "/other/account.dat"
	root.add_child(who)
	var done := []
	who._request(HTTPClient.METHOD_POST, "/auth/signup", [], JSON.stringify({"email": name + "@test.dev", "password": pass_word, "name": "전시작가", "profileName": name, "termsAgreed": true}).to_utf8_buffer(), "application/json", func(code: int, _d: Variant) -> void: done.append(code))
	await soon(func() -> bool: return not done.is_empty())
	check("시험 회원 %s" % [done], done == [201])
	who.sign_in(name + "@test.dev", pass_word, func(wrong: String) -> void: done.append(wrong))
	await soon(func() -> bool: return done.size() == 2)
	for t: Array in [[Color.DARK_CYAN, "바다"], [Color.DARK_RED, "노을"]]:
		done.clear()
		who.upload(FileAccess.get_file_as_bytes(jpg(t[0], t[1])), {"title": t[1], "description": "앱에서 올린 사진"}, func(code: int, _d: Variant) -> void: done.append(code))
		await soon(func() -> bool: return not done.is_empty())
	check("앱에 올린 사진 두 장 %s" % [done], done[0] in [200, 201])

	await wait(60)
	check("로그인하라는 말이 먼저 나오지 않는다 %s" % [quiet()], quiet().is_empty())
	await button("account")
	check("이메일과 비밀번호를 묻는다", main.ui.account._fields.has("email")) # 앞서 쓴 --out 폴더면 이미 로그인되어 있다
	await type("email", name + "@test.dev")
	await type("password", "wrong-one")
	await shot("30-login")
	check("비밀번호는 가려진다", main.ui.account._fields.password.secret)
	await card_button("로그인")
	check("틀리면 서버가 적어 준 이유", await soon(func() -> bool: return main.ui.account._fields.size() == 2 and main.ui.account._wrong.visible))
	await shot("31-wrong")
	check("이메일은 남고 비밀번호는 비운다", main.ui.account._fields.email.text == name + "@test.dev" and main.ui.account._fields.password.text == "")
	await type("password", pass_word)
	await tap(KEY_ENTER)
	check("엔터로 로그인", await soon(func() -> bool: return says("아직 서버에 저장한 전시가 없어요")))
	await shot("32-home")
	check("비어 있던 작가 이름을 채운다", main.store.artist.name == "전시작가" and main.owner_name == "전시작가")
	await card_button("닫기")

	# 이 기기 사진 한 장, 앱에 올린 사진 한 장
	main.take_photos(PackedStringArray([jpg(Color.DARK_GREEN, "숲길")]))
	check("이 기기 사진을 건다", await soon(func() -> bool: return main.layout.frames.any(func(f: Dictionary) -> bool: return f.photoId < 0)))
	write_info(_at(-1), {"title": "숲길 아침", "price": 120000, "size": "A3", "about": "안개"})
	main.set_editing(true)
	await wait(4)
	var spot: int = range(main.layout.frames.size()).filter(func(i: int) -> bool: return main.layout.frames[i].photoId == 0)[0]
	main._pick(-1, spot)
	await wait(2)
	await button("photo")
	check("고르는 줄에 앱 사진이 온다", await soon(func() -> bool: return main.ui._thumbs.keys().filter(func(id: int) -> bool: return id > 0 and main.ui._thumbs[id].texture_normal).size() == 2))
	await shot("33-shelf")
	var sea: int = main.cloud.shelf.keys().filter(func(id: int) -> bool: return main.cloud.shelf[id].title == "바다")[0]
	(main.ui._strip_row.get_parent() as ScrollContainer).ensure_control_visible(main.ui._thumbs[sea])
	await wait(3)
	await click(main.ui._thumbs[sea].get_global_rect().get_center())
	check("앱 사진이 걸린다", main.layout.frames[spot].photoId == sea and main.store.web.has(sea))
	main.set_editing(false)
	await wait(4)

	await button("account")
	await soon(func() -> bool: return says("아직 서버에"))
	await card_button("지금 전시 저장하기")
	check("사진이 둘러보기에 보인다고 먼저 알린다", says("둘러보기") and says("1장"))
	await shot("34-ask")
	check("아직 아무것도 올리지 않았다", main.layout.frames.any(func(f: Dictionary) -> bool: return f.photoId < 0))
	await card_button("올리고 저장")
	await tap(KEY_ESCAPE)
	check("올리는 동안에는 닫히지 않는다", main.ui.account.visible)
	check("저장 끝", await soon(func() -> bool: return not main.ui.account.visible))
	check("이 기기 사진이 앱 사진이 됐다", main.layout.frames.all(func(f: Dictionary) -> bool: return f.photoId >= 0) and main.store.photos.is_empty() and main.store.web.size() == 2)
	var got: Array = await ask(who, HTTPClient.METHOD_GET, "/gallery/mine")
	var hung: Array = got[1].layout.frames.filter(func(f: Dictionary) -> bool: return f.photoId > 0)
	check("서버의 배치가 같다", hung.size() == 2 and got[1].layout.frames.size() == main.layout.frames.size() and got[1].published == false)
	var wood: int = main.store.web.keys().filter(func(id: int) -> bool: return id != sea)[0]
	var sent: Dictionary = got[1].photos.filter(func(p: Dictionary) -> bool: return int(p.id) == wood)[0]
	check("제목·설명·가격도 갔다 %s" % [sent.get("sale")], sent.title == "숲길 아침" and sent.description == "안개" and int(sent.sale.price) == 120000 and sent.sale.size == "A3")

	# 공개
	await button("account")
	await soon(func() -> bool: return says("내 사진 2장"))
	await shot("35-saved")
	await card_button("전시 공개하기")
	await card_button("공개하기")
	check("공개 중", await soon(func() -> bool: return says("공개 중")))
	got = await ask(who, HTTPClient.METHOD_GET, "/portfolio/%s/gallery" % name)
	check("누구나 볼 수 있다", got[0] == 200)
	await card_button("닫기")

	# 출입 토큰이 끝나도 이어진다. 앱 사진의 가격만 고치면 그것만 보낸다
	main.cloud.account._access = "expired"
	write_info(_at(sea), {"price": 90000})
	await button("account")
	check("출입 토큰을 알아서 다시 받는다", await soon(func() -> bool: return says("공개 중")))
	await card_button("지금 전시 저장하기")
	check("바뀐 게 이 기기 것이면 묻지 않고 저장", await soon(func() -> bool: return not main.ui.account.visible))
	got = await ask(who, HTTPClient.METHOD_GET, "/photos/%d" % sea)
	var sale: Array = await ask(who, HTTPClient.METHOD_GET, "/photos/%d/sale" % sea)
	check("고친 가격만 바뀐다", int(sale[1].data.price) == 90000 and got[1].data.description == "앱에서 올린 사진")

	# 다시 켜기 — 로그인도 사진도 그대로
	await again(main.store.file)
	check("다시 켜도 로그인되어 있다", main.cloud.account.is_in() and main.ui._buttons.account.text == "서버 저장")
	check("걸린 사진도 돌아온다", await soon(func() -> bool: return main.room.textures.has(sea) and main.room.textures.has(wood)))

	# 다른 기기에서 불러오기
	await again(out + "/save4b/gallery.json")
	check("새 기기는 로그인 전", not main.cloud.account.is_in())
	main.change_hall("hall1")
	await wait(60)
	await button("account")
	await type("email", name + "@test.dev")
	await type("password", pass_word)
	await card_button("로그인")
	await soon(func() -> bool: return says("내 사진 2장"))
	await card_button("지금 전시 저장하기")
	check("다른 기기에서 저장한 전시를 덮기 전에 묻는다", says("저장하지 않은 전시") and says("공개 중"))
	await shot("36-overwrite")
	await card_button("그만두기")
	await card_button("서버 전시 불러오기")
	await card_button("불러오기")
	check("불러오면 닫힌다", await soon(func() -> bool: return not main.ui.account.visible))
	check("전시장·사진·가격이 따라온다", main.layout.room == "hall2" and _at(sea) >= 0 and _at(wood) >= 0 and main._work_info(_at(wood)).price == 120000 and main._work_info(_at(wood)).title == "숲길 아침")
	check("사진 그림도 온다", await soon(func() -> bool: return main.room.textures.has(wood)))
	await stand(Hall.center(Hall.stand(main.layout.frames[_at(wood)])), 0.0)
	await wait(60)
	await shot("37-loaded")

	# 앱에서 지운 사진이 걸려 있으면
	await ask(who, HTTPClient.METHOD_DELETE, "/photos/%d" % sea)
	await button("account")
	await soon(func() -> bool: return says("공개 중"))
	await card_button("지금 전시 저장하기")
	check("지운 사진을 이름으로 알려 준다", await soon(func() -> bool: return says("바다")))
	await shot("38-gone")
	await card_button("로그아웃")
	check("로그아웃", not main.cloud.account.is_in() and main.ui.account._fields.has("email") and not FileAccess.file_exists(main.cloud.account.file) and main.ui._buttons.account.text == "로그인")
	main.ui.account.close()
	await tap(KEY_ESCAPE)
	check("다 끝나면 사진만 남는다 %s" % [quiet()], quiet().is_empty())


func write_info(i: int, what: Dictionary) -> void:
	main.save_info(main._work_info(i).merged({"i": i}, true).merged(what, true), main.store.artist)


func _at(id: int) -> int:
	for i: int in main.layout.frames.size():
		if main.layout.frames[i].photoId == id or id == -1 and main.layout.frames[i].photoId < 0:
			return i
	return -1
