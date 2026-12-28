shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 벽의 자리마다 적어 두는 것: r = 어느 그림을 그리나(0·1), g = 어디까지 그렸나(0~1 넓은 붓, 1~2 가는 붓),
// b = 밀린 물감이 젖은 채로 남을 시간(초), a = 사람이 가까운 정도
#include "common.gdshaderinc"
#include "sample.gdshaderinc"
#include "oil_hand.gdshaderinc"
uniform sampler2D prev : filter_nearest, repeat_disable;
uniform vec4 people[8];
uniform int crowd = 0;
uniform vec3 front;
uniform float goal = 1.0;
uniform float locked = 0.0;
uniform float hush = 0.0;
uniform float calm = 0.0;
uniform float fresh = 0.0;
uniform float aspect = 1.777;
uniform float clock = 0.0;
uniform float dt = 0.016;

const float AGAIN = 17.0;  // 아무도 만지지 않아도 이만큼마다 한 번씩 붓질을 새로 얹는다(초)

void fragment() {
	vec2 p = UV * vec2(aspect, 1.0);
	vec4 s = textureLod(prev, UV, 0.0);
	float base = 1.0 - goal;
	float rough = cloud(p * 2.3 + 40.0);

	float near = 0.0;
	for (int i = 0; i < crowd; i++) {
		float d = p.x - people[i].x;
		float reach = mix(.30, .85, people[i].y);
		near = max(near, people[i].y * exp(-d * d / (reach * reach)));
	}
	near = max(smoothstep(.18, .62, near + (rough - .5) * .45), smoothstep(0.0, .4, calm));
	if (fresh > .5) {
		COLOR = vec4(base, near > .5 ? 2.0 : 1.0, 0.0, near);
	} else {
		s.a += (near - s.a) * (1.0 - exp(-dt * (near > s.a ? 2.4 : .40)));

		// 손이 지나간 자리와 그 둘레는 다시 그린다
		float swept = 0.0;
		for (int i = 0; i < count; i++) {
			Blade b = blade(i, p);
			swept = max(swept, b.press * smoothstep(1.55, 1.40, length(vec2(b.u, b.l / b.len * .62))));
		}
		if (swept > .3) {
			s.b = 1.0 + 1.1 * rough;
			s.g = 0.0;
			if (locked < .5) s.r = goal;
		}

		if (front.z >= 0.0) {
			// 넘어갈 때는 고리 모양으로 번지며 다음 그림의 붓질이 얹힌다
			float far = length(p - front.xy) + (rough - .5) * .30;
			if (far < front.z && abs(s.r - goal) > .5) {
				s.r = goal;
				s.g = 0.0;
				s.b = 0.0;
			}
		} else if (abs(s.r - base) > .5 && max(hush, calm * 2.0) > .12 + .70 * rough) {
			// 조금 만지다 만 자리는 지금 사진으로 다시 덮는다
			s.r = base;
			s.g = 0.0;
			s.b = 0.0;
		}

		s.b = max(0.0, s.b - dt * (1.0 + 3.0 * hush + 6.0 * calm));
		if (s.b <= 0.0) {
			float want = s.a > .5 ? 2.0 : 1.0;
			float quick = 1.0 + .8 * hush + 4.0 * calm;
			float beat = fract(clock / AGAIN + cloud(p * 1.1 + 9.0) * 2.0);
			if (s.g < want) s.g = min(want, s.g + dt * quick * (s.g < 1.0 ? 1.05 : .80));
			else if (s.g > 1.5 && s.a < .25) s.g = 0.0;
			else if (beat < dt * 1.5 / AGAIN && calm < .05) s.g = want - 1.0;
		}
		COLOR = s;
	}
}
