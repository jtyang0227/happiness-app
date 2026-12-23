extends SceneTree
## 움직이는 모습 찍기(소리 포함): xvfb-run -a godot --path apps/wall --resolution 1280x720 --fixed-fps 30 --write-movie /tmp/wall.avi --rendering-driver opengl3 -s res://tests/film.gd

var main: Node


func _initialize() -> void:
	run.call_deferred()


func wait(seconds: float) -> void:
	for i in ceili(seconds * 30.0):
		await process_frame


## 손이 점들을 부드럽게 지나간다
func glide(id: String, points: Array, seconds: float) -> void:
	var c := Curve2D.new()
	for i in points.size():
		var way: Vector2 = (points[mini(i + 1, points.size() - 1)] - points[maxi(i - 1, 0)]) * 0.2
		c.add_point(points[i] * 1000.0, -way * 1000.0, way * 1000.0)
	var n := ceili(seconds * 30.0)
	for i in n + 1:
		main.hands.put(id, c.sample_baked(c.get_baked_length() * smoothstep(0.0, 1.0, float(i) / n)) / 1000.0)
		await process_frame


func run() -> void:
	seed(3)
	main = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	await wait(4.5)
	main.mood._watch["p"] = {"x": 0.6, "left": 30.0, "near": 1.0, "fade": 8.0}
	await wait(2.0)
	await glide("a", [Vector2(0.18, 0.6), Vector2(0.4, 0.45), Vector2(0.68, 0.5)], 1.1)
	await wait(1.4)
	await glide("a", [Vector2(0.68, 0.5), Vector2(0.75, 0.25), Vector2(0.5, 0.2), Vector2(0.3, 0.35), Vector2(0.35, 0.65)], 1.6)
	glide("b", [Vector2(0.95, 0.75), Vector2(0.75, 0.6), Vector2(0.6, 0.8), Vector2(0.8, 0.9)], 1.8)
	await glide("a", [Vector2(0.35, 0.65), Vector2(0.15, 0.8), Vector2(0.4, 0.85), Vector2(0.55, 0.4)], 1.8)
	main.hands.lift("b")
	await wait(5.5)
	await glide("a", [Vector2(0.55, 0.4), Vector2(0.3, 0.55), Vector2(0.1, 0.4)], 0.9)
	main.hands.lift("a")
	await wait(1.6)
	quit()
