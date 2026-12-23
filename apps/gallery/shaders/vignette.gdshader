shader_type canvas_item;
// 비네트 — 화면 가장자리를 살짝 눌러 가운데로 눈이 모이게 한다
uniform float amount = 0.0;

void fragment() {
	vec2 q = (UV - 0.5) * 2.0;
	float d = length(q * vec2(0.80, 0.86));
	COLOR = vec4(0.012, 0.010, 0.016, smoothstep(0.55, 1.22, d) * 0.62 * amount);
}
