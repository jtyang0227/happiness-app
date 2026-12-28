shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 붓이 갈 길. 사진에서 밝기가 변하지 않는 쪽(능선·물가·줄기를 따라가는 쪽)으로 칠하고, 결이 없는 하늘에서는 크게 휘돈다
// xy = 붓 방향의 두 배 각(뒤집어도 같은 방향이라서), z = 결이 뚜렷한 정도, w = 잘게 칠해야 하는 정도
#include "common.gdshaderinc"
#include "sample.gdshaderinc"
#include "photo.gdshaderinc"
#include "oil_common.gdshaderinc"
uniform float side = 0.0;
uniform float aspect = 1.777;

const float STEP = .0095;

void fragment() {
	vec2 p = UV * vec2(aspect, 1.0);
	vec2 unit = vec2(1.0 / aspect, 1.0);
	float lod = level(side, .007);
	vec3 sum = vec3(0.0);
	float busy = 0.0;
	float all = 0.0;
	for (int y = -3; y <= 3; y++) {
		for (int x = -3; x <= 3; x++) {
			vec2 o = vec2(float(x), float(y));
			vec2 at = UV + o * STEP * unit;
			float w = exp(-dot(o, o) / 6.0);
			float gx = luma(subject(at + vec2(.006, 0.0) * unit, side, lod)) - luma(subject(at - vec2(.006, 0.0) * unit, side, lod));
			float gy = luma(subject(at + vec2(0.0, .006) * unit, side, lod)) - luma(subject(at - vec2(0.0, .006) * unit, side, lod));
			sum += w * vec3(gx * gx - gy * gy, 2.0 * gx * gy, gx * gx + gy * gy);
			busy += w * length(subject(at, side, lod - 1.0) - subject(at, side, lod + 2.0));
			all += w;
		}
	}
	sum /= all;
	// 결이 없는 자리의 버릇: 비스듬히 내려긋다가 구름처럼 휜다
	float turn = -.55 + 1.9 * (cloud(p * 1.15 + side * 31.0) - .5) + .9 * (cloud(p * 3.1 + 9.0 + side * 17.0) - .5);
	vec2 habit = vec2(cos(2.0 * turn), sin(2.0 * turn));
	vec2 way = -sum.xy + habit * .00016;
	float sure = length(sum.xy) / (sum.z + 1e-5);
	COLOR = vec4(way / max(length(way), 1e-7), sure * smoothstep(.0002, .004, sum.z), busy / all);
}
