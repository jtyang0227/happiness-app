extends SceneTree
## 멈춘 사진 검사: xvfb-run -a godot --path apps/wall --fixed-fps 30 --rendering-driver opengl3 -s res://tests/still.gd -- --out=폴더
## 손이 멈추면 어느 작품이든 같은 사진이 또렷하게 남아야 한다. 작품을 바꿔 걸고, 차례로 걸고, 화면 크기를 바꾸면서 화소를 견준다.

var out := "/tmp/wall-still"
var main: Node
var bad := 0


func _initialize() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--out="):
			out = a.trim_prefix("--out=")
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


func check(name: String, pass_: bool) -> void:
	print(("통과  " if pass_ else "실패  ") + name)
	bad += 0 if pass_ else 1


func swap(kind: String) -> void:
	main._do(kind)
	while main.field.get_script().get_global_name().to_lower() != {"sand": "field"}.get(kind, kind):
		await process_frame


func run() -> void:
	seed(3)
	main = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	await wait(0.8)
	main.mood._watch["p"] = {"x": 0.9, "left": 900.0, "near": 1.0, "fade": 8.0}
	await calm()
	var first := await grab("0-sand")

	for kind: String in Piece.KINDS.slice(1) + ["sand"]:
		await swap(kind)
		var now := await grab("1-%s" % kind)
		check("%s(으)로 바꿔 거는 순간에도 사진이 그대로다 (차이 %d)" % [kind, gap(first, now)], gap(first, now) <= 1)
		await calm()
		now = await grab("2-%s" % kind)
		check("%s: 멈춘 사진이 모래와 같다 (차이 %d)" % [kind, gap(first, now)], gap(first, now) <= 1)

	# 다음 사진으로 넘긴 뒤(두 번째 칸)에도 같은지
	var next: Image
	for kind: String in Piece.KINDS:
		await swap(kind)
		await calm()
		main._do("next")
		await wait(0.2)
		await calm()
		next = await grab("3-%s" % kind)
		check("%s: 다음 사진으로 넘어갔다 (차이 %d)" % [kind, gap(first, next)], gap(first, next) > 40)
		var other: String = Piece.KINDS[(Piece.KINDS.find(kind) + 1) % Piece.KINDS.size()]
		await swap(other)
		var same := await grab("4-%s" % other)
		check("%s → %s: 두 번째 칸에서 바꿔도 같은 사진이다 (차이 %d)" % [kind, other, gap(next, same)], gap(next, same) <= 1)
		first = next

	# 차례로 걸기: 사진이 또렷한 동안에만 저절로 바뀐다
	await calm()
	first = await grab("5-before")
	var was: String = main.set_.piece
	main.set_.tour = true
	main._turns = main.TURNS
	await wait(0.2)
	check("차례로 걸면 다음 작품으로 바뀐다", main.set_.piece != was)
	next = await grab("5-tour")
	check("차례로 바뀌는 순간에도 사진이 그대로다 (차이 %d)" % gap(first, next), gap(first, next) <= 1)
	main.set_.tour = false

	# 느린 컴퓨터에서 한 단계 낮춰도 멈춘 사진은 그대로다
	for kind: String in Piece.KINDS:
		await swap(kind)
		main.field.rows = main.field.steps[-1]
		main.field.fit(main.get_viewport_rect().size)
		await calm()
		next = await grab("6-%s" % kind)
		check("%s: 가장 낮은 단계에서도 멈춘 사진은 같다 (차이 %d)" % [kind, gap(first, next)], gap(first, next) <= 1)
	quit(1 if bad else 0)
