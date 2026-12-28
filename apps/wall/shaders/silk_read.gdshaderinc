// 매듭 사이를 부드럽게 잇는다(B-스플라인, 두 번 읽기)
uniform sampler2D state : filter_linear, repeat_disable;

vec4 knot(float i, float v, float block) {
	float p = v * (cells.y - 1.0);
	float f = fract(p);
	p -= f;
	float g = 1.0 - f;
	float w0 = g * g * g / 6.0;
	float w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
	float w3 = f * f * f / 6.0;
	float w2 = 1.0 - w0 - w1 - w3;
	float x = (i + .5 + block * cells.x) / (cells.x * 3.0);
	float a = (p - .5 + w1 / (w0 + w1)) / cells.y;
	float b = (p + 1.5 + w3 / (w2 + w3)) / cells.y;
	return textureLod(state, vec2(x, a), 0.0) * (w0 + w1) + textureLod(state, vec2(x, b), 0.0) * (w2 + w3);
}
