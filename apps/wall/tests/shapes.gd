extends SceneTree
## 벽 모양·운영 메뉴 찍기: xvfb-run -a godot --path apps/wall --resolution 720x1280 --fixed-fps 30 --rendering-driver opengl3 -s res://tests/shapes.gd -- --out=파일.jpg [--piece=이름] [--menu] [--photos=폴더]

func _initialize() -> void:
	run.call_deferred()


func run() -> void:
	seed(3)
	var args := OS.get_cmdline_user_args()
	var out := "/tmp/wall-shape.jpg"
	for a in args:
		if a.begins_with("--out="):
			out = a.trim_prefix("--out=")
	var main: Node = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	while not main.mood.ready or main.mood.front.z >= 0.0:
		await process_frame
	main.mood._watch["p"] = {"x": main.field.aspect * 0.5, "left": 25.0, "near": 1.0, "fade": 8.0}
	if args.has("--menu"):
		main._do("menu")
		main._do("marks")
	for i in 40:
		await process_frame
	for i in 16:
		main.hands.put("a", Vector2(0.2, 0.62).lerp(Vector2(0.7, 0.42), i / 15.0))
		main.hands.put("b", Vector2(0.9, 0.2).lerp(Vector2(0.75, 0.8), i / 15.0))
		await process_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_jpg(out, 0.92)
	print("찍음 ", out)
	quit()
