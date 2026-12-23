shader_type canvas_item;
render_mode unshaded, blend_disabled;
uniform sampler2D from : filter_nearest, repeat_disable;

void fragment() {
	COLOR = texture(from, UV);
}
