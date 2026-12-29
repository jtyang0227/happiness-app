extends Node2D
## 벽 하나짜리 인터랙티브 전시. 작품은 열세 점(scripts/piece.gd의 KINDS)이고 관람 방식은 같다. 잠든 벽이 사람을 보면 깨어나고(깨우기), 손으로 헤치면 다음 사진이 나오고(헤치기),
## 가만히 서면 사진만 또렷해진다(멈추기).

const CONFIG := "user://wall.json"
const TURNS := 3             ## 차례로 걸기: 사진이 이만큼 넘어가면 다음 작품
const KEYS := [KEY_1, KEY_2, KEY_3, KEY_4, KEY_5, KEY_6, KEY_7, KEY_8, KEY_9, KEY_0, KEY_MINUS, KEY_EQUAL, KEY_BRACKETLEFT] ## 작품 바꿔 걸기, KINDS 차례

var hands := Hands.new()
var mood := Mood.new()
var photos := Photos.new()
var tuio := Tuio.new()
var visits := Visits.new()
var field: Piece
var sound := Sound.new()
var eye := Eye.new()
var panel := Desk.new()
var set_ := {"volume": 0.7, "camera": false, "tuio": false, "tuio_port": 3333, "tuio_from": "127.0.0.1", "mirror": true, "tuio_flip": false,
	"gain": 1.0, "bloom": true, "edge": true, "piece": "sand", "tour": false, "folder": "", "files": []}
var _marks := Node2D.new()
var _seen_mark := false
var _config := CONFIG
var _task := -1
var _loaded := {}
var _slot := 0
var _shown := [{}, {}]
var _first := true
var _eye_people := {}
var _idle_pointer := 0.0
var _dialog: FileDialog
var _steady := false      ## 알갱이 수를 고정한다
var _slow := 0.0
var _wanted := ""           ## 바꿔 걸 작품. 다음 사진이 준비되면 건다
var _turns := 0
var _spreading := false


func _ready() -> void:
	get_window().title = "해피니스 벽 (H 운영 메뉴, F 전체 화면)"
	get_window().min_size = Vector2i(480, 320)
	var args := {}
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else ""
	if args.has("save"):
		_config = args.save
		visits.path = (args.save as String).get_base_dir().path_join("visits.csv")
	_restore()
	if args.has("piece") and args.piece in Piece.KINDS:
		set_.piece = args.piece
	field = Piece.make(set_.piece)
	if args.has("rows"):
		field.rows = clampi(int(args.rows), 60, 720)
		_steady = true
	if args.has("photos"):
		set_.folder = args.photos
	field.lead(mood)
	add_child(field)
	add_child(_marks)
	_marks.draw.connect(_draw_marks)
	add_child(sound)
	add_child(eye)
	add_child(panel)
	sound.volume = set_.volume
	panel.set_volume(set_.volume)
	_light()
	sound.piece(set_.piece)
	eye.mirror = set_.mirror
	panel.pressed.connect(_do)
	panel.volume_changed.connect(func(v: float) -> void:
		set_.volume = v
		sound.volume = v
		_store())
	mood.turned.connect(func() -> void:
		visits.turned()
		_turns += 1
		sound.open()
		_ask_next())
	mood.calmed.connect(func() -> void:
		visits.calmed()
		sound.calm())
	mood.stirred.connect(sound.wake)
	get_window().files_dropped.connect(_dropped)
	get_viewport().size_changed.connect(_fit)
	_fit()
	_open_photos()
	if set_.camera:
		eye.start()
	if set_.tuio:
		_listen()
	if args.has("full"):
		get_window().mode = Window.MODE_FULLSCREEN
	_show_state()


func _fit() -> void:
	var size := get_viewport_rect().size
	if size.x < 8 or size.y < 8:
		return
	_place(size)
	mood.aspect = field.aspect
	hands.aspect = field.aspect
	photos.side = clampi(int(maxf(size.x, size.y) * get_window().content_scale_factor), 1920, 3840)
	for slot in 2:
		if _shown[slot].has("img"):
			_hang(slot, _shown[slot])


func _place(size: Vector2) -> void:
	if field.place(size, mood):
		_shown.reverse()
		_slot = 1 - _slot


func _process(delta: float) -> void:
	var dt := minf(delta, 1.0 / 30.0) # 잠깐 멈췄다 돌아와도 알갱이가 튀지 않게
	_collect_photo()
	_change_piece()
	_read_sensors(delta)
	hands.tick(dt)
	var list := hands.list()
	var seen := _people()
	mood.idle_seconds = photos.idle_seconds
	mood.tick(dt, list, seen)
	field.tick(dt, list, mood)
	var awake := mood.people[0].y if mood.present() else 0.0
	sound.pluck(field.notes)
	sound.tick(dt, mood.energy, awake, list[0].pos.x / field.aspect if not list.is_empty() else 0.5, mood.calm)
	if mood.front.z >= 0.0 and not _spreading:
		sound.begin()
	_spreading = mood.front.z >= 0.0
	visits.tick(delta, mood.present(), mood.energy > 0.12)
	_pointer(delta)
	_keep_up(delta)
	if _seen_mark:
		_marks.queue_redraw()
	if panel.visible and Engine.get_process_frames() % 20 == 0:
		_show_state()


# --- 관객 -----------------------------------------------------------------

func _unhandled_input(e: InputEvent) -> void:
	var size := get_viewport_rect().size
	if e is InputEventMouseMotion:
		_idle_pointer = 0.0
		if not panel.visible:
			hands.put("mouse", e.position / size)
	elif e is InputEventScreenTouch:
		if e.pressed and not panel.visible:
			hands.put("touch%d" % e.index, e.position / size)
		else:
			hands.lift("touch%d" % e.index)
	elif e is InputEventScreenDrag:
		if not panel.visible:
			hands.put("touch%d" % e.index, e.position / size)
	elif e is InputEventKey and e.pressed and not e.echo:
		match e.physical_keycode:
			KEY_H: _do("menu")
			KEY_F: _do("full")
			KEY_D: _do("marks")
			KEY_SPACE: _do("next")
			_ when e.physical_keycode in KEYS:
				_do(Piece.KINDS[KEYS.find(e.physical_keycode)])
			KEY_ESCAPE:
				if panel.visible:
					_do("menu")
				elif get_window().mode == Window.MODE_FULLSCREEN:
					_do("full")


func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_MOUSE_EXIT:
		hands.lift("mouse")
	elif what == NOTIFICATION_WM_CLOSE_REQUEST:
		visits.close()


func _exit_tree() -> void:
	visits.close()
	if _task >= 0:
		WorkerThreadPool.wait_for_task_completion(_task)


func _read_sensors(dt: float) -> void:
	tuio.poll(dt)
	if tuio.is_open():
		var ids := []
		for id: int in tuio.hands:
			var uv: Vector2 = tuio.hands[id]
			if set_.tuio_flip:
				uv.x = 1.0 - uv.x
			ids.append("wall%d" % id)
			hands.put(ids[-1], uv, 0.10)
		hands.keep("wall", ids)
	if eye.is_on() and eye.fresh:
		var i := 0
		for f in eye.flows:
			hands.shove("eye%d" % i, f.uv, f.vel, 0.15)
			i += 1
		if not eye.flows.is_empty():
			_eye_people = {"id": "eye", "x": eye.flows[0].uv.x * field.aspect, "near": 1.0, "left": 12.0}
	if not _eye_people.is_empty():
		_eye_people.left -= dt
		if _eye_people.left <= 0.0:
			_eye_people = {}


func _people() -> Array:
	var out := []
	for id: int in tuio.people:
		var x: float = tuio.people[id].x
		out.append({"id": "person%d" % id, "x": (1.0 - x if set_.tuio_flip else x) * field.aspect, "near": tuio.people[id].near})
	if not _eye_people.is_empty():
		out.append(_eye_people)
	return out


func _listen() -> void:
	if not tuio.open(set_.tuio_port, set_.tuio_from):
		push_warning("신호 받는 자리(%d)를 다른 프로그램이 쓰고 있다" % set_.tuio_port)


## 5초 내내 초당 45장이 안 나오면 알갱이를 줄인다. 한번 줄이면 켜져 있는 동안은 그대로 둔다
func _keep_up(dt: float) -> void:
	if _steady or not get_window().has_focus():
		return
	_slow = _slow + dt if Engine.get_frames_per_second() < 45.0 and Engine.get_process_frames() > 300 else 0.0
	# 촘촘함을 바꾸면 그림을 처음부터 다시 놓는다. 넘어가는 중이나 만지는 중이면 티가 나니 고요해지기를 기다린다
	if _slow > 5.0 and mood.front.z < 0.0 and (mood.calm >= 1.0 or _slow > 20.0):
		_slow = -5.0
		var at := field.steps.find(field.rows)
		if at >= 0 and at < field.steps.size() - 1:
			field.rows = field.steps[at + 1]
			_place(field.wall)
		else:
			_steady = true


func _pointer(dt: float) -> void:
	_idle_pointer += dt
	var hide := not panel.visible and (get_window().mode == Window.MODE_FULLSCREEN or _idle_pointer > 2.0)
	var mode := Input.MOUSE_MODE_HIDDEN if hide else Input.MOUSE_MODE_VISIBLE
	if Input.mouse_mode != mode:
		Input.mouse_mode = mode


# --- 사진 -----------------------------------------------------------------

func _open_photos() -> void:
	var beside := OS.get_executable_path().get_base_dir().path_join("photos")
	var files: Array = set_.files
	if files.is_empty() or photos.use_files(files) == 0:
		if set_.folder == "" or photos.use_folder(set_.folder) == 0:
			if OS.has_feature("editor") or not DirAccess.dir_exists_absolute(beside) or photos.use_folder(beside) == 0:
				photos.use_base()
	_ask_next()


## 지금 안 보이는 칸에 다음 사진을 읽어 둔다. 큰 사진도 화면이 멈추지 않게 따로 읽는다
func _ask_next() -> void:
	mood.ready = false
	if _task >= 0:
		WorkerThreadPool.wait_for_task_completion(_task)
		_task = -1
	_slot = int(mood.goal)
	var item := photos.next()
	if item.is_empty():
		return
	var most := photos.side
	var box := {}
	_loaded = box
	_task = WorkerThreadPool.add_task(func() -> void:
		box["img"] = Photos.load_image(item.path, most)
		box["item"] = item)


func _collect_photo() -> void:
	if _task < 0 or not WorkerThreadPool.is_task_completed(_task):
		return
	WorkerThreadPool.wait_for_task_completion(_task)
	_task = -1
	if _loaded.img == null: # 읽지 못한 사진은 묶음에서 빼고 다음 것으로
		push_warning("사진을 읽지 못했다: " + _loaded.item.path)
		photos.items.erase(_loaded.item)
		photos.at -= 1
		if photos.items.is_empty():
			photos.use_base()
		_ask_next()
		return
	_hang(_slot, _loaded)
	mood.ready = true
	if _first: # 켜자마자 첫 사진을 띄운다
		_first = false
		mood.spread(Vector2(field.aspect * 0.5, 0.5))


func _hang(slot: int, box: Dictionary) -> void:
	_shown[slot] = box
	var img: Image = box.img
	field.put(slot, img, Photos.place(Vector2(img.get_size()), field.wall, box.item.fit, box.item.focus))


func _dropped(paths: PackedStringArray) -> void:
	if paths.size() == 1 and DirAccess.dir_exists_absolute(paths[0]):
		_take(paths[0], [])
	else:
		_take("", Array(paths))


func _take(folder: String, files: Array) -> void:
	var n := photos.use_folder(folder) if folder != "" else photos.use_files(files)
	if n == 0:
		panel.note("photos", "읽을 수 있는 사진이 없어요. JPG, PNG, WEBP만 돼요.")
		return
	set_.folder = folder
	set_.files = files.filter(Photos.is_photo)
	_store()
	_replace()


## 새 묶음의 첫 사진으로 바로 넘어간다
func _replace() -> void:
	mood.front.z = -1.0
	_first = true
	_ask_next()
	_show_state()


# --- 작품 -----------------------------------------------------------------

func _light() -> void:
	field.gain = set_.gain
	field.glow(set_.bloom, set_.edge)


## 다른 작품으로 바꿔 건다. 멈춘 사진은 어느 작품이나 같으므로, 차례로 걸 때는 사진이 또렷한 동안에만 바꾼다
func _change_piece() -> void:
	if set_.tour and _turns >= TURNS and mood.calm >= 1.0 and _wanted == "":
		_wanted = Piece.KINDS[(Piece.KINDS.find(set_.piece) + 1) % Piece.KINDS.size()]
		set_.piece = _wanted
		_turns = 0
	if _wanted == "" or not mood.ready or mood.front.z >= 0.0:
		return
	var old := field
	field = Piece.make(_wanted)
	if _steady and field.steps.has(old.rows):
		field.rows = old.rows
	_wanted = ""
	add_child(field)
	move_child(field, old.get_index())
	old.queue_free()
	field.lead(mood)
	_light()
	sound.piece(set_.piece)
	field.take(old)
	_place(get_viewport_rect().size)


# --- 운영 -----------------------------------------------------------------

func _do(what: String) -> void:
	match what:
		"menu":
			panel.toggle()
			hands.lift("mouse")
		"full":
			var w := get_window()
			w.mode = Window.MODE_WINDOWED if w.mode == Window.MODE_FULLSCREEN else Window.MODE_FULLSCREEN
		"marks":
			_seen_mark = not _seen_mark
			_marks.queue_redraw()
		"next": mood.spread(Vector2(randf_range(0.3, 0.7) * field.aspect, randf_range(0.3, 0.7)))
		"files", "folder": _choose(what == "folder")
		"base":
			set_.folder = ""
			set_.files = []
			photos.use_base()
			_store()
			_replace()
		"camera":
			set_.camera = not set_.camera
			if set_.camera:
				eye.start()
			else:
				eye.stop()
			_store()
		"tuio":
			set_.tuio = not set_.tuio
			if set_.tuio:
				_listen()
			else:
				tuio.close()
				hands.keep("wall", [])
			_store()
		"mirror":
			set_.mirror = not set_.mirror
			eye.mirror = set_.mirror
			_store()
		"tuio_flip":
			set_.tuio_flip = not set_.tuio_flip
			_store()
		"bloom", "edge":
			set_[what] = not set_[what]
			_light()
			_store()
		_ when what in Piece.KINDS:
			set_.piece = what
			_wanted = what
			_turns = 0
			_store()
		"tour":
			set_.tour = not set_.tour
			_turns = 0
			_store()
		"records": OS.shell_open(ProjectSettings.globalize_path(visits.path.get_base_dir()))
		"quit": get_tree().quit()
	_show_state()


func _choose(folder: bool) -> void:
	if _dialog:
		_dialog.queue_free()
	_dialog = FileDialog.new()
	_dialog.use_native_dialog = true
	_dialog.access = FileDialog.ACCESS_FILESYSTEM
	_dialog.file_mode = FileDialog.FILE_MODE_OPEN_DIR if folder else FileDialog.FILE_MODE_OPEN_FILES
	_dialog.title = "사진 폴더 고르기" if folder else "사진 고르기"
	if not folder:
		_dialog.add_filter("*.jpg,*.jpeg,*.png,*.webp", "사진")
	_dialog.dir_selected.connect(func(d: String) -> void: _take(d, []))
	_dialog.files_selected.connect(func(f: PackedStringArray) -> void: _take("", Array(f)))
	add_child(_dialog)
	_dialog.popup_centered_ratio(0.7)


func _show_state() -> void:
	var own: bool = set_.folder != "" or not set_.files.is_empty()
	panel.note("photos", "%s %d장. 이 창에 사진이나 폴더를 끌어다 놓아도 돼요." % ["내 사진" if own else "기본 그림", photos.items.size()])
	panel.note("camera", eye.note + (". 영상은 저장하지 않아요." if eye.is_on() else "") if set_.camera else "")
	var t := ""
	if set_.tuio:
		t = "신호 받는 곳을 열지 못했어요(%d번)." % set_.tuio_port if not tuio.is_open() else "%d번에서 기다리는 중. 지금 손 %d개." % [set_.tuio_port, tuio.hands.size()]
	panel.note("tuio", t)
	for pair: Array in [["camera", set_.camera], ["tuio", set_.tuio], ["mirror", set_.mirror], ["tuio_flip", set_.tuio_flip], ["marks", _seen_mark], ["bloom", set_.bloom], ["edge", set_.edge], ["tour", set_.tour],
			["full", get_window().mode == Window.MODE_FULLSCREEN]]:
		panel.mark(pair[0], pair[1])
	for kind: String in Piece.KINDS:
		panel.mark(kind, set_.piece == kind)
	if panel.visible:
		var d := visits.today()
		panel.note("today", "%d번 왔고 %d번 손을 뻗었어요. 평균 %d초 머물렀어요." % [d.visits, d.reached, roundi(d.seconds)] if d.visits else "아직 기록이 없어요.")


func _draw_marks() -> void:
	if not _seen_mark:
		return
	var k := field.wall.y
	for h: Dictionary in hands.all.values():
		_marks.draw_arc(h.pos * k, h.r * k, 0, TAU, 48, Color(1, 1, 1, 0.8 * h.w), 2.0, true)
		_marks.draw_line(h.pos * k, (h.pos + h.vel * 0.1) * k, Color(1, 0.8, 0.3, h.w), 3.0, true)
	for p in mood.people:
		_marks.draw_line(Vector2(p.x * k, k), Vector2(p.x * k, k * (1.0 - 0.12 * p.y)), Color(0.5, 0.9, 1.0, 0.9), 6.0)


func _restore() -> void:
	if not FileAccess.file_exists(_config):
		return
	var d: Variant = JSON.parse_string(FileAccess.get_file_as_string(_config))
	if not d is Dictionary:
		return
	for key: String in set_:
		var v: Variant = d.get(key)
		if key == "tuio_port" and v is float and v >= 1024 and v <= 65535:
			set_[key] = int(v)
		elif typeof(v) == typeof(set_[key]):
			set_[key] = v
	set_.files = (set_.files as Array).filter(func(f: Variant) -> bool: return f is String)
	if not set_.piece in Piece.KINDS:
		set_.piece = "sand"
	set_.volume = clampf(set_.volume, 0.0, 1.0)
	set_.gain = clampf(set_.gain, 0.2, 2.0)


func _store() -> void:
	var f := FileAccess.open(_config, FileAccess.WRITE)
	if f:
		f.store_string(JSON.stringify(set_, "\t"))
