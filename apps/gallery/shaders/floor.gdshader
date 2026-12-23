shader_type spatial;
render_mode unshaded, cull_back, blend_mix, depth_draw_always;
#include "res://shaders/room.gdshaderinc"

uniform int kind = 0; // 0 나무 1 콘크리트 2 테라조 3 어두운 콘크리트
uniform float gloss = 1.0;
varying vec3 wp;

void vertex() {
	wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

float line_at(float d, float width, float px) {
	return 1.0 - smoothstep(width, width + px * 1.5, d);
}

vec3 wood(vec2 p) {
	const float W = 0.16;
	const float L = 1.9;
	float row = floor(p.y / W);
	float x = p.x + hash21(vec2(row, 3.7)) * L;
	float id = floor(x / L);
	float tone = hash21(vec2(id, row));
	vec2 g = vec2(x * 1.3 + tone * 40.0, p.y * 26.0 + tone * 90.0);
	float grain = vnoise(g) * 0.6 + vnoise(g * vec2(3.0, 3.1)) * 0.4;
	vec3 c = mix(vec3(0.60, 0.485, 0.36), vec3(0.72, 0.60, 0.465), tone * 0.65 + grain * 0.35);
	c *= 0.93 + 0.12 * grain;
	float px = fwidth(p.y);
	float dy = min(fract(p.y / W), 1.0 - fract(p.y / W)) * W;
	float dx = min(fract(x / L), 1.0 - fract(x / L)) * L;
	float fade = 1.0 - smoothstep(0.01, 0.06, px);
	c *= 1.0 - 0.30 * fade * max(line_at(dy, 0.0006, px * 0.6), line_at(dx, 0.0006, fwidth(p.x) * 0.6));
	return c;
}

vec3 concrete(vec2 p, vec3 base) {
	float n = vnoise(p * 0.7) * 0.5 + vnoise(p * 2.3) * 0.3 + vnoise(p * 9.0) * 0.2;
	vec3 c = base * (0.86 + 0.26 * n);
	vec2 e = abs(fract(p / 5.0 + 0.5) - 0.5) * 5.0;
	return c * (1.0 - 0.35 * line_at(min(e.x, e.y), 0.003, fwidth(p.x) + fwidth(p.y)));
}

vec3 terrazzo(vec2 p) {
	vec3 c = vec3(0.70, 0.72, 0.69) * (0.96 + 0.06 * vnoise(p * 1.5));
	float fade = 1.0 - smoothstep(0.004, 0.02, fwidth(p.x) + fwidth(p.y));
	for (int k = 0; k < 2; k++) {
		vec2 q = p * (k == 0 ? 26.0 : 44.0);
		vec2 i = floor(q);
		vec2 o = vec2(hash21(i + 1.3), hash21(i + 7.9)) * 0.5 + 0.25;
		float r = 0.12 + 0.22 * hash21(i + 4.1);
		float m = smoothstep(r, r - 0.08, length((fract(q) - o) * vec2(1.0, 0.8 + hash21(i) * 0.8)));
		float t = hash21(i + 9.7);
		vec3 chip = t < 0.4 ? vec3(0.42, 0.45, 0.43) : t < 0.7 ? vec3(0.86, 0.85, 0.81) : vec3(0.62, 0.52, 0.43);
		c = mix(c, chip, m * fade * 0.8);
	}
	return c;
}

void fragment() {
	vec2 p = wp.xz;
	vec3 c = kind == 0 ? wood(p) : kind == 1 ? concrete(p, vec3(0.56, 0.555, 0.54)) : kind == 2 ? terrazzo(p) : concrete(p, vec3(0.20, 0.205, 0.22));
	float shade = mix(0.50, 1.0, smoothstep(0.15, 0.95, openness(p))) * part_shade(p, 0.75);
	c *= vec3(0.86 * shade) * house_light() + lamp_color * floor_pool(p) * 0.22 * lamp_gain;
	float facing = clamp(dot(NORMAL, VIEW), 0.0, 1.0);
	float mirror = mix(0.03, 0.55, pow(1.0 - facing, 3.0)) * gloss;
	ALBEDO = in_air(c, wp, CAMERA_POSITION_WORLD);
	ALPHA = 1.0 - mirror;
}
