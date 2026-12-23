class_name Tuio
extends RefCounted
## 센서 프로그램이 보내는 신호(TUIO 1.1, OSC/UDP) 읽기.
## /tuio/2Dcur = 벽에 닿은 손. /happiness/person 번호 x 가까움 = 벽 앞에 선 사람(깊이 카메라용, 우리가 정한 주소).

const SILENT := 3.0

var hands := {}      ## 번호 → 벽 좌표(0~1)
var people := {}     ## 번호 → {x, near, age}
var packets := 0
var _udp := PacketPeerUDP.new()
var _silent := 0.0


func open(port: int, from: String) -> bool:
	close()
	return _udp.bind(port, from) == OK


func close() -> void:
	_udp.close()
	hands.clear()
	people.clear()


func is_open() -> bool:
	return _udp.is_bound()


func poll(dt: float) -> void:
	_silent += dt
	while _udp.is_bound() and _udp.get_available_packet_count() > 0:
		read(_udp.get_packet())
		_silent = 0.0
	if _silent > SILENT:
		hands.clear()
	for id: int in people.keys():
		people[id].age += dt
		if people[id].age > SILENT:
			people.erase(id)


func read(packet: PackedByteArray) -> void:
	packets += 1
	_element(packet, 0)


func _element(b: PackedByteArray, depth: int) -> void:
	if b.size() < 8 or depth > 4:
		return
	if b.slice(0, 7).get_string_from_ascii() == "#bundle":
		var at := 16
		while at + 4 <= b.size():
			var n := b[at] << 24 | b[at + 1] << 16 | b[at + 2] << 8 | b[at + 3]
			at += 4
			if n <= 0 or at + n > b.size():
				return
			_element(b.slice(at, at + n), depth + 1)
			at += n
		return
	var s := StreamPeerBuffer.new()
	s.big_endian = true
	s.data_array = b
	var address := _text(s)
	var kinds := _text(s)
	if not kinds.begins_with(","):
		return
	var args := []
	for k in kinds.substr(1):
		match k:
			"i", "f":
				if s.get_available_bytes() < 4:
					return
				args.append(s.get_32() if k == "i" else s.get_float())
			"s": args.append(_text(s))
			_: return
	_message(address, args)


func _text(s: StreamPeerBuffer) -> String:
	var bytes := PackedByteArray()
	while s.get_available_bytes() > 0:
		var c := s.get_u8()
		if c == 0:
			break
		bytes.append(c)
	while s.get_position() % 4 != 0 and s.get_available_bytes() > 0:
		s.get_u8()
	return bytes.get_string_from_ascii()


func _message(address: String, args: Array) -> void:
	if address == "/tuio/2Dcur" and args.size() > 0:
		if args[0] is String and args[0] == "set" and args.size() >= 4 and args[1] is int and args[2] is float and args[3] is float:
			if is_finite(args[2]) and is_finite(args[3]) and (hands.has(args[1]) or hands.size() < 64):
				hands[args[1]] = Vector2(args[2], args[3])
		elif args[0] is String and args[0] == "alive":
			for id: int in hands.keys():
				if not args.slice(1).has(id):
					hands.erase(id)
	elif address == "/happiness/person" and args.size() >= 3 and args[0] is int and args[1] is float and args[2] is float:
		if is_finite(args[1]) and is_finite(args[2]) and (people.has(args[0]) or people.size() < 32):
			people[args[0]] = {"x": args[1], "near": args[2], "age": 0.0}
