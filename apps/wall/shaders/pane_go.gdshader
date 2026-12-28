shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 큰 물방울 하나하나의 한 걸음 — 맺히고, 이웃과 합쳐지고, 무거워지면 미끄러진다
#include "common.gdshaderinc"
#include "sample.gdshaderinc"
#include "pane_common.gdshaderinc"
#include "pane_hand.gdshaderinc"

uniform sampler2D state : filter_nearest, repeat_disable;
uniform sampler2D bead : filter_nearest, repeat_disable;
uniform sampler2D film : filter_linear, repeat_disable;
uniform vec3 front;                 // 번지는 물: x, y, 반지름(음수면 없음)
uniform vec4 roll;                  // 프레임마다 새로 던지는 주사위
uniform float rain = 0.0;           // 한 칸에 1초 동안 듣는 빗방울 수
uniform float calm = 0.0;

float wet(vec2 p) {
	return textureLod(film, p / vec2(aspect, 1.0), 0.0).g;
}

void fragment() {
	vec2 at = floor(UV * vec2(cells.x * 2.0, cells.y));
	float side = step(cells.x, at.x);
	vec2 c = at - vec2(side * cells.x, 0.0);
	vec4 a = big(state, c, 0.0);
	vec4 b = big(state, c, 1.0);

	// 빗방울이 듣는다. 이미 방울이 있으면 거기에 보탠다
	vec4 die = vec4(hash(c * 1.17 + roll.xy * 91.0), hash(c * 1.93 + roll.yz * 73.0), hash(c * 2.71 + roll.zw * 57.0), hash(c * 3.37 + roll.wx * 83.0));
	if (die.x < rain * dt) {
		float r = mix(.0044, .0150, pow(fract(die.x / max(rain * dt, 1e-6) * 7.0), 2.4));
		if (a.z > 0.0) {
			a.z = pow(a.z * a.z * a.z + r * r * r, 1.0 / 3.0);
			b.y = max(b.y, .55);
		} else {
			vec2 spot = .12 + .76 * die.yz;
			if (wet(place(c, spot)) < .3) {
				a = vec4(spot, r, 0.0);
				b = vec4(die.w, 1.0, 0.0, 0.0);
			}
		}
	}

	if (a.z > 0.0) {
		vec2 p = place(c, a.xy);
		float bulk = a.z * a.z * a.z;
		float most = bulk;
		float gone = 0.0;
		vec2 pull = vec2(0.0);
		// 닿은 이웃과 합친다. 큰 쪽이 작은 쪽을 삼키고, 둘의 무게 가운데로 옮겨 간다
		for (int i = 0; i < 9; i++) {
			vec2 o = vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
			if (i == 4) continue;
			vec4 m = big(state, c + o, 0.0);
			if (m.z <= 0.0) continue;
			vec2 d = (o + m.xy - a.xy) * CELL;
			if (length(d) < (a.z + m.z) * .84) {
				float w = m.z * m.z * m.z;
				if (a.z > m.z || (a.z == m.z && (o.y > 0.0 || (o.y == 0.0 && o.x > 0.0)))) {
					bulk += w;
					pull += d * w;
					a.w = max(a.w, m.w * .7);
					b.y = 1.0;
				} else {
					gone = 1.0;
				}
			}
		}
		p += pull / bulk;

		// 미끄러지는 길에 있던 잔 물방울을 먹는다
		vec4 small = textureLod(bead, (p + vec2(0.0, a.z * .8)) / (beads * BEAD), 0.0);
		bulk += small.r * small.r * small.r / (BEAD * BEAD) * 1.1 * a.z * a.w * dt;
		bulk *= exp(-dt * a.w * .85);                              // 지나온 길에 물을 남긴다
		float r = min(pow(bulk, 1.0 / 3.0), .0265);

		// 유리는 자리마다 붙드는 힘이 다르다. 그래서 가다 서다 한다
		float grip = .0112 + .0052 * fract(b.x * 7.31) - .0030 * smoothstep(.02, .2, wet(p + vec2(0.0, r * 1.6)));
		float slip = grain_noise(vec2(p.x * 31.0 + b.x * 17.0, p.y * 13.0));
		float want = r > grip ? min((r - grip) * 66.0 * mix(.08, 1.35, smoothstep(.24, .62, slip)) + .02, 1.1) : 0.0;
		float v = a.w + clamp(want - a.w, -dt * 7.0, dt * (1.2 + a.w * 5.0));
		float steer = wet(p + vec2(r * .9, r * 1.4)) - wet(p + vec2(-r * .9, r * 1.4));
		float sway = (grain_noise(vec2(p.y * 21.0, b.x * 97.0)) - .5) * .95 + clamp(steer * 1.6, -.55, .55);
		p += vec2(sway * .8, 1.0) * v * dt;
		b.z = mix(b.z, smoothstep(.01, .30, v), 1.0 - exp(-dt * (v > .02 ? 9.0 : 3.0)));
		b.w = mix(b.w, sway * .8 * b.z, 1.0 - exp(-dt * 8.0));
		b.y *= exp(-dt * 5.5);

		// 손은 방울을 앞과 옆으로 밀어낸다. 손 밑에 남은 것은 얇게 펴진다
		for (int i = 0; i < count; i++) {
			vec2 off;
			float d = swipe(p, i, off);
			float band = hands[i].z * BAND + r * .6;
			if (d < band) {
				vec2 dir = d > 1e-4 ? off / d : vec2(1.0, 0.0);
				p += (dir * (band - d) * .85 + pushes[i].xy * dt * .55) * press(i);
				r -= dt * .060 * press(i) * smoothstep(band, band * .5, d);
				b.y = max(b.y, .4 * press(i));
			}
		}

		// 물이 덮고 지나가면 씻겨 간다. 비가 그치면 하나씩 마른다
		if (p.y < pour(p.x, front, aspect) - .012) gone = 1.0;
		float dry = smoothstep(.02 + .55 * b.x, .22 + .55 * b.x, calm);
		r -= dt * (.0001 + .026 * dry);
		if (r < .0026 || p.y > 1.0 + r * 2.0) gone = 1.0;

		vec2 q = (p / CELL + vec2(0.0, 1.0)) - c;
		a = gone > .5 ? vec4(0.0) : vec4(clamp(q, vec2(-.95), vec2(1.95)), r, v);
	}
	COLOR = side > .5 ? b : a;
}
