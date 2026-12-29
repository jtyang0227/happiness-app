shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled, blend_mix, depth_draw_never;
// 낱장의 그림자. 앉은 장은 바로 밑에 가는 선으로, 떠오를수록 멀리 흐리게 드리운다
#include "prints_pose.gdshaderinc"

varying vec2 spot;     // 그림자 안의 자리(인화지 높이가 1)
varying flat vec4 how; // 반너비, 반높이, 번진 정도, 진하기

void vertex() {
	Sheet m = sheet(ivec2(UV2 + .5));
	float high = max(m.at.z - m.layer, 0.0);
	float soft = .05 + high * 5.0;
	vec2 half_ = vec2(pitch.x / pitch.y * max(abs(m.right.x), .10), max(abs(m.up.y), .2)) * .5;
	float near = smoothstep(-.04, .0, m.at.z) * smoothstep(.34, .05, high);
	how = vec4(half_, soft, .46 / (1.0 + high * 7.0) * near * (1.0 - smoothstep(.25, .8, calm)));
	spot = UV * 2.0 * (half_ + soft);
	vec3 p = vec3(m.at.xy, mix(m.layer - .0004, .0085, smoothstep(.0, .02, high)));
	p.xy += vec2(.0016, -.0024) + vec2(.40, -.60) * high;
	float tilt = atan(m.up.x, m.up.y);
	vec2 q = vec2(spot.x, -spot.y) * pitch.y;
	VERTEX = p + vec3(cos(tilt) * q.x + sin(tilt) * q.y, cos(tilt) * q.y - sin(tilt) * q.x, 0.0);
	if (near <= 0.0) VERTEX = vec3(9.0);
}

void fragment() {
	vec2 e = abs(spot) - how.xy;
	float a = (1.0 - smoothstep(-how.z, how.z, e.x)) * (1.0 - smoothstep(-how.z, how.z, e.y));
	ALBEDO = vec3(0.0);
	ALPHA = how.w * a;
}
