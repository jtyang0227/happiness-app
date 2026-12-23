class_name WebPage
extends Node
## 웹에서 열었을 때만 붙는다 — 사진 고르기·내려받기·나가기는 브라우저가 하는 일이라 페이지에 부탁한다.
## 약속: 페이지(apps/web/src/utils/hallEngine.ts)가 window.happyHall에 ready·pick·leave·login·member·token을 넣어 둔다.

const INBOX := "user://inbox"
const SLOW := 1.0 / 30.0      ## 이보다 오래 걸리면 그림을 한 단계 가볍게
const STEP_TIME := 2.5

var main: Node
var level := 0                ## 0 그대로, 1 계단 다듬기 끔, 2·3 작게 그리기, 4 무거운 빛 효과까지 끔

var _page: JavaScriptObject
var _doc: JavaScriptObject
var _on_files: JavaScriptObject
var _on_hidden: JavaScriptObject
var _on_token: JavaScriptObject
var _lent := Callable()
var _spent := 0.0
var _count := 0
var _wait := 3.0              ## 처음 몇 초는 셰이더를 만드느라 느리다


func _ready() -> void:
	_page = JavaScriptBridge.get_interface("happyHall")
	_doc = JavaScriptBridge.get_interface("document")
	_on_files = JavaScriptBridge.create_callback(_take)
	_on_token = JavaScriptBridge.create_callback(func(args: Array) -> void: _lent.call(int(args[0]), str(args[1])))
	_on_hidden = JavaScriptBridge.create_callback(func(_a: Array) -> void:
		AudioServer.set_bus_mute(0, bool(_doc.hidden)))
	_doc.addEventListener("visibilitychange", _on_hidden) # 다른 탭으로 가면 그림은 멈추지만 소리는 남는다
	if OS.has_feature("web_android") or OS.has_feature("web_ios"):
		_draw_at(1)
	for i in 3: # 첫 그림이 나온 뒤에 표지를 걷는다
		await RenderingServer.frame_post_draw
	var late := Time.get_ticks_msec() + 8000 # 다른 작가의 전시는 받아 온 뒤에 연다 — 빈 전시장이 보이다가 바뀌지 않게
	while main.loading and Time.get_ticks_msec() < late:
		await get_tree().process_frame
	if _page:
		_page.ready()


func pick() -> void:
	if _page:
		_page.pick(_on_files)


func leave() -> void:
	if _page:
		_page.leave()


func login() -> void:
	if _page:
		_page.login()


## 홈페이지에 로그인해 둔 회원 — 없으면 null
func member() -> Variant:
	return JSON.parse_string(str(_page.member())) if _page else null


## 출입 토큰 빌리기. 한 번에 하나만 부른다(account.gd가 모아서 부른다) — done(200, 토큰) · done(401, "") · done(0, "")
func lend(stale: String, done: Callable) -> void:
	_lent = done
	_page.token(stale, _on_token)


## 페이지가 골라 준 사진들 — 이름, 내용, 이름, 내용 … 순서로 온다
func _take(args: Array) -> void:
	var paths := PackedStringArray()
	for i in args.size() / 2:
		var box := INBOX.path_join(str(i)) # 아이폰은 이름이 모두 image.jpg라 자리를 나눈다
		DirAccess.make_dir_recursive_absolute(box)
		var path := box.path_join(str(args[i * 2]).validate_filename())
		var f := FileAccess.open(path, FileAccess.WRITE)
		if f:
			f.store_buffer(JavaScriptBridge.js_buffer_to_packed_byte_array(args[i * 2 + 1]))
			f.close()
			paths.append(path)
	if paths.is_empty():
		main.ui.show_hint("사진을 읽지 못했어요. JPG나 PNG 사진을 골라 주세요.")
	else:
		main.take_photos(paths)


## 다 넣은 뒤에는 받아 둔 원본을 지운다
static func clean(folder := INBOX) -> void:
	for name in DirAccess.get_directories_at(folder):
		clean(folder.path_join(name))
	for name in DirAccess.get_files_at(folder):
		DirAccess.remove_absolute(folder.path_join(name))


static func download(img: Image, name: String) -> void:
	JavaScriptBridge.download_buffer(img.save_jpg_to_buffer(0.92), name, "image/jpeg")


## 느린 휴대폰에서도 걸을 수 있게, 버거우면 한 단계씩만 가볍게 그린다(다시 올리지는 않는다)
func _process(delta: float) -> void:
	if level >= 4 or delta > 0.5: # 다른 탭에 다녀온 한 번은 세지 않는다
		return
	if _wait > 0.0:
		_wait -= delta
		return
	_spent += delta
	_count += 1
	if _spent < STEP_TIME:
		return
	if _spent / _count > SLOW:
		_draw_at(level + 1)
		_wait = 1.0
	_spent = 0.0
	_count = 0


func _draw_at(next: int) -> void:
	level = next
	var view := get_viewport()
	view.msaa_3d = Viewport.MSAA_DISABLED if level >= 1 else Viewport.MSAA_4X
	view.scaling_3d_scale = 0.62 if level >= 3 else 0.8 if level == 2 else 1.0
	if level >= 4:
		main.effects.spare = true
		main.room.spare = true
		main.room.set_overview(main.room.overview)
