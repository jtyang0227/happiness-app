shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 암실 1 — 인화지에 맺히는 상과 그 위를 흐르는 현상액.
// r = 어느 사진이 맺혔나(0·1), g = 현상액의 짙기, b = 맺힌 것이 보이는 정도(손이 멎으면 씻겨 0이 된다)
#include "common.gdshaderinc"
#include "sample.gdshaderinc"

uniform sampler2D prev : filter_linear, repeat_disable;
uniform sampler2D flow : filter_linear, repeat_disable;
uniform vec4 hands[16];  // x, y, 크기, 세기
uniform vec4 pushes[16]; // 빠르기 x y, 지난 걸음 x y
uniform int count = 0;
uniform vec4 front;
uniform vec2 cells = vec2(853.0, 480.0);
uniform float aspect = 1.777;
uniform float dt = 0.016;
uniform float goal = 1.0;
uniform float locked = 0.0;
uniform float hush = 0.0;
uniform float calm = 0.0;
uniform float fresh = 0.0;

const float LONG = .80; // 물결이 닿은 자리에서 상이 다 맺힐 때까지 물결이 가는 거리
const float STEP = .02; // 상이 옆으로 배는 것을 재는 거리(벽 높이)
const float SOAK = 34.0; // 옆으로 배는 빠르기

float done_at(ivec2 at) {
	float r = texelFetch(prev, clamp(at, ivec2(0), ivec2(cells) - 1), 0).r;
	return mix(1.0 - r, r, goal);
}

void fragment() {
	vec2 k = vec2(aspect, 1.0);
	vec2 p = UV * k;
	ivec2 here = ivec2(FRAGCOORD.xy);
	vec4 s = texelFetch(prev, here, 0);
	float t = mix(1.0 - s.r, s.r, goal);
	float seen = s.b;

	// 현상액은 물살에 실려 가고, 인화지에 맺힌 상은 그 자리에 있다
	vec2 v = texture(flow, UV).xy;
	vec2 way = texture(flow, UV - .5 * dt * v / k).xy;
	vec2 from = UV - dt * way / k;
	float w = crisp(prev, from, cells).g;
	// 짙은 데서 묽은 데로 천천히 배어 나간다
	vec2 px = 1.5 / cells;
	float around = .25 * (texture(prev, from + vec2(px.x, 0.0)).g + texture(prev, from - vec2(px.x, 0.0)).g
		+ texture(prev, from + vec2(0.0, px.y)).g + texture(prev, from - vec2(0.0, px.y)).g);
	w = clamp(mix(w, around, 1.0 - exp(-dt * 9.0)), 0.0, 1.2);

	// 손은 현상액을 붓는다. 가운데가 짙고 가장자리로 갈수록 묽다
	float lay = 0.0;
	for (int i = 0; i < count; i++) {
		vec2 back = -pushes[i].zw;
		float q = clamp(dot(p - hands[i].xy, back) / max(dot(back, back), 1e-6), 0.0, 1.0);
		vec2 d = p - hands[i].xy - back * q;
		float rough = cloud(p * 5.0 + float(i) * 7.0) - .5;
		float foot = smoothstep(1.40, .05, length(d) / hands[i].z + rough * 1.1);
		lay = max(lay, foot * smoothstep(.08, .42, length(pushes[i].xy)) * hands[i].w);
	}
	lay *= 1.0 - locked;
	w += max(1.1 * lay - w, 0.0) * (1.0 - exp(-dt * 16.0));

	// 상이 맺힌다. 약이 짙고 많이 흔들린 자리가 먼저 되고, 된 자리에서 둘레로 번져 간다. 종이가 고르지 않아 어떤 데는 빨리 번지고 어떤 데는 더디다
	float work = (1.0 - locked) * (1.0 - hush);
	int o = max(int(STEP * cells.y + .5), 1);
	int c = max(int(STEP * cells.y * .7071 + .5), 1);
	float side = .125 * (done_at(here + ivec2(o, 0)) + done_at(here - ivec2(o, 0)) + done_at(here + ivec2(0, o)) + done_at(here - ivec2(0, o))
		+ done_at(here + ivec2(c, c)) + done_at(here - ivec2(c, c)) + done_at(here + ivec2(c, -c)) + done_at(here + ivec2(-c, c)));
	t += (side - t) * (1.0 - exp(-dt * SOAK)) * work;
	float keen = .20 + 1.7 * smoothstep(.25, .85, .62 * cloud(p * 2.7 + 2.0) + .38 * cloud(p * 7.3 - 5.0));
	t += dt * work * (.30 * smoothstep(.03, .80, w) * (1.0 + 1.2 * min(length(v), 1.0)) + .92 * keen * smoothstep(.010, .07, t) * t * (1.07 - t));
	seen += (1.0 - seen) * (1.0 - exp(-dt * 12.0 * smoothstep(.0, .02, t) * (1.0 - hush)));

	if (front.z >= 0.0) {
		// 넘어갈 때는 약이 한 점에서 벽 끝까지 밀려간다. 앞머리가 물에 푼 잉크처럼 굽이친다
		float lobe = (cloud(p * 1.7 + front.xy * 5.0) - .5) * .50 + (cloud(p * 5.1 - front.yx * 3.0) - .5) * .16;
		float run = front.z - distance(p, front.xy) + clamp(lobe, -.14, .14) * smoothstep(.0, .30, front.z);
		t = max(t, run / LONG);
		seen = max(seen, smoothstep(.0, .05, run));
		float pour = smoothstep(.0, .06, run) * smoothstep(.50, .22, run);
		w += max(pour - w, 0.0) * (1.0 - exp(-dt * 14.0));
	} else {
		// 잠깐 멈칫할 때는 거의 그대로 있다가, 2초쯤 되면 붉은 등 아래에서 씻겨 나간다. 불이 들어올 때는 지금 사진만 남는다
		seen *= exp(-dt * (.35 * hush + 7.5 * pow(hush, 8.0) + 6.0 * calm));
		if (seen < .012) t = 0.0;
	}
	w *= exp(-dt * (.34 + 1.6 * hush + 5.0 * calm + 5.0 * locked + 4.0 * smoothstep(.9, 1.0, t)));

	if (fresh > .5) {
		t = 0.0;
		w = 0.0;
		seen = 0.0;
	}
	t = clamp(t, 0.0, 1.0);
	COLOR = vec4(mix(1.0 - t, t, goal), w, clamp(seen, 0.0, 1.0), 1.0);
}
