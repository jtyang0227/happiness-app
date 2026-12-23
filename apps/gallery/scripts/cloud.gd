class_name Cloud
extends Node
## 내 전시를 서버에 저장하고 불러오기, 해피니스에 올린 내 사진 가져오기.
## 서버에는 작가마다 전시가 하나다. 저절로 저장하거나 불러오지 않는다 — 단추를 눌렀을 때만.

const PAGE := 60
const SITE := "https://happiness.io.kr"

var main: Node3D
var account := Account.new()
var shelf := {}               ## 해피니스에 올린 내 사진 — 번호 → 사진(Store.web_photo)
var shelf_more := true        ## 아직 안 받은 사진이 있을 수 있다
var _page := 0
var _asking := false          ## 사진 목록을 받는 중
var _there := {}              ## 서버에 저장된 전시 — {layout, published, at, photos}
var _stop := false
var card: AccountCard:
	get: return main.ui.account


func setup() -> void:
	add_child(account)
	card.sign_in.connect(_sign_in)
	card.chosen.connect(_chosen)


func open() -> void:
	main.ui.show_hint("")
	if account.is_in():
		_ask_server()
	else:
		_ask_login()


func _ask_login(wrong := "") -> void:
	card.at_site = main.web != null
	card.show_login(wrong)


func _sign_in(email: String, password: String) -> void:
	card.show_busy("로그인하는 중…")
	account.sign_in(email, password, func(wrong: String) -> void:
		if wrong:
			card.show_login(wrong, email)
			return
		_forget_shelf()
		main.signed_in(account.member)
		_ask_server())


func _chosen(what: String) -> void:
	match what:
		"retry": _ask_server()
		"save": _before_save()
		"load": _before_load()
		"publish": card.show_ask("전시를 공개할까요?", ["서버에 저장한 전시와 거기 걸린 사진, 가격을 누구나 볼 수 있게 돼요. 언제든 다시 비공개로 바꿀 수 있어요."], "공개하기", _publish.bind(true), _home)
		"hide": _publish(false)
		"stop": _stop = true
		"copy":
			DisplayServer.clipboard_set(_address())
			card.close()
			main.ui.show_hint("전시 주소를 복사했어요.")
		"login": main.web.login()
		"out":
			account.sign_out()
			_forget_shelf()
			main.ui.set_account(false)
			_ask_login()


func _forget_shelf() -> void:
	shelf = {}
	shelf_more = true
	_page = 0
	_there = {}


# ── 서버에 저장된 전시 ────────────────────────────────────

func _ask_server(wrong := "") -> void:
	card.show_busy("서버에 저장된 전시를 확인하는 중…")
	account.send(HTTPClient.METHOD_GET, "/gallery/mine", null, func(code: int, data: Variant) -> void:
		if code == 200 and data is Dictionary:
			_keep(data)
			_home(wrong)
		elif not _logged_out(code):
			card.show_home(_who(), ["서버에 저장된 전시를 확인하지 못했어요. 이 기기에 저장한 전시는 그대로 있어요."], _with_out(["retry"]), _why(code, data)))


func _keep(data: Dictionary) -> void:
	_there = {"layout": Hall.clean(data.get("layout")), "published": data.get("published") == true, "at": str(data.get("updatedAt", "")), "photos": data.get("photos") if data.get("photos") is Array else []}


func _home(wrong := "") -> void:
	var lines: Array[String] = []
	var can: Array[String] = ["save"]
	if _there.layout:
		var n: int = _there.layout.frames.filter(func(f: Dictionary) -> bool: return f.photoId > 0).size()
		lines.append("서버에 저장한 전시: %s, 내 사진 %d장" % [Hall.HALLS[_there.layout.room].label, n])
		lines.append("%s · %s" % [_when(_there.at), "공개 중" if _there.published else "나만 볼 수 있음"])
		can.append("load")
		can.append("hide" if _there.published else "publish")
		if _there.published:
			if not account.member.publicProfile:
				lines.append("내 페이지가 비공개라 다른 사람은 아직 볼 수 없어요. 해피니스 프로필 설정에서 공개로 바꿔 주세요.")
			elif account.member.profileName:
				lines.append(_address().trim_prefix("https://"))
				can.append("copy")
	else:
		lines.append("아직 서버에 저장한 전시가 없어요.")
	card.show_home(_who(), lines, _with_out(can), wrong)


## 웹에서는 홈페이지에서 로그아웃한다
func _with_out(can: Array[String]) -> Array[String]:
	if main.web == null:
		can.append("out")
	return can


func _address() -> String:
	return "%s/portfolio/%s/gallery" % [SITE, account.member.profileName.uri_encode()]


func _who() -> String:
	return account.member.name if account.member.name else "내 전시"


## "2026-12-23T14:14:29" → "12월 23일에 저장"
static func _when(at: String) -> String:
	var part := at.left(10).split("-")
	return "%d월 %d일에 저장" % [int(part[1]), int(part[2])] if part.size() == 3 else "저장됨"


func _why(code: int, data: Variant) -> String:
	if code == 404: # 서버에 전시장 기능이 아직 올라가지 않았다
		return "이 서버에는 전시장을 저장하는 기능이 아직 없어요."
	return Account.reason(code, data)


func _logged_out(code: int) -> bool:
	if code != 401:
		return false
	_forget_shelf()
	main.ui.set_account(false)
	_ask_login("로그인이 풀렸어요. 다시 로그인해 주세요.")
	return true


func _publish(on: bool) -> void:
	card.show_busy("공개하는 중…" if on else "비공개로 바꾸는 중…")
	account.send(HTTPClient.METHOD_PUT, "/gallery/mine", {"published": on}, func(code: int, data: Variant) -> void:
		if code == 200 and data is Dictionary:
			var same: bool = main.store.seen == _mark()
			_keep(data)
			if same: # 공개 여부만 바뀌었다 — 다른 곳에서 고친 것이 아니다
				_remember()
			_home()
		elif not _logged_out(code):
			_home(_why(code, data)))


# ── 저장 ──────────────────────────────────────────────────

func _mark() -> String:
	return "%s#%d@%s" % [account.api, account.member.id, _there.at]


func _remember() -> void:
	main.store.seen = _mark()
	main.store.write()


func _hung(want: Callable) -> Array[int]:
	var out: Array[int] = []
	for f: Dictionary in main.layout.frames:
		var id := int(f.photoId)
		if want.call(id) and not out.has(id):
			out.append(id)
	return out


func _before_save() -> void:
	if main.taking():
		_home("고른 사진을 아직 넣고 있어요. 끝나면 다시 저장해 주세요.")
		return
	var store: Store = main.store
	var others := _hung(func(id: int) -> bool: return id > 0 and store.web[id].by != account.member.id)
	if others:
		_home("다른 계정의 사진이 걸려 있어요(%s). 그 액자의 사진을 바꾼 뒤 저장해 주세요." % _names(others))
		return
	var lines: Array[String] = []
	var fresh := _hung(func(id: int) -> bool: return id < 0)
	if fresh:
		lines.append("이 기기에 있는 사진 %d장을 해피니스에 올려요. 올린 사진은 전시를 공개하지 않아도 앱의 둘러보기에 보여요." % fresh.size())
	if _there.layout and main.store.seen != _mark():
		lines.append("서버에는 이 기기에서 저장하지 않은 전시가 있어요. 저장하면 그 전시가 지금 전시로 바뀌어요.")
	elif _there.layout and _there.layout.room != main.layout.room:
		lines.append("서버에는 전시 하나만 저장돼요. 저장해 둔 %s 전시가 지금 %s 전시로 바뀌어요." % [Hall.HALLS[_there.layout.room].label, Hall.HALLS[main.layout.room].label])
	if lines and _there.published:
		lines.append("공개 중이라 바뀐 전시가 바로 보여요.")
	if lines:
		card.show_ask("저장할까요?", lines, "올리고 저장" if fresh else "저장", _save, _home)
	else:
		_save()


func _save() -> void:
	_stop = false
	main.set_editing(false)
	main.commit()
	_upload(_hung(func(id: int) -> bool: return id < 0), 0)


## 이 기기의 사진을 한 장씩 올린다. 올린 사진은 바로 새 번호로 바꿔 두어, 중간에 끊겨도 다시 올리지 않는다
func _upload(ids: Array[int], done: int) -> void:
	if _stop:
		_home("그만뒀어요. 전시는 아직 서버에 저장하지 않았어요." + (" 사진 %d장은 해피니스에 올라갔어요." % done if done else ""))
		return
	if done >= ids.size():
		_put()
		return
	var id := ids[done]
	card.show_busy("사진 올리는 중… %d/%d" % [done + 1, ids.size()], true)
	var info: Dictionary = main.store.info.get(str(id), {})
	var title: String = info.title if info.get("title") else main.store.photos[id].title
	var jpg := FileAccess.get_file_as_bytes(main.store.picture(main.store.photos[id].file))
	if jpg.is_empty():
		_home("'%s' 사진 파일이 이 기기에 없어요. 그 액자의 사진을 바꾼 뒤 저장해 주세요." % (title if title else "무제"))
		return
	account.upload(jpg, {"title": title, "description": info.get("about", "")}, func(code: int, data: Variant) -> void:
		var photo: Variant = data.get("data") if code >= 200 and code < 300 and data is Dictionary else null
		if photo is Dictionary and photo.get("id") is float:
			main.adopt(id, int(photo.id), Store.web_photo(photo, account.member.id))
			_upload(ids, done + 1)
		elif not _logged_out(code):
			_home("사진 %d장 가운데 %d장을 올렸어요. %s" % [ids.size(), done, Account.reason(code, data)]))


func _put() -> void:
	card.show_busy("전시 저장하는 중…")
	account.send(HTTPClient.METHOD_PUT, "/gallery/mine", {"layout": main.layout}, func(code: int, data: Variant) -> void:
		if code == 200 and data is Dictionary:
			_keep(data)
			_remember()
			_tell(_hung(func(id: int) -> bool: return id > 0 and main.store.web[id].edited), 0)
		elif code == 400: # 걸어 둔 사진을 그사이 해피니스에서 지웠을 수 있다
			_find_gone(_hung(func(id: int) -> bool: return id > 0), 0, [], Account.reason(code, data))
		elif not _logged_out(code):
			_home(_why(code, data)))


func _find_gone(ids: Array[int], k: int, gone: Array[int], wrong: String) -> void:
	if k >= ids.size():
		_home("해피니스에서 지운 사진이 걸려 있어요(%s). 그 액자의 사진을 바꾼 뒤 저장해 주세요." % _names(gone) if gone else wrong)
		return
	account.send(HTTPClient.METHOD_GET, "/photos/%d" % ids[k], null, func(code: int, _data: Variant) -> void:
		if code == 404:
			gone.append(ids[k])
		_find_gone(ids, k + 1, gone, wrong))


## 이 기기에서 고친 제목·설명·가격을 보낸다. 고친 칸만 — 서버의 긴 설명을 잘라 덮어쓰지 않게
func _tell(ids: Array[int], k: int) -> void:
	if k >= ids.size():
		main.sounds.play("paper")
		_home()
		main.ui.account.close()
		main.ui.show_hint("서버에 저장했어요.")
		return
	card.show_busy("가격과 설명 보내는 중… %d/%d" % [k + 1, ids.size()])
	var id := ids[k]
	var web: Dictionary = main.store.web[id]
	var info: Dictionary = main.store.info.get(str(id), Store.tidy({}))
	var words := {}
	if info.title and info.title != web.title:
		words["title"] = info.title
	if info.about != web.about:
		words["description"] = info.about
	var sale := func() -> void:
		account.send(HTTPClient.METHOD_PUT, "/photos/%d/sale" % id, {"price": info.price if info.price else null, "sold": info.sold, "size": info.size}, func(code: int, data: Variant) -> void:
			if code == 200:
				web.edited = false
				main.store.write()
				_tell(ids, k + 1)
			elif not _logged_out(code):
				_home("전시는 저장했는데 가격과 설명을 다 보내지 못했어요. 다시 저장해 주세요. " + _why(code, data)))
	if words.is_empty():
		sale.call()
		return
	account.send(HTTPClient.METHOD_PUT, "/photos/%d" % id, words, func(code: int, data: Variant) -> void:
		if code == 200:
			web.title = words.get("title", web.title)
			web.about = words.get("description", web.about)
			sale.call()
		elif not _logged_out(code):
			_home("전시는 저장했는데 가격과 설명을 다 보내지 못했어요. 다시 저장해 주세요. " + Account.reason(code, data)))


func _names(ids: Array[int]) -> String:
	var out: Array[String] = []
	for id in ids.slice(0, 3):
		var title: String = main.store.web[id].title
		out.append(title if title else "무제")
	return ", ".join(out) + (" 등 %d장" % ids.size() if ids.size() > 3 else "")


# ── 불러오기 ──────────────────────────────────────────────

func _before_load() -> void:
	var hall: String = Hall.HALLS[_there.layout.room].label
	card.show_ask("서버 전시를 불러올까요?", ["이 기기의 %s 배치가 서버에 저장한 것으로 바뀌어요. 마음에 안 들면 꾸미기의 '되돌리기'로 돌아올 수 있어요." % hall], "불러오기", _load, _home)


func _load() -> void:
	card.show_busy("전시 불러오는 중…")
	var photos := {}
	for p: Variant in _there.photos:
		if p is Dictionary and p.get("id") is float:
			photos[int(p.id)] = Store.web_photo(p, account.member.id)
			main.store.info[str(int(p.id))] = Store.tidy(p.sale if p.get("sale") is Dictionary else {}) # 제목과 설명은 사진의 것을 쓴다
	main.bring(_there.layout, photos)
	_remember()
	_home()
	card.close()
	main.ui.show_hint("서버에 저장한 전시를 불러왔어요.")


# ── 해피니스에 올린 내 사진 ───────────────────────────────

## 사진 고르는 줄에 넣을 다음 묶음. 끝나면 done(잘못된 점)
func more(done: Callable) -> void:
	if _asking or not account.is_in() or not shelf_more:
		return
	_asking = true
	var who: int = account.member.id
	account.send(HTTPClient.METHOD_GET, "/photos?memberId=%d&page=%d&size=%d" % [who, _page, PAGE], null, func(code: int, data: Variant) -> void:
		_asking = false
		if account.member.get("id") != who:
			return
		if code != 200 or not data is Dictionary or not data.get("data") is Array:
			done.call(Account.reason(code, data))
			return
		_page += 1
		shelf_more = data.get("hasNext") == true
		for p: Variant in data.data:
			if p is Dictionary and p.get("id") is float:
				shelf[int(p.id)] = Store.web_photo(p, who)
		done.call(""))


## 벽에 걸 사진으로 고르면 이 기기에 적어 두고, 서버에 적어 둔 가격도 가져온다
func pick(id: int) -> void:
	if not shelf.has(id) or main.store.web.has(id):
		return
	main.store.web[id] = shelf[id]
	account.send(HTTPClient.METHOD_GET, "/photos/%d/sale" % id, null, func(code: int, data: Variant) -> void:
		if code == 200 and data is Dictionary and data.get("data") is Dictionary and main.store.web.has(id) and not main.store.web[id].edited:
			main.store.info[str(id)] = Store.tidy(data.data)
			main.marked())
