shader_type canvas_item;
render_mode unshaded, blend_mix, skip_vertex_transform;
// 붓질 하나하나. 넓은 붓으로 밑칠을 하고, 가는 붓은 사진이 자잘한 자리에만 댄다. 붓은 사진의 결을 따라 휘며 간다.
// what 0이면 색을, 1이면 (물감의 두께, 붓질 가운데까지의 거리 x y)를 적는다. 알파는 물감이 덮은 정도
#include "common.gdshaderinc"
#include "photo.gdshaderinc"
#include "oil_common.gdshaderinc"
uniform sampler2D flow : filter_linear, repeat_disable;
uniform float side = 0.0;
uniform float what = 0.0;
uniform float aspect = 1.777;
uniform vec2 dots = vec2(1280.0, 720.0);
uniform vec4 gap = vec4(.040, .023, .0125, .0070); // 층마다 붓질 사이

const int JOINTS = 8;      // 붓질 하나의 마디. oil.gd의 JOINTS와 같아야 한다

varying flat vec4 seed;
varying flat vec3 tone;    // 이 붓질의 물감
varying flat vec2 size;    // 폭의 절반, 길이
varying flat vec3 heart;   // 붓질의 가운데 x y, 물감을 묻힌 정도
varying vec2 here_;        // 벽에서의 자리
varying vec3 local;        // 지나가는 자리의 사진 색
varying vec2 at;           // x = 붓 너비(-1~1), y = 붓 길이(0~1)

vec2 heading(vec2 p, vec2 was) {
	vec2 two = textureLod(flow, p / vec2(aspect, 1.0), 0.0).xy;
	float a = .5 * atan(two.y, two.x);
	vec2 d = vec2(cos(a), sin(a));
	return dot(d, was) < 0.0 ? -d : d;
}

void vertex() {
	vec2 cell = INSTANCE_CUSTOM.xy;  // 몇 번째 칸의 붓질인가. 얹는 차례는 oil.gd가 섞어 둔다
	float layer = INSTANCE_CUSTOM.z;
	vec2 key = cell + vec2(layer * 137.0 + side * 61.0, layer * 59.0);
	seed = vec4(hash(key), hash(key + 311.7), hash(key + 623.1), hash(key + 941.9));
	vec4 more = vec4(hash(key + 1213.3), hash(key + 1531.7), hash(key + 1831.1), hash(key + 2131.9));
	float g = gap[int(layer + .5)];
	vec2 mid = (cell - .5 + (seed.xy - .5) * 1.1) * g;
	vec2 uv = mid / vec2(aspect, 1.0);
	vec4 grain = textureLod(flow, uv, 0.0);

	float half_ = g * mix(.62, 1.02, seed.z);
	float long_ = g * mix(4.2, 8.6, seed.w) * (layer < .5 ? .9 : 1.0) * mix(.72, 1.15, grain.z);
	size = vec2(half_, long_);
	heart = vec3(mid, hash(key + 2713.9));

	float lod = level(side, half_ * 1.3);
	vec3 here = subject(uv, side, lod);
	// 가는 붓은 넓은 붓이 놓친 것이 있는 자리에만
	float need = length(subject(uv, side, max(lod - 1.0, 0.0)) - subject(uv, side, lod + 1.6)) + grain.w * .35;
	float least = layer < .5 ? -1.0 : layer < 1.5 ? .008 : layer < 2.5 ? .017 : .030;
	bool gone = need < least * mix(.55, 1.45, more.y);

	vec2 d = heading(mid, vec2(cos(-.6), sin(-.6)) * (more.z < .22 ? -1.0 : 1.0));
	int joint = int(VERTEX.y + .5);
	int from = JOINTS / 2;
	float s = joint >= from ? 1.0 : -1.0;
	// 결이 없는 자리에서는 손목이 조금씩 달리 꺾인다
	float tilt = (hash(key + 3001.1) - .5) * mix(.95, .16, grain.z);
	mat2 bend = mat2(vec2(cos(tilt), sin(tilt)), vec2(-sin(tilt), cos(tilt)));
	d = bend * d;
	vec2 pos = mid;
	vec2 way = d * s;
	for (int i = 0; i < abs(joint - from); i++) {
		pos += way * long_ / float(JOINTS);
		way = bend * heading(pos, transpose(bend) * way);
	}
	way *= s;
	at = vec2(VERTEX.x * 1.22, float(joint) / float(JOINTS));
	pos += vec2(-way.y, way.x) * half_ * at.x;

	here_ = pos;
	local = subject(pos / vec2(aspect, 1.0), side, lod);
	// 팔레트에서 갠 물감은 조금씩 다르다
	float free = 1.0 - layer * .24;
	float light = 1.0 + (more.w - .5) * .26 * free;
	vec3 warm = mix(vec3(1.09, 1.0, .89), vec3(.92, .99, 1.10), smoothstep(.1, .9, hash(key + 2411.3)));
	tone = here * light * mix(vec3(1.0), warm, free);
	tone = max(mix(vec3(luma(tone)), tone, 1.0 + .22 * free), 0.0) + (more.w - .4) * .016 * free;
	VERTEX = gone ? vec2(-4000.0) : pos * dots.y;
}

void fragment() {
	float u = at.x;
	float t = at.y;
	float id = seed.x * 91.0 + seed.y * 37.0;
	float ratio = size.y / size.x;          // 붓질이 폭의 몇 배로 긴가
	float run = t * ratio;
	// 붓털: 굵은 다발과 잔털. 길게 이어지고 옆으로는 자주 바뀐다
	float tuft = vn(vec2(u * 4.5 + id, run * .16 + id));
	float hair = vn(vec2(u * 12.0 - id, run * .30 + 3.0));
	float fine = vn(vec2(u * 27.0 + id, run * .8 + 7.0));
	float comb = .46 * tuft + .34 * hair + .20 * fine;

	// 붓 자국의 둘레: 옆은 살짝 울퉁불퉁하고, 끝은 물감이 떨어져 털마다 다른 데서 끊긴다
	float wob = (vn(vec2(run * .9 + id, sign(u) * 5.0)) - .5) * .20 + (vn(vec2(run * 3.0 - id, sign(u) * 9.0)) - .5) * .09;
	float rim = 1.0 + wob - abs(u);
	float head = run - (1.0 - sqrt(max(1.0 - u * u * .8, 0.0))) * .8 - .10 * hair;
	float tail = (1.0 + (comb - .62) * .62 - t) * ratio * .55;
	float body = min(min(rim, head), tail);
	float cover = clamp(body / max(fwidth(body), 1e-4) + .5, 0.0, 1.0);
	// 물감이 마르면 성긴 털 사이로 밑그림이 비친다
	float thirst = smoothstep(.52, 1.0, t) * mix(.35, 1.0, seed.w);
	float bare = thirst * .56;
	cover *= smoothstep(bare - .10, bare + .05, comb);

	if (what < .5) {
		vec3 c = mix(tone, local, .34);
		c *= 1.0 + (hair - .5) * .16 + (tuft - .5) * .12;
		COLOR = vec4(max(c, 0.0), cover);
	} else {
		float bank = exp(-pow((abs(u) - .84 - wob) / .13, 2.0));             // 옆으로 밀려 솟은 둑
		float blob = exp(-pow((run - .55) / .55, 2.0));                       // 붓을 처음 댄 자리에 뭉친 물감
		float lift = exp(-pow((t - .90) / .07, 2.0)) * (1.0 - thirst * .6);   // 붓을 뗀 자리에 끌려 선 물감
		float rib = .60 * tuft + .29 * hair + .11 * fine - .5;
		float load = mix(.45, 1.25, heart.z);
		float high = .36 + .74 * rib * mix(.35, 1.0, seed.w) + .40 * bank * load + .40 * blob * load * (1.0 - .4 * abs(u)) + .26 * lift * comb;
		high *= (1.0 - .55 * thirst) * mix(.8, 1.15, heart.z);
		// 가운데까지의 거리는 섞이면 엉뚱한 자리를 가리킨다. 그래서 여기만은 반만 덮는 점이 없게 한다
		COLOR = vec4(max(high, .02) * pow(size.x / .03, .72), heart.xy - here_, step(.5, cover));
	}
}
