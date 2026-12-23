shader_type spatial;
render_mode unshaded, cull_back;
// 액자틀·조명 기구·문틀·의자 — 위에서 비추는 부드러운 빛
#include "res://shaders/fx.gdshaderinc"
uniform vec3 color : source_color = vec3(0.1);
uniform float glow = 0.0;
uniform float rim = 0.0;
uniform float lit = -1.0;  // 0 이상이면 천장 조명 대신 이 밝기(작품 조명을 받는 것)
global uniform float house;
varying vec3 wn;
varying float wy;
varying vec3 wp;

void vertex() {
	wn = normalize(mat3(MODEL_MATRIX) * NORMAL);
	wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wy = wp.y;
}

void fragment() {
	vec3 n = normalize(wn);
	if (wy < 0.0) n.y = -n.y;
	float key = clamp(dot(n, normalize(vec3(0.35, 0.8, 0.45))), 0.0, 1.0);
	float sky = n.y * 0.5 + 0.5;
	vec3 l = vec3(0.30, 0.31, 0.34) + vec3(0.30, 0.29, 0.28) * sky + vec3(0.62, 0.57, 0.50) * key;
	float edge = pow(1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0), 3.0) * rim * fx_rim;
	vec3 c = mix(color * l + edge * vec3(1.0, 0.86, 0.68), color, glow) * (lit < 0.0 ? mix(house, 1.0, 0.12) : lit);
	if (lit < 0.0 && glow < 0.5) c = graded(mist(c, distance(wp, CAMERA_POSITION_WORLD), vec3(0.60, 0.57, 0.53) * house));
	ALBEDO = c;
}
