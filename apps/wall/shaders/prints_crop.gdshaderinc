// 작은 사진은 벽에 걸린 사진 두 장에서 오려 낸 조각이다. 자리는 사진의 0~1

// 이 사진에서 가장 크게 오린 조각의 크기
vec2 widest(float side) {
	vec4 r = side < .5 ? rect0 : rect1;
	float a = r.z * aspect / r.w * pitch.y / pitch.x; // 사진이 인화지보다 얼마나 넓은가
	return a > 1.0 ? vec2(1.0 / a, 1.0) : vec2(1.0, a);
}

// 조각 하나의 평균 빛깔
vec3 mean(float side, vec2 mid, vec2 size) {
	vec2 whole = side < .5 ? vec2(textureSize(photo0, 0)) : vec2(textureSize(photo1, 0));
	float lod = log2(max(max(size.x * whole.x, size.y * whole.y), 1.0));
	return (side < .5 ? textureLod(photo0, mid, lod).rgb : textureLod(photo1, mid, lod).rgb) * inside(mid);
}

// 벽의 이 자리에 올 큰 사진의 조각: 가운데와 크기
vec4 portion(float side, vec2 h) {
	vec4 r = side < .5 ? rect0 : rect1;
	return vec4((h / vec2(aspect, 1.0) - r.xy) / r.zw, pitch / vec2(aspect, 1.0) / r.zw);
}
