extends SceneTree
## godot --headless --path apps/gallery --script res://tests/run.gd — 실패하면 종료 코드 1

var failed := 0
var passed := 0


func ok(cond: bool, what: String) -> void:
	if cond:
		passed += 1
	else:
		failed += 1
		printerr("FAIL ", what)


func _init() -> void:
	# 벽 칸 수 — 웹·Rust 테스트와 같은 숫자(278/173)
	ok(Hall.walls("hall1").size() == 278, "hall1 벽 278칸")
	ok(Hall.walls("hall2").size() == 173, "hall2 벽 173칸")
	for room: String in Hall.HALLS:
		var a := Hall.starter(room)
		ok(Hall.problem(a) == "", room + " 기본 배치 문제 없음")
		ok(Hall.tour(a).size() == a.frames.size(), room + " 모든 액자에 걸어서 닿음")
		var s := Hall.cell_of(a.spawn)
		for y in Hall.HALLS[room].h:
			for x in Hall.HALLS[room].w:
				var c := Vector2i(x, y)
				if not Hall.walls(room).has(c) and Hall.find_path(a, s, c) == null:
					ok(false, "%s %s 닿지 않는 바닥" % [room, c])

	var l := Hall.starter("hall2")
	var r := Hall.add_partition(l, Vector2i(5, 5))
	ok(r.has("layout") and r.layout.partitions[0] == {"x": 5, "y": 5, "dir": "h"}, "가벽 놓기")
	ok(l.partitions.is_empty(), "원래 배치는 그대로")
	l = Hall.hang(r.layout, Vector2i(5, 5), "down").layout
	# 밀기 — 액자도 함께, 벽 앞에서 멈춤
	var s2 := Hall.slide_partition(l, 0, Vector2i(5, -3))
	ok(s2.layout.partitions[0].y == 2, "위로 밀면 액자 앞자리를 남기고 멈춤: %s" % s2.layout.partitions[0])
	ok(s2.layout.frames.back().y == 2, "걸린 액자도 함께 이동")
	var s3 := Hall.slide_partition(l, 0, Vector2i(40, 5))
	ok(s3.layout.partitions[0].x == 23 - 1 or s3.layout.partitions[0].x == 23, "오른쪽 끝에서 멈춤: %s" % s3.layout.partitions[0])
	# 두 번 돌리면 제자리
	var once: Dictionary = Hall.rotate_partition(l, 0).layout
	ok(once.partitions[0].dir == "v" and once.frames.back().face == "left", "돌리면 액자 방향도 돈다")
	ok(Hall.rotate_partition(once, 0).layout == l, "두 번 돌리면 제자리")
	ok(Hall.remove_partition(l, 0).layout.frames.size() == l.frames.size() - 1, "빼면 액자도 떼어짐")
	# 개수 한도
	var many := Hall.starter("hall2")
	for i in 8:
		many = Hall.add_partition(many, Vector2i(2 + (i % 4) * 5, 3 if i < 4 else 6)).get("layout", many)
	ok(many.partitions.size() == 8, "가벽 8개: %d" % many.partitions.size())
	ok(Hall.add_partition(many, Vector2i(20, 14)).has("error"), "아홉 번째는 막음")
	ok(Hall.hang(l, Vector2i(14, 2), "down").error == "출입문에는 액자를 걸 수 없어요.", "출입문 액자 막음")
	ok(Hall.hang(l, Vector2i(5, 0), "down").has("error"), "같은 자리 두 번 막음")
	# 벽을 뚫지 못함 — 여러 방향으로 오래 걸어도 막힌 칸에 들어가지 않는다
	for i in 16:
		var p := Hall.center(Vector2i(6, 7))
		var d := Vector3(cos(i * TAU / 16), 0, sin(i * TAU / 16)) * 0.08
		for k in 600:
			p = Hall.push_out(l, p + d)
		ok(not Hall.walls("hall2").has(Hall.to_cell(p)), "벽 통과 %d" % i)
		ok(not Hall.part_rect(l.partitions[0]).has_point(Vector2(p.x, p.z)), "가벽 통과 %d" % i)
	# 의자 — 길을 막지 않고, 가벽이 오면 치운다
	for room: String in Hall.HALLS:
		var base := Hall.starter(room)
		var seats := Hall.benches(base)
		ok(seats.size() >= 2, "%s 의자 %d개" % [room, seats.size()])
		ok(Hall.sign_free(base), room + " 입구 글자 자리")
		for i in base.frames.size():
			var from := Hall.center(Hall.cell_of(base.spawn))
			var way: Variant = Hall.route_to_frame(base, from, i)
			ok(way != null and not way.is_empty(), "%s 작품 %d까지 걷는 길" % [room, i])
			for p: Vector3 in way:
				ok(Hall.clear_line(base, from, p), "%s 작품 %d 가는 길이 벽·의자를 지나지 않음" % [room, i])
				from = p
	ok(Hall.benches(l).size() == Hall.benches(Hall.starter("hall2")).size() - 1, "가벽이 온 자리의 의자는 치움")
	# 처음 여는 전시장 — 가벽이 서 있고, 작품마다 걸어서 닿고, 의자와 입구 글자가 그대로 있다
	for room: String in Hall.HALLS:
		var first := Hall.opening(room)
		ok(Hall.problem(first) == "" and first.partitions.size() >= 2, "%s 처음 배치: %s" % [room, Hall.problem(first)])
		ok(Hall.tour(first).size() == first.frames.size(), room + " 처음 배치의 모든 작품에 닿음")
		ok(Hall.benches(first).size() == Hall.benches(Hall.starter(room)).size() and Hall.sign_free(first), room + " 의자와 입구 글자가 가리지 않음")
		for b in Hall.benches(first):
			for slot in 2:
				var s := Hall.seat(first, b, slot)
				ok(Hall.push_out(first, s.side).distance_to(s.side) < 0.01, "%s 의자 앞에 설 자리" % room)
				ok(Hall.route(first, Hall.center(Hall.cell_of(first.spawn)), Hall.to_cell(s.side)) != null, "%s 의자까지 가는 길" % room)
	# 저장 파일 다듬기
	ok(Hall.clean(JSON.parse_string(JSON.stringify(l))) == l, "JSON으로 갔다 와도 같은 배치")
	var at := {"x": 14, "y": 14}
	for bad: Variant in [null, [], {}, {"room": "hall9"}, {"room": "hall2", "spawn": {"x": "a", "y": 1}},
			{"room": "hall2", "spawn": at, "frames": [3]}, {"room": "hall2", "spawn": at, "partitions": "x"},
			{"room": "hall2", "spawn": at, "frames": [{"x": 5, "y": 5, "face": "down", "photoId": 0}]}]:
		ok(Hall.clean(bad).is_empty(), "잘못된 배치는 버림 %s" % [bad])
	_store(l)
	_pictures()
	_info()
	_web()
	_session()
	print("통과 %d, 실패 %d" % [passed, failed])
	quit(1 if failed else 0)


## 저장하고 다시 읽기
func _store(l: Dictionary) -> void:
	var dir := OS.get_cache_dir().path_join("gallery-test-%d" % OS.get_process_id())
	DirAccess.make_dir_recursive_absolute(dir)
	var a := Store.new(dir + "/gallery.json")
	a.read()
	ok(a.layouts.is_empty() and a.room == "hall2", "처음엔 비어 있음")
	Image.create_empty(3000, 1500, false, Image.FORMAT_RGB8).save_jpg(dir + "/바다 산책.jpg")
	var took := Store.take(dir + "/바다 산책.jpg", a.folder)
	ok(took.has("name") and took.small.get_size() == Vector2i(1024, 512), "액자에는 작은 사진")
	ok(Store.decode(FileAccess.get_file_as_bytes(a.picture(took.name))).get_size() == Vector2i(2048, 1024), "큰 사진은 2048")
	ok(Store.take(dir + "/없음.jpg", a.folder).has("error"), "없는 파일은 알려 줌")
	var id := a.add("바다 산책", took.name)
	var mine := l.duplicate(true)
	mine.frames[0].photoId = id
	mine.frames[1].photoId = -99
	a.layouts.hall2 = mine
	a.muted = true
	a.mood = 2
	a.effects = Effects.clean({"fog": false, "dust": true, "rim": 0, "없는 것": true})
	ok(a.effects.size() == Effects.LIST.size() and not a.effects.fog and a.effects.dust and a.effects.rim, "빛 효과 — 아는 것만, 참·거짓만 받는다 %s" % a.effects)
	a.info[Store.tag(l, 3)] = {"title": "강가", "price": 250000, "sold": true, "size": "50×70cm", "about": ""}
	a.info[Store.tag(l, l.frames.size() - 1)] = Store.tidy({"price": 90000.0})
	a.artist = {"name": "한강", "instagram": "my.insta"}
	a.hearts[Store.tag(l, 3)] = true
	a.notes[Store.tag(l, l.frames.size() - 1)] = ["좋아요", "또 올게요"]
	ok(a.write(), "저장")
	var b := Store.new(dir + "/gallery.json")
	b.read()
	ok(b.photos == a.photos and b.muted and b.layout_of("hall2").frames[0].photoId == id, "다시 읽으면 그대로")
	ok(b.hearts == a.hearts and b.notes == a.notes and b.mood == 2, "하트·한마디·조명도 그대로")
	ok(b.effects == a.effects and Effects.clean(null) == Effects.defaults(), "켜 둔 빛 효과도 그대로, 예전 저장 파일이면 처음 상태")
	ok(b.info == a.info and b.artist == a.artist, "가격·작가 정보도 그대로 %s" % b.info)
	var sale := Store.tidy({"price": 250000.0, "sold": true, "size": null}) # 서버가 준 판매 정보 — 안 적은 칸은 null
	ok(sale.price == 250000 and sale.sold and sale.size == "" and Store.tidy({"price": null, "sold": false, "size": "50×70cm"}).price == 0, "서버의 판매 정보를 읽는다 %s" % sale)
	var pushed: Dictionary = Hall.move_partition(l, 0, Vector2i(0, 1)).layout
	b.carry(l, pushed)
	ok(b.notes.has(Store.tag(pushed, l.frames.size() - 1)) and b.notes.size() == 1 and b.hearts == a.hearts, "가벽을 밀면 걸린 작품의 한마디도 따라감")
	ok(b.info.get(Store.tag(pushed, l.frames.size() - 1), {}).get("price") == 90000 and b.info.size() == 2, "가벽을 밀면 가격도 따라감")
	ok(b.layout_of("hall2").frames[1].photoId == 0, "없는 사진은 기본 작품으로")
	for i in Store.MAX_PHOTOS:
		b.add("", "x%d.jpg" % i)
	var gone := b.trim()
	ok(gone.size() == 1 and gone[0] == -2 and b.photos.has(id), "넘치면 걸리지 않은 오래된 사진부터")
	var broken := FileAccess.open(dir + "/gallery.json", FileAccess.WRITE)
	broken.store_string("{깨짐")
	broken.close()
	var c := Store.new(dir + "/gallery.json")
	c.read()
	ok(c.layouts.is_empty() and FileAccess.file_exists(dir + "/gallery.json.bad"), "깨진 파일이면 처음부터, 원본은 남김")
	for f: String in ["/gallery.json.bad", "/바다 산책.jpg", "/photos/" + took.name, "/photos", ""]:
		DirAccess.remove_absolute(dir + f)


## 돌려 찍은 사진 세우기 — 왼쪽 위가 빨간 그림을 방향별로. 파일 이름으로 제목
func _pictures() -> void:
	var small := Image.create_empty(64, 32, false, Image.FORMAT_RGB8)
	small.fill_rect(Rect2i(0, 0, 16, 16), Color.RED)
	var corner: Array[Vector2i] = [Vector2i(4, 4), Vector2i(59, 4), Vector2i(59, 27), Vector2i(4, 27),
		Vector2i(4, 4), Vector2i(27, 4), Vector2i(27, 59), Vector2i(4, 59)]
	for o in range(1, 9):
		var tag := PackedByteArray([0xFF, 0xD8, 0xFF, 0xE1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0,
			0x4D, 0x4D, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0])
		ok(Store.orientation(tag) == o, "EXIF 방향 %d" % o)
		var up := Store.decode(tag + small.save_jpg_to_buffer(1.0).slice(2))
		ok(up != null and up.get_size() == (Vector2i(64, 32) if o < 5 else Vector2i(32, 64)) and up.get_pixelv(corner[o - 1]).r > 0.7, "방향 %d 세우기" % o)
	for t: Array in [["/a/IMG_1234.JPG", ""], ["DSC00012.jpg", ""], ["20261223_101500.jpg", ""], ["KakaoTalk_20261223.png", ""],
			["노들섬_저녁.jpg", "노들섬 저녁"], ["Seoul 2026.png", "Seoul 2026"]]:
		ok(Store.title_from(t[0]) == t[1], "제목 %s → %s" % [t[0], Store.title_from(t[0])])


## 가격 글자·인스타그램 아이디
func _info() -> void:
	for t: Array in [[0, ""], [900, "900원"], [1000, "1,000원"], [250000, "250,000원"], [12345678, "12,345,678원"]]:
		ok(WorkCard.won(t[0]) == t[1], "가격 %s → %s" % [t[0], WorkCard.won(t[0])])
	for t: Array in [["250,000원", 250000], ["", 0], ["비매품", 0], ["-5", 5], ["99999999999999", 999999999]]:
		ok(WorkCard.price_of(t[0]) == t[1], "가격 읽기 %s → %d" % [t[0], WorkCard.price_of(t[0])])
	for t: Array in [["@my.insta", "my.insta"], ["https://www.instagram.com/my_insta/?hl=ko", "my_insta"], ["instagram.com/a.b", "a.b"], ["  ", ""],
			["한글", null], ["a b", null], ["javascript:alert(1)", null], ["https://evil.example/x", null], ["a".repeat(31), null]]:
		ok(WorkCard.handle(t[0]) == t[1], "인스타그램 %s → %s" % [t[0], WorkCard.handle(t[0])])
	var odd := Store.tidy({"price": "비쌈", "sold": 1, "title": "가".repeat(99)})
	ok(odd.price == 0 and odd.sold == false and odd.title.length() == 40, "이상한 정보는 다듬음")


## 서버에 올린 사진 — 번호가 바뀌어도 걸린 자리와 적어 둔 것이 따라간다
func _web() -> void:
	var dir := OS.get_cache_dir().path_join("gallery-web-%d" % OS.get_process_id())
	DirAccess.make_dir_recursive_absolute(dir + "/photos")
	for n in ["a.jpg", "b.jpg"]:
		Image.create_empty(8, 8, false, Image.FORMAT_RGB8).save_jpg(dir + "/photos/" + n)
	var a := Store.new(dir + "/gallery.json")
	a.read()
	var one := a.add("하나", "a.jpg")
	for r: String in Hall.HALLS:
		var l := Hall.opening(r)
		l.frames[0].photoId = one
		if r == "hall2":
			l.frames[1].photoId = 77
			l.frames[2].photoId = 88
		a.layouts[r] = l
	a.info[str(one)] = Store.tidy({"title": "강가", "price": 1000})
	a.hearts[str(one)] = true
	var up := Store.web_photo({"id": 500.0, "title": "강가", "description": null, "imageUrl": "https://x/i.jpg", "thumbnailUrl": null}, 7)
	ok(up.thumb == "https://x/i.jpg" and up.about == "", "썸네일이 없으면 원본")
	a.adopt(one, 500, up)
	ok(a.layouts.values().all(func(l: Dictionary) -> bool: return l.frames[0].photoId == 500) and a.photos.is_empty(), "올린 사진은 두 전시장 모두 새 번호로")
	ok(a.info["500"].price == 1000 and a.hearts.has("500") and not a.info.has(str(one)) and a.web[500].edited, "가격과 하트도 따라감")
	a.web[77] = Store.web_photo({"id": 77.0, "title": "걸림"}, 7)
	a.web[99] = Store.web_photo({"id": 99.0, "title": "안 걸림"}, 7)
	a.seen = "표시"
	a.write()
	var b := Store.new(dir + "/gallery.json")
	b.read()
	ok(b.web == {500: a.web[500], 77: a.web[77]} and b.seen == "표시", "걸린 서버 사진만 기억 %s" % [b.web.keys()])
	ok(b.layouts.hall2.frames[1].photoId == 77 and b.layouts.hall2.frames[2].photoId == 0, "모르는 번호는 기본 작품으로")
	ok(Hall.clean(b.layouts.hall2) != null, "서버에 보낼 배치 모양")
	for l: Dictionary in b.layouts.values():
		l.frames[0].photoId = 0
	for i in Store.MAX_PHOTOS:
		b.add("", "x%d.jpg" % i)
	ok(b.trim() == [500] and not FileAccess.file_exists(dir + "/photos/a.jpg"), "넘치면 서버에도 있는 사진부터")
	for f: String in ["/gallery.json", "/photos/b.jpg", "/photos", ""]:
		DirAccess.remove_absolute(dir + f)


## 로그인 기억 — 다른 서버의 것은 쓰지 않고, 안전하지 않은 주소로는 보내지 않는다
func _session() -> void:
	var path := OS.get_cache_dir().path_join("gallery-account-%d/account.dat" % OS.get_process_id())
	var a := Account.new()
	a.file = path
	ok(a._take({"accessToken": "ACCESS-T", "refreshToken": "REFRESH-T", "member": {"id": 7.0, "name": "전시작가", "instagramId": null, "email": "a@b.c"}}), "로그인 받기")
	var raw := FileAccess.get_file_as_bytes(path).get_string_from_ascii()
	ok(not raw.contains("REFRESH-T") and not raw.contains("ACCESS-T"), "토큰을 그대로 적어 두지 않음")
	var b := Account.new()
	b.file = path
	b.restore()
	ok(b.is_in() and b.member.id == 7 and b._refresh == "REFRESH-T" and b._access == "" and not b.member.has("email"), "다시 켜도 로그인")
	var c := Account.new()
	c.file = path
	c.api = "https://other.example/api"
	c.restore()
	ok(not c.is_in(), "다른 서버에는 쓰지 않음")
	for t: Array in [["https://a.b/api", true], ["http://localhost:8090/api", true], ["http://a.b/api", false], ["http://localhost.evil/api", false]]:
		c.api = t[0]
		ok(c._safe() == t[1], "주소 %s" % t[0])
	b._forget()
	ok(not b.is_in() and not FileAccess.file_exists(path), "로그아웃하면 지움")
	ok(Account.reason(400, {"message": "이유"}) == "이유" and Account.reason(500, {"message": "속"}) != "속" and Account.reason(0, null) == Account.ASLEEP, "이유 글자")
	DirAccess.remove_absolute(path.get_base_dir())
	for x: Account in [a, b, c]:
		x.free()
