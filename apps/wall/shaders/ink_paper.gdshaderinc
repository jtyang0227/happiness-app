// 한지. 닥 섬유가 얽힌 종이를 식으로 만든다. 물은 섬유를 따라 스미고, 종이 결이 번진 가장자리를 갈라 놓는다
float speck(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

float billow(vec2 p) {
	float sum = 0.0;
	float k = .5;
	for (int i = 0; i < 5; i++) {
		sum += k * speck(p);
		p = mat2(vec2(1.6, 1.2), vec2(-1.2, 1.6)) * p + 17.3;
		k *= .5;
	}
	return sum / .97;
}

// 휘어진 닥 섬유들. x = 섬유가 지나가는 세기, y = 그 자리 섬유의 밝기
vec2 strands(vec2 p, float room, float thick, float seed) {
	vec2 q = p / room;
	vec2 cell = floor(q);
	vec2 best = vec2(0.0);
	for (int y = -1; y <= 1; y++) {
		for (int x = -1; x <= 1; x++) {
			for (int k = 0; k < 3; k++) {
				vec2 id = cell + vec2(float(x), float(y));
				float h = hash(id + seed + float(k) * 41.7);
				float h2 = hash(id * 1.7 + seed + float(k) * 13.1 + 5.0);
				float h3 = hash(id * 2.3 + seed + float(k) * 7.9 + 11.0);
				vec2 mid = id + vec2(h, h2);
				float turn = h3 * TAU;
				vec2 way = vec2(cos(turn), sin(turn));
				vec2 d = q - mid;
				float along = dot(d, way);
				float reach = mix(.35, .95, h2);
				// 곧은 실이 아니라 느슨하게 휜 실
				float bend = (h - .5) * 1.1 * along * along + .05 * sin(along * 9.0 + h3 * 30.0);
				float off = abs(dot(d, vec2(-way.y, way.x)) - bend);
				float w = thick / room * mix(.5, 1.6, h);
				float ink = (1.0 - smoothstep(w * .35, w, off)) * (1.0 - smoothstep(reach * .7, reach, abs(along)));
				if (ink > best.x) best = vec2(ink, h3);
			}
		}
	}
	return best;
}

// 물을 머금는 정도(0 잘 스밈, 1 버팀). 섬유를 따라서는 쉽게 지나간다
float resist(vec2 p, float strand) {
	float n = .55 * billow(p * 9.0 + 3.0) + .45 * billow(p * 46.0);
	return clamp(n * 1.25 - .12 - .55 * strand, 0.0, 1.0);
}
