shader_type spatial;
render_mode unshaded, cull_disabled;
// 관람객 — UV.x×4 = 팔다리 번호(1 왼팔 2 오른팔 3 왼다리 4 오른다리), UV.y = 무게
uniform float swing = 0.0;  // -1 ~ 1, 왼다리가 앞이면 +
uniform float lift_l = 0.0; // 무릎 굽힘
uniform float lift_r = 0.0;
uniform vec3 coat = vec3(0.115, 0.130, 0.165);
uniform vec3 hair = vec3(0.060, 0.045, 0.038);
uniform vec3 leg = vec3(0.075, 0.075, 0.082);
uniform float long_hair = 0.0; // 0 짧은 머리 ~ 1 어깨 아래
uniform float sit = 0.0;       // 의자에 앉기
uniform float push = 0.0;      // 두 팔로 밀기
uniform float wave = 0.0;      // 오른팔 들어 흔들기
uniform float shake = 0.0;     // 흔드는 손의 지금 자리(-1 ~ 1)
uniform vec4 lamp = vec4(0.0); // 가까운 작품에서 되비치는 빛(xyz 쪽, w 세기)
uniform float bow = 0.0;       // 고개 숙여 인사
#include "res://shaders/fx.gdshaderinc"
global uniform float house;
global uniform float lamp_gain;
varying float is_hair;
varying vec3 tone;
varying vec3 wn;
varying float wy;
varying vec3 wp;
varying vec3 own; // 움직이기 전 모델 자리

void turn(inout vec3 p, inout vec3 n, float y, float z, float a) {
	float c = cos(a);
	float s = sin(a);
	vec2 q = vec2(p.y - y, p.z - z);
	p.yz = vec2(y + q.x * c - q.y * s, z + q.x * s + q.y * c);
	n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c);
}

void vertex() {
	// 모델에 칠해 둔 부분 색으로 옷·머리·바지를 가려 바꾼다
	tone = COLOR.rgb;
	if (distance(tone, vec3(0.115, 0.130, 0.165)) < 0.02) tone = coat;
	else if (distance(tone, vec3(0.060, 0.045, 0.038)) < 0.02) tone = hair;
	else if (distance(tone, vec3(0.075, 0.075, 0.082)) < 0.02) tone = leg;
	is_hair = distance(COLOR.rgb, vec3(0.060, 0.045, 0.038)) < 0.02 ? 1.0 : 0.0;
	float limb = floor(UV.x * 4.0 + 0.5);
	float side = limb == 1.0 || limb == 3.0 ? 1.0 : -1.0;
	vec3 p = VERTEX;
	if (is_hair > 0.5) {
		float low = max(0.0, 1.61 - p.y);
		p.y -= low * long_hair * 2.3;
		p.z += low * long_hair * 0.35 * smoothstep(-0.02, 0.05, p.z);
	}
	own = VERTEX;
	vec3 n = NORMAL;
	if (limb > 2.5) {
		float knee = side > 0.0 ? lift_l : lift_r;
		turn(p, n, 0.49, 0.005, -(knee * (1.0 - sit) + sit * 1.50) * smoothstep(0.58, 0.42, VERTEX.y));
		turn(p, n, 0.90, 0.01, side * swing * 0.42 * (1.0 - sit) + sit * 1.48);
	} else if (limb > 0.5) {
		float w = UV.y;
		float up = side < 0.0 ? wave : 0.0;
		float elbow = 0.10 + 0.14 * abs(swing) + sit * 0.70 + push * 0.12 + up * (0.55 + 0.45 * shake);
		turn(p, n, 1.115, 0.012, elbow * smoothstep(1.17, 1.05, VERTEX.y) * w);
		turn(p, n, 1.385, 0.006, (-side * swing * 0.30 * (1.0 - push) + sit * 0.50 + push * 1.38 + up * 2.25) * w);
		float out_ = -up * (0.22 + 0.24 * shake) * w; // 손을 옆으로 흔든다
		vec2 q = p.xy - vec2(0.172, 1.385);
		p.xy = vec2(0.172, 1.385) + vec2(q.x * cos(out_) - q.y * sin(out_), q.x * sin(out_) + q.y * cos(out_));
	} else {
		// 코트 자락이 다리를 따라 흔들린다
		float hem = smoothstep(0.95, 0.45, VERTEX.y);
		float left = clamp(-VERTEX.x / 0.20, -1.0, 1.0);
		p.z -= hem * hem * 0.13 * swing * left;
		if (sit > 0.0) { // 코트 자락이 허벅지를 덮는다
			turn(p, n, 0.93, 0.01, sit * 1.36 * smoothstep(1.02, 0.80, VERTEX.y));
		}
	}
	if (limb < 2.5) turn(p, n, 0.98, 0.0, -(bow * 0.55 + push * 0.22) * smoothstep(0.90, 1.12, p.y));
	p.y -= sit * 0.40;
	VERTEX = p;
	NORMAL = n;
	wn = normalize(mat3(MODEL_MATRIX) * n);
	wp = (MODEL_MATRIX * vec4(p, 1.0)).xyz;
	wy = wp.y;
}

// 눈·눈썹·입 — 얼굴 앞면에 옅게
float spot(vec2 at, vec2 size) {
	return 1.0 - smoothstep(0.6, 1.25, length((vec2(abs(own.x), own.y) - at) / size));
}

void fragment() {
	vec3 skin = tone;
	if (own.z < -0.05 && own.y > 1.52 && tone.r > 0.75 && tone.b < 0.52) {
		skin = mix(skin, vec3(0.62, 0.36, 0.30), spot(vec2(0.0, 1.551), vec2(0.019, 0.0045)) * 0.75);
		skin = mix(skin, hair, spot(vec2(0.029, 1.627), vec2(0.016, 0.0036)) * 0.65);
		skin = mix(skin, vec3(0.05, 0.04, 0.04), spot(vec2(0.028, 1.608), vec2(0.0105, 0.0058)) * 0.9);
	}
	if (is_hair > 0.5) { // 머릿결
		float a = atan(own.x, own.z);
		skin = skin * (0.75 + 0.9 * smoothstep(1.52, 1.72, own.y)) + 0.045 * smoothstep(-0.4, 1.0, sin(a * 46.0 + sin(own.y * 30.0) * 0.8) * 0.6 + sin(a * 19.0 + 1.0) * 0.4);
	}
	vec3 n = normalize(wn) * (FRONT_FACING ? 1.0 : -1.0);
	float h = abs(wy);
	if (wy < 0.0) n.y = -n.y;
	float key = clamp(dot(n, normalize(vec3(0.45, 0.75, 0.40))), 0.0, 1.0);
	float fill = clamp(dot(n, normalize(vec3(-0.7, 0.25, -0.3))), 0.0, 1.0);
	vec3 l = mix(vec3(0.30, 0.28, 0.26), vec3(0.62, 0.62, 0.63), n.y * 0.5 + 0.5) + vec3(0.72, 0.67, 0.60) * key + vec3(0.22) * fill;
	l *= mix(0.62, 1.0, smoothstep(0.0, 0.9, h));
	if (!FRONT_FACING) l *= 0.3;
	vec3 c = skin * l;
	c += pow(1.0 - clamp(abs(dot(NORMAL, VIEW)), 0.0, 1.0), 3.5) * vec3(0.10);
	c *= mix(house, 1.0, 0.16);
	c += skin * vec3(1.0, 0.91, 0.79) * lamp.w * clamp(dot(n, lamp.xyz) * 0.75 + 0.25, 0.0, 1.0);
	// 가장자리 빛 — 천장 조명과 앞의 작품 쪽 어깨·머리 테두리만 얇게 빛난다
	float edge = pow(1.0 - clamp(abs(dot(NORMAL, VIEW)), 0.0, 1.0), 2.4) * (FRONT_FACING ? 1.0 : 0.0);
	float from_top = smoothstep(-0.15, 0.75, n.y);
	float from_work = lamp.w * smoothstep(-0.2, 0.8, dot(n, lamp.xyz)) * 1.6;
	c += vec3(1.0, 0.87, 0.70) * edge * (from_top * 0.16 * lamp_gain + from_work) * fx_rim * step(0.0, wy) * smoothstep(0.1, 1.0, h);
	ALBEDO = graded(mist(c, distance(wp, CAMERA_POSITION_WORLD), vec3(0.60, 0.57, 0.53) * house));
}
