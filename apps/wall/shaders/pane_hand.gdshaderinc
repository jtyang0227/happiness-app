// 유리를 닦는 손과, 위에서 쏟아지는 물
const float BAND = .60;             // 손 크기 가운데 유리에 닿는 만큼

uniform vec4 hands[16];             // x, y, 크기, 세기
uniform vec4 pushes[16];            // 빠르기 xy, 이번 프레임에 옮긴 만큼 zw
uniform int count = 0;
uniform float dt = 0.016;

// 손이 이번 프레임에 지나간 길까지의 거리
float swipe(vec2 p, int i, out vec2 off) {
	vec2 back = pushes[i].zw;
	float l = dot(back, back);
	float t = l > 1e-9 ? clamp(dot(p - hands[i].xy + back, back) / l, 0.0, 1.0) : 1.0;
	off = p - hands[i].xy + back * (1.0 - t);
	return length(off);
}

// 움직이는 손은 닦고, 대고만 있는 손은 천천히 녹인다
float press(int i) {
	float speed = max(length(pushes[i].xy), length(pushes[i].zw) / max(dt, .001));
	return min(hands[i].w * 2.4, 1.0) * mix(.12, 1.0, smoothstep(.03, .35, speed));
}

// 손이 물을 밀어내는 쪽(앞과 옆)은 1, 방금 닦고 지나온 뒤쪽은 0
float fore(int i, vec2 off) {
	float speed = length(pushes[i].xy);
	float lead = dot(off, pushes[i].xy) / max(length(off) * speed, 1e-5);
	return mix(1.0, smoothstep(-.35, -.02, lead), smoothstep(.03, .15, speed));
}

// 물이 x에서 어디까지 내려왔나(벽 높이). 처음 쏟아진 자리가 가장 앞선다
float pour(float x, vec3 from, float wide) {
	if (from.z < 0.0) return -1.0;
	float d = abs(x - from.x);
	float seed = from.x * 13.0 + from.y * 31.0;
	// 물 가장자리는 손가락처럼 갈라져 내려온다. 끝은 둥글고, 오래 흐를수록 길어진다
	float n = sin(x * 27.0 + seed + 2.1 * sin(x * 9.0 + seed * 1.7)) + .62 * sin(x * 49.0 - seed + 1.8 * sin(x * 15.0 + seed));
	n = pow(clamp(.5 + n / 3.3, 0.0, 1.0), .8);
	return 1.7 * (from.z - .62 * d * d / (d + .30) - (.035 + .11 * min(from.z * 1.6, 1.0)) * n);
}
