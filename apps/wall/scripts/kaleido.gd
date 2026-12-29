class_name Kaleido
extends Piece
## 만화경 — 손을 대면 그 밑의 세모 한 조각을 거울 셋이 끝없이 되비춰 벽 전체가 무늬가 된다. 손을 옮기면 무늬가
## 함께 흐르고, 두 손을 벌리고 비틀면 세모가 커지고 돈다. 멈추면 유리가 바깥에서부터 한 장씩 일어섰다 사진으로 눕는다.
## 칸마다 적어 두는 것이 없다. 손 밑의 자리·각도·크기와 어디까지 펼쳐졌는지만 셈하고, 나머지는 셰이더 한 장이 그린다

const HOLD := 0.5      # 손이 멈추고 이만큼은 무늬를 붙들고 있는다(초)
const OPENS := 1.2     # 벽 끝까지 펼쳐지는 데 걸리는 시간
const SHUTS := 1.8     # 도로 접히는 데 걸리는 시간. 사진이 또렷해지기 시작하기 전에 끝난다

var _heart := Vector2(-1, -1)
var _open := 0.0
var _spin := 0.0
var _twist := 0.0
var _span := 0.42
var _idle := 9.0
var _stir := 0.0
var _lead := ""
var _angle := 0.0
var _paired := false
var _wakes := PackedFloat32Array()


func _init() -> void:
	steps = [480, 360, 260]
	rows = 480
	pace = 0.8
	share = 0.24
	_wakes.resize(16)


func _seers() -> Array:
	return ["last", "kaleido"]


func _ready() -> void:
	_page("kaleido", "kaleido")
	_hang(["kaleido"] as Array[String])
	_black()


func fit(size: Vector2) -> void:
	super(size)
	_fit_art(size)
	_mats.kaleido.set_shader_parameter("aspect", aspect)


## 세모 한 변. 좁은 화면에서는 작게 해야 무늬가 보인다
func _base() -> float:
	return 0.42 * clampf(aspect * 1.35, 0.6, 1.0)


## 벽 끝의 세모까지 다 누우려면 얼마나 펼쳐야 하나
func _far() -> float:
	var reach := 0.0
	for corner: Vector2 in [Vector2.ZERO, Vector2(aspect, 0), Vector2(0, 1), Vector2(aspect, 1)]:
		reach = maxf(reach, _heart.distance_to(corner))
	return 0.8 * (2.0 * reach / (_span * 0.8660254) + 2.0) + 4.0


func tick(dt: float, hands: Array, mood: Mood) -> void:
	super(dt, hands, mood)
	var first := {}
	var other := {}
	var fast := 0.0
	for h: Dictionary in hands:
		fast = maxf(fast, h.vel.length())
		if first.is_empty() or str(h.id) == _lead:
			other = first
			first = h
		elif other.is_empty():
			other = h
	_idle = 0.0 if fast > Mood.MOVING else _idle + dt
	_stir = lerpf(_stir, clampf(fast * 0.9, 0.0, 1.0), 1.0 - exp(-dt * 4.0))
	var size := _base()
	var pull := 0.10 * _stir
	var paired: bool = not first.is_empty() and not other.is_empty() and first.pos.distance_to(other.pos) > 0.12
	if not first.is_empty():
		_lead = str(first.id)
		var to: Vector2 = first.pos
		pull += first.vel.x * 0.55 - first.vel.y * 0.25
		if paired: # 두 손: 사이가 벌어지면 커지고 비틀면 돈다
			var arm: Vector2 = other.pos - first.pos
			to = (first.pos + other.pos) * 0.5
			size = clampf(arm.length() * 0.9, _base() * 0.6, _base() * 1.6)
			pull = clampf(angle_difference(_angle, arm.angle()) / maxf(dt, 0.001), -6.0, 6.0) if _paired else 0.0
			_angle = arm.angle()
		if _open < 0.05 or _heart.x < 0.0:
			_heart = to
			_span = size
		_heart = _heart.lerp(to, 1.0 - exp(-dt * 11.0))
	_paired = paired
	_span = lerpf(_span, size, 1.0 - exp(-dt * 3.0))
	_twist = lerpf(_twist, clampf(pull, -3.0, 3.0), 1.0 - exp(-dt * 6.0))
	_spin = wrapf(_spin + _twist * dt, -PI, PI)
	var far := _far()
	if _idle < HOLD and _heart.x >= 0.0:
		_open = minf(_open + dt * far / OPENS, far)
	else:
		_open = maxf(minf(_open, far) - dt * far / SHUTS, 0.0)
	if mood.calm >= 1.0:
		_open = 0.0

	for i in 16:
		var want: float = mood.calm
		for person: Vector2 in mood.people:
			var reach := lerpf(0.30, 0.85, person.y)
			want = maxf(want, person.y * exp(-pow(((i + 0.5) / 16.0 * aspect - person.x) / reach, 2.0)))
		want = minf(want * 1.25, 1.0)
		_wakes[i] = lerpf(_wakes[i], want, 1.0 - exp(-dt * (2.6 if want > _wakes[i] else 0.45)))

	var it := ["kaleido"]
	_tell(it, "wakes", _wakes)
	_tell(it, "heart", _heart)
	_tell(it, "spin", _spin)
	_tell(it, "span", _span)
	_tell(it, "open", _open)
	_tell(it, "stir", _stir)
	_tell(it, "front", mood.front)
	var all := _mats.keys()
	_tell(all, "clock", _clock)
	_tell(all, "calm", smoothstep(0.0, 1.0, mood.calm))
	_tell(all, "goal", mood.goal)
