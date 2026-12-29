extends SceneTree
## 지나간 자리 검사: xvfb-run -a godot --path apps/wall --resolution 960x540 --fixed-fps 30 --rendering-driver opengl3 -s res://tests/trace.gd -- [--only=이름,이름] [--out=폴더]
## 살짝 만지다 만 자리는 지금 사진으로 모두 돌아가야 한다. 덜 돌아간 것은 사진이 또렷할 때는 안 보이다가 다음 손길에 얼룩으로 드러난다.
## 주황 한 장 뒤에 청록 한 장을 걸고, 왼쪽을 만지다 멈춘 다음 오른쪽 끝을 만지는 동안 왼쪽에 청록이 남아 있는지 센다.
## 이어서 손으로 쓸어 청록으로 넘긴 뒤에도 왼쪽에 주황이 남아 있는지 센다.
## 유리창은 물방울마다 늘 다음 사진이 비치는 작품이라 보지 않는다

var out := "/tmp/wall-trace"
var kinds: Array = Piece.KINDS.filter(func(k: String) -> bool: return k != "pane")
var main: Node
var bad := 0


func _initialize() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--out="):
			out = a.trim_prefix("--out=")
		elif a.begins_with("--only="):
			kinds = a.trim_prefix("--only=").split(",")
	run.call_deferred()


func wait(seconds: float) -> void:
	for i in ceili(seconds * 30.0):
		await process_frame


## 사진이 또렷해질 때까지. 그동안 큰 화면은 쉬고 계산만 한다
func calm() -> void:
	main.field.hide()
	while not main.mood.ready or main.mood.front.z >= 0.0 or main.mood.calm < 1.0:
		await process_frame
	await wait(1.0)
	main.field.show()


## 손 하나로 쓸고 뗀다
func stroke(from: Vector2, to: Vector2, seconds: float) -> void:
	var steps := ceili(seconds * 30.0)
	for i in steps + 1:
		var t := float(i) / steps
		main.hands.put("a", from.lerp(to, t) + Vector2(0.0, 0.06 * sin(t * 9.0)))
		await process_frame
	main.hands.lift("a")


## 왼쪽 절반에서 지금 걸린 사진이 아닌 빛깔이 비치는 점의 몫(천분의 몇). 줄 틈의 어둑한 데나 흰 종이는 세지 않는다
func other(name: String, teal: bool) -> float:
	await RenderingServer.frame_post_draw
	var img := root.get_texture().get_image()
	img.save_png(out.path_join(name + ".png"))
	if name.begins_with("darkroom"):
		return developed()
	if name == "kaleido-1-touch":
		return folded(img)
	var n := 0
	var all := 0
	for y in range(0, img.get_height(), 2):
		for x in range(0, img.get_width() / 2, 2):
			var c := img.get_pixel(x, y)
			var more := minf(c.g, c.b) - c.r if teal else c.r - maxf(c.g, c.b)
			all += 1
			n += 1 if more > 0.12 else 0
	return 1000.0 * n / all


## 만화경은 만지는 동안 지금 사진만 되비추고 다음 사진은 넘어갈 때만 나온다. 그래서 손이 벽을 바꿔 놓기는 했는지를 잰다
func folded(img: Image) -> float:
	var n := 0
	var all := 0
	for y in range(0, img.get_height(), 2):
		for x in range(0, img.get_width() / 2, 2):
			var c := img.get_pixel(x, y)
			all += 1
			n += 1 if maxf(absf(c.r - 0.90), maxf(absf(c.g - 0.55), absf(c.b - 0.24))) > 0.06 else 0
	return 1000.0 * n / all


## 암실은 손이 닿으면 벽이 온통 붉어져 빛깔로는 가릴 수 없다. 다음 사진이 맺힌 정도를 적어 둔 그림을 읽는다
func developed() -> float:
	var img: Image = main.field._pages.chem.get_texture().get_image()
	var n := 0
	var all := 0
	for y in range(0, img.get_height(), 2):
		for x in range(0, img.get_width() / 2, 2):
			var r := img.get_pixel(x, y).r
			all += 1
			n += 1 if (r if main.mood.goal > 0.5 else 1.0 - r) > 0.02 else 0
	return 1000.0 * n / all


func run() -> void:
	seed(3)
	var folder := out.path_join("photos")
	DirAccess.make_dir_recursive_absolute(folder)
	for i in 4:
		var flat := Image.create_empty(1280, 720, false, Image.FORMAT_RGB8)
		flat.fill(Color(0.08, 0.47, 0.51) if i % 2 else Color(0.90, 0.55, 0.24))
		flat.save_png(folder.path_join("%d.png" % i))
	main = load("res://scenes/main.tscn").instantiate()
	main._config = out.path_join("set-%s.json" % kinds[0])
	main.set_.folder = folder
	main.set_.piece = kinds[0]
	main._steady = true
	root.add_child(main)
	main.mood._watch["p"] = {"x": 0.5, "left": 900.0, "near": 1.0, "fade": 8.0}
	await wait(0.5)
	await calm()
	for kind: String in kinds:
		if kind != main.set_.piece:
			main._do(kind)
			while main.set_.piece != kind or main.field.get_script().get_global_name().to_lower() != {"sand": "field"}.get(kind, kind):
				await process_frame
			await calm()
		var goal: float = main.mood.goal
		await stroke(Vector2(0.14, 0.45), Vector2(0.28, 0.52), 1.0) # 다음 사진으로 넘어가지는 않을 만큼만
		var seen: float = await other(kind + "-1-touch", true)
		await calm()
		await stroke(Vector2(0.90, 0.40), Vector2(0.96, 0.60), 0.9)
		var left: float = await other(kind + "-2-again", true)
		var pass_: bool = main.mood.goal == goal and main.mood.front.z < 0.0 and seen > 0.5 and left < 0.05
		print("%s  %s: 만지다 만 자리에 다음 사진이 남지 않는다 (만질 때 천분의 %.1f, 뒤에 %.2f)" % ["통과" if pass_ else "실패", kind, seen, left])
		bad += 0 if pass_ else 1
		await calm()
		for i in 8: # 넘어갈 때까지 쓴다
			if main.mood.front.z < 0.0 and main.mood.goal == goal:
				await stroke(Vector2(0.1 + 0.8 * (i % 2), 0.25 + 0.07 * i), Vector2(0.9 - 0.8 * (i % 2), 0.45 + 0.07 * i), 1.2)
		await calm()
		await stroke(Vector2(0.90, 0.40), Vector2(0.96, 0.60), 0.9)
		left = await other(kind + "-3-turned", false)
		pass_ = main.mood.goal != goal and main.mood.front.z < 0.0 and left < 0.05
		print("%s  %s: 넘어간 뒤에 앞 사진이 남지 않는다 (천분의 %.2f)" % ["통과" if pass_ else "실패", kind, left])
		bad += 0 if pass_ else 1
		await calm()
		main._do("next")
		await wait(0.2)
		await calm()
	quit(1 if bad else 0)
