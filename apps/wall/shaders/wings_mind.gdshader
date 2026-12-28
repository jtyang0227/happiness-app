shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 나비 한 마리의 마음: 놀라서 날아오르고, 옆이 날면 들썩이고, 잠잠해지면 앉는다
#include "wings_state.gdshaderinc"

float turned(float to, float from) {
	return mod(to - from + PI, 2.0 * PI) - PI;
}

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	vec4 s = at(mind, c);
	vec4 v = at(fly, c);
	vec4 o = at(place, c);
	vec3 lot = lots(c, 1u);
	vec3 lot2 = lots(c, 2u);
	vec2 h = perch(c);
	vec2 p = h + o.xy;

	float alarm = s.r;
	float scare = 0.0;
	for (int i = 0; i < count; i++) {
		vec2 d;
		scare = max(scare, near_hand(i, p, d) * fast_hand(i));
	}
	// 겁이 많은 나비가 먼저 날고, 느긋한 나비는 손이 바짝 와야 난다
	float brave = .04 + .22 * lot.x;
	alarm += (1.0 - alarm) * (1.0 - exp(-dt * 30.0 * smoothstep(brave, brave + .28, scare)));

	// 옆이 날아오르면 덩달아 들썩인다. 멀어질수록 잦아든다
	int odd = c.y & 1;
	float around = max(at(mind, c + ivec2(-1, 0)).r, at(mind, c + ivec2(1, 0)).r);
	around = max(around, max(at(mind, c + ivec2(odd - 1, -1)).r, at(mind, c + ivec2(odd, -1)).r));
	around = max(around, max(at(mind, c + ivec2(odd - 1, 1)).r, at(mind, c + ivec2(odd, 1)).r));
	alarm += max(around * mix(.38, .66, lot2.x) - alarm, 0.0) * (1.0 - exp(-dt * 7.0)) * (1.0 - hush);

	// 다음 사진이 번지는 고리가 지나가면 한꺼번에 날아오른다
	if (front.z >= 0.0) {
		float d = ring(h, lot.x);
		alarm = max(alarm, exp(-d * d / .0050));
	}
	// 가만히 두어도 가끔 한 마리가 자리를 털고 한 바퀴 돌아온다
	float beat = floor(clock / 4.0 + lot.y * 7.0);
	if (hash(vec2(c) * 1.37 + beat * 3.1) > .994) alarm = max(alarm, .85 * (1.0 - hush) * (1.0 - calm));

	alarm *= exp(-dt * (mix(.42, .80, lot.y) + 2.8 * hush + 8.0 * calm));

	float up = smoothstep(.0, .035, o.z + .5 * length(o.xy));
	float still = facing(h, lot.z);
	float pace = length(v.xy);
	vec2 to = mix(vec2(sin(still), cos(still)), vec2(v.x, -v.y) / max(pace, 1e-3), up * smoothstep(.05, .22, pace));
	float aim = s.g + turned(atan(to.x, to.y), s.g) * (1.0 - exp(-dt * mix(6.5, 5.0, up)));
	aim = mod(aim + PI, 2.0 * PI) - PI;

	// 날갯짓: 뜰 때 힘껏, 가다가 이따금 활공, 앉고 나서도 두어 번 접었다 편다
	float glide = smoothstep(.35, .75, sin(clock * (1.1 + lot2.y) + lot2.z * 40.0)) * smoothstep(.8, .3, alarm);
	float beatup = max(up, smoothstep(.12, .3, alarm)) * (1.0 - .82 * glide);
	float flap = s.b + (beatup - s.b) * (1.0 - exp(-dt * (beatup > s.b ? 14.0 : 2.6 + 4.0 * hush)));

	float near = calm;
	for (int i = 0; i < crowd; i++) {
		float d = h.x - people[i].x;
		float reach = mix(.30, .85, people[i].y);
		near = max(near, people[i].y * exp(-d * d / (reach * reach)));
	}
	near = clamp(near * 1.25, 0.0, 1.0);
	float wake = s.a + (near - s.a) * (1.0 - exp(-dt * (near > s.a ? mix(1.3, 2.6, lot.x) : .45)));

	if (fresh > .5) {
		alarm = 0.0;
		aim = still;
		flap = 0.0;
	}
	COLOR = vec4(alarm, aim, flap, wake);
}
