shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled;
// 비늘을 그린다 — 앞면은 아래로 누웠을 때, 뒷면은 위로 누웠을 때 제자리에 맞는 사진이 찍혀 있다.
// 손이 멈추면(calm 1) 빛과 그늘이 걷히고 사진만 남는다
#include "common.gdshaderinc"
#include "photo.gdshaderinc"
#include "scales_common.gdshaderinc"
uniform sampler2D state : filter_nearest, repeat_disable;
uniform vec4 hands[16];
uniform int count = 0;
uniform float goal = 1.0;
uniform float calm = 0.0;
uniform float clock = 0.0;
uniform float aspect = 1.777;
uniform float eye = 2.6;

const float WIDE = .62;  // 비늘 반지름(옆 간격의 몇 배)
const float HANG = .84;  // 꿰인 자리에서 비늘 가운데까지(반지름의 몇 배)

varying vec2 spot;        // 비늘 안의 자리(-1~1)
varying vec2 lay;         // 누웠을 때 꿰인 자리에서 얼마나 떨어졌나(옆, 끝 쪽)
varying vec2 down;        // 아래로 누웠을 때 벽의 자리
varying vec2 above;       // 위로 누웠을 때 벽의 자리
varying vec3 world;
varying flat vec4 me;     // 각도, 깨어난 정도, 제비 둘
varying flat vec3 face;
varying flat vec3 across;
varying flat vec3 reach;
varying flat float sway;  // 제비 하나 더: 언제 반짝이나
varying flat vec3 over;   // 덮은 비늘 둘이 들린 정도(-1이면 치워졌다), 위에서 드리운 그늘

vec4 at(ivec2 c) {
	return texelFetch(state, clamp(c, ivec2(0), ivec2(cells) - 1), 0);
}

void vertex() {
	if (UV2.x < -.5) {
		world = vec3((UV.x - .5) * aspect * 1.05, (.5 - UV.y) * 1.05, -.02);
		spot = UV;
		me = vec4(-1.0);
	} else {
		ivec2 c = ivec2(UV2 + .5);
		vec4 s = at(c);
		vec3 lot = lots(c);
		float h = lot.x;
		float h2 = lot.y;
		sway = lot.z;
		float turn = mix(s.r, mix(REST, PI - REST, 1.0 - goal), calm);
		float wide = WIDE * pitch;
		spot = UV;
		lay = vec2(UV.x, HANG - UV.y) * wide;

		// 꿰인 실에 매달려 조금씩 삐뚤다
		float lean = (h2 - .5) * .13;
		vec2 flat_lay = vec2(cos(lean) * lay.x - sin(lean) * lay.y, sin(lean) * lay.x + cos(lean) * lay.y);
		vec2 pin = stitch(UV2);
		down = pin + flat_lay;
		above = pin + vec2(flat_lay.x, -flat_lay.y);

		// 양옆 비늘이 들린 만큼 비스듬히 틀어진다
		float roll = (sin(at(c + ivec2(1, 0)).r) - sin(at(c - ivec2(1, 0)).r)) * .42 + (h - .5) * .20 * (1.0 - calm);
		vec3 right = vec3(cos(lean), -sin(lean), 0.0);
		vec3 go = vec3(-sin(lean) * cos(turn), -cos(turn), sin(turn));
		vec3 n = normalize(cross(right, -go));
		across = right * cos(roll) - n * sin(roll);
		face = n * cos(roll) + right * sin(roll);
		reach = go;
		world = vec3(pin.x - aspect * .5, .5 - pin.y, .0) + across * lay.x + go * lay.y;

		int odd = c.y & 1;
		bool raised = turn > PI * .5;
		int row = raised ? 1 : -1;
		float sign_up = raised ? -1.0 : 1.0;
		vec2 o = vec2(at(c + ivec2(odd - 1, row)).r, at(c + ivec2(odd, row)).r);
		over.x = cos(o.x) * sign_up > .05 ? sin(o.x) : -1.0;
		over.y = cos(o.y) * sign_up > .05 ? sin(o.y) : -1.0;
		over.z = max(max(sin(at(c + ivec2(0, -2)).r), .85 * sin(at(c + ivec2(-1, -3)).r)), .6 * sin(at(c + ivec2(-1, -5)).r)) - sin(REST);
		me = vec4(turn, s.b, h, h2);
	}
	VERTEX = world;
}

// 방에 걸린 불빛들: 위쪽의 넓은 빛, 기다란 등 두 개, 바닥에서 올라오는 어스름
float room(vec3 r) {
	float sky = smoothstep(-.5, 1.0, r.y + r.z * .25);
	float bar = smoothstep(.30, .02, abs(r.x + .34 + .20 * sin(clock * .17) - r.y * .35)) * smoothstep(-.25, .35, r.y);
	float thin = smoothstep(.10, .0, abs(r.x - .52 + .16 * sin(clock * .11 + 2.0) + r.y * .2));
	return .22 + .85 * sky * sky + 1.25 * bar + .55 * thin;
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

void fragment() {
	vec3 col;
	if (me.x < -.5) {
		// 뒤에 댄 성긴 천
		vec2 q = world.xy / pitch * 7.0;
		float weave = .5 + .5 * sin(q.x * 6.283) * sin(q.y * 6.283);
		col = photo(vec2(world.x / aspect + .5, .5 - world.y), 1.0 - goal, 5.0) * (.13 + .10 * weave) + .010 + .014 * weave;
	} else {
		vec3 to_eye = normalize(vec3(0.0, 0.0, eye) - world);
		bool back = dot(face, to_eye) < 0.0;
		vec2 place = clamp((back ? above : down) / vec2(aspect, 1.0), .002, .998);
		vec3 ink = texture(photo0, (place - rect0.xy) / rect0.zw).rgb * inside((place - rect0.xy) / rect0.zw);
		if (back) ink = texture(photo1, (place - rect1.xy) / rect1.zw).rgb * inside((place - rect1.xy) / rect1.zw);

		// 실에 매달린 비늘은 가만히 있어도 아주 조금씩 흔들려, 반짝임이 여기저기서 켜졌다 꺼진다
		float beat = clock * (.55 + .9 * me.z) + sway * 6.283;
		vec3 breath = vec3(sin(beat), cos(beat * .83 + me.w * 6.283), 0.0) * vec3(.10, .085, 0.0);
		// 가운데는 평평하고 가장자리로 갈수록 오목한 접시 모양
		float r = length(spot);
		float slope = smoothstep(.40, .56, r) * .30 + smoothstep(.80, 1.0, r) * .22;
		vec3 n = normalize(face + (across * spot.x - reach * spot.y) / max(r, .05) * slope + vec3(me.z - .5, me.w - .5, 0.0) * vec3(.34, .26, 0.0) + breath);
		if (back) n = -n;
		vec3 bounce = reflect(-to_eye, n);
		float lit = room(bounce);
		float key = max(dot(n, normalize(vec3(-.42, .70, .58))), 0.0);
		float shine = pow(max(dot(bounce, normalize(vec3(-.36, .55, .75))), 0.0), 26.0);

		// 손에는 등불이 들려 있다 — 다가간 자리의 비늘부터 반짝인다
		float torch = 0.0;
		for (int i = 0; i < min(count, 6); i++) {
			vec3 l = vec3(hands[i].x - aspect * .5, .5 - hands[i].y, .16) - world;
			float far = dot(l, l);
			torch += hands[i].w * pow(max(dot(bounce, normalize(l)), 0.0), 10.0) / (1.0 + far * 42.0);
		}

		// 위에 덮인 비늘이 드리우는 그늘. 들릴수록 짧아 보이고, 그늘은 넓고 옅게 아래로 내려온다
		float shade = 1.0;
		vec2 seen = vec2(lay.x, lay.y * abs(cos(me.x)));
		for (int i = 0; i < 2; i++) {
			float lift = i == 0 ? over.x : over.y;
			if (lift < 0.0) continue;
			float c = max(sqrt(1.0 - lift * lift), .15);
			vec2 q = seen - vec2(i == 0 ? -.5 : .5, HANG * WIDE * c - DOWN + .16 * lift) * pitch;
			float d = (length(vec2(q.x, q.y / c)) - WIDE * pitch) * mix(c, 1.0, .5);
			float deep = mix(.55, .17, smoothstep(.13, .5, lift)) + .16 * smoothstep(.65, 1.0, lift);
			shade *= 1.0 - deep * (1.0 - smoothstep(-pitch * .30 * lift, pitch * (.12 + .30 * lift), d));
		}
		shade *= 1.0 - .42 * over.z * max(over.z, 0.0);

		float rim = smoothstep(.88, .94, r) * (1.0 - .4 * smoothstep(.97, 1.0, r));
		float ring = smoothstep(.38, .44, r) * smoothstep(.56, .48, r);
		float hole = smoothstep(.13, .09, length(spot - vec2(0.0, HANG - .02)));
		vec3 foil = ink * (.44 + .52 * key + .64 * lit + .28 * smoothstep(REST, .7, sin(me.x)));
		foil = max(mix(vec3(dot(foil, vec3(.30, .59, .11))), foil, 1.16), 0.0); // 은박에 비친 색은 종이보다 짙다
		vec3 glint = mix(ink * 1.5 + .05, vec3(1.0, .96, .90), .45);
		foil += glint * (shine * mix(.35, 1.5, sway * sway) + torch * 1.5 + rim * (.05 + .22 * lit) + ring * .08 * lit);
		// 얇은 막에서 생기는 옅은 무지개빛
		float slant = 1.0 - max(dot(n, to_eye), 0.0);
		vec3 film = cos(6.2831 * (vec3(.0, .33, .67) + slant * 1.9 + me.z * .4));
		foil *= 1.0 + film * .30 * smoothstep(.02, .5, slant);
		foil *= shade * (1.0 - .85 * hole);

		vec2 p = back ? above : down;
		float wake = me.y;
		foil *= lamp(p, wake, calm, clock) * mix(1.7, 1.0, wake);
		col = mix(foil, ink, smoothstep(.35, 1.0, calm));
	}
	ALBEDO = raw(col);
}
