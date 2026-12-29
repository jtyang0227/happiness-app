shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 솟은 조각이 드리우는 그림자(r)와 높은 이웃 옆의 그늘(g). 조각마다 앞면이 있는 높이에서 잰다
#include "blocks_common.gdshaderinc"
uniform sampler2D heave : filter_nearest, repeat_disable;
uniform sampler2D turn : filter_nearest, repeat_disable;

float tall(ivec2 c) {
	if (c.x < 0 || c.y < 0 || c.x >= int(cells.x) || c.y >= int(cells.y)) return -9.0;
	return texelFetch(heave, c, 0).r + lift(texelFetch(turn, c, 0).b, odd(c));
}

void fragment() {
	vec2 g = UV * cells;
	ivec2 c = ivec2(g);
	vec2 q = g * pitch;
	float a = pitch.y;
	float top = tall(c);
	vec2 fall = vec2(-SUN.x, SUN.y) / SUN.z; // 높이 1마다 그림자가 밀리는 만큼(아래가 +y)
	float dark = 0.0;
	for (int y = -3; y <= 1; y++) {
		for (int x = -3; x <= 1; x++) {
			float up = tall(c + ivec2(x, y)) - top;
			if (up < a * .03) continue;
			vec2 to = fall * up;
			vec2 p = q - home(c + ivec2(x, y));
			float t = clamp(dot(p, to) / dot(to, to), 0.0, 1.0);
			vec2 e = abs(p - to * t) - pitch * .5;
			float soft = a * .05 + up * t * .34;
			float d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0);
			dark = max(dark, (1.0 - smoothstep(-soft * .6, soft, d)) * smoothstep(a * .03, a * .22, up));
		}
	}
	vec2 f = fract(g) * pitch;
	vec4 up = max(vec4(tall(c - ivec2(1, 0)), tall(c + ivec2(1, 0)), tall(c - ivec2(0, 1)), tall(c + ivec2(0, 1))) - top, 0.0);
	vec4 off = vec4(f.x, pitch.x - f.x, f.y, pitch.y - f.y);
	vec4 ao = 1.0 - .52 * up / (up + 1.15 * off + a * .10);
	COLOR = vec4(1.0 - dark, ao.x * ao.y * ao.z * ao.w, 0.0, 1.0);
}
