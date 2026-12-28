shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 스밈을 푸는 칸마다의 종이 성질(벽 크기가 바뀔 때 한 번). r = 물이 넘어야 하는 문턱, g = 흘러내리는 길, b = 붓털이 걸리는 거칠기,
// a = 먹 방울이 갈래를 뻗는 결
#include "common.gdshaderinc"
#include "ink_paper.gdshaderinc"
uniform float aspect = 1.777;

void fragment() {
	vec2 p = UV * vec2(aspect, 1.0);
	float strand = max(strands(p, .145, .0034, 3.0).x, strands(p, .060, .0026, 71.0).x * .8);
	float hold = .07 + .46 * resist(p, strand);
	// 굵은 물줄기는 몇 군데로만, 조금씩 휘며 흘러내린다. 줄기마다 굵기와 빠르기가 다르다
	float way = (p.x + .010 * (speck(vec2(p.x * 9.0, p.y * 5.0)) - .5) + .004 * speck(vec2(p.x * 9.0 + 40.0, p.y * 21.0))) * 24.0;
	float id = floor(way);
	float wide = mix(.050, .135, hash(vec2(id, 5.0)));
	float off = abs(fract(way) - mix(.25, .75, hash(vec2(id, 9.0))));
	float lane = step(.52, hash(vec2(id, 2.0))) * smoothstep(wide, wide * .72, off) * mix(.45, 1.0, hash(vec2(id, 13.0)));
	// 골이 진 구름: 능선을 따라 먹이 먼저 뻗는다. 자리를 한 번 비틀어 칸의 모양이 비치지 않게 한다
	vec2 q = p + .22 * (vec2(billow(p * 1.7 + 4.0), billow(p * 1.7 + 27.0)) - .5);
	vec2 o = q + .050 * (vec2(billow(q * 7.0 + 13.0), billow(q * 7.0 + 39.0)) - .5);
	float arm = 1.0 - abs(2.0 * billow(q * 3.1 + 9.0) - 1.0);
	float twig = 1.0 - abs(2.0 * billow(o * 11.0 + 60.0) - 1.0);
	float hairs = 1.0 - abs(2.0 * billow(o * 37.0 + 90.0) - 1.0);
	COLOR = vec4(hold, lane, billow(p * 88.0), .60 * arm * arm + .27 * twig * twig + .13 * hairs * hairs);
}
