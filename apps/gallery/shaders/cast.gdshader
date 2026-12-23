shader_type spatial;
render_mode unshaded, cull_back, blend_mix, depth_draw_never, shadows_disabled;
// 그림자 — 발은 또렷하고 멀어질수록 흐려지며, 빛의 반대쪽으로 눕는다. 발은 위쪽(UV.y 0)
uniform float strength = 0.0;
global uniform float fx_shadow;

void fragment() {
	float down = UV.y;
	float x = abs(UV.x - 0.5) * 2.0;
	float body = mix(0.30, 0.52, smoothstep(0.0, 0.30, down)) * mix(1.0, 0.62, smoothstep(0.72, 0.92, down)); // 다리 · 몸 · 머리
	float soft = mix(0.10, 0.42, down);
	ALBEDO = vec3(0.040, 0.036, 0.040);
	ALPHA = strength * fx_shadow * (1.0 - smoothstep(body - soft * 0.5, body + soft, x)) * smoothstep(0.0, 0.03, down) * pow(1.0 - down, 0.75);
}
