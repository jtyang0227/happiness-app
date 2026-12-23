shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled;
// 천장 긴 조명에서 천장으로 번지는 빛
global uniform float house;
global uniform float fx_bloom;

void fragment() {
	vec2 q = (UV - 0.5) * vec2(3.2, 1.3); // m
	float d = length(vec2(max(abs(q.x) - 0.95, 0.0), q.y));
	ALBEDO = vec3(1.0, 0.95, 0.86);
	ALPHA = pow(max(1.0 - d / 0.65, 0.0), 2.6) * 0.42 * fx_bloom * min(house * 1.3, 1.0);
}
