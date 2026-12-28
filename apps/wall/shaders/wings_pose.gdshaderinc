// 나비 한 마리의 자세. 날개(wings)와 그림자(wings_sun)가 똑같이 읽는다
#include "wings_common.gdshaderinc"
uniform sampler2D mind : filter_nearest, repeat_disable;
uniform sampler2D fly : filter_nearest, repeat_disable;
uniform sampler2D place : filter_nearest, repeat_disable;
uniform float calm = 0.0;
uniform float hush = 0.0;
uniform float clock = 0.0;
uniform float aspect = 1.777;
uniform float eye = 2.6;

struct Moth {
	vec2 home;    // 앉는 자리
	float rest;   // 앉았을 때 머리가 향하는 쪽
	float size;
	vec3 at;      // 지금 있는 자리(화면 가운데가 0, y는 위로)
	vec3 right;   // 몸의 오른쪽, 앞, 등
	vec3 ahead;
	vec3 back;
	float beat;   // 날갯짓의 박자
	float flap;   // 날갯짓의 크기
	float open;   // 앉아서 접은 만큼
	float up;     // 떠 있는 정도
	float dye;    // 어느 사진의 빛깔인가
	float wake;
	float layer;  // 겹쳐 앉은 차례
};

vec4 peek(sampler2D page, ivec2 c) {
	return texelFetch(page, clamp(c, ivec2(0), ivec2(cells) - 1), 0);
}

Moth moth(ivec2 c) {
	Moth m;
	vec4 s = peek(mind, c);
	vec4 v = peek(fly, c);
	vec4 o = peek(place, c);
	vec3 lot = lots(c, 1u);
	vec3 more = lots(c, 3u);
	float land = smoothstep(.30, .66, calm); // 사진만 남기기 전에 모두 제자리에 앉는다
	o.xyz *= 1.0 - land;
	m.home = perch(c);
	m.rest = facing(m.home, lot.z);
	m.size = SPAN * pitch * mix(.80, 1.24, more.x * .65 + more.y * .35); // 위에 앉은 나비일수록 크다
	m.up = smoothstep(.0, .05, o.z + .5 * length(o.xy));
	m.flap = s.b * (1.0 - land);
	m.beat = v.a;
	m.dye = o.a;
	m.wake = s.a;
	m.layer = .002 + .013 * more.x;

	float a = s.g + (mod(m.rest - s.g + PI, 2.0 * PI) - PI) * land;
	vec3 fwd = vec3(sin(a), cos(a), 0.0);
	vec3 rig = vec3(cos(a), -sin(a), 0.0);
	float slip = v.x * rig.x - v.y * rig.y;
	float nose = (clamp(v.z * .9, -.45, .60) + .10 * cos(m.beat)) * m.up * (1.0 - land);
	float lean = (clamp(slip * 1.9, -.75, .75) + .22 * sin(clock * (1.7 + lot.x) + lot.y * 40.0)) * m.up * (1.0 - land);
	m.ahead = fwd * cos(nose) + vec3(0.0, 0.0, sin(nose));
	vec3 top = vec3(0.0, 0.0, cos(nose)) - fwd * sin(nose);
	m.right = rig * cos(lean) + top * sin(lean);
	m.back = top * cos(lean) - rig * sin(lean);

	// 앉아서는 물결이 지나가듯 차례로 날개를 접었다 편다. 손이 조용해지면 활짝 편다
	float wave = .5 + .5 * sin(m.home.x * 3.4 + m.home.y * 2.3 - clock * .8 + lot.y * 2.6 + 1.3 * sin(m.home.y * 2.9 + clock * .21));
	float quiet = max(hush, smoothstep(0.0, .35, calm));
	m.open = (.07 + .95 * wave * wave * wave * wave * (1.0 - .9 * quiet)) * (1.0 - smoothstep(.1, .5, calm)) * (1.0 - m.up);

	// 겹쳐 앉은 높이만큼 앞으로 나와도 사진의 자리는 어긋나지 않게 당겨 둔다
	m.at = vec3((m.home.x - aspect * .5) * (1.0 - m.layer / eye) + o.x, (.5 - m.home.y) * (1.0 - m.layer / eye) - o.y, m.layer + o.z);
	return m;
}

// 날개를 든 각도. 날개 끝과 뒷날개는 한 박자 늦게 따라온다
float raised(Moth m, float late) {
	return m.flap * (.40 + .98 * sin(m.beat - late)) + m.open * (1.0 - .25 * late);
}
