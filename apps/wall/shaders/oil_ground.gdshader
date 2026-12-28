shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 캔버스의 올. x = 올의 높이, y = 그 자리의 실 굵기. 한 번만 그린다
#include "common.gdshaderinc"
#include "sample.gdshaderinc"
uniform float aspect = 1.777;
const float THREADS = 300.0; // 벽 높이만큼에 놓인 실

void fragment() {
	vec2 p = UV * vec2(aspect, 1.0);
	p += .0009 * vec2(grain_noise(p * vec2(9.0, 60.0)) - .5, grain_noise(p * vec2(60.0, 9.0) + 40.0) - .5) * 2.0;
	vec2 q = p * THREADS;
	vec2 cell = floor(q);
	vec2 f = fract(q) - .5;
	vec2 thick = vec2(hash(vec2(cell.x, 3.0)), hash(vec2(7.0, cell.y)));
	thick = .36 + .13 * thick;
	float over = mod(cell.x + cell.y, 2.0) * 2.0 - 1.0; // 씨줄과 날줄이 번갈아 위로 온다
	float warp = sqrt(max(1.0 - pow(f.x / thick.x, 2.0), 0.0)) * (.62 + .38 * over * cos(f.y * 3.1416));
	float weft = sqrt(max(1.0 - pow(f.y / thick.y, 2.0), 0.0)) * (.62 - .38 * over * cos(f.x * 3.1416));
	COLOR = vec4(max(warp, weft), thick.x, 0.0, 1.0);
}
