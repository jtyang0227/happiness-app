shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 알갱이 하나 = 점 하나. xy = 제자리에서 벗어난 거리, zw = 속도
#include "common.gdshaderinc"

uniform sampler2D prev : filter_nearest, repeat_disable;
uniform sampler2D life : filter_nearest, repeat_disable;
uniform vec4 hands[16];  // xy 자리, z 크기, w 세기
uniform vec4 pushes[16]; // xy 속도
uniform int count = 0;
uniform vec4 front;      // xy 번지기 시작한 곳, z 반지름(음수면 없음)
uniform float aspect = 1.777;
uniform float dt = 0.016;
uniform float clock = 0.0;
uniform float calm = 0.0;

void fragment() {
	vec4 s = texture(prev, UV);
	vec4 l = texture(life, UV);
	vec2 home = vec2(UV.x * aspect, UV.y);
	vec2 off = s.xy;
	vec2 vel = s.zw;
	vec2 p = home + off;
	float h = hash(floor(FRAGCOORD.xy));
	float h2 = hash(floor(FRAGCOORD.yx) + 17.0);
	float weight = mix(.18, 1.7, h * h);

	float ragged = 1.0 + .16 * wind(home * 3.0, clock * 1.3).x + .22 * (h2 - .5); // 헤친 자리의 가장자리를 고르지 않게
	for (int i = 0; i < count; i++) {
		vec2 d = p - hands[i].xy;
		float r = hands[i].z * ragged;
		float w = exp(-dot(d, d) / (r * r)) * hands[i].w;
		vel += (pushes[i].xy * 7.0 + normalize(d + vec2(1e-4)) * 2.0 * hands[i].w) * w * weight * dt;
		vec2 across = vec2(-pushes[i].y, pushes[i].x); // 손 양옆으로 말려 들어가는 흐름
		vel += across * sign(dot(d, across)) * smoothstep(.2, 1.1, length(d) / r) * w * 5.0 * h2 * dt;
	}
	if (front.z >= 0.0) { // 다음 사진이 물결처럼 번질 때 가장자리에서 살짝 들린다
		vec2 d = home - front.xy;
		float band = exp(-pow((length(d) - front.z) / .09, 2.0));
		vel += (normalize(d + vec2(1e-4)) * 1.5 + wind(home * 1.7, clock) * .7) * band * weight * dt;
	}

	float hold = l.g;
	float asleep = (1.0 - l.b) * (1.0 - calm);
	float turn = 6.2832 * h2;
	vec2 dust = vec2(cos(turn), sin(turn)) * mix(.004, .05, h * h) + wind(home * 1.3 + h * .6, clock * .55) * .016;
	vec2 rest = dust * asleep;

	vel += wind(p * 1.9, clock * 1.6) * .75 * hold * dt;
	float spring = mix(mix(10.0, 26.0, h2), .5, hold);
	spring = mix(spring, 3.5, asleep * (1.0 - hold));
	vel += (rest - off) * spring * dt;
	vel *= exp(-mix(mix(6.0, 8.5, h2), 1.5, hold) * dt);
	float fast = length(vel);
	vel *= min(1.0, 2.6 / max(fast, 1e-4));
	off += vel * dt;
	COLOR = vec4(off, vel);
}
