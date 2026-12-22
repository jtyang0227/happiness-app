shader_type spatial;
render_mode unshaded, cull_back;
// 유리문 밖 — 흐린 낮의 강가(위 하늘, 아래 바닥)
varying float wy;

void vertex() {
	wy = abs((MODEL_MATRIX * vec4(VERTEX, 1.0)).y);
}

void fragment() {
	vec3 c = mix(vec3(0.62, 0.63, 0.60), vec3(0.90, 0.94, 0.97), smoothstep(0.55, 1.15, wy));
	c = mix(c, vec3(0.50, 0.56, 0.52), smoothstep(0.62, 0.72, wy) * smoothstep(1.02, 0.86, wy) * 0.7);
	ALBEDO = c;
}
