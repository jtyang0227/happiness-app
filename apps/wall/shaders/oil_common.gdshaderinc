// 유화가 함께 쓰는 셈
float vn(vec2 p) {
	vec2 i = floor(p);
	vec2 f = p - i;
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

// 벽 높이의 size만 한 자리를 한 점으로 읽으려면 사진을 몇 단계 줄인 것을 봐야 하나
float level(float side, float size) {
	float tall = side < .5 ? float(textureSize(photo0, 0).y) / rect0.w : float(textureSize(photo1, 0).y) / rect1.w;
	return max(0.0, log2(size * tall));
}

float luma(vec3 c) {
	return dot(c, vec3(.30, .59, .11));
}

// 사진 가장자리 밖은 가장자리 색으로 친다. 까만 바깥을 읽으면 붓이 액자를 따라 돈다
vec3 subject(vec2 uv, float side, float lod) {
	vec4 r = side < .5 ? rect0 : rect1;
	vec2 q = clamp((uv - r.xy) / r.zw, .002, .998);
	return side < .5 ? textureLod(photo0, q, lod).rgb : textureLod(photo1, q, lod).rgb;
}
