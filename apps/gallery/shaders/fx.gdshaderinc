// 빛 효과 여덟 가지의 세기(effects.gd가 매 순간 알린다, 0 꺼짐 ~ 1 켜짐).
// 안개와 색 보정은 벽·바닥·천장·사람·기구에만 건다 — 사진과 매트는 이 파일을 쓰지 않아 늘 제 색이다.
global uniform float fx_rim;
global uniform float fx_fog;
global uniform float fx_grade;

// 멀수록 옅은 빛 안개에 잠긴다. eye: 보는 이까지 거리(m)
vec3 mist(vec3 c, float eye, vec3 air) {
	float far = 1.0 - exp(-max(eye - 5.0, 0.0) * 0.070);
	return mix(c, air, far * 0.62 * fx_fog);
}

// 밝은 곳은 따뜻하게, 어두운 곳은 푸르게, 대비는 조금 또렷하게
vec3 graded(vec3 c) {
	float y = dot(c, vec3(0.30, 0.59, 0.11));
	vec3 tint = mix(vec3(0.84, 0.97, 1.16), vec3(1.05, 1.0, 0.92), smoothstep(0.06, 0.55, y));
	vec3 g = c * tint;
	g = mix(g, g * g * (3.0 - 2.0 * g), 0.28);
	return mix(c, g, fx_grade);
}
