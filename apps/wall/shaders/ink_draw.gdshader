shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 사진 한 장을 붓 그림으로 옮겨 둔다(사진이 바뀔 때 한 번). rgb = 옅은 색으로 칠한 그림, a = 먹으로만 그린 그림의 짙기
#include "common.gdshaderinc"
#include "ink_paper.gdshaderinc"
#include "photo.gdshaderinc"
uniform float side = 0.0;
uniform float aspect = 1.777;
uniform vec2 dots = vec2(1280.0, 720.0);

float luma(vec3 c) {
	return dot(c, vec3(.30, .58, .12));
}

vec3 look(vec2 p, float lod) {
	return photo(p / vec2(aspect, 1.0), side, lod);
}

void fragment() {
	vec2 p = UV * vec2(aspect, 1.0);
	vec4 rect = side < .5 ? rect0 : rect1;
	vec2 full = vec2(side < .5 ? textureSize(photo0, 0) : textureSize(photo1, 0));
	float fine = full.y / rect.w; // 벽 높이 1에 놓이는 사진의 점 수

	// 손으로 그은 듯 자리가 조금씩 어긋난다
	vec2 q = p + (vec2(billow(p * 6.0), billow(p * 6.0 + 31.0)) - .5) * .0085 + (vec2(billow(p * 23.0 + 7.0), billow(p * 23.0 + 53.0)) - .5) * .0040;

	// 결의 방향. 붓은 모양의 가장자리를 따라 간다
	float e = .0042;
	float lod = log2(max(fine * e, 1.0));
	float l0 = luma(look(q + vec2(-e, -e), lod));
	float l1 = luma(look(q + vec2(0, -e), lod));
	float l2 = luma(look(q + vec2(e, -e), lod));
	float l3 = luma(look(q + vec2(-e, 0), lod));
	float l5 = luma(look(q + vec2(e, 0), lod));
	float l6 = luma(look(q + vec2(-e, e), lod));
	float l7 = luma(look(q + vec2(0, e), lod));
	float l8 = luma(look(q + vec2(e, e), lod));
	vec2 slope = vec2(l2 + 2.0 * l5 + l8 - l0 - 2.0 * l3 - l6, l6 + 2.0 * l7 + l8 - l0 - 2.0 * l1 - l2);
	float steep = length(slope);
	vec2 across = steep > 1e-4 ? slope / steep : vec2(0, 1);
	vec2 along = vec2(-across.y, across.x);
	float firm = smoothstep(.02, .35, steep);

	// 붓자국 한 번에 한 색: 둘레를 여덟 갈래로 나눠 가장 고른 갈래의 색을 쓴다
	float reach = .0105;
	vec2 ax = along * reach * (1.0 + .9 * firm);
	vec2 ay = across * reach / (1.0 + .9 * firm);
	float near = log2(max(fine * reach * .34, 1.0));
	vec3 mid = look(q, near);
	vec3 sum = vec3(0.0);
	float weight = 0.0;
	for (int k = 0; k < 8; k++) {
		vec3 m = mid;
		vec3 mm = mid * mid;
		for (int i = 0; i < 6; i++) {
			float ring = i == 0 ? .36 : i < 3 ? .68 : 1.0;
			float turn = i == 0 ? 0.0 : i < 3 ? (float(i) - 1.5) * .42 : (float(i) - 4.0) * .27;
			float t = (float(k) + .5) * PI / 4.0 + turn;
			vec3 c = look(q + ring * (cos(t) * ax + sin(t) * ay), near);
			m += c;
			mm += c * c;
		}
		m /= 7.0;
		vec3 v = max(mm / 7.0 - m * m, 0.0);
		float w = 1.0 / (1.0 + pow(1400.0 * (v.r + v.g + v.b), 3.0));
		sum += m * w;
		weight += w;
	}
	vec3 flat_ = sum / max(weight, 1e-6);
	float tone = luma(flat_);

	// 먹선: 어두운 쪽 가장자리를 따라 굵기가 변하는 붓선
	float press = mix(.55, 1.7, billow(p * 3.7 + 80.0));
	float w1 = .00150 * press;
	float dark = 0.0;
	for (int j = -2; j <= 2; j++) {
		vec2 o = q + along * float(j) * .0021;
		float g1 = 0.0; float g2 = 0.0; float s1 = 0.0; float s2 = 0.0;
		for (int i = -3; i <= 3; i++) {
			float x = float(i) * w1 * .95;
			float l = luma(look(o + across * x, log2(max(fine * w1 * .8, 1.0))));
			float a = exp(-x * x / (2.0 * w1 * w1));
			float b = exp(-x * x / (2.0 * w1 * w1 * 5.0));
			g1 += a * l; s1 += a; g2 += b * l; s2 += b;
		}
		dark += (g2 / s2 - g1 / s1) * (j == 0 ? .30 : abs(j) == 1 ? .22 : .13);
	}
	float line = smoothstep(.003, .026, dark) * (.35 + .75 * billow(p * 8.0 + 21.0));

	// 사진마다 밝기가 달라도 여백이 남게, 사진 전체의 밝기를 보고 먹의 짙기를 맞춘다
	float mean = clamp(luma(side < .5 ? textureLod(photo0, vec2(.5), 12.0).rgb : textureLod(photo1, vec2(.5), 12.0).rgb), .06, .9);
	float lift = mix(1.0, log(.60) / log(mean), .72);
	float wash = 1.0 - smoothstep(.05, .90, pow(max(tone, 1e-4), lift));
	// 담묵에서 농묵까지 겹쳐 칠한 층. 층이 끝나는 자리에 먹이 고인다
	float layer = wash * 5.0 + (billow(p * 4.6 + 12.0) - .5) * 1.15 + (billow(p * 33.0) - .5) * .34;
	float f = fract(layer);
	float built = (floor(layer) + smoothstep(.28, .72, f)) / 5.0;
	float pool = exp(-pow((f - .64) / .09, 2.0)) * smoothstep(.05, .35, wash);
	wash = clamp(mix(wash, built, .62), 0.0, 1.0) + .055 * pool;

	vec3 paint = mix(vec3(tone), flat_, 1.16);
	paint = pow(clamp(paint, 0.0, 1.0), vec3(.93)) * (1.0 - .035 * pool);

	// 붓이 종이 끝까지 가지 않는다: 가장자리에는 붓을 댄 자리와 뗀 자리, 갈라진 붓털 자국이 남는다
	vec2 lo = p - rect.xy * vec2(aspect, 1.0);
	vec2 hi = (rect.xy + rect.zw) * vec2(aspect, 1.0) - p;
	float stroke = speck(vec2(p.y * 9.0, 3.0)) * .62 + speck(vec2(p.y * 24.0, 8.0)) * .38; // 붓질 한 번의 길이
	float rough = billow(p * 60.0);
	float left = lo.x - .008 - .024 * stroke - .010 * rough;
	float right = hi.x - .006 - .034 * stroke - .010 * rough;
	float top = lo.y - .012 - .016 * billow(vec2(p.x * 5.0, 5.0)) - .006 * rough;
	float bottom = hi.y - .012 - .016 * billow(vec2(p.x * 5.0, 15.0)) - .006 * rough;
	float brink = min(min(left, right), min(top, bottom));
	float mask = smoothstep(-.0015, .0030, brink);
	// 붓을 떼는 쪽은 먹이 모자라 털이 갈라진다
	float hair = .44 * speck(vec2(p.y * 52.0, p.x * 7.0)) + .32 * speck(vec2(p.y * 140.0, p.x * 16.0)) + .24 * speck(vec2(p.y * 360.0, p.x * 34.0));
	float spent = 1.0 - smoothstep(-.004, .060, right);
	mask *= smoothstep(spent * .70 - .06, spent * .70 + .05, hair + .30 * (1.0 - spent));
	float rim = mask * exp(-max(brink, 0.0) / .006) * (1.0 - spent);
	paint *= 1.0 - .40 * line;
	paint = mix(vec3(1.0), paint * (1.0 - .10 * rim), mask);
	COLOR = vec4(paint, clamp(wash * .84 + line * .62 * (1.0 - .55 * wash) + .06 * rim, 0.0, 1.0) * mask);
	if (full.y < 2.0) COLOR = vec4(1.0, 1.0, 1.0, 0.0); // 아직 사진이 오지 않은 자리는 빈 종이다
}
