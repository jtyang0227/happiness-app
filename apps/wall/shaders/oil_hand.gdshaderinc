// 젖은 물감을 미는 손. 가는 쪽으로 곧게 세운 넓적한 나이프로 친다
uniform vec4 hands[16];  // x, y, 크기, 세기
uniform vec4 pushes[16]; // 빠르기 x y, 지난 걸음 x y
uniform vec4 turns[16];  // 날이 향한 쪽 x y, 지금까지 온 길, 힘이 실린 정도
uniform int count = 0;

struct Blade {
	float u;      // 날의 너비 방향(-1~1이 날)
	float l;      // 가는 방향으로 날에서 떨어진 거리. 0은 날이 지난 자리, 앞은 +, 뒤는 -
	float len;    // 날의 두께 절반
	float fade;   // 날 뒤로 힘이 풀리는 길이. 한 걸음보다 길어야 걸음마다 금이 가지 않는다
	float go;     // 이번에 옮긴 거리
	float path;   // 온 길의 어디쯤인가. 털 자국이 휘어진 길을 따라 이어지게 한다
	float press;  // 누르는 힘
};

float uneven(float s) {
	float i = floor(s);
	float f = s - i;
	return mix(hash(vec2(i, 3.0)), hash(vec2(i + 1.0, 3.0)), f * f * (3.0 - 2.0 * f));
}

Blade blade(int i, vec2 p) {
	Blade b;
	float speed = length(pushes[i].xy);
	vec2 way = turns[i].xy;
	vec2 back = -pushes[i].zw;
	b.go = length(back);
	vec2 d = p - hands[i].xy;
	float k = clamp(dot(d, back) / max(dot(back, back), 1e-9), 0.0, 1.0);
	d -= back * k;
	float full = turns[i].w * smoothstep(.0, .50, speed);
	// 누르는 힘이 고르지 않아서 너비가 가는 길을 따라 조금씩 달라진다
	float slack = .80 + .38 * uneven((turns[i].z - b.go * k) * 5.2);
	b.u = dot(d, vec2(-way.y, way.x)) / (hands[i].z * mix(.42, .96, full) * slack);
	b.l = dot(d, way);
	b.len = hands[i].z * .46;
	b.fade = max(b.len * 1.3, b.go * 2.2);
	b.path = turns[i].z - b.go * k + b.l;
	b.press = hands[i].w * smoothstep(.03, .20, speed) * mix(.35, 1.0, turns[i].w);
	return b;
}
