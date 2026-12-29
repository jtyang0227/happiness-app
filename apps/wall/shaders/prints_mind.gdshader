shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 낱장의 시계. 떠오를 때 1(손이 스치면 BACK), 앉을 때 0, 그 뒤로 -1까지 흐른다.
// 앉고 나서 잠깐은 작은 사진으로 있다가 큰 사진의 조각이 되고, -1에 가까워지면 이음매도 사라진다
#include "prints_state.gdshaderinc"

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	vec4 s = at(mind, c);
	vec4 v = at(move, c);
	vec4 o = at(place, c);
	vec3 lot = lots(c, 1u);
	vec2 h = home(c);

	float left = max(s.r - dt / span(lot), -1.0);
	float stir = 0.0;
	for (int i = 0; i < count; i++) {
		vec2 d;
		stir = max(stir, near_hand(i, h + o.xy, d) * fast_hand(i));
	}
	// 손이 지나간 둘레는 먼저 느슨해진다. 한 장으로 보이던 사진에 낱장의 금이 간다
	left = max(left, mix(-1.0, -.24, smoothstep(.004, .05, stir)));
	float shy = .05 + .22 * lot.x;
	if (stir > shy) left = max(left, BACK * smoothstep(shy - .05, shy + .16, stir));
	if (front.z >= 0.0 && abs(ring(h, lot.x)) < .05) left = 1.0;
	// 다 바꾸지 못하고 손이 멈추면, 넘어갔던 장들이 한 장씩 도로 뒤집힌다
	if (front.z < 0.0 && left < -.05 && abs(o.a - (1.0 - goal)) > .5 && hush > .22 + .30 * lot.y) left = BACK;

	float tiny = s.g + clamp(step(-.16, left) - s.g, -dt / 1.25, dt / .40);
	float turn = wrap(s.b + v.a * dt);
	float wake = waking(s.a, h, lot.x);
	if (fresh > .5) {
		left = -1.0;
		tiny = 0.0;
		turn = 0.0;
	}
	COLOR = vec4(left, tiny, turn, wake);
}
