shader_type spatial;
render_mode unshaded, cull_disabled;
// 관람객 — UV.x×4 = 팔다리 번호(1 왼팔 2 오른팔 3 왼다리 4 오른다리), UV.y = 무게
uniform float swing = 0.0;  // -1 ~ 1, 왼다리가 앞이면 +
uniform float lift_l = 0.0; // 무릎 굽힘
uniform float lift_r = 0.0;
varying vec3 wn;
varying float wy;

void turn(inout vec3 p, inout vec3 n, float y, float z, float a) {
	float c = cos(a);
	float s = sin(a);
	vec2 q = vec2(p.y - y, p.z - z);
	p.yz = vec2(y + q.x * c - q.y * s, z + q.x * s + q.y * c);
	n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c);
}

void vertex() {
	float limb = floor(UV.x * 4.0 + 0.5);
	float side = limb == 1.0 || limb == 3.0 ? 1.0 : -1.0;
	vec3 p = VERTEX;
	vec3 n = NORMAL;
	if (limb > 2.5) {
		float knee = side > 0.0 ? lift_l : lift_r;
		turn(p, n, 0.49, 0.005, -knee * smoothstep(0.58, 0.42, VERTEX.y));
		turn(p, n, 0.90, 0.01, side * swing * 0.42);
	} else if (limb > 0.5) {
		float w = UV.y;
		turn(p, n, 1.115, 0.012, -(0.10 + 0.14 * abs(swing)) * -1.0 * smoothstep(1.17, 1.05, VERTEX.y) * w);
		turn(p, n, 1.385, 0.006, -side * swing * 0.30 * w);
	} else {
		// 코트 자락이 다리를 따라 흔들린다
		float hem = smoothstep(0.95, 0.45, VERTEX.y);
		float left = clamp(-VERTEX.x / 0.20, -1.0, 1.0);
		p.z -= hem * hem * 0.13 * swing * left;
	}
	VERTEX = p;
	NORMAL = n;
	wn = normalize(mat3(MODEL_MATRIX) * n);
	wy = (MODEL_MATRIX * vec4(p, 1.0)).y;
}

void fragment() {
	vec3 n = normalize(wn) * (FRONT_FACING ? 1.0 : -1.0);
	float h = abs(wy);
	if (wy < 0.0) n.y = -n.y;
	float key = clamp(dot(n, normalize(vec3(0.45, 0.75, 0.40))), 0.0, 1.0);
	float fill = clamp(dot(n, normalize(vec3(-0.7, 0.25, -0.3))), 0.0, 1.0);
	vec3 l = mix(vec3(0.30, 0.28, 0.26), vec3(0.62, 0.62, 0.63), n.y * 0.5 + 0.5) + vec3(0.72, 0.67, 0.60) * key + vec3(0.22) * fill;
	l *= mix(0.62, 1.0, smoothstep(0.0, 0.9, h));
	if (!FRONT_FACING) l *= 0.3;
	vec3 c = COLOR.rgb * l;
	c += pow(1.0 - clamp(abs(dot(NORMAL, VIEW)), 0.0, 1.0), 3.5) * vec3(0.10);
	ALBEDO = c;
}
