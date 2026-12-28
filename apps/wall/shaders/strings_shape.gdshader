shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 배음을 다시 더해 현의 모양을 만든다. 가로 = 몇 번째 현, 세로 = 높이. (옆으로, 옆 빠르기, 앞뒤로, 앞뒤 빠르기)
#include "common.gdshaderinc"
#include "strings_common.gdshaderinc"
uniform sampler2D state : filter_nearest, repeat_disable;
uniform float rows = 97.0;
uniform float clock = 0.0;
uniform float calm = 0.0;

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	float X = home(c.x);
	float e = along(float(c.y) / (rows - 1.0));
	float f = TAU * tune(X);
	float two = 2.0 * cos(PI * e);
	float s0 = 0.0;
	float s1 = sin(PI * e);
	vec4 o = vec4(0.0);
	for (int k = 1; k <= TONES; k++) {
		vec4 m = texelFetch(state, ivec2(c.x, HEAD + k - 1), 0);
		float w = f * overtone(k);
		o += vec4(m.x, m.y * w, m.z, m.w * w) * s1;
		float s2 = two * s1 - s0;
		s0 = s1;
		s1 = s2;
	}
	// 아무도 없으면 바람이 탄다
	float wake = texelFetch(state, ivec2(c.x, 2), 0).x;
	float h = hash(vec2(float(c.x), 19.7));
	float gust = .5 + .5 * sin(X * 2.6 - clock * .52 + 1.3 * sin(X * 1.1 + clock * .17));
	float sway = mix(.0075, .0013, wake) * (.15 + .85 * gust * gust) * (1.0 - calm);
	float a = clock * f * .34 + X * 7.0 + h * .5;
	float b = clock * f * .62 - X * 4.0 + h * .8;
	o.x += sway * (sin(PI * e) * sin(a) + .55 * sin(2.0 * PI * e) * sin(b));
	o.z += sway * (sin(PI * e) * cos(a) + .55 * sin(2.0 * PI * e) * cos(b));
	COLOR = o;
}
