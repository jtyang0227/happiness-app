// 좌표는 벽 높이를 1로 본다: x는 0~aspect, y는 0~1(위가 0)
float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

uniform float lamp_on = 0.0; // 늘 깨어 있는 벽(웹). 새로 건 작품이 어두운 채로 시작하지 않는다

// 한 자리의 밝기. 잠든 벽에는 느린 빛이 지나간다
float lamp(vec2 p, float wake, float calm, float t) {
	wake = max(wake, lamp_on);
	float breath = .5 + .5 * sin(p.x * 1.9 + p.y * 1.1 - t * .42 + .8 * sin(p.y * 2.3 + t * .23));
	return mix(mix(.10 + .20 * breath * breath, .84, wake), 1.0, calm);
}

// 비네트 — 만지는 동안에만 가장자리가 가라앉는다. 멈춘 사진(calm 1)에는 닿지 않는다
float edge(vec2 uv, float calm, float amount) {
	vec2 d = (uv - .5) * vec2(1.0, .92);
	return 1.0 - amount * (1.0 - calm) * .45 * smoothstep(.10, .46, dot(d, d));
}

// 천천히 도는 바람. 사인을 겹쳐 만든다
vec2 wind(vec2 p, float t) {
	return vec2(
		sin(p.y * 3.1 + t * .43) + .6 * sin(p.y * 7.3 - p.x * 2.1 + t * .71) + .35 * sin(p.y * 15.7 + p.x * 9.0 - t * .9),
		sin(p.x * 2.7 - t * .37) + .6 * sin(p.x * 6.1 + p.y * 2.9 - t * .63) + .35 * sin(p.x * 14.3 - p.y * 8.0 + t * .8));
}
