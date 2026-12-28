shader_type canvas_item;
render_mode unshaded;
// 벽에 붙이는 마지막 그림(비단·유리창) — 그려 둔 그림에 번지는 빛을 얹는다. 손이 멈추면(calm 1) 사진 원본 그대로다
#include "common.gdshaderinc"
#include "sample.gdshaderinc"
#include "photo.gdshaderinc"

uniform sampler2D art : filter_linear, repeat_disable;
uniform sampler2D halo : filter_linear, repeat_disable;
uniform vec2 dots = vec2(1280.0, 720.0);  // 그려 둔 그림의 크기
uniform float calm = 0.0;
uniform float gain = 1.0;
uniform float goal = 1.0;
uniform float fx_bloom = 1.0;
uniform float fx_edge = 1.0;

// 밝은 자리가 하얗게 날아가지 않게 어깨를 눕힌다. 색은 두고 세기만 줄이다가, 아주 센 윤기만 희어진다
vec3 shoulder(vec3 c) {
	float m = max(c.r, max(c.g, c.b));
	float to = m < .78 ? m : .78 + .24 * (1.0 - exp((.78 - m) / .24));
	c *= to / max(m, 1e-4);
	return mix(c, vec3(to), .6 * smoothstep(1.0, 2.0, m));
}

void fragment() {
	vec2 a = (UV - rect0.xy) / rect0.zw;
	vec2 b = (UV - rect1.xy) / rect1.zw;
	vec3 plain = mix(texture(photo0, a).rgb * inside(a), texture(photo1, b).rgb * inside(b), 1.0 - goal);
	float still = smoothstep(.72, 1.0, calm);
	vec3 col = plain;
	if (still < 1.0) {
		col = max(crisp(art, UV, dots).rgb, 0.0);
		col += soft(halo, UV, ceil(dots / 4.0)).rgb * .40 * fx_bloom * (1.0 - calm);
		col *= edge(UV, calm, fx_edge * .7);
		col = mix(shoulder(col), col, calm);
		col = mix(col, plain, still);
	}
	COLOR = vec4(col * gain, 1.0);
}
