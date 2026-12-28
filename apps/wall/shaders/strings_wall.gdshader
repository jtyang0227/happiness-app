shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 현 뒤의 벽 — 다음 사진이 초점 나간 빛으로 비치고, 현들이 그 위에 그림자를 드리운다. 현이 벌어진 자리에서만 환하다
#include "common.gdshaderinc"
#include "strings_common.gdshaderinc"
uniform sampler2D state : filter_nearest, repeat_disable;
uniform sampler2D shape : filter_linear, repeat_disable;
uniform sampler2D blur0 : filter_linear, repeat_disable;
uniform sampler2D blur1 : filter_linear, repeat_disable;
uniform float many = 280.0;
uniform float rows = 97.0;
uniform float calm = 0.0;
uniform float clock = 0.0;

float swing(float i, float y) {
	return textureLod(shape, vec2((i + .5) / many, (y * (rows - 1.0) + .5) / rows), 0.0).x;
}

void fragment() {
	vec2 p = vec2(UV.x * aspect, UV.y);
	// 빛은 왼쪽 위에서 온다. 이 자리를 가리는 현을 거꾸로 찾아간다
	vec2 q = p - vec2(.011, .009);
	float i = (q.x - corner) / pitch - .5;
	float at = i;
	for (int k = 0; k < 3; k++) at = i - swing(at, q.y) / pitch;
	float spread = 1.0 + (swing(at + 2.5, q.y) - swing(at - 2.5, q.y)) / (5.0 * pitch);
	float cover = clamp(.84 / max(spread, .2), 0.0, 1.0);
	float bar = abs(fract(at + .5) - .5) * 2.0;             // 0 현의 한가운데, 1 현과 현 사이
	bar = smoothstep(.95, .35, bar) * smoothstep(1.2, 2.6, spread);
	float dark = max(cover * cover, bar * .75);

	ivec2 me = ivec2(clamp(int(at + .5), 0, int(many) - 1), 0);
	vec4 open = texelFetch(state, me, 0);
	float wake = texelFetch(state, me + ivec2(0, 2), 0).x;
	float shown = mix(open.z, 1.0 - open.z, rolled(open, UV.y));
	vec2 big = vec2(UV.x * .5, UV.y);
	vec3 next = mix(textureLod(blur1, big, 0.0).rgb, textureLod(blur0, big, 0.0).rgb, shown);
	float light = lamp(p, wake, calm, clock);
	vec3 col = next * .62 * (1.0 - .90 * dark) * light;
	float grain = hash(floor(p * vec2(900.0, 160.0))) - .5;
	col += (vec3(.012, .011, .010) + .005 * grain) * light;
	COLOR = vec4(col, 1.0);
}
