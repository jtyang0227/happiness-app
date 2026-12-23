class_name Crowd
extends Node3D
## 전시를 보러 온 다른 관람객들 — 작품 하나를 골라 걸어가 한참 보고, 다음 작품으로 간다. 가끔 의자에 앉아 쉰다.
## 내가 보러 가는 작품 앞은 비켜 주고, 말을 걸면 인사하고, 함께 다니며 이야기도 한다.

signal stepped(at: Vector3)
signal said(who: Dictionary, text: String)

const COUNT := {"hall1": 8, "hall2": 5}
const APART := 0.62
const WALK_MIN := 0.15
## 옷·머리·바지·키·머리 길이
const LOOKS := [
	[Color(0.62, 0.56, 0.47), Color(0.10, 0.07, 0.05), Color(0.13, 0.13, 0.15), 0.95, 0.85],
	[Color(0.30, 0.10, 0.10), Color(0.10, 0.08, 0.07), Color(0.07, 0.07, 0.08), 1.03, 0.0],
	[Color(0.34, 0.37, 0.30), Color(0.22, 0.14, 0.08), Color(0.24, 0.21, 0.17), 0.92, 0.35],
	[Color(0.64, 0.62, 0.59), Color(0.11, 0.09, 0.08), Color(0.12, 0.15, 0.22), 0.97, 1.0],
	[Color(0.05, 0.05, 0.055), Color(0.42, 0.41, 0.40), Color(0.05, 0.05, 0.06), 1.05, 0.0],
	[Color(0.18, 0.26, 0.36), Color(0.14, 0.09, 0.06), Color(0.30, 0.28, 0.25), 1.0, 0.12],
	[Color(0.50, 0.33, 0.18), Color(0.10, 0.08, 0.07), Color(0.09, 0.09, 0.10), 0.94, 0.6],
	[Color(0.28, 0.28, 0.29), Color(0.30, 0.20, 0.11), Color(0.10, 0.11, 0.15), 1.02, 0.0],
]
const TALK := {
	"look": ["빛이 참 곱네요.", "가까이서 보니 또 다르네요.", "여기서 한참 서 있게 돼요.", "이 자리에 걸길 잘했네요.", "조용해서 좋다.",
		"어디서 찍은 걸까요?", "멀리서 볼 때가 더 좋은 것 같아요.", "제목이 뭐였더라…"],
	"mine": ["이 사진, 분위기가 정말 좋아요.", "직접 찍은 사진이래요.", "이런 순간을 어떻게 담았을까요?", "이 사진은 집에 걸고 싶어요."],
	"liked": ["사람들이 이 작품을 좋아하나 봐요.", "하트가 붙어 있네요. 저도 마음에 들어요."],
	"call": ["무슨 작품이길래 그러지?", "저도 가까이서 볼래요.", "아, 이 작품이군요."],
	"hello": ["안녕하세요. 천천히 둘러보세요.", "안녕하세요! 전시 어때요?", "안녕하세요. 이쪽 작품도 좋아요.", "네, 안녕하세요."],
	"join": ["좋아요, 같이 봐요.", "마침 혼자 보기 아쉬웠어요. 가요!"],
	"part": ["덕분에 즐거웠어요. 저는 더 둘러볼게요.", "네, 또 봬요."],
	"mate": ["이건 어떤 마음으로 걸었을까요?", "저는 이 작품이 제일 좋아요.", "옆 작품이랑 이어지는 느낌이에요.", "여기 조명이 잘 어울려요."],
	"rest": ["잠깐 앉았다 갈게요.", "앉아서 보니 더 좋네요."],
	"photo": ["저도 나오나요?", "하나, 둘, 셋!", "예쁘게 찍어 주세요."],
	"wall": ["앗, 벽이 움직이네요!", "잠깐만요, 비킬게요."],
	"all": ["벌써 다 보셨어요?", "좋은 전시였죠?"],
}

var people: Array[Dictionary] = []   ## {body, pos, facing, path, at(보러 가는·보고 있는 작품), wait, stuck, speed, sway, …}
var liked := func(_i: int) -> bool: return false
var mine := func(_i: int) -> bool: return false
var _rng := RandomNumberGenerator.new()
var _quiet := 4.0             ## 혼잣말 사이의 쉼
var _last := {}               ## 이야기 묶음 → 마지막에 한 말


## 전시장에 들어올 때 — 사람들을 작품 앞에 이미 서 있게 놓는다
func gather(layout: Dictionary, room: Room, seed_ := 0) -> void:
	if seed_:
		_rng.seed = seed_
	else:
		_rng.randomize()
	var want: int = COUNT[layout.room]
	while people.size() > want:
		people.pop_back().body.queue_free()
	while people.size() < want:
		var body := Visitor.new()
		add_child(body)
		body.build(room)
		var it := {"body": body}
		body.stepped.connect(func() -> void: stepped.emit(it.pos))
		var look: Array = LOOKS[people.size() % LOOKS.size()]
		body.dress(look[0], look[1], look[2], look[3], look[4])
		people.append(it)
	for p in people:
		p.merge({"path": [] as Array[Vector3], "at": -1, "wait": 0.0, "stuck": 0.0, "speed": _rng.randf_range(0.95, 1.3), "sway": _rng.randf() * TAU,
			"met": false, "mate": false, "talk": 0.0, "guest": 0.0, "seat": {}, "again": 0.0}, true)
	settle(layout)


## 벽이 바뀌었을 때(꾸미기를 마쳤을 때)도 다시 자리를 잡는다
func settle(layout: Dictionary) -> void:
	var spawn := Hall.center(Hall.cell_of(layout.spawn))
	for p in people:
		p.pos = spawn
		p.at = -1
		p.path.clear()
		_rise(p)
	for p in people:
		var i := _choose(layout, p, -1)
		var path: Variant = Hall.route_to_frame(layout, spawn, i, _rng.randf_range(-0.35, 0.35)) if i >= 0 else null
		p.body.visible = path != null and not path.is_empty()
		if not p.body.visible: # 볼 작품이 없으면 이 사람은 없다
			continue
		p.at = i
		p.pos = path[-1]
		p.facing = _toward(layout, p)
		p.wait = _rng.randf_range(1.0, 9.0)
		_place(p)


## 아무도 보고 있지 않은 작품 가운데 하나 — 가까운 쪽을 조금 더 자주
func _choose(layout: Dictionary, me: Dictionary, avoid: int) -> int:
	var free: Array[int] = []
	var weight: Array[float] = []
	var sum := 0.0
	for i in layout.frames.size():
		if i == avoid or i == me.at or people.any(func(o: Dictionary) -> bool: return o != me and o.at == i):
			continue
		free.append(i)
		weight.append(1.0 / (3.0 + Hall.center(Hall.stand(layout.frames[i])).distance_to(me.pos)))
		sum += weight[-1]
	var dart := _rng.randf() * sum
	for k in free.size():
		dart -= weight[k]
		if dart <= 0.0:
			return free[k]
	return -1


func _toward(layout: Dictionary, p: Dictionary) -> float:
	var away: Vector3 = p.pos - Hall.frame_mount(layout, layout.frames[p.at]).pos
	return atan2(away.x, away.z)


func _say(p: Dictionary, about: String) -> void:
	var lines: Array = TALK[about].filter(func(t: String) -> bool: return t != _last.get(about))
	_last[about] = lines[_rng.randi() % lines.size()]
	said.emit(p, _last[about])


func _about(i: int) -> String:
	return "mine" if mine.call(i) else "liked" if liked.call(i) and _rng.randf() < 0.6 else "look"


# ── 내가 하는 일에 반응하기 ───────────────────────────────

## 말 걸기 — 처음엔 인사, 다시 걸면 함께 다니고, 함께 다닐 때 걸면 헤어진다
func talk(p: Dictionary) -> void:
	p.talk = 3.0
	if p.mate:
		p.mate = false
		p.wait = 0.0
		_say(p, "part")
	elif p.met:
		p.mate = true
		p.talk = 1.4
		p.path.clear()
		_rise(p)
		_say(p, "join")
	else:
		p.met = true
		_say(p, "hello")
	p.body.greet()


func verb(p: Dictionary) -> String:
	return "그만 같이 보기" if p.mate else "같이 보자고 하기" if p.met else "말 걸기"


## 내 앞에 서 있는 사람
func ahead(me: Vector3, yaw: float, far := 1.9) -> Dictionary:
	var look := Vector3(0, 0, -1).rotated(Vector3.UP, yaw)
	var best := {}
	for p in people:
		if p.at < 0:
			continue
		var to: Vector3 = p.pos - me
		if to.length() < far and to.normalized().dot(look) > 0.70:
			far = to.length()
			best = p
	return best


## 좋아요를 누르면 가까운 사람 둘이 궁금해서 보러 온다
func call_over(layout: Dictionary, i: int) -> void:
	var near := people.filter(func(p: Dictionary) -> bool: return p.at >= 0 and p.at != i and not p.mate and p.guest <= 0.0)
	var to: Vector3 = Hall.frame_mount(layout, layout.frames[i]).pos
	near.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a.pos.distance_squared_to(to) < b.pos.distance_squared_to(to))
	for k in mini(2, near.size()):
		var p: Dictionary = near[k]
		var path: Variant = Hall.route_to_frame(layout, p.pos, i, 0.95 if k else -0.95)
		if path == null:
			continue
		_rise(p)
		p.at = i
		p.path = path
		p.guest = 12.0
		p.wait = _rng.randf_range(5.0, 8.0)
		if k == 0:
			_say(p, "call")


## 사진 찍는 동안 가까이 있는 사람은 카메라를 보고 손을 흔든다
func pose(on: bool, layout: Dictionary, camera: Camera3D) -> void:
	for p in people:
		var to: Vector3 = p.pos - camera.position
		to.y = 0
		var seen: bool = on and p.at >= 0 and to.length() < 5.5 and to.length() > 1.0 \
			and (-camera.global_basis.z).dot(to.normalized()) > 0.80 and Hall.clear_line(layout, camera.position, p.pos, 0.05)
		if seen and p.body.pose.wave == 0.0 and _quiet <= 0.0:
			_quiet = 5.0
			_say(p, "photo")
		p.body.pose.wave = 1.0 if seen else 0.0
		if seen and p.body.pose.sit == 0.0:
			p.talk = maxf(p.talk, 0.4)


func cheer() -> void:
	var k := 0
	for p in people:
		if p.at >= 0 and p.seat.is_empty():
			p.body.greet()
			k += 1
			if k <= 2:
				_say(p, "all")


## 미는 가벽에 닿으면 비켜난다
func shove(layout: Dictionary, wall: Rect2) -> void:
	for p in people:
		var at := Vector2(p.pos.x, p.pos.z)
		var near := at.clamp(wall.position, wall.end)
		if p.at < 0 or at.distance_to(near) > 0.42:
			continue
		var out := (at - near).normalized() if at != near else (at - wall.get_center()).normalized()
		p.pos = Hall.push_out(layout, Vector3(near.x + out.x * 0.42, 0, near.y + out.y * 0.42))
		if _quiet <= 0.0:
			_quiet = 5.0
			_say(p, "wall")


func sits(at: Vector3) -> bool:
	return people.any(func(p: Dictionary) -> bool: return not p.seat.is_empty() and p.seat.pos.distance_to(at) < 0.3)


func _rise(p: Dictionary) -> void:
	if not p.seat.is_empty() and p.body.pose.sit > 0.0:
		p.pos = p.seat.side
	p.seat = {}
	p.body.pose.sit = 0.0


# ── 매 순간 ────────────────────────────────────────────────

## me 내 자리·보는 쪽, going 내가 보러 가거나 보고 있는 작품(없으면 -1), eye 카메라 자리
func step(delta: float, layout: Dictionary, me: Vector3, yaw: float, going: int, eye: Vector3) -> void:
	_quiet -= delta
	for p in people:
		if p.at < 0:
			continue
		if p.at >= layout.frames.size():
			p.at = 0
		var before: Vector3 = p.pos
		p.guest -= delta
		p.talk -= delta
		if p.talk > 0.0:
			var to := me - Vector3(p.pos)
			p.facing = lerp_angle(p.facing, atan2(-to.x, -to.z), 1.0 - exp(-delta * 7.0))
		elif p.mate:
			_beside(delta, layout, p, me, yaw, going)
		elif not p.seat.is_empty() and p.path.is_empty():
			_rest(delta, layout, p, going)
		elif p.path:
			_go(delta, layout, p, p.speed)
			if p.path.is_empty() and p.seat.is_empty() and _quiet <= 0.0 and p.pos.distance_to(me) < 7.5 and _rng.randf() < 0.6:
				_quiet = _rng.randf_range(4.0, 9.0)
				_say(p, _about(p.at))
		else:
			p.facing = lerp_angle(p.facing, _toward(layout, p) + sin(p.sway) * 0.07, 1.0 - exp(-delta * 4.0))
			p.sway += delta * 0.6
			p.wait -= delta * (6.0 if p.at == going and p.guest <= 0.0 else 1.0) # 내가 보러 오면 자리를 내준다
			if p.wait <= 0.0:
				_leave(layout, p, going)
		if p.body.pose.sit == 0.0:
			_give_way(delta, layout, p, me)
		var gone := before.distance_to(p.pos)
		if p.path and p.talk <= 0.0:
			p.stuck = p.stuck + delta if gone < WALK_MIN * delta else 0.0
			if p.stuck > 0.8:
				p.stuck = 0.0
				p.path.clear()
				if not p.mate:
					_rise(p)
					_leave(layout, p, going)
		p.body.walk(gone if p.path or p.mate else 0.0, delta)
		_place(p)
		var flat := Vector2(eye.x - p.pos.x, eye.z - p.pos.z).length()
		p.body.visible = flat > 0.75 # 카메라가 사람 속으로 들어가지 않게


func _go(delta: float, layout: Dictionary, p: Dictionary, speed: float) -> void:
	var to: Vector3 = p.path[0] - p.pos
	to.y = 0
	if to.length() < 0.14:
		p.path.pop_front()
		return
	var dir := to.normalized()
	p.facing = lerp_angle(p.facing, atan2(-dir.x, -dir.z), 1.0 - exp(-delta * 6.0))
	p.pos = Hall.push_out(layout, p.pos + dir * minf(speed * delta, to.length()))


## 함께 다니기 — 내 왼쪽 옆자리로(카메라는 오른쪽 어깨 너머로 본다) 따라온다
func _beside(delta: float, layout: Dictionary, p: Dictionary, me: Vector3, yaw: float, going: int) -> void:
	var spot := me + Vector3(-0.95, 0, 0.10).rotated(Vector3.UP, yaw)
	if Hall.push_out(layout, spot, 0.34).distance_squared_to(spot) > 0.0001:
		spot = me + Vector3(0.95, 0, 0.10).rotated(Vector3.UP, yaw)
	var far: float = p.pos.distance_to(spot)
	p.again -= delta
	if far > (0.35 if p.path else 1.1) and p.again <= 0.0:
		p.again = 0.35
		if Hall.clear_line(layout, p.pos, spot):
			p.path = [spot] as Array[Vector3]
		else:
			var path: Variant = Hall.route(layout, p.pos, Hall.to_cell(me))
			p.path = path if path != null else [] as Array[Vector3]
	if p.path:
		_go(delta, layout, p, clampf(far * 1.3, 1.2, 3.4))
	elif going >= 0:
		var away: Vector3 = p.pos - Hall.frame_mount(layout, layout.frames[going]).pos
		p.facing = lerp_angle(p.facing, atan2(away.x, away.z), 1.0 - exp(-delta * 5.0))
		if p.at != going: # 새 작품 앞에 함께 섰다
			p.at = going
			_quiet = 4.0
			_say(p, _about(going) if _rng.randf() < 0.4 else "mate")
	else:
		p.facing = lerp_angle(p.facing, yaw, 1.0 - exp(-delta * 2.0))


func _rest(delta: float, layout: Dictionary, p: Dictionary, going: int) -> void:
	if not Hall.benches(layout).has(p.seat.bench): # 가벽이 와서 의자가 치워졌다
		_rise(p)
		return
	if p.body.pose.sit == 0.0:
		p.body.pose.sit = 1.0
		p.wait = _rng.randf_range(9.0, 18.0)
		if _quiet <= 0.0:
			_quiet = 6.0
			_say(p, "rest")
	p.pos = p.pos.lerp(p.seat.pos, 1.0 - exp(-delta * 6.0))
	p.facing = lerp_angle(p.facing, p.seat.facing, 1.0 - exp(-delta * 6.0))
	p.wait -= delta
	if p.wait <= 0.0:
		_rise(p)
		_leave(layout, p, going)


func _leave(layout: Dictionary, p: Dictionary, going: int) -> void:
	p.wait = _rng.randf_range(6.0, 14.0)
	if _rng.randf() < 0.22: # 쉬었다 가기
		for b in Hall.benches(layout):
			var s := Hall.seat(layout, b, _rng.randi() % 2)
			if sits(s.pos) or s.pos.distance_to(p.pos) > 9.0:
				continue
			var way: Variant = Hall.route(layout, p.pos, Hall.to_cell(s.side))
			if way != null:
				way.append(s.side)
				p.path = way
				p.seat = s
				return
	var i := _choose(layout, p, going)
	if i < 0:
		return
	var path: Variant = Hall.route_to_frame(layout, p.pos, i, _rng.randf_range(-0.35, 0.35))
	if path != null:
		p.at = i
		p.path = path


## 너무 가까우면 옆으로 비켜선다 — 마주 오면 서로 오른쪽으로
func _give_way(delta: float, layout: Dictionary, p: Dictionary, me: Vector3) -> void:
	var push := Vector3.ZERO
	for o: Variant in people + [me]:
		if o is Dictionary and (is_same(o, p) or o.at < 0):
			continue
		var off: Vector3 = p.pos - (o if o is Vector3 else o.pos)
		off.y = 0
		var d := off.length()
		if d > APART:
			continue
		var out := off / d if d > 0.01 else Vector3(1, 0, 0)
		push += (out + Vector3(-out.z, 0, out.x) * 0.6) * (APART - d) / APART
	if push != Vector3.ZERO:
		p.pos = Hall.push_out(layout, p.pos + push.limit_length(1.0) * 1.6 * delta)


func _place(p: Dictionary) -> void:
	p.body.position = p.pos
	p.body.rotation.y = p.facing
