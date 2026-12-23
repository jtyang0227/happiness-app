shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled;
// 빛 입자 — 조명 빛줄기 위쪽에서만 반짝이는 먼지. UV2 = 알갱이마다 다른 씨앗
uniform float power = 1.0;
uniform float top = 2.1;
global uniform float house;
global uniform float lamp_gain;
global uniform float fx_dust;
varying float glint;

void vertex() {
	float t = TIME * (0.10 + 0.08 * UV2.x) + UV2.y * 6.2832;
	float along = fract(UV2.x * 7.31 + TIME * (0.006 + 0.010 * UV2.y)); // 조명에서 그림 쪽으로 천천히 가라앉는다
	float down = 0.10 + along * 1.00;                                    // 그림 앞까지는 내려가지 않는다
	float reach = 0.04 + 0.283 * down;
	float turn = UV2.y * 37.0 + sin(t) * 0.5;
	vec3 at = vec3(cos(turn), 0.0, sin(turn)) * reach * sqrt(fract(UV2.x * 3.77)) * 0.85;
	at += vec3(sin(t * 1.7), 0.0, cos(t * 1.3)) * 0.03;
	at.y = -down;
	vec3 w = (MODEL_MATRIX * vec4(at, 1.0)).xyz;
	glint = smoothstep(top, top + 0.25, w.y); // 액자 위에서만
	vec3 v = (VIEW_MATRIX * vec4(w, 1.0)).xyz;
	v.xy += VERTEX.xy * (0.55 + 0.9 * fract(UV2.x * 5.3 + UV2.y));
	VERTEX = v;
	MODELVIEW_MATRIX = mat4(1.0);
	glint *= (0.45 + 0.55 * sin(t * 5.0 + UV2.x * 40.0)) * smoothstep(0.0, 0.12, along) * smoothstep(1.0, 0.75, along) * smoothstep(0.5, 1.3, -v.z);
}

void fragment() {
	float r = length((UV - 0.5) * 2.0);
	ALBEDO = vec3(1.0, 0.90, 0.72);
	ALPHA = clamp(pow(max(1.0 - r, 0.0), 1.6) * glint, 0.0, 1.0) * fx_dust * power * min(lamp_gain * 0.45, 1.0) * smoothstep(0.95, 0.35, house);
}
