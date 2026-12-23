class_name Hall
extends RefCounted
## 전시장 규칙 — 화면과 상관없는 함수만. 웹 galleryLogic.ts·서버 pixel_gallery.rs와 같은 자료·같은 규칙이라
## 배치(layout)는 서버 JSON 그대로 쓴다: {room, theme, partitions:[{x,y,dir}], frames:[{x,y,face,photoId}], spawn:{x,y}}

const CELL := 1.25          ## 한 칸(m) — 평면도 기둥 간격 5m = 네 칸
const WALL_H := 3.8
const PART_H := 2.45        ## 이동식 가벽 실제 높이·길이·두께
const PART_L := 2.25
const PART_T := 0.5
const BODY := 0.28          ## 걷는 사람 반지름
const MAX_FRAMES := 40
const THEMES: Array[String] = ["wood", "stone", "mint", "night"]

const FACES: Array[String] = ["down", "left", "right", "up"]
const DIR := {
	"up": Vector2i(0, -1), "down": Vector2i(0, 1), "left": Vector2i(-1, 0), "right": Vector2i(1, 0),
}
const STEPS: Array[Vector2i] = [Vector2i(0, 1), Vector2i(0, -1), Vector2i(1, 0), Vector2i(-1, 0)]
const CW := {"up": "right", "right": "down", "down": "left", "left": "up"}
const CCW := {"up": "left", "left": "down", "down": "right", "right": "up"}

## ops: [바닥 깔기 F / 다시 벽 W, x1, y1, x2, y2](양 끝 칸 포함) — 처음엔 전부 벽에서 시작한다
const HALLS := {
	"hall1": {
		"label": "전시장 1", "size": "30×35m", "area": 837, "w": 26, "h": 30, "partitions": 14,
		"ops": [
			["F", 1, 1, 24, 28],
			["W", 17, 13, 20, 20], ["W", 17, 21, 24, 28],
			["W", 13, 1, 16, 2], ["W", 1, 9, 2, 12], ["W", 23, 9, 24, 12], ["W", 9, 27, 12, 28],
			["W", 17, 1, 17, 9], ["W", 17, 9, 24, 9], ["F", 19, 9, 21, 9],
			["W", 5, 9, 12, 9],
			["W", 5, 13, 12, 13], ["W", 12, 13, 12, 21], ["W", 5, 21, 12, 21],
		],
		"door": [[14, 2], [15, 2], [2, 10], [2, 11], [23, 10], [23, 11], [10, 27], [11, 27]],
		"spawn": [10, 26],
		"spots": [
			[4, 0, "down"], [9, 0, "down"], [21, 0, "down"], [0, 5, "right"], [0, 17, "right"], [25, 16, "left"],
			[4, 29, "up"], [6, 9, "up"], [10, 9, "down"], [8, 13, "up"], [12, 17, "left"], [8, 21, "down"],
		],
		"benches": [[7, 5, "h"], [20, 5, "h"], [7, 17, "h"], [4, 25, "h"]],
		"sign": [[10, 21], [11, 21], "down"],
		"opening": [[14, 23, "v"], [11, 5, "v"], [14, 6, "h"]],
	},
	"hall2": {
		"label": "전시장 2", "size": "30×20m ㄱ자", "area": 492, "w": 26, "h": 18, "partitions": 8,
		"ops": [
			["F", 1, 1, 24, 8], ["F", 9, 9, 24, 16],
			["W", 13, 1, 16, 2], ["W", 13, 15, 16, 16],
			["W", 12, 9, 12, 9],
			["W", 17, 9, 21, 9], ["W", 17, 9, 17, 12],
		],
		"door": [[14, 2], [15, 2], [14, 15], [15, 15]],
		"spawn": [14, 14],
		"spots": [
			[5, 0, "down"], [10, 0, "down"], [20, 0, "down"], [0, 4, "right"], [25, 5, "left"], [4, 9, "up"],
			[8, 13, "right"], [19, 9, "down"], [25, 12, "left"], [21, 17, "up"],
		],
		"benches": [[5, 5, "h"], [20, 5, "h"], [21, 13, "h"]],
		"sign": [[17, 10], [17, 11], "left"],
		"opening": [[14, 6, "h"], [9, 4, "v"]],
	},
}

static var _walls := {}
static var _bench_key: Dictionary
static var _bench_list: Array[Dictionary] = []


## 바닥이 아닌 모든 칸 {Vector2i: true}
static func walls(room: String) -> Dictionary:
	if _walls.has(room):
		return _walls[room]
	var hall: Dictionary = HALLS[room]
	var out := {}
	for y in hall.h:
		for x in hall.w:
			out[Vector2i(x, y)] = true
	for op: Array in hall.ops:
		for y in range(op[2], op[4] + 1):
			for x in range(op[1], op[3] + 1):
				if op[0] == "F":
					out.erase(Vector2i(x, y))
				else:
					out[Vector2i(x, y)] = true
	_walls[room] = out
	return out


static func is_door(room: String, c: Vector2i) -> bool:
	return HALLS[room].door.has([c.x, c.y])


static func starter(room: String, theme := "wood") -> Dictionary:
	var hall: Dictionary = HALLS[room]
	var frames := []
	for s: Array in hall.spots:
		frames.append({"x": s[0], "y": s[1], "face": s[2], "photoId": 0})
	return {
		"version": 2, "room": room, "theme": theme, "partitions": [], "frames": frames,
		"spawn": {"x": hall.spawn[0], "y": hall.spawn[1]},
	}


## 처음 여는 전시장 — 기본 작품에 가벽 몇 개를 세워 둔다(밀어 볼 수 있게)
static func opening(room: String) -> Dictionary:
	var out := starter(room)
	for p: Array in HALLS[room].opening:
		out.partitions.append({"x": p[0], "y": p[1], "dir": p[2]})
		for face: String in ["down", "up"] if p[2] == "h" else ["right", "left"]:
			out.frames.append({"x": p[0], "y": p[1], "face": face, "photoId": 0})
	return out


static func cell_of(d: Dictionary) -> Vector2i:
	return Vector2i(int(d.x), int(d.y))


static func part_cells(p: Dictionary) -> Array[Vector2i]:
	var c := cell_of(p)
	return [c, c + (Vector2i(1, 0) if p.dir == "h" else Vector2i(0, 1))]


## 막힌 칸 = 기본 벽 + 가벽
static func solid(layout: Dictionary) -> Dictionary:
	var s := walls(layout.room).duplicate()
	for p: Dictionary in layout.partitions:
		for c in part_cells(p):
			s[c] = true
	return s


## 가운데 놓인 긴 의자 {x, y, dir} — 배치에 저장하지 않는 소품이라, 둘레가 비어 있을 때만 있다(가벽·액자가 오면 치운다)
static func benches(layout: Dictionary) -> Array[Dictionary]:
	if is_same(layout, _bench_key):
		return _bench_list
	var busy := solid(layout)
	for f: Dictionary in layout.frames:
		busy[stand(f)] = true
	busy[cell_of(layout.spawn)] = true
	var out: Array[Dictionary] = []
	for b: Array in HALLS[layout.room].benches:
		var it := {"x": b[0], "y": b[1], "dir": b[2]}
		var free := true
		for c in part_cells(it):
			for dy in range(-1, 2):
				for dx in range(-1, 2):
					free = free and not busy.has(c + Vector2i(dx, dy))
		if free:
			out.append(it)
	_bench_key = layout
	_bench_list = out
	return out


static func bench_rect(b: Dictionary) -> Rect2:
	var size := Vector2(1.9, 0.46) if b.dir == "h" else Vector2(0.46, 1.9)
	var cells := part_cells(b)
	var mid := (center(cells[0]) + center(cells[1])) / 2.0
	return Rect2(Vector2(mid.x, mid.z) - size / 2.0, size)


## 의자의 자리(slot 0·1) — {pos 앉는 곳, side 앞에 서는 곳, facing 보는 쪽}. 가까운 작품이 보이는 쪽으로 앉는다
static func seat(layout: Dictionary, b: Dictionary, slot: int) -> Dictionary:
	var r := bench_rect(b)
	var mid := Vector3(r.get_center().x, 0, r.get_center().y)
	var along := Vector3(1, 0, 0) if b.dir == "h" else Vector3(0, 0, 1)
	var out := Vector3(along.z, 0, along.x)
	var best := INF
	var look := out
	for s: float in [1.0, -1.0]:
		for f: Dictionary in layout.frames:
			var to: Vector3 = frame_mount(layout, f).pos - mid
			if to.normalized().dot(out * s) > 0.75 and to.length() < best:
				best = to.length()
				look = out * s
	var pos := mid + along * (0.45 if slot else -0.45)
	return {"pos": pos + look * 0.02, "side": pos + look * 0.62, "facing": atan2(-look.x, -look.z), "bench": b}


## 입구 벽 글자를 둘 자리가 비어 있나 — 그 벽에 액자를 걸거나 앞을 가벽으로 막으면 글자를 치운다
static func sign_free(layout: Dictionary) -> bool:
	var at: Array = HALLS[layout.room].sign
	var s := solid(layout)
	for i in 2:
		var c := Vector2i(at[i][0], at[i][1])
		if _has_frame(layout, c, at[2]) or s.has(c + DIR[at[2]]):
			return false
	return true


static func on_sign(layout: Dictionary, c: Vector2i, face: String) -> bool:
	var at: Array = HALLS[layout.room].sign
	return face == at[2] and at.has([c.x, c.y]) and sign_free(layout)


static func stand(f: Dictionary) -> Vector2i:
	return cell_of(f) + DIR[f.face]


static func partition_at(layout: Dictionary, c: Vector2i) -> int:
	for i in layout.partitions.size():
		if part_cells(layout.partitions[i]).has(c):
			return i
	return -1


## 너비 우선 길찾기 — 시작 칸은 빼고 목적지까지. 못 가면 null
static func find_path(layout: Dictionary, from: Vector2i, to: Vector2i) -> Variant:
	var s := solid(layout)
	for b in benches(layout):
		var side := Vector2i(0, 1) if b.dir == "h" else Vector2i(1, 0)
		for c in part_cells(b):
			s[c] = true
			if c == to: # 의자를 누르면 그 옆, 가까운 쪽으로
				to = c + side if (from - c - side).length_squared() <= (from - c + side).length_squared() else c - side
	if s.has(to):
		return null
	var prev := {from: from}
	var queue: Array[Vector2i] = [from]
	var i := 0
	while i < queue.size():
		var c := queue[i]
		i += 1
		if c == to:
			var path: Array[Vector2i] = []
			while c != from:
				path.push_front(c)
				c = prev[c]
			return path
		for d in STEPS:
			var n := c + d
			if not prev.has(n) and not s.has(n):
				prev[n] = c
				queue.append(n)
	return null


## 배치에 문제가 있으면 보여 줄 문구, 없으면 ""
static func problem(layout: Dictionary) -> String:
	var hall: Dictionary = HALLS[layout.room]
	var base := walls(layout.room)
	if layout.partitions.size() > hall.partitions:
		return "가벽은 %d개까지 놓을 수 있어요." % hall.partitions
	var spawn := cell_of(layout.spawn)
	var taken := {}
	for p: Dictionary in layout.partitions:
		for c in part_cells(p):
			if base.has(c) or c.x < 0 or c.y < 0 or c.x >= hall.w or c.y >= hall.h:
				return "벽에 닿았어요."
			if taken.has(c):
				return "다른 가벽에 닿았어요."
			if c == spawn:
				return "들어오는 자리는 비워 둬야 해요."
			taken[c] = true
	var s := solid(layout)
	if s.has(spawn):
		return "들어오는 자리는 벽이 아닌 칸이어야 해요."
	if layout.frames.size() > MAX_FRAMES:
		return "액자는 %d개까지 걸 수 있어요." % MAX_FRAMES
	var seen := {}
	for f: Dictionary in layout.frames:
		var c := cell_of(f)
		if not s.has(c):
			return "액자는 벽이나 가벽에만 걸 수 있어요."
		if is_door(layout.room, c):
			return "출입문에는 액자를 걸 수 없어요."
		if s.has(stand(f)):
			return "액자 앞자리를 막아요."
		var k := [c, f.face]
		if seen.has(k):
			return "같은 자리에 액자를 두 번 걸 수 없어요."
		seen[k] = true
	return ""


## 저장 파일·서버에서 온 배치 다듬기 — JSON 숫자는 실수로 오니 정수로. 읽을 수 없거나 규칙에 어긋나면 {}
static func clean(raw: Variant) -> Dictionary:
	if not raw is Dictionary or not HALLS.has(raw.get("room")) or not _at(raw.get("spawn")):
		return {}
	var out := {"version": 2, "room": raw.room, "theme": raw.theme if raw.get("theme") is String and raw.theme in THEMES else "wood",
		"partitions": [], "frames": [], "spawn": {"x": int(raw.spawn.x), "y": int(raw.spawn.y)}}
	if not raw.get("partitions", []) is Array or not raw.get("frames", []) is Array:
		return {}
	for p: Variant in raw.get("partitions", []):
		if not _at(p) or not p.get("dir") in ["h", "v"]:
			return {}
		out.partitions.append({"x": int(p.x), "y": int(p.y), "dir": p.dir})
	for f: Variant in raw.get("frames", []):
		if not _at(f) or not DIR.has(f.get("face")) or not (f.get("photoId") is float or f.get("photoId") is int):
			return {}
		out.frames.append({"x": int(f.x), "y": int(f.y), "face": f.face, "photoId": int(f.photoId)})
	return out if problem(out) == "" else {}


static func _at(d: Variant) -> bool:
	return d is Dictionary and (d.get("x") is float or d.get("x") is int) and (d.get("y") is float or d.get("y") is int)


## 편집 결과 — {layout} 또는 {error}
static func _checked(next: Dictionary) -> Dictionary:
	var e := problem(next)
	return {"error": e} if e else {"layout": next}


static func add_partition(layout: Dictionary, c: Vector2i) -> Dictionary:
	var limit: int = HALLS[layout.room].partitions
	if layout.partitions.size() >= limit:
		return {"error": "가벽을 다 썼어요(%d개). 있는 가벽을 옮겨 보세요." % limit}
	for t: Array in [[c, "h"], [c - Vector2i(1, 0), "h"], [c, "v"], [c - Vector2i(0, 1), "v"]]:
		var next := layout.duplicate(true)
		next.partitions.append({"x": t[0].x, "y": t[0].y, "dir": t[1]})
		var r := _checked(next)
		if r.has("layout"):
			return r
	return {"error": "가벽은 빈 칸 두 개가 나란히 있어야 놓을 수 있어요."}


## 한 칸 밀기 — 걸린 액자도 함께 간다
static func move_partition(layout: Dictionary, i: int, d: Vector2i) -> Dictionary:
	var next := layout.duplicate(true)
	var cells := part_cells(layout.partitions[i])
	next.partitions[i].x += d.x
	next.partitions[i].y += d.y
	for f: Dictionary in next.frames:
		if cells.has(cell_of(f)):
			f.x += d.x
			f.y += d.y
	return _checked(next)


## 끌어서 밀기 — 목표 칸까지 한 칸씩 밀다가 막히면 그 앞에서 멈춘다
static func slide_partition(layout: Dictionary, i: int, to: Vector2i) -> Dictionary:
	var cur := layout
	var error := ""
	for guard in 64:
		var r := to - cell_of(cur.partitions[i])
		if r == Vector2i.ZERO:
			break
		var h := Vector2i(signi(r.x), 0)
		var v := Vector2i(0, signi(r.y))
		var moved := false
		for d: Vector2i in ([h, v] if absi(r.x) >= absi(r.y) else [v, h]):
			if d == Vector2i.ZERO:
				continue
			var res := move_partition(cur, i, d)
			if res.has("layout"):
				cur = res.layout
				moved = true
				break
			if not error:
				error = res.error
		if not moved:
			break
	return {"error": error} if cur == layout else {"layout": cur}


## 가로 ↔ 세로(두 번 돌리면 제자리). 첫 칸이 막히면 둘째 칸을 축으로
static func rotate_partition(layout: Dictionary, i: int) -> Dictionary:
	var p: Dictionary = layout.partitions[i]
	var cells := part_cells(p)
	var cw: bool = p.dir == "h"
	var error := ""
	for pivot in cells:
		var moved: Array[Vector2i] = []
		for c in cells:
			var r := c - pivot
			moved.append(pivot + (Vector2i(-r.y, r.x) if cw else Vector2i(r.y, -r.x)))
		var next := layout.duplicate(true)
		next.partitions[i] = {
			"x": mini(moved[0].x, moved[1].x), "y": mini(moved[0].y, moved[1].y), "dir": "v" if cw else "h",
		}
		for f: Dictionary in next.frames:
			var k := cells.find(cell_of(f))
			if k >= 0:
				f.x = moved[k].x
				f.y = moved[k].y
				f.face = (CW if cw else CCW)[f.face]
		var r2 := _checked(next)
		if r2.has("layout"):
			return r2
		if not error:
			error = r2.error
	return {"error": "돌릴 자리가 없어요. " + error}


## 가벽 빼기 — 걸린 액자도 같이 뗀다
static func remove_partition(layout: Dictionary, i: int) -> Dictionary:
	var next := layout.duplicate(true)
	var cells := part_cells(layout.partitions[i])
	next.partitions.remove_at(i)
	next.frames = next.frames.filter(func(f): return not cells.has(cell_of(f)))
	return {"layout": next}


## 벽 칸의 그 면에 액자 걸기
static func hang(layout: Dictionary, c: Vector2i, face: String) -> Dictionary:
	var next := layout.duplicate(true)
	next.frames.append({"x": c.x, "y": c.y, "face": face, "photoId": 0})
	var r := _checked(next)
	if r.get("error", "") == "액자 앞자리를 막아요.":
		return {"error": "이 벽에는 앞에 설 자리가 없어요."}
	return r


static func remove_frame(layout: Dictionary, i: int) -> Dictionary:
	var next := layout.duplicate(true)
	next.frames.remove_at(i)
	return {"layout": next}


## 관람 순서 — 들어오는 자리에서 가까운 액자부터 한 바퀴(닿지 않는 액자는 뺀다)
static func tour(layout: Dictionary) -> Array[int]:
	var s := solid(layout)
	var left := range(layout.frames.size())
	var order: Array[int] = []
	var at := cell_of(layout.spawn)
	while left.size():
		var dist := {at: 0}
		var queue: Array[Vector2i] = [at]
		var i := 0
		while i < queue.size():
			var c := queue[i]
			i += 1
			for d in STEPS:
				var n := c + d
				if not dist.has(n) and not s.has(n):
					dist[n] = dist[c] + 1
					queue.append(n)
		var best := -1
		for k: int in left:
			var d: int = dist.get(stand(layout.frames[k]), 1 << 30)
			if d < (1 << 30) and (best < 0 or d < dist[stand(layout.frames[best])]):
				best = k
		if best < 0:
			break
		order.append(best)
		left.erase(best)
		at = stand(layout.frames[best])
	return order


# ── 미터 단위 ──────────────────────────────────────────────

static func center(c: Vector2i) -> Vector3:
	return Vector3((c.x + 0.5) * CELL, 0, (c.y + 0.5) * CELL)


static func to_cell(p: Vector3) -> Vector2i:
	return Vector2i(floori(p.x / CELL), floori(p.z / CELL))


## 가벽 바닥 네모(실제 치수)
static func part_rect(p: Dictionary) -> Rect2:
	var a := center(cell_of(p))
	var b := center(part_cells(p)[1])
	var mid := Vector2(a.x + b.x, a.z + b.z) / 2.0
	var size := Vector2(PART_L, PART_T) if p.dir == "h" else Vector2(PART_T, PART_L)
	return Rect2(mid - size / 2.0, size)


## 액자가 걸린 면 — {pos(면 위의 점, 바닥 높이), normal, width(걸 수 있는 폭)}
static func frame_mount(layout: Dictionary, f: Dictionary) -> Dictionary:
	var c := cell_of(f)
	var d: Vector2i = DIR[f.face]
	var n := Vector3(d.x, 0, d.y)
	var pi := partition_at(layout, c)
	if pi < 0:
		# 옆 칸 벽이 비어 있으면 그만큼 큰 작품을 건다(좌우 같은 폭)
		var base := walls(layout.room)
		var room := 0.5
		for s: int in [-1, 1]:
			var side := c + Vector2i(d.y, d.x) * s
			var flat: bool = base.has(side) and not base.has(side + d) and not is_door(layout.room, side) and partition_at(layout, side + d) < 0
			if not flat or _has_frame(layout, side, f.face):
				room = 0.0
		return {"pos": center(c) + n * CELL / 2.0, "normal": n, "width": CELL + room * 2.0}
	var rect := part_rect(layout.partitions[pi])
	var mid := Vector3(rect.get_center().x, 0, rect.get_center().y)
	var along: bool = (layout.partitions[pi].dir == "h") == (d.x == 0)
	if not along: # 가벽 옆면(폭 50cm)
		return {"pos": mid + n * PART_L / 2.0, "normal": n, "width": PART_T}
	var side := center(c) - mid
	side.y = 0
	var mate := Vector2i(1 if d.x == 0 else 0, 0 if d.x == 0 else 1) * (1 if side.x + side.z < 0 else -1)
	if not _has_frame(layout, c + mate, f.face): # 이 면에 하나뿐이면 가운데에 크게
		return {"pos": mid + n * PART_T / 2.0, "normal": n, "width": PART_L - 0.3}
	return {"pos": mid + side * 0.86 + n * PART_T / 2.0, "normal": n, "width": PART_L / 2.0}


static func _has_frame(layout: Dictionary, c: Vector2i, face: String) -> bool:
	for f: Dictionary in layout.frames:
		if f.face == face and cell_of(f) == c:
			return true
	return false


## 몸(원)을 벽·가벽 밖으로 밀어낸다 — 비스듬히 걸어도 벽을 따라 미끄러진다
static func push_out(layout: Dictionary, p: Vector3, r := BODY) -> Vector3:
	var pos := Vector2(p.x, p.z)
	var c := to_cell(p)
	var base := walls(layout.room)
	var rects: Array[Rect2] = []
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			var n := c + Vector2i(dx, dy)
			if base.has(n):
				rects.append(Rect2(Vector2(n) * CELL, Vector2.ONE * CELL))
	for q: Dictionary in layout.partitions:
		rects.append(part_rect(q))
	if r >= BODY: # 카메라는 의자 위로 지나간다
		for b in benches(layout):
			rects.append(bench_rect(b))
	for pass_i in 2:
		for rect in rects:
			var near := pos.clamp(rect.position, rect.end)
			var away := pos - near
			var d := away.length()
			if d >= r:
				continue
			if d > 0.0001:
				pos = near + away / d * r
			else: # 안에 들어가 버렸으면 가장 가까운 변으로
				var gaps := [pos.x - rect.position.x, rect.end.x - pos.x, pos.y - rect.position.y, rect.end.y - pos.y]
				match gaps.find(gaps.min()):
					0: pos.x = rect.position.x - r
					1: pos.x = rect.end.x + r
					2: pos.y = rect.position.y - r
					_: pos.y = rect.end.y + r
	return Vector3(pos.x, p.y, pos.y)


static func clear_line(layout: Dictionary, a: Vector3, b: Vector3, r := 0.34) -> bool:
	a.y = 0
	var n := ceili(a.distance_to(b) / 0.2)
	for i in range(1, n + 1):
		var p := a.lerp(b, float(i) / n)
		if push_out(layout, p, r).distance_squared_to(p) > 0.0001:
			return false
	return true


## 걸어갈 점들 — 가운데 점은 사이에 벽이 없으면 건너뛰어 곧게 간다. 못 가면 null
static func route(layout: Dictionary, from: Vector3, to: Vector2i) -> Variant:
	var cells: Variant = find_path(layout, to_cell(from), to)
	if cells == null:
		return null
	var out: Array[Vector3] = []
	var at := from
	var i := 0
	while i < cells.size():
		var j: int = cells.size() - 1
		while j > i and not clear_line(layout, at, center(cells[j])):
			j -= 1
		at = center(cells[j])
		out.append(at)
		i = j + 1
	return out


## 작품 앞까지 — 뒤가 비어 있으면 한 발 물러선 자리에서 멈춘다. aside는 옆으로 비켜서는 만큼(m)
static func route_to_frame(layout: Dictionary, from: Vector3, i: int, aside := 0.0) -> Variant:
	var f: Dictionary = layout.frames[i]
	var path: Variant = route(layout, from, stand(f))
	if path == null:
		return null
	var m := frame_mount(layout, f)
	var side := Vector3(m.normal.z, 0, -m.normal.x) * aside
	for back: float in [2.0, 1.6, 1.2]:
		var at: Vector3 = m.pos + m.normal * back + side
		if push_out(layout, at, 0.34).distance_squared_to(at) > 0.0001:
			continue
		if path.is_empty():
			path.append(at)
		else:
			path[-1] = at
		if not clear_line(layout, path[-2] if path.size() > 1 else from, at):
			path.insert(path.size() - 1, center(stand(f)))
		break
	return path


## 카메라가 뒤로 물러설 수 있는 거리
static func clear_run(layout: Dictionary, from: Vector3, back: Vector3, want: float, r := 0.18) -> float:
	var ok := 0.0
	var n := ceili(want / 0.1)
	for i in range(1, n + 1):
		var d := minf(want, i * 0.1)
		var p := from + back * d
		if push_out(layout, p, r).distance_squared_to(p) > 0.000001:
			break
		ok = d
	return ok
