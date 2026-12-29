shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 만화경 — 손 밑의 세모 한 조각을 거울 셋이 끝없이 되비춘다. 벽은 세모 유리로 나뉘어, 손에서부터 한 고리씩
// 일어섰다가 거울이 되어 눕는다. 손 밑의 세모에는 늘 사진 그대로가 있고, 손을 멈추면 거꾸로 일어서서 사진으로 눕는다
#include "common.gdshaderinc"
#include "photo.gdshaderinc"

uniform float aspect = 1.7778;
uniform vec2 dots = vec2(1280.0, 720.0);
uniform float clock = 0.0;
uniform float calm = 1.0;
uniform float goal = 0.0;
uniform vec3 front = vec3(0.0, 0.0, -1.0);
uniform vec2 heart = vec2(.88, .5); // 손 밑 세모의 가운데
uniform float spin = 0.0;           // 통을 돌린 각도
uniform float span = .42;           // 세모 한 변(벽 높이의 몇 배)
uniform float open = 0.0;           // 손에서 어디까지 펼쳐졌나
uniform float stir = 0.0;           // 손이 얼마나 바쁜가
uniform float wakes[16];            // 벽을 가로로 16칸 나눈 깨어남

const float TALL = .8660254;        // 한 변이 1인 세모의 높이
const float WIDE = 3.2;             // 한 장이 넘어가는 동안 고리가 몇 개 더 열리나

vec2 turn(vec2 v, float a) {
	float c = cos(a), s = sin(a);
	return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}

vec2 way(int i) { // 세모의 세 변이 바라보는 쪽. 아래·왼쪽 위·오른쪽 위
	return i == 0 ? vec2(0.0, 1.0) : i == 1 ? vec2(-TALL, -.5) : vec2(TALL, -.5);
}

int third(int a) { // 음수를 나눈 나머지는 기기마다 다르게 나와서, 먼저 크게 더해 둔다
	return (a + 3000) % 3;
}

float ease(float x) {
	return x * x * (3.0 - 2.0 * x);
}

// 거울에 비친 자리. 사진 밖으로 나가면 사진 안으로 되접어 읽는다
vec3 again(vec2 p, float which, float lod) {
	vec4 r = which < .5 ? rect0 : rect1;
	vec2 a = (p / vec2(aspect, 1.0) - r.xy) / r.zw;
	a = 1.0 - abs(1.0 - mod(a, 2.0));
	return which < .5 ? textureLod(photo0, a, lod).rgb : textureLod(photo1, a, lod).rgb;
}

void fragment() {
	vec2 p = vec2(UV.x * aspect, UV.y);
	float px = 1.0 / dots.y;
	float H = span * TALL;
	vec2 q = turn(p - heart, -spin);
	vec3 u = vec3(q.y, -TALL * q.x - .5 * q.y, TALL * q.x - .5 * q.y) / H;
	vec3 k = ceil(u - 1.0 / 3.0);
	vec3 f = k - u + 1.0 / 3.0;
	bool up = abs(k.x + k.y + k.z) < .5;
	vec3 b = up ? f : 1.0 - f;                    // 세 변에서 떨어진 정도. 더하면 1
	vec3 uc = up ? k : k - 1.0 / 3.0;
	vec2 mid = heart + turn((2.0 / 3.0) * H * (uc.x * way(0) + uc.y * way(1) + uc.z * way(2)), spin);
	float ring = abs(k.x) + abs(k.y) + abs(k.z);  // 손 밑 세모에서 몇 번째 고리인가
	float lot = hash(k.xy * 1.37 + vec2(17.0 + k.z, 5.0));

	// 펼치기(e)와 다음 사진으로 넘기기(t). 둘 다 한 번 섰다가 눕는다
	float e = clamp((open - ring * .8 - lot * .8) / WIDE, 0.0, 1.0);
	float t = front.z < 0.0 ? 0.0 : clamp((front.z - distance(mid, front.xy) - lot * .05) / .30, 0.0, 1.0);
	float lay = min(ease(abs(2.0 * e - 1.0)), ease(abs(2.0 * t - 1.0)));
	bool glass = e >= .5;
	float now = 1.0 - goal;
	float mine = t < .5 ? now : goal;

	// 어느 변을 축으로 서나: 손을 바라보는 변
	vec3 pull = up ? -k : k;
	int i = ring < .5 ? int(floor(lot * 2.99)) : (pull.x >= pull.y && pull.x >= pull.z) ? 0 : pull.y >= pull.z ? 1 : 2;
	float co = max(sin(lay * PI * .5), .001);
	float d = min(b[i] * (1.0 / co - 1.0), 9.0);
	vec3 bb = b - .5 * d;
	bb[i] = b[i] + d;
	float free = min(bb[third(i + 1)], bb[third(i + 2)]);
	float cover = clamp(free * H / (px * 1.6) + smoothstep(.985, 1.0, lay), 0.0, 1.0);

	// 밑에 깔린 사진. 선 유리의 그늘이 진다
	float under = mix(now, goal, smoothstep(.2, .8, t));
	vec3 col = photo(UV, under, 0.0);
	float stood = 1.0 - lay;
	col *= 1.0 - .55 * stood * exp(-max(b[i] - co, 0.0) * 3.2);
	float shine = 0.0;

	if (cover > 0.0) {
		float lod = clamp(log2(1.0 / co) * .8, 0.0, 5.0);
		vec3 pane;
		float g = 0.0; // 거울이 된 만큼
		if (glass) {
			g = smoothstep(.5, 1.0, e);
			// 테두리의 비스듬히 깎인 면
			int n = bb.x <= bb.y && bb.x <= bb.z ? 0 : bb.y <= bb.z ? 1 : 2;
			float rim = max(bb[n], 0.0) * H;
			float bevel = (1.0 - smoothstep(.0, .017, rim)) * g;
			vec3 w0 = clamp(bb, 0.0, 1.0);
			w0[n] += bevel * .085; w0[third(n + 1)] -= bevel * .0425; w0[third(n + 2)] -= bevel * .0425;
			ivec3 c = ivec3(k);
			int s = up ? c.x - c.y : 1 - c.x + c.y;
			vec3 w = up ? vec3(w0[third(s)], w0[third(s + 1)], w0[third(s + 2)]) : vec3(w0[third(s)], w0[third(s - 1)], w0[third(s - 2)]);
			vec2 m = vec2(.5 * span * (w.y - w.z), H * (1.0 / 3.0 - w.x));
			vec2 from = heart + turn(m, spin);
			float split = (.0011 + .0032 * bevel) * g * min(ring, 3.0);
			vec2 fan = turn(vec2(split, 0.0), spin + float(n) * 2.0944);
			pane = again(from, mine, lod);
			if (split > .0004) {
				pane.r = again(from + fan, mine, lod).r;
				pane.b = again(from - fan, mine, lod).b;
			}
			if (ring < .5) pane = mix(photo(from / vec2(aspect, 1.0), mine, lod), pane, smoothstep(.6, 1.0, e));
			// 비칠 때마다 조금씩 어두워지고 은빛이 돈다
			pane *= mix(vec3(1.0), pow(vec3(.945, .955, .965), vec3(ring)), g);
			// 한 장마다 조금씩 다르게 기운 유리의 윤기
			vec2 lean = turn(vec2(1.0, .35), lot * 6.2832);
			float glide = .5 + .5 * sin(dot(p, lean) * 5.0 + lot * 23.0 + clock * .55 + spin * 2.0);
			float sheen = pow(glide, 9.0) * (.03 + .13 * lot) * g;
			// 이음새는 평소엔 거의 안 보이고, 빛이 지나갈 때만 반짝인다
			float pass = pow(.5 + .5 * sin(dot(p, vec2(3.7, 2.3)) + clock * 1.1 + float(n) * 2.1 + spin * 3.0), 6.0);
			float line = (1.0 - smoothstep(px * .3, max(.0016, px * 1.5), rim)) * g * (.16 + .84 * pass);
			float lip = bevel * (.03 + .24 * pass);
			// 꼭짓점에 맺히는 별빛
			float tip = max(w.x, max(w.y, w.z));
			float star = pow(tip, 70.0) * g * (.25 + .75 * pow(.5 + .5 * sin(clock * 1.7 + dot(floor(mid * 9.0), vec2(3.1, 7.7))), 4.0));
			float lum = dot(pane, vec3(.3, .55, .15));
			pane += (sheen * (.25 + lum) + line * (.12 + .7 * lum) + lip * (.15 + lum) + star * .7) * vec3(1.0, .985, .95);
			shine = sheen * .5 + line * .25 + lip * .5 + star;
		} else {
			vec2 along = (up ? -way(i) : way(i)) * H * d;
			vec2 from = heart + turn(q + along, spin);
			vec2 to = from / vec2(aspect, 1.0);
			pane = clamp(to, 0.0, 1.0) == to ? photo(to, mine, lod) : again(from, mine, lod);
		}
		// 서는 동안: 비스듬해질수록 어두워지다가, 빛과 맞는 각도에서 번쩍인다
		float flash = exp(-pow((lay - .52 - .2 * lot) / .13, 2.0)) * stood * 1.6;
		float ridge = (1.0 - smoothstep(0.0, .010, free * H * co)) * smoothstep(0.0, .25, stood);
		pane = pane * mix(.50, 1.0, lay) + (flash * (.10 + .55 * dot(pane, vec3(.3, .55, .15))) + ridge * .22) * vec3(1.0, .98, .94);
		shine = max(shine, flash * .5 + ridge * .4);
		col = mix(col, pane, cover);
		shine *= cover;
	}

	float at = UV.x * 16.0 - .5;
	int a = clamp(int(floor(at)), 0, 15), z = min(a + 1, 15);
	float wake = mix(wakes[a], wakes[z], clamp(at - float(a), 0.0, 1.0));
	col *= lamp(p, wake, calm, clock) * mix(1.7, 1.0, max(wake, max(lamp_on, calm)));
	COLOR = vec4(max(col, vec3(0.0)), shine * (1.0 - calm) * (.6 + .4 * stir));
}
