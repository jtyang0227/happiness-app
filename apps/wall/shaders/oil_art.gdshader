shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 물감에 빛을 비춘다. 비스듬한 빛이 붓 자국의 둑과 골을 드러낸다
#include "common.gdshaderinc"
#include "photo.gdshaderinc"
#include "oil_common.gdshaderinc"
uniform sampler2D lay : filter_linear, repeat_disable;
uniform sampler2D mark : filter_linear, repeat_disable;
uniform sampler2D thin_h0 : filter_nearest, repeat_disable;
uniform sampler2D thin_h1 : filter_nearest, repeat_disable;
uniform float goal = 1.0;
uniform vec2 dots = vec2(1280.0, 720.0);
uniform float aspect = 1.777;
uniform float clock = 0.0;
uniform float calm = 0.0;

float high(vec2 uv) {
	return textureLod(lay, uv, 0.0).a;
}

void fragment() {
	vec2 one = 1.0 / dots;
	vec4 here = textureLod(lay, UV, 0.0);
	float r = high(UV + vec2(one.x, 0.0));
	float l = high(UV - vec2(one.x, 0.0));
	float b = high(UV + vec2(0.0, one.y));
	float t = high(UV - vec2(0.0, one.y));
	float r2 = high(UV + vec2(2.5 * one.x, 0.0));
	float l2 = high(UV - vec2(2.5 * one.x, 0.0));
	float b2 = high(UV + vec2(0.0, 2.5 * one.y));
	float t2 = high(UV - vec2(0.0, 2.5 * one.y));
	vec2 slope = (vec2(r - l, b - t) * .5 * .62 + vec2(r2 - l2, b2 - t2) * .2 * .38) * dots.y;
	slope *= .0092;                 // 물감의 두께(벽 높이의 1%쯤)
	slope /= sqrt(1.0 + .22 * dot(slope, slope)); // 깎아지른 자리도 새까매지지는 않게
	vec3 n = normalize(vec3(-slope, 1.0));

	float turn_ = clock * .11;
	vec3 lamp_ = normalize(vec3(-.62 + .16 * sin(turn_), -.70 + .10 * cos(turn_ * .7), .62));
	float flat_ = lamp_.z;
	float lit = max(dot(n, lamp_), 0.0) / flat_;
	// 둑이 드리우는 짧은 그늘
	vec2 to = lamp_.xy / length(lamp_.xy) / vec2(aspect, 1.0);
	float rise = 0.0;
	for (int i = 1; i <= 5; i++) {
		float d = float(i) * .0016;
		rise = max(rise, high(UV + to * d) - here.a - d * 62.0);
	}
	float dark = 1.0 - .42 * smoothstep(.02, .42, rise);
	vec3 mid = normalize(lamp_ + vec3(0.0, 0.0, 1.0));
	vec4 now = textureLod(mark, UV, 0.0);
	float wet = smoothstep(0.0, .35, now.b);
	float face = max(dot(n, mid), 0.0);
	float tight = mix(70.0, 120.0, wet);
	float gloss = max(pow(face, tight) - pow(mid.z, tight), 0.0);
	float sheen = max(pow(face, 12.0) - pow(mid.z, 12.0), 0.0);
	vec3 col = here.rgb * mix(1.0, lit, .74) * dark;
	// 어두운 물감은 윤기도 덜 튄다
	float body = mix(.30, 1.0, smoothstep(.02, .40, luma(here.rgb)));
	float shine = (gloss * mix(.34, .62, wet) + sheen * .10) * body;
	col += mix(here.rgb * 1.6, vec3(1.0, .97, .92), .62) * shine;

	// 손을 멈추면 붓질이 하나씩 사진으로 바뀐다
	if (calm > 0.0) {
		float side = 1.0 - goal;
		vec4 h = side < .5 ? textureLod(thin_h0, UV, 0.0) : textureLod(thin_h1, UV, 0.0);
		vec2 p = UV * vec2(aspect, 1.0);
		vec2 heart = p + h.yz * step(.5, h.a);
		float turn = vn(heart * vec2(43.1, 39.7) + 70.0) * .62;
		float gone = smoothstep(turn, turn + .24, calm * .94);
		col = mix(col, photo(UV, side, 0.0), gone);
		shine *= 1.0 - gone;
	}
	// 번지는 빛은 젖은 물감의 윤기와 아주 밝은 물감에서만 나온다
	COLOR = vec4(col, shine * 1.5 + (1.0 - calm) * .30 * smoothstep(.62, 1.05, luma(col)));
}
