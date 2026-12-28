shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 비단 천 그리기 — 띠마다 어디에 있고 얼마나 돌아 있는지 읽어, 화소마다 앞에 있는 천부터 세 겹까지 겹쳐 그린다. 알파에는 윤기의 세기를 적는다
// 띠의 단면은 곧은 선이 아니라 얕게 휜 활이다. 그래서 옆으로 돌아서면 납작한 종이가 아니라 말린 리본처럼 보인다
#include "common.gdshaderinc"
#include "sample.gdshaderinc"
#include "photo.gdshaderinc"
#include "silk_common.gdshaderinc"
#include "silk_read.gdshaderinc"

uniform float aspect = 1.777;
uniform float clock = 0.0;
uniform float calm = 0.0;
uniform float goal = 1.0;

const int SPAN = 6;            // 양옆으로 살펴볼 띠 수
const int ALL = 13;
const float NEAR = .11;        // 이보다 먼 띠는 그늘도 닿지 않는다
const float LENS = .42;        // 가까운 천이 커 보이는 정도
const float WALL = -.20;       // 뒷벽까지의 거리
const vec3 WARM = vec3(-.46, -.52, .72);
const vec3 COOL = vec3(.60, -.30, .74);
const vec3 KEY = vec3(-.34, -.13, .92);    // 윤기를 만드는 빛 셋. 위에서 오는 빛은 가로 빛띠를, 옆에서 오는 빛은 주름의 세로 윤기를 만든다
const vec3 FILL = vec3(.44, .11, .89);
const vec3 SIDE = vec3(-.52, -.06, .85);

// 겹쳐 놓은 차례(앞에서부터 셋). x = 앞뒤, y = 띠, z = 띠 안의 자리(-1~1), w = 가린 만큼
void lay(vec4 one, inout vec4 a, inout vec4 b, inout vec4 c) {
	if (one.x > a.x) {
		c = b; b = a; a = one;
	} else if (one.x > b.x) {
		c = b; b = one;
	} else if (one.x > c.x) {
		c = one;
	}
}

// 화소 하나를 a와 b 사이가 덮는 만큼. 화소보다 가는 띠는 그 굵기만큼만 옅게 그려서 가장자리가 톱니로 보이지 않는다
float band(float x, float a, float b, float px) {
	return clamp((min(x + px * .5, max(a, b)) - max(x - px * .5, min(a, b))) / px, 0.0, 1.0);
}

vec2 folded(vec2 uv) { // 벽 밖으로 나간 자리는 가장자리를 접어서 읽는다
	return 1.0 - abs(1.0 - abs(uv));
}

vec3 dye(vec2 uv, float side, vec2 gx, vec2 gy) {
	uv = folded(uv);
	vec2 a = (uv - rect0.xy) / rect0.zw;
	vec2 b = (uv - rect1.xy) / rect1.zw;
	return side < .5 ? textureGrad(photo0, a, gx / rect0.zw, gy / rect0.zw).rgb * inside(a)
			: textureGrad(photo1, b, gx / rect1.zw, gy / rect1.zw).rgb * inside(b);
}

// 새틴: 세로로 뜬 날실이 빛을 받아, 천이 앞뒤로 물결치는 자리마다 가로로 넓은 빛띠가 선다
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

	float i0 = floor((p.x - left) / pitch);
	float v = clamp((p.y - TOP) / (END - TOP), 0.0, 1.0);
	float cx[ALL];
	float cz[ALL];
	float hw[ALL];
	float an[ALL];
	float sy[ALL];
	float be[ALL];
	vec4 top0 = vec4(-9.0, -1.0, 0.0, 0.0);
	vec4 top1 = top0;
	vec4 top2 = top0;
	for (int j = 0; j < ALL; j++) {
		float i = i0 + float(j - SPAN);
		cz[j] = -9.0;
		if (i < 0.0 || i >= cells.x) {
			continue;
		}
		vec4 m = knot(i, v, 0.0) * loose;
		float grow = 1.0 + LENS * m.y;
		float x = mid.x + (seat(i) + m.x - mid.x) * grow;
		float H = pitch * .535 * grow;
		float ex = p.x - x;
		if (abs(ex) > H + NEAR) {
			continue;
		}
		vec4 r = knot(i, v, 1.0);
		float s = mid.y + (p.y - mid.y) / grow + r.w * loose;
		float th = mix(r.x, (1.0 - goal) * PI, calm);
		// 바람에 부푼 만큼에, 띠마다 다르게 말린 버릇을 더한다
		float cup = (r.z + H * (.12 + .20 * own(i, 8.0)) * sin(s * 2.6 + own(i, 6.0) * TAU)) * loose;
		cx[j] = x;
		cz[j] = m.y + (mod(i, 2.0) - .5) * .004;
		hw[j] = H;
		an[j] = th;
		sy[j] = s;
		be[j] = cup;
		// 활 모양 단면이 이 화소와 만나는 자리를 푼다. 크게 돌아선 띠는 두 번 만난다(앞자락과 뒷자락)
		float D = H * cos(th);
		float S = sin(th);
		float A = cup * S;
		bool curl = abs(2.0 * A) > abs(D);
		bool right = A * D > 0.0;
		float bend = curl ? A + D * D / (4.0 * A) : 0.0;
		float root = sqrt(max(D * D - 4.0 * A * (ex - A), 0.0)) * (D < 0.0 ? -1.0 : 1.0);
		float den = D + root;
		float tip = clamp((END - s) / px + .5, 0.0, 1.0);
		float u = clamp(2.0 * (ex - A) / (abs(den) < 1e-7 ? 1e-7 : den), -1.0, 1.0);
		float thick = D < 0.0 ? -.0004 : .0004; // 모로 선 천도 실오라기만큼은 보인다
		float cover = tip * band(ex, (curl && !right ? bend : -D) - thick, (curl && right ? bend : D) + thick, px);
		if (cover > 0.0) {
			lay(vec4(cz[j] - H * u * S + cup * (1.0 - u * u) * cos(th), float(j), u, cover), top0, top1, top2);
		}
		if (curl) {
			u = clamp(den / (2.0 * A), -1.0, 1.0);
			cover = tip * band(ex, bend, right ? D : -D, px);
			if (cover > 0.0) {
				lay(vec4(cz[j] - H * u * S + cup * (1.0 - u * u) * cos(th), float(j), u, cover), top0, top1, top2);
			}
		}
	}

	float wake = knot(clamp(i0, 0.0, cells.x - 1.0), .5, 2.0).r;
	wake = mix(wake, knot(clamp(i0 + 1.0, 0.0, cells.x - 1.0), .5, 2.0).r, fract((p.x - left) / pitch));
	float light = lamp(p, wake, calm, clock);
	vec3 behind = photo(folded(UV), goal, 5.0); // 틈으로 새어 나오는 다음 사진의 빛

	vec3 col = vec3(0.0);
	vec3 shine = vec3(0.0);
	float clear = 1.0; // 아직 가려지지 않은 만큼
	for (int q = 0; q < 4; q++) {
		vec4 one = q == 0 ? top0 : (q == 1 ? top1 : (q == 2 ? top2 : vec4(WALL, -1.0, 0.0, 1.0)));
		if (clear < .01 || (q < 3 && one.y < 0.0)) {
			continue;
		}
		int j = int(one.y + .5);
		if (q == 3) {
			j = -1;
		}
		// 앞에 걸린 천들이 드리운 그늘
		float shade = 1.0;
		for (int o = 0; o < ALL; o++) {
			float gap = min(cz[o] - one.x, .125);
			if (o == j || gap < .003 || cz[o] < -5.0) {
				continue;
			}
			float blur = .003 + gap * .30;
			float d = abs(p.x - gap * .42 - cx[o]);
			float w = hw[o] * abs(cos(an[o])) + abs(be[o] * sin(an[o])) * .6 + .001;
			shade *= 1.0 - smoothstep(w + blur, w - blur, d) * min(1.0, w / blur + .15) * .60 * smoothstep(.003, .016, gap) * loose;
		}
		if (q == 3) {
			// 뒷벽: 다음 사진이 어둑하게 비친다. 사진 속 해와 불빛은 그늘에서도 스스로 빛난다
			vec3 far = photo(folded((mid + (p - mid) * 1.07) / k), goal, 2.0);
			float plaster = .92 + .16 * cloud(p * vec2(9.0, 11.0));
			far = pow(far, vec3(1.35)) * 1.05;
			float glow = smoothstep(.62, 1.0, min(far.r, far.g)) * loose;
			float dim = plaster * shade * mix(.62, 1.0, smoothstep(1.05, .1, p.y)) * mix(light, 1.0, .25);
			col += clear * (far + vec3(.010, .008, .009)) * mix(dim, 1.15, glow);
			break;
		}
		float i = i0 + float(j - SPAN);
		float C = cos(an[j]);
		float S = sin(an[j]);
		float H = hw[j];
		float B = be[j];
		float u = one.z;
		float l = H * u;
		// 두 장이 서로 꿰뚫는 자리는 반씩 섞어, 앞뒤가 바뀌는 선이 톱니로 보이지 않게 한다
		vec4 next = q == 0 ? top1 : (q == 1 ? top2 : vec4(-9.0, -1.0, 0.0, 0.0));
		float cover = one.w;
		if (next.y >= 0.0 && next.y != one.y) {
			cover *= 1.0 - .5 * (1.0 - smoothstep(0.0, .0045, one.x - next.x)) * next.w;
		}

		// 천의 기울기: 위아래로 이웃한 자리와 견준다
		float at_v = clamp((sy[j] - TOP) / (END - TOP), 0.0, 1.0);
		float e = .55 / cells.y;
		vec4 m1 = knot(i, clamp(at_v - e, 0.0, 1.0), 0.0);
		vec4 m2 = knot(i, clamp(at_v + e, 0.0, 1.0), 0.0);
		float dy = 2.0 * e * (END - TOP);
		vec2 lean = (m2.xy - m1.xy) / dy;
		// 가장자리로 갈수록 옆 띠의 기울기를 섞는다. 나란히 걸린 띠에서 빛띠가 띠마다 뚝뚝 끊기지 않고 이어진다
		float mate = clamp(i + (u * C > 0.0 ? 1.0 : -1.0), 0.0, cells.x - 1.0);
		vec2 also = (knot(mate, clamp(at_v + e, 0.0, 1.0), 0.0).xy - knot(mate, clamp(at_v - e, 0.0, 1.0), 0.0).xy) / dy;
		lean = mix(lean, also, .5 * abs(u * C)) * loose;
		float coil = (knot(i, clamp(at_v + e, 0.0, 1.0), 1.0).x - knot(i, clamp(at_v - e, 0.0, 1.0), 1.0).x) / dy * loose;
		float dx = H * C - 2.0 * B * S * u;
		float dz = -H * S - 2.0 * B * C * u;
		float len = max(length(vec2(dx, dz)), 1e-6);
		float side = dx >= 0.0 ? 1.0 : -1.0; // 앞면이 보이는가
		vec3 n = vec3(-dz, dz * (lean.x - l * S * coil) - dx * (lean.y - l * C * coil), dx) / len * side;

		// 세로로 흐르는 잔주름. 비틀리거나 끌린 자리에서 깊어진다
		float seed = own(i, 7.0) * 40.0;
		float work = clamp(abs(coil) * .11 + abs(lean.x) * .9 + abs(lean.y) * .5, 0.0, 1.0);
		float along = sy[j] * 3.0 + seed;
		float fold = sin(u * 5.2 + 2.6 * (grain_noise(vec2(along, seed)) - .5) * 2.0 + lean.x * 4.0 * u + coil * .22)
				+ mix(.22, .55, work) * sin(u * 11.0 + 5.0 * grain_noise(vec2(along * 1.7, seed + 9.0)) + coil * .4);
		fold *= mix(.085, .42, work) * loose;
		n.xz += fold * vec2(n.z, -n.x);
		n.z = max(n.z, .05);
		n = normalize(n);

		// 물들인 사진
		vec2 at = vec2(seat(i) + l * side, sy[j]);
		float squeeze = max(abs(dx) / H, .03);
		vec3 tint = dye(at / k, side > 0.0 ? 0.0 : 1.0, vec2(px / squeeze, 0.0) / k, vec2(0.0, px));
		tint = max(mix(vec3(dot(tint, vec3(.25, .6, .15))), tint, 1.0 + .16 * loose), 0.0); // 비단에 물들면 색이 깊어진다
		vec3 other = photo(folded(vec2(seat(i) - l * side, sy[j]) / k), side > 0.0 ? 1.0 : 0.0, 4.0);

		// 실의 결: 아주 고른 천이라 가까이서만 보이는 날실과, 손바닥만 하게 어른거리는 짜임
		float warp = (grain_noise(vec2(l * 420.0 + seed, sy[j] * 9.0)) - .5) * smoothstep(1.4, .35, px * 420.0);
		float cloth = 1.0 + (warp * .030 + (cloud(vec2(l * 40.0 + seed, sy[j] * 9.0)) - .5) * .05) * loose;

		float lit = max(dot(n, normalize(WARM)) * .74 + .26, 0.0) * .72 + max(dot(n, normalize(COOL)) * .7 + .3, 0.0) * .30;
		lit = mix(1.0, pow(max(lit / .82, 0.0), 1.75), loose); // 곧게 걸린 천이 받는 빛을 1로 친다
		// 가장자리는 접어 박은 단이라 조금 두껍다
		float hem = smoothstep(.88, .94, abs(u)) * smoothstep(.0, .5, abs(S) + work) * loose;
		vec3 body = tint * cloth * lit * (1.0 - hem * .20) * mix(1.0, .90, loose);
		body *= mix(vec3(1.06, .92, 1.0), vec3(1.0), clamp(lit, 0.0, 1.0)); // 그늘은 푸르거나 누렇지 않고 붉은 기를 띤다
		// 얇은 천이라 뒷면 색과 뒤의 빛이 비친다
		body += (other * (.02 + .25 * S * S) * shade + tint * tint * .35 * S * S) * loose;

		// 벌어진 틈 쪽 가장자리에는 뒤의 빛이 감긴다
		float w0 = H * abs(C) + abs(B * S);
		float ex = p.x - cx[j];
		float gr = j + 1 >= ALL || cz[j + 1] < -5.0 ? .05 : cx[j + 1] - cx[j] - w0 - hw[j + 1] * abs(cos(an[j + 1]));
		float gl = j < 1 || cz[j - 1] < -5.0 ? .05 : cx[j] - cx[j - 1] - w0 - hw[j - 1] * abs(cos(an[j - 1]));
		float spill = smoothstep(.001, .03, gr) * exp(-max(w0 - ex, 0.0) / .0045) + smoothstep(.001, .03, gl) * exp(-max(w0 + ex, 0.0) / .0045);
		body += behind * spill * .9 * loose;

		vec3 pale = mix(vec3(1.0), tint / max(max(tint.r, max(tint.g, tint.b)), .12), .72);
		float gloss = satin(n, normalize(KEY), .040, .42) + .12 * satin(n, normalize(KEY), .15, .60);
		float glint = satin(n, normalize(FILL), .042, .34);
		float line = satin(n, normalize(SIDE), .50, .13);
		float rim = pow(1.0 - n.z, 3.0);
		vec3 sheen = pale * (gloss * vec3(1.0, .94, .84) * .80 + line * vec3(1.0, .95, .88) * .20 + glint * vec3(.80, .88, 1.0) * .30 + rim * .12) * (.05 + .9 * sqrt(tint));
		sheen *= max(1.0 + warp * .35, 0.0) * loose * mix(.6, 1.0, wake);

		// 끝단에 끼운 가는 놋쇠 봉
		float rod = smoothstep(END - .0125, END - .0115, sy[j]) * loose;
		body = mix(body, vec3(.46, .33, .17) * (.35 + 1.1 * exp(-pow((sy[j] - END + .008) / .0022, 2.0))), rod);
		float amount = min(cover, clear); // 맞닿은 두 가장자리 사이로 뒷벽이 점선처럼 새지 않게 더해서 가린다
		col += amount * (body * shade + sheen * mix(shade, 1.0, .35)) * light;
		shine += amount * sheen * light;
		clear -= amount;
	}
	COLOR = vec4(col, dot(shine, vec3(.3, .5, .2)));
}
