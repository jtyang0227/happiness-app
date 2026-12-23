class_name AccountCard
extends SidePanel
## 로그인과 서버 저장 — 메뉴에서 열었을 때만 뜬다. 무엇을 할지는 cloud.gd가 정하고 여기는 보여 주기만 한다.

signal sign_in(email: String, password: String)
signal chosen(what: String)   ## save · load · publish · hide · copy · out · retry · stop · login

const WAKING := 6.0           ## 이만큼 답이 없으면 쉬던 서버가 깨는 중이라고 알린다

var at_site := false          ## 웹에서는 홈페이지 로그인 화면으로 보낸다 — 이 안에서 비밀번호를 받지 않는다
var _hold := false            ## 저장하는 동안에는 닫히지 않는다 — 그 사이 배치가 바뀌면 어긋난다


func close() -> void:
	if not _hold:
		super()


func show_login(wrong := "", email := "") -> void:
	_open()
	_box.add_child(_line("해피니스 로그인", 22, true))
	_box.add_child(_line("로그인하면 꾸민 전시장을 서버에 저장하고, 해피니스에 올린 내 사진을 벽에 걸 수 있어요.", 15, false, SOFT))
	if at_site:
		_box.add_child(_line("로그인하고 돌아와도 지금 꾸민 전시는 이 브라우저에 그대로 있어요.", 15, false, SOFT))
		_row([_do("닫기", false, close), _do("로그인하러 가기", true, chosen.emit.bind("login"))])
		_show()
		_say_wrong(wrong)
		return
	var who := _entry("email", "이메일", "", 254)
	who.virtual_keyboard_type = LineEdit.KEYBOARD_TYPE_EMAIL_ADDRESS
	who.text = email
	var word := _entry("password", "비밀번호", "", 128)
	word.secret = true
	word.virtual_keyboard_type = LineEdit.KEYBOARD_TYPE_PASSWORD
	who.text_submitted.connect(func(_t: String) -> void: word.grab_focus())
	word.text_submitted.connect(func(_t: String) -> void: _go())
	_box.add_child(_line("계정이 없으면 happiness.io.kr에서 만들어 주세요. Google 계정으로는 아직 여기서 로그인할 수 없어요.", 13, false, SOFT))
	_row([_do("닫기", false, close), _do("로그인", true, _go)])
	_show()
	_say_wrong(wrong, (word if email else who) if not DisplayServer.is_touchscreen_available() else null)


## 로그인한 뒤 — lines는 저장 상태 글, can은 할 수 있는 일
func show_home(who: String, lines: Array[String], can: Array[String], wrong := "") -> void:
	_open()
	_box.add_child(_line(who, 22, true))
	for t in lines:
		_box.add_child(_line(t, 15, false, SOFT))
	var names := {"retry": "다시 물어보기", "save": "지금 전시 저장하기", "load": "서버 전시 불러오기", "publish": "전시 공개하기", "hide": "비공개로 바꾸기", "copy": "전시 주소 복사", "out": "로그아웃"}
	for what in can:
		var b := _do(names[what], what == can[0] and what != "out", chosen.emit.bind(what))
		_box.add_child(b)
	_row([_do("닫기", false, close)])
	_show()
	_say_wrong(wrong)


## 하기 전에 한 번 더 묻기
func show_ask(title: String, lines: Array[String], yes: String, then: Callable, back: Callable) -> void:
	_open()
	_box.add_child(_line(title, 22, true))
	for t in lines:
		_box.add_child(_line(t, 15))
	_row([_do("그만두기", false, back), _do(yes, true, then)])
	_show()


func show_busy(text: String, can_stop := false) -> void:
	_open()
	_hold = true
	_box.add_child(_line(text, 18, true))
	var more := _line("", 14, false, SOFT)
	_box.add_child(more)
	if can_stop:
		_row([_do("그만두기", false, chosen.emit.bind("stop"))])
	_show()
	var wait := more.create_tween() # 다음 화면으로 넘어가면 글자와 함께 사라진다
	wait.tween_interval(WAKING)
	wait.tween_callback(more.set_text.bind("쉬고 있던 서버를 깨우는 중일 수 있어요. 1~2분 걸리기도 해요."))


func _open() -> void:
	_hold = false
	_start()


func _go() -> void:
	var email: String = _fields.email.text.strip_edges()
	if email == "":
		_say_wrong("이메일을 적어 주세요.", _fields.email)
	elif _fields.password.text == "":
		_say_wrong("비밀번호를 적어 주세요.", _fields.password)
	else:
		sign_in.emit(email, _fields.password.text)
