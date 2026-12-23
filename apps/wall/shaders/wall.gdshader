shader_type canvas_item;
render_mode unshaded;
// 제자리에 있는 알갱이는 원본 사진 그대로 보인다(점이 보이지 않게)
#include "common.gdshaderinc"
#include "photo.gdshaderinc"

uniform sampler2D motion : filter_nearest, repeat_disable;
uniform sampler2D life : filter_linear, repeat_disable;
uniform vec2 grid;
uniform float aspect = 1.777;
uniform float clock = 0.0;
uniform float calm = 0.0;
uniform float gain = 1.0;
uniform float fx_bloom = 1.0;
uniform float fx_edge = 1.0;

float away(vec2 cell) {
	return length(texture(motion, (cell + .5) / grid).xy);
}

void fragment() {
	vec2 g = UV * grid - .5;
	vec2 c = floor(g);
	vec2 f = smoothstep(0.0, 1.0, g - c);
	float gone = mix(mix(away(c), away(c + vec2(1.0, 0.0)), f.x), mix(away(c + vec2(0.0, 1.0)), away(c + vec2(1.0, 1.0)), f.x), f.y);
	vec4 l = texture(life, UV);
	float still = 1.0 - smoothstep(.0022, .0115, gone);
	vec2 a = (UV - rect0.xy) / rect0.zw;
	vec2 b = (UV - rect1.xy) / rect1.zw;
	vec3 col = mix(texture(photo0, a).rgb * inside(a), texture(photo1, b).rgb * inside(b), clamp(l.r, 0.0, 1.0));
	float light = lamp(UV * vec2(aspect, 1.0), l.b, calm, clock);
	// 알갱이가 떠난 자리에는 흐린 빛이 남는다. 헤친 자리에서는 다음 사진이 비친다
	vec3 under = photo(UV, clamp(l.r, 0.0, 1.0), 4.6) * light * mix(.74, .48, smoothstep(0.0, .6, l.g));
	vec3 seen = mix(under, col * light, still);
	// 번지는 빛 — 떠 있는 알갱이 둘레로 사진의 빛이 번진다. 알갱이가 내려앉으면 사라진다
	if (fx_bloom * (1.0 - calm) > .001) {
		float lit = 0.0;
		for (int i = 0; i < 8; i++) {
			float t = float(i) * .7854;
			vec2 q = vec2(cos(t) / aspect, sin(t)) * (i % 2 == 0 ? .035 : .080);
			lit += texture(life, UV + q).g;
		}
		lit = smoothstep(0.0, 1.0, lit / 8.0) * (1.0 - calm);
		vec3 glow = photo(UV, clamp(l.r, 0.0, 1.0), 6.0) * light * lit * .85 * fx_bloom;
		seen = 1.0 - (1.0 - min(seen, vec3(1.0))) * (1.0 - glow);
	}
	COLOR = vec4(seen * edge(UV, calm, fx_edge) * gain, 1.0);
}
