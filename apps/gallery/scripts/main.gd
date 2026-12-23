extends Node3D
## 전시장 관람과 꾸미기.
## 실행: godot --path apps/gallery  → 이 기기에 저장된 내 전시장
##       godot --path apps/gallery -- --api=http://localhost:8090/api --profile=작가주소  → 그 작가의 전시장(고쳐도 저장하지 않는다)

const WALK := 2.3
const REACH := 2.6            ## 이만큼 가까이서 마주 보면 "앞에 둔 작품"
const CHASE_FAR := 3.0
const CHASE_NEAR := 2.0
const EYE := 1.6
const AIM := 1.42
const HINT_WALK := "바닥이나 작품을 누르면 걸어가요. 끌거나 ← →를 누르면 방향이 바뀌어요."
const HINT_TOUCH := "바닥이나 작품을 누르면 걸어가요. 끌면 방향이 바뀌어요."
const HINT_AFTER := 6.0        ## 들어와서 이만큼 아무것도 하지 않을 때만 한 줄 알려 준다(초)
const TURN := 3.0              ## 화면을 끝에서 끝까지 끌 때 도는 각도 — 세로 화면(라디안)
const TURN_WIDE := 5.6         ## 가로 화면
const RUN := 1.9
const HINT_EDIT := "가벽을 끌면 밀려요. 벽을 누르면 액자가 걸리고, 빈 곳을 끌면 돌려 봐요."
const FLOOR_NAMES := {"wood": "나무 바닥", "stone": "돌 바닥", "mint": "연한 초록 바닥", "night": "검은 바닥"}

var layout: Dictionary
var room := Room.new()
var visitor := Visitor.new()
var camera := Camera3D.new()
var crowd := Crowd.new()
var sounds := Sounds.new()
var store: Store
var mine := true              ## 내 전시장(이 기기에 저장)인가, 다른 작가의 전시장인가
var loading := false           ## 다른 작가의 전시를 받아 오는 중
var editing := false
var first_person := false
var owner_name := ""
var owner_insta := ""        ## 보고 있는 작가의 인스타그램 아이디
var api := ""
var _env: Environment

var pos := Vector3.ZERO
var yaw := 0.0                ## 카메라가 보는 쪽(0 = 북쪽 −z)
var pitch := 0.0
var facing := 0.0
var path: Array[Vector3] = []
var goal := -1                ## 걸어가고 있는 작품
var near := -1                ## 지금 앞에 둔 작품
var order: Array[int] = []
var solids := {}

var _run := CHASE_FAR
var _side := 0.5
var _lens := 1.0              ## 두 손가락·휠로 당겨 보기
var _press := {}              ## 손가락(마우스 −1) → {at, now, moved}
var _pinch := 0.0
var _orbit := {"yaw": 0.0, "pitch": -1.02, "dist": 25.0, "at": Vector3.ZERO}
var _drag := -1               ## 끌고 있는 가벽
var _drag_from := Vector2.ZERO
var _drag_start: Dictionary
var _picked_part := -1
var _picked_frame := -1
var _undo: Array[Dictionary] = []
var _http: Array[HTTPRequest] = []
var _cam_ready := false
var _view_tween: Tween
var _full := {}               ## 원본 주소 → Texture2D
var _files := FileDialog.new()
var _taking := {}             ## 사진 넣는 중 — {left, all, ids, error}
var _slid := 0
var lights := Lights.new()
var effects := Effects.new()
var acts := Acts.new()
var cloud := Cloud.new()
var web: WebPage             ## 브라우저에서 열었을 때만
var shooting := false         ## 사진 찍기
var seen := {}                ## 이번 관람에서 본 작품
var _looked := 0.0            ## 앞의 작품을 보고 있은 시간
var _ending := false          ## 모두 봤고, 마지막 작품에서 눈을 떼면 마무리 조명
var _gaze := false            ## 작품 앞에 멈춰 서서 보는 중
var _chat_until := 0          ## 내가 건 말의 답은 작품 앞에서도 들린다
var _hover := -1
var _mouse := Vector2(-1, -1) ## 단추가 아닌 곳에 있는 마우스
var _act := {}                ## 지금 E로 할 수 있는 일
var _shot := ""               ## 방금 찍은 사진 파일
var _tick := 0
var _around := 0.0            ## 가벽을 밀 때 카메라가 옆으로 도는 각
var _seat := {}               ## 걸어가서 앉을 자리
var _wait := 0.0              ## 들어와서 아무것도 하지 않은 시간(−1이면 이미 움직였다)
var _own_look := false        ## 걸어가는 동안 손으로 고개를 돌렸다 — 다 갈 때까지 저절로 돌리지 않는다
var _spin := 0.0              ## 끌다가 놓으면 조금 더 돌다 멎는다(초당 라디안)
var _swept := 0.0             ## 이번 화면에서 끌어 돌린 만큼
var _eyes := false            ## 작품을 보다가 고개를 돌리는 중 — 걷기 전까지 카메라가 뒤로 빠지지 않는다

@onready var ui: GalleryUi = GalleryUi.new()


func _ready() -> void:
	var args := {}
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else ""
	api = args.get("api", "")
	mine = not args.has("profile")
	if store == null: # 테스트는 다른 자리를 넣어 준다
		store = Store.new(args.save) if args.has("save") else Store.new()
	store.read()
	layout = store.layout_of(args.get("room", store.room)) if mine else Hall.starter("hall2")
	_environment()
	add_child(room)
	add_child(visitor)
	visitor.build(room)
	add_child(camera)
	camera.fov = 62
	camera.near = 0.08
	camera.far = 90
	add_child(crowd)
	add_child(sounds)
	visitor.stepped.connect(sounds.step)
	crowd.stepped.connect(sounds.step_at)
	sounds.muted = store.muted
	acts.main = self
	lights.mood = store.mood
	effects.on = store.effects
	room.marks = func(i: int) -> Dictionary:
		var t := Store.tag(layout, i)
		return {"heart": store.hearts.has(t), "notes": store.notes.get(t, []).duplicate()}.merged(_work_info(i))
	crowd.liked = func(i: int) -> bool: return store.hearts.has(Store.tag(layout, i))
	crowd.mine = func(i: int) -> bool: return layout.frames[i].photoId != 0
	crowd.said.connect(func(p: Dictionary, text: String) -> void:
		if near >= 0 and Time.get_ticks_msec() > _chat_until: # 작품을 보는 동안에는 말풍선이 끼어들지 않는다
			return
		ui.bubbles.say(p.body, text, func() -> Vector3: return p.pos + Vector3(0, 1.92 * p.body.scale.y - 0.42 * p.body.seated(), 0)))
	add_child(ui)
	ui.set_mood(lights.mood)
	ui.note_added.connect(add_note)
	ui.note_removed.connect(remove_note)
	ui.map.chosen.connect(func(c: Vector2i) -> void:
		if not walk_to_cell(c):
			ui.show_hint("그쪽으로는 갈 수 없어요."))
	ui.effects.turned.connect(func(id: String, on: bool) -> void:
		effects.on[id] = on
		_keep_effects())
	ui.effects.reset.connect(func() -> void:
		effects.on = Effects.defaults()
		_keep_effects())
	ui.card.saved.connect(save_info)
	ui.card.walk.connect(walk_to_frame)
	ui.card.link.connect(open_instagram)
	ui.card.ask.connect(ask_about)
	ui.finder.shutter.connect(take_shot)
	ui.finder.closed.connect(func() -> void: set_shooting(false))
	ui.finder.hang.connect(hang_shot)
	ui.set_muted(store.muted)
	if OS.has_feature("web"):
		web = WebPage.new()
		web.main = self
		add_child(web)
	ui.set_mine(mine, web != null)
	ui.hall_chosen.connect(change_hall)
	ui.pressed.connect(_on_ui)
	ui.photo_chosen.connect(_on_photo_chosen)
	_enter(layout)
	if mine:
		_open_files()
		for id: int in store.photos.keys() + store.web.keys():
			_show_mine(id)
	if mine:
		cloud.main = self
		add_child(cloud)
		cloud.account.api = api if api else Account.HOME
		if web:
			cloud.account.borrow(web.member(), web.lend)
		else:
			cloud.account.file = store.file.get_base_dir().path_join("account.dat")
			cloud.account.restore()
		cloud.setup()
		ui.set_account(cloud.account.is_in())
	if not mine:
		_load_gallery(args.profile)


func _environment() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.045, 0.045, 0.05)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_DISABLED
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	var w := WorldEnvironment.new()
	_env = env
	w.environment = env
	add_child(w)


## 새 배치로 들어가기
func _enter(next: Dictionary) -> void:
	layout = next
	if mine:
		owner_name = store.artist.name
		owner_insta = store.artist.instagram
	room.heading = "%s 전시" % owner_name if owner_name else ""
	room.contact = owner_insta
	room.show_layout(layout)
	pos = Hall.center(Hall.cell_of(layout.spawn))
	_refresh()
	yaw = _open_yaw()
	facing = yaw
	pitch = 0.0
	# 문에서 몇 걸음 들어온 자리에서 시작한다 — 뒤가 비어야 내 모습이 보인다
	var ahead := Vector3(0, 0, -1).rotated(Vector3.UP, yaw)
	for i in 14:
		var at := pos + ahead * 0.25
		if Hall.push_out(layout, at, 0.6).distance_squared_to(at) > 0.0001:
			break
		pos = at
	_cam_ready = false
	acts.stop()
	path.clear()
	goal = -1
	_seat = {}
	_show_near()
	seen.clear()
	_ending = false
	ui.bubbles.clear()
	lights.open(order, layout.frames.size())
	crowd.gather(layout, room)
	ui.map.show_plan(layout)
	ui.set_progress(0, order.size())
	ui.set_title(Hall.HALLS[layout.room].label, owner_name)
	_wait = 0.0


func _refresh() -> void:
	solids = Hall.solid(layout)
	order = Hall.tour(layout)
	near = -1


## 들어와서 처음 볼 쪽 — 문을 등진다. 바로 앞이 막혔으면 가장 멀리 트인 쪽을 본다
func _open_yaw() -> float:
	var best := 0.0
	var far := -1
	var doors: Array = Hall.HALLS[layout.room].door
	for d: Vector2i in [Vector2i(0, -1), Vector2i(-1, 0), Vector2i(1, 0), Vector2i(0, 1)]:
		var c := Hall.cell_of(layout.spawn)
		var n := 0
		while not solids.has(c + d * (n + 1)):
			n += 1
		if n >= 4 and doors.any(func(o: Array) -> bool: return Vector2i(o[0], o[1]) == c - d):
			return atan2(-d.x, -d.y)
		if n > far:
			far = n
			best = atan2(-d.x, -d.y)
	return best


# ── 서버에서 전시장 불러오기 ───────────────────────────────

func _fetch(url: String, done: Callable) -> void:
	while Engine.get_process_frames() < 4: # 느린 기기는 첫 그림에 수십 초가 걸려, 그 전에 부탁하면 보내기도 전에 시간이 다 된다
		await get_tree().process_frame
	var h := HTTPRequest.new()
	h.timeout = 20.0
	h.body_size_limit = 24 * 1024 * 1024
	add_child(h)
	h.request_completed.connect(func(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
		h.queue_free()
		done.call(result == HTTPRequest.RESULT_SUCCESS and code == 200, body, code))
	if h.request(url) != OK:
		h.queue_free()
		done.call(false, PackedByteArray(), 0)


func _load_gallery(profile: String) -> void:
	loading = true
	_fetch("%s/portfolio/%s/gallery" % [api, profile.uri_encode()], func(ok: bool, body: PackedByteArray, code: int) -> void:
		loading = false
		var data: Variant = JSON.parse_string(body.get_string_from_utf8()) if ok else null
		if not data is Dictionary or not data.get("layout") is Dictionary:
			ui.toast("아직 문을 열지 않은 전시장이에요." if code == 404 else "전시장을 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.")
			return
		var next := Hall.clean(data.layout)
		if next.is_empty():
			ui.toast("전시장 배치를 읽지 못했어요.")
			return
		owner_name = str(data.get("owner", {}).get("name", ""))
		var at: Variant = data.get("owner", {}).get("instagramId")
		at = WorkCard.handle(at) if at is String else null
		owner_insta = at if at != null else ""
		for p: Dictionary in data.get("photos", []):
			room.photos[int(p.id)] = {
				"title": str(p.title) if p.get("title") else "",
				"thumb": str(p.thumbnailUrl) if p.get("thumbnailUrl") else str(p.get("imageUrl", "")),
				"image": str(p.get("imageUrl", "")),
				"about": str(p.description).left(WorkCard.LONG.about) if p.get("description") else "",
				"sale": Store.tidy(p.sale) if p.get("sale") is Dictionary else {},
			}
		_enter(next)
		for id: int in room.photos:
			_load_picture(room.photos[id].thumb, func(tex: Texture2D) -> void:
				room.textures[id] = tex
				room.show_layout(layout, true)))


func _load_picture(url: String, done: Callable) -> void:
	if url.begins_with(store.folder): # 내가 넣은 사진은 이 기기에서
		_in_thread(func() -> Image:
			var img := Store.decode(FileAccess.get_file_as_bytes(url))
			if img:
				img.generate_mipmaps()
			return img, func(img: Image) -> void: done.call(ImageTexture.create_from_image(img) if img else null))
		return
	if not (url.begins_with("https://") or url.begins_with("http://localhost")):
		return
	_fetch(url, func(ok: bool, body: PackedByteArray, _code: int) -> void:
		var img := Store.decode(body) if ok else null
		if img:
			img.generate_mipmaps()
			done.call(ImageTexture.create_from_image(img))
		else:
			done.call(null))


func _in_thread(work: Callable, done: Callable) -> void:
	WorkerThreadPool.add_task(func() -> void:
		var out: Variant = work.call()
		done.call_deferred(out))


# ── 내 전시장 — 이 기기에 저장하고, 내 사진을 넣는다 ───────

func _save() -> void:
	if not mine:
		return
	store.room = layout.room
	store.layouts[layout.room] = layout
	if not store.write():
		ui.toast("저장하지 못했어요. 저장 공간을 확인해 주세요.")


func change_hall(to: String) -> void:
	if to == layout.room:
		return
	ui.blink(func() -> void:
		_save()
		set_editing(false)
		_undo.clear()
		_enter(store.layout_of(to))
		_save())


func _show_mine(id: int) -> void:
	var it: Dictionary = store.photos[id] if id < 0 else store.web[id]
	var here: bool = it.has("file") # 서버에 올린 사진도 이 기기에 있으면 이 기기 것을 쓴다
	var url: String = store.picture(it.file) if here else it.thumb
	room.photos[id] = {"title": it.title, "about": it.get("about", ""), "thumb": url, "image": url if here else it.image}
	if not here:
		_load_picture(url, func(tex: Texture2D) -> void:
			if tex:
				room.textures[id] = tex
				room.show_layout(layout, true))
		return
	_in_thread(func() -> Image:
		var img := Store.decode(FileAccess.get_file_as_bytes(url))
		if img:
			Store.shrink(img, Store.SMALL)
			img.generate_mipmaps()
		return img, func(img: Image) -> void:
			if img:
				room.textures[id] = ImageTexture.create_from_image(img)
				room.show_layout(layout, true))


# ── 로그인·서버 저장(cloud.gd가 부른다) ───────────────────

## 로그인하면 비어 있는 작가 이름과 인스타그램을 채운다
func signed_in(member: Dictionary) -> void:
	ui.set_account(true)
	var at: Variant = WorkCard.handle(member.instagramId)
	if store.artist.name == "":
		store.artist.name = member.name.left(WorkCard.LONG.name)
	if store.artist.instagram == "" and at != null:
		store.artist.instagram = at
	_name_artist()
	store.write()
	room.show_layout(layout, true)


## 지금 배치를 이 기기에 적고 되돌리기를 비운다 — 사진 번호가 바뀌면 전 배치로는 돌아갈 수 없다
func commit() -> void:
	acts.stop()
	_undo.clear()
	_edit_ui()
	_save()


## 이 기기 사진이 서버의 사진이 됐다
func adopt(old: int, id: int, up: Dictionary) -> void:
	store.adopt(old, id, up)
	for box: Dictionary in [room.photos, room.textures]:
		if box.has(old):
			box[id] = box[old]
			box.erase(old)
	room.photos[id].title = up.title
	room.photos[id].about = up.about
	store.write()
	room.show_layout(layout, true)


## 서버에 저장한 전시를 이 기기로
func bring(next: Dictionary, photos: Dictionary) -> void:
	next = next.duplicate(true)
	for f: Dictionary in next.frames:
		f.photoId = int(f.photoId)
		if f.photoId != 0 and not photos.has(f.photoId): # 그사이 지운 사진
			f.photoId = 0
	for id: int in photos:
		if store.web.has(id) and store.web[id].has("file"):
			photos[id]["file"] = store.web[id].file
		store.web[id] = photos[id]
	set_editing(false)
	var before := store.layout_of(next.room)
	_enter(next)
	_undo.assign([before])
	_edit_ui()
	_save()
	for id: int in photos:
		_show_mine(id)


func marked() -> void:
	_marked()


func taking() -> bool:
	return not _taking.is_empty()


## 사진 고르는 줄 — 이 기기에 있는 사진(새것부터), 그다음 해피니스에 올린 사진(새것부터)
func _choose_photo() -> void:
	var here := store.photos.keys() if mine else []
	here.sort()
	var up := store.web.keys() + cloud.shelf.keys() if mine else room.textures.keys()
	up.sort()
	up.reverse()
	var list := []
	for id: int in here + up:
		if list and list[-1][0] == id or not (room.photos.has(id) or cloud.shelf.has(id)):
			continue
		if not room.photos.has(id):
			var it: Dictionary = cloud.shelf[id]
			room.photos[id] = {"title": it.title, "about": it.about, "thumb": it.thumb, "image": it.image}
			_load_picture(it.thumb, func(tex: Texture2D) -> void:
				if tex:
					room.textures[id] = tex
					ui.fill_photo(id, tex))
		list.append([id, room.textures.get(id), room.photos[id].title])
	var signed: bool = mine and cloud.account.is_in()
	if list.is_empty() and not signed:
		_on_ui("import")
		return
	ui.choose_photo(list, signed and cloud.shelf_more and not cloud.shelf.is_empty())
	if signed and cloud.shelf.is_empty() and cloud.shelf_more:
		_more_photos()


func _more_photos() -> void:
	cloud.more(func(wrong: String) -> void:
		if wrong:
			ui.show_hint("해피니스에 올린 사진을 불러오지 못했어요. " + wrong)
		elif ui.choosing():
			_choose_photo())


func _open_files() -> void:
	_files.file_mode = FileDialog.FILE_MODE_OPEN_FILES
	_files.access = FileDialog.ACCESS_FILESYSTEM
	_files.use_native_dialog = true
	_files.title = "전시할 사진 고르기"
	_files.filters = PackedStringArray(["*.jpg,*.jpeg,*.png,*.webp;사진"])
	_files.files_selected.connect(take_photos)
	add_child(_files)
	get_window().files_dropped.connect(take_photos)


## 고르거나 끌어다 놓은 사진들 — 줄여서 저장하고, 기본 작품이 걸린 액자부터 바꿔 건다
func take_photos(paths: PackedStringArray) -> void:
	if not mine or paths.is_empty():
		return
	if _taking:
		ui.show_hint("앞에 고른 사진을 넣고 있어요. 끝나면 다시 넣어 주세요.")
		return
	paths = paths.slice(0, Hall.MAX_FRAMES)
	_taking = {"left": paths.size(), "all": paths.size(), "got": {}, "error": ""}
	ui.show_hint("사진 %d장 넣는 중…" % paths.size())
	for i in paths.size():
		var path := paths[i]
		_in_thread(Store.take.bind(path, store.folder), func(r: Dictionary) -> void:
			_taking.left -= 1
			if r.has("error"):
				_taking.error = r.error
			else:
				_taking.got[i] = [Store.title_from(path), r.name, r.small]
			if _taking.left > 0:
				ui.show_hint("사진 %d/%d장 넣는 중…" % [_taking.all - _taking.left, _taking.all])
			else:
				_taken())


func _taken() -> void:
	var done := _taking
	_taking = {}
	if web:
		web.clean()
	var ids: Array[int] = []
	for i in done.all: # 고른 순서대로
		if not done.got.has(i):
			continue
		var it: Array = done.got[i]
		var id := store.add("전시장에서" if _shot else it[0], it[1])
		ids.append(id)
		var url := store.picture(it[1])
		room.photos[id] = {"title": store.photos[id].title, "thumb": url, "image": url}
		room.textures[id] = ImageTexture.create_from_image(it[2])
	if ids.is_empty():
		_shot = ""
		ui.show_hint(done.error)
		return
	var next := layout.duplicate(true)
	var spots: Array[int] = []
	if _picked_frame >= 0:
		spots.append(_picked_frame)
	for i in Hall.tour(layout):
		if layout.frames[i].photoId == 0 and i != _picked_frame:
			spots.append(i)
	var hung := mini(ids.size(), spots.size())
	for k in hung:
		next.frames[spots[k]].photoId = ids[k]
	_apply({"layout": next})
	var gone := store.trim()
	if gone:
		_undo.clear() # 지운 사진이 걸린 배치로는 되돌릴 수 없다
		_edit_ui()
		for id in gone:
			room.photos.erase(id)
			room.textures.erase(id)
	_save()
	var text := "사진 %d장을 걸었어요." % hung
	if hung < ids.size():
		text = "%d장을 걸었어요. 남은 %d장은 액자를 누르고 '사진 바꾸기'에서 고를 수 있어요." % [hung, ids.size() - hung]
	if done.error:
		text += " " + ("못 넣은 사진 %d장: " % (done.all - ids.size())) + done.error
	if _shot: # 방금 찍은 사진 — 걸린 자리로 가서 본다
		_shot = ""
		if hung and not editing:
			walk_to_frame(spots[0])
			text = "찍은 사진을 걸었어요."
	ui.show_hint(text)


# ── 매 순간 ────────────────────────────────────────────────

func _process(delta: float) -> void:
	delta = minf(delta, 0.05)
	_light(delta)
	if editing:
		_orbit_camera(delta)
		return
	if not ui.busy():
		_walk(delta)
	crowd.step(delta, layout, pos, yaw, goal if goal >= 0 else near, camera.position)
	_follow_camera(delta)
	crowd.pose(shooting, layout, camera)
	var around: Array[Vector3] = [pos]
	for p in crowd.people:
		if p.at >= 0:
			around.append(p.pos)
	if room.doors(delta, around) != null:
		sounds.play("door")
	_tick += 1
	if _tick % 4 == 0:
		_look_around()
		visitor.lit(room.lamp_at(pos, lights.gain))
		for p in crowd.people:
			p.body.lit(room.lamp_at(p.pos, lights.gain))
	ui.bubbles.step(delta, camera, layout)
	ui.map.show_live({"pos": pos, "yaw": yaw, "people": around.slice(1), "seen": seen, "goal": goal})


func _light(delta: float) -> void:
	var on := lights.step(delta, layout.frames.size(), near if near >= 0 and not editing else -1, _hover, editing)
	if on:
		sounds.play("lamp", randf_range(0.92, 1.1))
	var gaze := near >= 0 and not editing and not shooting and path.is_empty() and acts.state == "" and _axes().length() < 0.05
	_gaze = gaze and (_gaze or _looked > 0.15)
	var still := path.is_empty() and acts.state == "" and Vector2(_axes().x, _axes().y).length() < 0.05
	_eyes = still and not editing and not shooting and (_eyes or _gaze)
	lights.hush = lerpf(lights.hush, 1.0 if _gaze else 0.0, 1.0 - exp(-delta * 2.2))
	room.shine(lights)
	effects.step(delta, lights.hush, editing)
	ui.set_vignette(effects.strength("vignette", lights.hush))


## 마우스가 가리키는 것과, 지금 바로 할 수 있는 일
func _look_around() -> void:
	var hit := {}
	if _mouse.x >= 0.0 and get_viewport().gui_get_hovered_control() == null and _press.is_empty() and not ui.busy() and not shooting:
		hit = _hit(_mouse)
	_hover = hit.get("frame", -1)
	room.hover(_hover)
	var point := hit.has("frame") or hit.has("person") or hit.has("bench") or (hit.has("wall") and Hall.on_sign(layout, hit.wall, hit.face))
	Input.set_default_cursor_shape(Input.CURSOR_POINTING_HAND if point else Input.CURSOR_ARROW)
	_act = _can_do()
	ui.show_act(_act.get("text", ""), near >= 0 and mine and not acts.wall_ahead(2.5).is_empty() and acts.state == "")


func _can_do() -> Dictionary:
	if shooting or ui.busy():
		return {}
	if acts.state == "sit":
		return {"do": "stand", "text": "일어나기"}
	if acts.state:
		return {}
	var p := crowd.ahead(pos, yaw)
	if not p.is_empty() and (near < 0 or p.mate):
		return {"do": "talk", "who": p, "text": crowd.verb(p)}
	if mine and near < 0 and path.is_empty():
		var w := acts.wall_ahead()
		if not w.is_empty():
			return {"do": "push", "wall": w, "text": "가벽 밀기"}
	if near < 0:
		var s := acts.seat_near()
		if not s.is_empty():
			return {"do": "sit", "seat": s, "text": "앉기"}
	return {}


func do_act() -> void:
	match _act.get("do", ""):
		"stand": acts.stop()
		"talk": talk_to(_act.who)
		"push": acts.push(_act.wall)
		"sit": acts.sit(_act.seat)
	_act = {}


func push_wall() -> void:
	var w := acts.wall_ahead(2.6)
	if mine and not w.is_empty() and acts.state == "":
		path.clear()
		goal = -1
		acts.push(w)


## 걸어서 민 가벽의 새 자리
func moved_wall(next: Dictionary) -> void:
	_undo.append(layout)
	if _undo.size() > 30:
		_undo.pop_front()
	store.carry(layout, next)
	layout = next
	room.show_layout(layout)
	var was := seen
	_refresh()
	seen = was
	ui.map.show_plan(layout)
	_save()


func talk_to(p: Dictionary) -> void:
	_chat_until = Time.get_ticks_msec() + 6000
	crowd.talk(p)
	visitor.greet()


# ── 작품에 하트·한마디 ────────────────────────────────────

func toggle_heart() -> void:
	if near < 0:
		return
	tell(true)
	var t := Store.tag(layout, near)
	if store.hearts.has(t):
		store.hearts.erase(t)
	else:
		store.hearts[t] = true
		sounds.play("heart")
		crowd.call_over(layout, near)
	_marked()
	if store.hearts.has(t):
		room.burst(near)


func add_note(text: String) -> void:
	text = text.strip_edges().left(Store.NOTE_LONG)
	if near < 0 or text == "":
		return
	var t := Store.tag(layout, near)
	var list: Array = store.notes.get(t, [])
	if list.size() >= Store.MAX_NOTES:
		return
	list.append(text)
	store.notes[t] = list
	sounds.play("paper")
	_marked()


func remove_note(k: int) -> void:
	if near < 0:
		return
	var t := Store.tag(layout, near)
	var list: Array = store.notes.get(t, [])
	if k < list.size():
		list.remove_at(k)
		if list.is_empty():
			store.notes.erase(t)
		_marked()


func _marked() -> void:
	room.show_layout(layout)
	_show_near()
	if not store.write():
		ui.toast("저장하지 못했어요. 저장 공간을 확인해 주세요.")


## 앞에 선 작품의 이름·가격·하트·쪽지를 펼치거나 접는다
func tell(on: bool) -> void:
	on = on and near >= 0
	room.tell(near if on else -1)
	ui.set_about(on)


func _show_near() -> void:
	var t := Store.tag(layout, near) if near >= 0 else ""
	ui.show_work(_title(near) if near >= 0 else "", near >= 0, store.hearts.has(t), store.notes.get(t, []), _price_line(near))


func _watch(delta: float) -> void:
	_looked = _looked + delta if near >= 0 else 0.0
	if _looked >= 0.7 and near in order and not seen.has(near):
		seen[near] = true
		_ending = seen.size() == order.size()
		ui.set_progress(seen.size(), order.size())
	if _ending and near < 0: # 마지막 작품에서 눈을 뗀 뒤에
		_ending = false
		var back := order.duplicate() # 방금 본 작품부터 거꾸로 하나씩
		back.reverse()
		lights.open(back, layout.frames.size(), 0.12)
		sounds.play("all")
		crowd.cheer()
		for i in order:
			room.burst(i, 6)
		ui.show_hint("작품 %d점을 모두 봤어요." % order.size())


# ── 작품 정보·가격·인스타그램 ─────────────────────────────

func open_info(i: int) -> void:
	ui.show_hint("")
	ui.card.open_work(_work_info(i).merged({"i": i}), {"name": owner_name, "instagram": owner_insta}, mine)


func open_list() -> void:
	ui.show_hint("")
	var works: Array[Dictionary] = []
	for i in order:
		works.append(_work_info(i).merged({"i": i, "no": works.size() + 1}))
	ui.card.open_list("작품 %d점" % works.size(), works, {"name": owner_name, "instagram": owner_insta}, near)


func save_info(work: Dictionary, artist: Dictionary) -> void:
	if not mine:
		return
	var id := int(layout.frames[work.i].photoId)
	store.info[Store.tag(layout, work.i)] = Store.tidy(work)
	if store.photos.has(id): # 사진 고르는 줄과 크게 보기에도 새 제목
		store.photos[id].title = work.title
		room.photos[id].title = work.title
	elif store.web.has(id):
		store.web[id].edited = true # 다음에 서버에 저장할 때 보낸다
		room.photos[id].title = work.title
	store.artist = artist
	_name_artist()
	sounds.play("paper")
	_marked()


func _name_artist() -> void:
	owner_name = store.artist.name
	owner_insta = store.artist.instagram
	room.heading = "%s 전시" % owner_name if owner_name else ""
	room.contact = owner_insta
	ui.set_title(Hall.HALLS[layout.room].label, owner_name)


func open_instagram(id: String) -> void:
	if OS.shell_open("https://www.instagram.com/%s/" % id) != OK:
		ui.show_hint("인스타그램을 열지 못했어요. @%s 를 찾아 주세요." % id)


## 돈이 오가지는 않는다 — 문의 글을 복사해 두고 작가의 인스타그램을 연다
func ask_about(work: Dictionary) -> void:
	DisplayServer.clipboard_set("안녕하세요. 전시장에서 '%s' 작품(%s)을 봤어요. 구매하고 싶어서 연락드려요." % [work.title if work.title else "무제", WorkCard.won(work.price)])
	open_instagram(owner_insta)
	ui.card.close()
	ui.show_hint("문의 글을 복사했어요. 인스타그램 메시지에 붙여 넣으세요.")


# ── 사진 찍기 ─────────────────────────────────────────────

func set_shooting(on: bool) -> void:
	if on == shooting or editing:
		return
	shooting = on
	_lens = 0.85 if on else 1.0
	path.clear()
	goal = -1
	ui.set_shooting(on)


func take_shot() -> void:
	if not shooting or ui.finder.has_meta("busy"):
		return
	ui.finder.set_meta("busy", true)
	ui.visible = false # 단추와 글자는 찍히지 않게
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	ui.visible = true
	ui.finder.remove_meta("busy")
	sounds.play("shutter")
	var r: Rect2 = get_viewport().get_final_transform() * ui.finder.frame_rect()
	img = img.get_region(Rect2i(r).intersection(Rect2i(Vector2i.ZERO, img.get_size())))
	img.convert(Image.FORMAT_RGB8)
	var folder := store.shots()
	if web: # 브라우저의 저장 자리는 좁다 — 방금 찍은 한 장만 둔다
		web.clean(folder)
	var now := Time.get_datetime_dict_from_system()
	var file := folder.path_join("전시장 %d월 %d일 %02d%02d%02d.jpg" % [now.month, now.day, now.hour, now.minute, now.second])
	var fine := DirAccess.make_dir_recursive_absolute(folder) == OK and img.save_jpg(file, 0.92) == OK
	if web:
		web.download(img, file.get_file())
	_shot = file if fine else ""
	ui.finder.developed(img, "사진을 내려받았어요." if web else "'%s' 폴더에 저장했어요." % folder.get_file() if fine else "사진을 저장하지 못했어요.", fine and mine)


func hang_shot() -> void:
	if _shot == "":
		return
	set_shooting(false)
	take_photos(PackedStringArray([_shot]))


func _axes() -> Vector3: # x 옆걸음, y 앞뒤, z 돌기
	var k := func(a: Key, b: Key) -> float: return float(Input.is_physical_key_pressed(a)) - float(Input.is_physical_key_pressed(b))
	return Vector3(k.call(KEY_D, KEY_A), clampf(k.call(KEY_W, KEY_S) + k.call(KEY_UP, KEY_DOWN), -1, 1), k.call(KEY_LEFT, KEY_RIGHT))


## 끌다 놓은 뒤 조금 더 도는 것, 들어와서 가만히 있을 때의 한 줄
func _touching(delta: float) -> void:
	if not _press.is_empty(): # 끌고 있는 빠르기를 재 둔다. 멈춘 채 놓으면 더 돌지 않는다
		_spin = lerpf(_spin, clampf(_swept / delta, -4.0, 4.0), 1.0 - exp(-delta * 18.0))
		_swept = 0.0
	elif absf(_spin) > 0.02:
		yaw += _spin * delta
		_spin *= exp(-delta * 4.5)
	if _wait < 0.0:
		return
	_wait += delta
	if not _press.is_empty() or not path.is_empty() or _axes().length() > 0.05:
		_wait = -1.0
	elif _wait > HINT_AFTER:
		_wait = -1.0
		var touch := DisplayServer.is_touchscreen_available() or get_window().size.x < get_window().size.y
		ui.show_hint(HINT_TOUCH if touch else HINT_WALK)


func _walk(delta: float) -> void:
	_touching(delta)
	var a := _axes()
	var before := pos
	var moving := a.length() > 0.05 or not path.is_empty()
	var hold: bool = Input.is_physical_key_pressed(KEY_E) or ui.held("act") or ui.held("push")
	if acts.step(delta, moving, hold):
		pass
	elif a.length() > 0.05:
		path.clear()
		goal = -1
		_seat = {}
		_spin = 0.0
		yaw += a.z * 2.3 * delta
		var dir := Vector3(a.x, 0, -a.y).rotated(Vector3.UP, yaw)
		if dir.length() > 0.05:
			pos = Hall.push_out(layout, pos + dir.limit_length(1.0) * WALK * (RUN if Input.is_physical_key_pressed(KEY_SHIFT) else 1.0) * delta)
			facing = lerp_angle(facing, atan2(-dir.x, -dir.z), 1.0 - exp(-delta * 12.0))
	elif path:
		var to := path[0] - pos
		to.y = 0
		if to.length() < 0.12:
			path.pop_front()
		else:
			var dir := to.normalized()
			var far := clampf(pos.distance_to(path[-1]) / 4.0, 1.0, 1.7) # 먼 곳은 조금 빨리 걷는다
			pos = Hall.push_out(layout, pos + dir * minf(WALK * 1.1 * far * delta, to.length()))
			var want := atan2(-dir.x, -dir.z)
			facing = lerp_angle(facing, want, 1.0 - exp(-delta * 9.0))
			if not _own_look:
				yaw = lerp_angle(yaw, want, 1.0 - exp(-delta * 2.6))
			if pos.distance_to(before) < 0.002: # 막혔다
				path.clear()
		if path.is_empty() and not _seat.is_empty():
			acts.sit(_seat)
			_seat = {}
	elif goal >= 0: # 다 와서 작품 쪽으로 돌아선다
		var away: Vector3 = pos - Hall.frame_mount(layout, layout.frames[goal]).pos
		var want := atan2(away.x, away.z)
		facing = lerp_angle(facing, want, 1.0 - exp(-delta * 7.0))
		yaw = lerp_angle(yaw, want, 1.0 - exp(-delta * 5.0))
		pitch = lerpf(pitch, 0.0, 1.0 - exp(-delta * 5.0))
		if absf(angle_difference(yaw, want)) < 0.02 and absf(pitch) < 0.02 and absf(angle_difference(facing, want)) < 0.05: # 한 번만 돌아선다 — 그다음은 보는 사람 마음대로
			goal = -1
	visitor.walk(0.0 if acts.state == "sit" else before.distance_to(pos), delta)
	var now := _front()
	if now != near:
		near = now
		_looked = 0.0
		tell(false)
		ui.set_menu(false)
		if near >= 0 and Time.get_ticks_msec() > _chat_until:
			ui.bubbles.clear()
		_show_near()
	_watch(delta)


## 마주 보고 있는 가까운 작품
func _front() -> int:
	var look := Vector3(0, 0, -1).rotated(Vector3.UP, yaw)
	var best := -1
	var best_d := REACH
	for i in layout.frames.size():
		var m := Hall.frame_mount(layout, layout.frames[i])
		var to: Vector3 = m.pos - pos
		to.y = 0
		var d := to.length()
		if d < best_d and look.dot(-m.normal) > 0.6 and to.normalized().dot(look) > 0.75:
			best = i
			best_d = d
	return best


## 작품 한 점의 정보 — 내 전시는 이 기기에 적은 것, 다른 작가는 서버의 사진 글과 판매 정보
func _work_info(i: int) -> Dictionary:
	var id := int(layout.frames[i].photoId)
	var out := Store.tidy(store.info.get(Store.tag(layout, i), {}) if mine else room.photos.get(id, {}).get("sale", {}))
	if room.photos.has(id):
		if out.title == "":
			out.title = room.photos[id].title
		if out.about == "":
			out.about = room.photos[id].get("about", "")
	return out


func _price_line(i: int) -> String:
	if i < 0:
		return ""
	var w := _work_info(i)
	return "판매됨" if w.sold else WorkCard.won(w.price)


func _title(i: int) -> String:
	var title: String = _work_info(i).title
	return title if title else "무제"


func walk_to_cell(c: Vector2i) -> bool:
	return _take_path(Hall.route(layout, pos, c))


func walk_to_frame(i: int) -> void:
	if _take_path(Hall.route_to_frame(layout, pos, i)):
		goal = i


func _take_path(p: Variant) -> bool:
	if p == null:
		return false
	acts.stop()
	_seat = {}
	_spin = 0.0
	_own_look = false
	path = p
	return true


func next_work() -> void:
	if order.is_empty():
		return
	var at := order.find(goal if goal >= 0 else near)
	walk_to_frame(order[(at + 1) % order.size()])


# ── 카메라 ─────────────────────────────────────────────────

func _follow_camera(delta: float) -> void:
	visitor.position = pos
	visitor.rotation.y = facing
	var mine_eyes := first_person or shooting
	var head := pos + Vector3(0, (EYE if mine_eyes else AIM) - 0.42 * visitor.seated(), 0)
	var pushing := acts.state == "push" or acts.state == "reach"
	var around: Dictionary = acts.open if acts.state == "push" else layout
	if not pushing:
		_around = lerp_angle(_around, 0.0, 1.0 - exp(-delta * 3.0))
	else: # 미는 모습이 보이게 넓은 쪽으로 돌아간다
		var wide := func(a: float) -> float: return Hall.clear_run(around, pos, Vector3(0, 0, 1).rotated(Vector3.UP, yaw + a), CHASE_FAR)
		var way := signf(_around) if absf(_around) > 0.1 else (1.0 if wide.call(0.95) >= wide.call(-0.95) else -1.0)
		_around = lerp_angle(_around, 0.95 * way, 1.0 - exp(-delta * 2.6))
	var yaw_ := yaw + (0.0 if mine_eyes else _around)
	var back := Vector3(0, 0, 1).rotated(Vector3.UP, yaw_)
	var k := 1.0 - exp(-delta * 7.0)
	var view := get_viewport().get_visible_rect().size
	var tall := view.x < view.y
	camera.fov = (72.0 if tall else 62.0) * _lens
	if mine_eyes:
		_run = lerpf(_run, 0.0, k)
	elif _gaze or _eyes: # 작품 앞에 서면 내 모습도 비키고 사진만 본다
		_run = lerpf(_run, minf(0.7, Hall.clear_run(around, pos, back, 0.7)) if tall else 0.0, 1.0 - exp(-delta * 4.0))
	else:
		var want := Hall.clear_run(around, pos, back, CHASE_NEAR if near >= 0 and goal >= 0 else CHASE_FAR)
		_run = minf(lerpf(_run, want, k), want) # 벽에는 바로 붙고, 멀어질 땐 천천히
	if not _cam_ready:
		_run = 0.0 if mine_eyes else Hall.clear_run(around, pos, back, CHASE_FAR)
		_cam_ready = true
	_side = lerpf(_side, 0.0 if pushing or _gaze or _eyes else 0.35 if tall else 1.55 if near >= 0 and goal >= 0 else 0.5, 1.0 - exp(-delta * 4.0))
	# 고른 작품으로 다가갈 때만 어깨 너머로 비킨다. 직접 걸을 때 비키면 가는 쪽과 화면 가운데가 어긋난다
	var side := Vector3(1, 0, 0).rotated(Vector3.UP, yaw_)
	side *= Hall.clear_run(around, pos + back * _run, side, _side * smoothstep(0.4, 1.6, _run)) # 옆 벽을 뚫고 나가지 않게
	var at := head + back * _run + side + Vector3(0, 0.16 * _run - pitch * _run * 0.8, 0)
	at.y = clampf(at.y, 0.4, 3.3)
	var fixed := Hall.push_out(around, at, 0.14)
	camera.position = fixed
	# 작품이 화면 가운데로 오게, 비켜선 만큼 고개를 돌린다
	var turn := atan2(maxf(_side - 0.5, 0.0), _run + 2.2) * smoothstep(0.4, 1.6, _run)
	camera.rotation = Vector3(pitch - 0.05 * smoothstep(0.0, 2.0, _run), yaw_ + turn, 0)
	visitor.visible = _run > 0.75


func _orbit_camera(delta: float) -> void:
	var hall: Dictionary = Hall.HALLS[layout.room]
	var mid := Vector3(hall.w, 0, hall.h) * Hall.CELL / 2.0
	_orbit.at = mid
	var a := get_viewport().get_visible_rect().size.aspect()
	var side_on := absf(sin(_orbit.yaw))
	var wide: float = lerpf(hall.w, hall.h, side_on) / hall.w
	var fit := maxf(1.0, 1.45 / a * wide)
	var b := Basis.from_euler(Vector3(_orbit.pitch, _orbit.yaw, 0))
	var target := Transform3D(b, mid + b.z * _orbit.dist * fit)
	camera.transform = camera.transform.interpolate_with(target, 1.0 - exp(-delta * 9.0))
	visitor.position = pos
	visitor.visible = true


# ── 손·마우스·키보드 ──────────────────────────────────────

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo:
		_key(e)
	elif e is InputEventMouseButton:
		if e.button_index == MOUSE_BUTTON_LEFT:
			_point(-1, e.position, e.pressed)
		elif e.pressed and e.button_index in [MOUSE_BUTTON_WHEEL_UP, MOUSE_BUTTON_WHEEL_DOWN]:
			_zoom(0.92 if e.button_index == MOUSE_BUTTON_WHEEL_UP else 1.09)
	elif e is InputEventMouseMotion:
		_mouse = e.position
		if _press.has(-1):
			_move(-1, e.position, e.relative)
	elif e is InputEventScreenTouch:
		_point(e.index, e.position, e.pressed)
	elif e is InputEventScreenDrag:
		_move(e.index, e.position, e.relative)


func _key(e: InputEventKey) -> void:
	if ui.photo_open():
		if e.keycode in [KEY_ESCAPE, KEY_ENTER, KEY_SPACE]:
			ui.close_photo()
		elif e.physical_keycode == KEY_I:
			ui.name_photo()
		return
	if ui.halls_open():
		if e.keycode == KEY_ESCAPE:
			ui.close_halls()
		return
	if ui.note_open():
		if e.keycode == KEY_ESCAPE:
			ui.close_note()
		return
	for panel: SidePanel in [ui.card, ui.account, ui.effects]:
		if panel.visible:
			if e.keycode == KEY_ESCAPE:
				panel.close()
			return
	if shooting:
		match e.physical_keycode:
			KEY_ENTER, KEY_SPACE: take_shot()
			KEY_ESCAPE, KEY_C: set_shooting(false)
		return
	match e.physical_keycode:
		KEY_ENTER, KEY_SPACE:
			if near >= 0 and not editing:
				open_photo(near)
		KEY_N:
			if not editing:
				next_work()
		KEY_E:
			if not editing:
				if near >= 0 and _act.is_empty():
					push_wall()
				else:
					do_act()
		KEY_H: _on_ui("heart")
		KEY_I: _on_ui("info" if ui.about else "about") # 한 번은 이름과 가격, 한 번 더는 자세히
		KEY_TAB: _on_ui("menu")
		KEY_P: _on_ui("list")
		KEY_L: _on_ui("light")
		KEY_F: _on_ui("effects")
		KEY_C: _on_ui("shoot")
		KEY_V: _on_ui("view")
		KEY_B: _on_ui("edit")
		KEY_M: _on_ui("sound")
		KEY_ESCAPE:
			if editing:
				_on_ui("edit")
			elif ui.menu:
				ui.set_menu(false)
			else:
				tell(false)
		KEY_R: _on_ui("rotate")
		KEY_DELETE, KEY_BACKSPACE: _on_ui("remove")
		KEY_Z:
			if e.is_command_or_control_pressed():
				_on_ui("undo")
	if editing and _picked_part >= 0:
		var d: Variant = {KEY_LEFT: Vector2i(-1, 0), KEY_RIGHT: Vector2i(1, 0), KEY_UP: Vector2i(0, -1), KEY_DOWN: Vector2i(0, 1)}.get(e.physical_keycode)
		if d != null:
			_apply(Hall.move_partition(layout, _picked_part, d))


func _point(id: int, at: Vector2, down: bool) -> void:
	if down:
		_press[id] = {"at": at, "now": at, "moved": false}
		_swept = 0.0
		_spin = 0.0
		if editing and _press.size() == 1:
			var hit := _hit(at)
			if hit.has("part"):
				_drag = hit.part
				_drag_start = layout
				var g: Variant = _ground(at)
				var c := Hall.cell_of(layout.partitions[_drag])
				_drag_from = Vector2(g.x, g.z) / Hall.CELL - Vector2(c) if g != null else Vector2.ZERO
				_pick(_drag, -1)
		return
	if not _press.has(id):
		return
	var p: Dictionary = _press[id]
	_press.erase(id)
	_pinch = 0.0
	if absf(_spin) < 1.2: # 천천히 돌리다 놓으면 놓은 자리에서 멈춘다
		_spin = 0.0
	if _drag >= 0:
		if layout != _drag_start:
			_undo.append(_drag_start)
			_edit_ui()
			_save()
		_drag = -1
		if p.moved:
			return
	if editing:
		if not p.moved:
			_tap(at)
		return
	if not p.moved and _press.is_empty():
		_tap(at, id >= 0)


func _move(id: int, at: Vector2, rel: Vector2) -> void:
	if not _press.has(id):
		return
	var p: Dictionary = _press[id]
	p.now = at
	if not p.moved and p.at.distance_to(at) < (14.0 if id >= 0 else 7.0):
		return
	p.moved = true
	if _press.size() == 2:
		var ps := _press.values()
		var d: float = ps[0].now.distance_to(ps[1].now)
		if _pinch > 0.0:
			_zoom(_pinch / maxf(d, 1.0))
		_pinch = d
		return
	if _drag >= 0:
		var g: Variant = _ground(at)
		if g != null:
			var want := Vector2(g.x, g.z) / Hall.CELL - _drag_from
			var r := Hall.slide_partition(layout, _drag, Vector2i(want.round()))
			if r.has("layout"):
				if r.layout != layout and Time.get_ticks_msec() - _slid > 260:
					_slid = Time.get_ticks_msec()
					sounds.slide()
				store.carry(layout, r.layout)
				layout = r.layout
				room.show_layout(layout, true)
				ui.show_hint("")
			elif r.error:
				ui.show_hint(r.error)
		return
	if editing:
		_orbit.yaw -= rel.x * 0.006
		_orbit.pitch = clampf(_orbit.pitch - rel.y * 0.005, -1.5, -0.55)
	elif not ui.photo_open():
		if path.is_empty(): # 끌기 시작하면 작품에서 바로 놓아 준다
			goal = -1
		_own_look = true
		var view := get_viewport().get_visible_rect().size
		var per := TURN / view.x if view.x < view.y else TURN_WIDE / view.x
		var by := rel.x * per
		yaw += by
		pitch = clampf(pitch + rel.y * per * 0.6, -0.65, 0.55)
		_swept += by


func _zoom(k: float) -> void:
	if editing:
		_orbit.dist = clampf(_orbit.dist * k, 10.0, 46.0)
	else:
		_lens = clampf(_lens * k, 0.45, 1.08)


func _tap(at: Vector2, finger := false) -> void:
	if shooting:
		return
	ui.set_menu(false)
	var hit := _hit(at)
	if finger and hit.has("wall"): # 손가락은 굵다 — 작품 바로 옆을 눌러도 그 작품으로 본다
		hit = _by_frame(at, hit)
	if editing:
		if hit.has("frame"):
			_pick(-1, hit.frame)
		elif hit.has("part"):
			_pick(hit.part, -1)
		elif hit.has("wall"):
			if _apply(Hall.hang(layout, hit.wall, hit.face)):
				_pick(-1, layout.frames.size() - 1)
		else:
			_pick(-1, -1)
		return
	if hit.has("frame"):
		if hit.frame == near and _standing(near):
			open_photo(near)
		else:
			walk_to_frame(hit.frame)
	elif hit.has("person"):
		talk_to(hit.person)
	elif hit.has("bench"):
		_sit_on(hit.bench)
	elif hit.has("wall") and Hall.on_sign(layout, hit.wall, hit.face): # 입구 글자
		open_list()
	elif hit.has("floor") or hit.has("wall"): # 벽을 누르면 그 벽 앞으로
		goal = -1
		if not walk_to_cell(hit.floor if hit.has("floor") else hit.wall + Hall.DIR[hit.face]):
			ui.show_hint("그쪽으로는 갈 수 없어요.")


func _by_frame(at: Vector2, hit: Dictionary) -> Dictionary:
	var best := 56.0
	var out := hit
	for i in layout.frames.size():
		var f: Dictionary = layout.frames[i]
		var m := Hall.frame_mount(layout, f)
		var n: Vector3 = m.normal
		var there := Vector3(m.pos.x, Room.HANG_Y, m.pos.z)
		if n.angle_to(Vector3(Hall.DIR[hit.face].x, 0, Hall.DIR[hit.face].y)) > 0.1 or camera.is_position_behind(there):
			continue
		if absf((m.pos - Hall.center(hit.wall)).dot(n)) > Hall.CELL: # 다른 벽에 걸린 작품
			continue
		var d := camera.unproject_position(there).distance_to(at)
		if d < best:
			best = d
			out = {"frame": i}
	return out


## 누른 의자의 빈 자리로 걸어가 앉는다
func _sit_on(b: Dictionary) -> void:
	var best := {}
	for slot in 2:
		var s := Hall.seat(layout, b, slot)
		if not crowd.sits(s.pos) and (best.is_empty() or s.side.distance_to(pos) < best.side.distance_to(pos)):
			best = s
	if best.is_empty():
		ui.show_hint("자리가 다 찼어요.")
		return
	acts.stop()
	var way: Variant = Hall.route(layout, pos, Hall.to_cell(best.side))
	if way == null:
		return
	goal = -1
	path = way
	path.append(best.side)
	_seat = best


func _standing(i: int) -> bool:
	return pos.distance_to(Hall.frame_mount(layout, layout.frames[i]).pos) < REACH


# ── 화면에서 누른 곳 ──────────────────────────────────────

func _ground(at: Vector2) -> Variant:
	return Plane(Vector3.UP, 0).intersects_ray(camera.project_ray_origin(at), camera.project_ray_normal(at))


## 누른 곳에서 처음 닿는 것 — {frame} {part} {wall, face} {floor} {person} {bench}
func _hit(at: Vector2) -> Dictionary:
	var o := camera.project_ray_origin(at)
	var d := camera.project_ray_normal(at)
	var hall: Dictionary = Hall.HALLS[layout.room]
	var base := Hall.walls(layout.room)
	var high := 2.5 if editing else Hall.WALL_H
	var best := INF
	var out := {}
	var g: Variant = Plane(Vector3.UP, 0).intersects_ray(o, d)
	if g != null:
		var c := Hall.to_cell(g)
		if c.x >= 0 and c.y >= 0 and c.x < hall.w and c.y < hall.h and not solids.has(c):
			best = o.distance_to(g)
			out = {"floor": c}
		elif Hall.partition_at(layout, c) >= 0:
			best = o.distance_to(g)
	for i in layout.partitions.size():
		var r := Hall.part_rect(layout.partitions[i])
		var hit: Variant = AABB(Vector3(r.position.x, 0, r.position.y), Vector3(r.size.x, Hall.PART_H, r.size.y)).intersects_ray(o, d)
		if hit != null and o.distance_to(hit) < best:
			best = o.distance_to(hit)
			out = {"part": i}
	if not editing:
		for b in Hall.benches(layout):
			var r := Hall.bench_rect(b)
			var hit: Variant = AABB(Vector3(r.position.x, 0, r.position.y), Vector3(r.size.x, 0.46, r.size.y)).intersects_ray(o, d)
			if hit != null and o.distance_to(hit) < best:
				best = o.distance_to(hit)
				out = {"bench": b}
		for p in crowd.people:
			if p.at < 0 or not p.body.visible:
				continue
			var hit: Variant = AABB(p.pos + Vector3(-0.27, 0, -0.27), Vector3(0.54, 1.74, 0.54)).intersects_ray(o, d)
			if hit != null and o.distance_to(hit) < best:
				best = o.distance_to(hit)
				out = {"person": p}
	# 기본 벽 — 앞면(바닥 쪽)만. 위에서 볼 때 등진 벽은 비쳐 보이므로 닿지 않는다
	for c: Vector2i in base:
		for f in Hall.FACES:
			var n2: Vector2i = Hall.DIR[f]
			var front := c + n2
			if front.x < 0 or front.y < 0 or front.x >= hall.w or front.y >= hall.h or base.has(front):
				continue
			var n := Vector3(n2.x, 0, n2.y)
			if d.dot(n) >= 0.0:
				continue
			var mid := Hall.center(c) + n * Hall.CELL / 2.0
			var hit: Variant = Plane(n, mid).intersects_ray(o, d)
			if hit == null or hit.y < 0.0 or hit.y > high or absf((hit - mid).dot(Vector3(n.z, 0, -n.x))) > Hall.CELL / 2.0:
				continue
			if o.distance_to(hit) < best:
				best = o.distance_to(hit)
				out = {"wall": c, "face": f}
	for i in layout.frames.size():
		var m := Hall.frame_mount(layout, layout.frames[i])
		var n: Vector3 = m.normal
		if d.dot(n) >= 0.0:
			continue
		var hit: Variant = Plane(n, m.pos + n * 0.03).intersects_ray(o, d)
		if hit == null:
			continue
		var s := room.frame_size(i) / 2.0 + Vector2.ONE * 0.06
		if absf(hit.y - Room.HANG_Y) < s.y and absf((hit - m.pos).dot(Vector3(n.z, 0, -n.x))) < s.x and o.distance_to(hit) < best + 0.05:
			best = o.distance_to(hit)
			out = {"frame": i}
	return out


# ── 가벽·액자 고치기 ──────────────────────────────────────

func _apply(r: Dictionary) -> bool:
	if r.has("error"):
		if r.error:
			ui.show_hint(r.error)
		return false
	if r.layout.partitions != layout.partitions:
		sounds.slide()
	store.carry(layout, r.layout)
	_undo.append(layout)
	if _undo.size() > 30:
		_undo.pop_front()
	layout = r.layout
	room.show_layout(layout, true)
	ui.show_hint("")
	_edit_ui()
	_save()
	return true


func _pick(part: int, frame: int) -> void:
	_picked_part = part
	_picked_frame = frame
	room.select_part(part)
	_edit_ui()


func _edit_ui() -> void:
	var limit: int = Hall.HALLS[layout.room].partitions
	ui.set_edit(editing, _picked_part >= 0, _picked_frame >= 0, limit - layout.partitions.size(), not _undo.is_empty())


func set_editing(on: bool) -> void:
	if on == editing:
		return
	set_shooting(false)
	acts.stop()
	editing = on
	tell(false)
	ui.set_menu(false)
	room.overview = on
	room.hover(-1)
	_hover = -1
	ui.bubbles.clear()
	_env.background_color = Color(0.80, 0.80, 0.79) if on else Color(0.045, 0.045, 0.05)
	_press.clear()
	_drag = -1
	path.clear()
	goal = -1
	crowd.visible = not on
	_pick(-1, -1)
	if on:
		var view := get_viewport().get_visible_rect().size
		_orbit.yaw = 0.0 if view.x > view.y else PI / 2.0 # 세로 화면에는 전시장도 세로로
		_orbit.pitch = -1.02
		_orbit.dist = 25.0
		ui.show_hint(HINT_EDIT)
	else:
		_refresh()
		if solids.has(Hall.to_cell(pos)): # 서 있던 자리에 가벽이 왔다
			pos = Hall.center(Hall.cell_of(layout.spawn))
		pos = Hall.push_out(layout, pos)
		crowd.settle(layout)
		_cam_ready = false
		ui.show_hint("")
		ui.map.show_plan(layout)
		seen = {}
		_ending = false
		ui.set_progress(0, order.size())
	ui.show_work("", false)
	ui.show_act("", false)


func _keep_effects() -> void:
	store.effects = effects.on
	store.write()
	ui.effects.open(effects.on)


func _on_ui(what: String) -> void:
	match what:
		"edit": set_editing(not editing)
		"next": next_work()
		"act": do_act()
		"push": push_wall()
		"menu":
			if not editing:
				tell(false)
				ui.set_menu(not ui.menu)
		"about":
			tell(not ui.about)
		"info":
			if near >= 0 and not editing:
				open_info(near)
		"list":
			if not editing:
				open_list()
		"heart":
			if not editing:
				toggle_heart()
		"note":
			if near >= 0 and mine:
				ui.open_note(_title(near), store.notes.get(Store.tag(layout, near), []))
		"light":
			if not editing:
				lights.mood = (lights.mood + 1) % Lights.MOODS.size()
				store.mood = lights.mood
				store.write()
				ui.set_mood(lights.mood)
				sounds.play("lamp", 0.8)
				ui.show_hint("조명: " + Lights.MOODS[lights.mood].name)
		"effects":
			if not editing:
				ui.effects.open(effects.on)
		"shoot": set_shooting(not shooting)
		"open":
			if near >= 0:
				open_photo(near)
		"view":
			if not editing:
				first_person = not first_person
				ui.set_view(first_person)
		"undo":
			if editing and _undo:
				var back: Dictionary = _undo.pop_back()
				store.carry(layout, back)
				layout = back
				room.show_layout(layout, true)
				_pick(-1, -1)
				_save()
		"halls":
			if mine:
				var both: Array[Dictionary] = []
				for r: String in Hall.HALLS:
					both.append(layout if r == layout.room else store.layout_of(r))
				ui.open_halls(both, layout.room)
		"sound":
			sounds.muted = not sounds.muted
			store.muted = sounds.muted
			ui.set_muted(sounds.muted)
			store.write()
		"import":
			if web:
				web.pick()
			elif mine:
				_files.popup_centered_ratio(0.8)
		"floor":
			if editing:
				var next := layout.duplicate(true)
				next.theme = Hall.THEMES[(Hall.THEMES.find(layout.theme) + 1) % Hall.THEMES.size()]
				_apply({"layout": next})
				ui.show_hint(FLOOR_NAMES[next.theme])
		"add":
			if editing:
				_add_partition()
		"rotate":
			if editing and _picked_part >= 0:
				_apply(Hall.rotate_partition(layout, _picked_part))
		"hang":
			if editing and _picked_part >= 0:
				_hang_on_partition()
		"remove":
			if editing and _picked_part >= 0:
				if _apply(Hall.remove_partition(layout, _picked_part)):
					_pick(-1, -1)
			elif editing and _picked_frame >= 0:
				if _apply(Hall.remove_frame(layout, _picked_frame)):
					_pick(-1, -1)
		"photo":
			if editing and _picked_frame >= 0:
				_choose_photo()
		"shelf": _more_photos()
		"leave": web.leave()
		"account":
			if mine:
				cloud.open()


## 화면 가운데에서 가까운 빈 자리에 새 가벽
func _add_partition() -> void:
	var from := Hall.cell_of(layout.spawn)
	var g: Variant = _ground(get_viewport().get_visible_rect().size / 2.0)
	if g != null:
		from = Hall.to_cell(g)
	var last := {"error": "가벽을 놓을 자리가 없어요."}
	for reach in range(0, 9):
		for dy in range(-reach, reach + 1):
			for dx in range(-reach, reach + 1):
				if maxi(absi(dx), absi(dy)) != reach:
					continue
				var c := from + Vector2i(dx, dy)
				if solids.has(c) or Hall.partition_at(layout, c) >= 0:
					continue
				last = Hall.add_partition(layout, c)
				if last.has("layout"):
					_apply(last)
					_pick(layout.partitions.size() - 1, -1)
					return
	_apply(last)


## 고른 가벽의 보이는 쪽 면에 액자를 건다. 자리가 없으면 뒷면에
func _hang_on_partition() -> void:
	var p: Dictionary = layout.partitions[_picked_part]
	var faces := ["down", "up"] if p.dir == "h" else ["right", "left"]
	var r := {}
	for face: String in faces:
		for c in Hall.part_cells(p):
			r = Hall.hang(layout, c, face)
			if r.has("layout"):
				_apply(r)
				_pick(-1, layout.frames.size() - 1)
				return
	_apply(r)


func _on_photo_chosen(id: int) -> void:
	if _picked_frame < 0:
		return
	if mine and id > 0:
		cloud.pick(id)
	var next := layout.duplicate(true)
	next.frames[_picked_frame].photoId = id
	_apply({"layout": next})


func open_photo(i: int) -> void:
	var id := int(layout.frames[i].photoId)
	ui.open_photo(room.texture_of(i), _title(i), owner_name)
	if not room.photos.has(id):
		return
	var url: String = room.photos[id].image
	if _full.has(url):
		ui.swap_photo(_full[url])
		return
	ui.photo_busy(true)
	_load_picture(url, func(tex: Texture2D) -> void:
		ui.photo_busy(false)
		if tex:
			_full[url] = tex
			ui.swap_photo(tex))
