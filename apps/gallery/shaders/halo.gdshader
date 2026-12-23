shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled;
// 번지는 빛 — 켜진 조명 둘레의 옅은 빛무리. 화면 전체를 번지게 하지 않으니 사진은 그대로다
uniform float power = 1.0;
global uniform float house;
global uniform float lamp_gain;
global uniform float fx_bloom;
varying float facing;

void vertex() {
	// 조명 얼굴이 보이는 쪽에서만 번진다(뒤에서는 갓이 가린다)
	facing = smoothstep(-0.25, 0.7, dot(normalize(CAMERA_POSITION_WORLD - MODEL_MATRIX[3].xyz), -normalize(MODEL_MATRIX[1].xyz)));
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(INV_VIEW_MATRIX[0], INV_VIEW_MATRIX[1], INV_VIEW_MATRIX[2], MODEL_MATRIX[3]);
	MODELVIEW_MATRIX[3].z += 0.07; // 갓에 잘리지 않게 조금 앞으로
}

void fragment() {
	float r = length((UV - 0.5) * 2.0);
	float g = pow(max(1.0 - r, 0.0), 3.0) * 0.55 + smoothstep(0.24, 0.0, r) * 0.55;
	ALBEDO = vec3(1.0, 0.88, 0.70);
	ALPHA = g * facing * fx_bloom * power * lamp_gain * 0.42 * smoothstep(1.05, 0.25, house);
}
