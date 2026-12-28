// 나비가 앉는 자리와 그 버릇. 움직임(wings_mind·wings_fly·wings_place)과 그림(wings·wings_sun·wings_wall)이 함께 쓴다.
// 좌표는 벽 높이가 1(위가 0). 앞으로 나온 만큼은 z
uniform vec2 cells = vec2(41.0, 30.0);
uniform float pitch = .0455;     // 옆 나비까지
uniform vec2 corner = vec2(0.0); // 첫 나비
const float DOWN = .88;          // 아랫줄까지(옆 간격의 몇 배)
const float SPAN = 1.80;         // 나비 크기(옆 간격의 몇 배). 날개를 펴면 이것의 1.2배쯤

// 나비마다 뽑는 제비 셋(0~1). 정수로 섞어 규칙이 보이지 않는다
vec3 lots(ivec2 c, uint round) {
	uvec3 v = uvec3(uint(c.x + 11), uint(c.y + 173), round * 57u + 31u) * 1664525u + 1013904223u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	v ^= v >> 16u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	return vec3(v >> 8u) / 16777215.0;
}

// 앉는 자리. 홀수 줄은 반 칸 엇갈리고, 저마다 조금씩 비켜 앉는다
vec2 perch(ivec2 c) {
	vec2 o = (lots(c, 0u).xy - .5) * .52;
	return corner + vec2((float(c.x) + .5 + .5 * float(c.y & 1) + o.x) * pitch, (float(c.y) + o.y) * pitch * DOWN);
}

// 앉았을 때 머리가 향하는 쪽(0이 위, 시계 방향). 이웃끼리 비슷하게 휘돌다가 저마다 조금씩 삐딱하다
float facing(vec2 h, float lot) {
	return .85 * sin(h.x * 2.3 + 1.7 * sin(h.y * 1.9 + .6)) + .65 * sin(h.y * 3.1 - h.x * 1.3) + (lot - .5) * 1.7;
}
