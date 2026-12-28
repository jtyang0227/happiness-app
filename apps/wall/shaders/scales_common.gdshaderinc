// 비늘이 꿰인 자리. 홀수 줄은 반 칸 엇갈린다. 좌표는 벽 높이가 1(위가 0)
uniform vec2 cells = vec2(70.0, 83.0);
uniform float pitch = .0263;     // 옆 비늘까지
uniform vec2 corner = vec2(0.0); // 첫 비늘
const float DOWN = .5;           // 아랫줄까지(옆 간격의 몇 배)
const float REST = .13;          // 누워 있어도 아랫줄에 얹혀 이만큼은 들려 있다

vec2 stitch(vec2 c) {
	return corner + vec2((c.x + .5 + .5 * mod(c.y, 2.0)) * pitch, c.y * pitch * DOWN);
}

// 비늘마다 뽑는 제비 셋(0~1). 정수로 섞어 빗금 같은 규칙이 보이지 않는다
vec3 lots(ivec2 c) {
	uvec3 v = uvec3(uint(c.x + 7), uint(c.y + 131), 29u) * 1664525u + 1013904223u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	v ^= v >> 16u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	return vec3(v >> 8u) / 16777215.0;
}
