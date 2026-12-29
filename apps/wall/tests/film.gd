extends SceneTree
## 움직이는 모습 찍기(소리 포함). 작품마다 어울리는 손길이 따로 있다:
## xvfb-run -a godot --path apps/wall --resolution 1280x720 --fixed-fps 30 --write-movie /tmp/wall.avi --rendering-driver opengl3 -s res://tests/film.gd -- --piece=pond --save=/tmp/film.json
## 작품은 --piece=이름(아래 WAYS에 있는 것). 끝에 --rate=60을 붙이면 초당 60장으로 센다(--fixed-fps도 같이)
## --hand를 붙이면 손이 어디 있는지 흐린 고리로 보여 준다(영상에만 있고 벽에는 없다)

## 손길 한 줄씩: [하는 일, 손, 점들, 초]. go 지나간다, with 다음 줄과 함께 지나간다, ring 둥글게 돈다(가운데, 반지름, 바퀴), wait 쉰다, off 뗀다
const WAYS := {
	"prints": [
		["go", "a", [Vector2(.14, .58), Vector2(.32, .46), Vector2(.5, .5)], 1.2], ["wait", 1.5],
		["ring", "a", Vector2(.62, .5), .2, 1.0, 1.4], ["wait", 1.0],
		["with", "b", [Vector2(.1, .24), Vector2(.28, .3), Vector2(.44, .22)], 1.2],
		["go", "a", [Vector2(.62, .3), Vector2(.4, .74), Vector2(.2, .8)], 1.3], ["off", "b"], ["wait", 6.6],
		["off", "a"], ["wait", 2.4], ["go", "a", [Vector2(.7, .36), Vector2(.5, .56), Vector2(.3, .42)], 1.2], ["off", "a"], ["wait", 2.4],
	],
	"blocks": [
		["go", "a", [Vector2(.12, .34), Vector2(.3, .56), Vector2(.48, .5)], 1.8], ["wait", 1.1],
		["ring", "a", Vector2(.56, .5), .13, .8, 1.5], ["wait", .8],
		["with", "b", [Vector2(.9, .2), Vector2(.76, .34), Vector2(.62, .3)], 1.4],
		["go", "a", [Vector2(.5, .62), Vector2(.36, .76), Vector2(.2, .72)], 1.4], ["off", "b"], ["wait", 5.4],
		["off", "a"], ["wait", 2.4], ["go", "a", [Vector2(.78, .62), Vector2(.6, .46), Vector2(.4, .56)], 1.4], ["off", "a"], ["wait", 2.4],
	],
	"kaleido": [
		["go", "a", [Vector2(.2, .62), Vector2(.36, .48), Vector2(.52, .5)], 1.9], ["wait", .5],
		["ring", "a", Vector2(.52, .42), .08, 1.4, 2.6], ["wait", 2.4],
		["go", "a", [Vector2(.4, .5), Vector2(.36, .5)], .8],
		["with", "b", [Vector2(.52, .5), Vector2(.6, .34), Vector2(.72, .3)], 2.0],
		["go", "a", [Vector2(.36, .5), Vector2(.3, .62), Vector2(.22, .7)], 2.0], ["off", "b"], ["wait", 5.6],
		["off", "a"], ["wait", 2.4], ["go", "a", [Vector2(.74, .6), Vector2(.6, .44), Vector2(.44, .52)], 1.6], ["off", "a"], ["wait", 2.4],
	],
	"sand": [
		["go", "a", [Vector2(.18, .6), Vector2(.4, .45), Vector2(.68, .5)], 1.1], ["wait", 1.4],
		["go", "a", [Vector2(.68, .5), Vector2(.75, .25), Vector2(.5, .2), Vector2(.3, .35), Vector2(.35, .65)], 1.6],
		["with", "b", [Vector2(.95, .75), Vector2(.75, .6), Vector2(.6, .8), Vector2(.8, .9)], 1.8],
		["go", "a", [Vector2(.35, .65), Vector2(.15, .8), Vector2(.4, .85), Vector2(.55, .4)], 1.8], ["off", "b"], ["wait", 5.5],
		["wait", 2.0], ["go", "a", [Vector2(.55, .4), Vector2(.3, .55), Vector2(.1, .4)], .9], ["off", "a"], ["wait", 1.6],
	],
	"pond": [
		["ring", "a", Vector2(.36, .5), .27, 1.8, 3.2], ["wait", 1.0],
		["go", "a", [Vector2(.36, .23), Vector2(.52, .3), Vector2(.62, .6), Vector2(.8, .55)], 1.8], ["wait", .8],
		["with", "b", [Vector2(.12, .8), Vector2(.3, .7), Vector2(.46, .8), Vector2(.62, .72)], 2.0],
		["go", "a", [Vector2(.8, .55), Vector2(.86, .25), Vector2(.66, .2), Vector2(.5, .42)], 2.0], ["off", "b"], ["wait", 6.0],
		["off", "a"], ["wait", 2.4], ["ring", "a", Vector2(.62, .48), .2, 1.0, 1.6], ["off", "a"], ["wait", 1.8],
	],
	"silk": [
		["go", "a", [Vector2(.08, .56), Vector2(.26, .5), Vector2(.44, .52)], 1.7], ["wait", 1.0],
		["go", "a", [Vector2(.44, .52), Vector2(.34, .36), Vector2(.18, .4)], 1.2], ["wait", .7],
		["with", "b", [Vector2(.56, .5), Vector2(.7, .52), Vector2(.84, .48)], 1.5],
		["go", "a", [Vector2(.44, .5), Vector2(.3, .52), Vector2(.16, .48)], 1.5], ["wait", 1.1], ["off", "b"],
		["go", "a", [Vector2(.16, .48), Vector2(.5, .66), Vector2(.92, .7)], 1.5],
		["go", "a", [Vector2(.92, .7), Vector2(.9, .3), Vector2(.5, .2), Vector2(.12, .26)], 1.9], ["wait", 7.0],
		["off", "a"], ["wait", 2.4], ["go", "a", [Vector2(.8, .4), Vector2(.6, .5), Vector2(.42, .46)], 1.2], ["off", "a"], ["wait", 2.0],
	],
	"pane": [
		["wait", .8],
		["go", "b", [Vector2(.72, .4), Vector2(.66, .26), Vector2(.59, .36), Vector2(.64, .54), Vector2(.72, .7), Vector2(.8, .54), Vector2(.85, .36), Vector2(.78, .26), Vector2(.72, .4)], 3.0], ["off", "b"], ["wait", 2.6],
		["go", "a", [Vector2(.1, .26), Vector2(.44, .2), Vector2(.46, .38), Vector2(.12, .44), Vector2(.14, .62), Vector2(.48, .58)], 2.8], ["wait", .5],
		["go", "a", [Vector2(.48, .58), Vector2(.5, .82), Vector2(.7, .86), Vector2(.94, .72)], 1.4], ["wait", 7.0],
		["off", "a"], ["wait", 2.6], ["go", "a", [Vector2(.3, .4), Vector2(.5, .5), Vector2(.7, .42)], 1.1], ["off", "a"], ["wait", 2.0],
	],
	"scales": [
		["go", "a", [Vector2(.1, .72), Vector2(.32, .5), Vector2(.56, .3)], 1.4], ["wait", 1.2],
		["ring", "a", Vector2(.6, .52), .24, 1.2, 2.0], ["wait", .6],
		["with", "b", [Vector2(.9, .2), Vector2(.8, .5), Vector2(.88, .84)], 1.6],
		["go", "a", [Vector2(.6, .3), Vector2(.34, .3), Vector2(.14, .5), Vector2(.3, .84)], 1.6], ["off", "b"], ["wait", 5.8],
		["off", "a"], ["wait", 2.4], ["go", "a", [Vector2(.2, .36), Vector2(.44, .56), Vector2(.7, .4)], 1.2], ["off", "a"], ["wait", 1.8],
	],
	"wings": [
		["go", "a", [Vector2(.08, .62), Vector2(.28, .42), Vector2(.5, .5)], 1.3], ["wait", 1.6],
		["go", "a", [Vector2(.52, .5), Vector2(.7, .3), Vector2(.84, .5), Vector2(.7, .72)], 1.5], ["wait", 1.4],
		["with", "b", [Vector2(.1, .2), Vector2(.3, .26), Vector2(.46, .2)], 1.2],
		["go", "a", [Vector2(.6, .74), Vector2(.4, .7), Vector2(.2, .8)], 1.2], ["off", "b"], ["wait", 6.2],
		["off", "a"], ["wait", 2.2], ["go", "a", [Vector2(.16, .4), Vector2(.4, .6), Vector2(.66, .44)], 1.2], ["off", "a"], ["wait", 2.4],
	],
	"ink": [
		["go", "a", [Vector2(.12, .44), Vector2(.34, .4), Vector2(.58, .38)], 1.7], ["wait", 1.3],
		["go", "a", [Vector2(.58, .38), Vector2(.54, .62), Vector2(.34, .8)], 1.5], ["off", "a"], ["wait", 1.2],
		["ring", "b", Vector2(.76, .5), .27, 1.05, 2.4], ["off", "b"], ["wait", 6.4],
		["wait", 2.2], ["go", "a", [Vector2(.24, .3), Vector2(.4, .52), Vector2(.6, .56)], 1.4], ["off", "a"], ["wait", 2.2],
	],
	"strings": [
		["go", "a", [Vector2(.1, .46), Vector2(.3, .5), Vector2(.52, .46)], 2.6], ["wait", 1.5],
		["go", "a", [Vector2(.52, .46), Vector2(.36, .36), Vector2(.22, .4)], .9], ["wait", 1.2],
		["with", "b", [Vector2(.95, .6), Vector2(.8, .56), Vector2(.6, .62)], 1.7],
		["go", "a", [Vector2(.22, .4), Vector2(.32, .6), Vector2(.52, .54)], 1.7], ["off", "b"], ["wait", 6.0],
		["off", "a"], ["wait", 2.4], ["go", "a", [Vector2(.76, .44), Vector2(.6, .5), Vector2(.44, .46)], 1.3], ["off", "a"], ["wait", 2.4],
	],
	"oil": [
		["go", "a", [Vector2(.12, .32), Vector2(.3, .62), Vector2(.5, .4), Vector2(.7, .58)], 1.8], ["wait", .7],
		["go", "a", [Vector2(.7, .58), Vector2(.84, .32), Vector2(.6, .17), Vector2(.34, .2)], 1.6], ["off", "a"], ["wait", 2.0],
		["ring", "b", Vector2(.3, .56), .21, 1.4, 2.4], ["wait", .5],
		["with", "a", [Vector2(.95, .84), Vector2(.78, .7), Vector2(.58, .8)], 1.6],
		["go", "b", [Vector2(.28, .36), Vector2(.46, .5), Vector2(.66, .34), Vector2(.86, .44)], 1.7], ["off", "b"], ["wait", 6.4],
		["off", "a"], ["wait", 2.4], ["go", "a", [Vector2(.2, .5), Vector2(.42, .36), Vector2(.62, .52)], 1.2], ["off", "a"], ["wait", 2.2],
	],
	"darkroom": [
		["wait", 1.4], ["go", "a", [Vector2(.14, .36), Vector2(.34, .46), Vector2(.56, .4)], 2.0], ["wait", 1.8],
		["ring", "a", Vector2(.6, .56), .2, 1.3, 2.4], ["wait", 1.2],
		["with", "b", [Vector2(.94, .3), Vector2(.84, .5), Vector2(.9, .8)], 1.8],
		["go", "a", [Vector2(.5, .62), Vector2(.34, .74), Vector2(.16, .68)], 1.8], ["off", "b"], ["wait", 7.4],
		["off", "a"], ["wait", 2.4], ["go", "a", [Vector2(.3, .5), Vector2(.5, .4), Vector2(.68, .52)], 1.3], ["off", "a"], ["wait", 3.4],
	],
}

var main: Node
var rate := 30.0


func _initialize() -> void:
	run.call_deferred()


func wait(seconds: float) -> void:
	for i in ceili(seconds * rate):
		await process_frame


## 손이 점들을 부드럽게 지나간다
func glide(id: String, points: Array, seconds: float) -> void:
	var c := Curve2D.new()
	for i in points.size():
		var way: Vector2 = (points[mini(i + 1, points.size() - 1)] - points[maxi(i - 1, 0)]) * 0.2
		c.add_point(points[i] * 1000.0, -way * 1000.0, way * 1000.0)
	var n := ceili(seconds * rate)
	for i in n + 1:
		main.hands.put(id, c.sample_baked(c.get_baked_length() * smoothstep(0.0, 1.0, float(i) / n)) / 1000.0)
		await process_frame


## 손이 둥글게 돈다. 반지름은 벽 높이로 센다
func ring(id: String, middle: Vector2, wide: float, turns: float, seconds: float) -> void:
	var tall := float(root.size.y) / root.size.x
	var n := ceili(seconds * rate)
	for i in n + 1:
		var a := smoothstep(0.0, 1.0, float(i) / n) * turns * TAU - PI * 0.5
		main.hands.put(id, middle + Vector2(cos(a) * tall, sin(a)) * wide)
		await process_frame


func show_hands() -> void:
	var rings := Node2D.new()
	main.add_child(rings)
	rings.draw.connect(func() -> void:
		var k := float(root.size.y)
		for h: Dictionary in main.hands.all.values():
			var at: Vector2 = h.pos * k
			rings.draw_circle(at, k * 0.017, Color(1, 1, 1, 0.16 * h.w), true, -1.0, true)
			rings.draw_arc(at, k * 0.0225, 0, TAU, 64, Color(0, 0, 0, 0.22 * h.w), k * 0.0050, true)
			rings.draw_arc(at, k * 0.0225, 0, TAU, 64, Color(1, 1, 1, 0.80 * h.w), k * 0.0026, true))
	process_frame.connect(rings.queue_redraw)


func run() -> void:
	var piece := "sand"
	var hand := false
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--piece="):
			piece = a.trim_prefix("--piece=")
		elif a.begins_with("--rate="):
			rate = a.trim_prefix("--rate=").to_float()
		elif a == "--hand":
			hand = true
	seed(3)
	main = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	main._steady = true # 찍는 동안에는 느려도 촘촘함을 낮추지 않는다
	if hand:
		show_hands()
	await wait(3.0)
	main.mood._watch["p"] = {"x": 0.55, "left": 60.0, "near": 1.0, "fade": 8.0}
	await wait(1.8)
	for way: Array in WAYS[piece]:
		match way[0]:
			"go": await glide(way[1], way[2], way[3])
			"with": glide(way[1], way[2], way[3])
			"ring": await ring(way[1], way[2], way[3], way[4], way[5])
			"wait": await wait(way[1])
			"off": main.hands.lift(way[1])
	quit()
