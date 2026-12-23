class_name Hands
extends RefCounted
## 마우스·손가락·센서·카메라에서 온 것을 모두 "벽 위의 손"으로 맞춘다.

const MOST := 16

var aspect := 16.0 / 9.0
var all := {}            ## id → {id, pos, vel, r, w, on, age}
var _spots := {}         ## 이번 프레임에 알려 준 자리


## 손이 있는 자리(벽 0~1). 매 프레임 불러도, 움직일 때만 불러도 된다
func put(id: String, uv: Vector2, r := 0.115) -> void:
	_spots[id] = Vector2(uv.x * aspect, uv.y)
	if not all.has(id):
		all[id] = {"id": id, "pos": _spots[id], "vel": Vector2.ZERO, "r": r, "w": 0.0, "on": true, "age": 0.0}
	all[id].on = true
	all[id].r = r


## 카메라처럼 자리와 빠르기를 함께 아는 경우
func shove(id: String, uv: Vector2, vel: Vector2, r: float) -> void:
	all[id] = {"id": id, "pos": Vector2(uv.x * aspect, uv.y), "vel": vel, "r": r, "w": 1.0, "on": false, "age": 0.0}
	_spots.erase(id)


func lift(id: String) -> void:
	if all.has(id):
		all[id].on = false


func keep(prefix: String, ids: Array) -> void:
	for id: String in all:
		if id.begins_with(prefix) and not ids.has(id):
			lift(id)


func clear() -> void:
	all.clear()
	_spots.clear()


func tick(dt: float) -> void:
	for id: String in all.keys():
		var h: Dictionary = all[id]
		h.age += dt
		if _spots.has(id):
			var raw: Vector2 = (_spots[id] - h.pos) / maxf(dt, 0.001)
			h.vel = h.vel.lerp(raw.limit_length(6.0), 1.0 - exp(-dt * 22.0))
			h.pos = _spots[id]
		else:
			h.vel *= exp(-dt * (14.0 if h.on else 6.0))
		h.w = move_toward(h.w, 1.0 if h.on else 0.0, dt * (8.0 if h.on else 4.0))
		if not h.on and h.w <= 0.0:
			all.erase(id)
	_spots.clear()


## 빠른 손부터 16개
func list() -> Array:
	var a := all.values()
	a.sort_custom(func(x: Dictionary, y: Dictionary) -> bool: return x.vel.length_squared() * x.w > y.vel.length_squared() * y.w)
	return a.slice(0, MOST)
