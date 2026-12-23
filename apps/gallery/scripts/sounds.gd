class_name Sounds
extends Node3D
## 발소리·실내 울림·가벽 미는 소리. 소리 파일은 tools/make_sounds.py가 만든다(남의 녹음 없음).

var muted := false : set = set_muted
var _steps: Array[AudioStream] = [
	preload("res://sounds/step1.wav"), preload("res://sounds/step2.wav"),
	preload("res://sounds/step3.wav"), preload("res://sounds/step4.wav"),
]
var _mine := AudioStreamPlayer.new()
var _others: Array[AudioStreamPlayer3D] = []
var _air := AudioStreamPlayer.new()
var _slide := AudioStreamPlayer.new()
var _turn := 0
var _one := {                 ## 한 번씩 나는 소리 → [파일, 크기(dB)]
	"heart": [preload("res://sounds/heart.wav"), -10.0], "shutter": [preload("res://sounds/shutter.wav"), -6.0],
	"door": [preload("res://sounds/door.wav"), -15.0], "lamp": [preload("res://sounds/lamp.wav"), -17.0],
	"paper": [preload("res://sounds/paper.wav"), -9.0], "all": [preload("res://sounds/all.wav"), -9.0],
}
var _ones: Array[AudioStreamPlayer] = []


func _ready() -> void:
	if AudioServer.get_bus_index("Hall") < 0: # 넓고 딱딱한 방의 울림
		AudioServer.add_bus()
		var bus := AudioServer.bus_count - 1
		AudioServer.set_bus_name(bus, "Hall")
		var echo := AudioEffectReverb.new()
		echo.room_size = 0.72
		echo.damping = 0.45
		echo.wet = 0.30
		echo.dry = 0.85
		echo.hipass = 0.15
		AudioServer.add_bus_effect(bus, echo)
	_mine.volume_db = -13.0
	_mine.max_polyphony = 3
	_slide.stream = preload("res://sounds/slide.wav")
	_slide.volume_db = -12.0
	for p: AudioStreamPlayer in [_mine, _slide]:
		p.bus = "Hall"
		add_child(p)
	var loop: AudioStreamWAV = preload("res://sounds/air.wav")
	loop.loop_mode = AudioStreamWAV.LOOP_FORWARD
	loop.loop_end = roundi(loop.get_length() * loop.mix_rate)
	_air.stream = loop
	_air.volume_db = -20.0
	add_child(_air)
	_air.play()
	for i in 5:
		var p := AudioStreamPlayer.new()
		p.bus = "Hall"
		add_child(p)
		_ones.append(p)
	for i in 6:
		var p := AudioStreamPlayer3D.new()
		p.bus = "Hall"
		p.volume_db = -14.0
		p.unit_size = 3.0
		p.max_distance = 16.0
		add_child(p)
		_others.append(p)


func set_muted(on: bool) -> void:
	muted = on
	AudioServer.set_bus_mute(0, on)


func play(what: String, pitch := 1.0) -> void:
	var p: AudioStreamPlayer = _ones.pop_front()
	_ones.append(p)
	p.stream = _one[what][0]
	p.volume_db = _one[what][1]
	p.pitch_scale = pitch
	p.play()


func step() -> void:
	_mine.stream = _steps.pick_random()
	_mine.pitch_scale = randf_range(0.94, 1.06)
	_mine.play()


func step_at(at: Vector3) -> void:
	_turn = (_turn + 1) % _others.size()
	var p := _others[_turn]
	p.position = at
	p.stream = _steps.pick_random()
	p.pitch_scale = randf_range(0.88, 1.12)
	p.play()


func slide() -> void:
	_slide.pitch_scale = randf_range(0.95, 1.05)
	_slide.play()
