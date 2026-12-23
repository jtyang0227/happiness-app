shader_type spatial;
render_mode unshaded, cull_back;
#include "res://shaders/room.gdshaderinc"

uniform vec3 paint : source_color = vec3(0.93, 0.925, 0.91);
uniform float top_y = 3.8;
uniform float ambient = 0.90;
uniform float selected = 0.0;
uniform float top_tone = 0.5;

varying vec3 wp;
varying vec3 wn;

void vertex() {
	wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wn = normalize(mat3(MODEL_MATRIX) * NORMAL);
}

void fragment() {
	float h = abs(wp.y); // 바닥 아래는 바닥에 비친 모습
	vec3 c;
	if (abs(wn.y) > 0.5) {
		c = paint * top_tone * house_light(); // 벽·가벽 윗면
	} else {
		vec2 q = wp.xz + wn.xz * 0.22;
		float corner = mix(0.70, 1.0, smoothstep(0.18, 0.50, openness(q))) * mix(1.0, part_shade(q + wn.xz * 0.05, 0.5), 0.35);
		float lift = mix(0.86, 1.0, smoothstep(0.0, 1.2, h)) * mix(1.0, 0.86, smoothstep(2.2, 3.8, h));
		float side = abs(wn.x) > 0.5 ? 0.93 : 1.0;
		vec3 light = vec3(ambient * corner * lift * side) * house_light();
		light += lamp_color * wall_pool(vec3(wp.x, h, wp.z), wn.xz) * 0.34 * lamp_gain;
		vec2 g = vec2(wp.x + wp.z, h);
		c = paint * light * (0.99 + 0.012 * vnoise(g * 1.7) + 0.010 * vnoise(g * 190.0) * smoothstep(0.012, 0.002, fwidth(h)));
		c = min(c, vec3(1.0) - 0.16 * exp(-c * 1.4)); // 하얗게 날아가지 않게
		c *= mix(0.22, 1.0, smoothstep(0.045, 0.055, h)); // 벽 아래 그림자 줄눈
	}
	c = mix(c, c * vec3(0.30, 0.52, 0.95), selected * 0.8);
	if (wp.y < 0.0) c = mix(c, vec3(0.33) * house, smoothstep(0.0, 3.2, h) * 0.75);
	ALBEDO = in_air(c, wp, CAMERA_POSITION_WORLD);
}
