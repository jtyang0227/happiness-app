class_name Mood
extends RefCounted
## 벽의 상태 — 잠듦·깨어남·고요함, 사진이 다음으로 넘어가는 때. 화면 없이 규칙만 있다.
## 좌표는 벽 높이를 1로 본다(x 0~aspect, y 0~1).

signal turned                     ## 다음 사진이 벽을 다 채웠다
signal calmed                     ## 움직임이 멈춰 사진이 또렷해지기 시작했다
signal stirred                    ## 가만히 있던 사진에 손이 닿아 움직이기 시작했다

const CELLS := Vector2i(32, 18)   ## 손이 지나간 곳을 세는 칸
const TURN_AT := 0.38             ## 보통은 이만큼 헤치면 나머지는 저절로 번진다
const STILL_AFTER := 2.4          ## 움직임이 이만큼 없으면 고요해진다(초)
const MOVING := 0.16              ## 이보다 느린 손은 멈춘 것으로 본다(벽 높이/초)
const LINGER := 25.0              ## 손을 거둬도 이만큼은 보고 있는 것으로 친다
const FADE := 8.0

var aspect := 16.0 / 9.0
var idle_seconds := 60.0          ## 아무도 없을 때 사진을 바꾸는 간격
var pace := 1.0                   ## 다음 사진이 번지는 빠르기(작품마다 다르다)
var share := TURN_AT              ## 이만큼 헤치면 저절로 번진다(작품마다 다르다)
var tall := false                 ## 손이 지나간 자리를 벽 위아래 전체로 친다(현)
var still_after := STILL_AFTER    ## 스스로 공연하는 동안에는 덜 기다린다
var landing := 0.0                ## 사진이 넘어간 뒤 다 내려앉기까지 더 기다리는 시간(작품마다 다르다)
var ready := false                ## 다음 사진이 준비됐다
var goal := 1.0                   ## 알갱이가 넘어갈 칸(0 또는 1)
var front := Vector3(0, 0, -1)    ## 번지는 물결: 시작한 곳, 반지름(음수면 없음)
var calm := 0.0
var quiet := 0.0
var astir := false                ## 손이 사진을 만지는 중이다. 멈칫하는 동안도 치지만, 다음 사진이 준비되기 전과 막 넘어간 뒤에는 아니다
var energy := 0.0                 ## 손이 휘젓는 정도 0~1(소리에 쓴다)
var people: Array[Vector2] = []   ## x 자리, 가까움
var _watch := {}                  ## 누구 → {x, left, near}
var _touched := PackedByteArray()
var _alone := 0.0
var _rest := 0.0
var _last := Vector2.ZERO
var _was_calm := false
var _aloft := 0.0                 ## 넘어간 사진이 다 내려앉을 때까지 남은 시간
var _hurry := false


func _init() -> void:
	_touched.resize(CELLS.x * CELLS.y)


func present() -> bool:
	return not people.is_empty()


func locked() -> bool:
	return not ready or _rest > 0.0


func progress() -> float:
	return float(_touched.count(1)) / _touched.size()


## hands: [{id, pos, vel, r, w}], seen: [{id, x, near}] — 센서가 직접 알려 준 사람
func tick(dt: float, hands: Array, seen: Array = []) -> void:
	_rest = maxf(0.0, _rest - dt)
	_aloft = maxf(0.0, _aloft - dt)
	if _hurry: # 손이 와도 듣지 않고 사진부터 또렷하게
		hands = []
	var busy := 0.0
	for h: Dictionary in hands:
		var speed: float = h.vel.length() * h.w
		busy = maxf(busy, speed)
		if speed > MOVING or not _watch.has(h.id):
			_watch[h.id] = {"x": h.pos.x, "left": LINGER, "near": 1.0, "fade": FADE}
		else:
			_watch[h.id].x = h.pos.x
		if speed > MOVING * 2.0 and front.z < 0.0 and not locked():
			_mark(h.pos, h.r * 1.05)
			_last = h.pos
	for s: Dictionary in seen:
		_watch[s.id] = {"x": s.x, "left": 4.0, "near": clampf(s.near, 0.0, 1.0), "fade": 4.0}
	people.clear()
	for id: Variant in _watch.keys():
		var w: Dictionary = _watch[id]
		w.left -= dt
		if w.left <= 0.0:
			_watch.erase(id)
		else:
			people.append(Vector2(w.x, w.near * minf(1.0, w.left / w.fade)))
	people.sort_custom(func(a: Vector2, b: Vector2) -> bool: return a.y > b.y)
	if people.size() > 8:
		people.resize(8)

	energy = lerpf(energy, clampf(busy / 2.2, 0.0, 1.0), 1.0 - exp(-dt * (9.0 if busy / 2.2 > energy else 1.6)))
	quiet = 0.0 if busy > MOVING else quiet + dt
	var stir := not locked() and (busy > MOVING or astir and quiet <= still_after)
	if stir and not astir:
		stirred.emit()
	astir = stir
	var near := people[0].y if present() else 0.0
	var still := present() and near > 0.75 and quiet > still_after and front.z < 0.0 and _aloft <= 0.0
	if still and not _was_calm:
		calmed.emit()
	_was_calm = still
	if _hurry:
		calm = move_toward(calm, 1.0, dt / 0.5)
		_hurry = calm < 1.0
	else:
		calm = move_toward(calm, 1.0, dt / 2.2) if still else move_toward(calm, 0.0, dt / (0.5 if present() else 5.0))

	if front.z >= 0.0:
		front.z += dt * pace * (0.55 + front.z * 0.9)
		if front.z > Vector2(maxf(front.x, aspect - front.x), maxf(front.y, 1.0 - front.y)).length() + 0.75:
			front.z = -1.0
			_finish()
	elif progress() >= share:
		spread(_last)

	_alone = 0.0 if present() else _alone + dt
	if _alone > idle_seconds and ready and front.z < 0.0:
		_alone = 0.0
		spread(Vector2(randf() * aspect, randf()))


## 다음 사진이 한 점에서 번져 나간다
func spread(from: Vector2) -> void:
	if front.z < 0.0 and ready:
		front = Vector3(from.x, from.y, 0.0)


## 하던 것을 그만두고 0.5초 만에 지금 사진으로 돌아간다(작품을 바꿔 달라고 할 때)
func hurry() -> void:
	front.z = -1.0
	_touched.fill(0)
	_hurry = true


## 지금 걸린 사진을 처음부터 또렷하게 둔다. 번지던 중이었으면 그만둔다(다른 작품으로 바꿔 걸 때)
func settle() -> void:
	front.z = -1.0
	_touched.fill(0)
	_rest = 0.0
	calm = 1.0
	quiet = 10.0
	energy = 0.0
	astir = false
	_aloft = 0.0
	_hurry = false


## 번지기를 기다리지 않고 뒤에 걸린 사진을 바로 앞에 놓는다
func land() -> void:
	_finish()
	settle()


func _finish() -> void:
	_touched.fill(0)
	_rest = 1.6
	_aloft = landing
	goal = 1.0 - goal
	ready = false
	turned.emit()


func _mark(at: Vector2, r: float) -> void:
	var cell := Vector2(aspect / CELLS.x, 1.0 / CELLS.y)
	var rows := range(CELLS.y) if tall else range(maxi(0, floori((at.y - r) / cell.y)), mini(CELLS.y, ceili((at.y + r) / cell.y)))
	for x in range(maxi(0, floori((at.x - r) / cell.x)), mini(CELLS.x, ceili((at.x + r) / cell.x))):
		for y: int in rows:
			var to := (Vector2(x, y) + Vector2(0.5, 0.5)) * cell - at
			if absf(to.x) <= r and (tall or to.length() <= r):
				_touched[y * CELLS.x + x] = 1
