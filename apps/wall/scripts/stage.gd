class_name Stage
extends RefCounted
## 아무도 만지지 않으면 작품이 스스로 공연한다:
##   공연(3~5초) → 다음 사진으로 넘어감 → 또렷한 사진을 잠깐 → 다음 작품
## 사람이 손을 대면 그 자리에서 멈추고 비켜 준다. 손을 멈추면 사진이 또렷해지고, 조금 뒤에 다시 이어 간다.
## 화면을 만지지 않으므로 노드 없이 셈만 한다(tests/run.gd가 그대로 불러 쓴다).

signal over               ## 이 작품의 차례가 끝났다. 사진이 또렷한 동안이라 다른 작품으로 바꿔 걸어도 바뀐 줄 모른다

const FIRST := 1.0        ## 벽이 켜지고 첫 공연까지(초)
const BREATH := 0.8       ## 새 작품을 걸고 공연을 시작하기까지
const HANDS_OFF := 6.0    ## 사람이 손을 멈춘 지 이만큼 지나면 다시 스스로 공연한다
const TURNS := 3          ## 사람이 사진을 이만큼 넘기면 다음 작품
const HASTE := 0.7        ## 공연이 끝난 뒤 사진이 또렷해지기 시작할 때까지. 사람이 만질 때는 Mood.STILL_AFTER
const PATIENCE := 8.0     ## 다음 사진이 안 오면 이만큼 더 기다리다 그냥 시작한다
const ROUND := 12         ## 아무도 만지지 않은 채 이만큼 공연했으면
const SOON := 0.001       ## 고른 사진이 걸렸고, 앞 사진이 또렷해지면 바로 시작한다
const SELDOM := 22.0      ## 그다음부터는 이만큼씩 쉬어 가며

var acts := Acts.new()
var press := Press.new()
var tempo := 1.2          ## 공연과 공연 사이에 또렷한 사진을 보여 주는 시간(초)
var tired := false        ## 이 작품이 지금 기기에 버겁다. 사진이 또렷해지는 대로 넘어간다
var idle := 99.0          ## 사람이 손을 멈춘 지 몇 초째
var _kind := ""
var _part := "rest"       ## rest(다음 공연을 기다림) → act(공연) → after(사진이 넘어가 또렷해지기를 기다림)
var _wait := FIRST
var _turns := 0
var _shows := 0           ## 사람 없이 이어진 공연
var _skip := false
var _gift := -1.0         ## 보는 사람이 고른 사진을 처음 보여 주는 중. 0 = 하던 것을 접고 사진이 걸리기를 기다림, 그 뒤로는 가운데를 누르고 있는 시간


## 이 작품을 새로 걸었다. wait초 뒤에 공연을 시작한다
func begin(kind: String, wait := BREATH) -> void:
	_kind = kind
	_part = "rest"
	_wait = wait
	_turns = 0
	tired = false
	acts.stop()


## 하던 것을 접고 바로 다음 작품으로(화면의 "다음 작품" 단추)
func skip(mood: Mood) -> void:
	_skip = true
	_shows = 0
	idle = 99.0
	acts.stop()
	mood.hurry()


## 보는 사람이 사진을 골랐다: 하던 것을 접고 그 사진이 뒤에 걸리기를 기다린다
func fold(mood: Mood) -> void:
	if _gift == 0.0:
		return
	_gift = 0.0
	_skip = false
	_shows = 0
	_turns = 0
	acts.stop()
	mood.hurry()


## 고른 사진이 뒤에 걸렸다. 가운데를 꾹 눌렀다 놓은 것처럼 그 사진이 번져 나온다
func reveal(mood: Mood) -> void:
	fold(mood)
	_gift = SOON


## 사진 한 장이 다 넘어갔다
func turned() -> void:
	_turns += 1


## down: 지금 누르고 있는 손 → 자리(벽 0~1). moved: 방금 움직인 손이 있다. 돌려주는 것은 여기서 움직이는 손들의 이름
func tick(dt: float, hands: Hands, mood: Mood, down := {}, moved := false) -> Array:
	idle = 0.0 if moved or not down.is_empty() else idle + dt
	if _gift > SOON:
		down = down.merged({"gift": Vector2(0.5, 0.5)})
	press.tick(dt, hands, down)
	if press.burst.x >= 0.0:
		mood.spread(Vector2(press.burst.x * hands.aspect, press.burst.y))
		press.burst = Vector2(-1, -1)
	_go(dt, hands, mood)
	acts.tick(dt, hands)
	return press.ids() + acts.ids()


func _go(dt: float, hands: Hands, mood: Mood) -> void:
	var sharp := mood.calm >= 1.0
	if _skip:
		if sharp:
			_skip = false
			mood.settle()
			over.emit()
			_wait = 0.15
		return
	if _gift >= 0.0:
		if _gift == 0.0 or _gift == SOON and not sharp:
			return
		if _gift == SOON:
			mood.settle()
		_gift += dt
		if _gift > Press.HOLD_AFTER + 0.5:
			_gift = -1.0
			_part = "after"
			_wait = tempo
		return
	if idle < HANDS_OFF:
		acts.stop()
		_shows = 0
		_part = "after"
		_wait = 0.0
		mood.still_after = Mood.STILL_AFTER
		if sharp and (_turns >= TURNS or tired):
			over.emit()
		return
	mood.still_after = HASTE
	match _part:
		"rest":
			_wait -= dt
			if sharp and _wait <= 0.0 and (mood.ready or _wait < -PATIENCE):
				_part = "act"
				_turns = 0
				acts.begin(_kind, hands.aspect)
		"act":
			if not acts.on:
				if _turns == 0 and mood.front.z < 0.0: # 손길만으로 다 못 채웠으면 마지막 자리에서 번지게
					mood.spread(Vector2(acts.last.x * hands.aspect, acts.last.y))
				_shows += 1
				_part = "after"
				_wait = SELDOM if _shows >= ROUND else tempo
		"after":
			if sharp:
				_wait -= dt
				if _wait <= 0.0:
					over.emit()
