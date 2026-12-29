shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled;
// 조각 뒤의 바닥. 조각이 높이 솟았을 때 틈으로만 보인다
#include "common.gdshaderinc"
#include "raw.gdshaderinc"
#include "photo.gdshaderinc"
uniform float goal = 1.0;
uniform float calm = 0.0;
uniform float aspect = 1.777;
uniform float eye = 2.0;
uniform vec2 pitch = vec2(.0555, .0555);
varying vec2 p;

void vertex() {
	float away = pitch.y * 1.02;
	p = vec2((UV.x - .5) * aspect * 1.05 + aspect * .5, (UV.y - .5) * 1.05 + .5);
	VERTEX = vec3(vec2(p.x - aspect * .5, .5 - p.y) * (eye + away) / eye, -away);
}

void fragment() {
	vec2 uv = p / vec2(aspect, 1.0);
	vec3 col = vec3(.055, .040, .028) + photo(uv, goal, 5.0) * .05;
	ALBEDO = raw(mix(col, photo(uv, 1.0 - goal, 0.0), smoothstep(.35, 1.0, calm)));
}
