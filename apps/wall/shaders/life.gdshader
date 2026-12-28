shader_type canvas_item;
render_mode unshaded, blend_disabled;
// r = 어느 사진의 알갱이인가(0 첫 칸, 1 둘째 칸), g = 떠 있는 정도, b = 깨어난 정도, a = 밝아진 정도
#include "common.gdshaderinc"

uniform sampler2D prev : filter_nearest, repeat_disable;
uniform sampler2D motion : filter_nearest, repeat_disable;
uniform vec4 hands[16];
uniform vec4 pushes[16];
uniform int count = 0;
uniform vec4 people[8];  // x 자리, y 가까움(0~1)
uniform int crowd = 0;
uniform vec4 front;
uniform float goal = 1.0;
uniform float locked = 0.0; // 사진이 막 바뀐 뒤 잠깐은 손을 대도 다음으로 넘어가지 않는다
uniform float aspect = 1.777;
uniform float dt = 0.016;
uniform float hush = 0.0;   // 손이 멎은 지 얼마나 됐나
uniform float calm = 0.0;

void fragment() {
	vec4 s = texture(prev, UV);
	vec4 m = texture(motion, UV);
	vec2 home = vec2(UV.x * aspect, UV.y);
	vec2 p = home + m.xy;
	float h = hash(floor(FRAGCOORD.xy) + 5.0);

	float touched = 0.0;
	for (int i = 0; i < count; i++) {
		vec2 d = p - hands[i].xy;
		float r = hands[i].z;
		touched = max(touched, exp(-dot(d, d) / (r * r)) * clamp(length(pushes[i].xy) * 1.4 + hands[i].w * .25, 0.0, 1.0));
	}
	float hold = max(s.g - dt / mix(.7, 1.7, h), smoothstep(.12, .75, touched));

	float side = s.r;
	float away = length(m.xy);
	if (locked < .5 && hold > .2) side += sign(goal - side) * min(abs(goal - side), dt * 5.0 * smoothstep(.035, .09, away));
	if (front.z >= 0.0 && distance(home, front.xy) + (h - .5) * .10 < front.z) side += sign(goal - side) * min(abs(goal - side), dt * 3.5);
	// 조금 만지다 만 자리는 한 알씩 지금 사진으로 돌아간다. 그냥 두면 사진이 또렷할 때는 가려졌다가 다음 손길에 얼룩으로 드러난다
	float base = 1.0 - goal;
	if (front.z < 0.0 && hold <= .2 && max(hush, calm * 2.0) > .12 + .70 * h) side += sign(base - side) * min(abs(base - side), dt * 2.4);

	float near = calm;
	for (int i = 0; i < crowd; i++) {
		float d = home.x - people[i].x;
		float reach = mix(.30, .85, people[i].y);
		near = max(near, people[i].y * exp(-d * d / (reach * reach)));
	}
	near = clamp(near * 1.25, 0.0, 1.0);
	float wake = s.b + (near - s.b) * (1.0 - exp(-dt * (near > s.b ? mix(1.3, 2.6, h) : .45)));
	float heat = max(s.a * exp(-dt * 1.7), clamp(length(m.zw) * .9, 0.0, 1.0) * hold);
	COLOR = vec4(side, hold, wake, heat);
}
