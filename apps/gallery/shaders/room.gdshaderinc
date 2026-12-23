// 전시장 빛 — 실제 조명을 켜지 않고 셈으로 그린다(휴대폰에서도 가볍게).
// open_map: 벽에서 얼마나 트였나(0 막힘 ~ 1 트임), parts: 가벽 네모(중심·반크기), lamps: 액자마다 비추는 조명(xyz 액자 가운데, w 벽 방향 0아래 1왼 2오른 3위)
#include "res://shaders/fx.gdshaderinc"
uniform sampler2D open_map : filter_linear, repeat_disable;
uniform vec2 room_size = vec2(32.0);
uniform vec4 parts[14];
uniform int part_count = 0;
uniform vec4 lamps[40];
uniform int lamp_count = 0;
uniform float lamp_power[40]; // 작품마다 지금 밝기 — 다가가면 그 작품만 밝아진다
global uniform float house;      // 천장 전체 조명(0 꺼짐 ~ 1 환함)
global uniform float lamp_gain;  // 작품 조명 세기
uniform vec3 lamp_color : source_color = vec3(1.0, 0.93, 0.83);

// 조금 낮추면 따뜻하게, 많이 낮추면 푸르스름하게
vec3 house_light() {
	vec3 warm = mix(vec3(1.06, 0.99, 0.90), vec3(1.0), smoothstep(0.6, 0.95, house));
	return mix(vec3(0.86, 0.92, 1.06), warm, smoothstep(0.0, 0.5, house)) * house;
}

// 안개와 색 보정까지 마친 벽·바닥·천장 색
vec3 in_air(vec3 c, vec3 wp, vec3 eye) {
	return graded(mist(c, distance(wp, eye), vec3(0.62, 0.59, 0.55) * house_light() + lamp_color * 0.035 * lamp_gain));
}

float openness(vec2 p) {
	return texture(open_map, p / room_size).r;
}

// 가벽 둘레 바닥·벽의 옅은 그늘
float part_shade(vec2 p, float reach) {
	float s = 1.0;
	for (int i = 0; i < part_count; i++) {
		vec2 q = max(abs(p - parts[i].xy) - parts[i].zw, vec2(0.0));
		s *= mix(0.62, 1.0, smoothstep(0.0, reach, length(q)));
	}
	return s;
}

vec2 lamp_dir(float w) {
	return w < 0.5 ? vec2(0.0, 1.0) : w < 1.5 ? vec2(-1.0, 0.0) : w < 2.5 ? vec2(1.0, 0.0) : vec2(0.0, -1.0);
}

// 벽에 떨어지는 조명 — 위는 둥글고 아래로 퍼진다
float wall_pool(vec3 p, vec2 n) {
	float sum = 0.0;
	for (int i = 0; i < lamp_count; i++) {
		vec2 d = lamp_dir(lamps[i].w);
		vec3 r = p - lamps[i].xyz;
		if (dot(d, n) < 0.9 || abs(dot(r.xz, d)) > 0.12) continue;
		float t = dot(r.xz, vec2(d.y, -d.x));
		float w = 0.80 + 0.20 * clamp(1.0 - r.y, 0.0, 3.0);
		float a = exp(-t * t / (w * w) * 1.5);
		sum += lamp_power[i] * a * smoothstep(max(1.35 - 0.35 * t * t, 0.40), 0.15, r.y) * smoothstep(-2.1, -0.1, r.y);
	}
	return sum;
}

float floor_pool(vec2 p) {
	float sum = 0.0;
	for (int i = 0; i < lamp_count; i++) {
		vec2 d = lamp_dir(lamps[i].w);
		vec2 r = p - lamps[i].xz;
		float out_ = dot(r, d);
		if (out_ < 0.0) continue;
		float t = dot(r, vec2(d.y, -d.x));
		sum += lamp_power[i] * exp(-t * t * 0.75 - pow((out_ - 0.35) * 1.0, 2.0));
	}
	return sum;
}

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 345.45));
	p += dot(p, p + 34.345);
	return fract(p.x * p.y);
}

float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
			mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
