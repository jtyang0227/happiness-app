shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 물결 — r 높이, g 오르내리는 빠르기, b 깨어난 정도. 한 프레임에 네 걸음
#include "common.gdshaderinc"

uniform sampler2D prev : filter_nearest, repeat_disable;
uniform vec4 hands[16];
uniform vec4 pushes[16];
uniform int count = 0;
uniform vec4 drops[8];      // x, y, 크기, 세기
uniform int rain = 0;
uniform vec4 people[8];
uniform int crowd = 0;
uniform vec4 front;
uniform vec2 cells = vec2(320.0, 180.0);
uniform float aspect = 1.777;
uniform float dt = 0.016;
uniform float calm = 0.0;
uniform float first = 0.0;

float at(ivec2 c, ivec2 m) {
	return texelFetch(prev, clamp(c, ivec2(0), m), 0).r;
}

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	ivec2 m = ivec2(cells) - 1;
	vec4 s = texelFetch(prev, c, 0);
	vec2 p = vec2(UV.x * aspect, UV.y);
	float h = dt * .25;
	float cross_ = at(c + ivec2(1, 0), m) + at(c - ivec2(1, 0), m) + at(c + ivec2(0, 1), m) + at(c - ivec2(0, 1), m);
	float diag = at(c + ivec2(1, 1), m) + at(c - ivec2(1, 1), m) + at(c + ivec2(1, -1), m) + at(c + ivec2(-1, 1), m);
	float lap = (4.0 * cross_ + diag - 20.0 * s.r) / 6.0;
	float speed = min(.42 * h * cells.y, .6);
	float v = s.g + lap * speed * speed / max(h, 1e-4);
	v *= exp(-h * (1.1 + 5.0 * calm));
	v += lap * h * 14.0;            // 아주 잔 떨림은 물이 스스로 삼킨다
	float y = (s.r + v * h) * exp(-h * (.5 + 3.0 * calm));
	if (first > .5) {
		for (int i = 0; i < count; i++) {
			vec2 b = hands[i].xy;
			vec2 a = b - pushes[i].xy * dt;
			vec2 ab = b - a;
			float t = clamp(dot(p - a, ab) / (dot(ab, ab) + 1e-6), 0.0, 1.0);
			vec2 d = p - a - ab * t;
			float r = hands[i].z * .42;
			v += dot(p - b, pushes[i].xy) / r * exp(-dot(d, d) / (r * r)) * dt * 1.5 * hands[i].w;
		}
		for (int i = 0; i < rain; i++) {
			float q = distance(p, drops[i].xy) / drops[i].z;
			v += (1.0 - q * q) * exp(-q * q) * drops[i].w;
		}
		if (front.z >= 0.0) {
			float q = (distance(p, front.xy) - front.z) / .035;
			v += -q * exp(-q * q) * dt * 1.1 * exp(-front.z * 1.2);
		}
		float near = calm;
		for (int i = 0; i < crowd; i++) {
			float x = p.x - people[i].x;
			float reach = mix(.35, .95, people[i].y);
			near = max(near, people[i].y * exp(-x * x / (reach * reach)));
		}
		near = clamp(near * 1.25, 0.0, 1.0);
		s.b += (near - s.b) * (1.0 - exp(-dt * (near > s.b ? 1.9 : .45)));
	}
	COLOR = vec4(clamp(y, -.2, .2), clamp(v, -4.0, 4.0), s.b, 1.0);
}
