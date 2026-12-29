extends SceneTree
## 멈춘 사진 검사: xvfb-run -a godot --path apps/wall --fixed-fps 30 --rendering-driver opengl3 -s res://tests/still.gd -- --out=폴더
## 손이 멈추면 어느 작품이든 같은 사진이 또렷하게 남아야 한다. 작품을 바꿔 걸고, 차례로 걸고, 화면 크기를 바꾸면서 화소를 견준다.
## 오래 걸리면 --part=hang, --part=next, --part=resize, --part=soft로 나눠 나란히 돌린다(아무것도 안 붙이면 넷 다).
## 한 작품만 고쳤으면 --only=이름으로 그 작품만 본다

var out := "/tmp/wall-still"
var part := ""
var kinds: Array = Piece.KINDS
var main: Node
var bad := 0


func _initialize() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--out="):
			out = a.trim_prefix("--out=")
		elif a.begins_with("--part="):
			part = a.trim_prefix("--part=")
		elif a.begins_with("--only="):
			kinds = [a.trim_prefix("--only=")]
	DirAccess.make_dir_recursive_absolute(out)
	run.call_deferred()


func wait(seconds: float) -> void:
	for i in ceili(seconds * 30.0):
		await process_frame


## 사진이 다 넘어가고 또렷해질 때까지. 그동안 큰 화면은 쉬고 계산만 한다
func calm() -> void:
	main.field.hide()
	await process_frame
	while not main.mood.ready or main.mood.front.z >= 0.0 or main.mood.calm < 1.0:
		await process_frame
	await wait(1.5) # 모래는 벽 끝의 마지막 알갱이가 앉을 때까지 조금 더 걸린다


func grab(name: String) -> Image:
	main.field.show()
	await process_frame
	await RenderingServer.frame_post_draw
	var img := root.get_texture().get_image()
	img.save_jpg(out.path_join(name + ".jpg"), 0.92)
	return img


func gap(a: Image, b: Image) -> int:
	var most := 0
	for y in range(0, a.get_height(), 5):
		for x in range(0, a.get_width(), 5):
			var p := a.get_pixel(x, y)
			var q := b.get_pixel(x, y)
			most = maxi(most, roundi(maxf(absf(p.r - q.r), maxf(absf(p.g - q.g), absf(p.b - q.b))) * 255.0))
	return most


## 화면이 걸려 있어야 할 사진과 얼마나 다른가. 사진이 놓인 자리만 32칸으로 줄여 견준 평균
func unlike(shot: Image, hung: Dictionary) -> float:
	var photo := Photos.load_image(hung.item.path, 2048)
	var rect := Photos.place(Vector2(photo.get_size()), Vector2(shot.get_size()), hung.item.fit, hung.item.focus)
	var seen := rect.intersection(Rect2(0, 0, 1, 1))
	photo = photo.get_region(Rect2i((seen.position - rect.position) / rect.size * Vector2(photo.get_size()), seen.size / rect.size * Vector2(photo.get_size())))
	shot = shot.get_region(Rect2i(seen.position * Vector2(shot.get_size()), seen.size * Vector2(shot.get_size())))
	var sum := 0.0
	for img: Image in [photo, shot]:
		img.convert(Image.FORMAT_RGB8)
		img.resize(32, 32, Image.INTERPOLATE_LANCZOS)
	for i in 1024:
		var p := photo.get_pixel(i % 32, i / 32)
		var q := shot.get_pixel(i % 32, i / 32)
		sum += absf(p.r - q.r) + absf(p.g - q.g) + absf(p.b - q.b)
	return sum / 3072.0 * 255.0


## 다음 사진으로 넘기고 또렷해질 때까지 기다린다
func turn() -> void:
	main._do("next")
	await wait(0.2)
	await calm()


func check(name: String, pass_: bool) -> void:
	print(("통과  " if pass_ else "실패  ") + name)
	bad += 0 if pass_ else 1


func swap(kind: String) -> void:
	main._do(kind)
	while main.field.get_script().get_global_name().to_lower() != {"sand": "field"}.get(kind, kind):
		await process_frame


## 사진이 오래 또렷하면 계산까지 모두 쉬고, 손이 닿으면 곧바로 깨어나야 한다
func nap(kind: String, still: Image) -> void:
	main.field._still = Piece.REST_AFTER
	await wait(0.1)
	check("%s: 사진이 또렷하면 모두 쉰다" % kind, busy() == 0)
	for i in 14:
		main.hands.put("a", Vector2(0.5 + i * 0.05, 0.45 + 0.1 * sin(i * 0.6)))
		await process_frame
	var woke := await grab("2-%s-woke" % kind)
	check("%s: 쉬다가도 손이 닿으면 깨어난다 (차이 %d)" % [kind, gap(still, woke)], busy() > 0 and gap(still, woke) > 24)
	main.hands.lift("a")
	await wait(0.8) # 떼어 낸 손의 자취가 사라질 때까지
	main.mood.settle()
	await wait(1.5)


## 매 프레임 그리고 있는 쪽의 수
func busy() -> int:
	return main.field._pages.values().filter(func(v: SubViewport) -> bool: return v.render_target_update_mode == SubViewport.UPDATE_ALWAYS).size()


func run() -> void:
	seed(3)
	main = load("res://scenes/main.tscn").instantiate()
	main._steady = true # 이 기계가 느려도 촘촘함은 검사가 바꿀 때만 바뀐다
	root.add_child(main)
	await wait(0.8)
	main.mood._watch["p"] = {"x": 0.9, "left": 900.0, "near": 1.0, "fade": 8.0}
	await calm()
	for step: Callable in [hang, next, resize, soft]:
		if part in ["", step.get_method()]:
			await step.call()
	quit(1 if bad else 0)


## 작품을 바꿔 거는 순간에도, 그 작품이 멈춘 뒤에도 같은 사진이다
func hang() -> void:
	var first := await grab("0-sand")
	for kind: String in kinds.filter(func(k: String) -> bool: return k != "sand") + ["sand"]:
		await swap(kind)
		var now := await grab("1-%s" % kind)
		check("%s(으)로 바꿔 거는 순간에도 사진이 그대로다 (차이 %d)" % [kind, gap(first, now)], gap(first, now) <= 1)
		await calm()
		now = await grab("2-%s" % kind)
		check("%s: 멈춘 사진이 모래와 같다 (차이 %d)" % [kind, gap(first, now)], gap(first, now) <= 1)
		await nap(kind, first)


## 다음 사진으로 넘긴 뒤(두 번째 칸)에도 같은지. 이어서 차례로 걸기까지 본다
func next() -> void:
	var first := await grab("0-next")
	var now: Image
	for kind: String in kinds:
		await swap(kind)
		await calm()
		await turn()
		now = await grab("3-%s" % kind)
		check("%s: 다음 사진으로 넘어갔다 (차이 %d)" % [kind, gap(first, now)], gap(first, now) > 40)
		var other: String = Piece.KINDS[(Piece.KINDS.find(kind) + 1) % Piece.KINDS.size()]
		await swap(other)
		var same := await grab("4-%s" % other)
		check("%s → %s: 두 번째 칸에서 바꿔도 같은 사진이다 (차이 %d)" % [kind, other, gap(now, same)], gap(now, same) <= 1)
		first = now

	# 차례로 걸기: 사진이 또렷한 동안에만 저절로 바뀐다
	await calm()
	first = await grab("5-before")
	var was: String = main.set_.piece
	main.set_.tour = true
	main._turns = main.TURNS
	await wait(0.2)
	check("차례로 걸면 다음 작품으로 바뀐다", main.set_.piece != was)
	now = await grab("5-tour")
	check("차례로 바뀌는 순간에도 사진이 그대로다 (차이 %d)" % gap(first, now), gap(first, now) <= 1)
	main.set_.tour = false


## 컴퓨터가 버거워 성기게 그리거나 창 크기가 바뀌면 작품은 계산을 처음부터 다시 한다.
## 두 칸 가운데 어느 칸의 사진이 걸려 있어도 그 사진이 그대로 남아야 한다
func resize() -> void:
	for kind: String in kinds:
		await swap(kind)
		await turn()
		var first := await grab("6-%s" % kind)
		main.field.rows = main.field.steps[-1]
		main._place(main.field.wall)
		await wait(0.1)
		var now := await grab("6-%s-coarse" % kind)
		check("%s: 걸린 채로 가장 성기게 바꿔도 같은 사진이다 (차이 %d)" % [kind, gap(first, now)], gap(first, now) <= 1)
		await turn()
		if main.mood.goal > 0.5:
			await turn()
		var hung: Dictionary = main._shown[1 - int(main.mood.goal)]
		root.size = Vector2i(600, 800)
		await wait(0.1)
		var off := unlike(await grab("7-%s-tall" % kind), hung)
		check("%s: 걸린 채로 벽을 세로로 바꿔도 같은 사진이다 (평균 차이 %.1f)" % [kind, off], off < 3.0)
		root.size = Vector2i(1280, 720)
		await calm()


## 두 장면이 얼마나 다른가. 64칸으로 줄여 견준 평균
func drift(a: Image, b: Image) -> float:
	var sum := 0.0
	var small: Array[Image] = []
	for img: Image in [a, b]:
		var s: Image = img.duplicate()
		s.convert(Image.FORMAT_RGB8)
		s.resize(64, 36, Image.INTERPOLATE_LANCZOS)
		small.append(s)
	for i in 64 * 36:
		var p := small[0].get_pixel(i % 64, i / 64)
		var q := small[1].get_pixel(i % 64, i / 64)
		sum += absf(p.r - q.r) + absf(p.g - q.g) + absf(p.b - q.b)
	return sum / (64.0 * 36.0 * 3.0) * 255.0


## 버거운 기기는 작품이 움직이는 중에도 마지막 그림만 성기게 그린다. 그때 번쩍이거나 작품이 처음으로 돌아가면 안 된다
func soft() -> void:
	for kind: String in kinds:
		await swap(kind)
		await calm()
		main.field.show()
		for i in 20:
			main.hands.put("a", Vector2(0.2 + i * 0.03, 0.45 + 0.1 * sin(i * 0.6)))
			await process_frame
		var a := await grab("8-%s-a" % kind)
		var b := await grab("8-%s-b" % kind)
		var steps := 0
		while main.field.soften():
			steps += 1
			var c := await grab("8-%s-c%d" % [kind, steps])
			check("%s: 움직이는 중에 그림만 성기게 바꿔도 이어진다 (바뀜 %.1f, 원래 흐름 %.1f)" % [kind, drift(b, c), drift(a, b)], drift(b, c) < drift(a, b) * 2.0 + 1.5)
			b = c
		check("%s: 그림만 성기게 그리는 단계 %d" % [kind, steps], steps == (0 if main.field.firm or main.field._art.is_empty() else Piece.SOFTER.size() - 1))
		main.hands.lift("a")
		await calm()
		var off := unlike(await grab("8-%s-still" % kind), main._shown[1 - int(main.mood.goal)])
		check("%s: 그러고 멈춰도 사진이 또렷하다 (평균 차이 %.1f)" % [kind, off], off < 3.0)
