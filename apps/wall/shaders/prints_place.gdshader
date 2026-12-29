shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 낱장의 자리와, 어느 사진의 조각인가. 조각은 뒷면이 보이거나 작은 사진으로 있는 동안에만 몰래 바뀐다
#include "prints_state.gdshaderinc"

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	vec4 s = at(mind, c);
	vec4 v = at(move, c);
	vec4 o = at(place, c);
	vec3 lot = lots(c, 1u);
	float base = 1.0 - goal;
	float to = o.a;
	if (front.z >= 0.0) {
		if (ring(home(c), lot.x) < 0.0) to = goal;
	} else if (locked > .5 || hush > .2) {
		to = base;
	} else if (s.r > 0.0) {
		to = goal;
	}
	float side = o.a;
	if (cos(s.b) < 0.0 || s.g > .96) side = to;
	if (front.z < 0.0) side += (base - side) * (1.0 - exp(-dt * 7.0 * calm));

	vec3 at_ = o.xyz + v.xyz * dt;
	if (fresh > .5) {
		at_ = vec3(0.0);
		side = base;
	}
	COLOR = vec4(at_, side);
}
