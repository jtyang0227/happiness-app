class_name Visitor
extends Node3D
## 관람객(키 1.72m). 몸은 tools/make_visitor.py가 만든 모델이고, 걸은 거리에 맞춰 셰이더가 팔다리를 흔든다.

var stride := 0.0
var _swing := 0.0
var _mat := ShaderMaterial.new()
var _body: MeshInstance3D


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
		add_child(m)
	var shade := room.blob(0.34, 0.5)
	shade.position.y = 0.006
	add_child(shade)


## 이번에 걸은 거리(m)
func walk(dist: float, delta: float) -> void:
	stride += dist * 4.4
	_swing = move_toward(_swing, 1.0 if dist > 0.0005 else 0.0, delta * 5.0)
	_mat.set_shader_parameter("swing", sin(stride) * _swing)
	_mat.set_shader_parameter("lift_l", maxf(0.0, cos(stride)) * 0.85 * _swing)
	_mat.set_shader_parameter("lift_r", maxf(0.0, -cos(stride)) * 0.85 * _swing)
