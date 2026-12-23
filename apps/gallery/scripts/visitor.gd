class_name Visitor
extends Node3D
## 관람객(키 1.72m). 몸은 tools/make_visitor.py가 만든 모델이고, 걸은 거리에 맞춰 셰이더가 팔다리를 흔든다.

signal stepped               ## 발이 바닥에 닿은 순간

var stride := 0.0
var _swing := 0.0
var _mat := ShaderMaterial.new()
var pose := {"sit": 0.0, "push": 0.0, "wave": 0.0, "bow": 0.0}   ## 바라는 자세(0 ~ 1)
var _now := {"sit": 0.0, "push": 0.0, "wave": 0.0, "bow": 0.0}
var _bow_left := 0.0
var _clock := randf() * 6.0
var _cast: MeshInstance3D       ## 바닥에 눕는 그림자
var _cast_yaw := 0.0
var _cast_dark := 0.0
var _light := Vector4.ZERO


func build(room: Room) -> void:
	_mat.shader = preload("res://shaders/visitor.gdshader")
	var scene: Node = preload("res://models/visitor.glb").instantiate()
	var mesh: Mesh = scene.find_children("*", "MeshInstance3D", true, false)[0].mesh
	scene.free()
	for s: float in [1.0, -1.0]: # 제자리와 바닥에 비친 모습
		var m := MeshInstance3D.new()
		m.mesh = mesh
		m.material_override = _mat
		m.scale.y = s
		if s < 0: # 멀면 비친 모습은 보이지 않으니 그리지 않는다
			m.visibility_range_end = 12.0
		add_child(m)
	var shade := room.blob(0.34, 0.5)
	shade.position.y = 0.006
	add_child(shade)
	_cast = room.cast()
	_cast.position.y = 0.007
	add_child(_cast)


func dress(coat: Color, hair: Color, leg: Color, tall: float, long_hair := 0.0) -> void:
	_mat.set_shader_parameter("long_hair", long_hair)
	for k: Array in [["coat", coat], ["hair", hair], ["leg", leg]]:
		_mat.set_shader_parameter(k[0], Vector3(k[1].r, k[1].g, k[1].b))
	scale = Vector3(lerpf(1.0, tall, 0.6), tall, lerpf(1.0, tall, 0.6))


## 고개 숙여 인사하고 다시 선다
func greet() -> void:
	_bow_left = 0.75


func lit(from: Vector4) -> void:
	_mat.set_shader_parameter("lamp", from)
	_light = from


func seated() -> float:
	return _now.sit


## 이번에 걸은 거리(m)
func walk(dist: float, delta: float) -> void:
	var before := floori(stride / PI + 0.5)
	stride += dist * 4.4
	_swing = move_toward(_swing, 1.0 if dist > 0.0005 else 0.0, delta * 5.0)
	if floori(stride / PI + 0.5) != before and _swing > 0.3:
		stepped.emit()
	_clock += delta
	if _light.w > 0.0: # 그림자는 비추는 작품의 반대쪽으로 천천히 돈다
		_cast_yaw = lerp_angle(_cast_yaw, atan2(-_light.x, -_light.z), 1.0 - exp(-delta * 5.0))
	_cast_dark = lerpf(_cast_dark, minf(_light.w * 1.5, 0.62) * (1.0 - 0.6 * _now.sit), 1.0 - exp(-delta * 5.0))
	_cast.rotation.y = _cast_yaw - global_rotation.y
	_cast.material_override.set_shader_parameter("strength", _cast_dark)
	_bow_left -= delta
	pose.bow = 1.0 if _bow_left > 0.0 else 0.0
	for k: String in pose:
		if _now[k] != pose[k]:
			_now[k] = lerpf(_now[k], pose[k], 1.0 - exp(-delta * 7.0))
			if absf(_now[k] - pose[k]) < 0.002:
				_now[k] = pose[k]
			_mat.set_shader_parameter(k, _now[k])
	if _now.wave > 0.0:
		_mat.set_shader_parameter("shake", sin(_clock * 9.0))
	_mat.set_shader_parameter("swing", sin(stride) * _swing)
	_mat.set_shader_parameter("lift_l", maxf(0.0, cos(stride)) * 0.85 * _swing)
	_mat.set_shader_parameter("lift_r", maxf(0.0, -cos(stride)) * 0.85 * _swing)
