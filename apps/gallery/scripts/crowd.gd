class_name Crowd
extends Node3D
## 전시를 보러 온 다른 관람객들 — 작품 하나를 골라 걸어가 한참 보고, 다음 작품으로 간다.
## 내가 보러 가는 작품 앞은 비켜 주고, 서로 부딪히지 않게 옆으로 비켜 걷는다.

signal stepped(at: Vector3)

const COUNT := {"hall1": 8, "hall2": 5}
const APART := 0.62
## 옷·머리·바지·키
const LOOKS := [
	[Color(0.62, 0.56, 0.47), Color(0.10, 0.07, 0.05), Color(0.13, 0.13, 0.15), 0.95],
	[Color(0.30, 0.10, 0.10), Color(0.10, 0.08, 0.07), Color(0.07, 0.07, 0.08), 1.03],
	[Color(0.34, 0.37, 0.30), Color(0.22, 0.14, 0.08), Color(0.24, 0.21, 0.17), 0.92],
	[Color(0.64, 0.62, 0.59), Color(0.11, 0.09, 0.08), Color(0.12, 0.15, 0.22), 0.97],
	[Color(0.05, 0.05, 0.055), Color(0.42, 0.41, 0.40), Color(0.05, 0.05, 0.06), 1.05],
	[Color(0.18, 0.26, 0.36), Color(0.14, 0.09, 0.06), Color(0.30, 0.28, 0.25), 1.0],
	[Color(0.50, 0.33, 0.18), Color(0.10, 0.08, 0.07), Color(0.09, 0.09, 0.10), 0.94],
	[Color(0.28, 0.28, 0.29), Color(0.30, 0.20, 0.11), Color(0.10, 0.11, 0.15), 1.02],
]

var people: Array[Dictionary] = []   ## {body, pos, facing, path, at(보러 가는·보고 있는 작품), wait, stuck, speed, sway}
var _rng := RandomNumberGenerator.new()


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
		body.dress(look[0], look[1], look[2], look[3])
		people.append(it)
	for p in people:
		p.merge({"path": [] as Array[Vector3], "at": -1, "wait": 0.0, "stuck": 0.0, "speed": _rng.randf_range(0.95, 1.3), "sway": _rng.randf() * TAU}, true)
	settle(layout)


## 벽이 바뀌었을 때(꾸미기를 마쳤을 때)도 다시 자리를 잡는다
func settle(layout: Dictionary) -> void:
	var spawn := Hall.center(Hall.cell_of(layout.spawn))
	for p in people:
		p.pos = spawn
		p.at = -1
		p.path.clear()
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


## me 내 자리, mine 내가 보러 가거나 보고 있는 작품(없으면 -1), eye 카메라 자리
func step(delta: float, layout: Dictionary, me: Vector3, mine: int, eye: Vector3) -> void:
	for p in people:
		if p.at < 0:
			continue
		var before: Vector3 = p.pos
		if p.path:
			_go(delta, layout, p)
		else:
			p.facing = lerp_angle(p.facing, _toward(layout, p) + sin(p.sway) * 0.07, 1.0 - exp(-delta * 4.0))
			p.sway += delta * 0.6
			p.wait -= delta * (6.0 if p.at == mine else 1.0) # 내가 보러 오면 자리를 내준다
			if p.wait <= 0.0:
				_leave(layout, p, mine)
		_give_way(delta, layout, p, me)
		var gone := before.distance_to(p.pos)
		if p.path:
			p.stuck = p.stuck + delta if gone < WALK_MIN * delta else 0.0
			if p.stuck > 0.8:
				p.stuck = 0.0
				_leave(layout, p, mine)
		p.body.walk(gone if p.path else 0.0, delta)
		_place(p)
		var flat := Vector2(eye.x - p.pos.x, eye.z - p.pos.z).length()
		p.body.visible = flat > 0.75 # 카메라가 사람 속으로 들어가지 않게


const WALK_MIN := 0.15


func _go(delta: float, layout: Dictionary, p: Dictionary) -> void:
	var to: Vector3 = p.path[0] - p.pos
	to.y = 0
	if to.length() < 0.14:
		p.path.pop_front()
		return
	var dir := to.normalized()
	p.facing = lerp_angle(p.facing, atan2(-dir.x, -dir.z), 1.0 - exp(-delta * 6.0))
	p.pos = Hall.push_out(layout, p.pos + dir * minf(p.speed * delta, to.length()))


func _leave(layout: Dictionary, p: Dictionary, mine: int) -> void:
	p.wait = _rng.randf_range(6.0, 14.0)
	var i := _choose(layout, p, mine)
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
		if o is Dictionary and (o == p or o.at < 0):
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
