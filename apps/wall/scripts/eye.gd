class_name Eye
extends Node
## 카메라로 손짓 읽기. 화면을 64×36으로 줄여 어느 쪽으로 움직이는지만 본다.
## 영상은 저장하지도 보내지도 않는다. 바로 앞 한 장과 견주고 버린다.

const W := 64
const H := 36
const TILES := Vector2i(8, 4)
const EVERY := 1.0 / 15.0

var mirror := true
var note := ""                        ## 운영 메뉴에 보여 줄 상태
var flows: Array[Dictionary] = []     ## [{uv, vel(벽 높이/초), power}]
var fresh := false
var _feed: CameraFeed
var _small := SubViewport.new()
var _paper := TextureRect.new()
var _before := PackedFloat32Array()
var _wait := 0.0
var _since := 0.0


func _ready() -> void:
	_small.size = Vector2i(W, H)
	_small.disable_3d = true
	_small.render_target_update_mode = SubViewport.UPDATE_DISABLED
	_paper.size = Vector2(W, H)
	_paper.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_paper.stretch_mode = TextureRect.STRETCH_SCALE
	_paper.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_small.add_child(_paper)
	add_child(_small)


func start() -> void:
	note = "카메라를 찾는 중"
	if OS.get_name() == "macOS":
		OS.request_permission("macos.permission.CAMERA")
	if not CameraServer.camera_feeds_updated.is_connected(_pick):
		CameraServer.camera_feeds_updated.connect(_pick)
	CameraServer.monitoring_feeds = true
	_pick()


func stop() -> void:
	if _feed:
		_feed.feed_is_active = false
	_feed = null
	_before.clear()
	flows.clear()
	note = ""
	_small.render_target_update_mode = SubViewport.UPDATE_DISABLED
	CameraServer.monitoring_feeds = false


func is_on() -> bool:
	return _feed != null


func _pick() -> void:
	if _feed or note == "":
		return
	if CameraServer.get_feed_count() == 0:
		note = "카메라가 보이지 않아요"
		return
	use(CameraServer.get_feed(0))


func use(feed: CameraFeed) -> void:
	_feed = feed
	var best := -1
	var formats: Array = feed.get_formats()
	for i in formats.size(): # 작은 화면이면 충분하다
		var w: int = formats[i].get("width", 0)
		if w >= 320 and (best < 0 or w < int(formats[best].get("width", 0))):
			best = i
	if best >= 0:
		feed.set_format(best, {})
	feed.feed_is_active = true
	var t := CameraTexture.new()
	t.camera_feed_id = feed.get_id()
	t.which_feed = CameraServer.FEED_RGBA_IMAGE # 밝기 값(Y)도 같은 번호를 쓴다
	t.camera_is_active = true
	_paper.texture = t
	_small.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	note = "켜짐: " + feed.get_name()


func _process(dt: float) -> void:
	fresh = false
	if not _feed:
		return
	_wait -= dt
	_since += dt
	if _wait > 0.0:
		return
	_wait = EVERY
	var img := _small.get_texture().get_image()
	if img:
		look(img, _since)
		_since = 0.0


## 두 장 사이에 칸마다 어느 쪽으로 움직였는지 구한다(루카스-카나데)
func look(img: Image, seconds: float) -> void:
	if img.get_format() != Image.FORMAT_L8:
		img.convert(Image.FORMAT_L8)
	var raw := img.get_data()
	var now := PackedFloat32Array()
	now.resize(W * H)
	for i in W * H:
		now[i] = raw[i] / 255.0
	flows.clear()
	fresh = true
	if _before.size() != now.size() or seconds <= 0.0:
		_before = now
		return
	var tw := W / TILES.x
	var th := H / TILES.y
	for ty in TILES.y:
		for tx in TILES.x:
			var xx := 0.0; var yy := 0.0; var xy := 0.0; var xt := 0.0; var yt := 0.0; var change := 0.0
			for y in range(maxi(1, ty * th), mini(H - 1, (ty + 1) * th)):
				for x in range(maxi(1, tx * tw), mini(W - 1, (tx + 1) * tw)):
					var i := y * W + x
					var gx := (now[i + 1] - now[i - 1] + _before[i + 1] - _before[i - 1]) * 0.25
					var gy := (now[i + W] - now[i - W] + _before[i + W] - _before[i - W]) * 0.25
					var d := now[i] - _before[i]
					xx += gx * gx; yy += gy * gy; xy += gx * gy; xt += gx * d; yt += gy * d
					change += absf(d)
			change /= tw * th
			if change < 0.022: # 화면 잡음
				continue
			xx += 0.004; yy += 0.004
			var det := xx * yy - xy * xy
			var v := Vector2(-(yy * xt - xy * yt), -(xx * yt - xy * xt)) / det
			var vel := v.limit_length(4.0) / H / seconds
			var uv := Vector2((tx + 0.5) / TILES.x, (ty + 0.5) / TILES.y)
			if mirror:
				uv.x = 1.0 - uv.x
				vel.x = -vel.x
			flows.append({"uv": uv, "vel": vel.limit_length(3.0), "power": change})
	flows.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a.power > b.power)
	if flows.size() > TILES.x * TILES.y * 0.8: # 전체가 한꺼번에 변하면 불이 켜진 것이지 손짓이 아니다
		flows.clear()
	elif flows.size() > 8:
		flows.resize(8)
	_before = now
