shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled;
// 어두운 방에서만 보이는 조명 빛줄기
uniform float power = 1.0;
uniform float top = 2.1; // 이 높이(액자 위) 아래로는 내려오지 않는다 — 멀리서 봐도 사진 위에 겹치지 않게
global uniform float house;
global uniform float lamp_gain;
global uniform float fx_rays;
varying float high;

void vertex() {
	high = (MODEL_MATRIX * vec4(VERTEX, 1.0)).y;
}

void fragment() {
	float side = pow(abs(dot(normalize(NORMAL), VIEW)), 2.2);
	float along = smoothstep(0.0, 0.06, UV.y) * pow(1.0 - UV.y, 1.4);
	float vein = 0.80 + 0.20 * sin(UV.x * 75.4 + sin(UV.x * 31.4) * 2.0) * smoothstep(0.1, 0.6, UV.y); // 결이 조금 보인다
	ALBEDO = vec3(1.0, 0.90, 0.76);
	ALPHA = side * along * vein * 0.110 * fx_rays * power * lamp_gain * smoothstep(0.85, 0.25, house) * smoothstep(top, top + 0.75, high);
}
