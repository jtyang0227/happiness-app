class_name Press
extends RefCounted
## 톡 누르기와 꾹 누르기. 제자리에서 누르는 손을 "그 둘레를 도는 손"으로 바꿔 준다.
## 그래서 작품들은 따로 배우지 않아도 알아듣는다: 톡이면 한 번 휙, 꾹이면 점점 넓게.

const HOLD_AFTER := 0.32          ## 이만큼 가만히 누르고 있으면 꾹(초)
const LOOSE := 0.03               ## 이보다 많이 움직이면 끄는 것이다(벽 높이)
const TAP := 0.4                  ## 톡 한 번에 손이 도는 시간
const WIDE := 0.24                ## 꾹 누를 때 가장 넓게 도는 크기
const FILL := 2.6                 ## 거기까지 걸리는 시간

var burst := Vector2(-1, -1)      ## 꾹 눌렀다 놓은 자리(벽 0~1). 읽는 쪽이 (-1, -1)로 되돌린다
var _down := {}                   ## 누르고 있는 손 → {from, at, age, turn, loose}
var _taps := {}


## down: 지금 누르고 있는 손 → 자리(벽 0~1)
func tick(dt: float, hands: Hands, down: Dictionary) -> void:
	for id: String in down:
		if not _down.has(id):
			_down[id] = {"from": down[id], "at": down[id], "age": 0.0, "turn": randf() * TAU, "loose": false}
		var d: Dictionary = _down[id]
		d.age += dt
		d.at = down[id]
		if d.age < HOLD_AFTER and _far(hands, d.at - d.from) > LOOSE:
			d.loose = true
		if not d.loose and d.age >= HOLD_AFTER:
			var full := clampf((d.age - HOLD_AFTER) / FILL, 0.0, 1.0)
			var wide := lerpf(0.035, WIDE, sqrt(full))
			d.turn += dt * lerpf(1.1, 1.7, full) / wide
			hands.put("hold" + id, d.at + _round(hands, d.turn, wide), lerpf(0.10, 0.19, full))
	for id: String in _down.keys():
		if down.has(id):
			continue
		var d: Dictionary = _down[id]
		_down.erase(id)
		if d.loose:
			continue
		if d.age >= HOLD_AFTER + 0.35:
			burst = d.at
		else:
			_taps["tap" + id] = {"at": d.at, "age": 0.0, "turn": randf() * TAU}
	for id: String in _taps.keys():
		var t: Dictionary = _taps[id]
		t.age += dt
		if t.age > TAP:
			_taps.erase(id)
			continue
		var part: float = t.age / TAP
		hands.put(id, t.at + _round(hands, t.turn + part * TAU * 1.35, lerpf(0.02, 0.11, part)), 0.13)


## 이 손짓이 쓰고 있는 손들의 이름
func ids() -> Array:
	var a := _taps.keys()
	for id: String in _down:
		if not _down[id].loose and _down[id].age >= HOLD_AFTER:
			a.append("hold" + id)
	return a


func _far(hands: Hands, uv: Vector2) -> float:
	return Vector2(uv.x * hands.aspect, uv.y).length()


func _round(hands: Hands, turn: float, wide: float) -> Vector2:
	return Vector2(cos(turn) / hands.aspect, sin(turn)) * wide
