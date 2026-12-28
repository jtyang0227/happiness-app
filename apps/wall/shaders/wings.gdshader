shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled;
// 나비를 그린다. 날개에는 앉은 자리의 사진이 물들어 있어, 모두 날개를 펴고 앉으면 사진이 된다.
// 점마다 UV 날개 안의 자리, UV2 몇 번째 나비, VERTEX 모양을 바꾸는 방향과 가장자리를 따라간 자리,
// COLOR 왼쪽·오른쪽, 앞날개 0·뒷날개 .5·몸 1, 뿌리에서 가장자리까지
#include "common.gdshaderinc"
#include "photo.gdshaderinc"
#include "wings_pose.gdshaderinc"
uniform vec4 hands[16];
uniform int count = 0;

varying vec2 wing;        // 날개 안의 자리
varying vec2 print;       // 앉았을 때 벽의 자리
varying vec3 vein;        // 뿌리에서 가장자리까지(0~1), 둘레를 따라간 자리 × 그 값, 무엇인가
varying vec3 world;
varying vec3 plane;       // 날개가 바라보는 쪽
varying vec3 across;      // 날개를 편 쪽
varying vec3 ahead;
varying flat vec4 me;     // 깨어난 정도, 빛깔, 떠 있는 정도, 앉은 차례
varying flat vec3 kind;   // 무늬를 정하는 제비

void vertex() {
	ivec2 c = ivec2(UV2 + .5);
	Moth m = moth(c);
	kind = lots(c, 4u);
	float side = COLOR.r > .5 ? 1.0 : -1.0;
	float part = COLOR.g;
	float tail = step(.62, kind.x);
	vec2 w = UV + VERTEX.xy * (part > .25 && part < .75 ? tail : mix(-.7, 1.0, kind.y));
	float wide = mix(.92, 1.08, kind.z);
	w.x *= wide;

	float late = part > .75 ? 0.0 : w.x * .9 + (part > .25 ? .16 : 0.0);
	float a = part > .75 ? 0.0 : raised(m, late);
	across = m.right * side * cos(a) + m.back * sin(a);
	ahead = m.ahead;
	plane = m.back * cos(a) - m.right * side * sin(a);
	world = m.at + (across * w.x + m.ahead * w.y) * m.size + m.back * (part > .75 ? .0011 : part > .25 ? 0.0 : .0006);

	float s = sin(m.rest);
	float k = cos(m.rest);
	vec2 q = vec2(side * w.x, w.y) * m.size;
	print = m.home + vec2(k * q.x + s * q.y, s * q.x - k * q.y);
	wing = w;
	vein = vec3(COLOR.b, VERTEX.z * COLOR.b, part);
	me = vec4(m.wake, m.dye, m.up, m.layer);
	VERTEX = world;
}

// 방에 걸린 불빛들: 위쪽의 넓은 빛, 기다란 등 두 개, 바닥에서 올라오는 어스름
float room(vec3 r) {
	float sky = smoothstep(-.5, 1.0, r.y + r.z * .25);
	float bar = smoothstep(.34, .02, abs(r.x + .30 + .20 * sin(clock * .17) - r.y * .35)) * smoothstep(-.25, .35, r.y);
	float thin = smoothstep(.12, .0, abs(r.x - .50 + .16 * sin(clock * .11 + 2.0) + r.y * .2));
	return .22 + .80 * sky * sky + 1.10 * bar + .55 * thin;
}

// 입체 그림은 적힐 때 어두운 색이 눌린다(0.02가 0이 된다). 거꾸로 셈한 값을 적어 뜻한 색이 그대로 남게 한다
vec3 raw(vec3 c) {
	vec3 l = pow((max(c, 0.0) + .055) / 1.055, vec3(2.4));
	vec3 a = max(c, .03);
	for (int i = 0; i < 2; i++) {
		a -= (a * (a * (a * .305306011 + .682171111) + .012522878) - l) / (a * (a * .915918033 + 1.364342222) + .012522878);
	}
	return a;
}

float oval(vec2 p, vec2 at, vec2 way, vec2 r) {
	p -= at;
	p = vec2(dot(p, way), dot(p, vec2(-way.y, way.x)));
	return (length(p / r) - 1.0) * min(r.x, r.y);
}

void fragment() {
	vec2 to = clamp(print / vec2(aspect, 1.0), .001, .999);
	vec2 q0 = (to - rect0.xy) / rect0.zw;
	vec2 q1 = (to - rect1.xy) / rect1.zw;
	vec3 ink = mix(texture(photo0, q0).rgb * inside(q0), texture(photo1, q1).rgb * inside(q1), me.y);
	vec3 soft = mix(texture(photo0, q0, 3.5).rgb * inside(q0), texture(photo1, q1, 3.5).rgb * inside(q1), me.y);
	float up = me.z;

	bool hind = vein.z > .25;
	bool body = vein.z > .75;
	float rim = vein.x;
	float along = vein.y / max(rim, .02);
	float rays = hind ? 6.0 : 7.0;
	float cell = fract(along * rays) - .5;             // 맥과 맥 사이(-.5~.5)
	float px = fwidth(wing.x) + fwidth(wing.y);        // 화면의 한 점이 날개에서 차지하는 크기
	float fine = max(.0055, px * .42);                 // 맥의 굵기. 작게 보일 때는 굵고 옅게
	float faint = .0055 / fine;

	// 막은 맥 사이마다 살짝 골이 지고, 가장자리로 갈수록 휜다. 그래서 윤기가 뿌리에서 부챗살로 퍼진다
	vec3 to_eye = normalize(vec3(0.0, 0.0, eye) - world);
	vec2 ray = normalize(wing - vec2(.02, .04) + 1e-4);
	vec3 fold = across * -ray.y + ahead * ray.x;
	vec3 n = normalize(normalize(plane) + fold * cell * mix(.26, .62, up) * smoothstep(.25, .6, rim) + (across * ray.x + ahead * ray.y) * (rim - .45) * .38);
	bool under = dot(normalize(plane), to_eye) < 0.0;
	if (under) n = -n;

	// 날개 가루: 맥을 따라 결이 진다. 나비마다 밝기가 조금씩 다르다
	float grain = hash(vec2(floor(along * 90.0) + kind.x * 57.0, floor(rim * 26.0)));
	float grain2 = hash(vec2(floor(along * 41.0) - kind.z * 31.0, floor(rim * 11.0)));
	vec3 dust = mix(ink, soft, .35);
	dust = max(mix(vec3(dot(dust, vec3(.30, .59, .11))), dust, 1.16), 0.0);
	dust *= (.93 + .10 * grain + .06 * grain2) * mix(.90, 1.12, kind.x);

	// 맥: 뿌리 쪽의 기다란 방 하나, 거기서 가장자리로 뻗는 가지들
	float hall = hind ? oval(wing, vec2(.21, -.04), vec2(.86, -.51), vec2(.15, .075)) : oval(wing, vec2(.21, .27), vec2(.66, .75), vec2(.19, .062));
	float branch = (.5 - abs(cell)) / rays * rim * 1.9;
	float lines = smoothstep(fine * 1.6, fine * .5, branch) * smoothstep(-.004, .004, hall);
	lines = max(lines, smoothstep(fine * 1.4, fine * .4, abs(hall))) * faint;

	// 가장자리: 앞날개 끝은 넓게, 맥 사이마다 물결지고 밝은 점이 박혀 있다
	float tip = hind ? 0.0 : smoothstep(.22, .40, along) * smoothstep(.72, .46, along);
	float broad = mix(.09, .19, kind.y) + tip * mix(.04, .20, kind.z);
	float wave = .030 * cos(cell * 6.283);
	float band = smoothstep(-.035, .030, rim - (1.0 - broad) - wave);
	float bead = length(vec2(cell / rays * 2.5, rim - 1.0 + broad * .46) / vec2(.046, .028));
	float bead2 = length(vec2(cell / rays * 2.5, rim - 1.0 + broad * 1.08) / vec2(.034, .022));
	float dots = max(smoothstep(1.0, .55, bead), smoothstep(1.0, .5, bead2) * tip);
	float hem = smoothstep(.955, .985, rim);
	float stripe = smoothstep(.055, .015, abs(rim - .66 - .04 * cos(cell * 6.283))) * step(.55, fract(kind.y * 7.0));

	vec3 dark = dust * .09 + vec3(.016, .012, .011);
	vec3 pale = min(soft * 1.9 + .035, vec3(1.0)) * mix(vec3(1.0), vec3(1.06, .98, .86), .6) + .05;
	float top = smoothstep(.002, .015, me.w);
	float marks = mix(.34 + .44 * top, 1.0, up); // 앉아 있을 때는 무늬를 옅게 해 사진이 읽힌다
	vec3 col = mix(dust, pale, stripe * .34 * marks);
	col = mix(col, dark, lines * .70 * marks);
	col = mix(col, dark, band * .88 * marks);
	col = mix(col, pale, dots * .85 * marks);
	col = mix(col, dark, hem * .55 * marks);
	// 몇몇은 뒷날개에 눈알 무늬가 있다
	if (hind && !body && kind.z > .66) {
		float spot = length((wing - vec2(.36, -.22)) * vec2(1.0, .88)) / .088;
		vec3 ball = mix(dark, mix(dust, pale * vec3(1.02, .92, .74), .62), smoothstep(.50, .62, spot) * smoothstep(.88, .76, spot));
		ball = mix(ball, soft * .7 + vec3(.30, .34, .40), smoothstep(.24, .10, length(wing - vec2(.372, -.20)) / .088));
		col = mix(col, ball, .80 * marks * smoothstep(1.0, .88, spot));
	}
	if (under) {
		// 뒷면은 가랑잎 빛깔
		float g = dot(col, vec3(.30, .59, .11));
		col = mix(vec3(g) * vec3(1.12, .98, .78), col, .58) * .90 + .012;
	}

	// 빛: 위에서 오는 큰 빛, 막에 비치는 윤기, 날개를 뚫고 나오는 빛
	vec3 bounce = reflect(-to_eye, n);
	float lit = room(bounce);
	float key = max(dot(n, normalize(vec3(-.42, .70, .58))), 0.0);
	float shine = pow(max(dot(bounce, normalize(vec3(-.36, .55, .75))), 0.0), 14.0);
	float slant = 1.0 - max(dot(n, to_eye), 0.0);
	vec3 film = .5 + .5 * cos(6.2831 * (vec3(.0, .30, .62) + slant * .55 + rim * .20 + kind.x));
	float torch = 0.0;
	for (int i = 0; i < min(count, 6); i++) {
		vec3 l = vec3(hands[i].x - aspect * .5, .5 - hands[i].y, .20) - world;
		float far = dot(l, l);
		torch += hands[i].w * (.30 + pow(max(dot(bounce, normalize(l)), 0.0), 6.0)) / (1.0 + far * 34.0);
	}
	float bare = 1.0 - .75 * band; // 어두운 가장자리는 덜 반짝인다
	vec3 gloss = mix(dust * 1.5 + .05, film * (.35 + .65 * dot(soft, vec3(.34)) * 1.6), .38);
	vec3 light = col * (.46 + .46 * key + .50 * lit);
	light += col * .30 * smoothstep(.15, .8, slant) * up;                        // 비쳐 드는 빛
	light += gloss * bare * (shine * mix(.30, .60, up) + torch * .62);
	light *= 1.0 + (film - .5) * bare * mix(.10, .42, up) * smoothstep(.03, .55, slant);
	if (body) {
		// 몸: 가운데가 도톰하고 솜털이 났다
		float round_ = clamp(1.0 - pow(wing.x / .032, 2.0), 0.0, 1.0);
		light = (mix(vec3(.040, .030, .026), soft * .30 + .03, .45)) * (.45 + 1.3 * sqrt(round_)) * (.8 + .35 * hash(floor(wing * 260.0)));
	}
	float wake = me.x;
	light *= lamp(print, wake, calm, clock) * mix(1.7, 1.0, wake);
	light *= mix(.62 + .48 * top, 1.12, up); // 밑에 깔린 나비는 어둡다
	ALBEDO = raw(mix(light, ink, smoothstep(.35, 1.0, calm)));
}
