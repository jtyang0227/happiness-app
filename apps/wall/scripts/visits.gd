class_name Visits
extends RefCounted
## 관객 기록. 언제 와서 얼마나 있었고 몇 초 만에 손을 뻗었는지 숫자만 적는다(사진·영상·이름 없음).

var path := "user://visits.csv"
var on := true
var _start := ""
var _long := 0.0
var _first := -1.0
var _turns := 0
var _stills := 0


func tick(dt: float, present: bool, reached: bool) -> void:
	if present:
		if _start == "":
			_start = Time.get_datetime_string_from_system(false, true)
			_long = 0.0
			_first = -1.0
			_turns = 0
			_stills = 0
		_long += dt
		if reached and _first < 0.0:
			_first = _long
	elif _start != "":
		close()


func turned() -> void:
	_turns += 1


func calmed() -> void:
	_stills += 1


func close() -> void:
	if _start == "":
		return
	if on and _long >= 1.0:
		var fresh := not FileAccess.file_exists(path)
		var f := FileAccess.open(path, FileAccess.WRITE if fresh else FileAccess.READ_WRITE)
		if f:
			f.seek_end()
			if fresh:
				f.store_string("\ufeff시작,머문 시간(초),손을 뻗기까지(초),넘긴 사진,멈춰서 본 횟수\n") # 앞 글자는 엑셀이 한글을 알아보게 한다
			f.store_line("%s,%.1f,%s,%d,%d" % [_start, _long, "%.1f" % _first if _first >= 0.0 else "", _turns, _stills])
	_start = ""


## {visits, reached, seconds} — 오늘 것만
func today() -> Dictionary:
	var out := {"visits": 0, "reached": 0, "seconds": 0.0}
	if not FileAccess.file_exists(path):
		return out
	var day := Time.get_date_string_from_system()
	for line in FileAccess.get_file_as_string(path).split("\n"):
		var c := line.split(",")
		if c.size() == 5 and c[0].begins_with(day):
			out.visits += 1
			out.seconds += c[1].to_float()
			if c[2] != "":
				out.reached += 1
	if out.visits > 0:
		out.seconds /= out.visits
	return out
