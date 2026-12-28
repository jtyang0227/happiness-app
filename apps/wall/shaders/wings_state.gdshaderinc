// 나비 떼를 셈하는 세 쪽이 함께 읽는 것
#include "common.gdshaderinc"
#include "wings_common.gdshaderinc"
uniform sampler2D mind : filter_nearest, repeat_disable;  // 놀란 정도, 머리가 향한 쪽, 날갯짓의 크기, 깨어난 정도
uniform sampler2D fly : filter_nearest, repeat_disable;   // 빠르기 x y z, 날갯짓의 박자
uniform sampler2D place : filter_nearest, repeat_disable; // 앉을 자리에서 벗어난 만큼 x y z, 어느 사진의 빛깔인가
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
uniform float clock = 0.0;
uniform float dt = 0.008;

vec4 at(sampler2D page, ivec2 c) {
	return texelFetch(page, clamp(c, ivec2(0), ivec2(cells) - 1), 0);
}

// 이 손이 지나간 길에서 얼마나 가까운가. d는 손에서 나비 쪽으로
float near_hand(int i, vec2 p, out vec2 d) {
	vec2 back = -pushes[i].zw;
	float k = clamp(dot(p - hands[i].xy, back) / max(dot(back, back), 1e-6), 0.0, 1.0);
	d = p - hands[i].xy - back * k;
	float r = hands[i].z * 1.12;
	return exp(-dot(d, d) / (r * r)) * hands[i].w;
}

float fast_hand(int i) {
	return clamp(length(pushes[i].xy) * 1.6, 0.0, 1.0);
}

// 다음 사진이 번지는 고리까지의 거리(안쪽이 음수). 나비마다 조금 이르거나 늦다
float ring(vec2 h, float lot) {
	return distance(h, front.xy) + (lot - .5) * .12 - front.z;
}
