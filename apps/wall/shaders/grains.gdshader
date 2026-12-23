shader_type canvas_item;
render_mode unshaded, blend_premul_alpha;
// 떠 있는 알갱이. 빠르면 움직이는 방향으로 길어진다
#include "common.gdshaderinc"
#include "photo.gdshaderinc"

uniform sampler2D motion : filter_nearest, repeat_disable;
uniform sampler2D life : filter_nearest, repeat_disable;
uniform vec2 grid;
uniform vec2 size; // 화면 크기(px)
uniform float aspect = 1.777;
uniform float calm = 0.0;
uniform float gain = 1.0;
uniform float clock = 0.0;
uniform float fx_bloom = 1.0;
uniform float fx_edge = 1.0;
varying vec4 tint;
varying vec2 corner;
varying float halo; // 알갱이 둘레로 번지는 빛. 밝은 것 몇 개에만 준다

void vertex() {
	vec4 m = textureLod(motion, UV, 0.0);
	vec4 l = textureLod(life, UV, 0.0);
	float h = hash(floor(UV * grid));
	float h2 = hash(floor(UV * grid) + 91.0);
	float gone = smoothstep(.0022, .0115, length(m.xy));
	float speed = length(m.zw);
	float far = smoothstep(.02, .16, length(m.xy));
	float cell = 1.0 / grid.y;
	float radius = cell * mix(.62, mix(.26, .80, h * h * h), far) * gone;
	radius = max(radius, .75 / size.y * step(.001, gone));
	vec2 dir = speed > .02 ? m.zw / speed : vec2(1.0, 0.0);
	float stretch = 1.0 + min(speed * 2.0, 3.5) * far;
	halo = fx_bloom * far * (1.0 - calm) * smoothstep(.80, .97, h2);
	float room = 1.0 + 4.0 * halo;
	corner = VERTEX.xy * room;
	vec2 at = vec2(UV.x * aspect, UV.y) + m.xy;
	at += (dir * corner.x * stretch + vec2(-dir.y, dir.x) * corner.y) * radius;
	vec2 seat = vec2(at.x / aspect, at.y);
	VERTEX = gone > .001 ? at * size.y : vec2(-9999.0);

	vec3 col = photo(UV, clamp(l.r, 0.0, 1.0), 2.0);
	float asleep = (1.0 - l.b) * (1.0 - calm);
	float light = lamp(vec2(UV.x * aspect, UV.y), l.b, calm, clock);
	float spark = pow(h2, 14.0);
	light *= 1.0 + l.a * .45 + spark * 1.4 * far + asleep * (.5 + spark);
	light *= edge(seat, calm, fx_edge);
	float cover = mix(.95, .80, far);
	tint = vec4(min(col * light, vec3(1.0)) * mix(1.0, .9, far) * gain, cover);
}

void fragment() {
	float d = dot(corner, corner);
	float a = 1.0 - smoothstep(.45, 1.0, d);
	float glow = halo * .34 * exp(-d * .22) * (1.0 - smoothstep(9.0, 24.0, d));
	COLOR = vec4(tint.rgb * (a + glow * (1.0 - a)), tint.a * a);
}
