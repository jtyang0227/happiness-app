// 두 칸에 사진을 번갈아 넣는다. rect = 벽에서 사진이 놓이는 자리(왼쪽·위·너비·높이, 0~1)
uniform sampler2D photo0 : filter_linear_mipmap, repeat_disable;
uniform sampler2D photo1 : filter_linear_mipmap, repeat_disable;
uniform vec4 rect0 = vec4(0.0, 0.0, 1.0, 1.0);
uniform vec4 rect1 = vec4(0.0, 0.0, 1.0, 1.0);

float inside(vec2 q) {
	return step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
}

vec3 photo(vec2 uv, float side, float lod) {
	vec2 a = (uv - rect0.xy) / rect0.zw;
	vec2 b = (uv - rect1.xy) / rect1.zw;
	return mix(textureLod(photo0, a, lod).rgb * inside(a), textureLod(photo1, b, lod).rgb * inside(b), side);
}
