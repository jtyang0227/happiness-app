class_name EffectsCard
extends SidePanel
## 빛 효과를 하나씩 켜고 끄는 판. 누르는 즉시 옆의 전시장에 보인다.

signal turned(id: String, on: bool)
signal reset


func open(on: Dictionary) -> void:
	var at := _scroll.scroll_vertical if visible else 0
	_start()
	_box.add_child(_line("빛 효과", 22, true))
	_box.add_child(_line("작품 앞에 서면 사진 색은 그대로예요. 사진을 가리는 효과는 저절로 걷혀요.", 14, false, SOFT))
	for it: Dictionary in Effects.LIST:
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 12)
		var words := VBoxContainer.new()
		words.add_theme_constant_override("separation", 0)
		words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		words.alignment = BoxContainer.ALIGNMENT_CENTER
		words.add_child(_line(it.name, 16, true))
		words.add_child(_line(it.about, 13, false, SOFT))
		row.add_child(words)
		var b := _do("켜짐" if on[it.id] else "꺼짐", on[it.id], turned.emit.bind(it.id, not on[it.id]))
		b.name = it.id
		b.custom_minimum_size.x = 78
		b.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		row.add_child(b)
		_box.add_child(row)
	_row([_do("처음대로", false, reset.emit), _do("닫기", true, close)])
	_show()
	_scroll.set_deferred("scroll_vertical", at)
