extends SceneTree
## 빛 효과 비교: xvfb-run -a godot --path apps/wall --fixed-fps 30 --rendering-driver opengl3 -s res://tests/effects.gd -- --out=폴더
## 작품마다 같은 순간을 효과 없이·하나씩·둘 다로 찍고, 멈춘 사진은 효과가 켜져 있어도 그대로인지 잰다. 하나만 볼 때는 --piece=silk

var out := "/tmp/wall-fx"
var main: Node
var only := ""
var bad := 0


func _initialize() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--out="):
			out = a.trim_prefix("--out=")
		if a.begins_with("--piece="):
			only = a.trim_prefix("--piece=")
	DirAccess.make_dir_recursive_absolute(out)
	run.call_deferred()


func wait(seconds: float) -> void:
	for i in ceili(seconds * 30.0):
		await process_frame


func look(bloom: bool, edge: bool) -> Image:
	main.field.glow(bloom, edge)
	RenderingServer.force_draw(false)
	return root.get_texture().get_image()


## 같은 순간(시간을 흘리지 않고)을 네 가지로
func four(name: String) -> Array:
	var r := []
	main.field.show()
	await process_frame
	await RenderingServer.frame_post_draw
	main.field.rest(true)
	for c: Array in [["off", false, false], ["bloom", true, false], ["edge", false, true], ["both", true, true]]:
		var img := look(c[1], c[2])
		img.save_jpg(out.path_join("%s-%s.jpg" % [name, c[0]]), 0.92)
		r.append(img)
	main.field.rest(false)
	main.field.hide()
	return r


func gap(a: Image, b: Image) -> int:
	var most := 0
	for y in range(0, a.get_height(), 7):
		for x in range(0, a.get_width(), 7):
			var p := a.get_pixel(x, y)
			var q := b.get_pixel(x, y)
			most = maxi(most, roundi(maxf(absf(p.r - q.r), maxf(absf(p.g - q.g), absf(p.b - q.b))) * 255.0))
	return most


## 번지는 빛은 사진의 밝은 자리에서만 난다. 밤 풍경으로 재면 작품이 아니라 사진을 재는 셈이라 해가 든 두 장만 건다
func sunlit() -> void:
	main.field.hide()
	main.photos.items = main.photos.items.filter(func(p: Dictionary) -> bool: return "언덕" in p.path or "바다" in p.path)
	main.photos.at = -1
	for i in 2:
		while not main.mood.ready:
			await process_frame
		main._do("next")
		await process_frame
		while not main.mood.ready or main.mood.front.z >= 0.0:
			await process_frame


func check(name: String, pass_: bool) -> void:
	print(("통과  " if pass_ else "실패  ") + name)
	bad += 0 if pass_ else 1


func run() -> void:
	seed(3)
	main = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	var kinds: Array = Piece.KINDS if only == "" else [only]
	await wait(0.8)
	await sunlit()
	for kind: String in kinds:
		if main.set_.piece != kind:
			main._do(kind)
		main.field.hide() # 재지 않는 동안 큰 화면은 쉬고 계산만 한다
		await wait(0.2)
		while not main.mood.ready or main.mood.front.z >= 0.0:
			await process_frame
		main.mood._watch["p"] = {"x": 0.9, "left": 60.0, "near": 1.0, "fade": 8.0}
		await wait(2.0)
		for i in 18:
			main.hands.put("a", Vector2(0.15, 0.55).lerp(Vector2(0.62, 0.42), i / 17.0))
			await process_frame
		await wait(0.3)
		var loose: Array = await four(kind + "-loose")
		if kind != "ink": # 한지에 스민 먹은 빛나지 않는다 — 번질 빛이 없는 것이 맞다
			check("%s: 흩어질 때 번지는 빛이 보인다 (차이 %d)" % [kind, gap(loose[0], loose[1])], gap(loose[0], loose[1]) > 12)
		check("%s: 만질 때 가장자리가 가라앉는다 (차이 %d)" % [kind, gap(loose[0], loose[2])], gap(loose[0], loose[2]) > 12)
		main.hands.lift("a")
		while main.mood.calm < 1.0:
			await process_frame
		await wait(1.0)
		var still: Array = await four(kind + "-still")
		check("%s: 멈춘 사진은 효과가 켜져 있어도 그대로다 (차이 %d)" % [kind, gap(still[0], still[3])], gap(still[0], still[3]) == 0)
	quit(1 if bad else 0)
