extends "res://tests/play.gd"
## 걷다가 작품을 볼 때 방향 바꾸기 — 마우스와 손가락으로 끌어 보고 각도를 잰다.
## xvfb-run -a godot --path apps/gallery --fixed-fps 30 --rendering-driver opengl3 --script res://tests/turn.gd -- --out=/tmp/turn
var _finger := false


func press(at: Vector2, down: bool) -> void:
	if not _finger:
		point(at)
		mouse(at, down)
		return
	var e := InputEventScreenTouch.new()
	e.index = 0
	e.pressed = down
	e.position = root.get_final_transform() * at
	Input.parse_input_event(e)


func slide(from: Vector2, to: Vector2, n: int) -> void:
	press(from, true)
	await wait(1)
	for i in n:
		var at := from.lerp(to, (i + 1.0) / n)
		var by := (to - from) / n
		var e: InputEvent = InputEventScreenDrag.new() if _finger else InputEventMouseMotion.new()
		if _finger:
			e.index = 0
		e.position = root.get_final_transform() * at
		e.relative = root.get_final_transform().basis_xform(by)
		Input.parse_input_event(e)
		await wait(1)


func run() -> void:
	await wait(20)
	RenderingServer.render_loop_enabled = false
	for finger in [false, true]:
		_finger = finger
		await turns("손가락" if finger else "마우스")
	print("방향 바꾸기 결과: 실패 %d" % bad)
	quit(1 if bad else 0)


func turns(who: String) -> void:
	var size := root.get_visible_rect().size
	var mid := size * Vector2(0.5, 0.45)
	var wide := Vector2(size.x * 0.3, 0)
	main.walk_to_frame(main.order[0])
	await until(func() -> bool: return main.path.is_empty() and main.near == main.order[0])
	# 다가서자마자(아직 작품 쪽으로 돌아서는 중) 아주 천천히 끌어도 끌려오지 않는다
	var from: float = main.yaw
	await slide(mid - wide, mid + wide, 160)
	press(mid + wide, false)
	var by: float = main.yaw - from
	await wait(45)
	check("%s — 작품 앞에서 천천히 끌어도 돌아간다 %.0f°" % [who, rad_to_deg(by)], by > 1.0)
	check("%s — 놓아도 작품 쪽으로 끌려오지 않는다 %.0f°" % [who, rad_to_deg((main.yaw - from))], (main.yaw - from) > by - 0.05)
	check("%s — 고개를 돌리는 동안 카메라가 제자리다" % who, main._run < 0.75)
	# 작품 앞에서 휙 끌면 반쯤 돌아선다
	main.walk_to_frame(main.order[1])
	await until(func() -> bool: return main.path.is_empty() and main.near == main.order[1])
	await wait(40)
	from = main.yaw
	await slide(mid - wide, mid + wide, 6)
	press(mid + wide, false)
	await wait(60)
	check("%s — 휙 끌면 크게 돌아선다 %.0f°" % [who, rad_to_deg(main.yaw - from)], main.yaw - from > 1.6 and main.yaw - from < 5.0)
	check("%s — 작품을 옆으로 넘기지 않는다" % who, main.path.is_empty() and main.goal < 0)
	# 걸어가는 동안 돌려도 도로 돌아오지 않는다
	main.walk_to_frame(main.order[posmod(main.order.size() / 2, main.order.size())])
	await wait(10)
	from = main.yaw
	await slide(mid + wide, mid - wide, 12)
	await wait(12)
	press(mid - wide, false)
	var now: float = main.yaw
	await wait(20)
	check("%s — 걷는 동안 돌린 쪽을 그대로 본다" % who, now < from - 1.0 and absf(main.yaw - now) < 0.1 and not main.path.is_empty())
	# 돌아서서 앞으로 걸으면 보는 쪽 그대로 간다
	main.path.clear()
	main.goal = -1
	var at: Vector3 = main.pos
	key(KEY_W)
	await wait(12)
	key(KEY_W, false)
	var gone: Vector3 = main.pos - at
	var look := -(main.camera as Camera3D).global_basis.z
	check("%s — 걷는 쪽이 화면 가운데다" % who, Vector2(gone.x, gone.z).normalized().dot(Vector2(look.x, look.z).normalized()) > 0.97 or gone.length() < 0.1)
	await wait(5)
