class_name Acts
extends RefCounted
## 아무도 만지지 않을 때 작품이 스스로 하는 공연. 정해 둔 것은 보이지 않는 손의 길뿐이고, 물과 모래와 나비는 그때그때 새로 셈한다.
## 그래서 같은 공연도 볼 때마다 다르다. 길도 부를 때마다 좌우를 뒤집고 조금 비켜 간다.

## 손길 한 줄: [언제(초), 얼마 동안, 손 크기, 종류, …]. 자리는 벽의 0~1, 크기와 그림은 벽의 짧은 쪽을 1로 본다
##   path  [점들]                          점들을 부드럽게 지나간다. 벽 밖을 지나가면 만지지 않고 깨우기만 한다
##   draw  가운데, [점들]                   가운데를 (0, 0)으로 둔 그림. 세로로 긴 벽에서도 찌그러지지 않는다
##   ring  가운데, 처음 크기, 끝 크기, 바퀴, 처음 각도(바퀴로)
##   eight 가운데, 너비, 높이, 바퀴         누운 8자. 세로로 긴 벽에서는 세워서
const WAYS := {
	"prints": [ # 두 손으로 가운데를 휘저어 감아올린다
		[0.0, 2.6, .15, "ring", Vector2(.5, .5), .12, .44, 1.3, .0],
		[0.0, 2.6, .15, "ring", Vector2(.5, .5), .12, .44, 1.3, .5]],
	"blocks": [ # 가운데를 지그시 밀어 올렸다가 네 귀퉁이로 밀어낸다
		[0.0, 1.5, .22, "eight", Vector2(.5, .5), .035, .02, .9],
		[1.25, 1.15, .16, "path", [Vector2(.46, .46), Vector2(.32, .34), Vector2(.06, .08)]],
		[1.25, 1.15, .16, "path", [Vector2(.54, .54), Vector2(.68, .66), Vector2(.94, .92)]],
		[1.85, 1.15, .16, "path", [Vector2(.54, .46), Vector2(.68, .34), Vector2(.94, .08)]],
		[1.85, 1.15, .16, "path", [Vector2(.46, .54), Vector2(.32, .66), Vector2(.06, .92)]]],
	"kaleido": [ # 두 손으로 통을 잡고 벌렸다 좁히며 돌린다
		[0.0, 3.6, .15, "ring", Vector2(.5, .5), .22, .38, .85, .02],
		[0.0, 3.6, .15, "ring", Vector2(.5, .5), .22, .38, .85, .52]],
	"sand": [ # 두 팔로 감아 든다
		[0.0, 3.4, .13, "ring", Vector2(.5, .5), .46, .10, 2.1, .0],
		[0.0, 3.4, .13, "ring", Vector2(.5, .5), .46, .10, 2.1, .5]],
	"pond": [
		[0.0, 3.6, .13, "eight", Vector2(.5, .5), .62, .24, 1.25],
		[2.9, 1.5, .13, "path", [Vector2(.12, .84), Vector2(.42, .74), Vector2(.8, .86)]]],
	"silk": [ # 가운데를 열고, 아래를 훑어 물결을 보낸다
		[0.0, 1.9, .15, "path", [Vector2(.47, .54), Vector2(.3, .46), Vector2(.05, .5)]],
		[0.0, 1.9, .15, "path", [Vector2(.53, .54), Vector2(.7, .46), Vector2(.95, .5)]],
		[2.3, 1.9, .15, "path", [Vector2(.06, .72), Vector2(.5, .82), Vector2(.94, .66)]]],
	"pane": [ # 김이 서리면 손가락으로 웃는 얼굴을 그린다. 물이 쏟아져 씻어 간다
		[0.0, 2.4, .10, "path", [Vector2(.3, -.4), Vector2(.7, -.4), Vector2(.3, -.4), Vector2(.7, -.4)]],
		[2.4, 1.25, .048, "ring", Vector2(.5, .47), .30, .30, 1.03, -.30],
		[3.75, .20, .060, "draw", Vector2(.5, .47), [Vector2(-.11, -.13), Vector2(-.11, -.035)]],
		[4.05, .20, .060, "draw", Vector2(.5, .47), [Vector2(.11, -.13), Vector2(.11, -.035)]],
		[4.35, .65, .048, "draw", Vector2(.5, .47), [Vector2(-.165, .055), Vector2(-.10, .145), Vector2(0, .175), Vector2(.10, .145), Vector2(.165, .055)]],
		[5.0, 1.1, .10, "path", [Vector2(.35, -.4), Vector2(.65, -.4)]]],
	"scales": [ # 비스듬히 세 번 쓸어 올린다
		[0.0, 1.3, .16, "path", [Vector2(.02, .66), Vector2(.24, .34), Vector2(.5, .06)]],
		[0.8, 1.5, .16, "path", [Vector2(.14, .96), Vector2(.48, .52), Vector2(.84, .05)]],
		[1.7, 1.3, .16, "path", [Vector2(.5, .96), Vector2(.76, .68), Vector2(.98, .34)]]],
	"ink": [ # 붓을 한 번도 떼지 않고 동그라미
		[0.0, 2.9, .115, "ring", Vector2(.5, .48), .34, .33, 1.06, .36]],
	"strings": [
		[0.0, 2.3, .12, "path", [Vector2(.03, .52), Vector2(.4, .44), Vector2(.97, .5)]],
		[2.7, 1.5, .12, "path", [Vector2(.97, .56), Vector2(.7, .5), Vector2(.34, .56)]]],
	"oil": [ # 가운데부터 바깥으로 둘러 가며 바른다
		[0.0, .62, .12, "path", [Vector2(.30, .56), Vector2(.34, .36), Vector2(.48, .26)]],
		[.45, .62, .12, "path", [Vector2(.52, .25), Vector2(.67, .34), Vector2(.70, .52)]],
		[.90, .62, .12, "path", [Vector2(.70, .58), Vector2(.64, .74), Vector2(.48, .76)]],
		[1.35, .62, .12, "path", [Vector2(.44, .75), Vector2(.32, .68), Vector2(.36, .50)]],
		[1.80, .70, .12, "path", [Vector2(.18, .86), Vector2(.09, .56), Vector2(.18, .22)]],
		[2.30, .70, .12, "path", [Vector2(.24, .12), Vector2(.52, .08), Vector2(.78, .14)]],
		[2.80, .70, .12, "path", [Vector2(.84, .20), Vector2(.92, .50), Vector2(.84, .82)]],
		[3.30, .70, .12, "path", [Vector2(.78, .92), Vector2(.50, .95), Vector2(.24, .9)]]],
	"wings": [ # 가운데서 양쪽으로 날려 보낸다
		[0.0, 1.5, .15, "path", [Vector2(.48, .74), Vector2(.3, .56), Vector2(.12, .2)]],
		[0.0, 1.5, .15, "path", [Vector2(.52, .74), Vector2(.7, .56), Vector2(.88, .2)]],
		[1.9, 1.5, .15, "path", [Vector2(.1, .84), Vector2(.5, .72), Vector2(.9, .84)]]],
	"darkroom": [ # 두 줄로 약을 붓는다
		[0.0, 2.8, .14, "path", [Vector2(.16, .1), Vector2(.32, .34), Vector2(.26, .7)]],
		[1.3, 2.8, .14, "path", [Vector2(.66, .08), Vector2(.6, .4), Vector2(.74, .74)]]],
}

## 같은 작품이 다시 돌아오면 이 길로. 두 길을 번갈아 간다
const AGAIN := {
	"prints": [ # 양쪽 끝에서 쓸어 와 가운데에서 만나 위로 뿜는다
		[0.0, 2.7, .15, "path", [Vector2(.04, .72), Vector2(.24, .66), Vector2(.45, .56), Vector2(.44, .10)]],
		[0.0, 2.7, .15, "path", [Vector2(.96, .72), Vector2(.76, .66), Vector2(.55, .56), Vector2(.56, .10)]]],
	"blocks": [ # 세 줄로 나란히 굴러 지나간다
		[0.0, 2.2, .17, "path", [Vector2(.03, .50), Vector2(.5, .47), Vector2(.97, .50)]],
		[0.45, 2.2, .17, "path", [Vector2(.03, .17), Vector2(.5, .14), Vector2(.97, .18)]],
		[0.9, 2.2, .17, "path", [Vector2(.03, .84), Vector2(.5, .86), Vector2(.97, .83)]]],
	"kaleido": [ # 벌렸던 두 손을 모으며 반대로 돌린다
		[0.0, 3.6, .15, "ring", Vector2(.5, .5), .42, .14, -.95, .27],
		[0.0, 3.6, .15, "ring", Vector2(.5, .5), .42, .14, -.95, .77]],
	"sand": [ # 바람이 세 번 훑고 간다
		[0.0, 2.4, .13, "path", [Vector2(.02, .62), Vector2(.26, .38), Vector2(.5, .60), Vector2(.75, .36), Vector2(.98, .56)]],
		[1.5, 1.8, .13, "path", [Vector2(.98, .22), Vector2(.66, .14), Vector2(.34, .26), Vector2(.02, .16)]],
		[2.6, 1.7, .13, "path", [Vector2(.04, .90), Vector2(.36, .82), Vector2(.68, .92), Vector2(.97, .82)]]],
	"pond": [ # 빗방울이 여기저기 떨어지다가, 가운데에서 큰 물결이 인다
		[0.0, .18, .07, "draw", Vector2(.24, .30), [Vector2(0, 0), Vector2(.02, .05)]],
		[0.4, .18, .07, "draw", Vector2(.70, .58), [Vector2(0, 0), Vector2(-.02, .05)]],
		[0.75, .18, .07, "draw", Vector2(.42, .76), [Vector2(0, 0), Vector2(.02, .05)]],
		[1.0, .18, .07, "draw", Vector2(.84, .24), [Vector2(0, 0), Vector2(.02, .05)]],
		[1.2, .18, .07, "draw", Vector2(.14, .66), [Vector2(0, 0), Vector2(-.02, .05)]],
		[1.35, .18, .07, "draw", Vector2(.56, .22), [Vector2(0, 0), Vector2(.02, .05)]],
		[1.5, .18, .07, "draw", Vector2(.90, .74), [Vector2(0, 0), Vector2(-.02, .05)]],
		[1.8, 2.0, .15, "ring", Vector2(.5, .5), .05, .52, 1.6, .0]],
	"silk": [ # 귀퉁이를 잡고 비스듬히 걷어 낸다
		[0.0, 2.2, .16, "path", [Vector2(.97, .06), Vector2(.70, .26), Vector2(.36, .58), Vector2(.04, .94)]],
		[1.7, 1.7, .15, "path", [Vector2(.10, .20), Vector2(.36, .30), Vector2(.62, .16)]],
		[2.3, 1.7, .15, "path", [Vector2(.42, .90), Vector2(.68, .74), Vector2(.95, .66)]]],
	"pane": [ # 이번에는 하트
		[0.0, 2.4, .10, "path", [Vector2(.3, -.4), Vector2(.7, -.4), Vector2(.3, -.4), Vector2(.7, -.4)]],
		[2.4, 1.0, .052, "draw", Vector2(.5, .47), [Vector2(0, -.10), Vector2(-.07, -.20), Vector2(-.19, -.21), Vector2(-.26, -.10), Vector2(-.20, .05), Vector2(-.09, .17), Vector2(0, .26)]],
		[3.6, 1.0, .052, "draw", Vector2(.5, .47), [Vector2(0, -.10), Vector2(.07, -.20), Vector2(.19, -.21), Vector2(.26, -.10), Vector2(.20, .05), Vector2(.09, .17), Vector2(0, .26)]],
		[4.8, 1.1, .10, "path", [Vector2(.35, -.4), Vector2(.65, -.4)]]],
	"scales": [ # 가운데에서 동그랗게 번져 나간다
		[0.0, 3.0, .15, "ring", Vector2(.5, .5), .05, .50, 1.7, .0],
		[0.0, 3.0, .15, "ring", Vector2(.5, .5), .05, .50, 1.7, .5]],
	"ink": [ # 한 붓에 산줄기를 긋고, 그 아래에 물을 친다
		[0.0, 3.0, .11, "path", [Vector2(.04, .66), Vector2(.20, .36), Vector2(.31, .52), Vector2(.50, .17), Vector2(.67, .50), Vector2(.79, .35), Vector2(.96, .62)]],
		[3.1, 1.2, .10, "path", [Vector2(.12, .86), Vector2(.5, .82), Vector2(.88, .87)]]],
	"strings": [ # 가운데에서 양쪽으로 갈라 뜯고, 끝에서 되돌아온다
		[0.0, 1.7, .12, "path", [Vector2(.49, .5), Vector2(.28, .40), Vector2(.03, .48)]],
		[0.0, 1.7, .12, "path", [Vector2(.51, .5), Vector2(.72, .60), Vector2(.97, .52)]],
		[2.2, 1.9, .12, "path", [Vector2(.03, .60), Vector2(.36, .66), Vector2(.7, .56)]]],
	"oil": [ # 소용돌이 둘
		[0.0, 2.2, .12, "ring", Vector2(.31, .42), .03, .27, 2.1, .1],
		[1.4, 2.2, .12, "ring", Vector2(.71, .56), .03, .29, -2.1, .6],
		[3.3, 1.0, .12, "path", [Vector2(.06, .90), Vector2(.34, .93), Vector2(.60, .92)]],
		[3.6, 1.0, .12, "path", [Vector2(.94, .10), Vector2(.72, .08), Vector2(.50, .10)]]],
	"wings": [ # 나선을 그리며 하늘로 올려 보낸다
		[0.0, 3.0, .15, "path", [Vector2(.08, .92), Vector2(.42, .86), Vector2(.72, .68), Vector2(.58, .44), Vector2(.30, .40), Vector2(.32, .18), Vector2(.60, .06)]],
		[1.3, 1.7, .15, "path", [Vector2(.95, .94), Vector2(.86, .60), Vector2(.94, .20)]]],
	"darkroom": [ # 넓은 붓으로 세 번 바른다
		[0.0, 1.25, .16, "path", [Vector2(.04, .19), Vector2(.5, .16), Vector2(.96, .21)]],
		[1.1, 1.25, .16, "path", [Vector2(.96, .50), Vector2(.5, .53), Vector2(.04, .48)]],
		[2.2, 1.25, .16, "path", [Vector2(.04, .82), Vector2(.5, .80), Vector2(.96, .84)]]],
}

var on := false                   ## 공연하는 중
var kind := ""
var last := Vector2(0.5, 0.5)     ## 손이 마지막으로 지나간 자리(벽 0~1)
var turn := 0                     ## 첫 공연을 어느 길로 할지(0 첫 번째, 1 두 번째)
var times := {}                   ## 작품 → 지금까지 한 공연 수. 할 때마다 두 길을 번갈아 간다
var _at := 0.0
var _big := 1.0                   ## 벽이 길쭉한 만큼 손도 크게
var _rush := 1.0
var _way: Array = []
var _lines := {}                  ## 줄 번호 → 구운 길
var _flip := false
var _shift := Vector2.ZERO
var _aspect := 16.0 / 9.0


func begin(piece: String, aspect: float) -> void:
	kind = piece if WAYS.has(piece) else "sand"
	on = true
	_at = 0.0
	_aspect = aspect
	_big = clampf(sqrt(aspect / 1.6), 0.86, 1.3)
	_way = ways(kind)[(turn + times.get(kind, 0)) % 2]
	times[kind] = times.get(kind, 0) + 1
	_flip = randf() < 0.5
	_shift = Vector2(randf_range(-.03, .03), randf_range(-.03, .03))
	_rush = randf_range(0.92, 1.08)
	_lines.clear()
	for i in _way.size():
		var w: Array = _way[i]
		if w[3] == "path":
			_lines[i] = _line(w[4].map(_place))
		elif w[3] == "draw":
			_lines[i] = _line(w[5].map(func(p: Vector2) -> Vector2: return _place(w[4]) + p * _short()))


static func ways(piece: String) -> Array:
	return [WAYS[piece], AGAIN[piece]]


## 이 공연이 걸리는 시간(초)
static func long(piece: String, turn := 0) -> float:
	var most := 0.0
	for w: Array in ways(piece)[turn]:
		most = maxf(most, w[0] + w[1])
	return most


func stop() -> void:
	on = false


## 지금 나와 있는 손들의 이름
func ids() -> Array:
	var a := []
	if on:
		for i in _way.size():
			if _at >= _way[i][0] and _at <= _way[i][0] + _way[i][1]:
				a.append("act%d" % i)
	return a


func tick(dt: float, hands: Hands) -> void:
	if not on:
		return
	_at += dt * _rush
	var left := false
	for i in _way.size():
		var w: Array = _way[i]
		var t: float = (_at - w[0]) / w[1]
		if t < 0.0:
			left = true
		elif t <= 1.0:
			left = true
			last = _spot(i, w, t)
			hands.put("act%d" % i, last, w[2] * (_big if w[2] > 0.08 else _short()))
	on = left


func _spot(i: int, w: Array, t: float) -> Vector2:
	var p := Vector2.ZERO
	match w[3]:
		"path", "draw":
			var c: Curve2D = _lines[i]
			p = c.sample_baked(c.get_baked_length() * _ease(t)) / 1000.0
		"ring":
			var a: float = (w[8] + w[7] * _ease(t)) * TAU
			p = _place(w[4]) + Vector2(cos(a), sin(a)) * lerpf(w[5], w[6], t) * _short()
		"eight":
			var a: float = _ease(t) * w[7] * TAU
			p = _place(w[4]) + (Vector2(sin(a) * w[5], sin(a * 2.0) * w[6]) if _aspect >= 1.0 else Vector2(sin(a * 2.0) * w[6] * 1.2 * _aspect, sin(a) * w[5] * 0.56))
	p = Vector2(p.x / _aspect, p.y) + _shift
	return Vector2(1.0 - p.x if _flip else p.x, p.y)


## 손은 천천히 떠나 천천히 멎는다. 가운데에서는 고르게 간다
func _ease(t: float) -> float:
	return lerpf(t, smoothstep(0.0, 1.0, t), 0.6)


func _short() -> float:
	return minf(1.0, _aspect)


func _place(uv: Vector2) -> Vector2:
	return Vector2(uv.x * _aspect, uv.y)


func _line(points: Array) -> Curve2D:
	var c := Curve2D.new()
	for i in points.size():
		var way: Vector2 = (points[mini(i + 1, points.size() - 1)] - points[maxi(i - 1, 0)]) * 0.2
		c.add_point(points[i] * 1000.0, -way * 1000.0, way * 1000.0)
	return c
