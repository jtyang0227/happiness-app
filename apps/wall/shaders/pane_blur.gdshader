shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 김 너머로 보이는 사진 — 왼쪽은 크게, 오른쪽은 조금 흐린 것. 불빛은 카메라 초점이 나간 것처럼 둥글게 번진다
#include "common.gdshaderinc"
#include "photo.gdshaderinc"

uniform float side = 0.0;
uniform float aspect = 1.777;
uniform float high = 540.0;

void fragment() {
	float small = step(.5, UV.x);
	vec2 uv = vec2(fract(UV.x * 2.0), UV.y);
	float r = mix(.050, .013, small);
	float spin = hash(floor(UV * vec2(high * aspect * 2.0, high))) * 6.283;
	vec3 sum = vec3(0.0);
	float w = 0.0;
	float lod = mix(3.2, 1.2, small);
	for (int i = 0; i < 96; i++) {
		float q = sqrt((float(i) + .5) / 96.0);
		float a = float(i) * 2.39996 + spin * .35;
		vec2 at = uv + vec2(cos(a) / aspect, sin(a)) * q * r;
		at = 1.0 - abs(1.0 - abs(at));
		vec3 c = photo(at, side, lod);
		float l = max(c.r, max(c.g, c.b));
		float k = 1.0 + 9.0 * l * l * l * l;
		sum += c * k;
		w += k;
	}
	COLOR = vec4(sum / w, 1.0);
}
