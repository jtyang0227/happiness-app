shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled;
// 낱장이 떨어져 나간 뒤의 깊은 어둠. 다음 사진의 빛깔이 아주 흐리게 배어 있고, 회오리 가운데에서 불빛이 번진다
#include "common.gdshaderinc"
#include "raw.gdshaderinc"
#include "photo.gdshaderinc"
uniform float goal = 1.0;
uniform float calm = 0.0;
uniform float aspect = 1.777;
uniform float eye = 2.0;
uniform float storm = 0.0;
uniform float clock = 0.0;
varying vec2 p;
const float AWAY = 3.4;

void vertex() {
	p = vec2((UV.x - .5) * aspect * 1.05 + aspect * .5, (UV.y - .5) * 1.05 + .5);
	VERTEX = vec3(vec2(p.x - aspect * .5, .5 - p.y) * (eye + AWAY) / eye, -AWAY);
}

void fragment() {
	vec2 uv = p / vec2(aspect, 1.0);
	vec2 d = (p - vec2(aspect * .5, .50)) * vec2(1.0, 1.25);
	float mist = .5 + .5 * sin(p.x * 3.1 + sin(p.y * 4.0 - clock * .3) + clock * .21) * sin(p.y * 2.7 - clock * .17);
	vec3 stain = photo(uv, goal, 6.5) * .11 + photo(uv, 1.0 - goal, 6.5) * .05;
	vec3 glow = (photo(vec2(.5), goal, 9.0) * .55 + vec3(.34, .29, .22)) * exp(-dot(d, d) * 3.4) * storm;
	vec3 col = stain * (.7 + .5 * mist) + glow * (.34 + .12 * mist) + .010;
	col += (hash(FRAGCOORD.xy) - .5) / 190.0; // 어두운 번짐에 띠가 지지 않게
	ALBEDO = raw(mix(col, photo(uv, 1.0 - goal, 0.0), smoothstep(.35, 1.0, calm)));
}
