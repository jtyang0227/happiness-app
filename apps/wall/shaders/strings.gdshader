shader_type canvas_item;
render_mode unshaded, blend_premul_alpha;
// 현 — 한 가닥마다 제자리의 사진 한 줄을 지고 있다. 빨리 움직이는 동안에는 지나간 만큼 넓고 옅게 번진다
#include "common.gdshaderinc"
#include "strings_common.gdshaderinc"
#include "photo.gdshaderinc"
uniform sampler2D state : filter_nearest, repeat_disable;
uniform sampler2D shape : filter_nearest, repeat_disable;
uniform vec2 dots = vec2(1280.0, 720.0);
uniform float rows = 97.0;
uniform float calm = 0.0;
uniform float clock = 0.0;
const float FAT = .42;      // 현의 반지름 / 간격
const float EYE = 2.6;      // 벽에서 보는 사람까지
const float SHUTTER = .019; // 눈에 남는 시간(초)

varying vec2 across;        // 현의 가운데에서 떨어진 거리, 번진 거리의 반
varying vec2 lay;           // 이 가닥의 제자리 x, 높이
varying vec3 lean;          // 옆으로 기운 만큼, 앞으로 기운 만큼, 앞으로 나온 만큼
varying flat vec4 open;
varying flat vec4 life;     // 깨어남, 번쩍임, 비틀림, 남은 힘
varying flat float luck;

void vertex() {
	int i = int(VERTEX.x + .5);
	int r = int(VERTEX.y + .5);
	int last = int(rows) - 1;
	vec4 s = texelFetch(shape, ivec2(i, r), 0);
	int r0 = max(r - 1, 0);
	int r1 = min(r + 1, last);
	vec4 d = (texelFetch(shape, ivec2(i, r1), 0) - texelFetch(shape, ivec2(i, r0), 0)) * float(last) / float(r1 - r0);
	open = texelFetch(state, ivec2(i, 0), 0);
	life = vec4(texelFetch(state, ivec2(i, 2), 0).xyz, texelFetch(state, ivec2(i, 1), 0).w);
	luck = hash(vec2(float(i), 3.1));
	float X = home(i);
	float y = float(r) / float(last);
	float near = 1.0 + s.z / EYE;
	float x = aspect * .5 + (X + s.x - aspect * .5) * near;
	float blur = .5 * SHUTTER * abs(s.y) * near;
	float reach = pitch * FAT + blur + 1.5 / dots.y;
	across = vec2(UV.x * reach, blur);
	lay = vec2(X, y);
	lean = vec3(d.x, d.z, s.z);
	VERTEX = vec2(x + UV.x * reach, y) * dots.y;
}

void fragment() {
	float px = 1.0 / dots.y;
	float thick = pitch * FAT;
	float blur = max(across.y, px * .5);
	// 굵기와 지나간 거리를 겹친 사다리꼴 — 가장자리가 저절로 매끈하다
	float cover = min(1.0, thick / blur) * clamp((thick + blur - abs(across.x)) / (2.0 * min(thick, blur)), 0.0, 1.0);
	float swept = smoothstep(px, px * 5.0, across.y);
	float t = clamp(across.x / mix(thick, thick + blur, swept), -1.0, 1.0);
	float y = lay.y;

	// 비틀리며 넘어가는 이음매가 현을 가로지른다
	float roll = clamp(rolled(open, y) + abs(life.z) * .45 * sin(PI * along(y)) * (1.0 - calm), 0.0, 1.0);
	float seam = clamp((-cos(PI * roll) - t) * thick / px + .5, 0.0, 1.0) * smoothstep(0.0, .03, roll);
	float side = mix(open.z, 1.0 - open.z, mix(seam, roll, swept));
	vec3 own = photo(vec2((lay.x + t * thick) / aspect, y), side, 0.0);

	float light = lamp(vec2(lay.x, y), life.x, calm, clock);
	float round = sqrt(max(1.0 - t * t, 0.0));
	float body = mix(.66 + .56 * round, 1.08, swept * .8);
	// 기운 현은 빛을 달리 받는다 — 물결이 벽 전체의 결로 보인다
	float slope = lean.x * -.75 + lean.y * .55;
	body *= 1.0 + clamp(slope * 1.5, -.55, .9) + clamp(lean.z * 5.0, -.25, .35);
	vec3 col = own * body * light;

	// 머리카락처럼, 결이 빛에 수직인 높이에서만 윤이 난다. 현이 떨면 그 띠가 물결친다
	float band = (y - .23) * 1.05 + lean.x * .55 + lean.y * .9 + (luck - .5) * .05;
	float wide = exp(-band * band * 70.0);
	float thin = exp(-band * band * 900.0);
	float rib = exp(-(t + .28) * (t + .28) * 7.0);
	float flash = life.y;
	float stir = clamp(life.w * 1.4, 0.0, 1.0);
	float shine = (wide * (.05 + .16 * stir) + thin * (.05 + .75 * stir)) * mix(rib, .6, swept);
	// 다음 사진이 돌아 나오는 끝에서 불씨가 현을 타고 달린다
	float tip = (open.y - abs(y - open.x) - TWIST * .5) / .016;
	float spark = exp(-tip * tip) * smoothstep(0.0, .03, open.y) * stir;
	vec3 tint = own * 1.2 + .22;
	col += tint * (shine * light + (spark * .9 + flash * .22 * round) * (1.0 - calm)) * (1.0 - calm * .7);
	COLOR = vec4(col * cover, cover);
}
