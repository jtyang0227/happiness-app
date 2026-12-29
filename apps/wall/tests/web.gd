extends SceneTree
## 웹에 거는 벽(scenes/web.tscn)을 브라우저 없이 그대로 돌려 본다. 아무도 만지지 않을 때의 공연을 확인하고 찍는 데 쓴다:
## xvfb-run -a godot --path apps/wall --resolution 640x360 --fixed-fps 30 --rendering-driver opengl3 -s res://tests/web.gd -- --first=ink --out=/tmp/web
##   --piece=이름   그 작품만(없으면 차례로) · --first=이름 처음 걸 작품 · --shows=2 공연 몇 번 · --every=0.5 몇 초마다 한 장
##   --write-movie와 함께 쓰면 영상. --out을 빼면 장면 그림은 남기지 않는다 · --again 두 번째 공연부터 · --hand 손이 있는 곳을 고리로 보여 준다
##   --do=tap|hold|next|mine|weak  첫 공연 대신 톡 누르기 · 꾹 눌렀다 놓기 · 다음 작품 · 보는 사람이 고른 사진 걸기(마지막 사진이 바로 나와야 통과)
##   --do=doze  멈춘 사진은 그리기를 쉬고, 손이 닿거나 탭으로 돌아오거나 창 크기가 바뀌면 그 장부터 다시 그리는지 본다
##   --from=초 --until=초  그 사이만 찍고 끝낸다 · --photos=52 photos/의 다섯째 사진을 걸고 둘째로 넘긴다

## 화면(wallEngine.ts)이 만드는 window.happyWall과 같은 이름들
class Page extends RefCounted:
	var piece := "tour"
	var first := "sand"
	var again := false
	var ask := false
	var next := false
	var swap := false
	var tempo := 1.2
	var level := 0
	var paused := false
	var hands := ""
	var photo: Object = null
	var sound := false
	var film := false
	var log: Array[String] = []
	var clock := 0.0
	var at := 0
	var shots: Array = []
	var mine: Array[String] = []
	func note(s: String) -> void:
		log.append("%6.2f %s" % [clock, s])
	func want() -> void:
		photo = shots[at % shots.size()]
		at += 1
	func ready() -> void:
		note("ready")
	func shown(id: String) -> void:
		note("shown " + id)
		want()
	func hung(kind: String) -> void:
		note("hung " + kind)
	func slow(kind: String) -> void:
		note("slow " + kind)
	func pluck(_x: float, _hard: float) -> void:
		pass
	func hear(_e: float, _w: float, _s: float) -> void:
		pass
	func ring(_m: String) -> void:
		pass


class Shot extends RefCounted:
	var id := ""
	var w := 0
	var h := 0
	var data := PackedByteArray()


var page := Page.new()
var web: Node
const TIMES := [0.5, 2.5, 3.1, 4.0, 11.9, 12.3, 15.6, 15.9]        ## doze: 볼 때와, 그때 그리고 있어야 하나
const WAKES := [true, false, true, true, false, true, false, true]
var drawn := []


func _initialize() -> void:
	run.call_deferred()


func shot(path: String) -> Shot:
	var img := Photos.load_image(path, 1600)
	img.clear_mipmaps()
	img.convert(Image.FORMAT_RGBA8)
	var s := Shot.new()
	s.id = path.get_file().get_basename()
	s.w = img.get_width()
	s.h = img.get_height()
	s.data = img.get_data()
	return s


func run() -> void:
	var out := ""
	var every := 0.5
	var shows := 1
	var what := ""
	var hand := false
	var from := 0.0
	var until := 90.0
	var order := ""
	for a in OS.get_cmdline_user_args():
		var v := a.get_slice("=", 1)
		match a.get_slice("=", 0):
			"--piece": page.piece = v; page.first = v
			"--first": page.first = v
			"--shows": shows = v.to_int()
			"--every": every = v.to_float()
			"--out": out = v
			"--do": what = v
			"--hand": hand = true
			"--again": page.again = true
			"--level": page.level = v.to_int()
			"--from": from = v.to_float()
			"--until": until = v.to_float()
			"--photos": order = v
	seed(5)
	var dir := ProjectSettings.globalize_path("res://photos")
	var names := []
	for f in DirAccess.get_files_at(dir):
		if Photos.is_photo(f):
			names.append(f)
	names.sort()
	if order != "":
		names = Array(order.split("")).map(func(n: String) -> String: return names[n.to_int() - 1])
	for f: String in names:
		page.shots.append(shot(dir + "/" + f))
	page.want()
	web = load("res://scenes/web.tscn").instantiate()
	root.add_child(web)
	web.begin(page)
	if hand:
		_rings()
	var next := from
	var acted := 0
	var was := ""
	var end := INF
	if what != "":
		web.stage._wait = 1e9
	while page.clock < until and page.clock < end:
		await process_frame
		var dt := minf(root.get_process_delta_time(), 1.0 / 30.0)
		page.clock += dt
		var part: String = web.stage._part
		if part != was:
			page.note(part)
			if was == "rest" and part == "act":
				acted += 1
			if part == "rest" and acted >= shows and end == INF and what != "mine":
				end = page.clock + 0.5
		was = part
		if what != "":
			_press(what)
			if page.clock > (22.0 if what in ["mine", "doze"] else 11.0) or page.mine.size() == 3 and page.log[-1].ends_with("shown " + page.mine[2]):
				break
		if out != "" and page.clock >= next:
			next += every
			await RenderingServer.frame_post_draw
			root.get_texture().get_image().save_jpg("%s-%05.1f.jpg" % [out, page.clock], 0.86)
	print("\n".join(page.log))
	if what in ["mine", "weak"]:
		var bad := page.mine.size() != (3 if what == "mine" else 2)
		for i in range(1, page.mine.size()):
			var after := page.log.slice(page.log.find_custom(func(l: String) -> bool: return l.ends_with("picked " + page.mine[i])))
			var next_shown := after.find_custom(func(l: String) -> bool: return "shown" in l)
			bad = bad or next_shown < 0 or not after[next_shown].ends_with(page.mine[i])
			bad = bad or what == "weak" and "slow" not in after[next_shown + 1]
		print("고른 사진이 바로 나오지 않았다" if bad else "통과")
		quit(1 if bad else 0)
		return
	if what == "doze":
		print("통과" if drawn == WAKES else "쉬는 때가 다르다 %s" % [drawn])
		quit(0 if drawn == WAKES else 1)
		return
	quit()


func _pick(s: Shot) -> void:
	page.mine.append(s.id)
	page.photo = s
	page.swap = true
	page.note("picked " + s.id)


func _press(what: String) -> void:
	var t := page.clock - 2.0
	match what:
		"next":
			if t > 0.0 and page.at < 100:
				page.at = 100 + page.at
				web.stage._wait = 0.0
			if t > 2.0 and page.at < 200:
				page.at += 100
				page.next = true
		"mine": # 한 번은 공연하는 도중에, 한 번은 사진이 또렷할 때 고른다
			if t > 0.0 and page.mine.is_empty():
				page.mine.append("")
				web.stage._wait = 0.0
			elif t > 2.0 and page.mine.size() == 1 or t > 6.0 and page.mine.size() == 2 and web.mood.calm >= 1.0:
				_pick(page.shots[-page.mine.size()])
		"weak": # 고른 사진이 넘어가기 전에 기기가 버거워져 작품이 바뀐다
			if t > 0.0 and page.mine.is_empty():
				page.mine.append("")
				web.stage._wait = 0.0
			elif t > 1.0 and page.mine.size() == 1:
				_pick(page.shots[-1])
			elif page.mine.size() == 2 and web._picked:
				for i in 80:
					web._keep_up(0.2)
					if not web._picked:
						break
		"doze":
			page.hands = "p1,.5,.5,1,m;" if t > 3.0 and t < 3.2 else ""
			if t > 3.2:
				web.stage.idle = 0.0 # 다음 공연이 시작되지 않게
			page.paused = t > 12.0 and t < 12.2 # 다른 탭에 다녀왔다
			if t > 15.7 and drawn.size() == 7 and root.size.x % 2 == 0:
				root.size += Vector2i(1, 0)
			for at: float in TIMES.slice(drawn.size()):
				if t > at:
					drawn.append(RenderingServer.render_loop_enabled)
		"tap":
			page.hands = "p1,.42,.5,1;" if t > 0.0 and t < 0.12 else "p1,.7,.4,1;" if t > 1.4 and t < 1.5 else ""
		"hold":
			page.hands = "p1,.5,.48,1;" if t > 0.0 and t < 2.4 else ""


func _rings() -> void:
	var rings := Node2D.new()
	web.add_child(rings)
	rings.z_index = 100
	rings.draw.connect(func() -> void:
		var k := float(root.size.y)
		for h: Dictionary in web.hands.all.values():
			rings.draw_arc(h.pos * k, k * 0.0225, 0, TAU, 64, Color(0, 0, 0, 0.22 * h.w), k * 0.0050, true)
			rings.draw_arc(h.pos * k, k * 0.0225, 0, TAU, 64, Color(1, 1, 1, 0.80 * h.w), k * 0.0026, true))
	process_frame.connect(rings.queue_redraw)
