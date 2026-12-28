shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 번지는 빛 — 4분의 1 크기에서 가로로 한 번, 세로로 한 번 흐린다. 첫 번째는 알파(윤기의 세기)만큼만 덜어 온다
uniform sampler2D from : filter_linear, repeat_disable;
uniform vec2 way = vec2(1.0, 0.0);
uniform float first = 0.0;
uniform float bright = 0.0; // 1이면 알파 대신 밝기로 고른다. 겹쳐 그려서 알파에 윤기를 적지 못하는 작품(현)

vec3 pick(vec2 uv) {
	vec4 c = textureLod(from, uv, 0.0);
	float shine = mix(c.a, max(c.r, max(c.g, c.b)) - .72, bright);
	return mix(c.rgb, c.rgb * smoothstep(.05, .45, shine), first);
}

void fragment() {
	vec2 s = way * fwidth(UV); // 이 장의 한 점. 그림 없는 네모라 TEXTURE_PIXEL_SIZE는 맞지 않는다
	vec3 sum = pick(UV) * .13;
	float w = .13;
	for (int i = 1; i <= 9; i++) {
		float d = float(i);
		float g = .13 * exp(-d * d / 34.0);
		sum += (pick(UV + s * d) + pick(UV - s * d)) * g;
		w += g * 2.0;
	}
	COLOR = vec4(sum / w, 1.0);
}
