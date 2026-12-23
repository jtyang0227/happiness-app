class_name Room
extends Node3D
## 전시장 그림 — 배치(layout)를 받아 벽·바닥·천장·가벽·액자를 세운다. 규칙은 Hall이 맡는다.
## 바닥에 비친 모습은 같은 물건을 바닥 아래로 뒤집어 한 번 더 그리고, 바닥을 살짝 비치게 해서 만든다.

const FACE_ID := {"down": 0, "left": 1, "right": 2, "up": 3}
const HANG_Y := 1.5            ## 액자 가운데 높이(미술관 기준)
const RAIL_Y := 3.45
const ART_COUNT := 7
const FLOORS := {"wood": 0, "stone": 1, "mint": 2, "night": 3}

var layout: Dictionary
var photos := {}               ## photoId → {title, thumbnailUrl, imageUrl}
var textures := {}             ## photoId → Texture2D(액자용)
var contact := ""             ## 입구 글자 아래 인스타그램(@아이디)
var heading := ""             ## 입구 벽에 붙는 전시 이름(비면 전시장 이름)
var overview := false : set = set_overview
var _told := -1                ## 이름표와 쪽지를 보이는 작품
var marks := func(_i: int) -> Dictionary: return {"heart": false, "notes": [], "title": "", "price": 0, "sold": false}   ## 작품에 붙은 하트·한마디·이름표 글

var _wall_mat := ShaderMaterial.new()
var _part_mat := ShaderMaterial.new()
var _floor_mat := ShaderMaterial.new()
var _ceil_mat := ShaderMaterial.new()
var _lit: Array[ShaderMaterial] = []
var _props := {}
var _base: Node3D
var _outer: MeshInstance3D
var _upper: Node3D             ## 천장·레일 — 위에서 볼 때 감춘다
var _wall_nodes: Array[MeshInstance3D] = []
var _things := Node3D.new()
var _mirror := Node3D.new()
var spare := false            ## 느린 기기 — 바닥에 비친 모습(같은 방을 한 번 더 그린다)을 뺀다
var _parts: Array[Dictionary] = []   ## {node, twin, mat, pos, yaw}
var _frames: Array[Dictionary] = []  ## {node, twin, photo, size, pos, yaw}
var _built := ""
var _decor: Array[Node3D] = []
var _decor_key := []
var _cut := 1.0
var _art: Array[Texture2D] = []
var _doors: Array[Dictionary] = []   ## {leaves, mid, way, open}
var _nudged := {"part": -1, "by": Vector3.ZERO}
var _hover := -1
var _power: Array[float] = []
static var _heart: Texture2D


func _ready() -> void:
	for pair: Array in [[_wall_mat, "wall"], [_part_mat, "wall"], [_floor_mat, "floor"], [_ceil_mat, "ceiling"]]:
		pair[0].shader = load("res://shaders/%s.gdshader" % pair[1])
		_lit.append(pair[0])
	_part_mat.set_shader_parameter("paint", Color(0.97, 0.965, 0.955))
	for i in ART_COUNT:
		_art.append(load("res://art/%d.jpg" % (i + 1)))
	add_child(_things)
	_mirror.scale = Vector3(1, -1, 1)
	add_child(_mirror)


func prop(color: Color, glow := 0.0, rim := 0.0) -> ShaderMaterial:
	var k := [color, glow, rim]
	if not _props.has(k):
		var m := ShaderMaterial.new()
		m.shader = preload("res://shaders/prop.gdshader")
		m.set_shader_parameter("color", color)
		m.set_shader_parameter("glow", glow)
		m.set_shader_parameter("rim", rim)
		_props[k] = m
	return _props[k]


## 배치 반영. animate면 가벽·액자가 새 자리로 미끄러진다
func show_layout(next: Dictionary, animate := false) -> void:
	layout = next
	if _built != layout.room:
		_built = layout.room
		_build_base()
		animate = false
	_floor_mat.set_shader_parameter("kind", FLOORS.get(layout.theme, 0))
	_sync_parts(animate)
	_sync_frames(animate)
	_sync_decor()
	_dress()
	_push_uniforms()


func set_overview(on: bool) -> void:
	overview = on
	_upper.visible = not on
	for d in _decor:
		if d.has_meta("sign"): # 위에서 볼 땐 벽을 낮추니 글자도 치운다
			d.visible = not on
	_mirror.visible = not on and not spare
	_floor_mat.set_shader_parameter("gloss", 0.0 if on or spare else 1.0)
	_dress()


## 위에서 볼 때(가벽 옮기기)는 벽 윗면이 하얗고 바깥 면이 보이고, 조명 기구는 가벽을 가리지 않게 감춘다
func _dress() -> void:
	_outer.visible = overview
	for m: ShaderMaterial in [_wall_mat] + _parts.map(func(p): return p.mat):
		m.set_shader_parameter("top_tone", 0.93 if overview else 0.5)
	for f in _frames:
		for n in f.node.find_children("Spot", "Node3D", true, false):
			n.visible = not overview


## 그림을 거는 데 쓰는 텍스처 — 사진이 아직 안 왔거나 기본 그림이면 전시장 기본 작품
func texture_of(i: int) -> Texture2D:
	var id := int(layout.frames[i].photoId)
	return textures[id] if textures.has(id) else _art[i % ART_COUNT]


func frame_size(i: int) -> Vector2:
	return _frames[i].size


## 마우스를 올린 작품 — 벽에서 살짝 떠오른다
## 이 작품의 이름표·가격·쪽지를 벽에 보인다(-1이면 모두 숨긴다)
func tell(i: int) -> void:
	_told = i
	for it in _frames:
		it.words.visible = it.at == i


func hover(i: int) -> void:
	_hover = i


## 걸으면서 미는 중 — 가벽과 걸린 작품이 손에 붙어 움직인다
func nudge(part: int, by: Vector3) -> void:
	_nudged = {"part": part, "by": by}


func shine(lights: Lights) -> void:
	_power = lights.power.duplicate()
	for i in mini(_frames.size(), _power.size()):
		var it := _frames[i]
		var lit := lights.on_picture(i)
		for m: ShaderMaterial in it.lit:
			m.set_shader_parameter("lit", lit)
		it.lens.set_shader_parameter("lit", minf(_power[i] * 1.2, 1.0))
		for m: ShaderMaterial in [it.beam, it.halo, it.dust]:
			m.set_shader_parameter("power", _power[i]) # 작품 앞에 서면 effects.gd가 모두 걷는다
	var all := _power.duplicate()
	if all.size() < 40:
		all.append(0.8) # 입구 글자
	all.resize(40)
	for m in _lit + _parts.map(func(p): return p.mat):
		m.set_shader_parameter("lamp_power", all)


## 그 자리에 선 사람에게 닿는 작품 조명(xyz 빛이 오는 쪽, w 세기)
func lamp_at(p: Vector3, gain: float) -> Vector4:
	var best := Vector4.ZERO
	for i in mini(_frames.size(), _power.size()):
		var to: Vector3 = _frames[i].node.position - p
		to.y = 0
		var d := to.length()
		if d > 4.0 or d < 0.1 or to.dot(_frames[i].node.basis.z) > 0.0:
			continue
		var w := _power[i] * gain * 0.34 * smoothstep(4.0, 1.0, d)
		if w > best.w:
			var n := (to / d + Vector3(0, 0.45, 0)).normalized()
			best = Vector4(n.x, n.y, n.z, w)
	return best


## 누가 가까이 오면 열리는 유리문. 열리기 시작한 문이 있으면 그 자리
func doors(delta: float, people: Array[Vector3]) -> Variant:
	var opened: Variant = null
	for d in _doors:
		var want := people.any(func(p: Vector3) -> bool: return Vector2(p.x - d.mid.x, p.z - d.mid.z).length() < 2.3)
		if want and not d.want:
			opened = d.mid
		d.want = want
		d.open = move_toward(d.open, 1.0 if want else 0.0, delta * 1.25)
		var slid: Vector3 = d.way * smoothstep(0.0, 1.0, d.open) * (Hall.CELL - 0.10)
		for leaf: Node3D in d.leaves:
			leaf.position = slid
	return opened


func select_part(i: int) -> void:
	for k in _parts.size():
		_parts[k].mat.set_shader_parameter("selected", 1.0 if k == i else 0.0)


func _process(delta: float) -> void:
	var k := 1.0 - exp(-delta * 14.0)
	var moving := false
	for list: Array in [_parts, _frames]:
		for it: Dictionary in list:
			var n: Node3D = it.node
			if _nudged.part >= 0 and it.part == _nudged.part:
				n.position = it.pos + _nudged.by
				moving = true
			elif n.position.distance_squared_to(it.pos) > 0.000001 or absf(angle_difference(n.rotation.y, it.yaw)) > 0.001:
				n.position = n.position.lerp(it.pos, k)
				n.rotation.y = lerp_angle(n.rotation.y, it.yaw, k)
				moving = true
			it.twin.transform = n.transform
	for i in _frames.size():
		var it := _frames[i]
		it.lift = lerpf(it.lift, 1.0 if i == _hover else 0.0, k)
		it.face.position.z = it.lift * 0.035
		it.face.scale = Vector3.ONE * (1.0 + it.lift * 0.025)
	var cut := 2.5 / Hall.WALL_H if overview else 1.0
	if absf(_cut - cut) > 0.0005:
		_cut = lerpf(_cut, cut, k)
		for w in _wall_nodes:
			w.scale.y = _cut * signf(w.scale.y)
	if moving:
		_push_uniforms()


## 셰이더에 지금(움직이는 중인) 가벽·조명 자리를 알린다
func _push_uniforms() -> void:
	var parts: Array[Vector4] = []
	for p in _parts:
		var n: Node3D = p.node
		var c := absf(cos(n.rotation.y))
		var s := absf(sin(n.rotation.y))
		var l := Hall.PART_L / 2.0
		var t := Hall.PART_T / 2.0
		parts.append(Vector4(n.position.x, n.position.z, l * c + t * s, l * s + t * c))
	var lamps: Array[Vector4] = []
	for i in _frames.size():
		var q: Vector3 = _frames[i].node.position
		lamps.append(Vector4(q.x, HANG_Y, q.z, FACE_ID[layout.frames[i].face]))
	if lamps.size() < 40 and Hall.sign_free(layout): # 입구 글자를 비추는 조명
		var at: Array = Hall.HALLS[layout.room].sign
		var d: Vector2i = Hall.DIR[at[2]]
		var mid := (Hall.center(Vector2i(at[0][0], at[0][1])) + Hall.center(Vector2i(at[1][0], at[1][1]))) / 2.0 + Vector3(d.x, 0, d.y) * Hall.CELL / 2.0
		lamps.append(Vector4(mid.x, HANG_Y, mid.z, FACE_ID[at[2]]))
	for m in _lit + _parts.map(func(p): return p.mat):
		m.set_shader_parameter("part_count", parts.size())
		m.set_shader_parameter("lamp_count", lamps.size())
		if parts:
			m.set_shader_parameter("parts", parts)
		if lamps:
			m.set_shader_parameter("lamps", lamps)


# ── 고정된 전시장 ──────────────────────────────────────────

func _build_base() -> void:
	if _base:
		_base.queue_free()
	_base = Node3D.new()
	add_child(_base)
	_upper = Node3D.new()
	_base.add_child(_upper)
	_wall_nodes.clear()
	_doors.clear()
	_cut = 1.0
	var hall: Dictionary = Hall.HALLS[layout.room]
	var walls := Hall.walls(layout.room)
	var open := ImageTexture.create_from_image(_openness(hall, walls))
	for m in _lit:
		m.set_shader_parameter("open_map", open)
		m.set_shader_parameter("room_size", Vector2(hall.w, hall.h) * Hall.CELL)
	_floor_mat.render_priority = 0

	var wall := _surface()
	var floor_ := _surface()
	var ceil_ := _surface()
	var outer := _surface()
	var near := {}
	for cell: Vector2i in walls:
		for d in STEPS8:
			var n := cell + d
			if n.x >= 0 and n.y >= 0 and n.x < hall.w and n.y < hall.h and not walls.has(n):
				near[cell] = true
	var c := Hall.CELL
	for y in hall.h:
		for x in hall.w:
			var cell := Vector2i(x, y)
			var o := Vector3(x, 0, y) * c
			if not walls.has(cell):
				_quad(floor_, o, Vector3(c, 0, 0), Vector3(0, 0, c), Vector3.UP)
				_quad(ceil_, o + Vector3(0, Hall.WALL_H, c), Vector3(c, 0, 0), Vector3(0, 0, -c), Vector3.DOWN)
				continue
			if near.has(cell):
				_quad(wall, o + Vector3(0, Hall.WALL_H, 0), Vector3(c, 0, 0), Vector3(0, 0, c), Vector3.UP)
				for d in Hall.STEPS:
					if near.has(cell + d) or (hall.w > x + d.x and x + d.x >= 0 and hall.h > y + d.y and y + d.y >= 0 and not walls.has(cell + d)):
						continue
					var side := Vector3(d.y, 0, -d.x)
					var face := Vector3(d.x, 0, d.y)
					_quad(outer, Hall.center(cell) + face * c / 2.0 - side * c / 2.0 + Vector3(0, Hall.WALL_H, 0), side * c, Vector3(0, -Hall.WALL_H, 0), face)
			for d in Hall.STEPS:
				var n := cell + d
				if n.x < 0 or n.y < 0 or n.x >= hall.w or n.y >= hall.h or walls.has(n):
					continue
				var nv := Vector3(d.x, 0, d.y)
				var right := Vector3(d.y, 0, -d.x) # 앞에서 볼 때 오른쪽
				var mid := Hall.center(cell) + nv * c / 2.0
				var low := DOOR_H if Hall.is_door(layout.room, cell) else 0.0
				_quad(wall, mid - right * c / 2.0 + Vector3(0, Hall.WALL_H, 0), right * c, Vector3(0, low - Hall.WALL_H, 0), nv)
				if low > 0.0:
					_door(mid, nv, right, Hall.is_door(layout.room, cell + Vector2i(roundi(right.x), roundi(right.z))))
	var wall_mesh := wall.commit()
	for s: float in [1.0, -1.0]:
		var w := _mesh(wall_mesh, _wall_mat)
		w.scale.y = s
		(_base if s > 0 else _upper).add_child(w)
		_wall_nodes.append(w)
	_outer = _mesh(outer.commit(), _wall_mat)
	_base.add_child(_outer)
	_wall_nodes.append(_outer)
	_base.add_child(_mesh(floor_.commit(), _floor_mat))
	var ceil_mesh := ceil_.commit()
	_upper.add_child(_mesh(ceil_mesh, _ceil_mat))
	var below := _mesh(ceil_mesh, _ceil_mat)
	below.scale.y = -1
	_upper.add_child(below)
	_linear_lights(hall, walls)
	_beams(hall, walls)


const STEPS8: Array[Vector2i] = [
	Vector2i(0, 1), Vector2i(0, -1), Vector2i(1, 0), Vector2i(-1, 0),
	Vector2i(1, 1), Vector2i(1, -1), Vector2i(-1, 1), Vector2i(-1, -1),
]
const DOOR_H := 2.45


func _surface() -> SurfaceTool:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	return st


## a에서 시작해 u(가로)·v(세로) 네모. 앞면은 n 쪽
func _quad(st: SurfaceTool, a: Vector3, u: Vector3, v: Vector3, n: Vector3) -> void:
	var pts := [a, a + u, a + u + v, a, a + u + v, a + v]
	var uv := [Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 0), Vector2(1, 1), Vector2(0, 1)]
	for i in 6:
		st.set_normal(n)
		st.set_uv(uv[i])
		st.add_vertex(pts[i])


func _mesh(mesh: Mesh, mat: Material) -> MeshInstance3D:
	var m := MeshInstance3D.new()
	m.mesh = mesh
	m.material_override = mat
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return m


func _box(size: Vector3, pos: Vector3, mat: Material) -> MeshInstance3D:
	var b := BoxMesh.new()
	b.size = size
	var m := _mesh(b, mat)
	m.position = pos
	return m


## 물건을 제자리와 바닥에 비친 자리, 두 번 놓는다
func _both(parent: Node3D, make: Callable) -> void:
	parent.add_child(make.call())
	var twin := Node3D.new()
	twin.scale = Vector3(1, -1, 1)
	twin.add_child(make.call())
	_upper.add_child(twin)


## 유리 미닫이문 한 짝 — 짝의 반대쪽으로 벽 속에 밀려 들어간다
func _door(mid: Vector3, nv: Vector3, right: Vector3, mate_right: bool) -> void:
	var steel := prop(Color(0.10, 0.10, 0.105))
	var way := right * (-1.0 if mate_right else 1.0)
	var it := {"leaves": [], "mid": mid, "way": Vector3(-1.0 if mate_right else 1.0, 0, 0), "open": 0.0, "want": false}
	_both(_base, func() -> Node3D:
		var d := Node3D.new()
		var q := QuadMesh.new()
		q.size = Vector2(Hall.CELL * 1.6, DOOR_H)
		var outside := _mesh(q, _daylight())
		outside.position = Vector3(way.dot(right) * -Hall.CELL * 0.3, DOOR_H / 2.0, -0.55)
		d.add_child(outside)
		d.add_child(_box(Vector3(0.04, DOOR_H, 0.5), Vector3(way.dot(right) * (Hall.CELL / 2.0 + 0.01), DOOR_H / 2.0, -0.32), steel))
		d.add_child(_box(Vector3(Hall.CELL, 0.05, 0.5), Vector3(0, DOOR_H + 0.01, -0.29), steel))
		var leaf := Node3D.new()
		var g := QuadMesh.new()
		g.size = Vector2(Hall.CELL, DOOR_H)
		leaf.add_child(_mesh(g, _glass()))
		leaf.get_child(0).position = Vector3(0, DOOR_H / 2.0, -0.06)
		for x: float in [-1, 1]:
			leaf.add_child(_box(Vector3(0.05, DOOR_H, 0.05), Vector3(x * (Hall.CELL / 2.0 - 0.025), DOOR_H / 2.0, -0.035), steel))
		for y: float in [0.05, DOOR_H - 0.04]:
			leaf.add_child(_box(Vector3(Hall.CELL, 0.09, 0.05), Vector3(0, y, -0.035), steel))
		leaf.add_child(_box(Vector3(0.03, 0.5, 0.012), Vector3(-0.45 * way.dot(right), 1.05, -0.004), prop(Color(0.55, 0.55, 0.54))))
		d.add_child(leaf)
		it.leaves.append(leaf)
		d.transform = Transform3D(Basis(right, Vector3.UP, nv), mid)
		return d)
	_doors.append(it)
	var sun := Node3D.new()
	sun.transform = Transform3D(Basis(right, Vector3.UP, nv), mid)
	var ground := _mesh(_slanted(), _made("shaft", "ground", 1.0))
	ground.position.y = 0.005
	sun.add_child(ground)
	for k in 7: # 공기 중의 빛은 얇은 판 여러 장으로
		var sheet := _mesh(_ray_sheet(), _made("shaft", "ground", 0.0))
		sheet.position.x = lerpf(-0.5, 0.5, k / 6.0) * (Hall.CELL - 0.12)
		sun.add_child(sheet)
	_upper.add_child(sun)


const SUN := Vector3(-0.85, 0, 2.7)   ## 유리문 위 끝을 지난 햇살이 바닥에 닿는 자리


## 바닥에 떨어진 햇살 — 비스듬한 네모. UV.y는 문에서 먼 정도
func _slanted() -> Mesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var w := (Hall.CELL - 0.10) / 2.0
	var pts := [Vector3(-w, 0, 0.0), Vector3(w, 0, 0.0), Vector3(w, 0, 0.0) + SUN, Vector3(-w, 0, 0.0) + SUN]
	var uv := [Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 1)]
	for i in [0, 1, 2, 0, 2, 3]:
		st.set_uv(uv[i])
		st.add_vertex(pts[i])
	return st.commit()


## 공기 중의 햇살 한 겹 — 문 아래·문 위·바닥 끝을 잇는 세모
func _ray_sheet() -> Mesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for k: Array in [[Vector3.ZERO, Vector2(0, 1)], [Vector3(0, DOOR_H, 0), Vector2(0, 0)], [SUN, Vector2(1, 0.5)]]:
		st.set_uv(k[1])
		st.add_vertex(k[0])
	return st.commit()


## 먼지 알갱이 한 줌 — 자리는 셰이더가 알갱이마다 다른 씨앗(UV2)으로 정한다
static var _dust_mesh: Mesh
func _motes() -> Mesh:
	if _dust_mesh == null:
		var rng := RandomNumberGenerator.new()
		rng.seed = 7
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		for k in 34:
			var seeds := Vector2(rng.randf(), rng.randf())
			for i in [0, 1, 2, 0, 2, 3]:
				var c: Vector2 = [Vector2(-1, -1), Vector2(1, -1), Vector2(1, 1), Vector2(-1, 1)][i]
				st.set_uv(c * 0.5 + Vector2(0.5, 0.5))
				st.set_uv2(seeds)
				st.add_vertex(Vector3(c.x, c.y, 0) * 0.007)
		_dust_mesh = st.commit()
	return _dust_mesh


## 여러 곳이 같이 쓰는 셰이더 하나
func _made(shader: String, key := "", value := 0.0) -> ShaderMaterial:
	var k := [shader, key, value]
	if not _props.has(k):
		var m := ShaderMaterial.new()
		m.shader = load("res://shaders/%s.gdshader" % shader)
		if key:
			m.set_shader_parameter(key, value)
		_props[k] = m
	return _props[k]


func _glass() -> StandardMaterial3D:
	if not _props.has("glass"):
		var m := StandardMaterial3D.new()
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		m.albedo_color = Color(0.86, 0.93, 0.95, 0.12)
		_props["glass"] = m
	return _props["glass"]


func _daylight() -> ShaderMaterial:
	if not _props.has("day"):
		_props["day"] = ShaderMaterial.new()
		_props["day"].shader = preload("res://shaders/daylight.gdshader")
	return _props["day"]


## 천장 긴 조명 — 네 칸(기둥 간격)마다 한 줄, 바닥이 이어진 만큼
func _linear_lights(hall: Dictionary, walls: Dictionary) -> void:
	var glow := prop(Color(1.0, 0.985, 0.95), 1.0)
	for y in range(3, hall.h, 4):
		for x in range(2, hall.w - 1, 4):
			if walls.has(Vector2i(x, y)) or walls.has(Vector2i(x + 1, y)):
				continue
			var at := (Hall.center(Vector2i(x, y)) + Hall.center(Vector2i(x + 1, y))) / 2.0 + Vector3(0, Hall.WALL_H - 0.03, 0)
			_both(_upper, func() -> Node3D: return _box(Vector3(2.0, 0.05, 0.07), at, glow))
			var spill := _flat(Vector2(3.2, 1.3), at + Vector3(0, 0.022, 0), _made("tube"))
			spill.rotation.x = PI / 2.0
			_upper.add_child(spill)


## 천장 보 — 기둥 간격(5m)마다. 이어진 바닥 위로만
func _beams(hall: Dictionary, walls: Dictionary) -> void:
	var paint := prop(Color(0.36, 0.36, 0.365))
	const DEEP := 0.24
	for y in range(1, hall.h, 4):
		var from := -1
		for x in hall.w + 1:
			var open: bool = x < hall.w and not walls.has(Vector2i(x, y))
			if open and from < 0:
				from = x
			elif not open and from >= 0:
				var long: float = (x - from) * Hall.CELL
				_upper.add_child(_box(Vector3(long, DEEP, 0.30), Vector3(from * Hall.CELL + long / 2.0, Hall.WALL_H - DEEP / 2.0, (y + 0.5) * Hall.CELL), paint))
				from = -1


## 벽에서 얼마나 트였나 — 한 칸에 4점, 12방향으로 1.2m까지 살핀다
func _openness(hall: Dictionary, walls: Dictionary) -> Image:
	const N := 4
	const DIRS := 12
	var img := Image.create_empty(hall.w * N, hall.h * N, false, Image.FORMAT_L8)
	var rays: Array[Vector2] = []
	for d in DIRS:
		rays.append(Vector2.from_angle(TAU * (d + 0.5) / DIRS))
	for y in hall.h * N:
		for x in hall.w * N:
			var p := Vector2(x + 0.5, y + 0.5) / N
			if walls.has(Vector2i(p)):
				continue
			var sum := 0.0
			for r in rays:
				for s in 4:
					if walls.has(Vector2i(p + r * (s + 1) * 0.24)):
						break
					sum += 0.25
			img.set_pixel(x, y, Color(sum / DIRS, 0, 0))
	# 벽 칸은 옆 바닥 값으로 채운다 — 경계에서 검게 번지지 않게
	for pass_i in 2:
		var src := img.duplicate() as Image
		for y in img.get_height():
			for x in img.get_width():
				if src.get_pixel(x, y).r > 0.0:
					continue
				var best := 0.0
				for d in STEPS8:
					var q := Vector2i(x, y) + d
					if q.x >= 0 and q.y >= 0 and q.x < img.get_width() and q.y < img.get_height():
						best = maxf(best, src.get_pixelv(q).r)
				img.set_pixel(x, y, Color(best, 0, 0))
	return img


# ── 가벽 ───────────────────────────────────────────────────

func _sync_parts(animate: bool) -> void:
	var want: Array = layout.partitions
	if want.size() != _parts.size():
		animate = false
	while _parts.size() > want.size():
		var gone: Dictionary = _parts.pop_back()
		gone.node.queue_free()
		gone.twin.queue_free()
	while _parts.size() < want.size():
		var mat := _part_mat.duplicate() as ShaderMaterial
		var size := Vector3(Hall.PART_L, Hall.PART_H, Hall.PART_T)
		var made: Array[Node3D] = []
		for root: Node3D in [_things, _mirror]:
			var n := Node3D.new()
			n.add_child(_box(size, Vector3(0, Hall.PART_H / 2.0, 0), mat))
			root.add_child(n)
			made.append(n)
		_parts.append({"node": made[0], "twin": made[1], "mat": mat, "part": _parts.size()})
	for i in want.size():
		var rect := Hall.part_rect(want[i])
		_place(_parts[i], Vector3(rect.get_center().x, 0, rect.get_center().y), 0.0 if want[i].dir == "h" else -PI / 2.0, animate)


func _place(it: Dictionary, pos: Vector3, yaw: float, animate: bool) -> void:
	it.pos = pos
	it.yaw = yaw
	if not animate:
		it.node.position = pos
		it.node.rotation.y = yaw


# ── 의자·입구 글자 ─────────────────────────────────────────

func _sync_decor() -> void:
	var hall: Dictionary = Hall.HALLS[layout.room]
	var works: int = layout.frames.size()
	var key := [layout.room, Hall.benches(layout), Hall.sign_free(layout), works, heading, contact]
	if key == _decor_key:
		return
	_decor_key = key
	for d in _decor:
		d.queue_free()
	_decor.clear()
	for b in Hall.benches(layout):
		var mid := Hall.bench_rect(b).get_center()
		for root: Node3D in [_things, _mirror]:
			var n := _bench(root == _things)
			n.position = Vector3(mid.x, 0, mid.y)
			n.rotation.y = 0.0 if b.dir == "h" else PI / 2.0
			root.add_child(n)
			_decor.append(n)
	if Hall.sign_free(layout):
		var at: Array = hall.sign
		var d: Vector2i = Hall.DIR[at[2]]
		var n3 := Vector3(d.x, 0, d.y)
		var mid := (Hall.center(Vector2i(at[0][0], at[0][1])) + Hall.center(Vector2i(at[1][0], at[1][1]))) / 2.0 + n3 * (Hall.CELL / 2.0 + 0.006)
		for root: Node3D in [_things, _mirror]:
			var n := Node3D.new()
			n.set_meta("sign", true)
			n.position = mid
			n.rotation.y = atan2(n3.x, n3.z)
			n.add_child(_vinyl(heading if heading else hall.label, 1.80, 130, HORIZONTAL_ALIGNMENT_LEFT))
			n.add_child(_vinyl("작품 %d점\n%s" % [works, hall.label if heading else hall.size] + ("\n@" + contact if contact else ""), 1.42, 52, HORIZONTAL_ALIGNMENT_LEFT))
			n.visible = not overview
			root.add_child(n)
			_decor.append(n)


## 벽에 붙인 글자
func _vinyl(text: String, y: float, size: int, align: HorizontalAlignment) -> Label3D:
	var t := Label3D.new()
	t.text = text
	t.font = preload("res://fonts/Pretendard-SemiBold.subset.woff2")
	t.font_size = size
	t.pixel_size = 0.0021
	t.outline_size = 0
	t.modulate = Color(0.10, 0.10, 0.10)
	t.horizontal_alignment = align
	t.vertical_alignment = VERTICAL_ALIGNMENT_TOP
	t.width = 1000
	t.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	t.position = Vector3(0, y, 0)
	return t


## 긴 의자 — 나무 앉는 판과 검은 다리
func _bench(shade: bool) -> Node3D:
	var n := Node3D.new()
	var oak := prop(Color(0.60, 0.48, 0.36))
	var steel := prop(Color(0.06, 0.06, 0.062))
	for z: float in [-0.155, 0.0, 0.155]:
		n.add_child(_box(Vector3(1.9, 0.055, 0.145), Vector3(0, 0.415, z), oak))
	n.add_child(_box(Vector3(1.7, 0.035, 0.30), Vector3(0, 0.37, 0), steel))
	for x: float in [-0.78, 0.78]:
		for z: float in [-0.18, 0.18]:
			n.add_child(_box(Vector3(0.035, 0.36, 0.035), Vector3(x, 0.18, z), steel))
		n.add_child(_box(Vector3(0.035, 0.03, 0.36), Vector3(x, 0.015, 0), steel))
	if shade:
		var s := _shadow(Vector2(1.7, 0.28), Vector3(0, 0.007, 0), 0.34, 0.45)
		s.rotation.x = -PI / 2.0
		n.add_child(s)
	return n


# ── 액자 ───────────────────────────────────────────────────

func _sync_frames(animate: bool) -> void:
	var want: Array = layout.frames
	if want.size() != _frames.size():
		animate = false
	while _frames.size() > want.size():
		var gone: Dictionary = _frames.pop_back()
		gone.node.queue_free()
		gone.twin.queue_free()
	for i in want.size():
		var m := Hall.frame_mount(layout, want[i])
		var tex := texture_of(i)
		if i == _frames.size():
			var pair := {"node": Node3D.new(), "twin": Node3D.new(), "tex": null, "room": 0.0, "size": Vector2.ZERO, "marks": {}, "part": -1, "lift": 0.0, "at": i, "words": null}
			_things.add_child(pair.node)
			_mirror.add_child(pair.twin)
			_frames.append(pair)
		var it := _frames[i]
		var mark: Dictionary = marks.call(i)
		it.part = Hall.partition_at(layout, Hall.cell_of(want[i]))
		if it.tex != tex or not is_equal_approx(it.room, m.width) or it.marks != mark:
			it.tex = tex
			it.marks = mark
			it.room = m.width
			var id := int(want[i].photoId)
			_fill_frame(it, tex, m.width)
		_place(it, m.pos, atan2(m.normal.x, m.normal.z), animate)


## 액자 하나 — 검은 테두리, 흰 매트, 그림, 벽 그림자, 캡션, 비추는 조명
func _fill_frame(it: Dictionary, tex: Texture2D, room: float) -> void:
	const EDGE := 0.022
	const DEPTH := 0.035
	var mat_w := (0.09 if room > 1.3 else 0.07) if room > 0.8 else 0.03
	var most := Vector2(minf(room - 0.2, 1.62), 1.26) - Vector2.ONE * (mat_w + EDGE) * 2.0
	var ratio := float(tex.get_width()) / tex.get_height()
	var pic := Vector2(most.x, most.x / ratio) if most.x / ratio <= most.y else Vector2(most.y * ratio, most.y)
	var inner := pic + Vector2.ONE * mat_w * 2.0
	var outer := inner + Vector2.ONE * EDGE * 2.0
	it.size = outer
	var black := prop(Color(0.055, 0.053, 0.05))
	var picture := ShaderMaterial.new()
	picture.shader = preload("res://shaders/picture.gdshader")
	picture.set_shader_parameter("photo", tex)
	var mount := _lit_prop(Color(0.95, 0.945, 0.93))
	var paper := _lit_prop(Color(0.98, 0.98, 0.97))
	it.lit = [picture, mount, paper] as Array[ShaderMaterial]
	it.lens = _lit_prop(Color(1.0, 0.95, 0.86))
	it.beam = ShaderMaterial.new()
	it.beam.shader = preload("res://shaders/beam.gdshader")
	it.halo = ShaderMaterial.new()
	it.halo.shader = preload("res://shaders/halo.gdshader")
	it.dust = ShaderMaterial.new()
	it.dust.shader = preload("res://shaders/dust.gdshader")
	for m: ShaderMaterial in [it.beam, it.dust]:
		m.set_shader_parameter("top", maxf(HANG_Y + outer.y / 2.0, 1.95)) # 눈높이보다 위에서만 빛나 사진과 겹치지 않는다
	for root: Node3D in [it.node, it.twin]:
		for c in root.get_children():
			c.queue_free()
		var f := Node3D.new()
		f.position.y = HANG_Y
		root.add_child(f)
		f.add_child(_flat(inner, Vector3(0, 0, 0.018), mount))
		f.add_child(_flat(pic, Vector3(0, 0, 0.0195), picture))
		for s: float in [-1.0, 1.0]:
			f.add_child(_box(Vector3(outer.x, EDGE, DEPTH), Vector3(0, s * (outer.y - EDGE) / 2.0, DEPTH / 2.0), black))
			f.add_child(_box(Vector3(EDGE, outer.y, DEPTH), Vector3(s * (outer.x - EDGE) / 2.0, 0, DEPTH / 2.0), black))
		if root == it.twin:
			continue
		it.face = f
		var wall := Node3D.new() # 작품이 떠올라도 벽에 남는 것
		wall.position.y = HANG_Y
		root.add_child(wall)
		wall.add_child(_shadow(outer, Vector3(0, -0.045, 0.004), 0.16, 0.42))
		wall.add_child(_shadow(outer - Vector2(0.10, 0), Vector3(0, -0.12, 0.003), 0.30, 0.24)) # 위에서 비추니 아래로 길게
		var words := Node3D.new() # 이름표·가격·쪽지 — 관람객이 정보를 부를 때만 벽에 나타난다
		words.visible = _told == it.at
		wall.add_child(words)
		it.words = words
		if room > 0.8:
			var priced: bool = it.marks.price > 0 or it.marks.sold
			var tag := Vector2(0.32, 0.125) if priced else Vector2(0.18, 0.085)
			var card := Vector3(outer.x / 2.0 - tag.x / 2.0, -outer.y / 2.0 - 0.0875 - tag.y / 2.0, 0.0)
			words.add_child(_box(Vector3(tag.x, tag.y, 0.008), card + Vector3(0, 0, 0.004), paper))
			var text := Label3D.new()
			text.text = it.marks.title if it.marks.title else "무제"
			text.font = preload("res://fonts/Pretendard-SemiBold.subset.woff2")
			text.font_size = 76
			text.pixel_size = 0.0004
			text.outline_size = 0
			text.modulate = Color(0.12, 0.12, 0.12)
			text.width = (tag.x - 0.02) / text.pixel_size
			text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			text.position = card + Vector3(0, 0, 0.0095)
			words.add_child(text)
			if priced: # 제목 한 줄, 가격 한 줄. 팔린 작품에는 빨간 점
				text.autowrap_mode = TextServer.AUTOWRAP_OFF
				text.width = 0
				if text.text.length() > 11:
					text.text = text.text.left(10) + "…"
				text.position.y += 0.026
				var price := text.duplicate() as Label3D
				price.text = WorkCard.won(it.marks.price) if it.marks.price else "판매됨"
				price.position.y -= 0.052
				if it.marks.sold:
					price.modulate = Color(0.42, 0.42, 0.42)
					words.add_child(_flat(Vector2.ONE * 0.042, card + Vector3(-tag.x / 2.0 - 0.065, -0.036, 0.004), _dot()))
				words.add_child(price)
			_pin(words, it, outer, tag.x, 0.012 if it.marks.sold else 0.0)
		wall.add_child(_spot(room, it))


func _lit_prop(color: Color) -> ShaderMaterial:
	var m := prop(color, 1.0).duplicate() as ShaderMaterial
	m.set_shader_parameter("lit", 1.0)
	return m


## 작품 아래에 붙은 하트와 한마디 쪽지
func _pin(wall: Node3D, it: Dictionary, outer: Vector2, tag: float, up: float) -> void:
	var y := -outer.y / 2.0 - 0.13
	if it.marks.heart:
		var h := _flat(Vector2.ONE * 0.085, Vector3(outer.x / 2.0 - tag - 0.065, y + up, 0.004), _sticker())
		wall.add_child(h)
	var notes: Array = it.marks.notes
	for k in notes.size():
		var n := Node3D.new()
		n.position = Vector3(-outer.x / 2.0 + 0.16 + k * 0.35, y - 0.17 - 0.014 * (k % 2), 0.003)
		n.rotation.z = [0.035, -0.045, 0.02][k % 3]
		n.add_child(_shadow(Vector2(0.31, 0.18), Vector3(0, -0.006, 0), 0.02, 0.35))
		var sheet := _lit_prop([Color(0.98, 0.93, 0.70), Color(0.86, 0.92, 0.95), Color(0.96, 0.86, 0.84)][k % 3])
		it.lit.append(sheet)
		n.add_child(_flat(Vector2(0.31, 0.18), Vector3(0, 0, 0.003), sheet))
		var t := _vinyl(notes[k], 0.0, 44, HORIZONTAL_ALIGNMENT_CENTER)
		t.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		t.pixel_size = 0.00062 if notes[k].length() <= 24 else 0.0005
		t.width = 0.28 / t.pixel_size
		t.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		t.position = Vector3(0, 0, 0.005)
		n.add_child(t)
		wall.add_child(n)


## 팔린 작품의 빨간 스티커
func _dot() -> StandardMaterial3D:
	if not _props.has("dot"):
		var m := _sticker().duplicate() as StandardMaterial3D
		var g := GradientTexture2D.new()
		g.gradient = Gradient.new()
		g.gradient.set_color(0, Color(0.84, 0.10, 0.14))
		g.gradient.set_offset(0, 0.90)
		g.gradient.set_color(1, Color(0.84, 0.10, 0.14, 0))
		g.gradient.set_offset(1, 1.0)
		g.fill = GradientTexture2D.FILL_RADIAL
		g.fill_from = Vector2(0.5, 0.5)
		g.fill_to = Vector2(1.0, 0.5)
		m.albedo_texture = g
		_props["dot"] = m
	return _props["dot"]


func _sticker() -> StandardMaterial3D:
	if not _props.has("heart"):
		var m := StandardMaterial3D.new()
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		m.albedo_texture = heart()
		m.vertex_color_use_as_albedo = true
		_props["heart"] = m
	return _props["heart"]


## 하트 그림 — 식으로 그린다
static func heart() -> Texture2D:
	if _heart == null:
		const N := 96
		var img := Image.create_empty(N, N, false, Image.FORMAT_RGBA8)
		for y in N:
			for x in N:
				var inside := 0.0
				for k in 16: # 가장자리가 매끈하게 한 점을 16번 잰다
					var p := Vector2(x + (k % 4 + 0.5) / 4.0 - N / 2.0, N / 2.0 - y - (k / 4 + 0.5) / 4.0 + 4.0) / N * 2.7
					if pow(p.x * p.x + p.y * p.y - 1.0, 3.0) < p.x * p.x * p.y * p.y * p.y:
						inside += 1.0 / 16.0
				img.set_pixel(x, y, Color(0.86, 0.16, 0.20, inside))
		img.generate_mipmaps()
		_heart = ImageTexture.create_from_image(img)
	return _heart


## 좋아요를 누른 순간 — 작품에서 하트가 피어오른다
func burst(i: int, amount := 7) -> void:
	var p := CPUParticles3D.new()
	var q := QuadMesh.new()
	q.size = Vector2.ONE * 0.11
	var m := _sticker().duplicate() as StandardMaterial3D
	m.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	q.material = m
	p.mesh = q
	p.one_shot = true
	p.explosiveness = 0.82
	p.amount = amount
	p.lifetime = 1.1
	p.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	p.emission_box_extents = Vector3(_frames[i].size.x * 0.42, 0.02, 0.02)
	p.direction = Vector3(0, 1, 0.35)
	p.spread = 24.0
	p.gravity = Vector3(0, 0.12, 0)
	p.initial_velocity_min = 0.10 # 액자 아래에서만 피어오른다 — 사진을 덮지 않게
	p.initial_velocity_max = 0.30
	p.damping_min = 0.25
	p.damping_max = 0.5
	p.scale_amount_min = 0.55
	p.scale_amount_max = 1.25
	var grow := Curve.new()
	grow.add_point(Vector2(0, 0.0))
	grow.add_point(Vector2(0.12, 1.15))
	grow.add_point(Vector2(0.22, 1.0))
	grow.add_point(Vector2(1, 0.6))
	p.scale_amount_curve = grow
	var fade := Gradient.new()
	fade.set_color(0, Color.WHITE)
	fade.set_color(1, Color(1, 1, 1, 0))
	fade.add_point(0.55, Color.WHITE)
	p.color_ramp = fade
	p.position = Vector3(0, HANG_Y - _frames[i].size.y * 0.5 - 0.16, 0.05)
	_frames[i].node.add_child(p)
	p.emitting = true
	p.finished.connect(p.queue_free)


## 발밑 둥근 그늘
func blob(radius: float, strength: float) -> MeshInstance3D:
	var m := _shadow(Vector2.ONE * 0.02, Vector3.ZERO, radius, strength)
	m.rotation.x = -PI / 2.0
	return m


## 빛의 반대쪽으로 눕는 그림자(사람) — 발이 원점이고 +z로 뻗는다
func cast() -> MeshInstance3D:
	var m := ShaderMaterial.new()
	m.shader = preload("res://shaders/cast.gdshader")
	var q := QuadMesh.new()
	q.size = Vector2(0.95, 1.75)
	q.center_offset = Vector3(0, -q.size.y / 2.0, 0)
	var n := _mesh(q, m)
	n.rotation_order = EULER_ORDER_YXZ
	n.rotation.x = -PI / 2.0
	return n


func _flat(size: Vector2, pos: Vector3, mat: Material) -> MeshInstance3D:
	var q := QuadMesh.new()
	q.size = size
	var m := _mesh(q, mat)
	m.position = pos
	return m


func _shadow(of: Vector2, pos: Vector3, blur: float, strength: float) -> MeshInstance3D:
	var m := ShaderMaterial.new()
	m.shader = preload("res://shaders/shadow.gdshader")
	var size := of + Vector2.ONE * blur * 2.0
	m.set_shader_parameter("size", size)
	m.set_shader_parameter("inner", of)
	m.set_shader_parameter("blur", blur)
	m.set_shader_parameter("strength", strength)
	return _flat(size, pos, m)


## 천장 레일과 액자를 겨눈 조명 하나
func _spot(room: float, it: Dictionary) -> Node3D:
	var n := Node3D.new()
	n.name = "Spot"
	var black := prop(Color(0.05, 0.05, 0.052))
	var y := RAIL_Y - HANG_Y
	const OUT := 1.45
	n.add_child(_box(Vector3(maxf(room, 1.25), 0.035, 0.035), Vector3(0, y, OUT), black))
	for x: float in [-0.5, 0.5]:
		n.add_child(_box(Vector3(0.008, Hall.WALL_H - RAIL_Y, 0.008), Vector3(x, y + (Hall.WALL_H - RAIL_Y) / 2.0, OUT), black))
	var head := Node3D.new()
	head.position = Vector3(0, y - 0.12, OUT)
	var can := CylinderMesh.new()
	can.top_radius = 0.042
	can.bottom_radius = 0.05
	can.height = 0.17
	can.radial_segments = 20
	var body := _mesh(can, black)
	head.add_child(body)
	var lens := CylinderMesh.new()
	lens.top_radius = 0.04
	lens.bottom_radius = 0.04
	lens.height = 0.004
	var l := _mesh(lens, it.lens)
	l.position.y = -0.087
	head.add_child(l)
	var ray := CylinderMesh.new()
	ray.top_radius = 0.04
	ray.bottom_radius = 0.62
	ray.height = 2.05
	ray.radial_segments = 28
	ray.cap_top = false
	ray.cap_bottom = false
	var b := _mesh(ray, it.beam)
	b.position.y = -0.09 - ray.height / 2.0
	head.add_child(b)
	var halo := _flat(Vector2.ONE * 0.85, Vector3(0, -0.10, 0), it.halo)
	head.add_child(halo)
	var dust := _mesh(_motes(), it.dust)
	dust.position.y = -0.09
	dust.custom_aabb = AABB(Vector3(-0.6, -1.4, -0.6), Vector3(1.2, 1.5, 1.2))
	head.add_child(dust)
	# 원통의 아래(−y)를 액자 쪽으로
	var aim := (Vector3.ZERO - head.position).normalized()
	head.basis = Basis(Quaternion(Vector3.DOWN, aim))
	n.add_child(head)
	n.add_child(_box(Vector3(0.02, 0.1, 0.02), Vector3(0, y - 0.05, OUT), black))
	return n
