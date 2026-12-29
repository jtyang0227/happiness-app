shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 조각의 높이. 손 둘레는 둥글게 솟고, 이웃끼리 끌고 당겨 물결이 퍼진다. 굴러서 내려앉을 때도 작은 물결이 인다
#include "blocks_state.gdshaderinc"

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	vec4 s = at(heave, c);
	vec4 r = at(turn, c);
	vec3 lot = lots(c, 1u);
	vec2 h = home(c);
	float a = pitch.y;

	float pull = 0.0;
	float rush = 0.0;
	for (int i = 0; i < count; i++) {
		vec2 d;
		float n = near_hand(i, h, d);
		pull = max(pull, n);
		rush = max(rush, n * fast_hand(i));
	}
	float around = at(heave, c + ivec2(1, 0)).r + at(heave, c - ivec2(1, 0)).r + at(heave, c + ivec2(0, 1)).r + at(heave, c - ivec2(0, 1)).r;
	float push = 150.0 * (around - 4.0 * s.r) - 34.0 * s.r - 3.4 * s.g;
	push += 230.0 * pull * (a * 3.1 * pull * (.90 + .20 * lot.z) - s.r) - 13.0 * pull * s.g;
	if (r.b > .93) push -= a * 90.0; // 굴러서 톡 내려앉는다
	float v = s.g + push * dt;
	float z = clamp(s.r + v * dt, -a * .7, a * 4.0);
	v *= exp(-dt * 7.0 * calm);
	z *= exp(-dt * 7.0 * calm);

	// 만진 자리와 물결이 지나간 자리만 이음매가 보인다. 나머지는 한 장의 사진이다
	float open = max(smoothstep(.03, .30, pull), max(smoothstep(a * .05, a * .40, abs(z)), smoothstep(a * .5, a * 3.0, abs(v))));
	if (r.b > 0.0 || r.a > 0.0) open = 1.0;
	float loose = max(s.b + clamp(open - s.b, 0.0, dt / .16), 0.0);
	loose = max(loose - (open < s.b ? dt / 2.2 : 0.0), 0.0);
	loose *= exp(-dt * 6.0 * calm);

	float wake = waking(s.a, h, lot.x);
	if (fresh > .5) {
		z = 0.0;
		v = 0.0;
		loose = 0.0;
	}
	COLOR = vec4(z, v, loose, wake);
}
