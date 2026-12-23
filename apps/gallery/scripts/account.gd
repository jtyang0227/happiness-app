class_name Account
extends Node
## 해피니스 로그인 — 앱과 같은 계정, 같은 주소. 비밀번호는 로그인할 때 한 번 보내고 어디에도 두지 않는다.
## 이 기기에는 다시 로그인하지 않기 위한 토큰만 남기고, 30분짜리 출입 토큰은 켜져 있는 동안만 들고 있는다.
## 웹에서는 홈페이지의 로그인을 그대로 쓴다 — 비밀번호도 오래 가는 토큰도 여기로 오지 않고, 출입 토큰만 빌린다.

const HOME := "https://happiness-api-ts.onrender.com/api"
const ASLEEP := "서버에 닿지 못했어요. happiness.io.kr을 한 번 열어 서버를 깨운 뒤 다시 해 주세요."
const LONG_WAIT := 100.0      ## 쉬던 서버는 깨는 데 1~2분 걸린다

var api := HOME
var file := "user://account.dat"
var member := {}              ## {id, name, profileName, instagramId, publicProfile} — 비어 있으면 로그인 전
var _lend := Callable()       ## 웹: (못 쓰게 된 토큰, done(code, 새 토큰)) — 홈페이지가 채운다
var _stale := ""
var _refresh := ""
var _device := ""
var _access := ""
var _renewing: Array[Callable] = []
var _turn := 0                ## 로그인·로그아웃할 때마다 하나씩 — 전 계정의 늦은 답은 버린다


func is_in() -> bool:
	return not member.is_empty()


## 홈페이지에 로그인해 둔 회원으로 — raw가 비어 있으면 로그인 전
func borrow(raw: Variant, lend: Callable) -> void:
	_lend = lend
	if raw is Dictionary and raw.get("id") is float:
		member = _who(raw)


## 앞서 로그인해 둔 것이 있으면 이어서 쓴다
func restore() -> void:
	var f := FileAccess.open_encrypted_with_pass(file, FileAccess.READ, _key()) if FileAccess.file_exists(file) else null
	var raw: Variant = JSON.parse_string(f.get_as_text()) if f else null
	if raw is Dictionary and raw.get("api") == api and raw.get("refresh") is String and raw.get("member") is Dictionary and raw.member.get("id") is float:
		_refresh = raw.refresh
		_device = str(raw.get("device", ""))
		member = _who(raw.member)


## done(잘못된 점) — 빈 글자면 로그인됨
func sign_in(email: String, password: String, done: Callable) -> void:
	if not _safe():
		done.call("안전하지 않은 주소라 로그인할 수 없어요.")
		return
	_device = "gallery-" + Crypto.new().generate_random_bytes(8).hex_encode()
	var body := JSON.stringify({"email": email, "password": password, "deviceId": _device}).to_utf8_buffer()
	_request(HTTPClient.METHOD_POST, "/auth/login", [], body, "application/json", func(code: int, data: Variant) -> void:
		var got: Variant = data.get("data") if code == 200 and data is Dictionary else null
		if got is Dictionary and _take(got):
			_turn += 1
			done.call("")
		else:
			done.call(reason(code, data)))


func sign_out() -> void:
	if _access:
		_request(HTTPClient.METHOD_POST, "/auth/logout", ["Authorization: Bearer " + _access], JSON.stringify({"deviceId": _device}).to_utf8_buffer(), "application/json", func(_c: int, _d: Variant) -> void: pass)
	_forget()


## 로그인한 채로 부르기 — done(code, 읽은 JSON 또는 null). code 0은 서버에 닿지 못함, 401은 로그인이 풀림
func send(method: HTTPClient.Method, path: String, body: Variant, done: Callable) -> void:
	_send(method, path, JSON.stringify(body).to_utf8_buffer() if body != null else PackedByteArray(), "application/json", done, true)


## 사진 한 장 올리기
func upload(jpg: PackedByteArray, meta: Dictionary, done: Callable) -> void:
	var edge := "happiness" + Crypto.new().generate_random_bytes(12).hex_encode()
	var body := PackedByteArray()
	body.append_array(("--%s\r\nContent-Disposition: form-data; name=\"meta\"\r\n\r\n%s\r\n" % [edge, JSON.stringify(meta)]).to_utf8_buffer())
	body.append_array(("--%s\r\nContent-Disposition: form-data; name=\"file\"; filename=\"photo.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n" % edge).to_utf8_buffer())
	body.append_array(jpg)
	body.append_array(("\r\n--%s--\r\n" % edge).to_utf8_buffer())
	_send(HTTPClient.METHOD_POST, "/photos/quick", body, "multipart/form-data; boundary=" + edge, done, true)


## 사용자에게 보일 이유. 서버가 적어 준 말이 있으면 그 말을 쓴다
static func reason(code: int, data: Variant) -> String:
	if code >= 400 and code < 500 and data is Dictionary and data.get("message") is String and data.message:
		return data.message
	if code >= 500 and data is Dictionary:
		return "서버에 문제가 생겼어요. 잠시 뒤 다시 해 주세요."
	return ASLEEP


func _send(method: HTTPClient.Method, path: String, body: PackedByteArray, kind: String, done: Callable, again: bool) -> void:
	if not is_in():
		done.call(401, null)
		return
	var turn := _turn
	if _access == "":
		_renew(func(code: int) -> void:
			if turn != _turn or code != 200:
				done.call(401 if turn != _turn else code, null)
			else:
				_send(method, path, body, kind, done, again))
		return
	var used := _access
	_request(method, path, ["Authorization: Bearer " + used], body, kind, func(code: int, data: Variant) -> void:
		if turn != _turn:
			done.call(401, null)
		elif code == 401 and again:
			if _access == used:
				_access = ""
				_stale = used
			_send(method, path, body, kind, done, false)
		else:
			done.call(code, data))


## 출입 토큰 다시 받기 — 여러 곳에서 한꺼번에 불러도 한 번만 간다
func _renew(done: Callable) -> void:
	_renewing.append(done)
	if _renewing.size() > 1:
		return
	var turn := _turn
	if _lend.is_valid():
		_lend.call(_stale, func(code: int, token: String) -> void:
			if turn == _turn:
				if code == 200:
					_access = token
				elif code == 401:
					_forget()
			_renewed(code))
		return
	var body := JSON.stringify({"refreshToken": _refresh, "deviceId": _device}).to_utf8_buffer()
	_request(HTTPClient.METHOD_POST, "/auth/refresh", [], body, "application/json", func(code: int, data: Variant) -> void:
		if turn == _turn:
			var got: Variant = data.get("data") if code == 200 and data is Dictionary else null
			if not (got is Dictionary and _take(got)):
				if code >= 400 and code < 500 and code != 429 and data is Dictionary: # 만료·정지·다른 곳에서 비밀번호 변경
					code = 401
					_forget()
				elif code == 200:
					code = 0
		_renewed(code))


func _renewed(code: int) -> void:
	var waiting := _renewing
	_renewing = []
	for f in waiting:
		f.call(code)


func _take(got: Dictionary) -> bool:
	if not (got.get("accessToken") is String and got.get("refreshToken") is String):
		return false
	if got.get("member") is Dictionary and got.member.get("id") is float:
		member = _who(got.member)
	if not is_in():
		return false
	_access = got.accessToken
	_refresh = got.refreshToken
	DirAccess.make_dir_recursive_absolute(file.get_base_dir())
	var f := FileAccess.open_encrypted_with_pass(file, FileAccess.WRITE, _key())
	if f: # 못 적으면 다음에 켤 때 다시 로그인한다
		f.store_string(JSON.stringify({"api": api, "refresh": _refresh, "device": _device, "member": member}))
	return true


func _forget() -> void:
	_turn += 1
	member = {}
	_access = ""
	_refresh = ""
	DirAccess.remove_absolute(file)


static func _who(raw: Dictionary) -> Dictionary:
	var text := func(k: String) -> String: return raw[k] if raw.get(k) is String else ""
	return {"id": int(raw.id), "name": text.call("name"), "profileName": text.call("profileName"), "instagramId": text.call("instagramId"), "publicProfile": raw.get("publicProfile") != false}


## 토큰 파일을 다른 기기로 옮기면 열리지 않게(같은 기기의 다른 프로그램까지 막지는 못한다)
static func _key() -> String:
	return "happiness-" + OS.get_unique_id()


func _safe() -> bool:
	return api.begins_with("https://") or api.begins_with("http://localhost:") or api.begins_with("http://127.0.0.1:")


func _request(method: HTTPClient.Method, path: String, headers: Array, body: PackedByteArray, kind: String, done: Callable) -> void:
	var h := HTTPRequest.new()
	h.timeout = LONG_WAIT
	h.max_redirects = 0 # 토큰을 다른 주소로 넘기지 않는다
	h.body_size_limit = 8 * 1024 * 1024
	add_child(h)
	h.request_completed.connect(func(result: int, code: int, _headers: PackedStringArray, got: PackedByteArray) -> void:
		h.queue_free()
		if result != HTTPRequest.RESULT_SUCCESS:
			done.call(0, null)
			return
		var json := JSON.new()
		done.call(code, json.data if json.parse(got.get_string_from_utf8()) == OK else null))
	var all := PackedStringArray(headers)
	if body:
		all.append("Content-Type: " + kind)
	if not _safe() or h.request_raw(api + path, all, method, body) != OK:
		h.queue_free()
		done.call_deferred(0, null)
