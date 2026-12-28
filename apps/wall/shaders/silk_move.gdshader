shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 비단이 매달려 흔들리는 계산. 한 프레임에 네 번 이어서 푼다
#include "common.gdshaderinc"
#include "silk_common.gdshaderinc"

uniform sampler2D prev : filter_nearest, repeat_disable;
uniform vec4 hands[16];      // xy = 자리, z = 크기, w = 세기
uniform vec4 pushes[16];
uniform int count = 0;
uniform vec4 people[8];
uniform int crowd = 0;
uniform vec3 front = vec3(0.0, 0.0, -1.0);
uniform float goal = 1.0;
uniform float dt = 0.004;
uniform float calm = 0.0;
uniform float hush = 0.0;
uniform float clock = 0.0;

const float G = 3.4;         // 무게. 벽 높이를 2.4m로 볼 때보다 조금 느긋하다
const float ROD = .05;       // 띠 끝에 달린 가는 봉의 무게

vec4 sway(vec2 c) {
	return texelFetch(prev, ivec2(clamp(c, vec2(0.0), cells - 1.0)), 0);
}

vec4 turn(vec2 c) {
	return texelFetch(prev, ivec2(clamp(c, vec2(0.0), cells - 1.0)) + ivec2(int(cells.x), 0), 0);
}

float near_turn(float a, float base) {
	return a - TAU * floor((a - base) / TAU + .5);
}

// 이 자리에 부는 바람(x, z)
vec2 breeze(float x, float y) {
	float still = (1.0 - hush) * (1.0 - calm);
	float roll = sin(x * 2.3 - clock * .62 + 1.3 * sin(y * 1.7 + clock * .21)) + .5 * sin(x * 5.1 + y * 2.0 - clock * 1.07);
	float ripple = sin(y * 7.5 - clock * 2.6 + x * 2.9 + 1.6 * sin(x * 1.3 + clock * .33));
	float fine = sin(y * 14.0 - clock * 4.1 - x * 3.7 + 1.2 * sin(x * 2.1 - clock * .47));
	vec2 u = vec2(.06 * sin(x * 1.4 + y * 2.2 - clock * .5), .08 * roll + .15 * ripple + .07 * fine);
	for (int i = 0; i < crowd; i++) {      // 다가온 사람 쪽으로 천이 부푼다
		float d = (x - people[i].x) / .42;
		u.y += .15 * people[i].y * exp(-d * d) * (.75 + .45 * sin(clock * 1.25 - abs(d) * 2.4));
	}
	return u * mix(.10, 1.0, still);
}

void fragment() {
	vec2 c = floor(FRAGCOORD.xy);
	bool bright = c.x >= cells.x * 2.0;
	if (bright) {
		c.x -= cells.x * 2.0;
	}
	bool twist = c.x >= cells.x;
	if (twist) {
		c.x -= cells.x;
	}
	float h = (END - TOP) / (cells.y - 1.0);
	float y = TOP + c.y * h;
	float x0 = seat(c.x);
	vec4 a = sway(c);
	vec4 b = turn(c);
	vec4 au = sway(c - vec2(0.0, 1.0));
	vec4 ad = sway(c + vec2(0.0, 1.0));
	vec4 al = sway(c - vec2(1.0, 0.0));
	vec4 ar = sway(c + vec2(1.0, 0.0));
	bool tip = c.y > cells.y - 1.5;
	bool fresh = texelFetch(prev, ivec2(int(cells.x) * 2 + int(c.x), int(c.y)), 0).a < .5; // 막 건 천: 곧게 내려와 있는 데서 시작한다

	// 띠의 넓은 면과 옆면
	vec2 n = vec2(sin(b.x), cos(b.x));
	vec2 t = vec2(n.y, -n.x);

	// 번지는 물결이 닿았는가
	// 봉이 먼저 돌고 아래가 뒤따라서, 넘어가는 띠는 나사처럼 꼬인다
	float reach = -1.0;
	if (front.z >= 0.0) {
		reach = front.z - abs(x0 - front.x) - .46 * clamp(y, 0.0, 1.0) - .03 * own(c.x, 3.0);
	}
	float gust = front.z >= 0.0 ? exp(-reach * reach / .014) : 0.0;

	vec2 u = breeze(x0 + a.x, y) + vec2(.55 * sign(x0 - front.x), .95) * gust * smoothstep(-.1, .5, y);

	// 손이 띠를 양옆으로 젖힌다. 지나간 쪽 띠는 조금 끌려가다가 미끄러져 제자리로 튕긴다
	float part = 0.0;      // 손이 쥔 정도
	float want = 0.0;      // 손이 두고 싶은 자리
	float deep = 0.0;
	float bent = 0.0;
	for (int i = 0; i < count; i++) {
		vec2 at = hands[i].xy;
		float r = hands[i].z;
		float e = (y - at.y - r * .25) / (r * 2.5);
		float shape = max(1.0 - e * e, 0.0);
		shape *= shape;
		float open = r * .74 * hands[i].w * shape;
		float wide = r * 1.95 * hands[i].w * sqrt(shape) + 1e-4;
		float d = x0 - at.x;
		float side = d + clamp(pushes[i].x * .055, -.075, .075) >= 0.0 ? 1.0 : -1.0;
		float dd = d * side;
		float k = smoothstep(wide, wide * .35, dd) * smoothstep(0.0, .35, shape) * step(1e-3, hands[i].w);
		if (k > part) {
			part = k;
			want = at.x + side * (open + max(dd, -.09) * (wide - open) / wide) - x0;
			deep = -r * .42 * shape * hands[i].w * exp(-dd * dd / (open * open * 1.6 + 1e-5));
			bent = -side * 1.12 * k;
		}
	}

	if (!twist) {
		if (c.y < .5 || fresh) {
			COLOR = vec4(0.0);
		} else {
			float up = G * (END - y + .5 * h + ROD);
			float down = tip ? 0.0 : G * (END - y - .5 * h + ROD);
			vec2 acc = (up * (au.xy - a.xy) + down * (ad.xy - a.xy)) / (h * h) * (tip ? 1.6 : 1.0);
			// 옆 띠와는 공기로 이어져 함께 일렁인다
			acc += 5.0 * (al.xy + ar.xy - 2.0 * a.xy) + 2.2 * (al.zw + ar.zw - 2.0 * a.zw);
			// 천 속의 마찰이 잔떨림을 지운다
			acc += 9.0 * (au.zw + ad.zw - 2.0 * a.zw);
			// 넓은 면은 공기를 많이 밀고, 옆면은 가볍게 가른다
			vec2 rel = u - a.zw;
			acc += n * dot(n, rel) * 2.6 + t * dot(t, rel) * .75;
			float drag = 3.2 * hush + 5.0 * calm;
			vec2 v = (a.zw + dt * acc) / (1.0 + dt * drag);
			if (part > 0.0) {
				float w = 26.0 * part;
				v = (v + dt * w * w * (vec2(want, deep) - a.xy)) / (1.0 + 1.5 * w * dt + w * w * dt * dt);
			}
			v = clamp(v, vec2(-5.0), vec2(5.0));
			COLOR = vec4(a.xy + v * dt, v);
		}
	} else {
		vec4 bu = turn(c - vec2(0.0, 1.0));
		vec4 bd = turn(c + vec2(0.0, 1.0));
		vec4 bl = turn(c - vec2(1.0, 0.0));
		vec4 br = turn(c + vec2(1.0, 0.0));
		// 앞면은 0, 뒷면은 반 바퀴. 번지는 동안에는 시작점의 양쪽이 서로 반대로 돈다
		float base = (1.0 - goal) * PI;
		if (front.z < 0.0) { // 어느 쪽으로 돌았든 한 바퀴 차이는 같은 모습이라 여기서 맞춘다
			b.x = near_turn(b.x, base);
			bu.x = near_turn(bu.x, base);
			bd.x = near_turn(bd.x, base);
		}
		float flip = smoothstep(0.0, .25, reach);
		float rest = base + (x0 < front.x ? -PI : PI) * flip;
		// 저마다 조금씩 틀어져 걸려 있다
		float lean = (.20 * (own(c.x, 1.0) - .5) + .10 * sin(x0 * 3.1 + clock * .17) + .16 * (own(c.x, 2.0) - .5) * sin(y * 4.0 + own(c.x, 5.0) * 6.0)) * (1.0 - hush * .5) * (1.0 - calm);
		float aim = rest + lean * smoothstep(-.02, .25, y) + bent * (1.0 - flip * .5);
		float w0 = mix(7.2, 11.0, max(part, hush * .6));
		float acc = w0 * w0 * (aim - b.x) + 1.5 * (bu.x + bd.x - 2.0 * b.x) / (h * h);
		acc += 1.4 * (bl.y + br.y - 2.0 * b.y) + 7.0 * (bu.y + bd.y - 2.0 * b.y);
		// 비껴 부는 바람이 띠를 돌린다
		vec2 rel = u - a.zw;
		acc += clamp(dot(rel, t) * dot(rel, n) * 46.0, -60.0, 60.0) * (1.0 - calm);
		float zeta = mix(.30, .85, max(hush, part * .7));
		float w = (b.y + dt * acc) / (1.0 + 2.0 * zeta * w0 * dt);
		w = clamp(w, -26.0, 26.0);
		float belly = mix(b.z, clamp(dot(rel, n) * .013, -.011, .011), 1.0 - exp(-dt * 7.0));
		// 천은 늘어나지 않는다. 옆으로 간 만큼 끝이 들려 올라간다
		vec2 gone = a.xy - au.xy;
		float lift = c.y < .5 ? 0.0 : bu.w + .5 * dot(gone, gone) / h;
		COLOR = fresh ? vec4(base, 0.0, 0.0, 0.0) : vec4(b.x + w * dt, w, belly, min(lift, .2));
	}
	if (bright) { // 셋째 칸: 다가온 사람 앞이 천천히 밝아진다
		float near = 0.0;
		for (int i = 0; i < crowd; i++) {
			float d = (x0 - people[i].x) / .85;
			near = max(near, people[i].y * exp(-d * d));
		}
		float old = texelFetch(prev, ivec2(FRAGCOORD.xy), 0).r;
		COLOR = vec4(mix(old, near, 1.0 - exp(-dt * (near > old ? 2.6 : .7))), 0.0, 0.0, 1.0);
	}
}
