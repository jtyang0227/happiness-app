shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled;
// 나비가 날아간 자리에 드러나는 벽. 사진이 희미하게 배어 있다
#include "common.gdshaderinc"
#include "photo.gdshaderinc"
uniform float goal = 1.0;
uniform float calm = 0.0;
uniform float aspect = 1.777;
varying vec2 p;

void vertex() {
	p = vec2((UV.x - .5) * aspect * 1.05 + aspect * .5, (UV.y - .5) * 1.05 + .5);
	VERTEX = vec3(p.x - aspect * .5, .5 - p.y, 0.0);
}

vec3 raw(vec3 c) {
	vec3 l = pow((max(c, 0.0) + .055) / 1.055, vec3(2.4));
	vec3 a = max(c, .03);
	for (int i = 0; i < 2; i++) {
		a -= (a * (a * (a * .305306011 + .682171111) + .012522878) - l) / (a * (a * .915918033 + 1.364342222) + .012522878);
	}
	return a;
}

void fragment() {
	vec2 uv = p / vec2(aspect, 1.0);
	float grit = hash(floor(p * 900.0)) * .5 + hash(floor(p * 310.0)) * .5;
	vec3 stain = photo(uv, 1.0 - goal, 4.5) * .30 + photo(uv, 1.0 - goal, 2.0) * .10;
	vec3 col = stain * (.80 + .35 * grit) + .012;
	ALBEDO = raw(mix(col, photo(uv, 1.0 - goal, 0.0), smoothstep(.35, 1.0, calm)));
}
