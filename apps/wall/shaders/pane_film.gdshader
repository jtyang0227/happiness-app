shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 유리에 낀 김과 흐르는 물 — r 김, g 물의 두께, b 깨어난 정도, a 방금 닦은 자리(1을 넘으면 손가락으로 그은 자리)
#include "common.gdshaderinc"
#include "sample.gdshaderinc"
#include "pane_common.gdshaderinc"
#include "pane_hand.gdshaderinc"

uniform sampler2D prev : filter_linear, repeat_disable;
uniform sampler2D state : filter_nearest, repeat_disable;
uniform vec4 people[8];
uniform int crowd = 0;
uniform vec3 front;
uniform float calm = 0.0;
uniform float clock = 0.0;

float over(vec2 uv) {
	return uv.y < 0.0 ? 0.0 : textureLod(prev, uv, 0.0).g;
}

void fragment() {
	vec2 k = vec2(aspect, 1.0);
	vec2 p = UV * k;
	vec4 s = textureLod(prev, UV, 0.0);
	float mist = s.r;
	float wiped = s.a * exp(-dt / 7.0);
	float drawn = clamp(wiped - 1.0, 0.0, 1.0) * (1.0 - smoothstep(0.0, .10, calm)); // 손가락으로 그은 자리는 젖은 채로 남는다

	// 물은 두꺼울수록 빨리 흘러내린다. 뒤의 두꺼운 물이 앞을 따라잡아 띠가 진다
	float thick = max(s.g, max(over(UV - vec2(0.0, .006)), over(UV - vec2(0.0, .014))));
	float fall = .95 * thick * thick;
	thick = max(s.g, over(UV - vec2(0.0, fall * dt)));
	fall = .95 * thick * thick;
	float lean = (.62 * grain_slant(vec2(p.x * 11.0, p.y * 5.0)) + .38 * grain_slant(vec2(p.x * 31.0, p.y * 9.0 + 3.0)) - .5) * mix(1.5, .34, smoothstep(.35, .8, thick)) * fall;
	float g = over(UV - vec2(lean / aspect, fall) * dt);
	// 표면 장력 — 젖은 데끼리 물결을 펴고, 마른 데로는 번지지 않는다
	vec2 px = 1.0 / vec2(textureSize(prev, 0));
	float total = 0.0;
	float share = 0.0;
	for (int i = 0; i < 4; i++) {
		vec2 step_ = i < 2 ? vec2(float(i) * 2.0 - 1.0, 0.0) : vec2(0.0, float(i) * 2.0 - 5.0);
		float n = over(UV + step_ * px * 1.5);
		float w = smoothstep(.03, .14, n);
		total += n * w;
		share += w;
	}
	if (share > 0.0) g = mix(g, total / share, clamp(dt * 26.0 * smoothstep(.12, .45, g), 0.0, .6) * share * .25);
	float rough = .6 * grain_slant(p * 21.0) + .4 * grain_slant(p * 47.0 + 5.0);
	g -= dt * (g * (.10 + .50 * rough + .45 * (1.0 - smoothstep(.15, .45, g))) + .048) * (1.0 - .97 * min(drawn * 3.0, 1.0));
	g = max(g, 0.0);

	// 미끄러지는 방울이 물길을 남긴다
	vec2 cell = floor(p / CELL + vec2(0.0, 1.0));
	for (int i = 0; i < 9; i++) {
		vec2 n = cell + vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
		vec4 m = big(state, n, 0.0);
		if (m.z <= 0.0 || m.w < .012) continue;
		vec2 d = p - place(n, m.xy);
		d.y += clamp(-d.y, 0.0, m.w * dt + m.z * .6);
		float w = m.z * .62;
		float q = clamp(length(d) / w, 0.0, 1.0);
		g = max(g, .52 * sqrt(1.0 - q * q) * smoothstep(.012, .07, m.w) * (1.0 - smoothstep(.16, .34, s.g))); // 이미 물이 덮은 곳에는 자국이 남지 않는다
	}

	// 손 — 김을 닦고, 물을 가장자리로 밀어내고, 가는 물 자국을 남긴다
	float breath = 0.0;
	float have = smoothstep(.15, .5, max(mist, g * 2.0));
	for (int i = 0; i < count; i++) {
		vec2 off;
		float d = swipe(p, i, off);
		float band = hands[i].z * BAND;
		float firm = press(i);
		vec2 dir = normalize(pushes[i].xy + vec2(1e-4, 0.0));
		float across = dot(p, vec2(-dir.y, dir.x));
		float along = dot(p, dir);
		float ragged = band * (.90 + .16 * grain_noise(vec2(along * 38.0, across * 21.0 + float(i) * 7.0)));
		float on = smoothstep(ragged, ragged * .84, d) * firm;
		float streak = grain_slant(vec2(across * 170.0, along * 4.0)) * grain_slant(vec2(across * 61.0, along * 9.0 + 5.0));
		mist = mix(mist, min(mist, .15 * smoothstep(.30, .62, streak)), on);
		g = mix(g, .30 * have * smoothstep(.34, .70, streak), on);
		float finger = on * (1.0 - smoothstep(.040, .050, band)); // 가는 손가락이 지나간 자리에는 물이 얇게 남아 다음 사진이 비친다
		g = max(g, .172 * finger);
		wiped = max(wiped, on + finger);
		float q = (d - band * 1.03) / .0068;
		g = max(g, exp(-q * q) * (.13 + .62 * grain_noise(vec2(along * 47.0, 3.0)) * grain_noise(vec2(along * 13.0, across * 3.0 + 8.0))) * have * firm * fore(i, off));
		q = max(d - band, 0.0) / .24;
		breath = max(breath, exp(-q * q) * hands[i].w);
	}

	// 위에서 쏟아지는 물 — 끝은 둥글고 두껍고, 그 뒤로 얇게 따라 내려온다
	float line = pour(p.x, front, aspect);
	if (p.y < line) {
		float slope = (pour(p.x + .004, front, aspect) - pour(p.x - .004, front, aspect)) / .008;
		float back = (line - p.y) / sqrt(1.0 + slope * slope);
		float beat = grain_slant(vec2(p.x * 9.0, p.y * 3.0 - clock * 1.3)) * .5 + grain_slant(vec2(p.x * 34.0, p.y * 5.0 - clock * 1.9)) * .6;
		float body = .30 + .42 * beat * beat;
		float shape = (body + .62 * exp(-back * back / .0011)) * sqrt(clamp(back / .013, 0.0, 1.0));
		g = mix(shape, max(g, body), smoothstep(.07, .16, back));
		if (p.y < .03) g = max(g, .36 + .80 * beat * beat);
	}

	// 김은 손 둘레에서 먼저 피고, 비가 그치면 군데군데 걷힌다
	float awake = 1.0 - smoothstep(0.0, .10, calm);
	mist += dt * (.30 + 2.4 * breath) * (.55 + .9 * rough) * (1.0 - .94 * min(wiped, 1.0)) * awake * (1.0 - smoothstep(.08, .14, g));
	mist -= dt * 8.0 * smoothstep(.10, .20, g);
	float spot = cloud(p * 5.5);
	mist -= dt * 1.9 * smoothstep(spot * .8 - .16, spot * .8 + .10, calm);

	float near = calm;
	for (int i = 0; i < crowd; i++) {
		float x = p.x - people[i].x;
		float reach = mix(.35, .95, people[i].y);
		near = max(near, people[i].y * exp(-x * x / (reach * reach)));
	}
	near = clamp(near * 1.25, 0.0, 1.0);
	s.b += (near - s.b) * (1.0 - exp(-dt * (near > s.b ? 1.9 : .45)));
	COLOR = vec4(clamp(mist, 0.0, 1.0), min(g, 1.4), s.b, wiped);
}
