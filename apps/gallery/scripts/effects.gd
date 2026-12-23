class_name Effects
extends RefCounted
## 빛 효과 여덟 가지 — 하나씩 켜고 끈다. 세기는 셰이더 전역값 fx_*로 알린다.
## 사진에는 어떤 효과도 칠하지 않는다. 작품 앞에 서면(hush) 공기 중의 것과 화면 가장자리는 저절로 걷힌다.

const LIST := [
	{"id": "shadow", "name": "그림자", "about": "사람이 바닥에 붙어 서고, 액자가 벽에서 떠 보여요", "on": true},
	{"id": "rim", "name": "가장자리 빛", "about": "어두운 곳에서도 사람 테두리가 또렷해요", "on": true},
	{"id": "rays", "name": "빛줄기", "about": "조명과 유리문에서 빛이 내려와요", "on": true},
	{"id": "bloom", "name": "번지는 빛", "about": "켜진 조명 둘레가 부드럽게 번져요", "on": true},
	{"id": "fog", "name": "안개", "about": "먼 벽이 옅어져서 전시장이 깊어 보여요", "on": true},
	{"id": "dust", "name": "빛 입자", "about": "빛줄기 속에 먼지가 천천히 반짝여요", "on": false},
	{"id": "vignette", "name": "비네트", "about": "화면 가장자리를 살짝 어둡게 해요", "on": true},
	{"id": "grade", "name": "색 보정", "about": "밝은 곳은 따뜻하게, 어두운 곳은 푸르게 해요", "on": false},
]
const CLEARS := ["rays", "bloom", "dust", "vignette"]   ## 작품 앞에 서면 걷히는 것

var on := defaults()
var spare := false            ## 느린 기기 — 화면을 넓게 덮는 빛은 그리지 않는다
var now := {}                 ## 지금 세기(0~1) — 켜고 끌 때 스르륵 바뀐다


static func defaults() -> Dictionary:
	var d := {}
	for it: Dictionary in LIST:
		d[it.id] = it.on
	return d


## 저장된 것 가운데 아는 효과만 받는다. 없는 것은 처음 상태로
static func clean(raw: Variant) -> Dictionary:
	var d := defaults()
	if raw is Dictionary:
		for id: String in d:
			if raw.get(id) is bool:
				d[id] = raw[id]
	return d


func step(delta: float, hush: float, plain: bool) -> void:
	var k := 1.0 - exp(-delta * 5.0)
	for id: String in on:
		var to := 1.0 if on[id] and (not plain or id == "shadow") else 0.0 # 위에서 배치를 고칠 때는 그림자만
		if spare and id in ["rays", "bloom", "dust"]:
			to = 0.0
		now[id] = lerpf(now.get(id, 0.0), to, k)
		if id != "vignette":
			RenderingServer.global_shader_parameter_set("fx_" + id, strength(id, hush))


func strength(id: String, hush: float) -> float:
	return now.get(id, 0.0) * ((1.0 - hush) if id in CLEARS else 1.0)
