shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 한지 위의 그림. 종이 결·물기·먹·색을 한 장에 겹친다. 알파는 번지는 빛이 덜어 갈 윤기의 세기다
#include "common.gdshaderinc"
#include "ink_paper.gdshaderinc"
#include "sample.gdshaderinc"
uniform sampler2D film : filter_linear, repeat_disable;
uniform sampler2D sheet : filter_nearest, repeat_disable;
uniform sampler2D draw0 : filter_nearest, repeat_disable;
uniform sampler2D draw1 : filter_nearest, repeat_disable;
uniform vec4 people[8];
uniform int crowd = 0;
uniform vec2 cells = vec2(1067.0, 600.0);
uniform vec2 dots = vec2(1280.0, 720.0);
uniform float aspect = 1.777;
uniform float clock = 0.0;
uniform float calm = 0.0;

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	ivec2 last = ivec2(dots) - 1;
	vec2 p = UV * vec2(aspect, 1.0);
	vec4 paper = texelFetch(sheet, c, 0);
	vec4 s = soft(film, UV, cells);
	vec2 step_ = 1.6 / cells;
	float sx = soft(film, UV + vec2(step_.x, 0.0), cells).r - s.r;
	vec2 sy = soft(film, UV + vec2(0.0, step_.y), cells).rg - s.rg;

	// 종이 결이 번진 끝을 잘게 갈라 놓는다
	float n = paper.r - .42;
	float side = smoothstep(.38, .62, s.b - n * .62 * (1.0 - s.b) * s.b * 4.0);
	float hue = smoothstep(.08, .92, s.a - n * .30 * (1.0 - s.a) * s.a * 4.0);
	float ink = max(0.0, s.g * (1.0 - .75 * n) - .16 * smoothstep(.55, .0, s.g) * smoothstep(-.1, .35, n));
	float wet = smoothstep(.05, .62, s.r);

	vec4 one = texelFetch(draw0, c, 0);
	vec4 two = texelFetch(draw1, c, 0);
	vec4 d = mix(one, two, side);

	// 잠든 수묵화에는 옅은 안개가 능선 사이를 지나간다
	float mist = smoothstep(.50, .80, billow(p * vec2(1.1, 2.7) + vec2(-clock * .020, 3.0 + .25 * sin(clock * .05))));
	mist *= (1.0 - hue) * (1.0 - calm);
	float wash = d.a * (1.0 + .34 * n) * (1.0 - .62 * mist);
	vec3 sumi = exp(-wash * wash * .9 - wash * vec3(1.62, 1.54, 1.40));
	// 안료는 종이의 골에 더 가라앉는다. 젖어 있으면 짙어 보인다
	vec3 paint = pow(max(d.rgb, 1e-3), vec3(1.0 + .24 * n + .22 * wet));
	vec3 pic = mix(sumi, paint, hue);
	float brim = 4.0 * side * (1.0 - side);
	float halo_ = 4.0 * hue * (1.0 - hue);
	pic *= 1.0 - .30 * brim - .13 * halo_ * (1.0 - .5 * d.a);

	// 한지의 바탕: 비스듬한 빛에 섬유와 결이 드러난다
	float t = paper.g;
	float relief = t - texelFetch(sheet, min(c + ivec2(1, 2), last), 0).g;
	vec3 ground = vec3(.962, .936, .878) * (t / .955) * (1.0 + relief * 1.6);
	ground = mix(ground, ground * vec3(.86, .855, .845), wet);

	vec3 col = ground * pic;

	// 금박은 물감을 잘 먹지 않아 그림 위로 비친다. 보는 사람이 움직이면 조각마다 다른 때에 반짝인다
	float gleam = 0.0;
	if (paper.b > .1) {
		float eye = clock * .10;
		for (int i = 0; i < crowd; i++) eye += people[i].x * 2.2 * people[i].y;
		float turn = abs(sin(paper.b * 47.0 + eye + p.x * 1.7 + p.y * 1.1));
		gleam = pow(turn, 14.0);
		vec3 gold = vec3(.78, .60, .27) * (.42 + .50 * turn) + vec3(1.0, .86, .52) * gleam * .75;
		col = mix(col, gold, .82 * (1.0 - .45 * min(d.a, 1.0) * (1.0 - hue)));
	}

	// 먹. 짙은 곳은 거의 검고, 묽은 끝은 푸른 기가 돈다
	vec3 black = exp(-ink * ink * .55 - ink * vec3(1.90, 1.84, 1.72));
	black.g *= 1.0 - .10 * min(ink, 1.0) * smoothstep(.04, .30, pic.r - pic.b); // 노랑에 먹이 얹히면 풀빛으로 보여서 조금 붉게 돌린다
	col *= black;

	// 젖은 먹의 윤기: 물 높이의 비탈이 위쪽 빛을 받는다
	vec2 lean = vec2(sx, sy.x);
	float sheen = smoothstep(.006, .070, dot(lean, vec2(.45, .89))) * smoothstep(.30, .80, s.r);
	col += vec3(.62, .66, .70) * sheen * .20 * (.4 + .6 * min(ink, 1.0));

	float wake = max(lamp_on, clamp(s.a + .4 * min(ink, 1.0), 0.0, 1.0));
	float breath = .5 + .5 * sin(p.x * 1.9 + p.y * 1.1 - clock * .42 + .8 * sin(p.y * 2.3 + clock * .23));
	col *= mix(mix(.62 + .20 * breath * breath, .97, wake), 1.0, calm);
	COLOR = vec4(col, clamp(gleam * .9 * (1.0 - min(ink, 1.0)) + sheen * .25, 0.0, 1.0));
}
