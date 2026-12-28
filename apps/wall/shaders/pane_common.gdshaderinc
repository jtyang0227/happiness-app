// 유리창 — 큰 물방울은 칸마다 하나, 칸 안의 자리로 적어 둔다(반 정밀도 실수로도 떨리지 않는다)
const float CELL = .036;            // 큰 물방울 칸(벽 높이)
const float BEAD = .0105;           // 잔 물방울 칸

uniform vec2 cells = vec2(50.0, 30.0);   // 큰 칸 수. 첫 줄은 벽 위에 있다
uniform vec2 beads = vec2(170.0, 96.0);
uniform float aspect = 1.777;

// 큰 물방울 두 칸짜리 기록: 왼쪽 = 칸 안의 자리·크기·빠르기, 오른쪽 = 씨앗·출렁임·달림·기울기
vec4 big(sampler2D from, vec2 c, float side) {
	if (c.x < 0.0 || c.y < 0.0 || c.x >= cells.x || c.y >= cells.y) return vec4(0.0);
	return textureLod(from, (c + vec2(side * cells.x, 0.0) + .5) / vec2(cells.x * 2.0, cells.y), 0.0);
}

vec2 place(vec2 c, vec2 in_cell) {
	return (c - vec2(0.0, 1.0) + in_cell) * CELL;
}

// 잔 물방울이 맺히는 자리는 칸마다 조금씩 어긋나 있다
vec2 seat(vec2 c) {
	return (c + .5 + (vec2(hash(c + 3.7), hash(c * 1.31 + 11.9)) - .5) * .96) * BEAD;
}
