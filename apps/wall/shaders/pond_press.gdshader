shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 물살 3 — 수압을 이웃과 고르게. 한 번에 두 걸음씩 푼다
uniform sampler2D from : filter_nearest, repeat_disable;

vec2 at(ivec2 c, ivec2 m) {
	return texelFetch(from, clamp(c, ivec2(0), m), 0).rg;
}

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	ivec2 m = textureSize(from, 0) - 1;
	vec4 s = texelFetch(from, c, 0);
	vec2 l = at(c - ivec2(1, 0), m), r = at(c + ivec2(1, 0), m), t = at(c - ivec2(0, 1), m), b = at(c + ivec2(0, 1), m);
	float ring = 4.0 * s.r;
	ring += 2.0 * (at(c + ivec2(1, 1), m).r + at(c + ivec2(-1, 1), m).r + at(c + ivec2(1, -1), m).r + at(c - ivec2(1, 1), m).r);
	ring += at(c + ivec2(2, 0), m).r + at(c - ivec2(2, 0), m).r + at(c + ivec2(0, 2), m).r + at(c - ivec2(0, 2), m).r;
	COLOR = vec4((ring - l.g - r.g - t.g - b.g) / 16.0 - s.g * .25, s.gba);
}
