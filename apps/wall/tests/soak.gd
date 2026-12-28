extends SceneTree
## 오래 켜 두기: 작은 창에서 손 여럿이 쉬지 않고 휘젓게 하고 메모리가 늘지 않는지 본다.
## xvfb-run -a godot --path apps/wall --resolution 320x180 --fixed-fps 30 --rendering-driver opengl3 -s res://tests/soak.gd -- --rows=60 --minutes=60(벽 시간)
## 작품은 --piece=이름(scripts/piece.gd의 KINDS), 차례로 바꿔 거는 것은 --save로 준 설정에 "tour": true

func _initialize() -> void:
	run.call_deferred()


func run() -> void:
	var minutes := 30.0
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--minutes="):
			minutes = a.trim_prefix("--minutes=").to_float()
	var main: Node = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	var turns := [0]
	main.mood.turned.connect(func() -> void: turns[0] += 1)
	var total := int(minutes * 1800)
	var early := 0
	var things := 0
	for i in total:
		var t := i / 30.0
		if fmod(t, 40.0) < 22.0: # 22초 놀고 18초 쉰다
			for h in 4:
				main.hands.put("s%d" % h, Vector2(0.5 + 0.45 * sin(t * (2.1 + h * 0.37) + h), 0.5 + 0.42 * sin(t * (1.3 + h * 0.21) + h * 2)))
		else:
			main.hands.keep("s", [])
		if i % (total / 10) == 0 or i == total - 1:
			var now := OS.get_static_memory_usage() / 1048576
			if i == total / 10:
				early = now
				things = int(Performance.get_monitor(Performance.OBJECT_COUNT))
			print("%5.1f분  메모리 %d MB  그림 %d MB  물건 %d  넘긴 사진 %d" % [t / 60, now, Performance.get_monitor(Performance.RENDER_TEXTURE_MEM_USED) / 1048576, Performance.get_monitor(Performance.OBJECT_COUNT), turns[0]])
		await process_frame
	while not main.mood.ready: # 다음 사진을 읽는 동안에는 그 사진만큼(약 50 MB) 잠깐 더 쓴다
		await process_frame
	await process_frame
	var end := OS.get_static_memory_usage() / 1048576
	var more := int(Performance.get_monitor(Performance.OBJECT_COUNT)) - things
	var ok: bool = end - early < 20 and more < 12 and turns[0] > 2
	print("통과" if ok else "실패: 쌓이는 것이 있다", "  메모리 %d → %d MB, 물건 %+d" % [early, end, more])
	quit(0 if ok else 1)
