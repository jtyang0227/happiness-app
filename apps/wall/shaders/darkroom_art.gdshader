shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 암실 — 접시 속의 인화지. 손을 놀리면 불이 꺼져 붉은 안전등만 남는다. 손이 지나간 자리는 지금 사진의 은이 빠지고
// 다음 사진이 어두운 데부터 은 알갱이로 맺힌다. 다 맺히면 밝은 데부터 등이 켜지듯 제 색이 올라온다. 알파는 번지는 빛이 덜어 갈 세기다
#include "common.gdshaderinc"
#include "sample.gdshaderinc"
#include "photo.gdshaderinc"

uniform sampler2D chem : filter_linear, repeat_disable;
uniform sampler2D lamp_ : filter_linear, repeat_disable;
uniform sampler2D wave : filter_linear, repeat_disable;
uniform vec2 cells = vec2(853.0, 480.0);
uniform vec2 wave_cells = vec2(320.0, 180.0);
uniform vec2 lamp_cells = vec2(107.0, 60.0);
uniform vec2 dots = vec2(1280.0, 720.0);
uniform float aspect = 1.777;
uniform float clock = 0.0;
uniform float calm = 0.0;
uniform float goal = 1.0;

const vec3 WHITE = vec3(1.0, .93, .82); // 인화지에 비친 전구 빛

float grey(vec3 c) {
	return dot(c, vec3(.299, .587, .114));
}

vec3 seen(vec2 uv, float side) {
	vec2 a = (uv - rect0.xy) / rect0.zw;
	vec2 b = (uv - rect1.xy) / rect1.zw;
	return mix(texture(photo0, a).rgb * inside(a), texture(photo1, b).rgb * inside(b), side);
}

// 붉은 안전등 아래에서 보이는 색. 밝은 데일수록 주황으로 기운다
vec3 safe(float x) {
	return vec3(x, .30 * x * x, .115 * x * x * x) * (1.0 - .10 * x);
}

// 0에서 1로 가는데 순서가 있다. order가 작은 데가 먼저 바뀐다
float turn(float t, float order, float soft_) {
	return smoothstep(0.0, 1.0, (t * (1.0 + soft_) - order) / soft_);
}

void fragment() {
	vec2 k = vec2(aspect, 1.0);
	vec2 p = UV * k;
	float loose = 1.0 - calm;

	// 접시에 담긴 약의 물결
	vec2 px = 1.0 / wave_cells;
	vec4 w = soft(wave, UV, wave_cells);
	float wl = soft(wave, UV - vec2(px.x, 0.0), wave_cells).r;
	float wr = soft(wave, UV + vec2(px.x, 0.0), wave_cells).r;
	float wt = soft(wave, UV - vec2(0.0, px.y), wave_cells).r;
	float wb = soft(wave, UV + vec2(0.0, px.y), wave_cells).r;
	vec2 n = vec2(wr - wl, wb - wt) * .5 * wave_cells.y;
	float bend = (wl + wr + wt + wb - 4.0 * w.r) * wave_cells.y;
	// 짙은 약과 묽은 약이 만나는 데서는 빛이 휜다
	vec2 cell = 1.3 / cells;
	vec4 s = soft(chem, UV, cells);
	vec2 thick = vec2(soft(chem, UV + vec2(cell.x, 0.0), cells).g, soft(chem, UV + vec2(0.0, cell.y), cells).g) - s.g;
	n += thick * 1.9;
	n *= loose;
	vec2 bent = UV + n * .030 / k;

	// 상은 종이 결과 약의 얼룩을 따라 고르지 않게 맺힌다
	float t = mix(1.0 - s.r, s.r, goal);
	float speck = hash(floor(UV * dots / max(dots.y / 760.0, 1.0)));
	float tooth = grain_slant(p * 210.0) - .5;
	float blot = (cloud(p * 3.9 + 4.0) - .5) * .46 + (cloud(p * 10.5) - .5) * .26 + (cloud(p * 27.0) - .5) * .12;
	t = clamp(t + (blot + (speck - .5) * .07 + tooth * .05) * 4.0 * t * (1.0 - t), 0.0, 1.0);

	vec3 now = seen(bent, 1.0 - goal);
	vec3 next = seen(bent, goal);
	float la = grey(now);
	float lb = grey(next);
	float wide = grey(photo(bent, goal, 5.0));

	vec2 room = soft(lamp_, UV, lamp_cells).rg;

	// 1. 붉은 등 아래에서 지금 사진의 은이 빠지고 다음 사진의 은이 맺힌다. 다음 사진의 어두운 데가 먼저 떠오른다.
	//    어두운 사진도 붉은 등 아래에서 읽히도록 둘레와 견주어 밝힌다(암실에서 손으로 가려 밝히는 닷징)
	float dodge = clamp(.46 + (wide - .5) * .55 + (lb - wide) * 1.5, .02, 1.0);
	float swap = turn(clamp(t / .52, 0.0, 1.0), .62 * smoothstep(.05, .95, dodge) + .38 * speck, .55);
	float bare = 4.0 * swap * (1.0 - swap); // 은이 빠진 흰 종이가 비치는 만큼
	float plate = mix(la, dodge, swap) + bare * .11 * (1.0 - dodge * .5);

	// 2. 불이 밝은 데부터 들어온다. 막 켜진 데는 전구 빛처럼 따뜻하고, 곧 제 색이 된다
	float glow = turn(clamp((t - .40) / .46, 0.0, 1.0), .78 * (1.0 - smoothstep(.04, .92, mix(lb, wide, .35))) + .22 * speck, .82);
	float done = smoothstep(.30, .98, glow) * smoothstep(.50, .90, t);
	vec3 warm = WHITE * mix(dodge, lb, .86);
	vec3 white = mix(warm, next, done);
	float flash = glow * (1.0 - done);
	white *= 1.0 + .30 * flash;

	// 붉은 등은 위쪽 가운데에 하나 걸려 있다. 아무도 없으면 숨 쉬듯 밝아졌다 어두워진다
	vec2 from = (UV - vec2(.5, -.08)) * vec2(.95, 1.0);
	float fall = .60 + .62 * exp(-1.5 * dot(from, from));
	float asleep = (1.0 - smoothstep(.0, .9, w.b)) * loose;
	float breath = .5 + .5 * sin(p.x * 1.9 + p.y * 1.1 - clock * .42 + .8 * sin(p.y * 2.3 + clock * .23));
	float night = max(clamp(room.r * 1.10 - .03, 0.0, 1.0) * loose, asleep);
	float dim = mix(.70, .50 + .34 * breath * breath, asleep) * fall * (1.0 + tooth * .10);
	vec3 rest_ = mix(now, safe(la * dim), night);
	// 맺히는 자리는 새 약이 고여 조금 더 환하고, 곁의 다 된 사진에서 빛이 새어 든다
	float wet = smoothstep(.0, .25, t);
	float bright = plate * dim * mix(1.0, 1.42, wet);
	vec3 red = safe(clamp(bright, 0.0, 1.0));
	float leak = clamp(room.g, 0.0, 1.0) * loose;
	red += vec3(1.0, .55, .28) * plate * leak * .34;
	vec3 dark = mix(mix(now, warm, swap), red, night);
	vec3 lit = mix(dark, white, glow);

	// 손이 멎으면 맺힌 것이 씻겨 나가고 지금 사진이 돌아온다
	float hold = smoothstep(0.0, 1.0, s.b * 1.4 - .4 * la);
	vec3 col = mix(rest_ + vec3(1.0, .55, .28) * la * leak * .20 * night, lit, hold);
	float ruby = night * (1.0 - glow * hold);

	// 약에 모인 빛과 등의 반사
	col *= 1.0 + clamp(bend * .55, -.22, .50) * loose;
	vec3 nn = normalize(vec3(-n * 1.5, 1.0));
	vec2 seat = (UV - .5) * vec2(.34 * aspect, .34);
	float spot = pow(max(dot(nn, normalize(vec3(vec2(-.10, -.25) - seat * .35, 1.0))), 0.0), 700.0);
	float broad = max(pow(max(dot(nn, normalize(vec3(-.08, -.22, 1.0))), 0.0), 80.0) - .10, 0.0);
	float shine = (spot * .60 + broad * .10) * loose * mix(.45, 1.0, 1.0 - asleep);
	col += mix(vec3(1.0, .95, .87), vec3(1.0, .34, .16), ruby) * shine;

	// 붉은 등 아래에서는 젖은 종이의 밝은 데가 둘레로 조금 번진다
	float halate = ruby * smoothstep(.34, .86, mix(la * dim, bright, hold)) * .20 * loose;
	COLOR = vec4(col, clamp(shine * 1.2 + halate + flash * hold * (.15 + .75 * lb), 0.0, 1.0));
}
