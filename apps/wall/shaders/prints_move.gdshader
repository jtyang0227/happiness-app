shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 낱장의 빠르기. 벽이 통째로 말려 회오리 기둥이 되어 돌다가, 저마다 나선을 그리며 제자리로 돌아온다
#include "prints_state.gdshaderinc"
uniform float spin = 1.0; // 도는 쪽

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	vec4 s = at(mind, c);
	vec4 v = at(move, c);
	vec4 o = at(place, c);
	vec3 lot = lots(c, 1u);
	vec3 more = lots(c, 2u);
	vec2 h = home(c);
	vec3 vel = v.xyz;
	float left = s.r;
	float far = length(o.xyz);
	float whirl = smoothstep(BACK, BACK + .10, left);
	float go = clamp(left / BACK, 0.0, 1.0);

	// 회오리: 벽의 가로가 말려 깔때기의 둘레가 된다. 위로 갈수록 넓고, 낱장은 아홉 줄의 띠를 이루어 돈다. 좁은 쪽일수록 빨리 돈다.
	// 열에 하나는 무리를 벗어나 보는 사람 바로 앞을 스쳐 간다
	float past = (1.0 - left) * span(lot);
	float broad = clamp((aspect - .46) / 1.32, 0.0, 1.3);
	bool stray = lot.z > .90;
	float high = clamp(h.y, 0.0, 1.0);
	high = mix(high, (floor(high * 9.0) + .5) / 9.0, .62) + (more.y - .5) * .05;
	float k = mix(1.0, .36, high) * mix(.86, 1.14, more.x);
	if (stray) {
		k = mix(1.35, 2.05, more.x);
		high = mix(.10, .90, more.y);
	}
	vec2 r = vec2(mix(.30, .92, broad), mix(.70, .90, broad)) * k;
	float rate = spin * 1.75 * sqrt(.72 / (k + .10));
	float th = 2.0 * PI * (h.x / aspect - .5) + (lot.x - .5) * .5 + rate * past * past / (past + .55);
	float sway = r.x * .14 * sin(clock * 1.3 + high * 3.4);
	vec3 to = vec3(aspect * .5 + sway + r.x * sin(th), mix(-.02, 1.0, high) + .035 * sin(th * 2.0 + high * 5.0), -.50 + r.y * cos(th));
	vec3 way = vec3(r.x * rate * cos(th), 0.0, -r.y * rate * sin(th));
	vec3 pos = vec3(h + o.xy, o.z);
	vec3 fly = (to - pos) * 24.0 + (way - vel) * 7.0;
	fly.xy += wind(pos.xy * 1.3 + pos.z, clock * 1.6) * 1.3;

	// 제자리로: 멀리서는 나선을 그리며 벽 앞으로 돌아 나와, 다가갈수록 단단히 붙는다
	float pull = mix(95.0, 17.0, go) * (1.0 + .8 * hush + 2.0 * calm);
	float flat_ = length(o.xy);
	vec3 aim = vec3(0.0, 0.0, .16 * smoothstep(.03, .30, flat_) * mix(.4, 1.2, more.z));
	vec3 back = (aim - o.xyz) * min(1.0, .75 / max(far, 1e-3)) * pull - vel * 2.0 * sqrt(pull) * mix(1.0, .72, go);
	back.xy += vec2(-o.y, o.x) * spin * 7.0 * go * smoothstep(.02, .25, flat_);

	vec3 push = mix(back, fly, whirl);
	float torque;
	// 뒤집힘: 회오리에서는 기둥의 겉을 보고, 돌아와서는 앞면을 본다
	float flip = floor(more.z * 2.4) * 2.0 * PI * smoothstep(.3, 2.2, past);
	float free_ = smoothstep(.35, .80, go) * (1.0 - whirl);
	torque = mix(wrap(-s.b) * mix(120.0, 26.0, go) - v.a * mix(22.0, 7.0, go), wrap(th + flip * spin - s.b) * 40.0 - (v.a - rate) * 8.0, whirl);
	torque *= 1.0 - free_;

	// 손: 스치는 쪽으로 불려 가며 떠오른다
	float side = more.y > .5 ? 1.0 : -1.0;
	for (int i = 0; i < count; i++) {
		vec2 d;
		float near = near_hand(i, pos.xy, d) * exp(-pos.z * pos.z * 3.0);
		float fast = fast_hand(i);
		vec2 away = d / max(length(d), 1e-3);
		vec2 on = pushes[i].xy / max(length(pushes[i].xy), 1e-3);
		float gust = near * fast;
		push.xy += gust * (on * 15.0 + away * 7.0);
		push.z += gust * mix(3.0, 17.0, lot.y);
		torque += gust * 34.0 * (abs(on.x) > .3 ? sign(on.x) : side);
	}
	// 벽에서 떨어져 나오는 순간
	float off = smoothstep(.10, .22, left) * (1.0 - smoothstep(.0, .035, o.z)) * step(flat_, .06);
	push.z += off * mix(26.0, 44.0, lot.y);
	torque += off * 150.0 * (v.a == 0.0 ? side : sign(v.a)) * (1.0 - whirl);
	if (front.z >= 0.0) {
		float d = ring(h, lot.x);
		vec2 out_way = (h - front.xy) / max(distance(h, front.xy), 1e-3);
		push += vec3(out_way * 7.0, 13.0) * exp(-d * d / .0060);
	}

	vel += push * dt;
	vel *= min(1.0, 4.2 / max(length(vel), 1e-3));
	float turn = clamp(v.a + torque * dt, -16.0, 16.0);
	if (fresh > .5) {
		vel = vec3(0.0);
		turn = 0.0;
	}
	COLOR = vec4(vel, turn);
}
