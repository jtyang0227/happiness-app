class_name Sound
extends Node
## 낮은 울림은 늘 깔리고, 손을 따라 나는 소리는 작품마다 다르다(종이·모래·물·천·유리·쇠 비늘·붓·나이프·날갯짓·약 접시). 손이 있는 쪽 스피커에서 더 크게 난다.
## 현은 악기다 — 뜯은 줄마다 제 음이 나고, 왼쪽 줄은 왼쪽 스피커에서 낮게, 오른쪽 줄은 오른쪽에서 높게 울린다.
## 파일은 tools/make_sounds.py가 만든다.

## 작품 → 손을 따라 나는 소리, 손이 가장 빠를 때 크기, 느릴 때와 빠를 때의 높이,
##        다음 사진이 시작될 때와 다 바뀌었을 때 한 번 나는 소리. wake는 가만히 있던 사진에 손이 닿을 때(암실은 이때 불이 꺼진다)
const SETS := {
	"prints": {"rub": preload("res://sounds/paper.wav"), "loud": 0.55, "pitch": Vector2(0.88, 1.12),
		"begin": preload("res://sounds/whirl.wav"), "open": preload("res://sounds/open-prints.wav")},
	"blocks": {"rub": preload("res://sounds/wood.wav"), "loud": 0.5, "pitch": Vector2(0.92, 1.1),
		"begin": preload("res://sounds/tumble.wav"), "open": preload("res://sounds/open-blocks.wav")},
	"kaleido": {"rub": preload("res://sounds/beads.wav"), "loud": 0.42, "pitch": Vector2(0.9, 1.12),
		"begin": preload("res://sounds/spin.wav"), "open": preload("res://sounds/open-kaleido.wav")},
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
	"strings": {"rub": preload("res://sounds/strings.wav"), "loud": 0.3, "pitch": Vector2(1.0, 1.0),
		"begin": preload("res://sounds/strum.wav"), "open": preload("res://sounds/open-strings.wav")},
	"oil": {"rub": preload("res://sounds/knife.wav"), "loud": 0.55, "pitch": Vector2(0.84, 1.08),
		"begin": preload("res://sounds/scrape.wav"), "open": preload("res://sounds/open-oil.wav")},
	"wings": {"rub": preload("res://sounds/flutter.wav"), "loud": 0.55, "pitch": Vector2(0.9, 1.12),
		"begin": preload("res://sounds/swarm.wav"), "open": preload("res://sounds/open-wings.wav")},
	"darkroom": {"rub": preload("res://sounds/tray.wav"), "loud": 0.55, "pitch": Vector2(0.88, 1.08), "wake": preload("res://sounds/switch.wav"),
		"begin": preload("res://sounds/develop.wav"), "open": preload("res://sounds/open-dark.wav")},
}
## 사진이 멈추면 사라지는 바탕 소리. 창에는 비가 오고, 암실에는 환풍기가 돌고 물이 듣는다
const BEDS := {"pane": preload("res://sounds/rain.wav"), "darkroom": preload("res://sounds/sink.wav")}
const BUS := "Hands"
## 현의 음 — 옥타브마다 하나씩 녹음해 두고(110·220·440·880 Hz) 그 사이는 빠르기를 바꿔 낸다. 아무렇게나 훑어도 어울리는 다섯 음만 쓴다
const STRINGS := [preload("res://sounds/string-0.wav"), preload("res://sounds/string-1.wav"), preload("res://sounds/string-2.wav"), preload("res://sounds/string-3.wav")]
const SCALE := [0, 2, 4, 7, 9]
const NOTES := 18                 ## 벽의 왼쪽 끝에서 오른쪽 끝까지
const PLACES := 5                 ## 좌우로 나눈 자리(스피커 사이)
const VOICES := 20                ## 함께 울리는 음. 넘치면 가장 오래된 음을 끊는다
const APART := 0.028              ## 음과 음 사이(초). 아무리 빨리 훑어도 한꺼번에 쏟아지지 않는다

var volume := 0.7
var _kind := "sand"
var _low := AudioStreamPlayer.new()
var _rubs := {}
var _beds := {}
var _once := {"wake": AudioStreamPlayer.new(), "begin": AudioStreamPlayer.new(), "open": AudioStreamPlayer.new(), "calm": AudioStreamPlayer.new()} ## 하나로 쓰면 앞 소리가 잘린다
var _pan := AudioEffectPanner.new()
var _voices: Array[AudioStreamPlayer] = []
var _next := 0
var _wait := 0.0
var _queue: Array[Vector2] = []   ## 아직 못 낸 음: 벽의 가로 자리(0~1), 세기(0~1)


func _ready() -> void:
	var bus := AudioServer.get_bus_index(BUS)
	if bus < 0:
		bus = AudioServer.bus_count
		AudioServer.add_bus(bus)
		AudioServer.set_bus_name(bus, BUS)
	while AudioServer.get_bus_effect_count(bus) > 0:
		AudioServer.remove_bus_effect(bus, 0)
	AudioServer.add_bus_effect(bus, _pan)
	for i in PLACES:
		_place("Place%d" % i, (float(i) / (PLACES - 1) * 2.0 - 1.0) * 0.7)
	for i in VOICES:
		_voices.append(AudioStreamPlayer.new())
		add_child(_voices[i])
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


func _place(bus_name: String, pan: float) -> void:
	if AudioServer.get_bus_index(bus_name) >= 0:
		return
	var bus := AudioServer.bus_count
	AudioServer.add_bus(bus)
	AudioServer.set_bus_name(bus, bus_name)
	var effect := AudioEffectPanner.new()
	effect.pan = pan
	AudioServer.add_bus_effect(bus, effect)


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
	_wait -= dt
	while _wait <= 0.0 and not _queue.is_empty():
		_wait = maxf(_wait, -dt) + APART
		_pluck(_queue.pop_front())


## 이번 프레임에 울린 현들. 밀린 음이 많으면 오래된 것부터 버린다(소리가 손보다 늦게 따라오지 않게)
func pluck(notes: PackedVector2Array) -> void:
	for n in notes:
		_queue.append(n)
	while _queue.size() > 6:
		_queue.pop_front()


func _pluck(n: Vector2) -> void:
	if volume <= 0.01:
		return
	var step := clampi(floori(n.x * NOTES), 0, NOTES - 1)
	var half: int = SCALE[step % SCALE.size()] + 12 * floori(float(step) / SCALE.size())
	var near := clampi(roundi((half - 1.0) / 12.0), 0, STRINGS.size() - 1)
	var p := _voices[_next]
	_next = (_next + 1) % VOICES
	p.stream = STRINGS[near]
	p.pitch_scale = pow(2.0, half / 12.0 - near)
	p.bus = "Place%d" % clampi(roundi(n.x * (PLACES - 1)), 0, PLACES - 1)
	# 높은 음은 귀에 더 크게 들린다
	p.volume_linear = volume * lerpf(0.06, 0.30, n.y) * lerpf(1.15, 0.7, n.x) * randf_range(0.85, 1.0)
	p.play()


## 어느 작품이 걸렸나
func piece(kind: String) -> void:
	_kind = kind


## 가만히 있던 사진에 손이 닿았다
func wake() -> void:
	_ring("wake", SETS[_kind].get("wake"), 0.40)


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
