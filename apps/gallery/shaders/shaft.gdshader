shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled;
// 유리문으로 비껴 드는 햇살 — 공기 중의 빛(ground 0)과 바닥에 떨어진 빛(ground 1)
uniform float ground = 0.0;
global uniform float dusk;
global uniform float fx_rays;

void fragment() {
	float evening = smoothstep(0.0, 0.5, dusk);
	float night = smoothstep(0.5, 1.0, dusk);
	ALBEDO = mix(vec3(1.0, 0.96, 0.88), vec3(1.0, 0.66, 0.36), evening);
	float a;
	if (ground > 0.5) {
		float side = smoothstep(0.0, 0.16, UV.x) * smoothstep(1.0, 0.84, UV.x);
		float bar = 1.0 - 0.55 * smoothstep(0.05, 0.015, abs(UV.x - 0.5)); // 문살 그림자
		a = side * bar * pow(1.0 - UV.y, 1.3) * smoothstep(0.0, 0.05, UV.y) * 0.40;
	} else {
		a = pow(1.0 - UV.x, 1.6) * smoothstep(0.0, 0.25, UV.y) * smoothstep(1.0, 0.75, UV.y) * 0.050;
	}
	ALPHA = a * fx_rays * mix(0.45, 1.0, evening) * (1.0 - night);
}
