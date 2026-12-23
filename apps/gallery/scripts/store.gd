class_name Store
extends RefCounted
## 이 기기에 저장하는 내 전시 — 전시장마다 배치 하나, 내가 넣은 사진, 소리 끔.
## 사진은 원본 그대로가 아니라 긴 변 2048로 줄여 둔다. 서버에는 로그인해서 저장을 눌렀을 때만 보낸다(cloud.gd).

const MAX_PHOTOS := 60
const FULL := 2048            ## 크게 볼 때
const SMALL := 1024           ## 액자에 걸 때

var file: String
var folder: String
var room := "hall2"
var layouts := {}             ## 전시장 → 배치
var photos := {}              ## 사진 번호(음수 — 서버 사진과 겹치지 않게) → {title, file}
var web := {}                 ## 해피니스에 올린 사진(양수 번호) → {title, about, thumb, image, by: 올린 회원, edited: 여기서 고침, file: 이 기기에도 있으면}
var seen := ""                ## 이 기기에서 마지막으로 저장하거나 불러온 서버 전시의 표시
var muted := false
var mood := 1                 ## 조명 분위기
var effects := Effects.defaults() ## 켜 둔 빛 효과
var hearts := {}              ## 좋아요를 누른 작품(이름표) → true
var notes := {}               ## 작품(이름표) → 한마디들
var info := {}                ## 작품(이름표) → {title, price, sold, size, about}
var artist := {"name": "", "instagram": ""}
const MAX_NOTES := 3
const NOTE_LONG := 40


func _init(path := "user://gallery.json") -> void:
	file = path
	folder = path.get_base_dir().path_join("photos")


## 읽을 수 없는 파일이면 처음 상태로 — 그 파일은 .bad로 남겨 둔다
func read() -> void:
	if not FileAccess.file_exists(file):
		return
	var json := JSON.new()
	if json.parse(FileAccess.get_file_as_string(file)) != OK or not json.data is Dictionary:
		DirAccess.rename_absolute(file, file + ".bad")
		return
	var raw: Dictionary = json.data
	muted = raw.get("muted") == true
	mood = clampi(int(raw.mood), 0, Lights.MOODS.size() - 1) if raw.get("mood") is float else 1
	effects = Effects.clean(raw.get("effects"))
	if raw.get("hearts") is Array:
		for k: Variant in raw.hearts:
			hearts[str(k)] = true
	if raw.get("notes") is Dictionary:
		for k: String in raw.notes:
			if raw.notes[k] is Array:
				notes[k] = raw.notes[k].slice(0, MAX_NOTES).map(func(t: Variant) -> String: return str(t).left(NOTE_LONG))
	if raw.get("info") is Dictionary:
		for k: String in raw.info:
			if raw.info[k] is Dictionary:
				info[k] = tidy(raw.info[k])
	if raw.get("artist") is Dictionary:
		var at: Variant = WorkCard.handle(str(raw.artist.get("instagram", "")))
		artist = {"name": str(raw.artist.get("name", "")).left(WorkCard.LONG.name), "instagram": at if at != null else ""}
	if Hall.HALLS.has(raw.get("room")):
		room = raw.room
	var saved: Variant = raw.get("photos")
	if saved is Dictionary:
		for k: Variant in saved:
			var it: Variant = saved[k]
			var id := int(str(k))
			if id < 0 and it is Dictionary and it.get("file") is String and FileAccess.file_exists(picture(it.file)):
				photos[id] = {"title": str(it.get("title", "")), "file": it.file.get_file()}
	var up: Variant = raw.get("web")
	if up is Dictionary:
		for k: Variant in up:
			var it: Variant = up[k]
			if int(str(k)) > 0 and it is Dictionary:
				var w := {"by": int(it.by) if it.get("by") is float else 0, "edited": it.get("edited") == true}
				for t in ["title", "about", "thumb", "image"]:
					w[t] = str(it.get(t, ""))
				if it.get("file") is String and FileAccess.file_exists(picture(it.file)):
					w["file"] = it.file.get_file()
				web[int(str(k))] = w
	seen = str(raw.get("seen", ""))
	var kept: Variant = raw.get("layouts")
	if kept is Dictionary:
		for r: String in Hall.HALLS:
			var l := Hall.clean(kept.get(r))
			if l and l.room == r:
				for f: Dictionary in l.frames:
					if f.photoId != 0 and not photos.has(int(f.photoId)) and not web.has(int(f.photoId)): # 사진 파일이 없어졌으면 기본 작품으로
						f.photoId = 0
				layouts[r] = l
	var on := hung()
	for id: int in web.keys(): # 고르기만 하고 걸지 않은 해피니스 사진은 잊는다(다시 고르면 된다)
		if not on.has(id) and not web[id].has("file"):
			_drop(id)


func layout_of(r: String) -> Dictionary:
	return layouts.get(r, Hall.opening(r))


## 찍은 사진을 두는 곳 — 내 컴퓨터의 사진 폴더. 시험할 때(저장 자리를 따로 줬을 때)는 그 옆
func shots() -> String:
	if OS.has_feature("web"): # 받은 사진은 브라우저가 내려받고, 벽에 걸 한 장만 남긴다
		return file.get_base_dir().path_join("shots")
	var pictures := OS.get_system_dir(OS.SYSTEM_DIR_PICTURES)
	if not file.begins_with("user://") or pictures == "":
		return file.get_base_dir().path_join("찍은 사진")
	return pictures.path_join("Happiness 전시장")


func picture(name: String) -> String:
	return folder.path_join(name.get_file())


## 다 쓴 다음 이름을 바꾼다 — 쓰는 중에 꺼져도 전에 저장한 것은 남는다
func write() -> bool:
	DirAccess.make_dir_recursive_absolute(file.get_base_dir())
	var f := FileAccess.open(file + ".tmp", FileAccess.WRITE)
	if f == null:
		return false
	var saved := {}
	for id: int in photos:
		saved[str(id)] = photos[id]
	var up := {}
	for id: int in web:
		up[str(id)] = web[id]
	f.store_string(JSON.stringify({"version": 1, "room": room, "layouts": layouts, "photos": saved, "web": up, "seen": seen, "muted": muted, "mood": mood, "effects": effects, "hearts": hearts.keys(), "notes": notes, "info": info, "artist": artist}))
	var fine := f.get_error() == OK
	f.close()
	return fine and DirAccess.rename_absolute(file + ".tmp", file) == OK


## 작품 이름표 — 내 사진은 사진 번호, 기본 작품은 걸린 자리
static func tag(layout: Dictionary, i: int) -> String:
	var f: Dictionary = layout.frames[i]
	return str(f.photoId) if f.photoId != 0 else "%s:%d,%d,%s" % [layout.room, f.x, f.y, f.face]


## 작품 정보의 빠진 칸을 채우고 길이를 맞춘다
static func tidy(raw: Dictionary) -> Dictionary:
	var price: Variant = raw.get("price")
	var out := {"price": clampi(int(price), 0, 999999999) if price is float or price is int else 0, "sold": raw.get("sold") is bool and raw.sold}
	for k in ["title", "size", "about"]:
		out[k] = raw[k].left(WorkCard.LONG[k]) if raw.get(k) is String else ""
	return out


## 가벽이 움직이면 걸린 기본 작품의 자리도 바뀐다 — 하트와 한마디와 작품 정보를 따라 옮긴다
func carry(from: Dictionary, to: Dictionary) -> void:
	if from.frames.size() != to.frames.size() or from.room != to.room:
		return
	var moved := {}
	for i in from.frames.size():
		if from.frames[i].photoId == 0 and to.frames[i].photoId == 0 and tag(from, i) != tag(to, i):
			moved[tag(from, i)] = tag(to, i)
	for box: Dictionary in [hearts, notes, info]:
		var kept := {}
		for k: String in moved:
			if box.has(k):
				kept[moved[k]] = box[k]
				box.erase(k)
		box.merge(kept, true)


## 줄여 둔 사진을 목록에 더한다. 넘치면 어느 전시장에도 걸리지 않은 오래된 사진부터 지운다
func add(title: String, name: String) -> int:
	var id: int = photos.keys().min() - 1 if photos else -1
	photos[id] = {"title": title, "file": name}
	return id


## 서버의 사진 → 이 기기에 적어 둘 것
static func web_photo(p: Dictionary, by: int) -> Dictionary:
	var text := func(k: String) -> String: return p[k] if p.get(k) is String else ""
	var image: String = text.call("imageUrl")
	var thumb: String = text.call("thumbnailUrl")
	return {"title": text.call("title").left(WorkCard.LONG.title), "about": text.call("description").left(WorkCard.LONG.about),
		"thumb": thumb if thumb else image, "image": image, "by": by, "edited": false}


## 이 기기 사진을 서버에 올린 뒤 — 어느 전시장에 걸렸든 새 번호로 바꾼다. 파일은 그대로 두고 계속 쓴다
func adopt(old: int, id: int, up: Dictionary) -> void:
	up["file"] = photos[old].file
	web[id] = up
	photos.erase(old)
	for l: Dictionary in layouts.values():
		for f: Dictionary in l.frames:
			if f.photoId == old:
				f.photoId = id
	for box: Dictionary in [hearts, notes, info]:
		if box.has(str(old)):
			box[str(id)] = box[str(old)]
			box.erase(str(old))
	var sale: Dictionary = info.get(str(id), {})
	up.edited = sale.get("price", 0) > 0 or sale.get("sold", false) or sale.get("size", "") != ""


func hung() -> Dictionary:
	var out := {}
	for l: Dictionary in layouts.values():
		for f: Dictionary in l.frames:
			out[int(f.photoId)] = true
	return out


func trim() -> Array[int]:
	var on := hung()
	var gone: Array[int] = []
	var ids := web.keys().filter(func(id: int) -> bool: return web[id].has("file")) # 서버에도 있는 사진부터
	ids.sort()
	var here := photos.keys()
	here.sort()
	here.reverse() # −1이 가장 오래된 사진
	var over := ids.size() + here.size() - MAX_PHOTOS
	for id: int in ids + here:
		if over <= 0:
			break
		if not on.has(id):
			over -= 1
			_drop(id)
			gone.append(id)
	return gone


func _drop(id: int) -> void:
	var it: Dictionary = photos.get(id, web.get(id, {}))
	if it.has("file"):
		DirAccess.remove_absolute(picture(it.file))
	photos.erase(id)
	web.erase(id)
	for box: Dictionary in [hearts, notes, info]:
		box.erase(str(id))


# ── 사진 읽기 ─────────────────────────────────────────────

## 파일에서 읽어 줄이고 저장한다(다른 스레드에서 부른다) → {name, small} 또는 {error}
static func take(from: String, folder_: String) -> Dictionary:
	if from.get_extension().to_lower() in ["heic", "heif"]:
		return {"error": "아이폰 HEIC 사진은 아직 못 읽어요. JPG로 바꿔서 넣어 주세요."}
	var f := FileAccess.open(from, FileAccess.READ)
	if f == null or f.get_length() > 80 * 1024 * 1024:
		return {"error": "사진 파일을 열지 못했어요."}
	var img := decode(f.get_buffer(f.get_length()))
	if img == null:
		return {"error": "JPG·PNG·WEBP 사진만 넣을 수 있어요."}
	if img.detect_alpha() != Image.ALPHA_NONE: # 투명한 곳은 흰 종이로
		var paper := Image.create_empty(img.get_width(), img.get_height(), false, Image.FORMAT_RGBA8)
		paper.fill(Color.WHITE)
		img.convert(Image.FORMAT_RGBA8)
		paper.blend_rect(img, Rect2i(Vector2i.ZERO, img.get_size()), Vector2i.ZERO)
		img = paper
	img.convert(Image.FORMAT_RGB8)
	shrink(img, FULL)
	DirAccess.make_dir_recursive_absolute(folder_)
	var name := "%d-%06d.jpg" % [int(Time.get_unix_time_from_system()), randi() % 1000000]
	if img.save_jpg(folder_.path_join(name), 0.9) != OK:
		return {"error": "사진을 저장할 자리가 없어요."}
	shrink(img, SMALL)
	img.generate_mipmaps()
	return {"name": name, "small": img}


static func shrink(img: Image, side: int) -> void:
	var most := maxi(img.get_width(), img.get_height())
	if most > side:
		var k := float(side) / most
		img.resize(maxi(1, roundi(img.get_width() * k)), maxi(1, roundi(img.get_height() * k)), Image.INTERPOLATE_LANCZOS)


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
	match orientation(b): # 휴대폰 사진은 돌려 찍은 방향을 따로 적어 둔다 — 엔진은 읽지 않으니 직접 세운다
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


## 파일 이름으로 제목 — 카메라가 붙인 이름이면 비운다
static func title_from(path: String) -> String:
	var name := path.get_file().get_basename().strip_edges()
	var machine := RegEx.create_from_string("(?i)^((img|dsc|dscf|dscn|pxl|p|mvimg|image|photo|kakaotalk|screenshot|스크린샷|사진)[ _\\-]*)?[\\d\\s_\\-.()]*$")
	if name == "" or machine.search(name):
		return ""
	return name.replace("_", " ").left(60)
