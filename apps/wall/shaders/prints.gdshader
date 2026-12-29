shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled;
// 인화지를 그린다. 떠 있을 때는 흰 테를 두른 작은 사진 한 장, 앉으면 테가 사라지고 큰 사진의 한 조각이 된다.
// 점마다 UV 인화지 안의 자리(-.5~.5), UV2 몇 번째 장
#include "common.gdshaderinc"
#include "raw.gdshaderinc"
#include "photo.gdshaderinc"
#include "prints_pose.gdshaderinc"
#include "prints_crop.gdshaderinc"
uniform sampler2D pick : filter_nearest, repeat_disable;
uniform vec4 hands[16];
uniform int count = 0;
uniform float storm = 0.0; // 회오리가 부는 정도
uniform vec3 deep = vec3(.02); // 어둠의 빛깔

varying vec2 spot;
varying vec3 world;
varying vec3 plane;
varying flat vec4 crop;  // 작은 사진(가운데, 크기). 앉으면서 큰 사진의 조각으로 좁혀 든다
varying flat vec4 whole; // 큰 사진의 조각
varying flat vec4 me;    // 작은 사진으로 보이는 정도, 벽에서 떨어진 정도, 깨어난 정도, 회오리 안인가
varying flat vec4 kind;  // 작은 사진은 어느 쪽, 큰 사진은 어느 쪽, 제비 둘
varying flat vec3 tint;  // 작은 사진의 빛깔을 앉을 자리 쪽으로 당기는 만큼

void vertex() {
	ivec2 c = ivec2(UV2 + .5);
	Sheet m = sheet(c);
	vec3 n;
	world = body(m, UV, n);
	plane = n;
	spot = UV;
	vec4 p = texelFetch(pick, c, 0);
	whole = portion(m.side, m.home);
	vec2 wide = widest(p.a) * p.z;
	float t = 1.0 - m.tiny;
	bool same = abs(p.a - m.side) < .5;
	// 같은 사진에서 오린 것이면 그 자리로 다가가며 커진다
	float near = same ? smoothstep(0.0, 1.0, t) : 0.0;
	vec2 size = wide * pow(whole.zw / wide, vec2(near));
	vec2 along = (wide - size) / max(wide - whole.zw, vec2(1e-4));
	crop = vec4(mix(p.xy, whole.xy, clamp(along, 0.0, 1.0)), size);
	tint = (mean(m.side, whole.xy, whole.zw) - mean(p.a, p.xy, wide)) * .55 * (1.0 - near);
	me = vec4(m.tiny, m.off, m.wake, smoothstep(BACK * .5, BACK + .15, m.left));
	kind = vec4(p.a, m.side, m.lot.x, m.lot.y);
	VERTEX = world;
}

vec3 look(float side, vec2 q, float soft) {
	vec2 dx = dFdx(q) * soft;
	vec2 dy = dFdy(q) * soft;
	return (side < .5 ? textureGrad(photo0, q, dx, dy).rgb : textureGrad(photo1, q, dx, dy).rgb) * inside(q);
}

void fragment() {
	vec3 to_eye = normalize(vec3(0.0, 0.0, eye) - world);
	vec3 n = normalize(plane);
	bool under = dot(n, to_eye) < 0.0;
	if (under) n = -n;
	bool both = kind.z < .5; // 앞뒤로 다 인화된 장
	float tiny = me.x;
	float off = me.y;

	// 사진: 흰 테 안의 작은 사진 → 큰 사진의 조각
	float ratio = pitch.x / pitch.y;
	vec2 rim = vec2(.066 / ratio, .066) * smoothstep(.02, .5, tiny);
	vec2 q = spot / (1.0 - 2.0 * rim);
	float soft = 1.0 + 7.0 * smoothstep(.30, 1.1, world.z); // 눈앞을 지나는 것은 흐리다
	vec3 big = look(kind.y, whole.xy + spot * whole.zw, 1.0);
	vec3 small = max(look(kind.x, crop.xy + q * crop.zw, soft) + tint, 0.0);
	vec3 ink = mix(big, small, smoothstep(.0, .42, tiny));
	vec2 far = (abs(q) - .5) * vec2(ratio, 1.0);
	float px = fwidth(spot.y) + 1e-4;
	float paper = smoothstep(-px, px, max(far.x, far.y)) * step(.001, rim.y);
	vec3 white = vec3(.955, .945, .925);
	vec3 col = mix(ink, white, paper);
	if (under && !both) {
		// 뒷면: 결이 고운 흰 종이. 앞의 사진이 아주 옅게 비친다
		float fiber = hash(floor(spot * vec2(90.0, 64.0)) + kind.zw * 53.0);
		col = vec3(.90, .885, .855) * (.955 + .05 * fiber) * mix(vec3(1.0), ink / max(max(ink.r, max(ink.g, ink.b)), .2), .10);
	}

	// 빛: 왼쪽 위의 큰 창, 회오리 한가운데의 불빛, 손에 든 등불
	float key = dot(n, normalize(vec3(-.45, .65, .62)));
	float lit = .36 + 1.036 * max(key, 0.0) + .16 * min(key, 0.0);
	vec3 bounce = reflect(-to_eye, n);
	vec2 w = bounce.xy / max(bounce.z, .08) - vec2(-.62, .86);
	float pane = smoothstep(.62, .40, abs(w.x)) * smoothstep(.50, .30, abs(w.y)) * step(0.0, bounce.z);
	pane *= 1.0 - .75 * smoothstep(.05, .02, abs(w.x)); // 창살
	float slant = 1.0 - max(dot(n, to_eye), 0.0);
	float sheen = .05 + .95 * pow(slant, 4.0);
	float gloss = under && !both ? .10 : .62;
	vec3 core = vec3(0.0, .02, -.50) - world;
	core.y *= .55;
	float heat = dot(core, core);
	float inner = max(dot(n, normalize(core)), 0.0);
	float through = max(-dot(n, normalize(core)), 0.0);
	vec3 warm = vec3(1.0, .90, .74);
	float torch = 0.0;
	for (int i = 0; i < min(count, 6); i++) {
		vec3 l = vec3(hands[i].x - aspect * .5, .5 - hands[i].y, .20) - world;
		torch += hands[i].w * (.35 + pow(max(dot(bounce, normalize(l)), 0.0), 8.0)) / (1.0 + dot(l, l) * 30.0);
	}

	float flying = off * smoothstep(.0, .06, abs(world.z) + tiny * .06);
	vec3 light = col * mix(1.0 + (lit - 1.0) * .55, lit, off);
	light += col * warm * (inner * 1.5 + through * .42) * storm * me.w / (1.0 + heat * 2.6);
	light += (pane * (.34 + sheen) * gloss + sheen * gloss * .22) * vec3(.93, .97, 1.0) * flying;
	light += (col * .55 + .10 * gloss) * torch * .62;
	light *= mix(1.0, 1.0 / (1.0 + exp(-(world.z + .95) * 3.0)) * .92 + .10, flying); // 안쪽은 어둠에 잠긴다
	light = mix(light, deep, flying * (1.0 - exp(min(world.z + .15, 0.0) * .55)));

	float wake = me.z;
	vec2 to = vec2(world.x + aspect * .5, .5 - world.y);
	light *= mix(lamp(to, wake, calm, clock) * mix(1.7, 1.0, max(wake, lamp_on)), 1.0, flying * .6);
	ALBEDO = raw(mix(light, ink, smoothstep(.35, 1.0, calm)));
}
