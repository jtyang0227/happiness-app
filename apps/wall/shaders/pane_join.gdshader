shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 움직인 물방울을 새 칸에 다시 적는다. 한 칸에 둘이 들어오면 하나가 된다
#include "common.gdshaderinc"
#include "pane_common.gdshaderinc"

uniform sampler2D from : filter_nearest, repeat_disable;

void fragment() {
	vec2 at = floor(UV * vec2(cells.x * 2.0, cells.y));
	float side = step(cells.x, at.x);
	vec2 c = at - vec2(side * cells.x, 0.0);
	vec2 sum = vec2(0.0);
	float bulk = 0.0;
	float most = 0.0;
	float fast = 0.0;
	float met = 0.0;
	vec2 who = vec2(0.0);
	for (int i = 0; i < 9; i++) {
		vec2 o = vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
		vec4 m = big(from, c + o, 0.0);
		vec2 q = o + m.xy;
		if (m.z <= 0.0 || q.x < 0.0 || q.y < 0.0 || q.x >= 1.0 || q.y >= 1.0) continue;
		float w = m.z * m.z * m.z;
		bulk += w;
		sum += q * w;
		met += 1.0;
		if (m.z > most) {
			most = m.z;
			fast = m.w;
			who = o;
		}
	}
	vec4 b = vec4(0.0);
	if (bulk > 0.0) {
		b = big(from, c + who, 1.0);
		if (met > 1.5) b.y = 1.0;
	}
	COLOR = side > .5 ? b : bulk > 0.0 ? vec4(sum / bulk, min(pow(bulk, 1.0 / 3.0), .0265), fast) : vec4(0.0);
}
