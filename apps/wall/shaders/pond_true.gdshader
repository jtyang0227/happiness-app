shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 물살 4 — 수압이 미는 만큼 물살을 고친다. 이제 어디서도 물이 생기거나 사라지지 않는다
uniform sampler2D from : filter_nearest, repeat_disable;

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	ivec2 m = textureSize(from, 0) - 1;
	vec4 s = texelFetch(from, c, 0);
	float l = texelFetch(from, ivec2(max(c.x - 1, 0), c.y), 0).r;
	float r = texelFetch(from, ivec2(min(c.x + 1, m.x), c.y), 0).r;
	float t = texelFetch(from, ivec2(c.x, max(c.y - 1, 0)), 0).r;
	float b = texelFetch(from, ivec2(c.x, min(c.y + 1, m.y)), 0).r;
	COLOR = vec4(s.ba - .5 * vec2(r - l, b - t), 0.0, 1.0);
}
