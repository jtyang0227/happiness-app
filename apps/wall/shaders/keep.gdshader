shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 다음 프레임에 읽으려고 그대로 베껴 둔다
uniform sampler2D from : filter_nearest, repeat_disable;

void fragment() {
	COLOR = textureLod(from, UV, 0.0);
}
