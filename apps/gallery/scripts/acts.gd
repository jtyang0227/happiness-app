class_name Acts
extends RefCounted
## 몸으로 하는 일 — 걸어가서 가벽 밀기, 의자에 앉기. 하는 동안에는 여기서 몸을 움직인다.

const ARM := 0.62             ## 밀 때 가벽과 몸 사이
const TIME := 1.05            ## 한 칸 미는 시간

var main: Node
var state := ""               ## "" · "reach" 다가가기 · "push" 밀기 · "seat" 앉으러 가기 · "sit" 앉아 있기
var seat := {}
var _part := -1
var _dir := Vector2i.ZERO
var _from := Vector3.ZERO
var _t := 0.0
var _next := {}               ## 다 밀었을 때의 배치
var _again := false
var open := {}                ## 미는 가벽을 뺀 배치 — 카메라가 비켜 갈 것들


## 바로 앞에 있는 가벽과 미는 쪽 {part, dir}
func wall_ahead(far := 1.7) -> Dictionary:
	var look := Vector3(0, 0, -1).rotated(Vector3.UP, main.yaw)
	var d := 0.25
	while d <= far:
		var p: Vector3 = main.pos + look * d
		for i in main.layout.partitions.size():
			var r := Hall.part_rect(main.layout.partitions[i])
			if r.has_point(Vector2(p.x, p.z)):
				var c := r.get_center()
				var off := Vector2(main.pos.x, main.pos.z) - c
				var gap := off.abs() - r.size / 2.0
				var dir := Vector2i(-signi(roundi(off.x * 100)), 0) if gap.x > gap.y else Vector2i(0, -signi(roundi(off.y * 100)))
				return {"part": i, "dir": dir}
		if Hall.walls(main.layout.room).has(Hall.to_cell(p)):
			break
		d += 0.1
	return {}


## 가까운 빈 자리 {bench, slot}
func seat_near(far := 1.8) -> Dictionary:
	var best := {}
	for b in Hall.benches(main.layout):
		for slot in 2:
			var s := Hall.seat(main.layout, b, slot)
			var d: float = s.pos.distance_to(main.pos)
			if d < far and not main.crowd.sits(s.pos):
				far = d
				best = s
	return best


func push(at: Dictionary) -> void:
	_part = at.part
	_dir = at.dir
	var r := Hall.part_rect(main.layout.partitions[_part])
	var d := Vector3(_dir.x, 0, _dir.y)
	var mid := Vector3(r.get_center().x, 0, r.get_center().y)
	var half := (r.size.x if _dir.x else r.size.y) / 2.0
	var wide := maxf((r.size.y if _dir.x else r.size.x) / 2.0 - 0.5, 0.0)
	var side := Vector3(d.z, 0, -d.x)
	_from = mid - d * (half + ARM) + side * clampf((main.pos - mid).dot(side), -wide, wide)
	state = "reach"
	_t = 0.0


func sit(at: Dictionary) -> void:
	seat = at
	state = "seat"
	_t = 0.0


## 일어나거나 손을 뗀다
func stop() -> void:
	if state == "sit" or state == "seat":
		if state == "sit":
			main.pos = Hall.push_out(main.layout, seat.side)
	elif state == "push":
		main.room.nudge(-1, Vector3.ZERO)
		main.pos = Hall.push_out(main.layout, main.pos)
	state = ""
	seat = {}
	main.visitor.pose.sit = 0.0
	main.visitor.pose.push = 0.0


## 몸을 맡고 있으면 true
func step(delta: float, moving: bool, hold: bool) -> bool:
	if state == "":
		return false
	_t += delta
	match state:
		"reach":
			if moving or _t > 2.5:
				stop()
				return false
			var d := Vector3(_dir.x, 0, _dir.y)
			main.pos = main.pos.move_toward(_from, 2.2 * delta)
			_turn(atan2(-d.x, -d.z), delta)
			main.visitor.pose.push = 1.0 if main.pos.distance_to(_from) < 0.5 else 0.0
			if main.pos.distance_to(_from) < 0.01 and _t > 0.30:
				_begin()
		"push":
			var d := Vector3(_dir.x, 0, _dir.y)
			_turn(atan2(-d.x, -d.z), delta)
			_again = hold
			var by := 0.0
			if _next.has("layout"):
				var k := minf(_t / TIME, 1.0)
				by = Hall.CELL * (k * k * (3.0 - 2.0 * k) * 0.35 + (1.0 - pow(1.0 - k, 2.2)) * 0.65)
			else: # 막혔다 — 조금 밀리다 되돌아온다
				by = 0.09 * sin(minf(_t / 0.42, 1.0) * PI)
			main.room.nudge(_part, d * by)
			main.pos = _from + d * by
			main.crowd.shove(main.layout, _swept(d * by))
			if _t >= (TIME if _next.has("layout") else 0.42):
				_finish()
		"seat":
			if moving:
				stop()
				return false
			main.pos = main.pos.move_toward(seat.side, 2.0 * delta)
			_turn(seat.facing, delta)
			if main.pos.distance_to(seat.side) < 0.02:
				state = "sit"
				_t = 0.0
				main.visitor.pose.sit = 1.0
		"sit":
			if moving:
				stop()
				return false
			main.pos = main.pos.lerp(seat.pos, 1.0 - exp(-delta * 6.0))
			if _t < 1.2:
				_turn(seat.facing, delta)
			else:
				main.facing = lerp_angle(main.facing, seat.facing, 1.0 - exp(-delta * 7.0))
	return true


func _turn(to: float, delta: float) -> void:
	main.facing = lerp_angle(main.facing, to, 1.0 - exp(-delta * 9.0))
	main.yaw = lerp_angle(main.yaw, to, 1.0 - exp(-delta * 3.0))


func _begin() -> void:
	state = "push"
	_t = 0.0
	open = Hall.remove_partition(main.layout, _part).layout
	_next = Hall.move_partition(main.layout, _part, _dir)
	if _next.has("layout"):
		main.sounds.slide()
	else:
		main.sounds.play("lamp", 0.55)
		main.ui.show_hint("더는 밀 수 없어요. " + _next.error)


func _swept(by: Vector3) -> Rect2:
	var r := Hall.part_rect(main.layout.partitions[_part])
	r.position += Vector2(by.x, by.z)
	return r


func _finish() -> void:
	if not _next.has("layout"):
		stop()
		return
	_from += Vector3(_dir.x, 0, _dir.y) * Hall.CELL
	main.room.nudge(-1, Vector3.ZERO)
	main.moved_wall(_next.layout)
	if _again:
		_begin()
	else:
		stop()
