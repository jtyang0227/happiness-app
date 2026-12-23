shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled;
// 어두운 방에서만 보이는 조명 빛줄기
uniform float power = 1.0;
global uniform float house;
global uniform float lamp_gain;

void fragment() {
	float side = pow(abs(dot(normalize(NORMAL), VIEW)), 2.2);
	float along = smoothstep(0.0, 0.06, UV.y) * pow(1.0 - UV.y, 1.4);
	ALBEDO = vec3(1.0, 0.90, 0.76);
	ALPHA = side * along * 0.085 * power * lamp_gain * smoothstep(0.85, 0.25, house);
}
