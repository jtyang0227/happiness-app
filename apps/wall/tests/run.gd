extends SceneTree
## 규칙 검사(화면 없이): godot --headless --path apps/wall -s res://tests/run.gd

var ok := 0
var bad := 0
var tmp := "/tmp/wall-test-%d" % OS.get_process_id()


func check(name: String, pass_: bool) -> void:
	if pass_:
		ok += 1
	else:
		bad += 1
		print("실패: ", name)


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(tmp)
	seed(1)
	_mood()
	_hands()
	_tuio()
	_socket()
	_eye()
	_photos()
	_visits()
	_acts()
	_press()
	_stage()
	await process_frame # 소리는 화면에 올라가야 켜진다
	_sounds()
	for f in DirAccess.get_files_at(tmp):
		DirAccess.remove_absolute(tmp.path_join(f))
	DirAccess.remove_absolute(tmp)
	print("검사 %d개 통과, %d개 실패" % [ok, bad])
	quit(1 if bad else 0)


func hand(x: float, y: float, vx: float, id := "a") -> Dictionary:
	return {"id": id, "pos": Vector2(x, y), "vel": Vector2(vx, 0), "r": 0.115, "w": 1.0}


func _mood() -> void:
	var m := Mood.new()
	var seen := {"turned": 0, "calmed": 0, "stirred": 0}
	m.turned.connect(func() -> void: seen.turned += 1)
	m.calmed.connect(func() -> void: seen.calmed += 1)
	m.stirred.connect(func() -> void: seen.stirred += 1)
	m.ready = true
	for i in 60:
		m.tick(1 / 30.0, [])
	check("아무도 없으면 잠들어 있다", not m.present() and m.calm == 0.0)
	m.tick(1 / 30.0, [], [{"id": "p", "x": 0.4, "near": 0.9}])
	check("다가온 사람을 안다", m.present() and absf(m.people[0].x - 0.4) < 0.01)
	for i in 30:
		m.tick(1 / 30.0, [hand(0.2 + i * 0.045, 0.5, 1.4)])
	var once := m.progress()
	check("한 번 쓸면 조금만 헤쳐진다", once > 0.1 and once < Mood.TURN_AT and m.front.z < 0.0)
	var rows := 0
	while m.front.z < 0.0 and rows < 12:
		for i in 30:
			m.tick(1 / 30.0, [hand(0.2 + i * 0.045, 0.1 + rows * 0.09, 1.4)])
		rows += 1
	check("여러 번 쓸면 다음 사진이 번진다", m.front.z >= 0.0 and rows <= 6)
	for i in 150:
		m.tick(1 / 30.0, [hand(1.0, 0.5, 0.0)])
	check("다 번지면 한 번만 넘어간다", seen.turned == 1 and m.goal == 0.0 and m.progress() == 0.0 and not m.ready)
	for i in 60:
		m.tick(1 / 30.0, [hand(0.2 + i * 0.02, 0.5, 1.4)])
	check("다음 사진이 준비되기 전에는 넘어가지 않는다", m.front.z < 0.0 and m.progress() == 0.0)
	seen.calmed = 0
	for i in 200:
		m.tick(1 / 30.0, [hand(1.0, 0.5, 0.0)])
	check("가만히 있으면 사진만 또렷해진다", m.calm == 1.0 and seen.calmed == 1)
	for i in 20:
		m.tick(1 / 30.0, [hand(1.0, 0.5, 1.5)])
	check("다시 움직이면 바로 풀린다", m.calm == 0.0)
	# 암실은 손이 닿는 순간 불을 끈다. 문지르는 동안 손이 멈칫해도 한 번이고, 넘어가지 못할 때는 끄지 않는다
	seen.stirred = 0
	m.tick(1 / 30.0, [hand(1.0, 0.5, 1.5)])
	check("다음 사진이 준비되기 전에 만지면 불은 그대로다", seen.stirred == 0 and not m.astir)
	m.ready = true
	for i in 150:
		m.tick(1 / 30.0, [hand(1.0, 0.5, 1.5 if i % 70 < 10 else 0.0)])
	check("문지르다 멈칫해도 불은 한 번만 꺼진다", seen.stirred == 1 and m.astir)
	for i in 80:
		m.tick(1 / 30.0, [hand(1.0, 0.5, 0.0)])
	check("손을 멈추면 불이 다시 들어온다", seen.stirred == 1 and not m.astir and m.calm > 0.0)
	m.settle()
	m.ready = true
	for i in 30 * 40:
		m.tick(1 / 30.0, [])
	check("떠나면 다시 잠든다", not m.present() and m.calm == 0.0)
	m.idle_seconds = 5.0
	for i in 30 * 12:
		m.tick(1 / 30.0, [])
	check("아무도 없어도 사진은 저절로 바뀐다", seen.turned == 2)
	var crowd := []
	for i in 30:
		crowd.append({"id": i, "x": i * 0.05, "near": i / 30.0})
	m.tick(0.03, [], crowd)
	check("사람이 많아도 가까운 여덟 명만", m.people.size() == 8 and m.people[0].y > 0.9)
	# 현은 한 군데만 훑어도 줄 전체가 울린다 — 같은 손짓이 벽 위아래를 다 채우고, 대신 더 넓게 훑어야 넘어간다
	var wide := {}
	for kind: String in ["sand", "strings"]:
		var one := Mood.new()
		var work := Piece.make(kind)
		work.lead(one)
		work.free()
		one.ready = true
		var went := 0
		while one.front.z < 0.0 and went < 200:
			one.tick(1 / 30.0, [hand(went * 0.02, 0.5, 1.4)])
			went += 1
			if went == 30:
				wide[kind] = one.progress()
		wide[kind + "-turn"] = went * 0.02
	# 낱장은 사진이 넘어간 뒤에도 종이가 다 내려앉기를 기다린다. 기다림은 넘어간 그 작품의 몫이지, 이어서 걸리는 작품의 몫이 아니다
	var waits := {}
	for kind: String in ["sand", "prints"]:
		var one := Mood.new()
		var work := Piece.make(kind)
		work.lead(one)
		work.free()
		one.ready = true
		one.spread(Vector2(0.8, 0.5))
		var went := 0.0
		while one.calm < 1.0 and went < 20.0:
			one.tick(1 / 30.0, [], [{"id": "p", "x": 0.8, "near": 1.0}])
			went += 1 / 30.0
		waits[kind] = went
		if kind == "sand":
			work = Piece.make("prints")
			work.lead(one)
			work.free()
			var least := 1.0
			for i in 30 * 5:
				one.tick(1 / 30.0, [], [{"id": "p", "x": 0.8, "near": 1.0}])
				least = minf(least, one.calm)
			check("모래를 막 넘긴 벽에 낱장을 바꿔 걸어도 사진은 또렷한 채다", least == 1.0)
	check("낱장은 종이가 다 내려앉은 뒤에 또렷해진다", waits.prints > waits.sand + 2.0 and waits.prints < 14.0)
	check("현은 한 번 훑은 자리가 위아래로 다 열린다", wide.strings > wide.sand * 3.0)
	check("현은 벽을 가로질러 훑으면 다음 사진이 된다", wide["strings-turn"] > 0.8 and wide["strings-turn"] < 1.5)


func _hands() -> void:
	var h := Hands.new()
	h.aspect = 2.0
	for i in 20:
		h.put("a", Vector2(0.2 + i * 0.01, 0.5))
		h.tick(1 / 30.0)
	var a: Dictionary = h.all.a
	check("손 빠르기는 벽 높이로 잰다", absf(a.vel.x - 0.6) < 0.05 and absf(a.pos.x - 0.78) < 0.001)
	for i in 30:
		h.tick(1 / 30.0)
	check("움직이지 않는 손은 빠르기가 0으로", h.all.a.vel.length() < 0.01 and h.all.a.w == 1.0)
	h.lift("a")
	for i in 20:
		h.tick(1 / 30.0)
	check("뗀 손은 사라진다", h.all.is_empty())
	for i in 40:
		h.put("wall%d" % i, Vector2(0.02 * i, 0.5))
		h.shove("eye%d" % i, Vector2(0.02 * i, 0.5), Vector2(i * 0.05, 0), 0.1)
	h.tick(1 / 30.0)
	var l := h.list()
	check("여러 손 중 빠른 열여섯", l.size() == 16 and l[0].vel.length() >= l[15].vel.length())
	h.keep("wall", ["wall3"])
	check("신호에서 빠진 손만 뗀다", h.all.wall3.on and not h.all.wall4.on)
	h.put("b", Vector2(0, 0))
	h.tick(1 / 30.0)
	h.put("b", Vector2(1, 1))
	h.tick(1 / 30.0)
	check("순간 이동해도 빠르기는 6을 넘지 않는다", h.all.b.vel.length() <= 6.0)


func pad(s: String) -> PackedByteArray:
	var b := s.to_ascii_buffer()
	b.append(0)
	while b.size() % 4:
		b.append(0)
	return b


func osc(address: String, args: Array) -> PackedByteArray:
	var kinds := ","
	var body := StreamPeerBuffer.new()
	body.big_endian = true
	for a: Variant in args:
		if a is int:
			kinds += "i"
			body.put_32(a)
		elif a is float:
			kinds += "f"
			body.put_float(a)
		else:
			kinds += "s"
			body.put_data(pad(a))
	return pad(address) + pad(kinds) + body.data_array


func bundle(parts: Array) -> PackedByteArray:
	var s := StreamPeerBuffer.new()
	s.big_endian = true
	s.put_data(pad("#bundle"))
	s.put_64(1)
	for p: PackedByteArray in parts:
		s.put_32(p.size())
		s.put_data(p)
	return s.data_array


func _tuio() -> void:
	var t := Tuio.new()
	t.read(bundle([osc("/tuio/2Dcur", ["alive", 4, 7]), osc("/tuio/2Dcur", ["set", 4, 0.25, 0.75, 0.0, 0.0, 0.0]),
		osc("/tuio/2Dcur", ["set", 7, 0.5, 0.5, 0.0, 0.0, 0.0]), osc("/tuio/2Dcur", ["fseq", 9])]))
	check("센서 신호에서 손 둘을 읽는다", t.hands.size() == 2 and t.hands[4].is_equal_approx(Vector2(0.25, 0.75)))
	t.read(osc("/tuio/2Dcur", ["alive", 7]))
	check("살아 있는 손만 남긴다", t.hands.keys() == [7])
	t.read(osc("/happiness/person", [1, 0.3, 0.8]))
	check("앞에 선 사람을 읽는다", absf(t.people[1].x - 0.3) < 0.001)
	t.poll(3.5)
	check("신호가 끊기면 비운다", t.hands.is_empty() and t.people.is_empty())
	t.read(osc("/tuio/2Dcur", ["set", 1, NAN, 0.5]))
	t.read(osc("/tuio/2Dcur", ["set", "x", 0.1, 0.5]))
	check("이상한 값은 버린다", t.hands.is_empty())
	var good := bundle([osc("/tuio/2Dcur", ["set", 4, 0.25, 0.75, 0.0]), bundle([osc("/tuio/2Dcur", ["alive", 4])])])
	for i in 4000: # 깨진 신호를 아무렇게나 보낸다. 멈추지 않으면 된다
		var b := good.slice(0, randi_range(0, good.size()))
		for k in randi_range(0, 6):
			if b.size():
				b[randi() % b.size()] = randi() % 256
		t.read(b)
	for i in 200:
		t.read(osc("/tuio/2Dcur", ["set", i, 0.5, 0.5]))
	check("깨진 신호·너무 많은 손에도 버틴다", t.hands.size() <= 64)


func _socket() -> void:
	var t := Tuio.new()
	check("신호 받는 곳을 연다", t.open(33391, "127.0.0.1"))
	var out := PacketPeerUDP.new()
	out.set_dest_address("127.0.0.1", 33391)
	out.put_packet(osc("/tuio/2Dcur", ["set", 2, 0.1, 0.9]))
	OS.delay_msec(60)
	t.poll(0.03)
	check("실제 UDP로 받은 손", t.hands.has(2))
	t.close()
	check("닫으면 비운다", not t.is_open() and t.hands.is_empty())


func scene(dx: float, dy: float, bright := 0.0) -> Image:
	var img := Image.create_empty(Eye.W, Eye.H, false, Image.FORMAT_L8)
	for y in Eye.H:
		for x in Eye.W:
			var v := 0.45 + bright + 0.04 * sin(x * 0.5) * cos(y * 0.6)
			var d := Vector2(x - 40 - dx, y - 18 - dy).length() # 손 하나
			v += 0.4 * exp(-d * d / 18.0)
			img.set_pixel(x, y, Color(v, v, v))
	return img


func _eye() -> void:
	var e := Eye.new()
	e.mirror = false
	e.look(scene(0, 0), 0.066)
	check("첫 장에서는 아무것도 없다", e.flows.is_empty())
	e.look(scene(0, 0), 0.066)
	check("가만히 있으면 아무것도 없다", e.flows.is_empty())
	e.look(scene(1.5, 0), 0.066)
	var sum := Vector2.ZERO
	for f in e.flows:
		sum += f.vel
	check("오른쪽으로 움직인 손", e.flows.size() > 0 and sum.x > 0.2 and absf(sum.y) < absf(sum.x) * 0.5)
	check("손이 있는 자리", e.flows.size() > 0 and absf(e.flows[0].uv.x - 0.63) < 0.15 and absf(e.flows[0].uv.y - 0.5) < 0.2)
	e.look(scene(1.5, -1.5), 0.066)
	sum = Vector2.ZERO
	for f in e.flows:
		sum += f.vel
	check("위로 움직인 손", sum.y < -0.2)
	e.look(scene(1.5, -1.5, 0.3), 0.066)
	check("불이 켜진 것은 손짓이 아니다", e.flows.is_empty())
	e.mirror = true
	e.look(scene(0, 0), 0.066)
	e.look(scene(0, 0), 0.066)
	e.look(scene(1.5, 0), 0.066)
	check("뒤집으면 반대쪽에서 반대로", e.flows.size() > 0 and e.flows[0].uv.x < 0.5 and e.flows[0].vel.x < 0.0)
	e.free()


func _photos() -> void:
	var p := Photos.new()
	p.use_base()
	check("기본 그림 일곱 장", p.items.size() == 7)
	var first := p.next()
	for i in 6:
		p.next()
	check("끝까지 가면 처음으로", p.next() == first)
	for i: Dictionary in p.items:
		var img := Photos.load_image(i.path, 1000)
		check("그림을 읽는다 " + i.path, img != null and img.get_width() == 1000 and img.has_mipmaps())
	var wall := Vector2(1920, 1080)
	var r := Photos.place(Vector2(3000, 2000), wall, "auto", Vector2(0.5, 0.0))
	check("가로 사진은 벽을 채우고 위를 살린다", is_equal_approx(r.size.x, 1.0) and r.size.y > 1.0 and r.position.y == 0.0)
	r = Photos.place(Vector2(2000, 3000), wall, "auto", Vector2(0.5, 0.5))
	check("세로 사진은 자르지 않는다", is_equal_approx(r.size.y, 1.0) and r.size.x < 1.0 and absf(r.get_center().x - 0.5) < 0.001)
	var img := Image.create_empty(40, 20, false, Image.FORMAT_RGB8)
	img.fill_rect(Rect2i(0, 0, 10, 20), Color.RED)
	img.save_jpg(tmp.path_join("b10.jpg"), 0.95)
	img.save_png(tmp.path_join("b2.png"))
	img.save_webp(tmp.path_join("b1.webp"))
	FileAccess.open(tmp.path_join("broken.jpg"), FileAccess.WRITE).store_string("사진이 아니다")
	FileAccess.open(tmp.path_join("memo.txt"), FileAccess.WRITE).store_string("글")
	check("폴더에서 사진만 번호 순서로", p.use_folder(tmp) == 4 and p.items[0].path.ends_with("b1.webp") and p.items[2].path.ends_with("b10.jpg"))
	check("깨진 사진은 null", Photos.load_image(tmp.path_join("broken.jpg"), 500) == null)
	check("없는 사진은 null", Photos.load_image(tmp.path_join("no.jpg"), 500) == null)
	var jpg := FileAccess.get_file_as_bytes(tmp.path_join("b10.jpg"))
	var exif := PackedByteArray([0xFF, 0xE1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4D, 0x4D, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0])
	var turned := jpg.slice(0, 2) + exif + jpg.slice(2)
	check("휴대폰 사진의 방향 값", Photos.orientation(turned) == 6 and Photos.orientation(jpg) == 1)
	var up := Photos.decode(turned)
	check("돌려 찍은 사진을 세운다", up != null and up.get_size() == Vector2i(20, 40) and up.get_pixel(10, 3).r > 0.8 and up.get_pixel(10, 35).r < 0.2)
	for i in 600:
		var b := turned.slice(0, randi_range(0, 80))
		if b.size() > 4:
			b[randi_range(2, b.size() - 1)] = randi() % 256
		Photos.orientation(b)
	FileAccess.open(tmp.path_join("show.json"), FileAccess.WRITE).store_string(JSON.stringify({"idle_seconds": 20, "photos": [
		{"file": "b2.png", "fit": "contain"}, {"file": "../etc/x.jpg"}, {"file": "b1.webp", "focus": [0.2, 9]}, 7, {"file": "none.jpg"}]}))
	check("show.json의 순서와 방법", p.use_folder(tmp) == 2 and p.items[0].fit == "contain" and p.items[1].focus == Vector2(0.2, 1.0) and p.idle_seconds == 20.0)
	FileAccess.open(tmp.path_join("show.json"), FileAccess.WRITE).store_string("{깨짐")
	check("깨진 show.json이면 폴더 순서로", p.use_folder(tmp) == 4)


func _visits() -> void:
	var v := Visits.new()
	v.path = tmp.path_join("visits.csv")
	for i in 90:
		v.tick(0.1, true, i > 30)
	v.turned()
	v.tick(0.1, false, false)
	for i in 5:
		v.tick(0.1, true, false)
	v.tick(0.1, false, false)
	for i in 30:
		v.tick(0.1, true, false)
	v.close()
	var d := v.today()
	check("스쳐 간 사람은 빼고 두 번 적는다", d.visits == 2 and d.reached == 1 and absf(d.seconds - 6.0) < 0.1)
	check("숫자만 적는다", FileAccess.get_file_as_string(v.path).split("\n")[1].split(",").size() == 5)


func _acts() -> void:
	check("작품마다 스스로 하는 공연이 둘 있다", Acts.WAYS.keys() == Piece.KINDS and Acts.AGAIN.keys() == Piece.KINDS)
	var a := Acts.new()
	var h := Hands.new()
	for kind: String in Piece.KINDS:
		for turn in 2:
			var name := kind if turn == 0 else kind + " 두 번째"
			check("%s: 공연은 짧다" % name, Acts.long(kind, turn) >= 2.0 and Acts.long(kind, turn) <= 7.0)
			for aspect: float in [16.0 / 9.0, 0.46]: # PC 화면과 세워 든 휴대폰
				h.aspect = aspect
				h.all.clear()
				a.times[kind] = turn
				a.begin(kind, aspect)
				var inside := 0.0
				var out := 0.0
				var t := 0.0
				while a.on and t < 9.0:
					a.tick(1 / 30.0, h)
					h.tick(1 / 30.0)
					h.keep("act", a.ids())
					t += 1 / 30.0
					for id: String in a.ids():
						var uv: Vector2 = h.all[id].pos / Vector2(aspect, 1.0)
						if Rect2(-.02, -.02, 1.04, 1.04).has_point(uv):
							inside += 1 / 30.0
						elif uv.y > -.05 or uv.x < 0.0 or uv.x > 1.0: # 벽 위에서 깨우기만 하는 손은 괜찮다
							out += 1 / 30.0
				h.keep("act", a.ids())
				for i in 12:
					h.tick(1 / 30.0)
				check("%s: 공연이 끝나고 손이 사라진다" % name, not a.on and a.ids().is_empty() and h.all.keys().filter(func(k: String) -> bool: return k.begins_with("act")).is_empty())
				check("%s: 손은 벽 안에서 움직인다" % name, inside > 1.5 and out < 0.25)
	a.times.clear()
	var first: Array = []
	for i in 4:
		a.begin("sand", 1.6)
		first.append(a._way == Acts.WAYS["sand"])
	check("같은 작품이 다시 오면 다른 길로 간다", first == [true, false, true, false])
	a.turn = 1
	a.begin("pond", 1.6)
	check("다시 온 사람에게는 두 번째 공연부터 보일 수 있다", a._way == Acts.AGAIN["pond"])
	a.begin("없는 작품", 1.6)
	check("모르는 작품은 모래처럼", a.kind == "sand")


func _press() -> void:
	var p := Press.new()
	var h := Hands.new()
	h.aspect = 1.6
	var dt := 1 / 60.0
	p.tick(dt, h, {"m": Vector2(.5, .5)})
	p.tick(dt, h, {})
	check("톡 누르면 손이 한 번 휙 돈다", p.ids() == ["tapm"] and h.all.has("tapm"))
	for i in 40:
		p.tick(dt, h, {})
	check("톡은 금방 끝나고 번지지 않는다", p.ids().is_empty() and p.burst.x < 0.0)
	var wide := 0.0
	for i in 150:
		p.tick(dt, h, {"m": Vector2(.4, .6)})
		h.tick(dt)
		if h.all.has("holdm"):
			wide = maxf(wide, (h.all.holdm.pos - Vector2(.4 * 1.6, .6)).length())
	check("꾹 누르면 점점 넓게 돈다", p.ids() == ["holdm"] and wide > 0.15 and wide <= Press.WIDE + 0.01)
	p.tick(dt, h, {})
	check("꾹 눌렀다 놓으면 그 자리에서 터진다", p.burst.is_equal_approx(Vector2(.4, .6)))
	p.burst = Vector2(-1, -1)
	for i in 60:
		p.tick(dt, h, {"m": Vector2(.2 + i * .01, .5)})
	p.tick(dt, h, {})
	check("끄는 손은 톡도 꾹도 아니다", p.ids().is_empty() and p.burst.x < 0.0)


## 아무도 없는 벽을 seconds초 돌린다. 스스로 하는 손도 사람 손처럼 mood에 들어간다
func run_wall(s: Stage, h: Hands, m: Mood, seconds: float, down := {}, moved := false) -> void:
	for i in int(seconds * 30):
		var ids := s.tick(1 / 30.0, h, m, down, moved)
		h.keep("act", ids.filter(func(k: String) -> bool: return k.begins_with("act")))
		h.keep("hold", ids.filter(func(k: String) -> bool: return k.begins_with("hold")))
		h.keep("tap", ids.filter(func(k: String) -> bool: return k.begins_with("tap")))
		h.tick(1 / 30.0)
		m.aspect = h.aspect
		m.tick(1 / 30.0, h.list(), [{"id": "page", "x": 0.8, "near": 1.0}])


func _stage() -> void:
	var s := Stage.new()
	var h := Hands.new()
	var m := Mood.new()
	h.aspect = 1.6
	m.settle()
	m.ready = true
	var seen := {"over": 0, "turned": 0}
	s.over.connect(func() -> void: seen.over += 1; s.begin("ink"))
	m.turned.connect(func() -> void: seen.turned += 1; s.turned(); m.ready = true)
	s.begin("silk", 1.0)
	run_wall(s, h, m, 0.8)
	check("켜지면 먼저 또렷한 사진", s._part == "rest" and h.all.is_empty())
	run_wall(s, h, m, 1.0)
	check("조금 뒤 스스로 공연한다", s._part == "act" and s.acts.kind == "silk")
	run_wall(s, h, m, 14.0)
	check("공연하면 사진이 넘어가고 다음 작품으로 간다", seen.turned >= 1 and seen.over >= 1 and s._kind == "ink")

	s.begin("sand", 0.1)
	m.settle()
	run_wall(s, h, m, 0.6)
	check("공연하는 중에", s.acts.on)
	run_wall(s, h, m, 0.1, {"m": Vector2(.5, .5)}, true)
	check("사람이 손을 대면 비켜 준다", not s.acts.on and m.still_after == Mood.STILL_AFTER)
	run_wall(s, h, m, Stage.HANDS_OFF - 1.0)
	check("손을 멈춰도 바로 끼어들지 않는다", not s.acts.on)
	seen.over = 0
	run_wall(s, h, m, 5.0)
	check("한참 만지지 않으면 이어 간다", seen.over >= 1 or s.acts.on)

	s.begin("sand", 0.1)
	m.settle()
	run_wall(s, h, m, 1.4)
	seen.over = 0
	s.skip(m)
	check("다음 작품을 부르면 손을 거둔다", not s.acts.on)
	run_wall(s, h, m, 1.2)
	check("다음 작품은 1초 안에 온다", seen.over == 1)

	# 보는 사람이 사진을 고른다 — 공연하는 도중에
	s.begin("silk", 0.1)
	m.settle()
	m.ready = true
	run_wall(s, h, m, 1.4)
	seen.over = 0
	seen.turned = 0
	s.fold(m)
	check("사진을 고르면 하던 것을 접는다", not s.acts.on and m.front.z < 0.0)
	run_wall(s, h, m, 1.0)
	check("고른 사진이 걸릴 때까지 앞 사진이 또렷하게 기다린다", m.calm >= 1.0 and seen.turned == 0 and seen.over == 0)
	s.reveal(m)
	run_wall(s, h, m, 1.2)
	check("고른 사진은 가운데에서 번져 나온다", m.front.z >= 0.0 and absf(m.front.x - h.aspect * 0.5) < 0.01 and absf(m.front.y - 0.5) < 0.01)
	run_wall(s, h, m, 3.0)
	check("고른 사진이 나올 때까지 작품은 그대로", seen.turned == 1 and seen.over == 0 and s._kind == "silk")
	run_wall(s, h, m, 6.0)
	check("그다음에는 하던 대로 다음 작품으로", seen.over == 1)


func _sounds() -> void:
	check("작품마다 소리가 있다", Sound.SETS.keys() == Piece.KINDS)
	check("작품마다 메뉴 이름이 있다", Desk.WORKS.keys() == Piece.KINDS)
	var keys: Array = preload("res://scripts/main.gd").KEYS
	check("작품마다 글쇠가 있다", keys.size() == Piece.KINDS.size() and Desk.DIGITS.length() == keys.size())
	for name: String in ["low", "sand", "water", "silk", "rain", "wipe", "scales", "brush", "strings", "knife", "flutter"]:
		var raw := FileAccess.get_file_as_bytes("res://sounds/%s.wav" % name)
		var wide := raw.decode_u16(22)
		var n := (raw.size() - 44) / 2
		var usual := 0
		for i in mini(n - wide, 96000):
			usual = maxi(usual, absi(raw.decode_s16(44 + (i + wide) * 2) - raw.decode_s16(44 + i * 2)))
		var seam := 0
		for c in wide:
			seam = maxi(seam, absi(raw.decode_s16(44 + c * 2) - raw.decode_s16(44 + (n - wide + c) * 2)))
		check("%s: 이어지는 곳에서 튀지 않는다" % name, seam < usual)
	var s := Sound.new()
	root.add_child(s)
	s.piece("silk")
	for i in 60:
		s.tick(1.0 / 60.0, 1.0, 1.0, 1.0)
	check("걸려 있는 작품 소리만 난다", s._rubs.silk.volume_linear > 0.3 and s._rubs.sand.volume_linear < 0.001 and s._rubs.pond.volume_linear < 0.001)
	check("손이 있는 쪽에서 난다", s._pan.pan > 0.4)
	for kind: String in Piece.KINDS:
		s.piece(kind)
		s.begin()
		s.open()
		check("%s: 다 바뀌면 소리가 난다" % kind, s._once.open.playing and s._once.open.stream == Sound.SETS[kind].open)
	# 현: 왼쪽은 낮게 왼쪽 스피커에서, 오른쪽은 높게 오른쪽 스피커에서
	var tone := func(at: float) -> Dictionary:
		s._next = 0
		s.pluck([Vector2(at, 1.0)])
		s.tick(0.1, 0.0, 1.0)
		var v: AudioStreamPlayer = s._voices[0]
		return {"hz": 110.0 * pow(2.0, Sound.STRINGS.find(v.stream)) * v.pitch_scale, "bus": v.bus}
	var left: Dictionary = tone.call(0.0)
	var right: Dictionary = tone.call(1.0)
	check("왼쪽 현은 낮고 오른쪽 현은 높다", absf(left.hz - 110.0) < 0.1 and right.hz > 900.0 and right.hz < 1300.0)
	check("울린 현이 있는 쪽 스피커에서 난다", left.bus == &"Place0" and right.bus == &"Place4")
	var last := 0.0
	var rising := true
	for i in Sound.NOTES:
		var hz: float = tone.call((i + 0.5) / Sound.NOTES).hz
		rising = rising and hz > last
		last = hz
	check("오른쪽으로 갈수록 음이 높아진다", rising)
	for i in 50:
		s.pluck([Vector2(0.1, 1.0), Vector2(0.2, 1.0), Vector2(0.3, 1.0)])
	check("아무리 빨리 훑어도 소리가 밀리지 않는다", s._queue.size() <= 6)
	s._queue.clear()
	s.volume = 0.0
	s._once.open.stop()
	for v in s._voices:
		v.stop()
	tone.call(0.5)
	check("소리를 끄면 현도 울리지 않는다", s._voices.all(func(v: AudioStreamPlayer) -> bool: return not v.playing))
	s.open()
	check("소리를 끄면 나지 않는다", not s._once.open.playing)
	s.free()
