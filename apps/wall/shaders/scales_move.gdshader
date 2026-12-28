shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 비늘 하나하나의 각도를 푼다. r = 각도(0 아래로 누움, PI 위로 누움), g = 도는 빠르기, b = 깨어난 정도, a = 누우려는 쪽(0 아래, 1 위)
#include "common.gdshaderinc"
#include "scales_common.gdshaderinc"
uniform sampler2D prev : filter_nearest, repeat_disable;
uniform vec4 hands[16];  // x, y, 크기, 세기
uniform vec4 pushes[16]; // 빠르기 x y, 지난 걸음 x y
uniform int count = 0;
uniform vec4 people[8];
uniform int crowd = 0;
uniform vec3 front;
uniform float goal = 1.0;
uniform float locked = 0.0;
uniform float hush = 0.0;
uniform float calm = 0.0;
uniform float fresh = 0.0;
uniform float aspect = 1.777;
uniform float clock = 0.0;
uniform float dt = 0.008;

vec4 at(ivec2 c) {
	return texelFetch(prev, clamp(c, ivec2(0), ivec2(cells) - 1), 0);
}

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	vec4 s = at(c);
	vec2 p = stitch(vec2(c));
	vec3 lot = lots(ivec2(c));
	float h = lot.x;
	float h2 = lot.y;
	float base = 1.0 - goal;
	float turn = s.r;
	float w = s.g;
	float side = s.a;
	float up = cos(turn) >= 0.0 ? 1.0 : -1.0; // 일어서는 쪽으로 도는 방향

	// 옆 비늘이 일어서면 따라 들린다 — 결이 물결처럼 번진다
	int odd = c.y & 1;
	float mine = sin(turn);
	vec4 a0 = at(c + ivec2(-1, 0));
	vec4 a1 = at(c + ivec2(1, 0));
	vec4 b0 = at(c + ivec2(odd - 1, -1));
	vec4 b1 = at(c + ivec2(odd, -1));
	vec4 b2 = at(c + ivec2(odd - 1, 1));
	vec4 b3 = at(c + ivec2(odd, 1));
	float around = (sin(a0.r) + sin(a1.r) + sin(b0.r) + sin(b1.r) + sin(b2.r) + sin(b3.r)) / 6.0;
	float pull = 0.0;

	float pressed = 0.0;
	float touched = 0.0;
	for (int i = 0; i < count; i++) {
		vec2 v = pushes[i].xy;
		vec2 back = -pushes[i].zw;
		float k = clamp(dot(p - hands[i].xy, back) / max(dot(back, back), 1e-6), 0.0, 1.0);
		vec2 d = p - hands[i].xy - back * k;
		float r = hands[i].z;
		float near = exp(-dot(d, d) / (r * r)) * hands[i].w;
		float fast = clamp(length(v) * 1.5, 0.0, 1.0);
		vec2 way = v / max(length(v), 1e-4);
		// 누운 쪽으로 쓸면 손 밑에서는 눌려 있다가 손이 지나간 뒤에 일어선다. 거슬러 쓸면 손 앞에서 바로 선다
		float along = way.y * (turn < PI * .5 ? 1.0 : -1.0);
		pressed = max(pressed, near * smoothstep(-.1, .7, along) * smoothstep(.25, .8, near));
		touched = max(touched, near * fast);
		float ahead = clamp(dot(d, way) / r, -1.0, 1.0);
		pull += up * near * fast * (260.0 + 190.0 * ahead) * (1.0 - .9 * pressed);
	}
	if (locked < .5) side += (goal - side) * (1.0 - exp(-dt * 26.0 * smoothstep(.10, .5, touched)));

	// 다음 사진이 번져 나가는 고리: 바로 앞의 비늘이 먼저 술렁인다
	if (front.z >= 0.0) {
		float d = distance(p, front.xy) + (h - .5) * .035 - front.z;
		if (d < 0.0) side = goal;
		pull += up * 130.0 * exp(-pow((d - .05) / .05, 2.0));
	} else {
		side += (base - side) * (1.0 - exp(-dt * (.03 + .9 * hush + 6.0 * calm)));
	}

	// 아무도 만지지 않아도 숨 쉬듯 한 줄기 바람이 결을 훑고 지나간다
	float gust = sin(p.x * 2.1 + p.y * 1.3 - clock * .85 + 1.4 * sin(p.y * 1.7 + clock * .21));
	gust = pow(max(gust, 0.0), 8.0) * (.5 + .5 * sin(p.x * 9.0 - p.y * 5.0 + clock * 1.9));
	pull += up * gust * (26.0 + 34.0 * h2) * (1.0 - hush) * (1.0 - calm);

	float to = side > .5 + (h - .5) * .5 ? PI - REST : REST;
	float firm = mix(70.0, 150.0, h2) * (1.0 + 1.2 * calm);
	float along_with = 150.0 * (around - mine) * (1.0 - .8 * calm);
	// 뒤집히려는 비늘은 누워 있는 이웃에 붙잡히지 않는다(혼자 늦은 비늘이 반쯤 선 채로 멈추던 것)
	if (abs(to - turn) > PI * .5) along_with = max(along_with, -.4 * firm);
	pull += along_with * up;
	float a = firm * clamp(to - turn, -1.1, 1.1) + pull - pressed * 420.0 * up * max(mine - sin(REST), 0.0);
	w += a * dt;
	w *= exp(-dt * mix(7.5, 11.0, h) * (1.0 + 1.5 * calm));
	w = clamp(w, -26.0, 26.0);
	turn += w * dt;
	// 아랫줄에 부딪혀 살짝 튄다
	if (turn < REST) { turn = REST; w = abs(w) * .34; }
	if (turn > PI - REST) { turn = PI - REST; w = -abs(w) * .34; }

	float near = calm;
	for (int i = 0; i < crowd; i++) {
		float d = p.x - people[i].x;
		float reach = mix(.30, .85, people[i].y);
		near = max(near, people[i].y * exp(-d * d / (reach * reach)));
	}
	near = clamp(near * 1.25, 0.0, 1.0);
	float wake = s.b + (near - s.b) * (1.0 - exp(-dt * (near > s.b ? mix(1.3, 2.6, h) : .45)));

	if (fresh > .5) {
		side = base;
		turn = mix(REST, PI - REST, base);
		w = 0.0;
	}
	COLOR = vec4(turn, w, wake, side);
}
