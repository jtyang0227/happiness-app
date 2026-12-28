shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 물감 — 색이 아니라 "이 자리의 물감이 원래 어디 있었나"를 나른다. 그래서 아무리 저어도 사진이 흐려지지 않는다.
// rg = 원래 자리까지의 차이(벽 높이), b = 어느 사진의 물감인가, a = 물감이 벌어져 물이 보이는 정도
#include "common.gdshaderinc"
#include "sample.gdshaderinc"

uniform sampler2D prev : filter_linear, repeat_disable;
uniform sampler2D flow : filter_linear, repeat_disable;
uniform vec4 hands[16];
uniform vec4 pushes[16];
uniform int count = 0;
uniform vec4 front;         // w = 지난 프레임의 반지름
uniform vec2 cells = vec2(853.0, 480.0);
uniform float goal = 1.0;
uniform float locked = 0.0;
uniform float aspect = 1.777;
uniform float dt = 0.016;
uniform float calm = 0.0;
uniform float hush = 0.0;
uniform float clock = 0.0;

void fragment() {
	vec2 k = vec2(aspect, 1.0);
	vec2 p = UV * k;
	vec2 v = texture(flow, UV - .5 * dt * texture(flow, UV).xy / k).xy;
	vec2 back = p - v * dt;

	// 스미나가시: 새 물감은 언제나 떨어진 자리에서 나와, 먼저 있던 물감을 넓이만큼 밖으로 민다
	float grow = 0.0;
	float r = 10.0;
	if (front.z >= 0.0) {
		vec2 o = back - front.xy;
		r = length(o) + 1e-4;
		vec2 dir = o / r;
		float lobes = 1.04 + (cloud(dir * 1.1 + front.xy * 3.1 + front.z * .8) - .5) * .8;
		grow = max(front.z * front.z - front.w * front.w, 0.0) * lobes;
		back = front.xy + dir * sqrt(max(r * r - grow, 0.0));
	}
	vec2 q = clamp(back / k, vec2(.001), vec2(.999));
	vec4 s = crisp(prev, q, cells);
	vec2 d = s.xy + (q * k - p);
	d *= exp(-dt * (.05 + 1.15 * hush + 1.5 * calm));

	// 경계가 번져 흐려지지 않게 다시 세운다
	float side = clamp((s.b - .5) * (1.0 + dt * 5.0) + .5, 0.0, 1.0);
	float base = 1.0 - goal;
	if (front.z >= 0.0) {
		// 방금 나온 물감. 처음에는 새 물감과 옛 물감을 번갈아 놓아 나이테가 생기고, 그 뒤로는 새 물감만 나온다
		float born = max(front.z * front.z - r * r, 0.0);
		float turn = born / .021;
		float ring = turn > 16.0 ? 1.0 : smoothstep(.0, .14, fract(turn)) - smoothstep(.62, .76, fract(turn));
		float fresh = smoothstep(sqrt(grow) + .004, sqrt(grow) - .004, r) * step(1e-6, grow);
		side = mix(side, mix(base, goal, ring), fresh);
		d *= mix(1.0, .2, fresh) * exp(-dt * 5.0 * smoothstep(front.z, front.z * .3, r));
	} else {
		side = mix(side, base, 1.0 - exp(-dt * (.03 + .9 * hush + 6.0 * calm)));
	}

	float open = s.a * exp(-dt * (.55 + 1.2 * hush + 4.0 * calm));
	for (int i = 0; i < count; i++) {
		vec2 b = hands[i].xy;
		vec2 a = b - pushes[i].xy * dt;
		vec2 ab = b - a;
		float t = clamp(dot(p - a, ab) / (dot(ab, ab) + 1e-6), 0.0, 1.0);
		float far = length(p - a - ab * t);
		float speed = clamp(length(pushes[i].xy) * .9, 0.0, 1.0) * clamp(hands[i].w * 2.0, 0.0, 1.0);
		float rad = hands[i].z;
		// 손끝이 지난 자리는 물감이 벌어져 물이 드러난다
		float torn = cloud(p * 26.0 + float(i) * 7.0);
		open = max(open, speed * smoothstep(rad * .46, rad * .05, far + (torn - .5) * rad * .55));
		// 손끝에서 다음 사진의 물감이 몇 방울 스민다
		float bleed = smoothstep(.60, .66, cloud(p * 13.0 + clock * .7)) * smoothstep(rad * .62, rad * .2, far) * speed;
		if (locked < .5 && front.z < 0.0) side = mix(side, goal, bleed * (1.0 - exp(-dt * 22.0)));
	}
	COLOR = vec4(d, side, clamp(open, 0.0, 1.0));
}
