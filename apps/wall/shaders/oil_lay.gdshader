shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 캔버스: 색(rgb)과 물감의 두께(a). 지난 프레임의 캔버스에서 젖은 물감을 손으로 끌고, 차례가 온 붓질을 그 위에 얹는다
#include "common.gdshaderinc"
#include "photo.gdshaderinc"
#include "oil_common.gdshaderinc"
#include "oil_hand.gdshaderinc"
uniform sampler2D prev : filter_linear, repeat_disable;
uniform sampler2D mark : filter_nearest, repeat_disable;     // 이번 프레임의 차례
uniform sampler2D mark_was : filter_nearest, repeat_disable; // 지난 프레임의 차례
uniform sampler2D ground : filter_linear, repeat_disable;
uniform sampler2D flow0 : filter_linear, repeat_disable;
uniform sampler2D flow1 : filter_linear, repeat_disable;
uniform sampler2D wide0 : filter_linear, repeat_disable;
uniform sampler2D wide1 : filter_linear, repeat_disable;
uniform sampler2D wide_h0 : filter_nearest, repeat_disable;
uniform sampler2D wide_h1 : filter_nearest, repeat_disable;
uniform sampler2D thin0 : filter_linear, repeat_disable;
uniform sampler2D thin1 : filter_linear, repeat_disable;
uniform sampler2D thin_h0 : filter_nearest, repeat_disable;
uniform sampler2D thin_h1 : filter_nearest, repeat_disable;
uniform vec2 dots = vec2(1280.0, 720.0);
uniform float aspect = 1.777;
uniform float goal = 1.0;
uniform float locked = 0.0;
uniform float passing = 0.0; // 다음 그림으로 넘어가는 중
uniform float fresh = 0.0;
uniform float clock = 0.0;

// 젖은 물감을 한 점씩 옮겨 오는 셈. 그래픽카드가 대신 섞게 하면 자리를 256분의 1까지만 재서, 몇십 번 거듭하는 동안
// 줄마다 조금씩 어긋나 가로줄이 생긴다. 그래서 둘레의 점 16개를 읽어 직접 섞는다.
// 이웃 네 점의 밝기를 넘지 않게 해 두어 거듭해도 테두리에 물결이 생기지 않는다
vec4 pull(sampler2D tex, vec2 at) {
	ivec2 last = textureSize(tex, 0) - 1;
	vec2 c = floor(at - .5);
	vec2 f = at - .5 - c;
	mat4 w = mat4(
		vec4(f * (-.5 + f * (1.0 - .5 * f)), 0.0, 0.0),
		vec4(1.0 + f * f * (-2.5 + 1.5 * f), 0.0, 0.0),
		vec4(f * (.5 + f * (2.0 - 1.5 * f)), 0.0, 0.0),
		vec4(f * f * (-.5 + .5 * f), 0.0, 0.0));
	vec4 sum = vec4(0.0);
	vec4 low = vec4(1e6);
	vec4 high = vec4(-1e6);
	for (int y = 0; y < 4; y++) {
		for (int x = 0; x < 4; x++) {
			// 벽 밖에서 끌려 들어오는 물감은 거울처럼 되비친 안쪽이다(같은 점을 늘이면 가로줄 무늬 판이 된다)
			ivec2 q = last - abs(last - abs(ivec2(c) + ivec2(x - 1, y - 1)));
			vec4 t = texelFetch(tex, q, 0);
			sum += t * w[x].x * w[y].y;
			if (x == 1 || x == 2) {
				if (y == 1 || y == 2) {
					low = min(low, t);
					high = max(high, t);
				}
			}
		}
	}
	return clamp(sum, low, high);
}

// 차례는 칸마다 따로 센다. 이웃 칸과 섞어 읽으면 한 칸만 처음으로 돌아갔을 때 0을 거치지 않은 값이 나와,
// 그만큼의 붓질을 건너뛰고 밑의 그림이 얼룩으로 남는다. 그래서 한 칸을 그대로 읽는다
vec4 cell_of(sampler2D tex, vec2 uv) {
	ivec2 size = textureSize(tex, 0);
	return texelFetch(tex, clamp(ivec2(uv * vec2(size)), ivec2(0), size - 1), 0);
}

// 붓질은 제 가운데가 놓인 자리의 차례를 따른다. 그래서 두 그림이 만나는 둘레도 붓질 단위로 맞물린다.
// 손이 이 자리를 더럽혔으면 이 자리의 차례도 함께 본다(가운데가 멀쩡한 붓질도 더러워진 끝은 다시 긋는다).
// 처음 댄 데서 끝으로 그어지며, 한 점에는 차례가 온 바로 그 프레임에 한 번만 얹힌다
vec4 stroke(vec4 under, sampler2D tone, sampler2D shape, sampler2D flow, vec2 p, vec3 here, float side, float from, float keep) {
	// 넘어갈 때 이미 다음 그림으로 돌아선 자리에는 앞 그림의 붓질을 더 얹지 않는다. 얹으면 다시 덮을 차례가 오지 않는다
	if (passing > .5 && abs(side - goal) > .5 && abs(here.z - side) > .5) return under;
	vec2 uv = p / vec2(aspect, 1.0);
	vec4 h = texelFetch(shape, ivec2(uv * vec2(textureSize(shape, 0))), 0);
	if (h.a < .5) return under;
	vec2 mid = p + h.yz;
	vec4 now = cell_of(mark, mid / vec2(aspect, 1.0));
	if (abs(now.r - side) > .5) return under;
	float upto = min(now.g, here.x);
	float was = fresh > .5 ? -1.0 : min(cell_of(mark_was, mid / vec2(aspect, 1.0)).g, here.y);
	float turn = from + .02 + .78 * smoothstep(.10, .90, vn(mid * vec2(57.3, 63.9) + side * 31.0));
	if (upto < turn || was > turn + .20) return under;
	vec2 two = textureLod(flow, mid / vec2(aspect, 1.0), 0.0).xy;
	float a = .5 * atan(two.y, two.x);
	vec2 d = vec2(cos(a), sin(a));
	d *= d.x * .825 - d.y * .565 < 0.0 ? -1.0 : 1.0;
	float t = clamp(.5 - dot(h.yz, d) / (from < .5 ? .20 : .075), 0.0, 1.0);
	// 붓끝은 털마다 조금씩 앞서거니 뒤서거니 한다
	float when = turn + (t * .85 + .15 * vn(vec2(dot(h.yz, vec2(-d.y, d.x)) * 260.0, mid.x * 91.0))) * .195;
	if (upto < when || was >= when) return under;
	vec4 c = textureLod(tone, uv, 0.0);
	// 다시 얹는 물감은 갤 때마다 조금씩 다르다
	float mixed = 1.0 + .17 * (vn(mid * 41.0 + clock * .31) - .5);
	// 두껍게 쌓인 자리에 그으면 그 높이가 비쳐 보인다. 파인 듯 꺼지지는 않는다
	return vec4(c.rgb / max(c.a, .02) * mixed, max(min(h.x, 2.2) + under.a * keep, under.a * .66));
}

void fragment() {
	vec2 p = UV * vec2(aspect, 1.0);
	vec4 c;
	if (fresh > .5) {
		float weave = textureLod(ground, UV, 0.0).x;
		float side = 1.0 - goal;
		vec3 wash = subject(UV, side, level(side, .05)) * .82 + vec3(.075, .055, .035);
		c = vec4(wash * (.86 + .14 * weave), .16 * weave);
	} else {
		vec2 drag = vec2(0.0);
		float rip = 0.0;   // 아래층(다음 그림)의 물감이 찢겨 드러나는 정도
		float dig = 0.0;   // 털이 판 골
		float rib = 0.0;
		float bank = 0.0;  // 옆으로 밀려난 둑
		float pile = 0.0;  // 둑의 높이
		for (int i = 0; i < count; i++) {
			Blade b = blade(i, p);
			float side = abs(b.u);
			if (side > 1.7 || b.press < .01 || b.l > b.len * 3.0 || b.l < -b.len - b.fade) continue;
			float hair = .46 * vn(vec2(b.u * 5.0, b.path * 1.6)) + .32 * vn(vec2(b.u * 15.0, b.path * 3.4 + 5.0)) + .22 * vn(vec2(b.u * 39.0, b.path * 6.4 + 9.0));
			// 센 털은 날의 끝까지 닿고 약한 털은 가장자리에서 먼저 뜬다
			float reach = 1.0 + (hair - .5) * .80;
			// 앞은 손바닥처럼 둥글고 털마다 닿는 데가 다르다
			float front = sqrt(max(1.0 - side * side * .72, 0.0)) * 1.15 - .75 + 1.1 * hair;
			float foot = b.press * smoothstep(reach + .10, reach - .10, side) * smoothstep(.16, -.16, b.l / b.len - front);
			float hold = smoothstep(-b.len - b.fade, -b.len * .5, b.l);
			drag += pushes[i].zw * mix(.30, .985, smoothstep(.26, .70, hair)) * foot * hold;
			float under = foot * smoothstep(-b.len * 1.6, -b.len * .4, b.l);
			float gash = smoothstep(.53, .66, .56 * vn(vec2(b.u * 6.0 + 31.0, b.path * 2.4)) + .44 * vn(vec2(b.u * 21.0 + 3.0, b.path * 6.0)));
			rip = max(rip, under * gash * smoothstep(b.len * .6, -b.len * .2, b.l) * (1.0 - exp(-b.go * 30.0)));
			float cut = under * (1.0 - exp(-b.go * 46.0));
			if (cut > dig) { dig = cut; rib = hair; }
			// 옆으로 밀려난 물감은 고르지 않은 둑이 되고, 앞에도 조금 쌓인다
			float lump = vn(vec2(b.path * 23.0, b.u * 2.0 + 70.0)) * .6 + vn(vec2(b.path * 61.0, b.u * 9.0)) * .4;
			float along = vn(vec2(b.path * 9.0, sign(b.u) * 20.0));
			float brim = exp(-pow((side - 1.02 - .16 * along) / mix(.045, .10, lump), 2.0)) * smoothstep(b.len, -b.len * .3, b.l) * smoothstep(-b.len - b.fade, -b.len, b.l) * (1.0 - exp(-b.go * 40.0));
			float nose = exp(-pow((b.l / b.len - front - .22) / .24, 2.0)) * smoothstep(1.10, .80, side) * (1.0 - exp(-b.go * 46.0));
			float add = b.press * max(brim, nose);
			if (add > bank) { bank = add; pile = brim > nose ? .35 + 1.75 * along * lump * 2.0 : .5 + 1.1 * hair + .4 * lump; }
			drag += pushes[i].zw * .35 * b.press * brim * lump;
		}
		float far = length(drag);
		if (far > 1e-6) {
			drag *= min(1.0, .16 / far);
			c = pull(prev, (UV - drag / vec2(aspect, 1.0)) * dots);
		} else {
			c = texelFetch(prev, ivec2(UV * dots), 0);
		}
		if (rip > .001) {
			float to = locked < .5 ? goal : 1.0 - goal;
			c.rgb = mix(c.rgb, subject(UV, to, level(to, .014)) * (.84 + .34 * rib), rip * .92);
		}
		c.a = mix(c.a, .06 + 1.20 * rib, dig);
		c.a = mix(c.a, max(c.a, min(pile, 2.0)), bank);
	}
	vec4 own = cell_of(mark, UV);
	vec3 here = vec3(own.g, cell_of(mark_was, UV).g, own.r);
	c = stroke(c, wide0, wide_h0, flow0, p, here, 0.0, 0.0, .30);
	c = stroke(c, wide1, wide_h1, flow1, p, here, 1.0, 0.0, .30);
	c = stroke(c, thin0, thin_h0, flow0, p, here, 0.0, 1.0, .55);
	c = stroke(c, thin1, thin_h1, flow1, p, here, 1.0, 1.0, .55);
	COLOR = c;
}
