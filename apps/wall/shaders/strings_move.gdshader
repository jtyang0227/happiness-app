shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 현을 뜯는다. 손끝에 걸린 현은 세모로 당겨졌다가 미끄러지는 순간부터 배음마다 제 빠르기로 떤다
#include "common.gdshaderinc"
#include "strings_common.gdshaderinc"
uniform sampler2D prev : filter_nearest, repeat_disable;
uniform vec4 hands[16];  // x, y, 크기, 짚고 있나
uniform vec4 pushes[16]; // 빠르기 x y, 지난 걸음 x y
uniform int count = 0;
uniform vec4 people[8];
uniform int crowd = 0;
uniform vec3 front;
uniform float ring = 0.0;      // 번지는 고리가 이번 프레임에 넓어진 만큼
uniform vec2 span = vec2(0.0, 1.0); // 이번 셈이 프레임의 어디부터 어디까지인가
uniform float goal = 1.0;
uniform float locked = 0.0;
uniform float hush = 0.0;
uniform float calm = 0.0;
uniform float fresh = 0.0;
uniform float dt = 0.008;

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	float X = home(c.x);
	float h = hash(vec2(float(c.x), 7.3));
	float h2 = hash(vec2(float(c.x), 41.9));
	vec4 open = texelFetch(prev, ivec2(c.x, 0), 0);
	vec4 held = texelFetch(prev, ivec2(c.x, 1), 0);
	float base = 1.0 - goal;
	// 이만큼 당겨지면 손끝에서 미끄러진다. 왼쪽 굵은 현일수록 많이 늘어난다
	float give = .064 * mix(1.15, .82, clamp(X / aspect, 0.0, 1.0)) * (.76 + .48 * h);
	give = max(give * (1.0 - smoothstep(.55, .98, calm)), .0004);

	float grip = 0.0;
	float loose = 0.0;
	float pull = 0.0;
	float high = held.y;
	float late = 0.0;
	float hard = 0.0;
	float breeze = 0.0;
	float breeze_at = .5;
	for (int i = 0; i < count; i++) {
		if (hands[i].w < .5) continue;
		vec2 went = pushes[i].zw;
		vec2 a = hands[i].xy - went * (1.0 - span.x);
		vec2 b = hands[i].xy - went * (1.0 - span.y);
		float p = a.x - X;
		float q = b.x - X;
		float fast = length(pushes[i].xy);
		float close = exp(-q * q / .012);
		if (close * abs(pushes[i].x) > abs(breeze)) {
			breeze = close * pushes[i].x;
			breeze_at = b.y;
		}
		bool met = p * q <= 0.0 && abs(went.x) > 1e-5;
		bool mine = held.z > .5 && abs(p) < give * 1.5 + .001 && abs(held.y - a.y) < .1;
		if (!met && !mine) continue;
		if (abs(q) > give) {
			float way = q > 0.0 ? 1.0 : -1.0;
			float t = clamp((give * way - p) / (abs(q - p) > 1e-6 ? q - p : 1e-6), 0.0, 1.0);
			grip = 0.0;
			loose = 1.0;
			pull = give * KEEP * way;
			high = mix(a.y, b.y, t);
			late = (1.0 - t) * dt;
			hard = max(hard, .45 + .55 * clamp(fast / 2.0, 0.0, 1.0));
		} else {
			grip = 1.0;
			loose = 0.0;
			pull = q * KEEP;
			high = b.y;
		}
	}
	// 손을 떼면 그 자리에서 놓인다
	if (held.z > .5 && grip < .5 && loose < .5) {
		loose = 1.0;
		pull = held.x;
		high = held.y;
		hard = .25 + .5 * clamp(abs(pull) / .04, 0.0, 1.0);
	}
	float away = abs(X - front.x) + (h2 - .5) * .012;
	bool passed = front.z >= 0.0 && front.z - ring * (1.0 - span.y) > away;
	// 다음 사진이 번져 나가면 고리가 현을 하나씩 뜯고 지나간다
	if (passed && front.z - ring * (1.0 - span.x) <= away && grip < .5) {
		loose = 1.0;
		pull = give * KEEP * .8 * (X > front.x ? 1.0 : -1.0);
		high = clamp(front.y, .12, .88);
		hard = .75;
		late = clamp((front.z - ring * (1.0 - span.y) - away) / max(ring, 1e-5), 0.0, 1.0) * dt;
	}
	bool touched = grip > .5 || loose > .5;

	vec4 o = vec4(0.0);
	if (c.y == 0) {
		// 뜯은 높이에서 위아래로 다음 사진이 돌아 나온다. 손을 떼고 조용해지면 되돌아 닫힌다
		o = open;
		float quick = .85 + .35 * h;
		if (passed) {
			if (o.y < .01 && abs(o.w - goal) > .5) o.x = front.y;
			o.w = goal;
			quick = 3.4;
			float half_way = sqrt(max(front.z * front.z - away * away, 0.0));
			if (abs(o.z - goal) > .5) o.y = max(o.y, half_way * .8 - abs(front.y - o.x));
		} else if (touched && locked < .5 && front.z < 0.0) {
			if (o.y < .01 && abs(o.w - goal) > .5) o.x = high;
			o.w = goal;
		} else if (front.z < 0.0 && !touched && (hush > .55 || held.w < .02)) {
			if (o.y < .01 && abs(o.w - base) > .5) o.x = held.y;
			o.w = base;
			quick = 1.0 + .5 * h + 5.0 * calm;
		}
		if (abs(o.z - o.w) > .5) {
			o.y += quick * dt;
			if (o.y > max(o.x, 1.0 - o.x) + TWIST + .02) {
				o.z = o.w;
				o.y = 0.0;
			}
		} else {
			o.y = max(o.y - quick * dt, 0.0);
		}
		if (fresh > .5) o = vec4(.5, 0.0, base, base);
	} else if (c.y == 1) {
		o = vec4(touched ? pull : held.x, touched ? high : held.y, grip, max(held.w * exp(-dt * .35), max(hard, grip * .5)));
		if (fresh > .5) o = vec4(0.0, .5, 0.0, 0.0);
	} else if (c.y == 2) {
		vec4 s = texelFetch(prev, c, 0);
		float near = calm;
		for (int i = 0; i < crowd; i++) {
			float d = X - people[i].x;
			float reach = mix(.30, .85, people[i].y);
			near = max(near, people[i].y * exp(-d * d / (reach * reach)));
		}
		near = clamp(near * 1.25, 0.0, 1.0);
		o.x = s.x + (near - s.x) * (1.0 - exp(-dt * (near > s.x ? mix(1.3, 2.6, h) : .45)));
		o.y = max(s.y * exp(-dt * 2.6), hard * loose);
		// 뜯긴 현은 제 축으로도 비틀렸다 풀린다
		float spin = s.w + loose * hard * 9.0 * (pull > 0.0 ? 1.0 : -1.0);
		spin -= s.z * 230.0 * dt;
		spin *= exp(-dt * (2.0 + 5.0 * calm));
		o.z = clamp(s.z + spin * dt, -1.0, 1.0);
		o.w = spin;
		if (fresh > .5) o = vec4(s.x, 0.0, 0.0, 0.0);
	} else {
		int k = c.y - HEAD + 1;
		float n = float(k);
		vec4 m = texelFetch(prev, c, 0);
		float e = along(high);
		// 한 점을 집어 당긴 세모를 배음으로 나눈 값
		float shape = 2.0 * sin(PI * n * e) / (n * n * PI * PI * max(e * (1.0 - e), .02)) * exp(-n * n * .0016);
		if (grip > .5) {
			float f = 1.0 - exp(-dt * 75.0);
			m.x += (shape * pull - m.x) * f;
			m.z += (shape * -.5 * abs(pull) - m.z) * f;
			m.yw *= 1.0 - f;
		} else {
			float t = dt;
			if (loose > .5) {
				m = mix(m, vec4(shape * pull, 0.0, shape * -.5 * abs(pull), 0.0), .92);
				t = late;
			}
			float w = TAU * tune(X) * overtone(k) * (1.0 + (h - .5) * .006);
			// 손이 스친 바람에 둘레의 현이 함께 울린다
			if (k <= 7) m.y += breeze * dt * .018 / n * sin(PI * n * along(breeze_at)) * (1.0 - calm);
			float die = exp(-t * (.30 + .10 * h2 + .030 * n * n + 4.5 * calm));
			float a = cos(w * t);
			float b = sin(w * t);
			float a2 = cos(w * t * 1.017);
			float b2 = sin(w * t * 1.017);
			m = vec4(m.x * a + m.y * b, m.y * a - m.x * b, m.z * a2 + m.w * b2, m.w * a2 - m.z * b2) * die;
		}
		o = fresh > .5 ? vec4(0.0) : m;
	}
	COLOR = o;
}
