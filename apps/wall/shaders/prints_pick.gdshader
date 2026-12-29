shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 어떤 작은 사진을 들고 날 것인가: 사진 두 장에서 아무 데나 오려 보고, 앉을 자리의 빛깔과 더 닮은 것을 남긴다.
// 보는 사람이 모르게, 큰 사진의 조각으로 있거나 뒷면이 보일 때만 바꾼다
#include "prints_state.gdshaderinc"
#include "photo.gdshaderinc"
#include "prints_crop.gdshaderinc"
uniform sampler2D pick : filter_nearest, repeat_disable; // 가운데 x y, 크기, 어느 사진
uniform int deal = 0;

float unlike(vec4 crop, vec3 want, float late) {
	vec3 d = mean(crop.a, crop.xy, widest(crop.a) * crop.z) - want;
	return dot(d, d) + .012 * (1.0 - crop.z) + late * abs(crop.a - goal);
}

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	vec4 s = at(mind, c);
	vec4 best = texelFetch(pick, c, 0);
	bool both = twofold(lots(c, 1u));
	bool hidden = s.g < .01 || !both && s.g > .5 && cos(s.b) < -.25;
	if (hidden || fresh > .5) {
		// 돌아올 때는 앉을 사진에서만 고른다. 다른 한 장은 곧 새 사진으로 바뀐다
		float late = both || s.r > -.2 && s.r < .45 || locked > .5 ? 1.0 : 0.0;
		float side = locked > .5 ? 1.0 - goal : goal;
		vec4 own = portion(side, home(c));
		vec3 want = mean(side, own.xy, own.zw);
		float least = fresh > .5 ? 100.0 : unlike(best, want, late * (locked > .5 ? -1.0 : 1.0));
		for (int i = 0; i < 6; i++) {
			vec3 a = lots(c, uint(deal * 6 + i + 10));
			vec3 b = lots(c + ivec2(97, 41), uint(deal * 6 + i + 10));
			vec4 crop;
			crop.a = step(b.x, .5);
			crop.z = mix(.30, 1.0, sqrt(b.y));
			crop.xy = .5 + (a.xy - .5) * (1.0 - widest(crop.a) * crop.z);
			float u = unlike(crop, want, late * (locked > .5 ? -1.0 : 1.0));
			if (u < least - .0004) {
				least = u;
				best = crop;
			}
		}
	}
	COLOR = best;
}
