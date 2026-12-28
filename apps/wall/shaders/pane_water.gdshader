shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 물방울의 모양 — r 높이, g 덮은 정도, b 크기. 가까운 방울끼리는 물처럼 이어진다
#include "common.gdshaderinc"
#include "pane_common.gdshaderinc"

uniform sampler2D state : filter_nearest, repeat_disable;
uniform sampler2D bead : filter_nearest, repeat_disable;
uniform vec2 dots = vec2(1280.0, 720.0);
uniform float clock = 0.0;

void fragment() {
	vec2 p = UV * vec2(aspect, 1.0);
	float sum = 0.0;
	float size = 0.0;
	float low = 0.0;
	vec2 cell = floor(p / CELL + vec2(0.0, 1.0));
	// 미끄러지는 방울의 꼬리는 위로 길다. 그래서 아래로 두 줄까지 본다
	for (int i = 0; i < 12; i++) {
		vec2 n = cell + vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
		vec4 a = big(state, n, 0.0);
		if (a.z <= 0.0) continue;
		vec2 d = p - place(n, a.xy);
		if (abs(d.x) > a.z * 1.9 || d.y > a.z * 1.6) continue;
		vec4 b = big(state, n, 1.0);
		float run = b.z;
		d.x -= d.y * b.w;
		vec2 q = d / a.z;
		float turn = b.x * 6.283;
		vec2 u = q / max(length(q), 1e-3);
		vec2 two = vec2(u.x * u.x - u.y * u.y, 2.0 * u.x * u.y);
		float three = u.x * (u.x * u.x - 3.0 * u.y * u.y);
		float lump = .10 * dot(two, vec2(cos(turn), sin(turn))) + .034 * three * cos(turn * 5.0) + .045 * dot(two * two - .5, vec2(sin(turn * 3.0), cos(turn * 7.0)));
		q *= 1.0 + lump * (1.0 - .7 * run) + .13 * b.y * b.y * sin(clock * 41.0 + turn) * two.x;
		float tail = min(run * 1.7, .049 / a.z - 1.0);
		if (q.y < 0.0) {
			q.x *= 1.0 + .75 * run * min(-q.y / (1.0 + tail), 1.4);
			q.y /= 1.0 + tail;
		}
		float f = max(1.0 - .5 * dot(q, q), 0.0);
		f *= f;
		sum += f;
		size += f * a.z;
		low += f * q.y;
	}
	vec2 here = floor(p / BEAD);
	for (int i = 0; i < 9; i++) {
		vec2 n = here + vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
		vec4 s = textureLod(bead, (n + .5) / beads, 0.0);
		if (s.r < .0005) continue;
		vec2 q = (p - seat(n)) / s.r;
		q.x *= .92 + .22 * s.b;
		float f = max(1.0 - .5 * dot(q, q), 0.0);
		f *= f;
		sum += f;
		size += f * s.r;
		low += f * q.y;
	}
	if (sum > 1e-4) {
		size /= sum;
		low /= sum;
		float s = 2.0 * sqrt(sum) - 1.0;
		float edge_px = 2.0 / (dots.y * size);
		float cover = clamp(s / edge_px + .5, 0.0, 1.0) * smoothstep(.0005, .0014, size);
		float high = size * (sqrt(.21 + max(s, 0.0)) - .458) * (1.0 + .30 * low);
		COLOR = vec4(max(high, 0.0), cover, size, 1.0);
	} else {
		COLOR = vec4(0.0);
	}
}
