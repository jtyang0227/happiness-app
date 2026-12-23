class_name Lights
extends RefCounted
## 전시장 조명 — 분위기 세 가지, 들어올 때 하나씩 켜지기, 다가간 작품만 밝아지기

const MOODS := [
	{"name": "환한 낮", "house": 1.0, "gain": 1.0, "dusk": 0.0},
	{"name": "해 질 녘", "house": 0.55, "gain": 1.6, "dusk": 0.5},
	{"name": "작품만 켜기", "house": 0.19, "gain": 2.3, "dusk": 1.0},
]
const REST := 0.80            ## 아무도 가까이 없을 때
const FOCUS := 1.45           ## 앞에 섰거나 마우스를 올렸을 때

var mood := 1
var house := 0.0
var gain := 1.0
var dusk := 0.0
var hush := 0.0               ## 작품 앞에 멈춰 섰을 때 0→1. 둘레는 어두워지고 그 작품만 남는다
var power: Array[float] = []
var _on_at := {}              ## 작품 → 켜질 때까지 남은 시간
var _hold := 0.0              ## 천장 조명이 기다리는 시간


## 모두 끄고, 걷는 순서대로 하나씩 켠다
func open(order: Array[int], count: int, gap := 0.16) -> void:
	power.resize(count)
	power.fill(0.0)
	_on_at.clear()
	for i in count:
		_on_at[i] = 0.35 + gap * maxi(order.find(i), 0)
	house = minf(house, 0.05)
	_hold = 0.55


## 켜지는 순간의 작품들을 돌려준다(딸깍 소리용)
func step(delta: float, count: int, focus: int, hover: int, bright: bool) -> Array[int]:
	var clicked: Array[int] = []
	var want: Dictionary = MOODS[0 if bright else mood]
	var k := 1.0 - exp(-delta * 2.6)
	_hold -= delta
	var low := 1.0 if bright else lerpf(1.0, 0.5, hush)
	if _hold <= 0.0:
		house = lerpf(house, want.house * low, k)
	gain = lerpf(gain, want.gain, k)
	dusk = lerpf(dusk, want.dusk, k)
	while power.size() < count:
		power.append(REST)
	power.resize(count)
	for i in count:
		if _on_at.has(i):
			_on_at[i] -= delta
			if _on_at[i] > 0.0:
				power[i] = lerpf(power[i], 0.0, 1.0 - exp(-delta * 12.0))
				continue
			_on_at.erase(i)
			power[i] = FOCUS # 켜지는 순간 살짝 넘쳤다가 가라앉는다
			clicked.append(i)
		var to := 1.0 if bright else FOCUS if i == focus or i == hover else REST * lerpf(1.0, 0.45, hush)
		power[i] = lerpf(power[i], to, 1.0 - exp(-delta * 5.0))
	RenderingServer.global_shader_parameter_set("house", house)
	RenderingServer.global_shader_parameter_set("lamp_gain", gain)
	RenderingServer.global_shader_parameter_set("dusk", dusk)
	return clicked


## 작품 하나가 받는 밝기
func on_picture(i: int) -> float:
	return minf(house * 0.50 + power[i] * gain * 0.55, 1.0)
