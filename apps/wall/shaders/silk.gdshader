shader_type canvas_item;
render_mode unshaded;
// 비단 — 띠마다 어디에 있고 얼마나 돌아 있는지 읽어, 화소마다 앞에 있는 천부터 겹쳐 그린다. 손이 멈추면(calm 1) 사진 원본 그대로다
#include "common.gdshaderinc"
#include "sample.gdshaderinc"
#include "photo.gdshaderinc"
#include "silk_common.gdshaderinc"
#include "silk_read.gdshaderinc"

uniform float aspect = 1.777;
uniform float clock = 0.0;
uniform float calm = 0.0;
uniform float gain = 1.0;
uniform float goal = 1.0;
uniform float fx_bloom = 1.0;
uniform float fx_edge = 1.0;

const int SPAN = 6;            // 양옆으로 살펴볼 띠 수
const int ALL = 13;
const float LENS = .42;        // 가까운 천이 커 보이는 정도
const float WALL = -.20;       // 뒷벽까지의 거리
const vec3 WARM = vec3(-.46, -.52, .72);
const vec3 COOL = vec3(.60, -.30, .74);

vec3 dye(vec2 uv, float side, vec2 gx, vec2 gy) {
	uv = 1.0 - abs(1.0 - abs(uv)); // 벽 밖으로 나간 천은 가장자리를 접어서 읽는다
	vec2 a = (uv - rect0.xy) / rect0.zw;
	vec2 b = (uv - rect1.xy) / rect1.zw;
	return side < .5 ? textureGrad(photo0, a, gx / rect0.zw, gy / rect0.zw).rgb * inside(a)
			: textureGrad(photo1, b, gx / rect1.zw, gy / rect1.zw).rgb * inside(b);
}

// 새틴: 날실을 따라서는 빛이 좁게, 가로로는 넓게 번진다
float satin(vec3 n, vec3 light, float along, float across) {
	vec3 h = normalize(light + vec3(0.0, 0.0, 1.0));
	vec3 v = normalize(vec3(0.0, 1.0, 0.0) - n * n.y);
	vec3 u = cross(v, n);
	float nh = max(dot(n, h), .05);
	float a = dot(h, v) / along;
	float b = dot(h, u) / across;
	return exp(-(a * a + b * b) / (nh * nh)) * smoothstep(-.05, .35, dot(n, light));
}

void fragment() {
	vec2 k = vec2(aspect, 1.0);
	vec2 p = UV * k;
	float loose = 1.0 - calm;
	float px = fwidth(p.y);
	vec2 mid = vec2(aspect * .5, .46);
	vec3 plain = mix(texture(photo0, (UV - rect0.xy) / rect0.zw).rgb * inside((UV - rect0.xy) / rect0.zw),
			texture(photo1, (UV - rect1.xy) / rect1.zw).rgb * inside((UV - rect1.xy) / rect1.zw), 1.0 - goal);

	float i0 = floor((p.x - left) / pitch);
	float cx[ALL];
	float cz[ALL];
	float hw[ALL];
	float an[ALL];
	float sy[ALL];
	float be[ALL];
	float cv[ALL];
	int best0 = -1; int best1 = -1; int best2 = -1;
	float z0 = -9.0; float z1 = -9.0; float z2 = -9.0;
	for (int j = 0; j < ALL; j++) {
		float i = i0 + float(j - SPAN);
		cz[j] = -9.0;
		cv[j] = 0.0;
		if (i < 0.0 || i >= cells.x) {
			continue;
		}
		float v = (p.y - TOP) / (END - TOP);
		vec4 a = knot(i, clamp(v, 0.0, 1.0), 0.0) * loose;
		vec4 b = knot(i, clamp(v, 0.0, 1.0), 1.0);
		float grow = 1.0 + LENS * a.y;
		float s = mid.y + (p.y - mid.y) / grow + b.w * loose;
		float th = mix(b.x, (1.0 - goal) * PI, calm);
		cx[j] = mid.x + (seat(i) + a.x - mid.x) * grow;
		cz[j] = a.y + (mod(i, 2.0) - .5) * .004;
		hw[j] = pitch * .535 * grow;
		an[j] = th;
		sy[j] = s;
		be[j] = b.z * loose;
		float wide = hw[j] * abs(cos(th)) + abs(be[j] * sin(th)) * .5 + .0005;
		cv[j] = clamp((wide - abs(p.x - cx[j])) / px + .5, 0.0, 1.0) * clamp((END - s) / px + .5, 0.0, 1.0);
		if (cv[j] <= 0.0) {
			continue;
		}
		float z = cz[j] - clamp((p.x - cx[j]) / (cos(th) + (cos(th) < 0.0 ? -.08 : .08)), -hw[j], hw[j]) * sin(th);
		if (z > z0) {
			z2 = z1; best2 = best1; z1 = z0; best1 = best0; z0 = z; best0 = j;
		} else if (z > z1) {
			z2 = z1; best2 = best1; z1 = z; best1 = j;
		} else if (z > z2) {
			z2 = z; best2 = j;
		}
	}

	float wake = knot(clamp(i0, 0.0, cells.x - 1.0), .5, 2.0).r;
	wake = mix(wake, knot(clamp(i0 + 1.0, 0.0, cells.x - 1.0), .5, 2.0).r, fract((p.x - left) / pitch));
	float light = lamp(p, wake, calm, clock);

	vec3 col = vec3(0.0);
	float clear = 1.0; // 아직 가려지지 않은 만큼
	vec3 shine = vec3(0.0);
	for (int q = 0; q < 4; q++) {
		int j = q == 0 ? best0 : (q == 1 ? best1 : (q == 2 ? best2 : -1));
		float z = q == 0 ? z0 : (q == 1 ? z1 : (q == 2 ? z2 : WALL));
		if (clear < .01 || (q < 3 && j < 0)) {
			continue;
		}
		// 앞에 걸린 천들이 드리운 그늘
		float shade = 1.0;
		for (int o = 0; o < ALL; o++) {
			float gap = cz[o] - z;
			if (o == j || gap < .003 || cz[o] < -5.0) {
				continue;
			}
			float blur = .003 + gap * .30;
			float d = abs(p.x - gap * .42 - cx[o]);
			float w = hw[o] * abs(cos(an[o])) + .001;
			float cover = smoothstep(w + blur, w - blur, d) * min(1.0, w / blur + .15);
			shade *= 1.0 - cover * .62 * smoothstep(.003, .016, gap) * loose;
		}
		if (q == 3) {
			// 뒷벽: 다음 사진이 어둑하게 비친다
			vec2 back = (mid + (p - mid) * 1.07) / k;
			back = 1.0 - abs(1.0 - abs(back));
			vec3 far = photo(back, goal, 2.0);
			float plaster = .92 + .16 * cloud(p * vec2(9.0, 11.0));
			col += clear * (far * .86 + vec3(.012, .010, .009)) * plaster * shade * mix(.55, 1.0, smoothstep(1.05, .1, p.y)) * light;
			break;
		}
		float i = i0 + float(j - SPAN);
		float th = an[j];
		float c = cos(th);
		float s = sin(th);
		float H = hw[j];
		float ex = p.x - cx[j];
		float cc = abs(c) < .06 ? (c < 0.0 ? -.06 : .06) : c;
		float l = clamp(ex / cc, -H, H);
		l = clamp((ex - be[j] * (1.0 - l * l / (H * H)) * s) / cc, -H, H);
		// 두 장이 서로 꿰뚫는 자리는 반씩 섞어, 앞뒤가 바뀌는 선이 톱니로 보이지 않게 한다
		int next = q == 0 ? best1 : (q == 1 ? best2 : -1);
		float under = q == 0 ? z1 : (q == 1 ? z2 : -9.0);
		float cover = cv[j];
		if (next >= 0) {
			cover *= 1.0 - .5 * (1.0 - smoothstep(0.0, .0045, z - under)) * cv[next];
		}

		// 천의 기울기: 위아래로 이웃한 자리와 견준다
		float v = clamp((sy[j] - TOP) / (END - TOP), 0.0, 1.0);
		float e = .55 / cells.y;
		vec4 a1 = knot(i, clamp(v - e, 0.0, 1.0), 0.0);
		vec4 a2 = knot(i, clamp(v + e, 0.0, 1.0), 0.0);
		float t1 = knot(i, clamp(v - e, 0.0, 1.0), 1.0).x;
		float t2 = knot(i, clamp(v + e, 0.0, 1.0), 1.0).x;
		float dy = 2.0 * e * (END - TOP);
		float slope = (a2.y - a1.y) / dy * loose;
		float bank = (a2.x - a1.x) / dy * loose;
		float coil = (t2 - t1) / dy * loose;
		float u = l / H;
		// 세로로 흐르는 잔주름. 비틀리거나 끌린 자리에서 깊어진다
		float seed = own(i, 7.0) * 40.0;
		float work = clamp(abs(coil) * .11 + abs(bank) * .9 + abs(slope) * .5, 0.0, 1.0);
		float along = sy[j] * 3.0 + seed;
		float fold = sin(u * 5.2 + 2.6 * (grain_noise(vec2(along, seed)) - .5) * 2.0 + bank * 4.0 * u + coil * .22)
				+ .55 * sin(u * 11.0 + 5.0 * grain_noise(vec2(along * 1.7, seed + 9.0)) + coil * .4);
		fold *= mix(.085, .42, work) * loose;
		float cup = (-3.2 * be[j] / H + (.30 + .10 * sin(seed)) * loose) * u; // 리본처럼 가장자리가 살짝 말린다
		float turned = th + cup + fold;
		vec3 n = vec3(sin(turned), -(slope * c + bank * s * .4 - coil * l * .55), cos(turned));
		n.y = clamp(-n.y, -1.4, 1.4);
		float face = c >= 0.0 ? 0.0 : 1.0;
		if (n.z < 0.0) {
			n = -n;
		}
		n = normalize(n);

		// 물들인 사진
		float side = c >= 0.0 ? l : -l;
		vec2 at = vec2(seat(i) + side, sy[j]);
		vec2 gx = vec2(px / max(abs(c), .03), 0.0) / k;
		vec2 gy = vec2(0.0, px);
		vec3 tint = dye(at / k, face, gx, gy);
		tint = mix(vec3(dot(tint, vec3(.25, .6, .15))), tint, 1.0 + .16 * loose); // 비단에 물들면 색이 깊어진다
		tint = max(tint, 0.0);
		vec3 other = photo(vec2(seat(i) - side, sy[j]) / k, 1.0 - face, 4.0);

		// 실의 결: 굵기가 고르지 않은 씨실과 가는 날실
		float fade = smoothstep(1.4, .35, px * 760.0);
		float slub = grain_noise(vec2(l * 70.0 + seed, sy[j] * 760.0)) - .5;
		float warp = grain_noise(vec2(l * 900.0 + seed, sy[j] * 26.0)) - .5;
		float cloth = 1.0 + (slub * .055 * fade + warp * .07 * smoothstep(1.4, .35, px * 900.0) + (cloud(vec2(l * 60.0 + seed, sy[j] * 14.0)) - .5) * .05) * loose;

		float warm = dot(n, normalize(WARM));
		float cool = dot(n, normalize(COOL));
		float flat_ = .72; // 곧게 걸린 천이 받는 빛. 이것을 1로 친다
		float lit = max(warm * .74 + .26, 0.0) * .72 + max(cool * .7 + .3, 0.0) * .30;
		lit = mix(1.0, pow(max(lit / (flat_ + .10), 0.0), 1.75), loose);
		// 가장자리는 접어 박은 단이라 조금 두껍다
		float hem = smoothstep(.86, .93, abs(u)) * smoothstep(.0, .5, abs(s) + work) * loose;
		vec3 body = tint * cloth * lit * (1.0 - hem * .22);
		// 얇은 천이라 뒷면 색과 뒤의 빛이 비친다
		body += other * (.05 + .22 * s * s) * loose * shade;
		body += tint * tint * .35 * s * s * loose;
		vec3 pale = mix(vec3(1.0), tint / max(max(tint.r, max(tint.g, tint.b)), .12), .72);
		float gloss = satin(n, normalize(WARM), .17, .30);
		float glint = satin(n, normalize(COOL), .13, .24);
		float rim = pow(1.0 - n.z, 3.0);
		vec3 sheen = pale * (gloss * vec3(1.0, .93, .82) * .66 + glint * vec3(.74, .85, 1.0) * .36 + rim * .12) * (.10 + 1.0 * sqrt(tint));
		sheen *= 1.0 + (slub * fade + warp) * .7;
		sheen = max(sheen, 0.0) * loose * mix(.6, 1.0, wake);
		// 끝단에 끼운 가는 놋쇠 봉
		float rod = smoothstep(END - .0125, END - .0115, sy[j]) * loose;
		vec3 brass = vec3(.46, .33, .17) * (.35 + 1.1 * exp(-pow((sy[j] - END + .008) / .0022, 2.0)));
		body = mix(body, brass, rod);
		float amount = cover * clear;
		col += amount * (body * shade + sheen * mix(shade, 1.0, .35)) * light;
		shine += amount * sheen * light;
		clear -= amount;
	}
	col += shine * shine * .35 * fx_bloom * loose;
	col *= edge(UV, calm, fx_edge * .7);
	col = mix(col, plain, smoothstep(.72, 1.0, calm));
	COLOR = vec4(col * gain, 1.0);
}
