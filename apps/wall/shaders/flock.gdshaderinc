// 낱낱이 따로 움직이는 것들(나비·낱장)이 손과 벽의 상태를 읽는 법
uniform vec4 hands[16];  // x, y, 크기, 세기
uniform vec4 pushes[16]; // 빠르기 x y, 지난 걸음 x y
uniform int count = 0;
uniform vec4 people[8];
uniform int crowd = 0;
uniform vec3 front;
uniform float goal = 1.0;
uniform float locked = 0.0;
uniform float hush = 0.0;
uniform float calm = 0.0;
uniform float fresh = 0.0;
uniform float clock = 0.0;
uniform float dt = 0.008;

vec4 at(sampler2D page, ivec2 c) {
	return texelFetch(page, clamp(c, ivec2(0), ivec2(cells) - 1), 0);
}

// 이 손이 지나간 길에서 얼마나 가까운가. d는 손에서 그쪽으로
float near_hand(int i, vec2 p, out vec2 d) {
	vec2 back = -pushes[i].zw;
	float k = clamp(dot(p - hands[i].xy, back) / max(dot(back, back), 1e-6), 0.0, 1.0);
	d = p - hands[i].xy - back * k;
	float r = hands[i].z * 1.12;
	return exp(-dot(d, d) / (r * r)) * hands[i].w;
}

float fast_hand(int i) {
	return clamp(length(pushes[i].xy) * 1.6, 0.0, 1.0);
}

// 다음 사진이 번지는 고리까지의 거리(안쪽이 음수). 하나마다 조금 이르거나 늦다
float ring(vec2 h, float lot) {
	return distance(h, front.xy) + (lot - .5) * .12 - front.z;
}

// 앞에 선 사람 곁에서부터 깨어난다
float waking(float wake, vec2 h, float lot) {
	float near = calm;
	for (int i = 0; i < crowd; i++) {
		float d = h.x - people[i].x;
		float reach = mix(.30, .85, people[i].y);
		near = max(near, people[i].y * exp(-d * d / (reach * reach)));
	}
	near = clamp(near * 1.25, 0.0, 1.0);
	return wake + (near - wake) * (1.0 - exp(-dt * (near > wake ? mix(1.3, 2.6, lot) : .45)));
}
