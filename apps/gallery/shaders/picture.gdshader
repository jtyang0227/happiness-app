shader_type spatial;
render_mode unshaded, cull_back;
uniform sampler2D photo : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform float lit = 1.0;
varying float wy;

void vertex() {
	wy = (MODEL_MATRIX * vec4(VERTEX, 1.0)).y;
}

void fragment() {
	vec3 c = texture(photo, UV).rgb * mix(1.0, 0.88, UV.y);
	// 유리 안쪽 매트 그림자
	c *= mix(0.80, 1.0, smoothstep(0.0, 0.02, UV.y)) * mix(0.90, 1.0, smoothstep(0.0, 0.015, UV.x));
	c *= lit;
	ALBEDO = wy < 0.0 ? mix(c, vec3(0.33) * lit, 0.35) : c;
}
