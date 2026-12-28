class_name Sound
extends Node
## 낮은 울림은 늘 깔리고, 모래 소리는 휘젓는 만큼만 커진다. 파일은 tools/make_sounds.py가 만든다.

var volume := 0.7
var _low := AudioStreamPlayer.new()
var _sand := AudioStreamPlayer.new()
var _bell := AudioStreamPlayer.new()
var _open := preload("res://sounds/open.wav")
var _calm := preload("res://sounds/calm.wav")


func _ready() -> void:
	for pair: Array in [[_low, preload("res://sounds/low.wav")], [_sand, preload("res://sounds/sand.wav")]]:
		var s: AudioStreamWAV = pair[1].duplicate()
		s.loop_mode = AudioStreamWAV.LOOP_FORWARD
		s.loop_begin = 0
		s.loop_end = int(s.get_length() * s.mix_rate)
		pair[0].stream = s
		pair[0].volume_db = -80.0
		add_child(pair[0])
		pair[0].play()
	_bell.max_polyphony = 3
	add_child(_bell)


func tick(dt: float, energy: float, awake: float) -> void:
	_low.volume_linear = lerpf(_low.volume_linear, volume * lerpf(0.10, 0.32, awake), 1.0 - exp(-dt * 0.8))
	_sand.volume_linear = lerpf(_sand.volume_linear, volume * energy * 0.55, 1.0 - exp(-dt * 10.0))
	_sand.pitch_scale = lerpf(0.8, 1.15, energy)


func open() -> void:
	_ring(_open, 0.35)


func calm() -> void:
	_ring(_calm, 0.22)


func _ring(s: AudioStream, k: float) -> void:
	if volume <= 0.01:
		return
	_bell.stream = s
	_bell.volume_linear = volume * k
	_bell.play()


func piece(_kind: String) -> void:
	pass
