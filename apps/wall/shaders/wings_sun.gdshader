shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled, blend_mix, depth_draw_never;
// 나비의 그림자. 앉은 나비는 바로 아래 나비에 바짝, 떠오를수록 멀리 흐리게 드리운다
#include "wings_pose.gdshaderinc"

varying vec2 spot;        // 나비 안의 자리
varying flat vec3 how;    // 번진 정도, 진하기, 날개가 좁아 보이는 정도

void vertex() {
	Moth m = moth(ivec2(UV2 + .5));
	float high = m.at.z - m.layer;
	float soft = .085 + high * 1.5;
	float reach = .72 + soft;
	spot = UV * reach;
	vec3 fwd = normalize(vec3(m.ahead.xy, 0.0));
	vec3 rig = vec3(fwd.y, -fwd.x, 0.0);
	float narrow = max(abs(cos(raised(m, .3))), .12);
	how = vec3(soft, mix(.62, .34, m.up) / (1.0 + high * 5.5) * (1.0 - smoothstep(.25, .8, calm)), narrow);
	vec3 p = vec3(m.at.xy, mix(m.layer - .0005, .0172, smoothstep(.0, .03, high)));
	p.xy += vec2(.006, -.010) * m.size / .1 + vec2(.42, -.62) * high;
	VERTEX = p + (rig * spot.x + fwd * spot.y) * m.size;
}

float leaf(vec2 p, vec2 at, vec2 r, float turn) {
	p -= at;
	p = vec2(cos(turn) * p.x + sin(turn) * p.y, cos(turn) * p.y - sin(turn) * p.x);
	return (length(p / r) - 1.0) * min(r.x, r.y);
}

void fragment() {
	vec2 p = vec2(abs(spot.x) / how.z, spot.y);
	float d = min(leaf(p, vec2(.34, .36), vec2(.40, .205), .80), leaf(p, vec2(.29, -.16), vec2(.29, .27), -.5));
	ALBEDO = vec3(0.0);
	ALPHA = how.y * (1.0 - smoothstep(-how.x, how.x, d));
}
