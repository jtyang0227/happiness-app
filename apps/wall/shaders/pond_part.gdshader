shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 물살 2 — 물은 눌러 담을 수 없다. 한 칸에 몰리는 양(g)을 재고 지난 프레임의 수압(r)에서 시작한다. ba = 물살
uniform sampler2D flow : filter_nearest, repeat_disable;
uniform sampler2D press : filter_nearest, repeat_disable;

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	ivec2 m = textureSize(flow, 0) - 1;
	vec2 v = texelFetch(flow, c, 0).xy;
	float l = texelFetch(flow, ivec2(max(c.x - 1, 0), c.y), 0).x;
	float r = texelFetch(flow, ivec2(min(c.x + 1, m.x), c.y), 0).x;
	float t = texelFetch(flow, ivec2(c.x, max(c.y - 1, 0)), 0).y;
	float b = texelFetch(flow, ivec2(c.x, min(c.y + 1, m.y)), 0).y;
	COLOR = vec4(texelFetch(press, c, 0).r * .97, .5 * (r - l + b - t), v);
}
