// 거친 계산 그림을 부드럽게 읽기(B-스플라인, 네 번 읽기). 두 점 사이를 곧게 이으면 물결에 각이 진다
vec4 soft(sampler2D tex, vec2 uv, vec2 size) {
	vec2 p = uv * size - .5;
	vec2 f = fract(p);
	p -= f;
	vec2 g = 1.0 - f;
	vec2 w0 = g * g * g / 6.0;
	vec2 w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
	vec2 w3 = f * f * f / 6.0;
	vec2 w2 = 1.0 - w0 - w1 - w3;
	vec2 s0 = w0 + w1;
	vec2 s1 = w2 + w3;
	vec2 a = (p - .5 + w1 / s0) / size;
	vec2 b = (p + 1.5 + w3 / s1) / size;
	return mix(mix(textureLod(tex, b, 0.0), textureLod(tex, vec2(a.x, b.y), 0.0), s0.x),
			mix(textureLod(tex, vec2(b.x, a.y), 0.0), textureLod(tex, a, 0.0), s0.x), s0.y);
}

// 번지지 않게 읽기(캣멀-롬). 물감 경계가 흘러가는 동안에도 또렷하게 남는다
vec4 crisp(sampler2D tex, vec2 uv, vec2 size) {
	vec2 p = uv * size;
	vec2 c = floor(p - .5) + .5;
	vec2 f = p - c;
	vec2 w0 = f * (-.5 + f * (1.0 - .5 * f));
	vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
	vec2 w2 = f * (.5 + f * (2.0 - 1.5 * f));
	vec2 w3 = f * f * (-.5 + .5 * f);
	vec2 w12 = w1 + w2;
	vec2 t0 = (c - 1.0) / size;
	vec2 t3 = (c + 2.0) / size;
	vec2 t12 = (c + w2 / w12) / size;
	vec4 r = textureLod(tex, vec2(t12.x, t0.y), 0.0) * w12.x * w0.y;
	r += textureLod(tex, vec2(t0.x, t12.y), 0.0) * w0.x * w12.y;
	r += textureLod(tex, t12, 0.0) * w12.x * w12.y;
	r += textureLod(tex, vec2(t3.x, t12.y), 0.0) * w3.x * w12.y;
	r += textureLod(tex, vec2(t12.x, t3.y), 0.0) * w12.x * w3.y;
	return r / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y);
}

float grain_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = p - i;
	f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

// 비스듬히 튼 잡음 — 칸의 경계가 가로줄·세로줄로 비치지 않는다
float grain_slant(vec2 p) {
	return grain_noise(mat2(vec2(.80, .60), vec2(-.60, .80)) * p);
}

float cloud(vec2 p) {
	float s = 0.0;
	float a = .5;
	for (int i = 0; i < 4; i++) {
		s += a * grain_noise(p);
		p = mat2(vec2(1.6, 1.2), vec2(-1.2, 1.6)) * p + 17.3;
		a *= .5;
	}
	return s / .9375;
}
