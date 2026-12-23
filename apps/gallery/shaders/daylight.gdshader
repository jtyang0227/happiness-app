shader_type spatial;
render_mode unshaded, cull_back;
// 유리문 밖 — 낮의 강가, 해 질 녘, 밤의 건너편 불빛
global uniform float dusk; // 0 낮 ~ 0.5 해 질 녘 ~ 1 밤
varying vec3 wp;

void vertex() {
	wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

float dot_at(vec2 p, float scale) {
	vec2 i = floor(p * scale);
	float on = fract(sin(dot(i, vec2(41.3, 289.1))) * 43758.5);
	return step(0.45, on) * (0.4 + 0.6 * fract(on * 7.0)) * smoothstep(0.32, 0.12, length(fract(p * scale) - 0.5));
}

void fragment() {
	float h = abs(wp.y);
	float x = wp.x + wp.z;
	float evening = smoothstep(0.0, 0.5, dusk);
	float night = smoothstep(0.5, 1.0, dusk);
	vec3 low = mix(mix(vec3(0.90, 0.94, 0.97), vec3(1.0, 0.62, 0.36), evening), vec3(0.045, 0.060, 0.115), night);
	vec3 high = mix(mix(vec3(0.72, 0.83, 0.95), vec3(0.42, 0.40, 0.60), evening), vec3(0.015, 0.022, 0.050), night);
	vec3 sky = mix(low, high, smoothstep(1.0, 2.6, h));
	vec3 ground = mix(mix(vec3(0.62, 0.63, 0.60), vec3(0.42, 0.33, 0.32), evening), vec3(0.030, 0.036, 0.055), night);
	vec3 c = mix(ground, sky, smoothstep(0.55, 1.10, h));
	vec3 shore = mix(mix(vec3(0.50, 0.56, 0.52), vec3(0.20, 0.17, 0.22), evening), vec3(0.018, 0.022, 0.038), night);
	float roof = 1.02 + 0.10 * step(0.5, fract(sin(floor(x * 3.0) * 12.9) * 437.5));
	c = mix(c, shore, smoothstep(0.62, 0.72, h) * smoothstep(roof + 0.02, roof, h) * mix(0.7, 1.0, evening));
	vec3 warm = vec3(1.0, 0.78, 0.45);
	c += warm * dot_at(vec2(x, h), 14.0) * smoothstep(0.74, 0.78, h) * smoothstep(1.02, 0.98, h) * night;
	c += warm * 0.25 * dot_at(vec2(x, h * 0.35), 14.0) * smoothstep(0.70, 0.60, h) * night;
	ALBEDO = c;
}
