shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 나비의 빠르기: 날 때는 갈지자로 떠돌며 큰 흐름에 실리고, 돌아올 때는 나선을 그리며 제자리에 내려앉는다
#include "wings_state.gdshaderinc"

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	vec4 s = at(mind, c);
	vec4 v = at(fly, c);
	vec4 o = at(place, c);
	vec3 lot = lots(c, 1u);
	vec3 lot2 = lots(c, 2u);
	vec2 h = perch(c);
	vec2 p = h + o.xy;
	vec3 vel = v.xyz;
	float up = smoothstep(.18, .50, s.r);
	float far = length(o.xy);

	// 떠돌기
	float th = 2.0 * PI * (lot.x + .32 * sin(clock * (.7 + .8 * lot.y) + lot.z * 40.0) + .20 * sin(clock * (2.1 + 1.6 * lot.z) + lot.x * 70.0));
	vec2 want = vec2(cos(th), sin(th)) * mix(.24, .46, lot2.y) + wind(p * .8, clock * .9) * .13 - vec2(0.0, .06);
	float height = mix(.07, .40, lot2.x * lot2.x) + .05 * sin(clock * 1.3 + lot2.z * 40.0);
	vec3 free = vec3((want - vel.xy) * 4.4, (height - o.z) * 16.0 - vel.z * 5.5);
	free.xy -= o.xy * 6.0 * smoothstep(.16, .55, far);

	// 손: 밀려나고, 손이 가는 쪽으로 쓸리고, 둘레를 돈다
	for (int i = 0; i < count; i++) {
		vec2 d;
		float near = near_hand(i, p, d);
		float fast = fast_hand(i);
		vec2 away = d / max(length(d), 1e-3);
		vec2 way = pushes[i].xy / max(length(pushes[i].xy), 1e-3);
		float spin = lot.y > .5 ? 1.0 : -1.0;
		free.xy += near * fast * (away * 7.5 + way * 6.0 + vec2(-away.y, away.x) * spin * 5.0);
		free.z += near * fast * mix(5.0, 14.0, lot2.y);
	}
	if (front.z >= 0.0) {
		float d = ring(h, lot.x);
		vec2 out_way = (h - front.xy) / max(distance(h, front.xy), 1e-3);
		float gust = exp(-d * d / .0050);
		free.xy += (out_way * 5.0 + vec2(-out_way.y, out_way.x) * (lot.y - .5) * 8.0) * gust;
		free.z += 9.0 * gust * (.5 + lot2.y);
	}

	// 돌아오기: 멀면 정한 빠르기로, 가까워지면 부드럽게 멈춘다. 다 오기 전에는 벽에서 떨어져 있다
	float firm = 1.0 + 1.0 * hush + 1.5 * calm;
	vec2 pull = -o.xy * min(1.0, .15 / max(far, 1e-4));
	vec2 round_way = vec2(-o.y, o.x) * (lot.x > .5 ? 1.0 : -1.0) / max(far, 1e-4);
	float lift = .13 * smoothstep(.02, .20, far) * mix(.5, 1.2, lot2.x);
	vec3 home = vec3(pull * 42.0 * firm - vel.xy * 12.5 * sqrt(firm), (lift - o.z) * 42.0 * firm - vel.z * 12.5 * sqrt(firm));
	home.xy += round_way * 4.2 * smoothstep(.015, .16, far) * (1.0 - .7 * hush);
	home.xy += vec2(sin(clock * 9.0 + lot.z * 60.0), cos(clock * 7.3 + lot.x * 60.0)) * 1.6 * smoothstep(.02, .10, far) * (1.0 - hush);

	vel += mix(home, free, up) * dt;
	vel *= min(1.0, 1.9 / max(length(vel), 1e-3));
	if (o.z <= 0.0) vel.z = max(vel.z, 0.0);

	// 박자. 앉아 있을 때는 천천히 접었다 편다
	float beat = v.a + dt * 2.0 * PI * mix(.7, mix(5.0, 7.6, lot.z) * (.72 + .45 * s.r), smoothstep(.05, .55, s.b));
	beat = mod(beat, 2.0 * PI);
	if (fresh > .5) {
		vel = vec3(0.0);
		beat = lot.x * 6.0;
	}
	COLOR = vec4(vel, beat);
}
