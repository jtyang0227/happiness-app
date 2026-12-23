extends SceneTree
## 빛 효과 비교 — 같은 자리에서 하나씩 켜 보며 찍고, 사진 색이 그대로인지 잰다.
## xvfb-run -a godot --path apps/gallery --fixed-fps 30 --rendering-driver opengl3 --script res://tests/effects.gd -- --out=/tmp/fx [--all]
var out := "/tmp/fx"
var all := false               ## 효과마다 따로 찍기
var main: Node
var bad := 0


func _initialize() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--out="):
			out = a.trim_prefix("--out=")
		all = all or a == "--all"
	DirAccess.make_dir_recursive_absolute(out)
	DirAccess.remove_absolute(out + "/save/gallery.json")
	main = load("res://scenes/main.tscn").instantiate()
	main.store = Store.new(out + "/save/gallery.json")
	main.store.layouts.hall2 = Hall.starter("hall2")
	root.add_child(main)
	run.call_deferred()


func wait(n: int) -> void:
	for i in n:
		await process_frame


func grab() -> Image:
	RenderingServer.render_loop_enabled = true # 찍을 때만 그린다
	await wait(3)
	var im := root.get_texture().get_image()
	RenderingServer.render_loop_enabled = false
	return im


func shot(name: String) -> void:
	(await grab()).save_png("%s/%s.png" % [out, name])


func check(what: String, ok: bool) -> void:
	print("%s %s" % ["통과" if ok else "실패", what])
	bad += 0 if ok else 1


func only(ids: Array) -> void:
	for id: String in main.effects.on:
		main.effects.on[id] = id in ids


## 작품 앞에 똑바로 서서 사진 안쪽을 잘라 온다
func photo_pixels(i: int) -> Image:
	var im := await grab()
	var f: Dictionary = main.room._frames[i]
	var half: Vector2 = f.size * 0.34
	var a: Vector2 = main.camera.unproject_position(f.node.to_global(Vector3(-half.x, main.room.HANG_Y + half.y, 0.02)))
	var b: Vector2 = main.camera.unproject_position(f.node.to_global(Vector3(half.x, main.room.HANG_Y - half.y, 0.02)))
	var t := root.get_final_transform()
	return im.get_region(Rect2i(Rect2(t * a, t * b - t * a).abs()))


func seen(i: int) -> bool:
	var f: Dictionary = main.room._frames[i]
	var at: Vector3 = f.node.to_global(Vector3(0, main.room.HANG_Y, 0.02))
	if not main.camera.is_position_in_frustum(at) or (main.camera.global_position - at).dot(f.node.global_basis.z) < 0.5:
		return false
	return Rect2(Vector2.ZERO, root.get_visible_rect().size).grow(-60).has_point(main.camera.unproject_position(at)) and at.distance_to(main.camera.global_position) < 16.0


func apart(a: Image, b: Image) -> int:
	var most := 0
	var x := a.get_data()
	var y := b.get_data()
	if x.size() != y.size() or x.is_empty():
		return 999
	for i in x.size():
		most = maxi(most, absi(x[i] - y[i]))
	return most


func run() -> void:
	await wait(4)
	main.crowd.set_process(false)
	RenderingServer.render_loop_enabled = false
	var ids: Array = Effects.LIST.map(func(it: Dictionary) -> String: return it.id)
	main.first_person = false
	main.lights.mood = 1
	var best := ids.filter(func(id: String) -> bool: return Effects.defaults()[id])
	var spots := {"hall": [Hall.center(Vector2i(20, 5)), 0.9], "door": [Hall.center(Vector2i(8, 8)), 0.4]}
	for name: String in spots:
		main.pos = spots[name][0]
		main.yaw = spots[name][1]
		main._cam_ready = false
		for k: Array in [["off", []], ["best", best], ["all", ids]] + (ids.map(func(id: String) -> Array: return ["only-" + id, [id]]) if all else []):
			only(k[1])
			await wait(50)
			await shot("%s-%s" % [name, k[0]])
	# 멀리서 봐도 빛줄기·먼지·번짐이 사진 위에 겹치지 않는다(가장 어두운 분위기에서)
	main.crowd.visible = false
	main.lights.mood = 2
	only([])
	await wait(90)
	var plain := {}
	for i in main.room._frames.size():
		if seen(i):
			plain[i] = await photo_pixels(i)
	check("멀리서 보이는 작품 %d점" % plain.size(), plain.size() >= 2)
	for id: String in ["rays", "dust", "bloom", "fog"]:
		only([id])
		await wait(60)
		var worst := 0
		for i: int in plain:
			worst = maxi(worst, apart(plain[i], await photo_pixels(i)))
		check("멀리서 %s — 사진 색 차이 %d" % [id, worst], worst <= 1)
	main.crowd.visible = true
	only(best)
	for m in [0, 2]:
		main.lights.mood = m
		await wait(90)
		await shot("door-mood%d" % m)
	main.lights.mood = 1
	# 작품 앞 — 어떤 효과를 켜도 사진은 한 톨도 달라지지 않는다
	main.crowd.visible = false
	main.crowd.people.clear()
	main.first_person = true
	only([])
	main.walk_to_frame(0)
	for i in 400:
		await wait(1)
		if main.path.is_empty() and main.lights.hush > 0.999:
			break
	check("작품 앞에 섰다", main.near == 0 and main.lights.hush > 0.99)
	await wait(120)
	var bare := await photo_pixels(0)
	await shot("work-off")
	for id: String in ids:
		only([id])
		await wait(60)
		var d := apart(bare, await photo_pixels(0))
		check("%s — 사진 색 차이 %d" % [id, d], d <= 1)
	only(best)
	await wait(60)
	await shot("work-best")
	main._on_ui("effects")
	await wait(10)
	await shot("panel")
	quit(bad)
