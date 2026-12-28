shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 나비의 자리와 빛깔: 손에 놀라 날아오른 나비는 나는 동안 다음 사진의 빛깔로 물든다
#include "wings_state.gdshaderinc"

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	vec4 v = at(fly, c);
	vec4 o = at(place, c);
	vec2 h = perch(c);
	vec3 lot = lots(c, 1u);
	float base = 1.0 - goal;
	float dye = o.a;

	float touched = 0.0;
	for (int i = 0; i < count; i++) {
		vec2 d;
		touched = max(touched, near_hand(i, h + o.xy, d) * fast_hand(i));
	}
	if (locked < .5) dye += (goal - dye) * (1.0 - exp(-dt * 7.0 * smoothstep(.12, .45, touched)));
	if (front.z >= 0.0) {
		if (ring(h, lot.x) < 0.0) dye += (goal - dye) * (1.0 - exp(-dt * 6.0));
	} else {
		dye += (base - dye) * (1.0 - exp(-dt * (.03 + .9 * hush + 6.0 * calm)));
	}
	dye += dt * 2.2 * (dye > .5 ? 1.0 - dye : -dye) * (1.0 - hush) * (1.0 - calm); // 물들다 만 채로 두지 않는다

	vec3 at_ = o.xyz + v.xyz * dt;
	at_.z = max(at_.z, 0.0);
	if (fresh > .5) {
		at_ = vec3(0.0);
		dye = base;
	}
	COLOR = vec4(at_, clamp(dye, 0.0, 1.0));
}
