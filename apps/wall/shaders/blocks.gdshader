shader_type spatial;
render_mode unshaded, cull_back, shadows_disabled, ambient_light_disabled;
// 나무 조각을 그린다. 쉴 때는 틈이 없어 한 장의 사진이고, 솟거나 구르면 깎인 모서리와 나무 옆면이 드러난다.
// 옆면에는 다음 사진이 나무에 배어 있고, 그 면이 앞으로 돌아오면서 온전한 사진이 된다.
// 점마다 VERTEX 귀퉁이(±1), NORMAL 속한 면, UV2 몇 번째 조각
#include "common.gdshaderinc"
#include "raw.gdshaderinc"
#include "photo.gdshaderinc"
#include "blocks_common.gdshaderinc"
uniform sampler2D heave : filter_nearest, repeat_disable;
uniform sampler2D turn : filter_nearest, repeat_disable;
uniform sampler2D shade : filter_linear, repeat_disable;
uniform vec4 hands[16];
uniform int count = 0;
uniform float eye = 2.0;
uniform float goal = 1.0;
uniform float calm = 0.0;
uniform float clock = 0.0;

varying vec3 local;     // 굴리기 전 조각 안의 자리
varying vec3 axis;      // 굴리기 전 면의 방향(깎인 모서리에서는 두 면 사이)
varying vec3 world;
varying vec3 turned;    // 지금 향한 쪽
varying flat vec4 me;   // 앞에 온 사진, 굴러간 정도, 느슨함, 깨어난 정도
varying flat vec4 spot; // 몇 번째 조각, 제비 둘

float tall(ivec2 c) {
	c = clamp(c, ivec2(0), ivec2(cells) - 1);
	return texelFetch(heave, c, 0).r + lift(texelFetch(turn, c, 0).b, odd(c));
}

void vertex() {
	ivec2 c = ivec2(UV2 + .5);
	vec3 s = sign(VERTEX);
	vec3 n = round(NORMAL);
	vec4 a = texelFetch(heave, c, 0);
	vec4 r = texelFetch(turn, c, 0);
	vec3 lot = lots(c, 1u);
	float ease = 1.0 - smoothstep(.10, .80, calm);
	float loose = a.b * ease;
	float size = pitch.y;
	bool level = r.g < 1.5;
	vec3 h = vec3(pitch, level ? pitch.x : pitch.y) * .5;
	vec3 o = s * (h - size * .062 * smoothstep(0.0, 1.0, loose) * (1.0 - abs(n)));
	local = o;
	axis = n;

	float angle = spun(r.b) * 1.5707963 * (mod(r.g, 2.0) < .5 ? 1.0 : -1.0);
	float cs = cos(angle);
	float sn = sin(angle);
	o *= 1.0 - .06 * sin(3.14159 * r.b);
	if (level) {
		o.xz = vec2(o.x * cs + o.z * sn, o.z * cs - o.x * sn);
		n.xz = vec2(n.x * cs + n.z * sn, n.z * cs - n.x * sn);
	} else {
		o.yz = vec2(o.y * cs + o.z * sn, o.z * cs - o.y * sn);
		n.yz = vec2(n.y * cs + n.z * sn, n.z * cs - n.y * sn);
	}
	// 물결의 비탈에 선 조각은 비탈을 따라 기운다
	float z = a.r * ease;
	vec2 slope = vec2(texelFetch(heave, min(c + ivec2(1, 0), ivec2(cells) - 1), 0).r - texelFetch(heave, max(c - ivec2(1, 0), ivec2(0)), 0).r,
		texelFetch(heave, max(c - ivec2(0, 1), ivec2(0)), 0).r - texelFetch(heave, min(c + ivec2(0, 1), ivec2(cells) - 1), 0).r) / (2.0 * pitch);
	vec2 lean = clamp(slope * .50, -.40, .40) * smoothstep(.10, .9, abs(z) / size) * ease;
	vec3 w = normalize(vec3(-lean, 1.0));
	vec3 u = normalize(vec3(1.0, 0.0, 0.0) - w * w.x);
	mat3 tilt = mat3(u, cross(w, u), w);
	o = tilt * o;
	turned = tilt * n;

	// 귀퉁이 자리로 셈해야 쉴 때 이웃과 틈이 없다
	vec2 corner = (vec2(c) + vec2(.5 + .5 * s.x, .5 - .5 * s.y)) * pitch;
	world = vec3(corner.x - aspect * .5, .5 - corner.y, 0.0) + vec3(o.xy - s.xy * h.xy, o.z - h.z + z + lift(r.b, odd(c)));
	VERTEX = world;
	me = vec4(r.r, r.b, loose, a.a);
	spot = vec4(vec2(c), lot.xy);
}

float fuzz(vec2 p) {
	vec2 i = floor(p);
	vec2 f = p - i;
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void fragment() {
	ivec2 c = ivec2(spot.xy + .5);
	float size = pitch.y;
	vec2 full = vec2(aspect, 1.0);
	vec2 to = vec2(world.x + aspect * .5, .5 - world.y);
	vec3 ink = photo(to / full, 1.0 - goal, 0.0);

	// 면에 붙은 그림. 앞면은 지금 사진, 옆면은 다음 사진
	vec3 way = abs(axis);
	bool top = way.z >= max(way.x, way.y);
	vec2 on = top ? local.xy : (way.x > way.y ? vec2(axis.x < 0.0 ? local.z : -local.z, local.y) : vec2(local.x, axis.y < 0.0 ? local.z : -local.z));
	vec2 uv = (home(c) + vec2(on.x, -on.y)) / full;
	vec3 pic = photo(uv, top ? me.x : 1.0 - me.x, top ? 0.0 : .5);

	// 나무. 조각마다 결의 방향과 빛깔이 조금씩 다르다
	vec3 q = local / size + vec3(spot.zw * 37.0, spot.w * 11.0);
	vec2 along = spot.z > .5 ? vec2(q.x + q.z * .6, q.y - q.z * .4) : vec2(q.y + q.z * .6, q.x - q.z * .4);
	float grain = fuzz(along * vec2(1.6, 11.0)) * .55 + fuzz(along * vec2(4.0, 34.0)) * .45;
	vec3 wood = mix(vec3(.60, .43, .27), vec3(.90, .73, .52), grain) * (.88 + .20 * spot.w);

	float spin = spun(me.y);
	float shown = top ? 1.0 : smoothstep(.30, .95, spin);
	vec3 side = wood * mix(vec3(1.0), pic * 1.55 + .10, .72);
	vec3 col = mix(side, pic, shown);
	float flatness = smoothstep(.90, .985, max(way.x, max(way.y, way.z)));
	col = mix(mix(pic, wood * 1.06, smoothstep(.12, .55, me.z)), col, flatness); // 살짝 들뜬 조각의 모서리는 아직 사진이다

	// 볕은 왼쪽 위에서. 평평한 앞면은 사진 밝기 그대로가 되게 맞춘다
	vec3 n = normalize(turned);
	float lam = max(dot(n, SUN), 0.0) / SUN.z;
	vec2 g = clamp(to / pitch - vec2(c), .05, .95);
	vec4 dark = texture(shade, (vec2(c) + g) / cells);
	float up = smoothstep(.35, .92, n.z);
	ivec2 beside = c + (abs(n.x) > abs(n.y) ? ivec2(int(sign(n.x)), 0) : ivec2(0, -int(sign(n.y))));
	float over = clamp((world.z - tall(beside)) / size, 0.0, 1.0);
	float sun = lam * mix(smoothstep(0.0, .55, over), dark.r, up);
	float sky = mix(.22 + .60 * over, dark.g, up);
	vec3 light = vec3(1.04, 1.0, .945) * .58 * sun + vec3(.9448, 1.0, 1.0760) * .42 * sky;
	light = mix(vec3(1.0), light, smoothstep(0.0, .35, max(me.z, 1.0 - dark.r * dark.g)));

	// 니스를 얇게 바른 앞면의 윤기와 손 언저리의 불빛
	vec3 look = normalize(vec3(0.0, 0.0, eye) - world);
	vec3 bounce = reflect(-look, n);
	float gloss = me.z * mix(.35, 1.0, shown);
	float spec = pow(max(dot(bounce, SUN), 0.0), 22.0) * .55 * sun + pow(max(dot(bounce, normalize(vec3(.35, .75, .55))), 0.0), 7.0) * .10;
	float torch = 0.0;
	for (int i = 0; i < min(count, 6); i++) {
		vec3 l = vec3(hands[i].x - aspect * .5, .5 - hands[i].y, size * 5.5) - world;
		torch += hands[i].w * (.30 + .70 * max(dot(n, normalize(l)), 0.0) + pow(max(dot(bounce, normalize(l)), 0.0), 10.0)) / (1.0 + dot(l, l) * 42.0);
	}
	vec3 lit = col * light;
	lit += spec * gloss * vec3(1.0, .96, .88);
	lit += (col * .55 + .05 * gloss) * vec3(1.0, .93, .80) * torch * .55 * me.z;
	lit *= lamp(to, me.w, calm, clock) * mix(1.7, 1.0, max(me.w, lamp_on));
	ALBEDO = raw(mix(lit, ink, smoothstep(.35, 1.0, calm)));
}
