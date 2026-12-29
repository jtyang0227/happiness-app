// 하나마다 뽑는 제비 셋(0~1). 정수로 섞어 규칙이 보이지 않는다
vec3 lots(ivec2 c, uint round) {
	uvec3 v = uvec3(uint(c.x + 11), uint(c.y + 173), round * 57u + 31u) * 1664525u + 1013904223u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	v ^= v >> 16u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	return vec3(v >> 8u) / 16777215.0;
}
