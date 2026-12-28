extends SceneTree
## 화면 찍기: xvfb-run -a godot --path apps/wall --fixed-fps 30 --rendering-driver opengl3 -s res://tests/shots.gd -- --out=폴더
## 작품은 --piece=이름(scripts/piece.gd의 KINDS), 장면 이름을 주면 거기까지만 찍는다(--until=4). 찍을 때만 큰 화면을 그린다.

var out := "/tmp/wall-shots"
var main: Node
var until := ""


func _initialize() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--out="):
			out = a.trim_prefix("--out=")
		if a.begins_with("--until="):
			until = a.trim_prefix("--until=")
	DirAccess.make_dir_recursive_absolute(out)
	run.call_deferred()


func wait(seconds: float) -> void:
	for i in ceili(seconds * 30.0):
		await process_frame


func shot(name: String) -> void:
	main.field.show()
	await process_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_jpg(out.path_join(name + ".jpg"), 0.92)
	main.field.hide() # 찍지 않는 동안 큰 화면은 쉬고 계산만 한다
	print("찍음 ", name, " ", Time.get_ticks_msec() / 1000.0, "초")
	if until != "" and name.begins_with(until):
		quit()


func sweep(a: Vector2, b: Vector2, seconds: float, id := "a") -> void:
	var n := ceili(seconds * 30.0)
	for i in n + 1:
		main.hands.put(id, a.lerp(b, float(i) / n))
		await process_frame


func run() -> void:
	seed(3)
	main = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	await wait(0.8)
	await shot("0-first")
	while not main.mood.ready or main.mood.front.z >= 0.0:
		await process_frame
	await wait(2.0)
	await shot("1-asleep")
	main.mood._watch["p"] = {"x": 0.5, "left": 25.0, "near": 1.0, "fade": 8.0} # 왼쪽에 한 사람이 다가왔다
	await wait(1.6)
	await shot("2-awake")
	await sweep(Vector2(0.15, 0.55), Vector2(0.62, 0.42), 0.55)
	await shot("3-sweep")
	await wait(0.4)
	await shot("4-loose")
	await wait(1.0)
	await shot("5-settling")
	for i in 7:
		await sweep(Vector2(0.1, 0.12 + i * 0.12), Vector2(0.9, 0.2 + i * 0.1), 0.35)
		if main.mood.front.z >= 0.0:
			break
	await wait(0.45)
	await shot("6-spread")
	main.hands.lift("a")
	await wait(2.0)
	await shot("7-next")
	await wait(4.0)
	await shot("8-still")
	quit()
