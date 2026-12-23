class_name Photos
extends RefCounted
## 사진 묶음. 사진은 프로그램 밖에 두고, 묶음만 바꾸면 새 전시가 된다.
## 폴더에 show.json이 있으면 순서와 놓는 방법을 거기서 읽는다:
## {"idle_seconds": 60, "photos": [{"file": "a.jpg", "fit": "cover", "focus": [0.5, 0.4]}]}

const KINDS := ["jpg", "jpeg", "png", "webp"]
const BASE := "res://photos"

var items: Array[Dictionary] = []   ## {path, fit(auto·cover·contain), focus}
var idle_seconds := 60.0
var at := -1
var side := 2560                    ## 긴 변 최대


static func is_photo(path: String) -> bool:
	return KINDS.has(path.get_extension().to_lower())


func use_base() -> void:
	idle_seconds = 60.0
	items.clear()
	for f in DirAccess.get_files_at(BASE): # 내보낸 프로그램에서는 .import만 보인다
		var name := f.trim_suffix(".import").trim_suffix(".remap")
		if is_photo(name) and not items.any(func(i: Dictionary) -> bool: return i.path == BASE + "/" + name):
			items.append({"path": BASE + "/" + name, "fit": "auto", "focus": Vector2(0.5, 0.5)})
	at = -1


func use_files(paths: Array) -> int:
	var found: Array[Dictionary] = []
	for p: String in paths:
		if is_photo(p) and FileAccess.file_exists(p):
			found.append({"path": p, "fit": "auto", "focus": Vector2(0.5, 0.5)})
	if not found.is_empty():
		items = found
		idle_seconds = 60.0
		at = -1
	return found.size()


func use_folder(dir: String) -> int:
	var show: Variant = null
	if FileAccess.file_exists(dir.path_join("show.json")):
		show = JSON.parse_string(FileAccess.get_file_as_string(dir.path_join("show.json")))
	if show is Dictionary and show.get("photos") is Array:
		var listed: Array[Dictionary] = []
		for e: Variant in show.photos:
			if not (e is Dictionary and e.get("file") is String):
				continue
			var name: String = e.file
			if name.contains("..") or name.is_absolute_path() or not is_photo(name) or not FileAccess.file_exists(dir.path_join(name)):
				continue
			var f: Variant = e.get("focus")
			var focus := Vector2(0.5, 0.5)
			if f is Array and f.size() == 2 and f[0] is float and f[1] is float:
				focus = Vector2(clampf(f[0], 0, 1), clampf(f[1], 0, 1))
			var fit: String = e.fit if e.get("fit") is String and ["cover", "contain"].has(e.fit) else "auto"
			listed.append({"path": dir.path_join(name), "fit": fit, "focus": focus})
		if not listed.is_empty():
			items = listed
			at = -1
			var wait: Variant = show.get("idle_seconds")
			idle_seconds = clampf(wait, 5.0, 3600.0) if wait is float else 60.0
			return items.size()
	var names := Array(DirAccess.get_files_at(dir)).filter(is_photo)
	names.sort_custom(func(a: String, b: String) -> bool: return a.naturalnocasecmp_to(b) < 0)
	return use_files(names.map(func(n: String) -> String: return dir.path_join(n)))


func next() -> Dictionary:
	if items.is_empty():
		return {}
	at = (at + 1) % items.size()
	return items[at]


## 다른 실에서 부른다. 읽지 못하면 null.
## 기본 그림도 load()로 읽지 않는다(다른 실에서 load()를 부르면 엔진이 매번 조금씩 흘리고, 기다리는 동안 멈출 수 있다).
## 그래서 photos/*.jpg.import는 "keep"(원본 그대로)이다
static func load_image(path: String, most: int) -> Image:
	var img := decode(FileAccess.get_file_as_bytes(path))
	if img == null or img.is_empty():
		return null
	var long := maxi(img.get_width(), img.get_height())
	if long > most:
		var k := float(most) / long
		img.resize(maxi(1, roundi(img.get_width() * k)), maxi(1, roundi(img.get_height() * k)), Image.INTERPOLATE_LANCZOS)
	img.convert(Image.FORMAT_RGB8)
	img.generate_mipmaps()
	return img


static func decode(b: PackedByteArray) -> Image:
	var img := Image.new()
	var err := ERR_INVALID_DATA
	if b.size() > 12:
		if b[0] == 0xFF and b[1] == 0xD8:
			err = img.load_jpg_from_buffer(b)
		elif b[0] == 0x89 and b[1] == 0x50:
			err = img.load_png_from_buffer(b)
		elif b.slice(8, 12).get_string_from_ascii() == "WEBP":
			err = img.load_webp_from_buffer(b)
	if err != OK or img.is_empty():
		return null
	match orientation(b): # 휴대폰 사진은 돌려 찍은 방향을 따로 적어 둔다. 엔진은 읽지 않으니 직접 세운다
		2: img.flip_x()
		3: img.rotate_180()
		4: img.flip_y()
		5:
			img.rotate_90(CLOCKWISE)
			img.flip_x()
		6: img.rotate_90(CLOCKWISE)
		7:
			img.rotate_90(COUNTERCLOCKWISE)
			img.flip_x()
		8: img.rotate_90(COUNTERCLOCKWISE)
	return img


## JPEG EXIF의 방향 값(1~8). 없으면 1
static func orientation(b: PackedByteArray) -> int:
	if b.size() < 4 or b[0] != 0xFF or b[1] != 0xD8:
		return 1
	var i := 2
	while i + 4 <= b.size() and b[i] == 0xFF and b[i + 1] != 0xDA:
		var size := b[i + 2] << 8 | b[i + 3]
		if b[i + 1] == 0xE1 and i + 18 < b.size() and b.slice(i + 4, i + 8).get_string_from_ascii() == "Exif":
			var t := i + 10
			var little := b[t] == 0x49
			var read16 := func(at: int) -> int:
				if at + 2 > b.size():
					return 0
				return b[at] | b[at + 1] << 8 if little else b[at] << 8 | b[at + 1]
			var dir: int = t + (read16.call(t + 4) if little else read16.call(t + 6))
			for k: int in read16.call(dir):
				var at := dir + 2 + k * 12
				if read16.call(at) == 0x0112:
					var v: int = read16.call(at + 8)
					return v if v >= 1 and v <= 8 else 1
			return 1
		i += 2 + size
	return 1


## 벽(0~1)에서 사진이 놓일 자리. auto는 많이 잘리지 않을 때만 벽을 가득 채운다
static func place(photo: Vector2, wall: Vector2, fit: String, focus: Vector2) -> Rect2:
	var fill := maxf(wall.x / photo.x, wall.y / photo.y)
	var whole := minf(wall.x / photo.x, wall.y / photo.y)
	var k := fill
	if fit == "contain" or (fit != "cover" and whole / fill < 0.74):
		k = whole
	var size := photo * k / wall
	return Rect2((Vector2.ONE - size) * (focus if k == fill else Vector2(0.5, 0.5)), size)
