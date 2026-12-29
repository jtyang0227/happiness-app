// 낱장 한 장의 몸: 어디에 떠 있고, 얼마나 돌아가 있고, 어떻게 휘었나. 인화지(prints)와 그림자(prints_sun)가 함께 쓴다.
// 좌표는 벽 가운데가 0, 위와 앞이 +
#include "prints_common.gdshaderinc"
uniform sampler2D mind : filter_nearest, repeat_disable;
uniform sampler2D move : filter_nearest, repeat_disable;
uniform sampler2D place : filter_nearest, repeat_disable;
uniform float eye = 2.0;
uniform float calm = 0.0;
uniform float clock = 0.0;

struct Sheet {
	vec3 at;
	vec3 right;  // 인화지의 가로
	vec3 up;
	vec3 back;   // 앞면이 보는 쪽
	vec2 home;
	vec3 lot;
	float layer; // 겹쳐 앉은 높이
	float left;  // 남은 시계
	float tiny;  // 작은 사진으로 보이는 정도
	float wake;
	float side;  // 어느 사진
	float off;   // 벽에서 떨어진 정도
	float seam;  // 느슨해진 정도. 0이면 옆 장과 이어진 한 장의 사진으로 보인다
	float bend;  // 가로로 휜 정도
	float twist; // 귀퉁이가 비틀린 정도
};

vec3 around(vec3 v, vec3 axis, float a) {
	return v * cos(a) + cross(axis, v) * sin(a) + axis * dot(axis, v) * (1.0 - cos(a));
}

Sheet sheet(ivec2 c) {
	vec4 s = texelFetch(mind, c, 0);
	vec4 v = texelFetch(move, c, 0);
	vec4 o = texelFetch(place, c, 0);
	Sheet m;
	m.lot = lots(c, 1u);
	vec3 more = lots(c, 3u);
	float land = smoothstep(.30, .66, calm);
	m.home = home(c);
	m.left = s.r;
	m.tiny = s.g * (1.0 - land);
	m.wake = s.a;
	m.side = o.a;
	float turn = s.b * (1.0 - land);
	vec3 out_ = o.xyz * (1.0 - land);
	m.off = clamp(length(out_) * 14.0 + abs(sin(turn * .5)) * .8, 0.0, 1.0);
	m.seam = max(smoothstep(-.98, -.45, m.left - .22 * more.z), m.off) * (1.0 - land);
	m.layer = (.0010 + .0060 * more.x) * m.seam;

	vec2 flat_ = (vec2(m.home.x - aspect * .5, .5 - m.home.y)) * (1.0 - m.layer / eye);
	m.at = vec3(flat_ + vec2(out_.x, -out_.y), min(out_.z, eye - .62) + m.layer);

	// 도는 축은 거의 서 있고 장마다 조금씩 기운다. 떠 있는 동안에는 나풀거린다
	float lean = (m.lot.y - .5) * mix(.16, 1.05, m.lot.z * m.lot.z);
	vec3 axis = vec3(sin(lean), cos(lean), 0.0);
	float loose = m.off * smoothstep(-.02, .10, m.left);
	float crook = ((more.y - .5) * .050) * m.seam + loose * .30 * sin(clock * mix(2.0, 3.6, more.z) + m.lot.x * 40.0);
	float nod = ((more.z - .5) * .070) * m.seam + loose * .42 * sin(clock * mix(2.6, 4.4, m.lot.x) + more.x * 40.0);
	m.right = vec3(cos(crook), sin(crook), 0.0);
	m.up = vec3(-sin(crook), cos(crook), 0.0);
	m.back = vec3(0.0, 0.0, 1.0);
	m.up = around(m.up, m.right, nod);
	m.back = around(m.back, m.right, nod);
	m.right = around(m.right, axis, turn);
	m.up = around(m.up, axis, turn);
	m.back = around(m.back, axis, turn);

	// 빠르게 갈수록 바람을 받아 휜다
	vec3 way = vec3(v.x, -v.y, v.z);
	float flap = sin(clock * mix(6.0, 10.0, m.lot.x) + more.y * 30.0);
	m.bend = (clamp(-dot(way, m.back) * .42, -.62, .62) + .26 * flap) * m.off + (more.x - .5) * .05 * m.seam;
	m.twist = (.30 * sin(clock * mix(3.0, 6.0, more.z) + m.lot.y * 30.0) + clamp(v.a * .02, -.2, .2)) * m.off;
	return m;
}

// 인화지 안의 자리(-.5~.5, y는 아래로)가 놓이는 곳과 그 자리의 앞쪽
vec3 body(Sheet m, vec2 p, out vec3 front_) {
	vec2 size = pitch * mix(1.003, 1.045, m.seam);
	float lift = m.bend * (p.x * p.x - 1.0 / 12.0) + m.twist * p.x * p.y;
	front_ = normalize(m.back - m.right * (2.0 * m.bend * p.x + m.twist * p.y) + m.up * (m.twist * p.x) * size.x / size.y);
	return m.at + m.right * p.x * size.x - m.up * p.y * size.y + m.back * lift * size.x;
}
