shader_type spatial;
render_mode unshaded, cull_back, blend_mix, depth_draw_never, shadows_disabled;
uniform vec2 size = vec2(1.0);
uniform vec2 inner = vec2(0.5);
uniform float blur = 0.1;
uniform float strength = 0.5;
global uniform float fx_shadow;

void fragment() {
	vec2 q = max(abs((UV - 0.5) * size) - inner * 0.5 + blur * 0.5, vec2(0.0));
	ALBEDO = vec3(0.05, 0.045, 0.04);
	ALPHA = strength * fx_shadow * (1.0 - smoothstep(0.0, blur, length(q)));
}
