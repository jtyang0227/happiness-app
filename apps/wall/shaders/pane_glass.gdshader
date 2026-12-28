shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 유리창 그리기 — 마른 유리로는 지금 사진이, 물로는 다음 사진이 보인다. 알파는 번질 빛의 세기다
#include "common.gdshaderinc"
#include "sample.gdshaderinc"
#include "photo.gdshaderinc"

uniform sampler2D water : filter_linear, repeat_disable;
uniform sampler2D film : filter_linear, repeat_disable;
uniform sampler2D blur0 : filter_linear, repeat_disable;   // 김 너머의 사진(왼쪽 크게, 오른쪽 조금 흐린 것)
uniform sampler2D blur1 : filter_linear, repeat_disable;
uniform vec2 dots = vec2(1280.0, 720.0);
uniform vec2 film_dots = vec2(853.0, 480.0);
uniform float aspect = 1.777;
uniform float goal = 1.0;
uniform float lure = 0.0;         // 방울이 다음 사진을 비추는 정도
uniform float pour = 0.0;         // 물이 쏟아지는 중(1)이면 흐르는 물에는 늘 다음 사진이 비친다
uniform float calm = 0.0;
uniform float clock = 0.0;

const float DEPTH = .23;          // 유리에서 사진까지의 거리. 멀수록 방울 속에 넓은 풍경이 담긴다
const float THICK = .013;
const vec2 SUN = vec2(.44, .58);   // 왼쪽 위 창에서 드는 빛이 맺히는 기울기

// 물을 지나 보이는 풍경. 벽 밖은 거울처럼 접는다
vec3 scene(vec2 uv, float side, float shrink) {
	float own = side < .5 ? float(textureSize(photo0, 0).y) / rect0.w : float(textureSize(photo1, 0).y) / rect1.w;
	uv = 1.0 - abs(1.0 - abs(uv));
	return photo(uv, side, max(log2(own / dots.y) + shrink, 0.0));
}

vec3 haze(vec2 uv, float side, float small) {
	float half_dot = .5 / float(textureSize(blur0, 0).x);
	vec2 at = vec2(clamp(uv.x * .5, half_dot, .5 - half_dot) + small * .5, uv.y);
	return mix(textureLod(blur0, at, 0.0).rgb, textureLod(blur1, at, 0.0).rgb, side);
}

float thick(vec2 uv) {
	return soft(film, uv, film_dots).g;
}

// 흐르는 물에 이는 잔물결
float ripple(vec2 p) {
	return grain_slant(vec2(p.x * 44.0 + 1.6 * grain_slant(p * vec2(9.0, 5.0)), p.y * 4.5 - clock * 3.1)) + .5 * grain_slant(vec2(p.x * 97.0, p.y * 8.0 - clock * 5.3));
}

void fragment() {
	vec2 k = vec2(aspect, 1.0);
	vec2 p = UV * k;
	float base = 1.0 - goal;
	vec2 d = 1.0 / dots;
	vec4 w = textureLod(water, UV, 0.0);
	vec2 rise = vec2(textureLod(water, UV + vec2(d.x, 0.0), 0.0).r - textureLod(water, UV - vec2(d.x, 0.0), 0.0).r,
			textureLod(water, UV + vec2(0.0, d.y), 0.0).r - textureLod(water, UV - vec2(0.0, d.y), 0.0).r) * dots.y * .5;
	d = 1.0 / film_dots;
	vec4 f = soft(film, UV, film_dots);
	vec2 wave = vec2(thick(UV + vec2(d.x, 0.0)) - thick(UV - vec2(d.x, 0.0)), thick(UV + vec2(0.0, d.y)) - thick(UV - vec2(0.0, d.y))) * film_dots.y * .5 * THICK;

	float deep = smoothstep(.18, .55, f.g);
	float r = ripple(p);
	wave += vec2(ripple(p + vec2(.003, 0.0)) - r, ripple(p + vec2(0.0, .006)) - r) * deep * .55;
	wave /= 1.0 + .9 * length(wave);

	float drop = w.g;
	float flood = smoothstep(.09, .16, f.g);
	float wet = max(drop, flood);
	vec2 lean = mix(wave * flood, rise, drop);
	vec2 at = UV + lean * DEPTH / k;
	float shrink = log2(max(max(length(dFdx(at) * k), length(dFdy(at) * k)) * dots.y, 1.0));
	vec3 seen = scene(at, base, shrink);
	float hint = max(lure, pour * flood);
	if (hint > .001) {
		// 다음 사진이 훨씬 어두우면 방울이 검은 티처럼 보인다. 제 빛깔은 두고 둘레만큼 밝힌다
		vec3 next = scene(at, goal, shrink);
		float lift = dot(haze(UV, base, 0.0), vec3(.3, .5, .2)) * .75 / max(dot(next, vec3(.3, .5, .2)), .01);
		next *= mix(clamp(lift, 1.0, 5.0), 1.0, flood);
		seen = mix(seen, next, hint);
	}

	// 마른 유리 — 김이 짙을수록 뒤가 흐리고 뿌옇다
	float mist = f.r * (1.0 - flood);
	vec3 far = haze(UV, base, 0.0);
	vec3 dry = scene(UV, base, 0.0);
	dry = mix(dry, mix(haze(UV, base, 1.0), far, smoothstep(.25, .95, mist)), smoothstep(.02, .36, mist));
	float mottle = cloud(p * 26.0);
	float pale = dot(far, vec3(.3, .5, .2));
	dry = mix(dry, vec3(pale * .55 + .045), mist * (.08 + .09 * mottle));
	dry += (hash(UV * dots + fract(clock) * 61.0) - .5) * .012 * mist;
	// 물방울이 김 위에 드리우는 그늘과, 빛이 모여 그 아래 맺히는 밝은 자리
	float under = textureLod(water, UV - vec2(.0030 / aspect, .0044), 0.0).g;
	dry *= 1.0 - under * (1.0 - drop) * mix(.06, .30, mist);

	// 물 — 가장자리는 어둡고, 왼쪽 위에 창이 비치고, 오른쪽 아래에 빛이 모인다
	float steep = length(lean);
	vec3 col = seen * (1.0 + .10 * drop);
	col *= 1.0 - .66 * smoothstep(1.0, 2.15, steep) * drop - .22 * smoothstep(.25, .9, steep) * (1.0 - drop);
	vec3 day = scene(vec2(.5, .35), base, 7.0);
	day = mix(vec3(1.0), day / max(max(day.r, max(day.g, day.b)), .08), .45);
	vec2 o = lean + SUN * 1.15;
	col += (seen * .9 + day * .10) * exp(-dot(o, o) / .20) * .75 * drop;
	vec2 g = lean - SUN;
	g = vec2(g.x * .955 - g.y * .296, g.x * .296 + g.y * .955);
	vec2 fine = fwidth(g) * .8 + .015;
	vec2 pane = smoothstep(vec2(.18, .22) + fine, vec2(.18, .22) - fine, abs(g));
	vec2 bars = smoothstep(vec2(.004), vec2(.030) + fine, abs(g));
	float shine = pane.x * pane.y * mix(1.0, bars.x * bars.y, smoothstep(.007, .011, w.b)) * drop * .92;
	float glide = exp(-dot(g, g) / .034) * (1.0 - drop) * flood * .55;
	glide += exp(-dot(lean + SUN * .8, lean + SUN * .8) / .03) * (1.0 - drop) * flood * .16;

	float lip = 4.0 * flood * (1.0 - flood) * (1.0 - drop);
	col = mix(dry, col, wet) * (1.0 - .22 * lip * mix(.5, 1.0, mist));
	col += day * (shine + glide);
	float light = lamp(p, f.b, calm, clock);
	// 번지는 빛은 창이 비친 자리와, 물에 비쳐 일렁이는 해·불빛에서 나온다
	float blaze = smoothstep(.55, .95, dot(col, vec3(.35, .45, .20))) * wet;
	COLOR = vec4(col * light, clamp((shine * 1.2 + glide + blaze) * light, 0.0, 1.0));
}
