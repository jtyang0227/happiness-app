class_name Sound
extends Node
## 낮은 울림은 늘 깔리고, 손을 따라 나는 소리는 작품마다 다르다(모래·물·천·유리·쇠 비늘). 손이 있는 쪽 스피커에서 더 크게 난다.
## 파일은 tools/make_sounds.py가 만든다.

## 작품 → 손을 따라 나는 소리, 손이 가장 빠를 때 크기, 느릴 때와 빠를 때의 높이,
##        다음 사진이 시작될 때와 다 바뀌었을 때 한 번 나는 소리
const SETS := {
	"sand": {"rub": preload("res://sounds/sand.wav"), "loud": 0.55, "pitch": Vector2(0.8, 1.15),
		"begin": null, "open": preload("res://sounds/open.wav")},
	"pond": {"rub": preload("res://sounds/water.wav"), "loud": 0.55, "pitch": Vector2(0.86, 1.08),
		"begin": preload("res://sounds/drop.wav"), "open": preload("res://sounds/open-pond.wav")},
	"silk": {"rub": preload("res://sounds/silk.wav"), "loud": 0.5, "pitch": Vector2(0.9, 1.12),
		"begin": preload("res://sounds/turn.wav"), "open": preload("res://sounds/open-silk.wav")},
	"pane": {"rub": preload("res://sounds/wipe.wav"), "loud": 0.5, "pitch": Vector2(0.88, 1.14),
		"begin": preload("res://sounds/pour.wav"), "open": preload("res://sounds/open-pane.wav")},
	"scales": {"rub": preload("res://sounds/scales.wav"), "loud": 0.5, "pitch": Vector2(0.92, 1.1),
		"begin": preload("res://sounds/flip.wav"), "open": preload("res://sounds/open-scales.wav")},
	"ink": {"rub": preload("res://sounds/brush.wav"), "loud": 0.55, "pitch": Vector2(0.86, 1.1),
		"begin": preload("res://sounds/blot.wav"), "open": preload("res://sounds/open-ink.wav")},
}
## 사진이 멈추면 사라지는 바탕 소리. 창에는 비가 온다
const BEDS := {"pane": preload("res://sounds/rain.wav")}
const BUS := "Hands"

var volume := 0.7
var _kind := "sand"
var _low := AudioStreamPlayer.new()
var _rubs := {}
var _beds := {}
var _once := {"begin": AudioStreamPlayer.new(), "open": AudioStreamPlayer.new(), "calm": AudioStreamPlayer.new()} ## 하나로 쓰면 앞 소리가 잘린다
var _pan := AudioEffectPanner.new()


func _ready() -> void:
	var bus := AudioServer.get_bus_index(BUS)
	if bus < 0:
		bus = AudioServer.bus_count
		AudioServer.add_bus(bus)
		AudioServer.set_bus_name(bus, BUS)
	while AudioServer.get_bus_effect_count(bus) > 0:
		AudioServer.remove_bus_effect(bus, 0)
	AudioServer.add_bus_effect(bus, _pan)
	_loop(_low, preload("res://sounds/low.wav"))
	for kind: String in SETS:
		_rubs[kind] = AudioStreamPlayer.new()
		_rubs[kind].bus = BUS
		_loop(_rubs[kind], SETS[kind].rub)
	for kind: String in BEDS:
		_beds[kind] = AudioStreamPlayer.new()
		_loop(_beds[kind], BEDS[kind])
	_once.calm.stream = preload("res://sounds/calm.wav")
	for p: AudioStreamPlayer in _once.values():
		add_child(p)


func _loop(p: AudioStreamPlayer, from: AudioStreamWAV) -> void:
	var s: AudioStreamWAV = from.duplicate()
	s.loop_mode = AudioStreamWAV.LOOP_FORWARD
	s.loop_begin = 0
	s.loop_end = int(s.get_length() * s.mix_rate)
	p.stream = s
	p.volume_db = -80.0
	add_child(p)
	p.play()


## energy는 손이 휘젓는 정도 0~1, where는 가장 빠른 손의 자리(왼쪽 0, 오른쪽 1), still은 사진이 멈춘 정도 0~1
func tick(dt: float, energy: float, awake: float, where := 0.5, still := 0.0) -> void:
	_low.volume_linear = lerpf(_low.volume_linear, volume * lerpf(0.10, 0.32, awake), 1.0 - exp(-dt * 0.8))
	for kind: String in _rubs:
		var p: AudioStreamPlayer = _rubs[kind]
		var how: Dictionary = SETS[kind]
		p.volume_linear = lerpf(p.volume_linear, volume * energy * how.loud if kind == _kind else 0.0, 1.0 - exp(-dt * 10.0))
		p.pitch_scale = lerpf(how.pitch.x, how.pitch.y, energy)
	for kind: String in _beds:
		var p: AudioStreamPlayer = _beds[kind]
		var k := lerpf(0.35, 1.0, awake) * (1.0 - still) * 0.6 if kind == _kind else 0.0
		p.volume_linear = lerpf(p.volume_linear, volume * k, 1.0 - exp(-dt * 1.6))
	_pan.pan = lerpf(_pan.pan, clampf(where * 2.0 - 1.0, -1.0, 1.0) * 0.55, 1.0 - exp(-dt * 4.0))


## 어느 작품이 걸렸나
func piece(kind: String) -> void:
	_kind = kind


## 다음 사진이 번지기 시작했다
func begin() -> void:
	_ring("begin", SETS[_kind].begin, 0.45)


## 다음 사진으로 다 바뀌었다
func open() -> void:
	_ring("open", SETS[_kind].open, 0.35)


## 움직임이 멈춰 사진이 또렷해진다
func calm() -> void:
	_ring("calm", _once.calm.stream, 0.22)


func _ring(name: String, s: AudioStream, k: float) -> void:
	if volume <= 0.01 or s == null:
		return
	var p: AudioStreamPlayer = _once[name]
	if p.stream != s:
		p.stream = s
	p.volume_linear = volume * k
	p.play()
