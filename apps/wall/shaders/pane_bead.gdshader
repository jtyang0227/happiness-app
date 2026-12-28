shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 잔 물방울 — r 크기, g 다 자랐을 때의 크기, b 마르는 차례
#include "common.gdshaderinc"
#include "sample.gdshaderinc"
#include "pane_common.gdshaderinc"
#include "pane_hand.gdshaderinc"

uniform sampler2D prev : filter_nearest, repeat_disable;
uniform sampler2D state : filter_nearest, repeat_disable;
uniform sampler2D film : filter_linear, repeat_disable;
uniform vec3 front;
uniform vec4 roll;
uniform float rain = 0.0;
uniform float calm = 0.0;

void fragment() {
	vec2 c = floor(UV * beads);
	vec2 p = seat(c);
	vec4 s = textureLod(prev, UV, 0.0);
	vec4 f = textureLod(film, p / vec2(aspect, 1.0), 0.0);
	float gone = 0.0;
	float rim = 0.0;

	vec2 cell = floor(p / CELL + vec2(0.0, 1.0));
	for (int i = 0; i < 9; i++) {
		vec2 n = cell + vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
		vec4 m = big(state, n, 0.0);
		if (m.z > 0.0 && distance(p, place(n, m.xy)) < m.z + s.r * .7) gone = 1.0;
	}
	for (int i = 0; i < count; i++) {
		vec2 off;
		float d = swipe(p, i, off);
		float band = hands[i].z * BAND;
		float firm = step(.45, press(i));
		if (d < band * .97) gone = max(gone, firm);
		else if (d < band * 1.2) rim = max(rim, firm * fore(i, off));
	}
	if (f.g > .27 || p.y < pour(p.x, front, aspect)) gone = 1.0;

	if (gone > .5 || s.b == 0.0) {
		float h = hash(c + roll.xy * 131.0);
		float k = hash(c * 1.7 + roll.zw * 77.0);
		s = vec4(0.0, h < .14 + .50 * grain_slant(c * .06 + 9.0) ? 0.0 : mix(.0007, .0047, pow(k, 2.6)), .01 + .99 * hash(c * 2.3 + roll.yz * 53.0), 1.0);
	} else {
		// 물줄기가 끊어지는 자리와 손이 밀어낸 가장자리에서는 금방 굵어진다
		float torn = smoothstep(.015, .06, f.g) * (1.0 - smoothstep(.15, .26, f.g));
		float full = max(s.g, max(torn * mix(.0016, .0042, s.b), rim * mix(.0020, .0047, s.b)));
		float grow = (.0004 + .0030 * smoothstep(.02, .4, rain)) * (1.0 - .93 * f.a) + .022 * torn + .070 * rim;
		float dry = smoothstep(.02 + .58 * s.b, .20 + .58 * s.b, calm);
		grow *= 1.0 - smoothstep(.0, .12, calm);
		if (rim + torn > .1) s.g = full;
		s.r = clamp(min(s.r + grow * dt, max(full, s.r)) - dt * .012 * dry, 0.0, .0049);
	}
	COLOR = s;
}
