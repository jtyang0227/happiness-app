shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 조각이 구르는 일. 쓸면 손이 가는 쪽으로 한 바퀴의 4분의 1을 굴러 옆면의 다음 사진이 앞으로 온다.
// 다음 사진이 번질 때는 고리가 닿는 대로 바깥쪽으로 구른다
#include "blocks_state.gdshaderinc"

float toward(vec2 v) { // 더 큰 쪽으로만
	return abs(v.x) > abs(v.y) ? (v.x > 0.0 ? 0.0 : 1.0) : (v.y < 0.0 ? 2.0 : 3.0);
}

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	vec4 s = at(turn, c);
	vec3 lot = lots(c, 1u);
	vec2 h = home(c);
	float base = 1.0 - goal;

	if (s.a > 0.0) {
		s.a -= dt;
		if (s.a <= 0.0) {
			s.a = 0.0;
			s.b = .001;
		}
	} else if (s.b > 0.0) {
		s.b += dt / (.66 + .16 * lot.z);
		if (s.b >= 1.0) {
			s.r = 1.0 - s.r;
			s.b = 0.0;
		}
	} else {
		float stir = 0.0;
		vec2 sweep = vec2(0.0);
		for (int i = 0; i < count; i++) {
			vec2 d;
			float n = near_hand(i, h, d) * fast_hand(i);
			if (n > stir) {
				stir = n;
				sweep = pushes[i].xy;
			}
		}
		float turn_wait = odd(c) * .13 + .06 * lot.y;
		bool next = abs(s.r - goal) < .5; // 벌써 다음 사진인가
		if (front.z >= 0.0) {
			if (!next && ring(h, lot.x) < 0.0) {
				s.g = toward(h - front.xy + (lot.xy - .5) * .06);
				s.a = turn_wait + .001;
			}
		} else if (!next && locked < .5 && stir > .10 + .20 * lot.x) {
			s.g = toward(sweep);
			s.a = turn_wait + .001;
		} else if (next && stir < .05 && (locked > .5 || hush > .12 + .22 * lot.y)) {
			// 다 바꾸지 못하고 손이 멈추면 왔던 쪽으로 도로 구른다
			s.g += mod(s.g, 2.0) < .5 ? 1.0 : -1.0;
			s.a = turn_wait + .20 * lot.x + .001;
		}
	}
	if (fresh > .5 || calm > .75) s = vec4(base, s.g, 0.0, 0.0);
	COLOR = s;
}
