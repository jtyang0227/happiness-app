shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 종이에 스미는 물과 먹을 푼다. r = 물, g = 먹, b = 어느 사진인지(0·1), a = 색이 스민 정도(0 수묵, 1 채색)
#include "common.gdshaderinc"
#include "ink_paper.gdshaderinc"
uniform sampler2D prev : filter_linear, repeat_disable;
uniform sampler2D grain : filter_nearest, repeat_disable;
uniform vec4 hands[16];  // x, y, 크기, 세기
uniform vec4 pushes[16]; // 빠르기 x y, 지난 걸음 x y
uniform int count = 0;
uniform vec4 people[8];
uniform int crowd = 0;
uniform vec3 front;
uniform vec2 cells = vec2(1067.0, 600.0);
uniform float goal = 1.0;
uniform float locked = 0.0;
uniform float hush = 0.0;
uniform float calm = 0.0;
uniform float fresh = 0.0;
uniform float brush = 0.0;  // 한 프레임을 두 번에 나눠 풀지만 붓은 처음 한 번만 댄다
uniform float aspect = 1.777;
uniform float clock = 0.0;
uniform float dt = 0.008;

const float DROP = .030; // 튀는 방울을 하나씩 두는 칸

void fragment() {
	ivec2 c = ivec2(FRAGCOORD.xy);
	ivec2 last = ivec2(cells) - 1;
	vec2 p = UV * vec2(aspect, 1.0);
	vec4 g = texelFetch(grain, c, 0);
	float base = 1.0 - goal;

	float near = 0.0;
	for (int i = 0; i < crowd; i++) {
		float d = p.x - people[i].x;
		float reach = mix(.30, .85, people[i].y);
		near = max(near, people[i].y * exp(-d * d / (reach * reach)));
	}
	near = clamp(near * 1.25, 0.0, 1.0);

	// 붓털 하나하나: 느리면 흠뻑 젖고, 빠르면 털이 갈라져 흰 종이가 남는다(비백). 세게 휘두르면 먹이 튄다
	float lay = 0.0;    // 먹이 묻는 정도
	float wet = 0.0;    // 물이 묻는 정도
	float dry = 0.0;
	float tint = .5;
	float spot = 0.0;
	vec2 drag = vec2(0.0);
	if (brush > .5) {
		for (int i = 0; i < count; i++) {
			vec2 v = pushes[i].xy;
			vec2 back = -pushes[i].zw;
			float k = clamp(dot(p - hands[i].xy, back) / max(dot(back, back), 1e-6), 0.0, 1.0);
			vec2 d = p - hands[i].xy - back * k;
			float speed = length(v);
			vec2 way = speed > 1e-3 ? v / speed : vec2(1.0, 0.0);
			vec2 side_ = vec2(-way.y, way.x);
			float fast = smoothstep(.14, .85, speed);
			float thirst = smoothstep(1.3, 3.8, speed);
			float id = float(i) * 7.3;
			// 누르는 힘이 고르지 않아 굵기가 들쭉날쭉하다
			float path = dot(p, way);
			float press = .82 + .30 * speck(vec2(path * 5.5 + id, 2.0)) + .10 * speck(vec2(path * 17.0 + id, 6.0));
			float r = hands[i].z * press * mix(1.04, .84, thirst);
			float u = dot(d, side_) / r;
			float l = dot(d, way) / r;
			// 붓털 다발: 진한 털과 묽은 털이 나란히 지나가 긴 줄을 남긴다
			float hair = .50 * speck(vec2(u * 7.0 + id, path * 1.6)) + .32 * speck(vec2(u * 19.0 - id, path * 3.5 + 5.0)) + .18 * speck(vec2(u * 47.0 + id, path * 6.0 + 9.0));
			float rim_ = length(vec2(u, l * 1.3));
			float foot = smoothstep(1.02, .90, rim_ + (hair - .5) * .46 * smoothstep(.35, 1.0, abs(u)) + (g.b - .5) * .16) * hands[i].w;
			float gap = thirst * .56 + .05 * abs(u);
			float load = smoothstep(gap, gap + .24, hair + .20 * (1.0 - thirst));
			load *= mix(1.0, smoothstep(.36, .60, g.b * .6 + hair * .5), thirst);
			float mine = foot * load * fast;
			if (mine > lay) { lay = mine; dry = thirst; tint = hair; }
			wet = max(wet, foot * mix(.30, 1.0, fast) * mix(1.0, .45, thirst) * mix(load, 1.0, .35));
			drag += foot * v * dt * .30;

			float sling = smoothstep(1.5, 3.4, speed) * hands[i].w;
			if (sling > .01) {
				vec2 e = p - hands[i].xy - way * r * .9;
				float zone = sling * exp(-dot(e, e) / (r * r * 3.0));
				vec2 cell = floor(p / DROP);
				float beat = floor(clock * 18.0);
				float h = hash(cell + beat * 3.7 + id);
				if (h > 1.0 - .16 * zone) {
					float h2 = hash(cell + beat + 11.0);
					float h3 = hash(cell - beat + 23.0);
					vec2 m = p - (cell + .5 + (vec2(h2, h3) - .5) * .7) * DROP;
					m = vec2(dot(m, way) * .55, dot(m, side_));
					float size = mix(.0022, .0092, pow(hash(cell + beat * 1.3 + 41.0), 3.0));
					spot = max(spot, smoothstep(size, size * .6, length(m) + (g.b - .5) * .002));
				}
			}
		}
	}

	vec4 s = textureLod(prev, UV - clamp(drag, -.02, .02) / vec2(aspect, 1.0), 0.0);

	// 흠뻑 젖은 자리에서는 먹물이 가는 줄기로 흘러내린다. 줄기를 이룬 물은 옆으로 덜 샌다
	float fall = .40 * g.g;
	vec4 up = textureLod(prev, UV - vec2(0.0, fall * dt), 0.0);
	float run = smoothstep(.10, .40, g.g) * smoothstep(.44, .80, up.r) * smoothstep(.10, .45, up.g) * (1.0 - calm);

	// 스밈: 물은 종이가 버티는 문턱을 넘어서야 옆 칸으로 간다. 먹과 그림과 색이 물에 실려 같이 간다
	float k = min(dt * 2.3, .066) * (1.0 - .80 * run);
	float come = 0.0;
	float go = 0.0;
	vec3 with_ = vec3(0.0);
	float around = 0.0;
	for (int y = -1; y <= 1; y++) {
		for (int x = -1; x <= 1; x++) {
			if (x == 0 && y == 0) continue;
			ivec2 n = clamp(c + ivec2(x, y), ivec2(0), last);
			vec4 q = texelFetch(prev, n, 0);
			float share = k * (x != 0 && y != 0 ? .62 : 1.0) * (1.0 - .22 * float(y)); // 조금은 아래로 더 간다
			float in_ = share * max(0.0, q.r - max(s.r, g.r));
			float share2 = k * (x != 0 && y != 0 ? .62 : 1.0) * (1.0 + .22 * float(y));
			go += share2 * max(0.0, s.r - max(q.r, texelFetch(grain, n, 0).r));
			come += in_;
			with_ += in_ * vec3(q.g / max(q.r, .06), q.b, q.a);
			around = max(around, q.a);
		}
	}
	float body = max(s.r - go, .012);
	s.g = max(0.0, s.g - go * s.g / max(s.r, .06) + with_.x);
	s.b = (s.b * body + with_.y) / (body + come);
	s.a = (s.a * body + with_.z) / (body + come);
	s.r = max(0.0, s.r - go + come);

	s = mix(s, vec4(max(s.r, up.r - dt * .16), max(s.g, up.g * .992), up.ba), run);

	if (brush > .5) {
		float t = dt * 2.0;
		float add = 1.0 - exp(-t * 34.0 * lay);
		s.g += max(mix(.75, 1.95, smoothstep(.26, .74, tint)) * mix(1.0, .8, dry) - s.g, 0.0) * add;
		s.r += max(1.08 - s.r, 0.0) * (1.0 - exp(-t * 20.0 * wet));
		s.a += (1.0 - s.a) * (1.0 - exp(-t * 14.0 * max(wet, lay)));
		if (locked < .5) s.b += (goal - s.b) * (1.0 - exp(-t * 30.0 * max(lay, wet * .25 * step(.5, lay + wet))));
		if (spot > 0.0) {
			s.g = max(s.g, 1.35 * spot);
			s.r = max(s.r, .62 * spot);
			if (locked < .5) s.b = mix(s.b, goal, spot);
		}
	}

	if (front.z >= 0.0) {
		// 넘어갈 때는 먹 방울 하나가 갈래를 뻗으며 벽 끝까지 번진다. 지나간 자리에서 다음 그림이 피어난다
		vec2 from = p - front.xy;
		float far = length(from);
		vec2 ray = from / max(far, 1e-4);
		// 물속에 떨어진 먹처럼 갈래가 바깥으로 뻗는다
		float limb = 1.0 - abs(2.0 * speck(ray * 3.6 + vec2(far * 1.3, 20.0 - far * .9)) - 1.0);
		float finger = 1.0 - abs(2.0 * speck(ray * 11.0 + vec2(far * 3.1, 50.0 + far * 2.3)) - 1.0);
		float grow = smoothstep(.02, .40, front.z);
		float d = far - front.z - grow * (.20 * (limb * limb - .35) + .075 * (finger - .5) + .15 * (g.a - .34)) + .05 * (g.r - .3);
		float band = smoothstep(.004, -.012, d) * smoothstep(-.30, -.03, d);
		// 한 방울 안에서도 짙은 데와 묽은 데가 구름처럼 섞인다
		float murk = smoothstep(.22, .80, .55 * billow(p * 4.3 + .16 * ray + 70.0) + .45 * g.a);
		s.g += max(mix(.50, 2.05, murk) - s.g, 0.0) * (1.0 - exp(-dt * 16.0 * band));
		s.r += max(.92 - s.r, 0.0) * (1.0 - exp(-dt * 14.0 * band));
		s.r = max(s.r, .30 * smoothstep(.09, .0, d) * step(-.05, d)); // 앞에서는 종이가 먼저 젖는다
		float past = smoothstep(.0, -.05, d);
		s.b += (goal - s.b) * (1.0 - exp(-dt * 30.0 * past));
		s.a += (1.0 - s.a) * (1.0 - exp(-dt * 20.0 * past));
	} else {
		s.b += (base - s.b) * (1.0 - exp(-dt * (.03 + .9 * hush + 6.0 * calm)));
	}

	// 가까이 온 사람 앞에서 색이 스며 나온다. 둘레가 먼저 젖고, 떠나면 천천히 바랜다
	float want = max(smoothstep(.24, .56, near + (g.a - .35) * .42 + (g.r - .3) * .3), smoothstep(.0, .5, calm));
	float seep = mix(.25, 2.4, smoothstep(.05, .55, around)) + 4.0 * calm;
	s.a += (want - s.a) * (1.0 - exp(-dt * (want > s.a ? seep : .30)));
	s.r = max(s.r, .42 * clamp(want - s.a, 0.0, 1.0) * smoothstep(.02, .30, around) * (1.0 - calm));

	// 먹은 종이에 가라앉고, 젖은 가운데부터 맑아진다. 마른 붓자국과 물 끝은 더디게 남는다
	float clear = mix(.42, 1.55, smoothstep(.12, .60, s.r)) + 2.2 * hush + 9.0 * calm;
	s.g *= exp(-dt * clear);
	s.r = max(0.0, s.r - dt * (.05 + .20 * s.r + .8 * hush + 4.0 * calm));

	if (fresh > .5) s = vec4(0.0, 0.0, base, max(near, calm));
	COLOR = vec4(min(s.r, 1.4), min(s.g, 2.2), clamp(s.ba, 0.0, 1.0));
}
