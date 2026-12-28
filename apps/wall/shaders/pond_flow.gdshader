shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 물살 1 — 지난 물살이 스스로를 실어 나르고, 손이 민다. xy = 빠르기(벽 높이/초)
#include "common.gdshaderinc"

uniform sampler2D prev : filter_linear, repeat_disable;
uniform vec4 hands[16];
uniform vec4 pushes[16];
uniform int count = 0;
uniform vec4 front;
uniform vec2 cells = vec2(256.0, 144.0);
uniform float aspect = 1.777;
uniform float dt = 0.016;
uniform float calm = 0.0;
uniform float hush = 0.0;   // 손을 거둔 뒤 가라앉는 정도
uniform float clock = 0.0;

vec2 at(vec2 c) {
	return texture(prev, c / cells).xy;
}

float curl(vec2 c) {
	return .5 * (at(c + vec2(1.0, 0.0)).y - at(c - vec2(1.0, 0.0)).y - at(c + vec2(0.0, 1.0)).x + at(c - vec2(0.0, 1.0)).x);
}

void fragment() {
	vec2 c = FRAGCOORD.xy;
	vec2 p = vec2(UV.x * aspect, UV.y);
	vec2 v = texture(prev, UV).xy;
	// 두 번에 나눠 거슬러 올라간다 — 소용돌이가 한 번에 재는 것보다 덜 닳는다
	vec2 mid = UV - .5 * dt * v / vec2(aspect, 1.0);
	vec2 back = UV - dt * texture(prev, mid).xy / vec2(aspect, 1.0);
	v = texture(prev, back).xy;

	// 작은 소용돌이가 계산 칸에 뭉개지는 만큼 되살린다
	float w = curl(c);
	vec2 g = vec2(abs(curl(c + vec2(1.0, 0.0))) - abs(curl(c - vec2(1.0, 0.0))), abs(curl(c + vec2(0.0, 1.0))) - abs(curl(c - vec2(0.0, 1.0))));
	g /= length(g) + 1e-3;
	v += clamp(vec2(g.y, -g.x) * w * 9.0 * dt * (1.0 - hush), vec2(-.05), vec2(.05));
	v *= exp(-dt * (.38 + 1.7 * hush + 5.0 * calm));
	// 바람이 물낯을 아주 느리게 민다
	v += wind(p * 1.3, clock * .8) * .010 * dt * (1.0 - calm);

	for (int i = 0; i < count; i++) {
		vec2 b = hands[i].xy;
		vec2 a = b - pushes[i].xy * dt;
		vec2 ab = b - a;
		float t = clamp(dot(p - a, ab) / (dot(ab, ab) + 1e-6), 0.0, 1.0);
		vec2 d = p - a - ab * t;
		float r = hands[i].z * .50;
		float k = exp(-dot(d, d) / (r * r)) * hands[i].w;
		v = mix(v, pushes[i].xy * .92, 1.0 - exp(-dt * 16.0 * k));
	}
	// 새 물감이 번지는 가장자리를 살짝 흔들어 동그라미가 자로 잰 듯하지 않게 한다
	if (front.z > .02) {
		float q = distance(p, front.xy) - front.z;
		v += wind(p * 3.7 + front.xy * 9.0, 3.0) * exp(-q * q * 90.0) * 1.1 * dt;
	}
	vec2 wall = smoothstep(vec2(0.0), vec2(2.5), min(c, cells - c));
	COLOR = vec4(clamp(v, vec2(-4.0), vec2(4.0)) * wall, 0.0, 1.0);
}
