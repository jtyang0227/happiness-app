shader_type canvas_item;
render_mode unshaded;
// 수면 — 물 위에 뜬 물감으로 사진을 본다. 손이 멈추면(calm 1) 사진 원본 그대로다
#include "common.gdshaderinc"
#include "sample.gdshaderinc"
#include "photo.gdshaderinc"

uniform sampler2D dye : filter_linear, repeat_disable;
uniform sampler2D wave : filter_linear, repeat_disable;
uniform vec2 cells = vec2(853.0, 480.0);
uniform vec2 wave_cells = vec2(320.0, 180.0);
uniform float aspect = 1.777;
uniform float clock = 0.0;
uniform float calm = 0.0;
uniform float gain = 1.0;
uniform float goal = 1.0;
uniform vec4 front = vec4(0.0, 0.0, -1.0, 0.0);
uniform float fx_bloom = 1.0;
uniform float fx_edge = 1.0;

vec3 seen(vec2 uv, float side) {
	vec2 a = (uv - rect0.xy) / rect0.zw;
	vec2 b = (uv - rect1.xy) / rect1.zw;
	return mix(texture(photo0, a).rgb * inside(a), texture(photo1, b).rgb * inside(b), side);
}

void fragment() {
	vec2 k = vec2(aspect, 1.0);
	vec2 p = UV * k;
	float loose = 1.0 - calm;
	vec2 px = 1.0 / wave_cells;
	vec4 w = soft(wave, UV, wave_cells);
	float wl = soft(wave, UV - vec2(px.x, 0.0), wave_cells).r;
	float wr = soft(wave, UV + vec2(px.x, 0.0), wave_cells).r;
	float wt = soft(wave, UV - vec2(0.0, px.y), wave_cells).r;
	float wb = soft(wave, UV + vec2(0.0, px.y), wave_cells).r;
	vec2 n = vec2(wr - wl, wb - wt) * .5 * wave_cells.y * loose;
	float bend = (wl + wr + wt + wb - 4.0 * w.r) * wave_cells.y * loose;
	// 물낯의 잔주름
	float t = clock * .22;
	vec2 e = vec2(.004, 0.0);
	vec2 f1 = p * 5.0 + vec2(t, -t * .7);
	vec2 f2 = p * 11.0 + vec2(-t * 1.3, t * .9);
	float c0 = grain_noise(f1) + .45 * grain_noise(f2);
	vec2 fine = vec2(grain_noise(f1 + e.xy * 5.0) + .45 * grain_noise(f2 + e.xy * 11.0) - c0, grain_noise(f1 + e.yx * 5.0) + .45 * grain_noise(f2 + e.yx * 11.0) - c0) / e.x;
	n += fine * .0035 * loose;

	vec2 bent = UV + n * .055 / k;
	vec4 s = soft(dye, bent, cells);
	vec2 cell = 1.0 / cells;
	vec4 sl = soft(dye, bent - vec2(cell.x, 0.0), cells);
	vec4 sr = soft(dye, bent + vec2(cell.x, 0.0), cells);
	vec4 st = soft(dye, bent - vec2(0.0, cell.y), cells);
	vec4 sb = soft(dye, bent + vec2(0.0, cell.y), cells);
	vec2 from = bent + s.xy * loose / k;
	from = 1.0 - abs(1.0 - abs(from)); // 벽 밖에서 밀려온 물감은 가장자리를 접어서 읽는다
	float side = mix(s.b, 1.0 - goal, smoothstep(.75, 1.0, calm));
	float wide = max(fwidth(side), .02);
	side = mix(clamp(side, 0.0, 1.0), smoothstep(.5 - wide, .5 + wide, side), loose);

	// 물감이 얼마나 늘어났나
	vec2 dx = vec2(1.0, 0.0) + (sr.xy - sl.xy) * .5 * cells.y;
	vec2 dy = vec2(0.0, 1.0) + (sb.xy - st.xy) * .5 * cells.y;
	float pull = clamp(.5 * (dot(dx, dx) + dot(dy, dy)) - 1.0, 0.0, 30.0);
	float torn = smoothstep(30.0, 9.0, pull); // 여기서부터는 늘어난 것이 아니라 끊긴 자리다
	pull = (1.0 - exp(-pull * .30)) * torn;
	// 늘어난 물감은 결을 따라 갈라져 밑의 물이 비친다. 결은 원래 자리에 붙어 있어 함께 휘말린다
	vec2 home = from * k;
	float vein = cloud(home * vec2(34.0, 30.0));
	// 결이 화소보다 가늘게 말려들면 점선으로 부서지니 고르게 편다
	vec2 spread = max(fwidth(home), vec2(length(dx), length(dy)) * fwidth(p).y) * 34.0;
	vein = mix(vein, .66, smoothstep(.25, 1.1, max(spread.x, spread.y)));
	float open = smoothstep(.66, .40, vein + (1.0 - max(s.a * 1.25, pull * mix(.60, .34, smoothstep(0.0, .2, front.z)))) * .62) * loose;
	open = max(open, smoothstep(.55, .95, s.a + (vein - .5) * .5) * loose);

	vec3 paint = seen(from, side);
	float wake = w.b;
	float light = lamp(p, wake, calm, clock);

	// 밑의 물: 깊고 어둡고, 다음 사진이 흐리게 가라앉아 있다
	float net = bend * 1.6 + (c0 - .72) * .5 * loose;
	vec3 deep = photo(bent + n * .05 / k, goal, 5.2);
	vec3 water = deep * (.30 + .28 * max(net, 0.0)) + vec3(.006, .012, .018);
	vec3 col = mix(paint, water, open * .94);

	// 물결이 모으는 빛
	col *= 1.0 + clamp(net * .55, -.30, .75) * loose;
	// 물감 가장자리의 두께 — 빛 쪽은 밝고 반대쪽은 그늘진다
	vec2 lip = vec2(sr.b - sl.b, sb.b - st.b) * (goal * 2.0 - 1.0);
	float ridge = dot(lip, vec2(-.55, -.83)) * loose;
	col += ridge * .30 * (.25 + paint) * light;

	col *= light * (1.0 + .12 * loose * wake);
	// 전시장 조명이 물낯에 비친다
	vec3 nn = normalize(vec3(-n * 1.6, 1.0));
	vec2 seat = (UV - .5) * vec2(.34 * aspect, .34);
	float warm = pow(max(dot(nn, normalize(vec3(vec2(-.17, -.24) - seat * .35, 1.0))), 0.0), 900.0);
	float cool = pow(max(dot(nn, normalize(vec3(vec2(.22, -.12) - seat * .35, 1.0))), 0.0), 1300.0);
	float broad = pow(max(dot(nn, normalize(vec3(-.14, -.20, 1.0))), 0.0), 90.0) - .06;
	float lit = mix(.35, 1.0, wake) * loose;
	col += (vec3(1.0, .93, .82) * warm * .75 + vec3(.72, .84, 1.0) * cool * .36) * lit;
	col += max(broad, 0.0) * vec3(.9, .95, 1.0) * .055 * lit * fx_bloom;
	COLOR = vec4(col * edge(UV, calm, fx_edge * .7) * gain, 1.0);
}
