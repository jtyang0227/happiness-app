shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 암실 2 — 방의 불. r = 얼마나 꺼져서 붉은 안전등만 남았나, g = 다 맺혀 불이 들어온 자리에서 새어 나오는 빛.
// 누가 손을 놀리면 그 손에서부터 벽 끝까지 꺼져 가고, 멎으면 다시 켜진다
uniform sampler2D prev : filter_linear, repeat_disable;
uniform sampler2D chem : filter_linear, repeat_disable;
uniform vec4 hands[16];
uniform vec4 pushes[16];
uniform int count = 0;
uniform vec4 front;
uniform vec2 cells = vec2(107.0, 60.0);
uniform float aspect = 1.777;
uniform float dt = 0.016;
uniform float goal = 1.0;
uniform float night = 0.0;
uniform float calm = 0.0;
uniform float fresh = 0.0;

void fragment() {
	vec2 k = vec2(aspect, 1.0);
	vec2 p = UV * k;
	vec2 was = texture(prev, UV).rg;
	vec2 around = vec2(0.0);
	for (int i = 0; i < 8; i++) {
		float a = float(i) * .7854 + .3;
		around += texture(prev, UV + vec2(cos(a), sin(a)) * 3.2 / cells).rg * .125;
	}
	float off = mix(was.r, around.r, 1.0 - exp(-dt * 7.0));
	float near = 0.0;
	for (int i = 0; i < count; i++) {
		vec2 d = (p - hands[i].xy) / .36;
		near = max(near, exp(-dot(d, d)) * smoothstep(.06, .34, length(pushes[i].xy)) * hands[i].w);
	}
	off += (1.0 - off) * (1.0 - exp(-dt * night * (.30 + 7.0 * near + 9.0 * around.r)));
	off *= exp(-dt * ((1.0 - night) * 1.7 + 5.0 * calm));

	// 다 맺힌 자리에서 새어 나온 빛이 둘레의 붉은 종이까지 번진다
	vec4 s = texture(chem, UV);
	float lit = smoothstep(.55, .85, mix(1.0 - s.r, s.r, goal)) * s.b;
	float leak = mix(was.g, around.g, 1.0 - exp(-dt * 24.0));
	leak = mix(leak, lit, 1.0 - exp(-dt * mix(3.0, 12.0, lit)));
	// 사진이 넘어갈 때는 물결이 지난 자리에 불이 켜진 채로 남는다(다음 사진이 처음부터 환하게 서도록)
	if (front.z >= 0.0) off *= 1.0 - lit;

	COLOR = vec4(vec2(off, leak) * (1.0 - fresh), 0.0, 1.0);
}
