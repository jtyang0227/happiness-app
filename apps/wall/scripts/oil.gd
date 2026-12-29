class_name Oil
extends Piece
## 유화 — 사진을 붓질 수만 번으로 다시 그린 그림이다. 아무도 없으면 넓은 붓으로 거칠게 칠한 채 걸려 있고,
## 다가가면 그 앞부터 가는 붓질이 하나씩 얹혀 사진에 가까워진다.
## 손은 나이프다. 젖은 물감을 끌고 가면 색이 결을 따라 섞이고 옆으로 둑이 선다. 그 위에 다음 그림의 붓질이 다시 얹힌다.
## 캔버스는 한 장이고 지워지지 않는다: 매 프레임 지난 캔버스를 손으로 밀고, 차례가 온 붓질을 그 위에 얹는다.

const JOINTS := 8                 ## 붓질 하나의 마디 수. oil_stroke.gdshader와 같아야 한다
const GAP := [0.040, 0.023, 0.0125, 0.0070] ## 층마다 붓질 사이(벽 높이의 몇 배). 앞의 둘이 넓은 붓, 뒤의 둘이 가는 붓
const FLOW := 240                 ## 붓이 갈 길을 적는 그림의 줄 수

var _count := Vector2i.ZERO
var _way := {}                    ## 손마다 나이프가 향한 쪽과 온 길
var _fresh := 2                   ## 캔버스를 새로 만든 뒤 몇 프레임은 지금 사진을 통째로 그려 놓고 시작한다


func _init() -> void:
	firm = true
	steps = [480, 360, 260]
	rows = 480
	pace = 0.62


func _seers() -> Array:
	var all := ["last", "lay", "art", "flow0", "flow1"]
	for slot in 2:
		for kind in ["wide", "wide_h", "thin", "thin_h"]:
			all.append(kind + str(slot))
	return all


func _ready() -> void:
	_page("ground", "oil_ground")
	_seldom.append("ground")
	for slot in 2:
		_page("flow%d" % slot, "oil_flow")
		_mats["flow%d" % slot].set_shader_parameter("side", float(slot))
		_seldom.append("flow%d" % slot)
	for slot in 2:
		for kind: String in ["wide", "wide_h", "thin", "thin_h"]:
			var name := kind + str(slot)
			_strokes(name)
			_mats[name].set_shader_parameter("side", float(slot))
			_mats[name].set_shader_parameter("what", 1.0 if kind.ends_with("h") else 0.0)
			_mats[name].set_shader_parameter("gap", Vector4(GAP[0], GAP[1], GAP[2], GAP[3]))
			_link(name, "flow", "flow%d" % slot)
			_seldom.append(name)
	_page("mark", "oil_mark")
	_page("lay", "oil_lay")
	_page("mark_was", "keep")
	_page("kept", "keep")
	_page("art", "oil_art")
	_link("mark", "prev", "mark_was")
	_link("mark_was", "from", "mark")
	_link("lay", "prev", "kept")
	_link("kept", "from", "lay")
	for page: String in ["mark", "mark_was"] + _seldom:
		_link("lay", page, page)
	for page: String in ["lay", "mark", "thin_h0", "thin_h1"]:
		_link("art", page, page)
	_hang(["art"] as Array[String])
	_black()


func _strokes(name: String) -> void:
	var v := SubViewport.new()
	v.disable_3d = true
	v.use_hdr_2d = name.contains("h")
	v.transparent_bg = true
	add_child(v)
	var m := MultiMeshInstance2D.new()
	m.material = _material("oil_stroke")
	v.add_child(m)
	_pages[name] = v
	_mats[name] = m.material


static func _strip() -> ArrayMesh:
	var at := PackedVector2Array()
	var index := PackedInt32Array()
	for j in JOINTS + 1:
		at.append(Vector2(-1, j)); at.append(Vector2(1, j))
	for j in JOINTS:
		var k := j * 2
		index.append_array([k, k + 1, k + 2, k + 1, k + 3, k + 2])
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = at
	a[Mesh.ARRAY_INDEX] = index
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return m


func _brushes(layers: Array, strip: ArrayMesh) -> MultiMesh:
	var dice := RandomNumberGenerator.new()
	dice.seed = 7
	var buffer := PackedFloat32Array()
	for layer: int in layers:
		var cols := ceili(aspect / GAP[layer]) + 2
		var many := cols * (ceili(1.0 / GAP[layer]) + 2)
		var deck := PackedInt32Array(range(many))
		for i in range(many - 1, 0, -1):
			var j := dice.randi_range(0, i)
			var was := deck[i]; deck[i] = deck[j]; deck[j] = was
		var from := buffer.size()
		buffer.resize(from + many * 12)
		for i in many:
			var k := from + i * 12
			buffer[k] = 1.0; buffer[k + 5] = 1.0
			buffer[k + 8] = deck[i] % cols
			buffer[k + 9] = deck[i] / cols
			buffer[k + 10] = layer
	var m := MultiMesh.new()
	m.transform_format = MultiMesh.TRANSFORM_2D
	m.use_custom_data = true
	m.mesh = strip
	m.instance_count = buffer.size() / 12
	m.buffer = buffer
	return m


func fit(size: Vector2) -> void:
	super(size)
	var dots := _fit_art(size)
	var strip := _strip()
	var wide := _brushes([0, 1], strip)
	var thin := _brushes([2, 3], strip)
	if _pages.lay.size != dots or _pages.mark.size.y != rows:
		_fresh = 2
	for page: String in ["mark", "mark_was"]:
		_size_page(page, Vector2i(ceili(rows * aspect), rows))
	for page: String in ["ground", "lay", "kept"]:
		_size_page(page, dots)
	for slot in 2:
		_size_page("flow%d" % slot, Vector2i(ceili(FLOW * aspect), FLOW))
		for kind: String in ["wide", "wide_h", "thin", "thin_h"]:
			var v: SubViewport = _pages[kind + str(slot)]
			v.size = dots
			var m: MultiMeshInstance2D = v.get_child(0)
			m.multimesh = wide if kind.begins_with("wide") else thin
			RenderingServer.canvas_item_set_custom_rect(m.get_canvas_item(), true, Rect2(Vector2.ZERO, dots))
	_tell(_mats.keys(), "aspect", aspect)
	for page in _seldom:
		_once(page)


func frame(slot: int, rect: Rect2) -> void:
	super(slot, rect)
	for kind: String in ["flow", "wide", "wide_h", "thin", "thin_h"]:
		_once(kind + str(slot))


func tick(dt: float, hands: Array, mood: Mood) -> void:
	super(dt, hands, mood)
	var at := pack_hands(hands, false)
	var moves := ["mark", "lay"]
	_tell(moves, "turns", _ways(hands))
	_tell(moves, "hands", at[0])
	_tell(moves, "pushes", at[1])
	_tell(moves, "count", mini(hands.size(), 16))
	_tell(moves, "locked", 1.0 if mood.locked() else 0.0)
	_tell(["mark"], "dt", dt)
	_tell(moves, "fresh", 1.0 if _fresh > 0 else 0.0)
	_fresh -= 1
	_tell(["mark"], "people", pack_people(mood))
	_tell(["mark"], "crowd", mood.people.size())
	_tell(["mark"], "front", mood.front)
	_mats.lay.set_shader_parameter("passing", 1.0 if mood.front.z >= 0.0 else 0.0)
	_tell(["mark"], "hush", smoothstep(0.4, 2.4, mood.quiet) if mood.present() else 0.0)
	var live := ["mark", "lay", "art", "last"]
	_tell(live, "clock", _clock)
	_tell(live, "calm", smoothstep(0.0, 1.0, mood.calm))
	_tell(live, "goal", mood.goal)


## 나이프마다 어느 쪽을 보고 얼마나 왔는지. 날은 가던 쪽에서 천천히 돌고, 처음 한 뼘은 힘이 덜 실린다
func _ways(hands: Array) -> PackedVector4Array:
	var turns := PackedVector4Array(); turns.resize(16)
	var kept := {}
	for i in mini(hands.size(), 16):
		var h: Dictionary = hands[i]
		var w: Dictionary = _way.get(h.id, {"to": Vector2.RIGHT, "gone": 0.0, "from": float(hash(h.id) % 97) * 3.7})
		var go: float = h.step.length()
		if go > 1e-5:
			var to: Vector2 = h.step / go
			if w.gone == 0.0 or w.to.dot(to) < -0.2:
				w.to = to
				w.from += 5.3
				w.gone = 0.0
			else:
				w.to = w.to.lerp(to, 1.0 - exp(-go / 0.03)).normalized()
			w.gone += go
		turns[i] = Vector4(w.to.x, w.to.y, w.from + w.gone, smoothstep(0.0, 0.13, w.gone))
		kept[h.id] = w
	_way = kept
	return turns
