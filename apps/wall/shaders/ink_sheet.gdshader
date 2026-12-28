shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 종이 한 장을 그려 둔다(벽 크기가 바뀔 때 한 번). r = 물을 버티는 정도, g = 종이 밝기, b = 금박(0 없음, 그 밖에는 조각마다 다른 값), a = 섬유
#include "common.gdshaderinc"
#include "ink_paper.gdshaderinc"
uniform float aspect = 1.777;

void fragment() {
	vec2 p = UV * vec2(aspect, 1.0);
	// 긴 닥 섬유는 드물고 가늘게, 짧은 섬유는 촘촘하게
	vec2 long_ = strands(p, .190, .00095, 3.0);
	vec2 mid = strands(p, .085, .00070, 37.0);
	vec2 thin = strands(p, .040, .00052, 71.0);
	vec2 dust = strands(p, .017, .00042, 133.0);
	float strand = max(max(long_.x, mid.x * .85), max(thin.x * .65, dust.x * .40));
	float tone = .955 + .055 * (billow(p * 2.3 + 40.0) - .5) + .045 * (billow(p * 17.0) - .5) + .034 * (speck(p * 620.0) - .5);
	// 발 자국: 뜰 때 생기는 가는 가로줄과 드문 세로줄
	tone += .0060 * sin(p.y * 1010.0 + .6 * sin(p.x * 5.0)) + .009 * exp(-pow(abs(fract(p.x * 13.0) - .5) * 26.0, 2.0));
	tone += (long_.y - .40) * .055 * long_.x + (mid.y - .45) * .036 * mid.x + (thin.y - .5) * .026 * thin.x + (dust.y - .5) * .018 * dust.x;
	// 드문드문 섞인 껍질 티: 짧고 가는 갈색 점
	tone -= .10 * strands(p * vec2(1.0, 1.6), .070, .00090, 211.0).x * step(.80, hash(floor(p / .035)));

	// 금박 조각: 모난 조각을 드물게 뿌린다
	float leaf = 0.0;
	vec2 g = p / .046;
	for (int y = -1; y <= 1; y++) {
		for (int x = -1; x <= 1; x++) {
			vec2 id = floor(g) + vec2(float(x), float(y));
			float h = hash(id + 900.0);
			if (h > .16) continue;
			vec2 d = g - id - vec2(hash(id + 1.0), hash(id + 2.0));
			float turn = hash(id + 3.0) * TAU;
			d = vec2(d.x * cos(turn) + d.y * sin(turn), d.y * cos(turn) - d.x * sin(turn));
			float size = mix(.025, .12, pow(hash(id + 4.0), 2.5));
			d *= vec2(1.0, mix(1.0, 2.2, hash(id + 5.0)));
			float shape = max(abs(d.x) + .55 * abs(d.y), abs(d.y) + .25 * abs(d.x - d.y));
			if (shape < size * mix(.8, 1.1, speck(p * 420.0))) leaf = .15 + .85 * hash(id + 6.0);
		}
	}
	COLOR = vec4(resist(p, strand), clamp(tone, 0.0, 1.0), leaf, strand);
}
